# Anime search rollout

`anime_anilist` requires engine 25. Search returns at most ten anime, excluding adult results. Suggestions and details prefer the English title and fall back to romaji. The native title is separate. The first main animation studio goes in `PRODUCTION_COMPANIES`, never in `AUTHOR`. Leave unknown episode counts empty. The recipe converts AniList’s integer average score to `RATING` by dividing by 20. Engine 25 has no arithmetic command, so the hidden JSON lookup maps each valid score to its exact decimal value. Missing and out-of-range scores have no entry. Personal ratings are independent.

Pass the search term in the user’s language. AniList matches localized aliases when available, even though its title fields only supply English, romaji and native text. The synopsis is not translated.

Run `bun test anime/anilist.test.js` from the repository root. These tests contact AniList. The CLI can emit empty slots for fixed loops. Only rows with both title and URL are selectable.

## Switching providers

1. Register AniList while keeping aniSearch and AniDB available. Recipe import alone does not add a new shortcut to the initial catalog. Verify that a direct AniList link resolves by domain and retrieves the expected title, poster and year.
2. Enable the initial listing for `anime_anilist`. Confirm that engine 25 Android and the current Apple engine both receive it. Test a new install and a previously synced client. Refresh the AniList recipe version if an incremental sync predates the listing change and misses the new UUID.
3. Only after distribution is confirmed, publish an engine 25 version of `anime_anisearch` with `autocomplete_steps` set to `[]`. Keep its shortcut, domains and URL steps intact. Keep the older compatible version available for engines below 25. Never rely on file order to select a provider.
4. Verify that the default IDs and initial catalog expose just one Anime search provider per engine. Confirm that existing aniSearch links still refresh, a shared AniList URL resolves to its canonical ID, and cached libraries retain their progress. Check the bundled offline catalogs separately when preparing app releases.

To roll back, restore the previous aniSearch autocomplete steps in a new compatible version and verify availability before removing AniList from the initial listing. Keep AniList available by domain for saved items. Check both a cold start and an incremental refresh.
