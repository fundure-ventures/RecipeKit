import { expect, test, describe } from "bun:test";
import { RecipeEngine } from "../Engine/src/recipe.js";
import albumRecipe from "./apple.json";
import { runEngine, findEntry, loadEnvVariables } from '../Engine/utils/test_utils.js';

// Add process.env variables from the .env file
await loadEnvVariables();
const TIMEOUT = parseInt(process.env.TEST_TIMEOUT);

const RECIPE = "apple.json";
const INPUT = {
    AUTOCOMPLETE: "Born to Run",
    URL: "https://music.apple.com/us/album/born-to-run/310730204?uo=4"
}
const ENTRY = { TITLE: "Born to Run", SUBTITLE: "Bruce Springsteen" };

describe(RECIPE, () => {
  test("--type autocomplete", async() => {
   
    const results = await runEngine(`albums/${RECIPE}`, "autocomplete", INPUT.AUTOCOMPLETE);
    const entry = findEntry(results, ENTRY.TITLE, ENTRY.SUBTITLE);
    
    expect(entry.TITLE).toBe(ENTRY.TITLE);
    expect(entry.SUBTITLE).toBe(ENTRY.SUBTITLE);
    expect(entry.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
    expect(entry.URL).toMatch(/^https:\/\/music\.apple\.com\/[a-z]{2}\/album\/[^\/]+\/\d+(\?uo=4)?$/i);
  }, TIMEOUT);

  test.each([
    INPUT.URL,
    INPUT.URL.replace("/us/", "/en/"),
    INPUT.URL.replace("/us/", "/"),
  ])("returns album and song details for %s", async url => {
    const result = await runEngine(`albums/${RECIPE}`, "url", url);

    expect(result.TITLE).toBe(ENTRY.TITLE);
    expect(result.DATE).toBe("1975");
    expect(result.GENRE).toBe("Rock");
    expect(result.AUTHOR).toBe(ENTRY.SUBTITLE);
    expect(result.TRACK_TITLE1).toBe("Thunder Road");
    expect(result.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);

  }, TIMEOUT);

  test.each([
    ["https://music.apple.com/es/album/1989/1440935467?i=1440935469", "es"],
    ["https://music.apple.com/gb/album/example/1440935467/#notes", "gb"],
    ["https://itunes.apple.com/album/id1440935467?uo=4", "us"],
    ["https://itunes.apple.com/search?term=1440935467&country=ca", "ca"],
  ])("keeps the album ID and storefront for %s", async (input, country) => {
    const engine = new RecipeEngine();
    engine.setInput(input);
    const request = albumRecipe.url_steps.findIndex(step => step.command === "api_request");
    await engine.executeSteps(albumRecipe.url_steps.slice(0, request));
    expect(engine.get("APIURL")).toBe(
      `https://itunes.apple.com/lookup?id=1440935467&entity=song&country=${country}`
    );
  });

  test.each([
    [{ collectionPrice: 9.99, currency: "EUR" }, "9.99 EUR"],
    [{ collectionPrice: 9.99, currency: "USD" }, "9.99 USD"],
    [{ collectionPrice: 1500, currency: "JPY" }, "1500 JPY"],
    [{ collectionPrice: -1, currency: "USD" }, ""],
    [{ collectionPrice: 9.99 }, ""],
    [{ currency: "EUR" }, ""],
  ])("returns a complete album price for %j", async (album, expected) => {
    const engine = new RecipeEngine();
    engine.set("JSON", { results: [album, { trackPrice: 1.29, currency: "GBP" }] });
    const start = albumRecipe.url_steps.findIndex(step => step.locator === "results.[0].collectionPrice");
    const end = albumRecipe.url_steps.findIndex(step => step.output?.name === "PRICE");
    await engine.executeSteps(albumRecipe.url_steps.slice(start, end + 1));
    expect(engine.get("PRICE")).toBe(expected);
  });

  test("keeps track indexes when the catalog is partial or a preview is missing", async () => {
    const engine = new RecipeEngine();
    engine.set("JSON", {
      results: [
        { trackCount: 3 },
        { trackName: "First" },
        { trackName: "Second", trackTimeMillis: 132000, previewUrl: "https://example.com/preview" },
      ],
    });
    const firstTrackStep = albumRecipe.url_steps.findIndex(step => step.output?.name === "TRACK_COUNT");
    await engine.executeSteps(albumRecipe.url_steps.slice(firstTrackStep));

    expect(Number(engine.get("TRACK_COUNT"))).toBe(3);
    expect(engine.get("TRACK_TITLE1")).toBe("First");
    expect(engine.get("TRACK_PREVIEW_URL1")).toBe("");
    expect(engine.get("TRACK_TITLE2")).toBe("Second");
    expect(Number(engine.get("TRACK_DURATION_MS2"))).toBe(132000);
    expect(engine.get("TRACK_PREVIEW_URL2")).toBe("https://example.com/preview");
    expect(engine.get("TRACK_TITLE3")).toBe("");
  });

  test("returns songs and previews from the album storefront", async () => {
    const url = "https://music.apple.com/es/album/de-las-canciones-infinitas/6836433499";
    const result = await runEngine(`albums/${RECIPE}`, "url", url);
    const titles = Object.keys(result).filter(key => /^TRACK_TITLE\d+$/.test(key));

    expect(result.TITLE).toBe("De las Canciones Infinitas");
    expect(Number(result.TRACK_COUNT)).toBe(12);
    expect(titles).toHaveLength(12);
    expect(Object.keys(result).filter(key => /^TRACK_.*\d+$/.test(key)).sort()).toEqual(
      titles.flatMap(key => [
        key,
        key.replace("TRACK_TITLE", "TRACK_DURATION_MS"),
        key.replace("TRACK_TITLE", "TRACK_PREVIEW_URL"),
      ]).sort()
    );
    expect(result.TRACK_TITLE1).toBe("Viento de Cara");
    for (let index = 1; index <= titles.length; index += 1) {
      expect(Number(result[`TRACK_DURATION_MS${index}`])).toBeGreaterThan(30_000);
    }
    expect(result.TRACK_PREVIEW_URL1).toMatch(/^https:\/\//);
    expect(result.TRACK_TITLE12).toBe("Tecnicolor");
  }, TIMEOUT);
});

