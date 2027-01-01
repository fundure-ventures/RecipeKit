# RecipeKit agent guide

RecipeKit owns provider recipes, item types and field mappings. Start with
the [README](README.md) and [item definitions](schema/items.json). Preserve
shipped keys, aliases, rating scales and the distinction between provider
scores and a person's rating. Keep changes usable by native clients.

- For shared URL items without provider search, use the
  [URL item skill](Skills/recipekit-url-item/SKILL.md) and
  [native detail contract](README.md#engine-33-and-native-items-from-shared-urls).
  Register providers in [URL item definitions](schema/url_items.json).
  Keep the legacy engine variant available. Test with local HTML and the
  browser offline. IBDB and MTI must never receive page or preview requests.
- Edit the provider JSON first. For a new visible detail field, document its
  meaning and review its mapping before granting write access. Run
  `python3 -B schema/test_catalog.py` and the sibling
  [SQL and iOS checks](../Supabase/docs/mcp-catalog-coverage.md).
- For [MCP execution](README.md#mcp-provider-execution), review each phase in
  [export_mcp.py](schema/export_mcp.py). Keep the portable runtime free of
  browser, environment, logging and network dependencies. Use only a
  bounded request callback. Treat queries and provider data as literals.
- Require a provider-specific URL and ID check in [catalog.mjs](Engine/src/catalog.mjs).
  Check result identity, edition and storefront. Review the outbound host,
  path and method separately in the [server](../website/web-app/server/mcp/catalog.js).
  Never pass arbitrary links, credentials, private list data or provider
  instructions to the network client.
- Cover valid and missing fields, wrong types, hostile strings and failures
  with fixtures. Run `bun test Engine/tests/` and the README export commands.
  Run the [MCP checks](../website/web-app/MCP.md#recipekit-catalog-lookups)
  after exporting. Only use fixed public examples in optional live tests.
  Update [skills](../website/agents/AGENTS.md) when agent behavior changes.

Merging into `main` imports recipes into production. Compare the new and previous
engine responses, including default IDs, domain lookup and sync. Keep credentials
and user data out of fixtures and logs.
