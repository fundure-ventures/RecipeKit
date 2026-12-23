import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Log } from "../Engine/src/logger.js";
import { RecipeEngine } from "../Engine/src/recipe.js";
import { validateField } from "../Engine/src/fieldValidator.js";
import { loadEnvVariables } from "../Engine/utils/test_utils.js";
import recipe from "./tmdb.json";

await loadEnvVariables();

describe("TMDB series certification", () => {
  const engine = new RecipeEngine();
  const debug = Log.isDebug;
  const url = "https://www.themoviedb.org/tv/1396-breaking-bad?language=es-ES";
  beforeAll(async () => {
    // The recipe CI job enables debugging, but fixtures must run headless.
    Log.setDebug(false);
    await engine.initialize();
    engine.set("SYSTEM_LANGUAGE", "es-ES");
    engine.browserManager.page.url = () => url;
  });
  afterAll(async () => {
    try { await engine.close(); } finally { Log.setDebug(debug); }
  });

  test("reads the rating on the series page and keeps the existing seasons request", async () => {
    const requests = recipe.url_steps.filter(step => ["load", "api_request"].includes(step.command));
    expect(requests.map(step => step.url)).toEqual(["$INPUT", "$SEASSONS_URL"]);
    for (const name of ["AGE_RATING", "AGE_RATING_COUNTRY"]) {
      const step = recipe.url_steps.find(step => step.output?.name === name);
      expect(step.output.show).toBe(true);
      expect(validateField(step, "url_steps").valid).toBe(true);
    }

    const market = "https://www.justwatch.com/es/serie/example";
    for (const [code, href, country] of [
      ["TP", market, "es"],
      ["16", market, "es"],
      ["TV-14", "https://www.justwatch.com/us/tv-show/example", "us"],
      ["12", "https://www.justwatch.com/esp/serie/example", ""],
      ["7", "https://www.justwatch.com.example.com/es/serie/example", ""],
      ["18", "", ""],
      ["", market, "es"]
    ]) {
      const loads = [];
      engine.browserManager.loadPage = async input => {
        loads.push(input);
        await engine.browserManager.page.setContent(loads.length === 1 ? `
          <div class="facts"><span class="certification">R</span></div>
          <div id="original_header">
            <div class="title"><h2>Example (2008)</h2></div>
            <div class="facts">
              ${code ? `<span class="certification"> ${code} </span>` : ""}
              <span class="genres"><a>Drama</a></span>
            </div>
            <div class="user_score_chart" data-percent="90"></div>
          </div>
          <section class="facts left_column"><div class="social_links">
            <a class="social_link" href="https://example.com/uk/serie/example"></a>
            ${href ? `<a class="social_link" href="${href}"></a>` : ""}
          </div></section>` : `
          <div id="original_header"><div class="facts"><span class="certification">NR</span></div></div>
          <section><div class="season_wrapper"><h2><a>Season 1</a></h2><h4>2008 • 7 Episodes</h4></div></section>`);
      };
      const result = await engine.executeRecipe(recipe, "url_steps", url);
      expect(loads).toEqual([url, "https://www.themoviedb.org/tv/1396-breaking-bad/seasons?language=es-ES"]);
      expect(result.AGE_RATING).toBe(code);
      expect(result.AGE_RATING_COUNTRY).toBe(country);
      expect(result.RATING).toBe("9.0");
      expect(result.SEASON_TITLE1).toBe("Season 1");
      expect(result.SEASON_EPISODES1).toBe("7");
    }
  });
});
