import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import movies from '../movies/letterboxd.json';

const browser = new RecipeEngine().browserManager;
const debug = Log.isDebug;

beforeAll(async () => {
    await loadEnvVariables();
    Log.setDebug(false);
    await browser.initialize();
    await browser.page.setOfflineMode(true);
});

afterAll(async () => {
    try { await browser.close(); } finally { Log.setDebug(debug); }
});

async function extract(recipe, url, html) {
    expect(recipe.engine_version).toBe(28);
    expect(recipe.autocomplete_steps).toBeNull();
    expect(recipe.urls.some(prefix => url.toLowerCase().startsWith(prefix))).toBe(true);
    expect(validateRecipeFields(recipe, 'url_steps').size).toBe(0);
    const engine = new RecipeEngine();
    engine.browserManager.page = browser.page;
    engine.browserManager.loadPage = async () => browser.page.setContent(html);
    return engine.executeRecipe(recipe, 'url_steps', url);
}

test('extracts movies metadata from letterboxd links', async () => {
    const url = 'https://letterboxd.com/film/example/';
    const result = await extract(movies, url, `
        <h1>
        <span class="name">Film</span>
        </h1>
        <a href="/films/year/2024/">2024</a>
        <a href="/director/ava/" class="contributor">Ava</a>
        <script type="application/ld+json">/* <![CDATA[ */ {"duration":"PT2H5M","image":"https://a.ltrbxd.com/resized/film-poster/film.jpg"} /* ]]> */</script>`);
    expect(result).toMatchObject({"TITLE": "Film", "AUTHOR": "Ava", "DATE": "2024", "COVER": "https://a.ltrbxd.com/resized/film-poster/film.jpg", "DURATION": "2h 5m"});
});

test('does not save challenge text as a movies title', async () => {
    const result = await extract(movies, 'https://letterboxd.com/film/example/', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});
