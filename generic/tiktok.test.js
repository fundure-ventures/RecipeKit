import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import generic from '../generic/tiktok.json';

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
    engine.stepExecutor.stepHandlers.store_url = () => url;
    return engine.executeRecipe(recipe, 'url_steps', url);
}

test('extracts generic metadata from tiktok links', async () => {
    const url = 'https://www.tiktok.com/@demo/video/42';
    const result = await extract(generic, url, `
        <script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"__DEFAULT_SCOPE__": {"webapp.video-detail": {"itemInfo": {"itemStruct": {"id": "42", "privateItem": false, "desc": "Walk", "video": {"cover": "https://p16.tiktokcdn.com/test.jpg", "playAddr": "unused"}}}}}}</script>`);
    expect(result).toMatchObject({"TITLE": "Walk", "AUTHOR": "@demo", "COVER": "https://p16.tiktokcdn.com/test.jpg"});
});

test('does not save challenge text as a generic title', async () => {
    const result = await extract(generic, 'https://www.tiktok.com/@demo/video/42', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('@demo');
});
