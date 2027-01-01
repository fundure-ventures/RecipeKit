"""Offline checks for RecipeKit's exported item contract."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from catalog import compile_catalog, detail_outputs, read, validate_url_item
from export_mcp import manifest


ROOT = Path(__file__).resolve().parents[1]


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.items = read(ROOT / "schema/items.json")
        self.fields = read(ROOT / "schema/fields.json")
        self.url_items = read(ROOT / "schema/url_items.json")
        self.outputs = detail_outputs(ROOT)

    def build(self):
        return compile_catalog(self.items, self.fields, self.outputs)

    def test_external_catalog_uses_only_reviewed_phases_and_writable_fields(self):
        recipes = manifest(ROOT)
        self.assertNotIn("resolve", recipes["book"])
        self.assertNotIn("search", recipes["boardgame"])
        self.assertNotIn("link", recipes)
        self.assertNotIn("GENRE", recipes["videogames"]["fields"])
        self.assertNotIn("TRACK_TITLE$i", recipes["album"]["fields"])
        self.assertEqual(recipes["movie"]["fields"]["TITLE"], "title")
        for key in ("movie", "tvshow", "videogames"):
            query = next(s["config"]["body"] for s in recipes[key]["resolve"] if s["command"] == "api_request")
            self.assertIn("titleType { id }", query)

    def test_all_recipes_and_writable_fields(self):
        export = self.build()
        catalog = export["catalog"]
        self.assertEqual(len(catalog["topics"]), 22)
        self.assertEqual(len(catalog["attributes"]), 83)
        self.assertEqual(len(self.outputs), 19)
        self.assertNotIn("recipes", catalog["topics"])
        self.assertEqual(catalog["profiles"]["book"]["fields"]["RATING"]["rating_max"], 5)
        self.assertEqual(catalog["profiles"]["videogames"]["fields"]["RATING"]["rating_max"], 10)
        self.assertNotIn("GENRE", catalog["profiles"]["videogames"]["recommended_fields"])
        self.assertEqual(catalog["profiles"]["link"]["recommended_fields"].count("FAVICON_URL"), 1)
        self.assertEqual(catalog["profiles"]["link"]["fields"]["FAVICON_URL"]["role"], "favicon")
        self.assertTrue(all(not row[1] for row in export["tables"]["recipes"]["rows"]))

    def test_quote_credits_are_manual_and_topic_specific(self):
        catalog = self.build()["catalog"]
        self.assertEqual(catalog["topics"]["quote"], "Quotes")
        quote = catalog["profiles"]["quote"]
        self.assertIsNone(quote["family"])
        self.assertNotIn("quote", manifest(ROOT))
        self.assertEqual(quote["recommended_fields"], ["TITLE", "AUTHOR", "QUOTE_SOURCE", "QUOTE_SOURCE_URL"])
        fields = {a["key"]: a for a in catalog["attributes"]}
        for key, fmt in (("QUOTE_SOURCE", "text"), ("QUOTE_SOURCE_URL", "url")):
            self.assertEqual(fields[key]["topics"], ["quote"])
            self.assertTrue(fields[key]["write"])
            self.assertEqual(fields[key]["format"], fmt)
        self.assertTrue(fields.keys().isdisjoint({
            "QUOTE_STYLE", "TMDB_AIRED_THROUGH", "USER_IMPORTED_SAVE", "USER_BULK_COMPLETION",
            "TRILOGY_ID", "TRILOGY_PART", "ADAPTATION_ID", "PRODUCTION_COUNTRY", "VOTE_COUNT",
        }))

    def test_new_provider_output_requires_review(self):
        self.outputs["books"].add("UNREVIEWED")
        with self.assertRaisesRegex(ValueError, "book.*UNREVIEWED"):
            self.build()
        self.items["topics"]["book"]["fields"]["UNREVIEWED"] = "Source detail"
        export = self.build()
        self.assertNotIn("UNREVIEWED", export["catalog"]["profiles"]["book"]["fields"])
        self.assertEqual(export["tables"]["book"]["rows"][-1][1], None)

    def test_duplicate_revision_in_previous_layout_fails_import_validation(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "schema").symlink_to(ROOT / "schema", target_is_directory=True)
            legacy = root / "generic/legacy/fragranticacom-v26.json"
            legacy.parent.mkdir(parents=True)
            data = (ROOT / "generic/fragranticacom.json").read_bytes()
            legacy.write_bytes(data)
            (root / "generic/fragranticacom.json").write_bytes(data)
            with self.assertRaisesRegex(ValueError, "duplicate recipe revision"):
                detail_outputs(root)

    def test_native_url_items_do_not_extend_portable_writes_or_lookups(self):
        catalog = self.build()["catalog"]
        lookup = manifest(ROOT)
        for item in ("perfume", "theater"):
            self.assertNotIn(item, catalog["topics"])
            self.assertNotIn(item, catalog["profiles"])
            self.assertNotIn(item, lookup)
        self.assertNotIn("PLACE", self.outputs["generic"])
        self.assertNotIn("PLACE", catalog["profiles"]["link"]["fields"])
        self.assertNotIn("link", lookup)
        legacy = read(ROOT / "generic/fragranticacom.json")
        self.assertEqual(legacy["engine_version"], 26)
        self.assertIsNone(validate_url_item(legacy, self.url_items))
        self.assertEqual({s["output"]["name"] for s in legacy["url_steps"] if s.get("output", {}).get("show")},
                         self.url_items["perfume"]["fields"].keys())

    def test_url_item_declaration_is_versioned_unique_and_scoped(self):
        contracts = self.url_items
        for name, change in (
            ("missing", lambda r: r["url_steps"][0]["config"].pop("item_type")),
            ("misplaced", lambda r: r["url_steps"].reverse()),
            ("duplicate", lambda r: r["url_steps"][1].update(config={"item_type": "theater"})),
            ("autocomplete", lambda r: r.update(autocomplete_steps=[r["url_steps"][0]])),
            ("search", lambda r: r.update(autocomplete_steps=[])),
            ("root", lambda r: r.update(item_type="theater")),
            ("unknown", lambda r: r["url_steps"][0]["config"].update(item_type="unknown")),
            ("wrong provider", lambda r: r["url_steps"][0]["config"].update(item_type="perfume")),
            ("wildcard", lambda r: r["urls"].append("*")),
            ("host pattern", lambda r: r["urls"].append("https://playbill.*/production/")),
            ("wrong family", lambda r: r.update(list_type="theater")),
            ("old engine", lambda r: r.update(engine_version=26)),
            ("extra request", lambda r: r["url_steps"].append({"command": "api_request"})),
            ("new output", lambda r: r["url_steps"][-1]["output"].update(name="OTHER")),
        ):
            with self.subTest(name=name):
                recipe = read(ROOT / "generic/engine-33/playbill.json")
                change(recipe)
                with self.assertRaises(ValueError):
                    validate_url_item(recipe, contracts)

    def test_url_only_recipes_cannot_fetch_or_add_metadata(self):
        for provider in ("ibdb", "mtishows"):
            recipe = read(ROOT / f"generic/engine-33/{provider}.json")
            self.assertEqual(validate_url_item(recipe, self.url_items), "theater")
            recipe["url_steps"].append({"command": "load", "url": "$INPUT"})
            with self.assertRaisesRegex(ValueError, "store only"):
                validate_url_item(recipe, self.url_items)

    def test_native_provider_outputs_keep_the_portable_contract(self):
        export = self.build()
        self.assertIn("FOLLOWERS", self.outputs["social"])
        self.assertNotIn("FOLLOWERS", self.outputs["generic"])
        for topic, keys in (("movie", ["URL"]), ("manga", ["GENRE", "URL"]), ("anime", ["GENRE"]),
                            ("album", ["DESCRIPTION"]), ("videogames", ["GAME_DEVELOPERS"])):
            table = export["tables"][topic]
            for key in keys:
                self.assertIn(key, self.outputs[table["family"]])
                self.assertNotIn(key, export["catalog"]["profiles"][topic]["fields"])
                self.assertNotIn(key, [row[0] for row in table["rows"]])
        self.items["topics"]["movie"]["native_only"].append("MISSING")
        with self.assertRaisesRegex(ValueError, "Unknown native output"):
            self.build()

    def test_tmdb_certifications_stay_out_of_catalog_writes(self):
        export = self.build()
        for topic, family in (("movie", "movies"), ("tvshow", "tv_shows")):
            for key in ("AGE_RATING", "AGE_RATING_COUNTRY"):
                self.assertIn(key, self.outputs[family])
                self.assertNotIn(key, export["catalog"]["profiles"][topic]["fields"])
                self.assertIn([key, None, self.items["topics"][topic]["fields"][key]],
                              export["tables"][topic]["rows"])

    def test_movie_release_precision_is_native_only(self):
        export = self.build()
        self.assertIn("RELEASE_DATE", self.outputs["movies"])
        self.assertNotIn("RELEASE_DATE", export["catalog"]["profiles"]["movie"]["fields"])
        self.assertNotIn("RELEASE_DATE", manifest(ROOT)["movie"]["fields"])
        self.assertIn("DATE", export["catalog"]["profiles"]["movie"]["fields"])

    def test_metadata_flows_from_recipekit(self):
        self.fields["url_fields"]["AUTHOR"]["role"] = "subtitle"
        self.items["topics"]["book"]["fields"]["AUTHOR"] = "Credited author"
        export = self.build()
        author = export["catalog"]["profiles"]["book"]["fields"]["AUTHOR"]
        self.assertEqual(author["role"], "subtitle")
        self.assertEqual(author["description"], "Credited author")
        self.assertIn(["AUTHOR", "AUTHOR", "Credited author"], export["tables"]["book"]["rows"])

    def test_unknown_family_and_ambiguous_permissions(self):
        self.outputs["unknown"] = {"TITLE"}
        with self.assertRaisesRegex(ValueError, "families"):
            self.build()
        del self.outputs["unknown"]
        self.items["attributes"][0]["write"] = "false"
        with self.assertRaisesRegex(ValueError, "write declaration"):
            self.build()


if __name__ == "__main__":
    unittest.main()
