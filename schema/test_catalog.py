"""Offline checks for RecipeKit's exported item contract."""
import unittest
from pathlib import Path

from catalog import compile_catalog, detail_outputs, read
from export_mcp import manifest


ROOT = Path(__file__).resolve().parents[1]


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.items = read(ROOT / "schema/items.json")
        self.fields = read(ROOT / "schema/fields.json")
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
        self.assertEqual(len(catalog["topics"]), 21)
        self.assertEqual(len(catalog["attributes"]), 81)
        self.assertEqual(len(self.outputs), 19)
        self.assertNotIn("recipes", catalog["topics"])
        self.assertEqual(catalog["profiles"]["book"]["fields"]["RATING"]["rating_max"], 5)
        self.assertEqual(catalog["profiles"]["videogames"]["fields"]["RATING"]["rating_max"], 10)
        self.assertNotIn("GENRE", catalog["profiles"]["videogames"]["recommended_fields"])
        self.assertEqual(catalog["profiles"]["link"]["recommended_fields"].count("FAVICON_URL"), 1)
        self.assertEqual(catalog["profiles"]["link"]["fields"]["FAVICON_URL"]["role"], "favicon")
        self.assertTrue(all(not row[1] for row in export["tables"]["recipes"]["rows"]))

    def test_new_provider_output_requires_review(self):
        self.outputs["books"].add("UNREVIEWED")
        with self.assertRaisesRegex(ValueError, "book.*UNREVIEWED"):
            self.build()
        self.items["topics"]["book"]["fields"]["UNREVIEWED"] = "Source detail"
        export = self.build()
        self.assertNotIn("UNREVIEWED", export["catalog"]["profiles"]["book"]["fields"])
        self.assertEqual(export["tables"]["book"]["rows"][-1][1], None)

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
