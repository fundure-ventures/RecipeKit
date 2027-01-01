import { Glob } from 'bun';
import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import engine from '../package.json';
import lock from '../package-lock.json';

const root = resolve(import.meta.dir, '../..');
const scriptOutputs = new Set(['JSON_LD', 'TIKTOK_POST']);

test('the generator and lockfile agree on an engine with multi-recipe domain selection', () => {
    expect(Number.isSafeInteger(Number(engine.version))).toBe(true);
    expect(Number(engine.version)).toBeGreaterThanOrEqual(31);
    expect(lock.version).toBe(engine.version);
    expect(lock.packages[''].version).toBe(engine.version);
});

test.each([
    ['youtubemusic', 'songs', 'albums'],
    ['myanimelist', 'anime', 'manga'],
    ['netflix', 'movies', 'tv_shows'],
])('%s requires engine 31 for both topics on a cold domain lookup', async (provider, first, second) => {
    const [a, b] = await Promise.all([first, second].map(async topic => {
        const recipe = await Bun.file(resolve(root, topic, provider + '.json')).json();
        expect(recipe.engine_version).toBe(31);
        expect(recipe.list_type).toBe(topic);
        expect(recipe.urls.length).toBeGreaterThan(0);
        return recipe.urls;
    }));
    if (provider === 'netflix') {
        // Only the destination topic distinguishes these title URLs.
        expect(a).toEqual(b);
    } else {
        expect(a.some(x => b.some(y => x.startsWith(y) || y.startsWith(x)))).toBe(false);
    }
});

test('recipe minimums cover string lists, native product galleries and hidden script metadata', async () => {
    for await (const path of new Glob('*/*.json').scan({ cwd: root })) {
        if (path.startsWith('Engine/') || path.startsWith('node_modules/')) continue;
        const recipe = await Bun.file(resolve(root, path)).json();
        if (!recipe.recipe_shortcut) continue;
        if (recipe.recipe_shortcut === 'ikea_generic') {
            expect(recipe.list_type, path).toBe('generic');
            expect(recipe.engine_version, path).toBeGreaterThanOrEqual(29);
        }
        const steps = [...(recipe.autocomplete_steps ?? []), ...(recipe.url_steps ?? [])];
        for (const step of steps) {
            if (step.command === 'json_store_text' && step.locator?.endsWith('.*')) {
                expect(recipe.engine_version, path).toBeGreaterThanOrEqual(30);
            }
            if (step.command !== 'store_text' || !scriptOutputs.has(step.output?.name)) continue;
            expect(step.output.show, path).toBe(false);
            expect(recipe.engine_version, path).toBeGreaterThanOrEqual(28);
        }
    }
});
