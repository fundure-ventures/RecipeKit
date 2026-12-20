import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import videogames from '../videogames/igdb.json';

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

test('extracts videogames metadata from igdb links', async () => {
    const url = 'https://www.igdb.com/games/example';
    const result = await extract(videogames, url, `
        <meta property="og:title" content="Game (2002) | IGDB.com">
        <meta property="og:image" content="https://images.igdb.com/igdb/image/upload/t_thumb/co123.jpg">`);
    expect(result).toMatchObject({"TITLE": "Game", "DATE": "2002", "COVER": "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co123.jpg"});
});

test('does not save challenge text as a videogames title', async () => {
    const result = await extract(videogames, 'https://www.igdb.com/games/example', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});
