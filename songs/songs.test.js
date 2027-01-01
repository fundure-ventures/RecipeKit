import { expect, test, describe } from "bun:test";
import { RecipeEngine } from "../Engine/src/recipe.js";
import songRecipe from "./apple.json";
import { runEngine, findEntry , loadEnvVariables } from '../Engine/utils/test_utils.js';

// Add process.env variables from the .env file
await loadEnvVariables();
const TIMEOUT = parseInt(process.env.TEST_TIMEOUT);

const RECIPE = "apple.json";
const INPUT = {
    AUTOCOMPLETE: "Smells Like Teen Spirit",
    URL: "https://itunes.apple.com/lookup?id=1440783625"
}

const ENTRY = {TITLE: "Smells Like Teen Spirit", SUBTITLE: "Nirvana"};

describe(RECIPE, () => {
    test("--type autocomplete", async () => {

        const results = await runEngine(`songs/${RECIPE}`, "autocomplete", INPUT.AUTOCOMPLETE);
        const entry = findEntry(results, ENTRY.TITLE, ENTRY.SUBTITLE);

		expect(entry.TITLE).toBe(ENTRY.TITLE);
		expect(entry.SUBTITLE).toBe(ENTRY.SUBTITLE);
		expect(entry.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
		expect(entry.URL).toMatch(/^https:\/\/itunes\.apple\.com\/.+/i);
	}, TIMEOUT);

	test("--type url", async () => {
		const result = await runEngine(`songs/${RECIPE}`, "url", INPUT.URL);

		expect(result.TITLE).toBe(ENTRY.TITLE);
		expect(result.AUTHOR).toBe(ENTRY.SUBTITLE);
		expect(result.DATE).toBeDefined();
		expect(result.GENRE).toBeDefined();
		expect(result.PRICE).toMatch(/^[0-9]+(?:\.[0-9]+)? USD$/);
		expect(result.ALBUM).toBe("Nevermind");
		expect(result.TRACK_TITLE1).toBe(result.TITLE);
		expect(result.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
	}, TIMEOUT);

    test.each([
        [{ trackPrice: 1.29, currency: "EUR", collectionPrice: 9.99 }, "1.29 EUR"],
        [{ trackPrice: 0.99, currency: "USD" }, "0.99 USD"],
        [{ trackPrice: 250, currency: "JPY" }, "250 JPY"],
        [{ trackPrice: -1, currency: "USD" }, ""],
        [{ trackPrice: 1.29 }, ""],
        [{ trackPrice: 1.29, currency: "€" }, ""],
        [{ collectionPrice: 9.99, currency: "EUR" }, ""],
    ])("returns a complete song price for %j", async (song, expected) => {
        const engine = new RecipeEngine();
        engine.set("JSON", { results: [song, { trackPrice: 0.79, currency: "GBP" }] });
        const start = songRecipe.url_steps.findIndex(step => step.locator === "results.[0].trackPrice");
        const end = songRecipe.url_steps.findIndex(step => step.output?.name === "PRICE");
        await engine.executeSteps(songRecipe.url_steps.slice(start, end + 1));
        expect(engine.get("PRICE")).toBe(expected);
    });

    test.each([
        ["https://music.apple.com/es/album/1989/12345?uo=4&i=67890#?i=111", "67890"],
        ["https://music.apple.com/es/album/example/12345?id=333&i=67890&uo=4", "67890"],
        ["https://music.apple.com/es/song/67890/?uo=4", "67890"],
        ["https://music.apple.com/es/album/example/12345", "0"],
        ["https://music.apple.com/es/album/example/12345?i=123abc", "0"],
        ["https://music.apple.com/es/album/example/12345#?i=67890", "0"],
    ])("only requests a song ID from the path or query of %s", async (input, id) => {
        const engine = new RecipeEngine();
        engine.setInput(input);
        const request = songRecipe.url_steps.findIndex(step => step.command === "api_request");
        await engine.executeSteps(songRecipe.url_steps.slice(0, request));
        expect(engine.get("APIURL")).toBe(`https://itunes.apple.com/lookup?id=${id}&country=es`);
    });

    test.each([
        "https://itunes.apple.com/search?media=music&entity=song&term=Coldplay",
        "https://itunes.apple.com/lookup?country=gb&id=12345&lang=en_gb",
    ])("preserves existing API requests for %s", async input => {
        const engine = new RecipeEngine();
        engine.setInput(input);
        const request = songRecipe.url_steps.findIndex(step => step.command === "api_request");
        await engine.executeSteps(songRecipe.url_steps.slice(0, request));
        expect(engine.get("APIURL")).toBe(input);
    });

    test.each([
        "https://music.apple.com/es/album/marta-sebas-guille-y-los-demas/699849756?i=699851704&uo=4",
        "https://music.apple.com/es/song/marta-sebas-guille-y-los-demas/699851704",
        "https://itunes.apple.com/lookup?id=699851704&country=es",
    ])("keeps the song ID and storefront for %s", async url => {
        const result = await runEngine(`songs/${RECIPE}`, "url", url);
        expect(result.AUTHOR).toBe("Amaral");
        expect(result.ALBUM).toBe("Pájaros en la Cabeza");
        expect(result.URL).toContain("music.apple.com/es/");
        expect(result.URL).toContain("i=699851704");
        expect(result.TRACK_TITLE1).toBe("Marta, Sebas, Guille y los Demás");
        expect(Number(result.TRACK_DURATION_MS1)).toBeGreaterThan(200_000);
        expect(result.TRACK_PREVIEW_URL1).toStartWith("https://");
        expect(result.TRACK_TITLE2).toBeUndefined();
    }, TIMEOUT);
});
