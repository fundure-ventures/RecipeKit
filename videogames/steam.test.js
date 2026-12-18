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
            price_overview: { currency: 'EUR', initial_formatted: '9,69€', final_formatted: '1,93€', discount_percent: 80 },
            platforms: { windows: true, mac: false, linux: true },
            genres: [{ description: 'Action' }, { description: 'Adventure' }],
            categories: [2, 1, 9, 22, 23, 62].map(id => ({ id }))
        }, store + '/Portal_2/?l=spanish&utm_source=private#extras');

        expect(result).toEqual({
            URL: store, TITLE: 'Portal 2', DESCRIPTION: 'Solve puzzles', PRICE: '1,93€', ORIGINAL_PRICE: '9,69€', DISCOUNT_PERCENT: '80',
            COVER: cdn + 'a1b2/library_capsule_2x.jpg',
            PRODUCTION_COMPANIES: 'First, Second', GAME_MODES: 'Single-player, Multiplayer, Co-op',
            GENRE: 'Action, Adventure', TAGS: 'Windows, Linux', DATE: '2011', RELEASE_DATE: '2011-04-18'
        });
        expect(requests.map(url => url.host)).toEqual(['api.steampowered.com', 'store.steampowered.com']);
        expect(JSON.parse(requests[0].searchParams.get('input_json'))).toMatchObject({
            ids: [{ appid: 620 }], context: { country_code: 'ES', language: 'spanish' }
        });
        expect(requests[1].searchParams.get('appids')).toBe('620');
        expect(requests[1].searchParams.get('cc')).toBe('ES');
        expect(requests[1].searchParams.get('filters').split(',')).toContain('price_overview');
        expect(requests.join(' ')).not.toContain('private');
    });

    test('preserves a regular regional price and never substitutes the original amount or zero', async () => {
        const { result } = await extract({ type: 0 }, { price_overview: { final_formatted: '¥ 1,200' } });
        expect(result.PRICE).toBe('¥ 1,200');
        for (const data of [undefined, {}, { is_free: true }, { price_overview: { initial_formatted: '9,69€' } }]) {
            const { result } = await extract({ type: 0 }, data);
            expect(result.PRICE).toBe('');
        }
    });

    test('shows a discount only with a final amount, an original amount and a valid percentage', async () => {
        const amounts = { initial_formatted: '$20.00', final_formatted: '$15.00' };
        for (const offer of [
            { ...amounts, discount_percent: 0 }, { ...amounts, discount_percent: 101 },
            { ...amounts, discount_percent: -5 }, amounts,
            { discount_percent: 25, initial_formatted: '$20.00' },
            { discount_percent: 25, final_formatted: '$15.00' }
        ]) {
            const { result } = await extract({ type: 0 }, { price_overview: offer });
            expect(result).toMatchObject({ PRICE: offer.final_formatted ?? '', ORIGINAL_PRICE: '', DISCOUNT_PERCENT: '' });
        }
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
            const { result } = await extract(item, { price_overview: { final_formatted: '9,99€' }, platforms: { windows: true }, categories: [{ id: 2 }] });
            expect(result).toMatchObject({ TAGS: '', GAME_MODES: '', GENRE: '', COVER: '', PRICE: '' });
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
