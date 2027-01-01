import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import movies from '../movies/netflix.json';
import tv_shows from '../tv_shows/netflix.json';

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
    expect(recipe.engine_version).toBe(31);
    expect(recipe.autocomplete_steps).toBeNull();
    expect(recipe.urls.some(prefix => url.toLowerCase().startsWith(prefix))).toBe(true);
    expect(validateRecipeFields(recipe, 'url_steps').size).toBe(0);
    const engine = new RecipeEngine();
    engine.browserManager.page = browser.page;
    engine.browserManager.loadPage = async () => browser.page.setContent(html);
    return engine.executeRecipe(recipe, 'url_steps', url);
}

test('extracts movies metadata from netflix links', async () => {
    const url = 'https://www.netflix.com/es/title/1234';
    const result = await extract(movies, url, `
        <h1>Arrival</h1>
        <h2>Arrival</h2>
        <div>
        <ul>
        <li>2016</li>
        <li>Drama</li>
        </ul>
        </div>
        <script type="application/ld+json">{"directors":[{"name":"Director"}]}</script>`);
    expect(result).toMatchObject({ URL: url, TAGS: "Netflix" });
    expect(result).toMatchObject({"TITLE": "Arrival", "DATE": "2016", "GENRE": "Drama", "AUTHOR": "Director"});
});

test('does not save challenge text as a movies title', async () => {
    const result = await extract(movies, 'https://www.netflix.com/es/title/1234', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});

test('extracts tv shows metadata from netflix links', async () => {
    const url = 'https://www.netflix.com/title/6789';
    const result = await extract(tv_shows, url, `
        <h1>Friends</h1>
        <div data-uia="info-creators">
        <span>Creators:</span>
        <span>David and Marta</span>
        </div>`);
    expect(result).toMatchObject({ URL: url, TAGS: "Netflix" });
    expect(result).toMatchObject({"TITLE": "Friends", "AUTHOR": "David and Marta"});
});

test('does not save challenge text as a tv_shows title', async () => {
    const result = await extract(tv_shows, 'https://www.netflix.com/title/6789', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});
