import { describe, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import recipe from './steam.json';

const store = 'https://store.steampowered.com/app/620';
const cdn = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/';

// Replay both Steam responses without a browser, a network connection or global fetch mocks.
async function extract(item, details, url = store, language = 'es', locale = '') {
    const engine = new RecipeEngine();
    engine.setInput(url);
    engine.set('SYSTEM_REGION', 'ES');
    engine.set('SYSTEM_LANGUAGE', language);
    engine.set('SYSTEM_LOCALE', locale);
    const requests = [];
    engine.stepExecutor.stepHandlers.api_request = step => {
        requests.push(new URL(engine.replaceVariablesinString(step.url)));
        return step.output.name === 'BROWSE'
            ? { response: { store_items: item ? [item] : [] } }
            : { 620: { success: !!details, data: details } };
    };
    await engine.executeSteps(recipe.url_steps);
    const fields = recipe.url_steps.filter(step => step.output.show).map(step => step.output.name);
    return { result: Object.fromEntries(fields.map(key => [key, engine.get(key)])), requests };
}

describe('Steam store links', () => {
    test('keeps IMDb search and uses only supported detail fields', () => {
        expect(recipe.list_type).toBe('videogames');
        expect(recipe.autocomplete_steps).toBeNull();
        expect(recipe.urls.every(prefix => prefix.endsWith('store.steampowered.com/app/'))).toBe(true);
        expect(validateRecipeFields(recipe, 'url_steps').size).toBe(0);
    });

    test('keeps the canonical link, portrait, studio credits and player modes', async () => {
        const { result, requests } = await extract({
            type: 0, name: 'Portal 2',
            assets: { library_capsule_2x: 'a1b2/library_capsule_2x.jpg', library_capsule: 'library.jpg', header: 'header.jpg' },
            basic_info: { short_description: 'Solve puzzles', developers: [{ name: 'First' }, { name: 'Second' }] }
        }, {
            release_date: { date: '18 Apr, 2011' },
            platforms: { windows: true, mac: false, linux: true },
            genres: [{ description: 'Action' }, { description: 'Adventure' }],
            categories: [2, 1, 9, 22, 23, 62].map(id => ({ id }))
        }, store + '/Portal_2/?l=spanish&utm_source=private#extras');

        expect(result).toEqual({
            URL: store, TITLE: 'Portal 2', DESCRIPTION: 'Solve puzzles',
            COVER: cdn + 'a1b2/library_capsule_2x.jpg',
            PRODUCTION_COMPANIES: 'First, Second', GAME_MODES: 'Single-player, Multiplayer, Co-op',
            GENRE: 'Action, Adventure', TAGS: 'Windows, Linux', DATE: '2011', RELEASE_DATE: '2011-04-18'
        });
        expect(requests.map(url => url.host)).toEqual(['api.steampowered.com', 'store.steampowered.com']);
        expect(JSON.parse(requests[0].searchParams.get('input_json'))).toMatchObject({
            ids: [{ appid: 620 }], context: { country_code: 'ES', language: 'spanish' }
        });
        expect(requests[1].searchParams.get('appids')).toBe('620');
        expect(requests.join(' ')).not.toContain('private');
    });

    test('accepts an Android locale and defaults to English for unsupported languages', async () => {
        for (const [locale, expected] of [['fr_FR', 'french'], ['xx_YY', 'english']]) {
            const { requests } = await extract(null, null, store, '', locale);
            const params = JSON.parse(requests[0].searchParams.get('input_json'));
            expect(params.context.language).toBe(expected);
        }
    });

    test('supports legacy art, numeric booleans and US dates', async () => {
        const { result } = await extract({
            type: 0, assets: { library_capsule: 'library_600x900.jpg', header: 'header.jpg' }
        }, {
            platforms: { windows: 0, mac: 1, linux: 1 },
            release_date: { date: 'Jul 9, 2013' }, categories: [{ id: 1 }, { id: 22 }]
        }, 'http://store.steampowered.com/app/620?snr=1');
        expect(result).toMatchObject({
            URL: store, COVER: cdn + 'library_600x900.jpg', RELEASE_DATE: '2013-07-09',
            TAGS: 'macOS, Linux', GAME_MODES: 'Multiplayer', GENRE: '', PRODUCTION_COMPANIES: ''
        });
    });

    test('keeps the preview when details are missing and rejects unsafe artwork paths', async () => {
        const { result } = await extract({
            type: 0, name: 'Game', assets: { library_capsule: '../other.jpg', header: 'header.jpg' }
        });
        expect(result).toMatchObject({ TITLE: 'Game', COVER: cdn + 'header.jpg', DATE: '', TAGS: '', GAME_MODES: '' });
    });

    test('does not invent dates, modes or images for incomplete listings', async () => {
        for (const date of ['Q4 2027', 'Coming soon', 'Oct 2027']) {
            const { result } = await extract({ type: 0 }, { release_date: { date }, categories: [{ id: 22 }] });
            expect(result.DATE).toBe(date.endsWith('2027') ? '2027' : '');
            expect(result).toMatchObject({ RELEASE_DATE: '', GAME_MODES: '', COVER: '' });
        }
    });

    test('avoids game metadata on software and unavailable apps', async () => {
        for (const item of [{ type: 6, name: 'Tool' }, undefined]) {
            const { result } = await extract(item, { platforms: { windows: true }, categories: [{ id: 2 }] });
            expect(result).toMatchObject({ TAGS: '', GAME_MODES: '', GENRE: '', COVER: '' });
        }
    });

    test('does not extract an ID from a bundle, query, foreign host or malformed path', async () => {
        for (const url of [store + 'abc', store.replace('/app/', '/bundle/'), 'https://example.org/?next=' + store]) {
            const { result, requests } = await extract(null, null, url);
            expect(result.URL).toBe('');
            expect(requests.join(' ')).not.toContain('620');
        }
    });
});
