import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import songs from '../songs/youtubemusic.json';
import albums from '../albums/youtubemusic.json';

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
    engine.stepExecutor.stepHandlers.api_request = step => {
        const request = new URL(engine.replaceVariablesinString(step.url));
        expect(request.hostname).toBe('www.youtube.com');
        expect(request.searchParams.get('url')).toBe(url.split('&')[0]);
        return { title: 'Album - Fallback', author_name: 'Band - Topic', thumbnail_url: 'https://i.ytimg.com/cover.jpg' };
    };
    return engine.executeRecipe(recipe, 'url_steps', url);
}

test('extracts songs metadata from youtubemusic links', async () => {
    const url = 'https://music.youtube.com/watch?v=abcdefghijk&si=ignore';
    const result = await extract(songs, url, `
        <meta property="og:title" content="Track">
        <meta property="og:description" content="Artist">`);
    expect(result).toMatchObject({"TITLE": "Track", "AUTHOR": "Artist", "URL": "https://music.youtube.com/watch?v=abcdefghijk"});
});

test('uses public songs metadata when shown a consent page', async () => {
    const fields = await extract(songs, 'https://music.youtube.com/watch?v=abcdefghijk&si=ignore', '<h1>Before you continue</h1>');
    expect(fields).toMatchObject({ TITLE: 'Fallback', AUTHOR: 'Band', COVER: 'https://i.ytimg.com/cover.jpg' });
});

test('extracts albums metadata from youtubemusic links', async () => {
    const url = 'https://music.youtube.com/playlist?list=OLAK5uy_music&si=ignore';
    const result = await extract(albums, url, `
        <meta property="og:title" content="Record">
        <meta property="og:description" content="Álbum • Artist">`);
    expect(result).toMatchObject({"TITLE": "Record", "AUTHOR": "Artist", "URL": "https://music.youtube.com/playlist?list=OLAK5uy_music"});
});

test('uses public albums metadata when shown a consent page', async () => {
    const fields = await extract(albums, 'https://music.youtube.com/playlist?list=OLAK5uy_music&si=ignore', '<h1>Before you continue</h1>');
    expect(fields).toMatchObject({ TITLE: 'Fallback', AUTHOR: 'Band', COVER: 'https://i.ytimg.com/cover.jpg' });
});
