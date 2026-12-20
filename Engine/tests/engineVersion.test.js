import { Glob } from 'bun';
import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import engine from '../package.json';

const root = resolve(import.meta.dir, '../..');
const scriptOutputs = new Set(['JSON_LD', 'TIKTOK_POST']);

test('the engine advertises support for hidden script metadata', () => {
    expect(Number.isSafeInteger(Number(engine.version))).toBe(true);
    expect(Number(engine.version)).toBeGreaterThanOrEqual(28);
});

test('recipes using hidden script metadata require engine 28 or later', async () => {
    for await (const path of new Glob('*/*.json').scan({ cwd: root })) {
        if (path.startsWith('Engine/') || path.startsWith('node_modules/')) continue;
        const recipe = await Bun.file(resolve(root, path)).json();
        if (!recipe.recipe_shortcut) continue;
        const steps = [...(recipe.autocomplete_steps ?? []), ...(recipe.url_steps ?? [])];
        for (const step of steps) {
            if (step.command !== 'store_text' || !scriptOutputs.has(step.output?.name)) continue;
            expect(step.output.show, path).toBe(false);
            expect(recipe.engine_version, path).toBeGreaterThanOrEqual(28);
        }
    }
});
