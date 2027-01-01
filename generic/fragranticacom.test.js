import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { validateRecipeFields } from "../Engine/src/fieldValidator.js";
import { Log } from "../Engine/src/logger.js";
import { RecipeEngine } from "../Engine/src/recipe.js";
import { loadEnvVariables } from "../Engine/utils/test_utils.js";
import { testProviderPage } from "../Engine/utils/providerPage.js";
import recipe from "./engine-33/fragranticacom.json";
import legacy from "./fragranticacom.json";

await loadEnvVariables();

const url = "https://www.fragrantica.com/perfume/Example/Bruma-123.html";
const notes = (...names) => `<div class="pyramid-level-container">${names.map(name =>
    `<a><span class="pyramid-note-label">${name}</span></a>`).join("")}</div>`;
const level = (heading, ...names) => `
    <div><div><h4>${heading}</h4></div><div>${notes(...names)}</div></div>`;

describe("Fragrantica shared links", () => {
    const browser = new RecipeEngine().browserManager;
    const debug = Log.isDebug;
    beforeAll(async () => {
        // The recipe CI job sets DEBUG=true, but fixtures always need a headless browser.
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

    async function extract(html, input = url, variant = recipe) {
        // Each shared link gets its own variable store, including the list outputs.
        const engine = new RecipeEngine();
        engine.browserManager.page = browser.page;
        engine.browserManager.loadPage = async target => {
            expect(target).toBe(input);
            await browser.page.setContent(html);
        };
        const values = await engine.executeRecipe(variant, "url_steps", input);
        return Object.fromEntries(variant.url_steps
            .filter(step => step.output?.show)
            .map(({ output }) => [output.name, values[output.name]]));
    }

    test("loads only the shared page and exposes recognized detail fields", () => {
        expect(recipe.list_type).toBe("generic");
        expect(recipe.engine_version).toBe(33);
        expect(recipe.url_steps[0].config.item_type).toBe("perfume");
        expect(recipe.autocomplete_steps).toBeNull();
        expect(recipe.urls.some(prefix => url.startsWith(prefix))).toBe(true);
        const requests = recipe.url_steps.filter(step => ["load", "api_request"].includes(step.command));
        expect(requests.map(step => [step.command, step.url])).toEqual([["load", "$INPUT"]]);
        expect(validateRecipeFields(recipe, "url_steps").size).toBe(0);
    });

    test("retains all sixteen legacy edition fields", async () => {
        expect(legacy.engine_version).toBe(26);
        expect(legacy.recipe_shortcut).toBe(recipe.recipe_shortcut);
        expect(legacy.headers).toEqual(recipe.headers);
        const outputs = variant => variant.url_steps.filter(step => step.output?.show).map(step => step.output);
        expect(outputs(recipe)).toEqual(outputs(legacy));
        const html = '<div id="perfume-description-content"><p><b>Bruma</b> was launched in 2024.</p></div>';
        const current = await extract(html);
        expect(Object.keys(current)).toHaveLength(16);
        expect(current).toEqual(await extract(html, url, legacy));
        const second = "https://fragrantica.com/perfume/L%E2%80%99%C3%89t%C3%A9/Bruma-124.html/?ref=share";
        expect((await extract(html, second)).URL).toBe(second);
    });

    test("a redirected edition cannot overwrite the original perfume", async () => {
        const result = await extract(`
            <link rel="canonical" href="https://www.fragrantica.com/perfume/Other/Example-456.html">
            <meta property="og:title" content="Unrelated perfume">
            <p itemprop="brand"><b itemprop="name">Different house</b></p>
            <div class="grid"><a href="/noses/Other.html"><span>Different nose</span></a></div>
        `);
        expect(Object.values(result).filter(Boolean)).toEqual([url]);
    });

    test("conflicting canonicals leave just the shared URL", async () => {
        const result = await extract(`
            <link rel="canonical" href="https://www.fragrantica.com/perfume/Other/Example-456.html">
            <link rel="canonical" href="${url}">
            <meta property="og:title" content="Ambiguous perfume">
        `);
        expect(Object.values(result).filter(Boolean)).toEqual([url]);
    });

    test("a query or a fragment cannot supply the edition ID", async () => {
        for (const suffix of ["?ref=Bruma-123.html", "#Bruma-123.html"]) {
            const result = await extract(`
                <link rel="canonical" href="https://www.fragrantica.com/perfume/Other/Example-456.html${suffix}">
                <meta property="og:title" content="Unrelated perfume">
            `);
            expect(Object.values(result).filter(Boolean)).toEqual([url]);
        }
    });

    test("keeps the edition, bottle, ordered accords, perfumers and distinct pyramid levels", async () => {
        const result = await extract(`
            <link rel="canonical" href="${url}">
            <link rel="icon" href="/favicon.ico">
            <meta property="og:title" content="Bruma Eau de Parfum Example perfume - a fragrance for women 2024">
            <meta property="og:description" content="A short preview...">
            <meta property="og:image" content="https://fimgs.net/mdimg/perfume-social-cards/en-social-123.jpeg">
            <meta property="og:image" content="https://fimgs.net/mdimg/perfume/social.123.jpg">
            <meta property="og:image" content="https://fimgs.net/mdimg/perfume/o.123.jpg">
            <img itemprop="image" src="https://fimgs.net/mdimg/perfume-thumbs/375x500.123.jpg">
            <p itemprop="brand"><a><span itemprop="name">Example</span></a></p>
            <div><h6>main accords</h6><div>
                <div><div><span>floral</span></div></div><div><div><span>white musk</span></div></div>
            </div></div>
            <p itemprop="aggregateRating"><span itemprop="ratingValue">4.21</span> out of 5</p>
            <div id="perfume-description-content">
                <p><b>Bruma Eau de Parfum</b> by <b>Example</b> is an Amber Floral fragrance for women.
                    Bruma Eau de Parfum was launched in 2024.</p>
                <div><p>Inspired by a 1990 edition. It comes in 50 ml Eau de Toilette too.</p></div>
            </div>
            <div class="grid">
                <a href="/noses/A.html"><span>First Nose</span></a>
                <a href="/noses/B.html"><span>Second Nose</span></a>
            </div>
            <div id="pyramid"><div>
                ${level("Top Notes", "Lemon", "Pear")}
                ${level("Middle Notes", "Iris")}
                ${level("Base Notes", "Cedar", "Musk")}
            </div></div>
        `, url + "?ref=share");
        expect(result).toMatchObject({
            URL: url, TITLE: "Bruma Eau de Parfum", BRAND: "Example", DATE: "2024",
            COVER: "https://fimgs.net/mdimg/perfume/o.123.jpg",
            FAVICON: "https://www.fragrantica.com/favicon.ico",
            CATEGORY: "Amber Floral", CONCENTRATION: "Eau de Parfum", RATING: "4.21",
            AUTHOR: ["First Nose", "Second Nose"], TAGS: ["floral", "white musk"],
            TOP_NOTES: ["Lemon", "Pear"], HEART_NOTES: ["Iris"], BASE_NOTES: ["Cedar", "Musk"]
        });
        expect(result.DESCRIPTION).toContain("Inspired by a 1990 edition");
        expect(result.FRAGRANCE_NOTES).toBeFalsy();
    });

    test("preserves flat notes without inferring a family, year or concentration", async () => {
        const result = await extract(`
            <img itemprop="image" src="https://images.example.org/bottle.jpg">
            <div id="perfume-description-content">
                <p><b>Bruma</b> by <b>Example</b> is a fragrance for women and men.</p>
                <p>Inspired by an Eau de Parfum from 1998.</p>
            </div>
            <div id="pyramid"><pyramid-switch-new>
                <pyramid-notes-new></pyramid-notes-new>
                <pyramid-level-new notes="ingredients">${notes("Iso E Super", "Musk")}</pyramid-level-new>
            </pyramid-switch-new></div>
        `);
        expect(result.URL).toBe(url);
        expect(result.COVER).toBe("https://images.example.org/bottle.jpg");
        expect(result.FRAGRANCE_NOTES).toEqual(["Iso E Super", "Musk"]);
        for (const key of ["TOP_NOTES", "HEART_NOTES", "BASE_NOTES", "CONCENTRATION", "CATEGORY", "DATE", "RATING", "AUTHOR"]) {
            expect(result[key]).toBeFalsy();
        }
    });

    test("finds the concentration in a size declaration when the name omits it", async () => {
        const result = await extract(`<div id="perfume-description-content">
            <p><b>Bruma</b> by <b>Example</b> is a Floral fragrance for women.</p>
            <p>It comes in the original bottle.</p><p>Bruma is available as 30, 50 and 100 ml Eau de Parfum.</p>
        </div>`);
        expect(result.DESCRIPTION).toContain("bottle. Bruma is available");
        expect(result.CONCENTRATION).toBe("Eau de Parfum");
    });

    test("preserves legacy Open Graph previews for other shared Fragrantica pages", async () => {
        const result = await extract(`
            <meta property="og:title" content="Fragrance news">
            <meta property="og:description" content="A new collection">
            <meta property="og:image" content="https://images.example.org/news.jpg">
            <link rel="icon" href="https://images.example.org/icon.ico">
        `, "https://www.fragrantica.com/news/Example.html", legacy);
        expect(result).toMatchObject({
            TITLE: "Fragrance news", DESCRIPTION: "A new collection",
            COVER: "https://images.example.org/news.jpg", FAVICON: "https://images.example.org/icon.ico"
        });
        expect(result.CONCENTRATION).toBeFalsy();
    });

    test("does not mistake a verification page for a perfume", async () => {
        const result = await extract("<title>Just a moment...</title><h1>www.fragrantica.com</h1>");
        expect(Object.values(result).filter(Boolean)).toEqual([url]);
    });
});

const link = "https://www.fragrantica.com/perfume/Chanel/Chanel-No-5-Eau-de-Parfum-40069.html";
testProviderPage({
    recipe: "generic/fragranticacom.json",
    type: "url",
    input: link,
    html: `<meta property="og:image" content="https://fimgs.net/mdimg/perfume/o.40069.jpg">
           <p itemprop="brand"><span itemprop="name">Chanel</span></p>
           <div id="perfume-description-content">
             <p><b>Chanel No 5 Eau de Parfum</b> by <b>Chanel</b> was launched in 1986.</p>
             <p>Perfumer Jacques Polge.</p>
           </div>
           <div id="pyramid"><div>${level("Top Notes", "Aldehydes", "Lemon")}</div></div>`
}, result => {
    expect(result).toMatchObject({ URL: link, TITLE: "Chanel No 5 Eau de Parfum", BRAND: "Chanel", DATE: "1986" });
    expect(result.COVER).toContain("/perfume/o.40069.");
    expect(result.DESCRIPTION).toContain("Jacques Polge");
    expect(result.TOP_NOTES).toContain("Aldehydes");
});
