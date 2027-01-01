# RecipeKit agent guide

- Start with [engine compatibility](README.md#engine-compatibility). Keep existing shortcuts, shipped revisions and field meanings stable. Add a versioned variant for a new client contract.
- For shared URLs that assign a native item type without search, follow the [URL item skill](Skills/recipekit-url-item/SKILL.md). Check the full detail route before loading a page. Respect provider access and image limits.
- Validate visible outputs against [the field schema](schema/fields.json). Run `bun test Engine/tests/` and focused offline fixtures. Report live checks separately.
- A merge to `main` imports recipes into production. Compare the new and previous engine responses, including default IDs, domain lookup and sync. Keep credentials and user data out of fixtures and logs.
