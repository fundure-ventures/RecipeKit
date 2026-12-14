import { RecipeEngine } from '../Engine/src/recipe.js';
import recipe from './imdb.json';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';

import { expect, test, describe } from "bun:test";
import { runEngine, findEntry, loadEnvVariables } from '../Engine/utils/test_utils.js';

// Add process.env variables from the .env file
await loadEnvVariables();
const TIMEOUT = parseInt(process.env.TEST_TIMEOUT);

const RECIPE = "imdb.json";
const INPUT = {
    AUTOCOMPLETE: "Medievil",
    URL: "https://m.imdb.com/title/tt0280928/?ref_=fn_ttl_ttl_1"
}

const ENTRY = {TITLE: "MediEvil", SUBTITLE: "1998"};

describe(RECIPE, () => {
    test("--type autocomplete", async () => {

        const results = await runEngine (`videogames/${RECIPE}`, "autocomplete", INPUT.AUTOCOMPLETE);
        const entry = findEntry(results, ENTRY.TITLE, ENTRY.SUBTITLE);
        
        expect(entry.TITLE).toBe(ENTRY.TITLE);
        expect(entry.SUBTITLE).toBe(ENTRY.SUBTITLE);
        expect(entry.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
        expect(entry.URL).toMatch(/^https:\/\/(www|m)\.imdb\.com\/title\/tt\d+\/?.*$/i);
    }, TIMEOUT);

    test("--type url", async () => {
        const result = await runEngine (`videogames/${RECIPE}`, "url", INPUT.URL);

        expect(result.TITLE).toBe(ENTRY.TITLE);
        expect(result.DATE).toBe(ENTRY.SUBTITLE);
        expect(result.TAGS.split(', ')).toContain('PlayStation');
        expect(result.AUTHOR).toContain('Chris Sorrell');
        expect(result.GENRE.split(', ').length).toBeGreaterThan(1);
        expect(result.PRODUCTION_COMPANIES).toContain('SCE Studio Cambridge');
        expect(result.GAME_MODES).toContain('Single-player');
        expect(result.RELEASE_DATE).toMatch(/^1998-\d{2}-\d{2}$/);
        expect(result.VOTE_COUNT).toBeGreaterThan(0);
        expect(result.DESCRIPTION).toBeDefined();
        expect(result.RATING).toBeDefined();
        expect(result.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
    }, TIMEOUT);
});
async function extract(title) {
    const engine = new RecipeEngine();
    engine.set('JSON', { data: { title } });
    await engine.executeSteps(recipe.url_steps.slice(2));
    return engine.getAllVariables();
}

describe('videogame metadata', () => {
    test('one detail request and supported visible fields', () => {
        expect(recipe.engine_version).toBe(27);
        expect(recipe.url_steps.filter(s => s.command === 'api_request')).toHaveLength(1);
        expect(validateRecipeFields(recipe, 'url_steps').size).toBe(0);
    });

    test('exact platform aliases, multiple directors, production roles and game modes', async () => {
        const company = (text, attributes) => ({ node: { company: { companyText: { text } }, attributes } });
        const result = await extract({
            keywords: { edges: ['PlayStation 5', 'ps5', 'windows pc', 'Microsoft Windows', 'playstation exclusive',
                'Nintendo Switch 2', 'multiplayer', 'co-op', 'unrelated'].map(text => ({ node: { text } })) },
            credits: { edges: ['A', 'B', 'A'].map(text => ({ node: { name: { nameText: { text } } } })) },
            companyCredits: { edges: [company('Studio', [{text: 'developed by'}]), company('Publisher', [])] },
            genres: { genres: [{text: 'Adventure'}, {text: 'Action'}] },
            ratingsSummary: { voteCount: 123 },
            releaseYear: { year: 2018 }, releaseDate: { year: 2020, month: 2, day: 29 }
        });
        expect(result).toMatchObject({
            TAGS: 'PlayStation 5, Windows, Nintendo Switch 2', AUTHOR: 'A, B', GENRE: 'Adventure, Action',
            GAME_MODES: 'Multiplayer, Co-op', DEVELOPER: 'Studio', PRODUCTION_COMPANIES: 'Studio, Publisher',
            VOTE_COUNT: 123, DATE: '2018', RELEASE_DATE: '2020-02-29'
        });
    });

    test('missing fields, invalid dates and unrelated keywords do not invent facts', async () => {
        for (const releaseDate of [null, { year: 2021 }, { year: 2021, month: 2, day: 29 }]) {
            const result = await extract({
                titleText: { text: 'Game' }, releaseDate,
                keywords: { edges: [null, { node: { text: 'nintendo' } }] }
            });
            expect(result.TITLE).toBe('Game');
            for (const key of ['RELEASE_DATE','TAGS','GAME_MODES','GENRE','DEVELOPER','AUTHOR','PRODUCTION_COMPANIES']) {
                expect(result[key]).toBe('');
            }
        }
    });
});
