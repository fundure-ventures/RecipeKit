---
name: recipekit-url-item
description: Author and validate RecipeKit generic recipes that classify a shared URL as a native Listy item without autocomplete. Use for perfume and theater routes, engine variants, URL-only providers, offline detail fixtures and verifying that MCP permissions stay unchanged.
---

# Native URL items

1. Read the [detail contract](../../README.md#engine-33-and-native-items-from-shared-urls).
   Decide which route identifies one edition, work or production. Record whether
   the provider allows a page request and whether images may be used.
2. Keep the provider shortcut and any shipped [legacy variant](../../generic/fragranticacom.json).
   Put new variants in [engine-33](../../generic/engine-33/). Keep a nonempty
   header map so the server returns a dictionary to Swift even in URL-only mode.
   Set `engine_version` to 33, `list_type` to `generic` and `autocomplete_steps`
   to null. Declare `url_steps[0].config.item_type` once. Register the provider,
   access mode and visible fields in
   [url_items.json](../../schema/url_items.json). Preserve existing MCP topics and writes.
3. Keep [JavaScript](../../Engine/src/urlItem.js) and RecipeCore
   `ItemLinkReference` aligned. Check HTTPS, exact hosts, full paths and IDs.
   Reject credentials and ambiguous pages. For restricted sites, use only
   [store of the literal input](../../generic/engine-33/ibdb.json) and block previews.
   For a page recipe, load only the shared URL and verify identity before
   choosing a cover. Omit missing fields.
4. Extend [offline fixtures](../../generic/urlItems.test.js) for valid, hostile
   and unrelated URLs, two editions, wrong documents and absent artwork.
   Confirm the same values with SwiftSoup. Keep provider tests filtered out.

Run from the RecipeKit root with the Engine dependencies installed.

```sh
python3 -B schema/test_catalog.py
bun test Engine/tests/
bun test generic/urlItems.test.js generic/fragranticacom.test.js -t 'URL items|Playbill shared links|Fragrantica shared links' --timeout 30000
python3 -IB schema/export_mcp.py --check --output ../website/web-app/server/mcp/recipekit
git diff --check
```

Report fixture coverage and remaining access limits separately from catalog
deployment and live provider verification.
