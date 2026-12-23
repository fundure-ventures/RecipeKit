import { expect, test } from "bun:test";
import { Engine } from "../engine.js";
import { RecipeEngine } from "../src/recipe.js";

// An access denial is different from a successful page with missing data.
// Keep unexpected documents, broken selectors and transport errors as failures.
export function deniedResponse(status, host, hasChallenge) {
    return status === 403 || (status === 202 && host === "html.duckduckgo.com" && hasChallenge);
}

// Exercise the same URL construction, field filtering and assertions twice.
// A single-page recipe must make exactly one navigation per execution.
export function testProviderPage({ recipe, type, input, url = input, html, ready }, verify) {
    test(`--type ${type} (fixture and provider)`, async () => {
        for (const fixture of [true, false]) {
            const engine = new RecipeEngine();
            const browser = engine.browserManager;
            const load = browser.loadPage.bind(browser);
            let requests = 0;
            let denied;
            browser.loadPage = async (target, options) => {
                const expected = new URL(url);
                expect(new URL(target).href).toBe(expected.href);
                expect(++requests).toBe(1);
                const page = browser.page;
                if (fixture) {
                    await page.setOfflineMode(true);
                    await page.setContent(html);
                    page.url = () => expected.href;
                    return;
                }

                const response = await load(target, options);
                if (!response) throw new Error(`No response from ${expected.hostname}`);
                const status = response.status();
                const challenge = status === 202 && !!(await page.$("#challenge-form, .anomaly-modal"));
                if (deniedResponse(status, expected.hostname, challenge)) {
                    denied = `${recipe} ${type}: HTTP ${status} from ${expected.hostname}. Fixture passed. Live data unavailable.`;
                    return;
                }
                if (!response.ok()) throw new Error(`${expected.hostname} returned HTTP ${status}`);
                if (ready) await page.waitForSelector(ready, { timeout: 8000 });
            };

            const { results } = await new Engine().executeRecipe(recipe, type, input, engine);
            expect(requests).toBe(1);
            if (denied) {
                if (process.env.REQUIRE_LIVE_RECIPES === "1") throw new Error(denied);
                console.warn(`::warning::${denied}`);
            } else {
                await verify(results);
            }
        }
    }, Number(process.env.TEST_TIMEOUT));
}
