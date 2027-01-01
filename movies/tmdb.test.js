import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Log } from "../Engine/src/logger.js";
import { RecipeEngine } from "../Engine/src/recipe.js";
import { validateField } from "../Engine/src/fieldValidator.js";
import { loadEnvVariables } from "../Engine/utils/test_utils.js";
import recipe from "./tmdb.json";

await loadEnvVariables();

describe("TMDB movie details", () => {
  const engine = new RecipeEngine();
  const debug = Log.isDebug;
  beforeAll(async () => {
    // The recipe CI job enables debugging, but fixtures must run headless.
    Log.setDebug(false);
    await engine.initialize();
  });
  afterAll(async () => {
    try { await engine.close(); } finally { Log.setDebug(debug); }
  });

  test("reads only the detail page and preserves the existing score and duration", async () => {
    const requests = recipe.url_steps.filter(step => ["load", "api_request"].includes(step.command));
    expect(requests.map(step => step.url)).toEqual(["$INPUT"]);
    for (const name of ["AGE_RATING", "AGE_RATING_COUNTRY", "RELEASE_DATE"]) {
      const step = recipe.url_steps.find(step => step.output?.name === name);
      expect(step.output.show).toBe(true);
      expect(validateField(step, "url_steps").valid).toBe(true);
    }

    const url = "https://www.themoviedb.org/movie/603-the-matrix?language=es-ES";
    for (const [code, release, country] of [
      ["18", "25/6/1999 (ES)", "ES"],
      ["Ai", "1/1/2025 (ES)", "ES"],
      ["7i", "1/1/2025 (ES)", "ES"],
      ["PG-13", "1/1/2025 (US)", "US"],
      ["12", "1/1/2025", ""],
      ["7", "1/1/2025 (ESP)", ""],
      ["12", "", ""],
      ["", "1/1/2025 (ES)", ""]
    ]) {
      let loads = 0;
      engine.browserManager.loadPage = async input => {
        expect(input).toBe(url);
        loads++;
        await engine.browserManager.page.setContent(`
          <div class="facts"><span class="certification">R</span><span class="release">(US)</span></div>
          <div id="original_header">
            <div class="title"><h2>Example (1999)</h2></div>
            <div class="facts">
              ${code ? `<span class="certification"> ${code} </span>` : ""}
              ${release ? `<span class="release"> ${release} </span>` : ""}
              <span class="runtime">2h 18m</span>
            </div>
            <div class="user_score_chart" data-percent="82"></div>
          </div>`);
      };
      const result = await engine.executeRecipe(recipe, "url_steps", url);
      expect(loads).toBe(1);
      expect(result.AGE_RATING).toBe(code);
      expect(result.AGE_RATING_COUNTRY).toBe(country);
      expect(result.RELEASE_DATE).toBe("");
      expect(result.DURATION).toBe("2h 18m");
      expect(result.RATING).toBe("8.2");
    }
  });

  test("keeps the catalog date independent of the year and local certification", async () => {
    expect(recipe.engine_version).toBeGreaterThanOrEqual(28);
    const url = "https://www.themoviedb.org/movie/1422441-5-minutos-mas?language=en-US";
    for (const [type, raw, expected] of [
      ["Movie", "2027-01-22", "2027-01-22"],
      ["Movie", "2028-02-29", "2028-02-29"],
      ["Movie", "2000-02-29", "2000-02-29"],
      ["Movie", "2027-11", "2027-11"],
      ["Movie", "2027", ""],
      ["Movie", "2027-13", ""],
      ["Movie", "2027-04-31", ""],
      ["Movie", "1900-02-29", ""],
      ["Movie", "2027-02-29", ""],
      ["Movie", "01/02/2027", ""],
      ["Movie", "2027-01-22|$INPUT", ""],
      ["Movie", { year: 2027 }, ""],
      ["Movie", null, ""],
      ["Movie", undefined, ""],
      ["WebSite", "2027-01-22", ""]
    ]) {
      engine.browserManager.loadPage = async () => {
        const document = JSON.stringify({ "@type": type, datePublished: raw });
        await engine.browserManager.page.setContent(`
          <script type="application/ld+json">${document}</script>
          <script type="application/ld+json">{"@type":"WebSite","datePublished":"2001-01-01"}</script>
          <div id="original_header">
            <div class="title"><h2>Example (2027)</h2></div>
            <div class="facts"><span class="release">01/02/2027 (ES)</span></div>
          </div>`);
      };
      const result = await engine.executeRecipe(recipe, "url_steps", url);
      expect(result.DATE).toBe("2027");
      expect(result.RELEASE_DATE).toBe(expected);
    }
  });
});
