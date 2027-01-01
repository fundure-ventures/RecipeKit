<a href="https://listy.is">
    <img src="https://listy.is/shared/app-icon.png" alt="Listy logo" title="Listy" align="right" height="48"/>
</a>

# Listy's RecipeKit

Listy is a mobile app that allows you to keep track of your favorite things in a private and organized manner. Create lists to store your favorite movies, books, TV shows, video games, wines, and more—all in one place.

<p float="center">
<a href="https://listy.is/download/ios"><img src="https://listy.is/index/badge-appstore.png" height="48"></a>
<a href="https://listy.is/download/android"><img src="https://listy.is/index/badge-googleplay.png" height="48"></a>
</p>

This repository contains **recipes**—JSON configuration files that enable Listy to extract information from websites. Recipes are open source, allowing anyone to contribute new content providers.

---

## Table of Contents

1. [Quick Start](#quick-start)
2. [Recipe Structure](#recipe-structure)
3. [Engine Compatibility](#engine-compatibility)
4. [Commands Reference](#commands-reference)
5. [Output Fields](#output-fields)
6. [Content Types](#content-types)
7. [Variables & Loops](#variables--loops)
8. [Engine Usage](#engine-usage)
9. [Contributing](#contributing)

---

## Quick Start

### Prerequisites

- [Bun](https://bun.sh/) v1.0 or later
- VPN recommended (engine runs against US region by default)

### Installation

```bash
git clone https://github.com/listy-is/RecipeKit
cd listy-recipekit/Engine
bun install
```

### Run a Recipe

```bash
# Search (autocomplete)
bun run ./Engine/engine.js --recipe ./movies/tmdb.json --type autocomplete --input "Inception"

# Get details from URL
bun run ./Engine/engine.js --recipe ./movies/tmdb.json --type url --input "https://www.themoviedb.org/movie/27205"

# Debug mode (visible browser)
bun run ./Engine/engine.js --recipe ./movies/tmdb.json --type autocomplete --input "Inception" --debug
```

---

## Recipe Structure

A recipe is a JSON file with these properties:

```json
{
  "recipe_shortcut": "imdb_movies",
  "list_type": "movies",
  "engine_version": 25,
  "title": "IMDB Movies",
  "description": "Extract movie information from IMDB",
  "urls": [
    "https://www.imdb.com/title/",
    "https://m.imdb.com/title/"
  ],
  "headers": {
    "Accept-Language": "en-UK,en",
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_2) AppleWebKit/537.36"
  },
  "autocomplete_steps": [...],
  "url_steps": [...]
}
```

### Property Reference

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `recipe_shortcut` | string | Yes | Unique identifier (e.g., `imdb_movies`) |
| `list_type` | string | Yes | Content category (see [Content Types](#content-types)) |
| `engine_version` | integer | Yes | [Lowest compatible engine version](#engine-compatibility) |
| `title` | string | Yes | Human-readable recipe name |
| `description` | string | Yes | Brief description of what the recipe does |
| `urls` | string[] | Yes | URL patterns this recipe can handle |
| `headers` | object | No | HTTP headers for requests |
| `autocomplete_steps` | array or null | No | Steps for search functionality. Use `null` for URL items |
| `url_steps` | array | No | Steps for extracting details from a URL |
| `languages_available` | string[] | No | Supported language codes |
| `regions_available` | string[] | No | Supported region codes |
| `language_default` | string | No | Fallback language |
| `region_default` | string | No | Fallback region |

---

## Engine compatibility

**If a recipe needs a change to RecipeCore, bump the engine version in the same release.** The client advertises the highest version it fully implements. Set `engine_version` to the lowest version that supports every step and any required native behavior. The catalog selects an eligible revision whose minimum is less than or equal to the client's version. A client on 28 can still use a previous compatible revision. If none exists, the new recipe stays out of that client's results.

### Engine 33 and native items from shared URLs

An engine 33 recipe can suggest a native item type while keeping
`list_type: "generic"`. Set `autocomplete_steps: null` and declare
`url_steps[0].config.item_type` once. The declaration identifies the saved
item inside the user's chosen destination. It adds no list category, remote
search or MCP write permission. [Item definitions](schema/url_items.json)
list the approved providers, access modes and output fields. Only the legacy
link fields contribute to the portable link profile.

Use the [route checks](Engine/src/urlItem.js) and RecipeCore's
`ItemLinkReference` before executing a detail recipe. Match the complete
HTTPS host and path. Keep unrelated pages, indexes and unknown routes as links.
The [authoring skill](Skills/recipekit-url-item/SKILL.md) includes offline tests.

| Provider | Item | Accepted details and access |
| --- | --- | --- |
| [Fragrantica](generic/engine-33/fragranticacom.json) | `perfume` | A .com fragrance edition with a brand and positive ID. Read the shared page once. |
| [Playbill](generic/engine-33/playbill.json) | `theater` | A single `/production/<slug>`. Keep the original URL. Extract details only if the page canonical matches the production. |
| [IBDB](generic/engine-33/ibdb.json) | `theater` | `broadway-show`, `broadway-production` and `tour-production` with a positive ID. Store only the URL, preserving the route. |
| [MTI](generic/engine-33/mtishows.json) | `theater` | Only the exact US Lion King JR. and KIDS edition URLs listed in the recipe. Store only the URL. |

Skip generic preview requests for IBDB and MTI, even for an unrecognized page.
Keep Playbill's hidden `MATCH` count in sync with RecipeCore. An absent or
mismatched canonical leaves just the URL. `DATE` records the opening year.
Use only a program cover in the main gallery on `assets.playbill.com`.
Discard placeholders, horizontal social previews and recommendations. Review
provider access and image rights before enabling production use.

Keep the [original Fragrantica recipe](generic/fragranticacom.json) in place.
Engines 26–32 still use that revision. The engine 33 variant keeps its shortcut
and all sixteen fields. A conflicting canonical leaves only the shared URL.
The `MATCH` count selects index 1 or 0 of the page head and body so both engines
can skip unrelated data without running an empty command loop.

Merging into `main` imports the catalog. It does not fetch provider pages.
Check domain lookup and full and incremental sync at the new engine version.
Compare older clients and default recipe IDs with their pre-merge responses.
Clients should advertise 33 only when they implement the route checks,
URL-only behavior and item mapping.

### Engine 32 and on-demand episodes

The [TMDB series variant](tv_shows/engine-32/tmdb.json) and the [Apple Podcasts variant](podcasts/engine-32/apple.json) use the same shortcut, list type and URLs as the [engine 25 series recipe](tv_shows/tmdb.json) and [engine 17 podcast recipe](podcasts/apple.json). Keep both generations available. The catalog imports the subdirectories recursively and stores one version per recipe ID and engine minimum. The initial client is Listy Dev on iOS. Other clients should advertise their current engine until they support the entire contract.

Each variant attaches one string map to `config.parameters` on an existing private `store` step. This map travels inside `url_steps`, which the importer, API and offline catalog already preserve. The store continues to build the same ordinary URL. No extra step runs at capture, search or standard detail refresh. Never place the map on a network command, send it to a provider, expose it as an output field or add an unrecognized top-level column.

| Provider | Store output | Marker in `episodes.action` | On-demand operation |
| --- | --- | --- | --- |
| TMDB | `SEASSONS_URL` (shipped spelling) | `tmdb-v1` | Read `episodes.index.*` on the seasons page, then `episodes.cards.*` on the selected linked page. Each scope selects rows. Read text within one row, or the named HTML attribute when the field has a matching `.attribute` key. |
| Apple Podcasts | `APIURL` | `apple-podcasts-v1` | Request up to `episodes.request.limit` (1–200) entries, with `explicit` set to `default`, `YES` or `NO`. Use `episodes.lookup.*` for JSON and `episodes.rss.*` for optional verified RSS when `episodes.request.rss` is `true`. |

Use at most 80 keys prefixed by `episodes.`, each at most 80 UTF-8 bytes with a string value of at most 256 bytes. Use camel case within keys. TMDB requires the complete field set. Apple accepts overrides to the bundled field names. Keep network hosts, redirect policy, input bounds, provider identity, GUIDs and numbering checks in the client. Never infer season links or episode numbers from a row's position. Keep the mapping fixed for a single operation. Cache parsed metadata by mapping and source. An episode refresh cannot write listening history.

Run `bun test Engine/tests/` before publishing. The [action fixtures](Engine/tests/episodeActions.test.js) check both prior variants, ordinary steps and card extraction. A change to a shared ordinary step must be reflected in the corresponding engine 32 recipe. Test a new client with an older cache and force a full catalog sync on an engine change. Keep the highest compatible variant per UUID during subsequent incremental syncs.

Merging to `main` triggers import. Verify default UUIDs, lookup by domain with `include_all=1`, full sync and incremental sync. Check engines 17, 25 and 31 against the previous responses, then verify both markers in engine 32. TMDB movie routing must stay unchanged. To stop new episode requests, publish an engine 32 update with `episodes.action` set to `disabled`. Removing a file leaves deployed rows and cached clients in place. A later sync must deliver the replacement.

### Engine 31 and shared domains

When a link has no local match, a lookup by domain alone can return the wrong recipe. For example, the server can return an album recipe for a song. Engine 31 lets RecipeCore choose from every eligible recipe for the domain before executing any steps. This change affects selection even when the commands themselves work on earlier engines.

| Shared domain | How the client chooses |
| --- | --- |
| `music.youtube.com` | Match [songs](songs/youtubemusic.json) by `/watch?v=` and [albums](albums/youtubemusic.json) by `/playlist?list=olak5uy`. |
| `myanimelist.net` | Match [anime](anime/myanimelist.json) by `/anime/` and [manga](manga/myanimelist.json) by `/manga/` followed by a numeric ID. |
| `www.netflix.com` | [Movies](movies/netflix.json) and [TV shows](tv_shows/netflix.json) share title URLs. Prefer the destination list type. The URL alone cannot identify a series. |

1. **Declare the pair together.** Give each recipe its own `recipe_shortcut` and `list_type`, and list lowercased URL prefixes in `urls`. Both recipes in each pair above require `"engine_version": 31`. Publishing even one member to older clients could send every link on that domain to the same topic.
2. **Request all candidates.** On a local miss, call `GET /v0/recipe-by-domain?domain=music.youtube.com&engine_version=31&locale=en-US&include_all=1`. Cache the ordered `recipes` array. Use the single `recipe` if the server omits the array. Send only the domain as the lookup key and keep the full URL on the device.
3. **Choose locally.** Keep candidates whose prefixes match the lowercased URL. Prefer a match with the requested `list_type`, otherwise take the first matching recipe in server order. Use the ordinary fallback for unsupported links.
4. **Verify the rollout.** Advertise `RecipeRepository.engineVersion = 31` with the API and RecipeCore selection changes. Test each pair on a cold lookup and again with cached candidates. Check that engine 30 excludes these six recipes and engine 31 returns both candidates for each domain. Other recipes retain their individual minimums.

### Engine 30 and IGDB string lists

[IGDB game pages](https://github.com/fundure-ventures/RecipeKit/pull/68) describe platforms and companies as objects, but `genre` and `playMode` contain plain strings. Engine 27 can read a field from each object with `gamePlatform.*.name`. Engine 28 adds hidden JSON-LD capture. Clients through 29 cannot reliably turn a string array into a display list. The expanded IGDB recipe therefore requires `"engine_version": 30`.

Load the game page once. Capture the `VideoGame` script in hidden `JSON_LD` using the [engine 28 script steps](#implementing-the-engine-28-script-steps). End a `json_store_text` locator with `.*` to select the strings in an array. For example, `[" Puzzle ", "Adventure", "Puzzle"]` becomes `Puzzle, Adventure`. Map provider identifiers to the game modes Listy recognizes through `config.parameters.values`.

```json
[
  {
    "command": "json_store_text",
    "input": "$JSON_LD",
    "locator": "genre.*",
    "output": { "name": "GENRE", "type": "string", "show": true }
  },
  {
    "command": "json_store_text",
    "input": "$JSON_LD",
    "locator": "playMode.*",
    "config": {
      "parameters": {
        "values": "Single-player|http://schema.org/SinglePlayer|https://schema.org/SinglePlayer, Multiplayer|http://schema.org/MultiPlayer|https://schema.org/MultiPlayer, Co-op|http://schema.org/CoOp|https://schema.org/CoOp"
      }
    },
    "output": { "name": "GAME_MODES", "type": "string", "show": true }
  }
]
```

| IGDB locator | Listy field | Purpose |
| --- | --- | --- |
| `gamePlatform.*.name` | `TAGS` | Supply distinct platform names for the existing platform icons. |
| `author.*.name` | `GAME_DEVELOPERS` | Keep developer studios in a private field. The director credit belongs to people. |
| `publisher.*.name` | `PRODUCTION_COMPANIES` | Keep publishers separate from developers. |
| `aggregateRating.ratingValue` | `RATING` | Use IGDB’s ten-point score when available. |
| `datePublished` | `RELEASE_DATE` | Use the game’s ISO release date. |

**Rollout.** Integrate the [engine 29 changes](https://github.com/fundure-ventures/RecipeKit/pull/71) first. Implement the terminal wildcard in RecipeCore and [RecipeKit](Engine/src/jsonText.js), then raise `RecipeRepository.engineVersion` from 29 to 30. Verify both array forms and missing fields on device. Publish the expanded IGDB revision after the supporting clients ship. Clients on 29 or earlier retain an eligible previous revision or use the normal fallback. Keep other recipes at their own minimums.

### Engine 29 and private IKEA galleries

The [IKEA recipe](https://github.com/fundure-ventures/RecipeKit/pull/67) keeps `"list_type": "generic"` and requires `"engine_version": 29`. An IKEA product page can include photos and prices for accessories alongside the selected article. Engine 29 lets Recipe Intelligence recognize the selected product and attach its photos to the local detail. The recipe uses existing commands and returns one `COVER`. The additional photos stay out of recipe results, saved attributes and shared payloads.

1. **Load once.** Read the article number from the product overview and the displayed price from the main price module. Exclude package numbers, previous prices and suggested products. Reuse the loaded document for analysis.
2. **Verify the product.** For an eligible local `ikea_generic` link, require the requested, final and canonical IKEA URLs to identify the same regional storefront and article. Match the article number to the SKU and URL of a single JSON-LD `Product`. A breadcrumb can coexist with that product.
3. **Verify the photos.** Match `Product.image` entries against the visible thumbnail strip and check the first photo against `COVER`. Keep 2–24 distinct HTTPS photo URLs in the product's declared order in the private analysis cache. If identity or ownership is ambiguous, show the ordinary cover. A gallery refresh leaves the saved price and its capture date intact.
4. **Release the client first.** Start with the engine 28 implementation from RecipeCore PR #6. Add the checks above, then raise `RecipeRepository.engineVersion` from 28 to 29. Verify the gallery, the single-cover fallback and selection on both versions before publishing the IKEA revision. Keep other recipes at their own minimums.

### What changes in engine 28

Older iOS engines read visible text with `store_text`. Script elements store their contents separately, so a recipe can appear to work in a browser while silently losing credits, artwork or other fields on the device. Engine 28 adds two hidden outputs.

| Minimum | Recipes | Required behavior |
| --- | --- | --- |
| 28 | Pinterest, Letterboxd | Read one JSON-LD script into `JSON_LD` for credits, artwork, duration or release data. |
| 28 | TikTok | Project only the matching public post's caption and trusted cover into `TIKTOK_POST`. |
| 25 | Discogs | Existing commands suffice. Keep the existing minimum. |

Google link resolution happens before recipe selection. It shares the engine 28 release and reuses the destination recipe's minimum. It requires no Google recipe.

### Implementing the engine 28 script steps

Set `"engine_version": 28` at the recipe root unless another requirement raises the minimum. After `load`, read the first matching script as data and expose only a selected field. For example, a page with an `author.name` property can use these steps in `url_steps`.

```json
[
  {
    "command": "store_text",
    "locator": "script[type='application/ld+json']",
    "output": { "name": "JSON_LD", "type": "string", "show": false }
  },
  {
    "command": "json_store_text",
    "input": "$JSON_LD",
    "locator": "author.name",
    "output": { "name": "AUTHOR", "type": "string", "show": true }
  }
]
```

For [TikTok](generic/tiktok.json), run `store_url` into hidden `RESOLVED` first. Use hidden `store_text` with output `TIKTOK_POST` and locator `script#__UNIVERSAL_DATA_FOR_REHYDRATION__[type='application/json']`. Read `caption` and `cover` from `$TIKTOK_POST` with `json_store_text`. Provide normal page metadata as a fallback when a value is missing.

### Implementing and releasing a new engine version

1. **Implement the behavior first.** For 28, read one JSON-LD script data node, preserving normal visible text behavior. For TikTok, bound the input to 2 MB, match the resolved HTTPS post ID, require a public post and keep only a short caption and an approved HTTPS cover. Follow the [projection rules](Engine/src/tiktok.js). Discard raw hydration data, profiles and playback URLs. Exclude both hidden intermediates from client results and command logs.
2. **Advertise support per client.** On iOS, increment `RecipeRepository.engineVersion` together with the implementation. Domain, default and change requests use this value. After an upgrade, omit the previous sync timestamp and save the new version on successful sync. Other clients, including Android, keep their current value until they implement and test the full behavior.
3. **Update RecipeKit.** Align [Engine/package.json](Engine/package.json) and its lockfile with the new version. The generator uses that value for new drafts. Review each recipe's minimum before publishing. Keep compatible recipes on their existing minimum. Include the required behavior, fallback and rollout order in each PR.
4. **Verify before publishing.** Run `bun test Engine/tests/` and the affected recipe fixtures, then check a real URL in Listy Dev. Check catalog selection with both the previous and new client versions. Merging to `main` triggers catalog deployment. Publish dependent recipes after the matching client is ready and retain earlier compatible revisions.

---

## Commands Reference

Commands are executed sequentially. Each command can have:
- `command`: The command type (required)
- `description`: Human-readable explanation (optional but recommended)
- `output`: Where to store the result
- `config`: Additional configuration

### Load Commands

#### `load` - Navigate to URL

Loads a webpage in a headless browser.

```json
{
  "command": "load",
  "url": "https://example.com/search?q=$INPUT",
  "config": {
    "js": true,
    "timeout": 5000,
    "headers": {
      "Cookie": "session=abc123"
    }
  },
  "description": "Load search results page"
}
```

| Config Option | Type | Default | Description |
|---------------|------|---------|-------------|
| `js` | boolean | false | Wait for JavaScript to execute |
| `timeout` | integer | 30000 | Timeout in milliseconds |
| `headers` | object | null | Custom HTTP headers |

#### `api_request` - Fetch JSON from API

Makes an HTTP request and stores the JSON response.

```json
{
  "command": "api_request",
  "url": "https://api.example.com/search?q=$INPUT",
  "config": {
    "method": "GET",
    "headers": {
      "Authorization": "Bearer token123"
    }
  },
  "output": {
    "name": "JSON"
  },
  "description": "Fetch search results from API"
}
```

### Store Commands

#### `store` - Save/Transform Text

Saves a text value, with variable substitution.

```json
{
  "command": "store",
  "input": "https://example.com$URL$i",
  "output": {
    "name": "URL$i"
  },
  "description": "Make relative URL absolute"
}
```

**Use cases:**
- Prepend base URL to relative paths
- Combine text values
- Set static values

#### `store_text` - Extract Text from Element

Extracts the text content from a DOM element. For hidden JSON-LD or TikTok script data, follow the [engine 28 contract](#engine-compatibility).

```json
{
  "command": "store_text",
  "locator": ".result-item:nth-child($i) h2",
  "output": {
    "name": "TITLE$i",
    "type": "string",
    "show": true
  },
  "description": "Extract result title"
}
```

The CLI uses `textContent.trim()` by default. Set `config.parameters.format` to `"innerText"` to preserve spaces between rendered paragraphs, as RecipeCore does with SwiftSoup. Use `store_attribute` for `<meta>` tags.

#### `store_attribute` - Extract Element Attribute

Extracts an attribute value from a DOM element.

```json
{
  "command": "store_attribute",
  "locator": ".result-item:nth-child($i) a",
  "attribute_name": "href",
  "output": {
    "name": "URL$i"
  },
  "description": "Extract result URL"
}
```

For captions, set `config.parameters.format` to `"multiline"` on the `store_attribute` step and each subsequent `regex` step that needs to keep line breaks in its output. The CLI then trims only leading and trailing whitespace, so a later step can select the opening line as the title. See [Instagram](generic/instagram.json).

**Common attributes:** `href`, `src`, `content`, `data-*`, `style`

#### `store_array` - Collect Multiple Values into Array

Stores each matched value into an array (useful with loops).

```json
{
  "command": "store_array",
  "locator": ".tag-item:nth-child($i)",
  "output": {
    "name": "TAGS"
  },
  "config": {
    "loop": { "index": "i", "from": 1, "to": 10, "step": 1 }
  },
  "description": "Collect all tags"
}
```

#### `store_url` - Save Current Page URL

Stores the current browser URL (useful after redirects).

```json
{
  "command": "store_url",
  "output": {
    "name": "URL"
  },
  "description": "Save the final URL after redirects"
}
```

#### `json_store_text` - Extract from JSON

Extracts a value from a JSON object using dot notation.

```json
{
  "command": "json_store_text",
  "input": "$JSON",
  "locator": "results.[$i].title",
  "output": {
    "name": "TITLE$i"
  },
  "description": "Extract title from JSON response"
}
```

For `json_store_text`, `input` must be a variable reference with a leading `$`, such as `$JSON` or `$API_RESPONSE`.

**Locator syntax:**
- `property.nested` - Access nested properties
- `array.[0]` - Access array index (0-based)
- `results.[$i].name` - Use loop variable for index

Use at most one array wildcard per locator. Engine 27 reads a field from each object with `data.title.genres.genres.*.text`. [Engine 30](#engine-30-and-igdb-string-lists) also accepts a terminal wildcard such as `genre.*` for arrays of strings. Both forms trim strings, skip non-string and blank entries, then join distinct values in source order with a comma and space. Missing arrays return empty text. Locators without a wildcard retain their existing behavior.

Two optional strings are available in `config.parameters`.

- Optional `values` restricts a list to exact, case-insensitive matches. Separate names with commas and append aliases with `|`. For example, `"values": "Linux, Windows|windows pc|microsoft windows"` emits each matching display name once.
- `format: "isoDate"` accepts a complete, valid Gregorian object with integer `year`, `month` and `day`. It returns `YYYY-MM-DD` or empty text.

Movie details keep the original year in `DATE` for identification and ordering.
`RELEASE_DATE` is optional and preserves only the precision supplied by the
catalog (`YYYY-MM-DD` or `YYYY-MM`). A year alone leaves it empty. The
[TMDB recipe](movies/tmdb.json) uses engine 28 to read the first structured document's
`datePublished` only when its type is `Movie`. The localized release beside
the certification can use ambiguous day and month ordering and refer to
a different market. Both [IMDb](movies/imdb.json) and
[IMDb GraphQL](movies/imdbgraphql.json) use engine 27's `isoDate` for `releaseDate` from the existing
title request. A missing or null day permits month precision. An invalid day
does not. Treat the result as a catalog date with no guaranteed release
territory or distribution channel. Keep it outside MCP writes.

The [IMDb videogame recipe](videogames/imdb.json) keeps the original year in `DATE`. `RELEASE_DATE` can differ for early access titles. Platforms (`TAGS`) and modes (`GAME_MODES`) reflect IMDb keywords, which may omit ports or include announced releases. `PRODUCTION_COMPANIES` lists production credits without inferring which company developed the game. No second request is made.

The [Steam recipe](videogames/steam.json) handles store links under `/app/<id>`. IMDb continues to provide search. Steam's Store Browse response supplies the localized summary, studio credits and library artwork. Prefer the high-resolution portrait, then the standard portrait and finally the store header. The recipe maps device languages to [Steam language codes](https://partner.steamgames.com/doc/store/localization/languages) with English as the fallback.

A second, filtered store request supplies platforms, genres, modes, the Steam release date and the regional price. For games, `PRICE` keeps Steam’s `price_overview.final_formatted` at import time, including the currency and any discount. It stays empty when Steam returns no price, including for free games. Only a complete offer with a positive discount returns `ORIGINAL_PRICE` (formatted list price) and `DISCOUNT_PERCENT` (whole percent without the sign). Steam supplies both amounts and the percentage. These values do not update in the background. Keep the date and genre source in English for consistent parsing. The recipe uses engine 25 commands so older clients can read the preview. It keeps up to three studios and genres and checks the first six feature IDs for single-player, multiplayer and co-op. Software and DLC keep their preview without game modes, genres, platforms or a game release date. Steam review percentages are omitted because Listy displays a score out of ten.

### Transform Commands

#### `regex` - Apply Regular Expression

Applies a regex pattern and stores the first capture group (or full match).

```json
{
  "command": "regex",
  "input": "$TITLE",
  "expression": "([\\d.]+)/10",
  "output": {
    "name": "RATING",
    "type": "float",
    "show": true
  },
  "description": "Extract numeric rating"
}
```

**Important:**
- Escape backslashes in JSON: `\\d` not `\d`
- Returns first capture group if present, otherwise full match
- Returns original input if no match

#### `replace` - String Replacement

Replaces text occurrences in a string.

```json
{
  "command": "replace",
  "input": "$TITLE",
  "find": " - Wikipedia",
  "replace": "",
  "output": {
    "name": "TITLE"
  },
  "description": "Remove Wikipedia suffix"
}
```

#### `url_encode` - URL Encode String

URL-encodes a string for use in URLs.

```json
{
  "command": "url_encode",
  "input": "$SEARCH_TERM",
  "output": {
    "name": "ENCODED_TERM"
  },
  "description": "Encode search term for URL"
}
```

---

## Output Fields

### Listy item contract

RecipeKit is the source of truth for item types and attributes.
[Item definitions](schema/items.json) map recipe families to native labels and
MCP IDs. They specify storage formats, aliases, supported inputs, rating scales
and examples. [Field definitions](schema/fields.json) supply the presentation
roles. The [compiler](schema/catalog.py) reads explicit `show: true` detail
outputs across providers. It ignores intermediate and autocomplete values.

```sh
python3 -B schema/test_catalog.py
python3 -B schema/catalog.py > /tmp/listy-catalog.json
```

Use Python 3.9+. A new visible output needs a description in the matching
topic's `fields`. Use `additional` for intentional Listy fields with no recipe
output. List extracted fields exclusive to native clients under `native_only`
to keep them out of the portable profiles and tables. Instagram ships as
`instagram_generic` and contributes profile counts to the Social family.
A family with a null native label has no MCP creation type. A recipe
can extract fields excluded from writes. Review changes to `attributes` and
`write` explicitly. Distinguish extraction types from storage formats and
catalog scores from personal star ratings.

The export contains a versioned database catalog and the field tables for
assistant skills. Maintainers run `scripts/sync-mcp-item-catalog.py` in the
sibling Supabase checkout for SQL, documentation and native compatibility
checks. Increment the item catalog version when the database contract changes.
Keep shipped keys stable. Never edit generated artifacts as the source.

### MCP provider execution

RecipeKit supplies two independent build outputs. The item contract above
describes what Listy can store. The [MCP exporter](schema/export_mcp.py)
selects reviewed `autocomplete_steps` and `url_steps` from the provider files.
It derives each type from its recipe family and intersects visible detail
outputs with supported attribute names, including aliases. A new recipe
requires explicit review before a server can execute it.

The [portable Engine](Engine/src/catalogSteps.mjs) shares JSON extraction,
array counts and regex handling with the CLI. Its execution loop uses only
bundled instructions, isolated variables and an injected HTTP client.
It supports `api_request`, `json_store_text`, `json_count`, `regex`, `store`
and `url_encode`. It never starts Chromium, evaluates expressions, reads
environment variables or logs provider responses. A phase has at most
64 steps, 256 iterations per loop, 1,024 operations and two requests.

The [provider adapter](Engine/src/catalog.mjs) checks the selected URL,
deduplicates matches by public ID and validates the identity of the
resolved item. IMDb details request `titleType.id` to distinguish films,
TV series and games sharing the same URL format. Apple links preserve
the storefront and selected track. Only public, supported URLs qualify.
The [MCP server](../website/web-app/MCP.md#recipekit-catalog-lookups)
enforces destination and response limits and applies the live SQL schema.

From RecipeKit with Python 3.9+ and Node 22, regenerate and check locally.

```sh
python3 -B schema/test_catalog.py
node --test Engine/tests/catalogSteps.test.mjs
python3 -IB schema/export_mcp.py --output ../website/web-app/server/mcp/recipekit
python3 -IB schema/export_mcp.py --output ../website/web-app/server/mcp/recipekit --check
```

Commit regenerated modules with the corresponding website change. A provider
change alone needs no SQL migration. A change to a type, write permission or
storage format also follows the item contract process above. See the
[coverage and test commands](../website/web-app/MCP.md#recipekit-catalog-lookups).

### Output Object Structure

```json
{
  "output": {
    "name": "FIELD_NAME",
    "type": "string",
    "format": "YYYY",
    "show": true
  }
}
```

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `name` | string | Yes | Variable name to store the value |
| `type` | string | No | Data type: `string`, `float`, `integer`, `date` |
| `format` | string | No | Date format (e.g., `YYYY` for year only) |
| `show` | boolean | **Yes** | Must be explicitly `true` or `false`. `true` = include in final output; `false` = internal/intermediate value only |

### Field Schema & Validation

All recognized output field names are defined in [`schema/fields.json`](schema/fields.json). The engine validates output keys at runtime:

1. If `show` is **not defined** → engine throws an error (it is a required field)
2. If `show: true` and the key **exists** in the schema → process normally (store and display in UI)
3. If `show: true` and the key **does NOT exist** → ignore the value and log a warning
4. If `show: false` → no validation; any key name is allowed for internal/intermediate values

### Two Rendering Contexts

Recipe steps operate in two distinct UI contexts, each with its own set of valid field names:

| Context | Step type | Keys use `$i` index | UI purpose |
|---------|-----------|---------------------|------------|
| **Suggestions** | `autocomplete_steps` | Yes (`TITLE$i`, `COVER$i`) | Search result list cells |
| **Detail** | `url_steps` | No (`TITLE`, `AUTHOR`) | Item detail screen |

The same key name (e.g., `TITLE`) maps to different UI components depending on context:
- `TITLE$i` in autocomplete → suggestion cell title text
- `TITLE` in url_steps → large bold header on the detail screen

### UI Roles

Each field in the schema has a `role` that determines how it renders in the app. See `schema/fields.json` → `roles` for full descriptions.

| Role | UI rendering | Example keys |
|------|-------------|--------------|
| `suggestion_title` | Primary text in autocomplete result row | TITLE |
| `suggestion_subtitle` | Secondary text in autocomplete result row | SUBTITLE |
| `suggestion_image` | Thumbnail in autocomplete result row | COVER |
| `suggestion_url` | Hidden navigation target | URL |
| `hidden` | Companion metadata retained with another field | AGE_RATING_COUNTRY |
| `title` | Large bold heading on detail screen | TITLE |
| `subtitle` | Secondary text next to title | WINERY |
| `cover` | Main image on detail screen | COVER, ICON, AVATAR |
| `expandable_text` | 3-line preview that expands on tap | DESCRIPTION, SUMMARY |
| `slide_badge` | Pill card in horizontal scroll row | RATING, DATE, DURATION, PRICE, YEAR, PLAYERS |
| `hidden` | Companion metadata retained with another field | AGE_RATING_COUNTRY |
| `attribute_label` | Key-value property row | AUTHOR, GENRE, TAGS, PAGES, EPISODES |
| `favicon` | Small icon image | FAVICON |
| `link` | Tappable URL | URL, WEBSITE |
| `button` | Action button (e.g., Buy) | URL_SALE |
| `tab_content` | Separate scrollable tab | INGREDIENTS, STEPS |
| `map_view` | Interactive map with pin | COORDS, LATITUDE, LONGITUDE |

### Autocomplete Fields (indexed with `$i`)

| Field | Type | Role | Description |
|-------|------|------|-------------|
| `TITLE$i` | string | suggestion_title | Result title |
| `SUBTITLE$i` | string | suggestion_subtitle | Secondary info (year, author, etc.) |
| `COVER$i` | string | suggestion_image | Thumbnail image URL |
| `URL$i` | string | suggestion_url | Link to detail page (must be absolute) |

### URL Detail Fields

The `url_fields` object in [the field schema](schema/fields.json) lists all recognized detail fields. The table covers the most common ones.

| Field | Type | Role | Description |
|-------|------|------|-------------|
| `TITLE` | string | title | Item title |
| `COVER` | string | cover | Main image URL |
| `DESCRIPTION` | string | expandable_text | Full description text |
| `RATING` | float | slide_badge | Numeric rating |
| `AGE_RATING` | string | slide_badge | Original movie or series certification. Display only with the matching market. |
| `AGE_RATING_COUNTRY` | string | hidden | Country in the adjacent movie release or the series’ regional JustWatch link. Compare case-insensitively. |
| `DATE` | date | slide_badge | Release/publish date |
| `AUTHOR` | string | attribute_label | Creator/director/artist |
| `TAGS` | string | attribute_label | Platforms, categories or genres, depending on the topic |
| `PRICE` | float | slide_badge | Price |
| `URL` | string | link | Canonical URL |
| `TMDB_WATCH_PATH` | string | button | Relative TMDB title availability path. Resolve regional offers at display time. |
| `URL_SALE` | string | button | Purchase link |
| `FAVICON` | string | favicon | Site favicon |

For content-specific fields (wines, recipes, restaurants, etc.), refer to `schema/fields.json`.

### Movies and TV shows from a single streaming service

When every title URL in a recipe belongs to one streaming service, store `$INPUT` as `URL` and the service name as `TAGS`. Use `store` with `type: "string"` and `show: true` for both fields. Listy uses the name for the platform logo and the validated URL to open that title. For catalogs that list multiple providers, read the offers for each title instead.

The Netflix [movie](movies/netflix.json) and [TV show](tv_shows/netflix.json) recipes both store the literal `Netflix`. They use engine 28 for JSON-LD credits and require [engine 31 for shared domain selection](#engine-31-and-shared-domains). The platform uses existing commands and fields. Run `bun test movies/netflix.test.js` to check both recipes.

### Apple Music tracks

Apple Music `PRICE` combines `collectionPrice` for albums or `trackPrice` for songs with `currency` from the same lookup result (for example, `9.99 EUR` or `1.29 USD`). Omit the price when either field is missing or Apple returns a negative amount.

Album, song and artist details share one-based `TRACK_TITLE$i`, `TRACK_DURATION_MS$i` and `TRACK_PREVIEW_URL$i` fields. The duration is for the full song in milliseconds. Duration and preview are optional. A single song uses index 1. Albums expose the catalog total in `TRACK_COUNT` and enumerate only the tracks returned by Apple. Artists use up to five tracks from the Apple Music page in one batch lookup.

For Apple Music album links with an `i` parameter, select the song recipe to retrieve the individual track. Both recipes accept album paths because the host matches URL prefixes. Legacy links without a storefront use the US catalog.

### Spotify shared links

The [album](albums/spotify.json), [artist](artists/spotify.json) and [song](songs/spotify.json) recipes use engine 25 commands. Keep all three in the catalog. Clients match URL prefixes, so each recipe lists its own `open.spotify.com` path and localized `intl-*` variants. A domain alone cannot distinguish an album from a track, artist, playlist or podcast.

Each recipe loads one public page using the case-sensitive Spotify ID. The canonical `URL` omits the locale, query and fragment. Search stays with the existing autocomplete provider.

- Albums use the page heading, credited artists and release year. `TRACK_COUNT` counts the song references in the page metadata. The visible track rows can be a subset.
- Artists use the portrait and available biography. Popular tracks follow the order on the page.
- Songs use the artist credits, album and release year. The full duration is converted from seconds to milliseconds.

The recipes reuse the one-based music fields above and omit audio previews. Run the offline examples with `bun test albums/spotify.test.js artists/spotify.test.js songs/spotify.test.js`.

### Shared video metadata

The [Pornhub recipe](generic/pornhub.json) reads the original HTTPS video link once, without autocomplete or a player. It requires a video Open Graph type and reads the title, HTTPS cover URL, author, ISO duration, upload date and watch count. Keep the full cover query because the site may sign the URL and limit its lifetime. Likes do not count as views. The recipe omits promotional copy and leaves access checks to the site.

Use the hidden output `JSON_LD` for the first matching structured data script. The recipe requires engine 28 for native script data extraction. Run `bun test generic/pornhub.test.js generic/youtube.test.js` with synthetic pages.

### Fragrantica shared links

Both the [original recipe](generic/fragranticacom.json) and the [engine 33 variant](generic/engine-33/fragranticacom.json) stay in `generic`. Users choose an edition on Fragrantica and share its page with Listy. The recipe loads that link once and has no autocomplete or catalog requests.

On English perfume pages, `TITLE` identifies the edition, `BRAND` the house, `AUTHOR` the perfumers, `DATE` the launch year, `CATEGORY` the olfactory family and `TAGS` the main accords. `RATING` uses Fragrantica's five-point scale. `COVER` prefers the original bottle image. `CONCENTRATION` requires an explicit indication in the name or product presentation.

Preserve the order of `TOP_NOTES`, `HEART_NOTES` and `BASE_NOTES`. Use `FRAGRANCE_NOTES` for an unclassified composition. The CLI returns arrays for `store_array` fields and RecipeCore emits comma-separated strings.

---

## Content Types

Recipes must specify a `list_type` that matches one of these categories:

| Type | Folder | Description | Example Sources |
|------|--------|-------------|-----------------|
| `movies` | movies/ | Films | IMDB, TMDB |
| `tv_shows` | tv_shows/ | Television series | IMDB, TMDB |
| `books` | books/ | Books | Goodreads |
| `anime` | anime/ | Anime series | AniDB, AniSearch |
| `manga` | manga/ | Manga series | AniSearch |
| `videogames` | videogames/ | Video games | IMDb, Steam (links) |
| `boardgames` | boardgames/ | Board games | BoardGameGeek |
| `albums` | albums/ | Music albums | Apple Music, Spotify |
| `songs` | songs/ | Individual songs | Apple Music, Spotify |
| `artists` | artists/ | Music artists | Apple Music, Spotify |
| `podcasts` | podcasts/ | Podcasts | Apple Podcasts |
| `software` | software/ | Apps/software | App Store, Play Store |
| `wines` | wines/ | Wines | Vivino |
| `beers` | beers/ | Beers | Untappd, RateBeer |
| `restaurants` | restaurants/ | Restaurants | TripAdvisor |
| `recipes` | recipes/ | Cooking recipes | Cookpad |
| `food` | food/ | Food products | Open Food Facts |
| `generic` | generic/ | Any other content | Amazon, Instagram, Twitter |

---

## Variables & Loops

### Built-in Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `$INPUT` | User's search query or URL | "Inception" |
| `$SYSTEM_LANGUAGE` | User's language code | "en" |
| `$SYSTEM_REGION` | User's region code | "US" |

### Variable Substitution

Variables are replaced in these contexts:
- `url` field in `load` command
- `url` field in `api_request` command
- `input` field in `store`, `regex`, `replace`, `url_encode` commands
- `locator` field (for loop index `$i` only)
- `headers` values

**⚠️ IMPORTANT:** Variable substitution does NOT work inside `output.name` values. You cannot construct values from multiple variables like `"$VAR1 - $VAR2"`.

### Loop Configuration

Use loops to extract multiple results without repeating commands:

```json
{
  "command": "store_text",
  "locator": ".result:nth-child($i) .title",
  "output": {
    "name": "TITLE$i"
  },
  "config": {
    "loop": {
      "index": "i",
      "from": 1,
      "to": 10,
      "step": 1
    }
  },
  "description": "Extract titles from results 1-10"
}
```

| Property | Description |
|----------|-------------|
| `index` | Loop variable name (use `$i` in locator/output) |
| `from` | Start value (usually 0 or 1) |
| `to` | End value (inclusive) |
| `step` | Increment (usually 1) |

**CSS Selector Note:** `:nth-child()` is 1-indexed, array indices are 0-indexed.

---

## Engine Usage

### Command Line

```bash
bun run ./Engine/engine.js --recipe <path> --type <type> --input <value> [--debug]
```

| Argument | Description |
|----------|-------------|
| `--recipe` | Path to recipe JSON file |
| `--type` | `autocomplete` or `url` |
| `--input` | Search query (autocomplete) or URL (url) |
| `--debug` | Enable visible browser and verbose logging |

### Output Format

**Autocomplete output:**
```json
{
  "results": [
    { "TITLE": "Inception", "URL": "https://...", "SUBTITLE": "2010", "COVER": "https://..." },
    { "TITLE": "Interstellar", "URL": "https://...", "SUBTITLE": "2014", "COVER": "https://..." }
  ]
}
```

**URL output:**
```json
{
  "results": {
    "TITLE": "Inception",
    "DESCRIPTION": "A thief who steals corporate secrets...",
    "DATE": "2010",
    "RATING": 8.8,
    "COVER": "https://..."
  }
}
```

### Environment Variables

Create `Engine/.env`:

```env
SYSTEM_LANGUAGE=en
SYSTEM_REGION=US
DEFAULT_PAGE_LOAD_TIMEOUT=30000
MIN_PAGE_LOAD_TIMEOUT=1000
DEFAULT_USER_AGENT=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36
```

---

## Contributing

### Creating a New Recipe

1. Identify the content type and target website
2. Create a JSON file in the appropriate folder: `{type}/{source}.json`
3. Implement `autocomplete_steps` for search functionality
4. Implement `url_steps` for detail page extraction
5. Test with the engine CLI
6. Submit a pull request

### Recipe Checklist

- [ ] `recipe_shortcut` is unique and descriptive
- [ ] `list_type` matches the folder name
- [ ] `engine_version` matches the [minimum required by the steps and native behavior](#engine-compatibility)
- [ ] `urls` array contains all URL patterns
- [ ] `autocomplete_steps` returns `TITLE$i` and `URL$i` (required)
- [ ] `url_steps` sets `show: true` on fields to display
- [ ] All URLs are absolute (not relative)
- [ ] Tested with `--debug` flag

### Testing

Test runs keep Chromium headless even when `DEBUG=true` prints recipe results. The engine CLI still accepts `--debug` for interactive use.

The [single-page checks](Engine/utils/providerPage.js) for BoardGameGeek, All About Birds, Football Kit Archive, Fragrantica and Vivino exercise the same recipe and assertions on local HTML and the live provider. They verify the outgoing URL and the number of page loads. HTTP 403 responses and DuckDuckGo's HTTP 202 challenge form produce an explicit warning when live data is unavailable. Unexpected responses, missing fields on normal pages, network errors and fixture failures fail the test. Set `REQUIRE_LIVE_RECIPES=1` to require live results even for these access challenges.

```bash
# Run all tests
bun test

# Run tests for specific content type
bun test movies/

# Run specific test file
bun test movies/movies.test.js
```

### Common Patterns

**Handle relative URLs:**
```json
{
  "command": "store_attribute",
  "locator": ".result a",
  "attribute_name": "href",
  "output": { "name": "REL_URL$i" }
},
{
  "command": "store",
  "input": "https://example.com$REL_URL$i",
  "output": { "name": "URL$i" }
}
```

**Extract from meta tags:**
```json
{
  "command": "store_attribute",
  "locator": "meta[property='og:title']",
  "attribute_name": "content",
  "output": { "name": "TITLE" }
}
```

**Clean up extracted text:**
```json
{
  "command": "regex",
  "input": "$TITLE",
  "expression": "^(.+?)\\s*\\|.*$",
  "output": { "name": "TITLE" },
  "description": "Remove site name suffix"
}
```

**Extract from JSON-LD:**
```json
{
  "command": "store_text",
  "locator": "script[type='application/ld+json']",
  "output": { "name": "JSON_LD" }
},
{
  "command": "json_store_text",
  "input": "$JSON_LD",
  "locator": "name",
  "output": { "name": "TITLE" }
}
```

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| No results returned | Check selectors with browser DevTools; enable `--debug` |
| JavaScript not loading | Set `config.js: true` and increase `timeout` |
| Wrong encoding | Check `Accept-Language` header |
| Blocked requests | Update `User-Agent` header |
| Relative URLs | Add a `store` step to prepend base URL |
| Empty text fields | Selector may target wrong element; use `store_attribute` for meta tags |

---

## License

See [LICENSE](LICENSE) file.
