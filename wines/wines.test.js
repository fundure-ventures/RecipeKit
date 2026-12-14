import { expect, test, describe } from "bun:test";
import { RecipeEngine } from "../Engine/src/recipe.js";
import recipe from "./vivino.json";
import { runEngine, findEntry, loadEnvVariables } from '../Engine/utils/test_utils.js';

// Add process.env variables from the .env file
await loadEnvVariables();
const TIMEOUT = parseInt(process.env.TEST_TIMEOUT);

const RECIPE = "vivino.json";
const INPUT = {
    AUTOCOMPLETE: "Sobral",
	URL: "https://www.vivino.com/ES/es/wines/2854251"
}

const ENTRY = {TITLE: "Señorío de Sobral Albariño" };

describe(RECIPE, () => {
	test("--type autocomplete", async () => {
		const results = await runEngine(`wines/${RECIPE}`, "autocomplete", INPUT.AUTOCOMPLETE);
		const entry = findEntry(results, ENTRY.TITLE, ENTRY.SUBTITLE);

		expect(entry.TITLE).toBe(ENTRY.TITLE);
		expect(entry.SUBTITLE).toContain("Rías Baixas");
		expect(entry.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
		expect(entry.URL).toBeDefined();
	}, TIMEOUT);
	
	test("--type url", async () => {
		const result = await runEngine(`wines/${RECIPE}`, "url", INPUT.URL);

		expect(result.TITLE).toBe(ENTRY.TITLE);
		expect(result.COUNTRY).toBe("España");
		expect(result.REGION).toContain("Rías Baixas");
		expect(result.WINERY).toBe("Señorío de Sobral");
		expect(result.RATING).toBeDefined();
		if (result.PRICE) expect(result.PRICE).toMatch(/\p{Sc}/u);
		if (result.VINTAGE) expect(result.VINTAGE).toMatch(/^\d{4}$/);
		expect(result.GRAPES).toBe("Albariño");
		expect(result.STYLE).toBeDefined();
		expect(result.DESCRIPTION).toBeDefined();
		expect(result.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
	}, TIMEOUT);
});

test("wine details keep the selected year, the current price and each grape once", async () => {
    const engine = new RecipeEngine();
    const browser = engine.browserManager;
    try {
        await browser.initialize();
        // Exercise the recipe against local pages. Offer years, other ratings and
        // repeated navigation links must never be treated as wine facts.
        const extract = async (year, hash, price) => {
            const data = { vintage: {
                name: "Reserva", year, statistics: { ratings_average: 4.1 },
                wine: { winery: { name: "Bodega" }, style: { name: "Rioja Tinto" },
                    region: { name: "Rioja", country: { name: "España" } } }
            }};
            await browser.page.setContent(`
                <div id="ssr-wine-page-top-section" data-ssr-props='${JSON.stringify(data)}'></div>
                <span class="vivinoRating_averageValue">4,1</span>
                <a href="/grapes/a">Tempranillo</a><a href="/grapes/a">Tempranillo</a>
                <span class="vintage">1995</span>
                <span class="purchaseAvailability__retailPrice">22,90 €</span>
                <span class="purchaseAvailability__currentPrice--abc">${price}</span>
                <table><tr><td class="wineFacts__fact--abc"><a href="/grapes/a">Tempranillo</a>, <a href="/grapes/b">Graciano</a></td></tr></table>
            `);
            await browser.page.evaluate(value => { location.hash = value; }, hash);
            await engine.executeSteps(recipe.url_steps.filter(step => step.command !== "load"));
            return engine.getAllVariables();
        };

        const selected = await extract("", "year=2021", "16,20 €");
        expect(selected.PRICE).toBe("16,20 €");
        expect(selected.RATING).toBe(4.1);
        expect(selected.GRAPES).toBe("Tempranillo, Graciano");
        expect(selected.VINTAGE).toBe("2021");
        expect(selected.STYLE).toBe("Rioja Tinto");

        const master = await extract("", "", "");
        expect(master.VINTAGE).toBeFalsy();
        expect(master.PRICE).toBeFalsy();

        const specific = await extract("2019", "", "$19.50");
        expect(specific.VINTAGE).toBe("2019");
        expect(specific.PRICE).toBe("$19.50");
        expect((await extract("N.V.", "", "4.1")).PRICE).toBeFalsy();
        expect((await extract("", "", "16 € 20 €")).PRICE).toBeFalsy();
    } finally {
        await browser.close();
    }
}, TIMEOUT);
