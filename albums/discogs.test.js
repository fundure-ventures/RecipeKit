import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import albums from '../albums/discogs.json';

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
    expect(recipe.autocomplete_steps).toBeNull();
    expect(recipe.urls.some(prefix => url.toLowerCase().startsWith(prefix))).toBe(true);
    expect(validateRecipeFields(recipe, 'url_steps').size).toBe(0);
    const engine = new RecipeEngine();
    engine.browserManager.page = browser.page;
    engine.browserManager.loadPage = async () => browser.page.setContent(html);
    return engine.executeRecipe(recipe, 'url_steps', url);
}

test('extracts albums metadata from discogs links', async () => {
    const url = 'https://www.discogs.com/es/release/123-Example';
    const result = await extract(albums, url, `
        <meta property="og:title" content="Artist – Album - Deluxe | Discogs">
        <meta property="music:release_date" content="2021-06-11">`);
    expect(result).toMatchObject({"TITLE": "Album - Deluxe", "AUTHOR": "Artist", "DATE": "2021"});
});

test('does not save challenge text as a albums title', async () => {
    const result = await extract(albums, 'https://www.discogs.com/es/release/123-Example', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});
