import { Glob } from "bun";
import { expect, test } from "bun:test";
import { resolve } from "node:path";
import engine from "../package.json";
import { Engine } from "../engine.js";
import { storesURLOnly } from "../src/urlItem.js";
import fields from "../../schema/fields.json";
import items from "../../schema/url_items.json";
import legacy from "../../generic/fragranticacom.json";

const root = resolve(import.meta.dir, "../..");

test("engine 33 keeps the legacy edition recipe and adds URL-only item declarations", async () => {
    expect(Number(engine.version)).toBeGreaterThanOrEqual(33);
    expect(legacy.engine_version).toBe(26);
    expect(legacy.url_steps[0].config.item_type).toBeUndefined();
    const seen = new Set();
    for await (const path of new Glob("generic/engine-33/*.json").scan({cwd: root})) {
        const recipe = await Bun.file(resolve(root, path)).json();
        const {recipe_shortcut: shortcut, url_steps: steps} = recipe;
        const type = steps[0].config?.item_type;
        const spec = items[type];
        const mode = spec?.providers[shortcut];
        expect(mode, path).toBeDefined();
        expect(seen.has(shortcut), path).toBe(false);
        seen.add(shortcut);
        expect(recipe.engine_version).toBe(33);
        expect(recipe.list_type).toBe("generic");
        expect(recipe.autocomplete_steps).toBeNull();
        expect(recipe.urls.length).toBeGreaterThan(0);
        for (const prefix of recipe.urls) expect(prefix).toMatch(/^https:\/\/[a-z0-9.-]+\/[^*?#\s]+$/);
        // The server maps missing or empty headers to [], which iOS cannot decode as a dictionary.
        expect(recipe.headers["User-Agent"]).toBeTruthy();
        expect(recipe.headers["Accept-Language"]).toBeTruthy();
        expect(JSON.stringify(recipe).match(/"item_type":/g)).toHaveLength(1);
        const requests = steps.filter(s => s.command === "load" || s.command === "api_request");
        if (mode === "url") {
            expect(storesURLOnly(recipe)).toBe(true);
            expect(requests).toEqual([]);
        } else {
            expect(mode).toBe("page");
            expect(requests).toEqual([steps[0]]);
            expect(steps[0]).toMatchObject({command:"load", url:"$INPUT"});
        }
        const keys = steps.filter(s => s.output?.show).map(s => s.output.name);
        expect(keys).toContain("URL");
        for (const key of keys) {
            expect(spec.fields[key], path).toBeTruthy();
            expect(fields.url_fields[key], path).toBeDefined();
        }
    }
    expect([...seen].sort()).toEqual(Object.values(items).flatMap(spec => Object.keys(spec.providers)).sort());
});

test("URL-only recipes do not start a browser or touch browser headers in the CLI", async () => {
    const input = "https://ibdb.com/broadway-show/hamlet-123?ref=$INPUT#cast";
    const calls = [];
    const engine = {
        initialize: () => calls.push("start"),
        close: () => calls.push("close"),
        executeRecipe: (_recipe, kind, value) => ({URL: value})
    };
    const output = await new Engine().executeRecipe(resolve(root, "generic/engine-33/ibdb.json"), "url", input, engine);
    expect(output.results.URL).toBe(input);
    expect(calls).toEqual([]);
});
