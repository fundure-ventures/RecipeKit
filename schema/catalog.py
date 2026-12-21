"""Build the portable item contract from RecipeKit. No network or sibling projects."""
import json
from pathlib import Path
import re
from collections import defaultdict


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"Duplicate JSON key: {key}")
        result[key] = value
    return result


def read(path):
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)


def detail_outputs(root):
    families = defaultdict(set)
    for path in sorted(root.glob("*/*.json")):
        if path.parent.name in {"Engine", "schema", "node_modules"} or path.parent.name.startswith("."):
            continue
        recipe = json.loads(path.read_text(encoding="utf-8"))
        if "url_steps" not in recipe:
            continue
        keys = families[recipe["list_type"]]
        for step in recipe["url_steps"]:
            output = step.get("output") or {}
            if output.get("show") is True:
                keys.add(output["name"])
    return families


def compile_catalog(source, fields, outputs):
    definitions = source["topics"]
    types = {t: p["native"] for t, p in definitions.items() if p["native"]}
    require(type(source["version"]) is int and source["version"] > 0, "Invalid catalog version")
    require(len(set(types.values())) == len(types), "Duplicate native type")
    families = [p["family"] for p in definitions.values() if p["family"]]
    require(sorted(families) == sorted(outputs), "Recipe families differ from schema/items.json")
    attributes = {}
    for spec in source["attributes"]:
        key = spec["key"]
        require(set(spec) <= {"key", "description", "format", "topics", "except", "input", "reason",
                              "write", "example"}, f"Unexpected field definition: {key}")
        require(key not in attributes, f"Duplicate catalog key: {key}")
        require(type(spec.get("write", False)) is bool, f"Invalid write declaration: {key}")
        require(not spec.get("write") or re.fullmatch(r"[A-Z][A-Z0-9_]{0,63}", key),
                f"Invalid writable attribute: {key}")
        unknown = (set(spec.get("topics", [])) | set(spec.get("except", []))) - types.keys()
        require(not unknown, f"Unknown catalog topics for {key}: {sorted(unknown)}")
        attributes[key] = spec

    for alias, target in source["aliases"].items():
        require(target in attributes and alias not in attributes, f"Invalid alias: {alias}")
    profiles, tables = {}, {}
    for topic, definition in definitions.items():
        require(re.fullmatch(r"[a-z]{1,32}", topic), f"Invalid topic: {topic}")
        family = definition["family"]
        declared = definition["fields"]
        additional = set(definition.get("additional", []))
        extracted = outputs[family] if family else set()
        require(not additional & extracted and set(declared) == extracted | additional,
                f"Review {topic} outputs: {sorted((set(declared) ^ (extracted | additional)) | (additional & extracted))}")
        examples = definition.get("examples", {})
        require(examples.keys() <= declared.keys(), f"Unknown example in {topic}")
        rows, metadata = [], {}
        for source_key, meaning in declared.items():
            require(isinstance(meaning, str) and meaning.strip() and "|" not in meaning and "\n" not in meaning,
                    f"Invalid detail text for {topic}.{source_key}")
            key = source["aliases"].get(source_key, source_key)
            spec = attributes.get(key, {})
            supported = (topic in types and spec.get("write") is True
                         and topic in spec.get("topics", types) and topic not in spec.get("except", []))
            require(source_key not in additional or supported, f"Unsupported additional key: {topic}.{source_key}")
            target = key.lower() if key in {"TITLE", "URL"} else key
            rows.append([source_key if source_key in extracted else None, target if supported else None, meaning])
            if not supported:
                continue
            field = {"description": meaning}
            role = fields["url_fields"].get(source_key, {}).get("role")
            if role:
                require(role in fields["roles"], f"Unknown role for {source_key}")
                field["role"] = role
            if source_key in examples:
                field["example"] = examples[source_key]
            if key == "RATING" and "rating_max" in definition:
                maximum = definition["rating_max"]
                require(maximum in (5, 10), f"Invalid rating scale for {topic}")
                field.update(rating_max=maximum, example="4.3" if maximum == 5 else "8.6")
            # A recipe may expose both FAVICON and FAVICON_URL. Keep the role on their shared key.
            metadata.setdefault(key, {}).update(field)
        summary = {"family": family, "description": definition["description"]}
        tables[topic] = {**summary, "rows": rows}
        if topic in types:
            profiles[topic] = {**summary, "recommended_fields": list(metadata), "fields": metadata}
    return {"catalog": {"version": source["version"], "topics": types,
                        "streaming_platforms": source["streaming_platforms"],
                        "attributes": list(attributes.values()), "profiles": profiles},
            "tables": tables}


def build(root):
    return compile_catalog(read(root / "schema/items.json"), read(root / "schema/fields.json"), detail_outputs(root))


if __name__ == "__main__":
    try:
        print(json.dumps(build(Path(__file__).resolve().parents[1]), ensure_ascii=False))
    except (ValueError, KeyError) as error:
        raise SystemExit(str(error))
