import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import generic from '../generic/pinterest.json';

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

test('extracts generic metadata from pinterest links', async () => {
    const url = 'https://pin.it/sample';
    const result = await extract(generic, url, `
        <meta property="og:title" content="A studio | Suggestions">
        <script type="application/ld+json">{"image":"https://i.pinimg.com/originals/a.jpg","author":{"name":"Ava"}}</script>`);
    expect(result).toMatchObject({"TITLE": "A studio", "AUTHOR": "Ava", "COVER": "https://i.pinimg.com/originals/a.jpg"});
});

test('does not save challenge text as a generic title', async () => {
    const result = await extract(generic, 'https://pin.it/sample', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});
