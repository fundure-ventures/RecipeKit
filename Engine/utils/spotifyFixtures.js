import { afterAll, beforeAll, expect, test } from "bun:test";
import { validateRecipeFields } from "../src/fieldValidator.js";
import { Log } from "../src/logger.js";
import { RecipeEngine } from "../src/recipe.js";
import { loadEnvVariables } from "./test_utils.js";

await loadEnvVariables();

// Exercise real selectors against local markup without depending on live charts or a Spotify session.
export function spotifyFixture(recipe, resource) {
  const browser = new RecipeEngine().browserManager;
  const debug = Log.isDebug;
  const origin = "https://open.spotify.com/";
  const id = "4m2880jivSbbyEGAKfITCa";

  beforeAll(async () => {
    Log.setDebug(false);
    await browser.initialize();
    await browser.page.setOfflineMode(true);
  });

  afterAll(async () => {
    try {
      await browser.close();
    } finally {
      Log.setDebug(debug);
    }
  });

  test("matches only its resource type and leaves autocomplete to the existing catalog", async () => {
    expect(recipe.autocomplete_steps).toBeNull();
    expect(validateRecipeFields(recipe, "url_steps").size).toBe(0);
    for (const locale of ["", "intl-es/", "intl-it/", "intl-pt/"]) {
      for (const kind of ["album", "artist", "track", "playlist", "show", "episode"]) {
        const input = origin + locale + kind + "/" + id;
        expect(recipe.urls.some(prefix => input.startsWith(prefix))).toBe(kind === resource);
      }
    }
    const engine = new RecipeEngine();
    const beforeLoad = recipe.url_steps.slice(0, recipe.url_steps.findIndex(step => step.command === "load"));
    for (const path of [resource + "/invalid", resource + "/" + id + "/extra", "playlist/" + id]) {
      engine.setInput(origin + path);
      await engine.executeSteps(beforeLoad);
      expect(engine.get("URL")).toBe("");
    }
  });

  return async (html, locale = "intl-it/") => {
    const engine = new RecipeEngine();
    engine.browserManager.page = browser.page;
    const loads = [];
    engine.browserManager.loadPage = async target => {
      loads.push(target);
      await browser.page.setContent(html);
    };
    const input = origin + locale + resource + "/" + id + "/?si=share-token#fragment";
    const result = await engine.executeRecipe(recipe, "url_steps", input);
    expect(loads).toEqual([origin + resource + "/" + id]);
    expect(result.URL).toBe(loads[0]);
    expect(Object.keys(result).some(key => key.startsWith("TRACK_PREVIEW_URL"))).toBe(false);
    return result;
  };
}
