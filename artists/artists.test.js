import { expect, test, describe } from "bun:test";
import { runEngine, findEntry, loadEnvVariables } from '../Engine/utils/test_utils.js';

// Add process.env variables from the .env file
await loadEnvVariables();
const TIMEOUT = parseInt(process.env.TEST_TIMEOUT);

const RECIPE = "apple.json";
const INPUT = {
    AUTOCOMPLETE: "Coldplay",
    URL: "https://music.apple.com/us/artist/coldplay/471744?uo=4"
}

const ENTRY = {TITLE: "Coldplay"};

describe(RECIPE, () => {
    test("--type autocomplete", async () => {
        const results = await runEngine(`artists/${RECIPE}`, "autocomplete", INPUT.AUTOCOMPLETE);
        const entry = findEntry(results, ENTRY.TITLE);

        expect(entry.TITLE).toBe(ENTRY.TITLE);
        expect(entry.URL).toMatch(/^https:\/\/music\.apple\.com\/.+/i);
    }, TIMEOUT);

    test.each([
        [INPUT.URL, ENTRY.TITLE, "us"],
        ["https://music.apple.com/es/artist/amaral/2307408", "Amaral", "es"],
    ])("includes artist artwork, biography and five previews for %s", async (url, name, country) => {
        const result = await runEngine(`artists/${RECIPE}`, "url", url);

        expect(result.AUTHOR).toBe(name);
        expect(result.TITLE).toBe(name);
        expect(result.URL).toContain(`music.apple.com/${country}/artist/`);
        expect(result.GENRE).toBeTruthy();
        expect(result.COVER).toMatch(/^https:\/\/[^/]+\.mzstatic\.com\/\S+\.jpg(?:\?.*)?$/i);
        expect(result.DESCRIPTION.length).toBeGreaterThan(50);
        for (let index = 1; index <= 5; index++) {
            expect(result[`TRACK_TITLE${index}`]).toBeTruthy();
            expect(Number(result[`TRACK_DURATION_MS${index}`])).toBeGreaterThan(0);
            expect(result[`TRACK_PREVIEW_URL${index}`]).toStartWith("https://");
        }
        expect(result.TRACK_TITLE6).toBeUndefined();
    }, TIMEOUT);
});
