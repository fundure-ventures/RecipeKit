import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import anime from '../anime/myanimelist.json';
import manga from '../manga/myanimelist.json';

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

test('extracts anime metadata from myanimelist links', async () => {
    const url = 'https://myanimelist.net/anime/5114/Example';
    const result = await extract(anime, url, `
        <meta property="og:title" content="Example">
        <section id="content">
        <table>
        <tr>
        <td class="borderClass">
        <span>Episodes:</span> 64 </td>
        </tr>
        </table>
        </section>
        <span itemprop="ratingValue">9.1</span>`);
    expect(result).toMatchObject({"TITLE": "Example", "RATING": "9.1", "EPISODES": "64"});
});

test('does not save challenge text as a anime title', async () => {
    const result = await extract(anime, 'https://myanimelist.net/anime/5114/Example', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});

test('extracts manga metadata from myanimelist links', async () => {
    const url = 'https://myanimelist.net/manga/2/Example';
    const result = await extract(manga, url, `
        <meta property="og:title" content="Example">
        <section id="content">
        <table>
        <tr>
        <td class="borderClass">Volumes: Unknown</td>
        </tr>
        </table>
        </section>
        <div class="spaceit_pad">
        <a href="/people/1/">Author</a>
        </div>`);
    expect(result).toMatchObject({"TITLE": "Example", "AUTHOR": "Author", "VOLUMES": ""});
});

test('does not save challenge text as a manga title', async () => {
    const result = await extract(manga, 'https://myanimelist.net/manga/2/Example', '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});
