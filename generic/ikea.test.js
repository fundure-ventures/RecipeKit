import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import generic from '../generic/ikea.json';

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

test('extracts generic metadata from ikea links', async () => {
    const url = 'https://www.ikea.com/es/es/p/table-12345678/';
    const result = await extract(generic, url, `
        <meta property="og:title" content="Table - IKEA">
        <span class="pipf-product-identifier__value">123.456.78</span>
        <span class="pipcom-price-module__current-price">
        <span class="pipcom-price__sr-text">Precio 12,99€</span>
        </span>`);
    expect(result).toMatchObject({"TITLE": "Table", "PRICE": "12,99€", "SKU": "123.456.78"});
});

test('does not save challenge text as a generic title', async () => {
    const result = await extract(generic, 'https://www.ikea.com/es/es/p/table-12345678/', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});
