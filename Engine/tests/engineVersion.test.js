import { Glob } from 'bun';
import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import engine from '../package.json';
import lock from '../package-lock.json';

const root = resolve(import.meta.dir, '../..');
const scriptOutputs = new Set(['JSON_LD', 'TIKTOK_POST']);

test('the generator and lockfile agree on an engine with JSON string lists', () => {
    expect(Number.isSafeInteger(Number(engine.version))).toBe(true);
    expect(Number(engine.version)).toBeGreaterThanOrEqual(30);
    expect(lock.version).toBe(engine.version);
    expect(lock.packages[''].version).toBe(engine.version);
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
