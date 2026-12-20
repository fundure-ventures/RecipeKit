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
    expect(recipe.engine_version).toBe(30);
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

function game(data) {
    return extract(videogames, 'https://www.igdb.com/games/portal-2', `
        <meta property="og:title" content="Portal 2 (2011) | IGDB.com">
        <script type="application/ld+json">${JSON.stringify({ '@type': 'VideoGame', ...data })}</script>
        <script type="application/ld+json">{"@type":"BreadcrumbList"}</script>`);
}

test('projects one game into the same platform, metadata and credit fields as IMDb', async () => {
    const result = await game({
        aggregateRating: { ratingValue: 9.1, bestRating: 10, ratingCount: 4573 },
        gamePlatform: ['Mac', 'PlayStation 3', 'PlayStation 3', 'PC (Microsoft Windows)', 'Xbox Series X|S', 'Linux'].map(name => ({ name })),
        genre: [' Platform ', 'Puzzle', 'Adventure', 'Puzzle'],
        playMode: ['http://schema.org/SinglePlayer', 'https://schema.org/MultiPlayer', 'http://schema.org/CoOp'],
        author: [{ '@type': 'Organization', name: 'Valve' }],
        publisher: [{ name: 'Valve' }, { name: 'Electronic Arts' }, { name: 'Valve' }],
        datePublished: '2011-04-18', sdDatePublished: '2026-12-01',
        sdPublisher: { name: 'IGDB' }, actor: [{ name: 'An actor' }]
    });
    expect(result).toMatchObject({
        TITLE: 'Portal 2', DATE: '2011', RELEASE_DATE: '2011-04-18', GENRE: 'Platform, Puzzle, Adventure',
        GAME_MODES: 'Single-player, Multiplayer, Co-op', RATING: '9.1',
        GAME_DEVELOPERS: 'Valve', PRODUCTION_COMPANIES: 'Valve, Electronic Arts',
        TAGS: 'Mac, PlayStation 3, PC (Microsoft Windows), Xbox Series X|S, Linux'
    });
    expect(result.AUTHOR || '').toBe('');
    expect(videogames.url_steps.find(step => step.output?.name === 'JSON_LD').output.show).toBe(false);
});

test('keeps explicit directors separate and accepts a standalone publisher', async () => {
    const result = await game({
        publisher: { name: 'Publisher' }, director: [{ name: 'Director' }],
        author: [{ name: 'Studio' }], aggregateRating: { ratingValue: 10, bestRating: 10 },
        playMode: ['http://schema.org/SinglePlayer', 'https://example.com/Other']
    });
    expect(result).toMatchObject({ AUTHOR: 'Director', GAME_DEVELOPERS: 'Studio',
        PRODUCTION_COMPANIES: 'Publisher', RATING: '10', GAME_MODES: 'Single-player' });
});

test('leaves unavailable fields empty and never imports the page publisher or a review score', async () => {
    const result = await game({
        datePublished: '2011', sdPublisher: { name: 'IGDB' },
        review: [{ author: { name: 'Reviewer' }, reviewRating: { ratingValue: 5 } }]
    });
    expect(result.DATE).toBe('2011');
    for (const key of ['RATING', 'RELEASE_DATE', 'TAGS', 'GENRE', 'GAME_MODES', 'GAME_DEVELOPERS', 'PRODUCTION_COMPANIES', 'AUTHOR']) {
        expect(result[key] || '', key).toBe('');
    }
});

test('rejects a score on an incompatible scale', async () => {
    const result = await game({ aggregateRating: { ratingValue: 5, bestRating: 5 } });
    expect(result.RATING || '').toBe('');
});
