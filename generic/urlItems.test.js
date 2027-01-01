import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { validateRecipeFields } from "../Engine/src/fieldValidator.js";
import { Log } from "../Engine/src/logger.js";
import { RecipeEngine } from "../Engine/src/recipe.js";
import { loadEnvVariables } from "../Engine/utils/test_utils.js";
import perfume from "./engine-33/fragranticacom.json";
import generic from "./generic.json";
import ibdb from "./engine-33/ibdb.json";
import mtishows from "./engine-33/mtishows.json";
import playbill from "./engine-33/playbill.json";

await loadEnvVariables();

function withoutPage() {
    const engine = new RecipeEngine();
    engine.browserManager.loadPage = () => { throw new Error("Unexpected navigation"); };
    engine.updateHeadersFromRecipe = () => { throw new Error("Unexpected browser access"); };
    return engine;
}

describe("URL items", () => {
    test("skip provider search and use reviewed details only", async () => {
        for (const recipe of [playbill, ibdb, mtishows, perfume]) {
            expect(recipe.engine_version).toBe(33);
            expect(recipe.list_type).toBe("generic");
            expect(recipe.autocomplete_steps).toBeNull();
            expect(recipe.url_steps[0].config.item_type).toBe(recipe === perfume ? "perfume" : "theater");
            expect(validateRecipeFields(recipe, "url_steps").size).toBe(0);
            expect(await withoutPage().executeRecipe(recipe, "autocomplete_steps", "Hamlet")).toEqual({});
        }
    });

    test("keep work, individual production and edition URLs verbatim without a browser", async () => {
        for (const [recipe, url] of [
            [ibdb, "https://ibdb.com/broadway-show/cabaret-2338"],
            [ibdb, "https://www.ibdb.com/broadway-production/cabaret-538277?ref=$INPUT&x=$&#cast"],
            [ibdb, "https://www.ibdb.com/tour-production/cabaret--123/"],
            [ibdb, "https://ibdb.com/broadway-show/2338"],
            [mtishows, "https://mtishows.com/disneys-lion-king-kids"],
            [mtishows, "https://www.mtishows.com/disneys-lion-king-jr/?ref=share"]
        ]) {
            const result = await withoutPage().executeRecipe(recipe, "url_steps", url);
            expect(result.URL).toBe(url);
            expect(result.TITLE).toBeUndefined();
            expect(result.COVER).toBeUndefined();
            expect(await withoutPage().executeRecipe(generic, "url_steps", url)).toEqual({});
        }
    });

    test("reject wrong hosts, invalid IDs, ambiguous paths and generic previews on restricted sites", async () => {
        const cases = [
            [playbill, [
                "https://playbill.com/article/production/test", "https://playbill.com/venue/test",
                "https://playbill.com/person/test", "https://playbill.com/production/",
                "https://playbill.com/production/test/photo", "https://playbill.com/production/test%2Fphoto",
                "https://playbill.com/production/test/../other", "https://playbill.com.evil.example/production/test",
                "http://playbill.com/production/test", "https://user@playbill.com/production/test",
                "https://playbill.com:443/production/test"
            ]],
            [ibdb, ["https://ibdb.com/broadway-show/cabaret", "https://ibdb.com/broadway-show/0",
                "https://ibdb.com/broadway-production/cabaret-0123", "https://ibdb.com/broadway-cast-staff/example-12"]],
            [mtishows, ["https://mtishows.com/shows/all", "https://mtishows.com/node/123", "https://mtishows.com/legal",
                "https://mtishows.com/unknown", "https://mtishows.com/disneys-lion-king-jr-2",
                "https://www.mtishows.co.uk/disneys-lion-king-jr"]],
            [generic, ["https://ibdb.com/search", "https://www.mtishows.com/shows/all", "https://www.mtishows.co.uk/",
                "https://mtishows.com.au/", "https://news.ibdb.com./", "https://ib\\db.com/other"]],
            [perfume, ["https://www.fragrantica.com/news/Example.html", "https://fragrantica.com/perfume/B/P-0.html",
                "https://fragrantica.com/perfume/B/P-1.html/page", "https://fragrantica.com/perfume/B/P%2Fa-1.html",
                "https://fragrantica.com/perfume/B%5C/P-1.html", "https://fragrantica.com/perfume/B/%FF-1.html",
                "https://fragrantica.com/perfume/B/---1.html", "https://fragrantica.com.evil.example/perfume/B/P-1.html"]]
        ];
        for (const [recipe, urls] of cases) {
            for (const url of urls) expect(await withoutPage().executeRecipe(recipe, "url_steps", url)).toEqual({});
        }
    });
});

describe("Playbill shared links", () => {
    const browser = new RecipeEngine().browserManager;
    const debug = Log.isDebug;
    beforeAll(async () => {
        Log.setDebug(false);
        await browser.initialize();
        await browser.page.setOfflineMode(true);
        await browser.page.setJavaScriptEnabled(false);
    });
    afterAll(async () => {
        try {
            await browser.close();
        } finally {
            Log.setDebug(debug);
        }
    });

    const page = (slug, cover, place) => `
        <link rel="canonical" href="https://playbill.com/production/${slug}">
        <meta property="og:image" content="https://example.org/horizontal.jpg">
        <meta property="og:description" content="A new production">
        <div class="cover-images-gallery"><img data-flickity-lazyload="//assets.playbill.com/playbill-covers/unrelated.jpg"></div>
        <div class="bsp-bio-image"><div class="cover-images-gallery">
          <img data-flickity-lazyload="${cover}"><img data-flickity-lazyload="//assets.playbill.com/playbill-covers/older.jpg">
        </div></div>
        <div class="bsp-bio-content"><div class="visible-xs-block"><h2 class="bsp-bio-title">Mobile copy</h2></div></div>
        <div class="bsp-bio-content">
          <div class="hidden-xs"><h2 class="bsp-bio-title">The Storm</h2></div>
          <div class="hidden-xs"><div class="bsp-bio-subtitle"><h5 class="bsp-bio-sub-text">London</h5><h5 class="bsp-bio-sub-text">Play</h5></div></div>
          <ul class="bsp-bio-links-top"><li><a href="https://playbill.com/venue/example">${place}</a></li></ul>
          <ul class="bsp-bio-primary-list">
            <li><span>Running Time:</span> 90 minutes</li>
            <li><span>Playwright:</span> Jamie Lee</li>
            <li><span>Music:</span> Jo Kim</li>
          </ul>
        </div>
        <div class="gallery-module">
          <div>First Preview</div><div class="info-circular">Dec 1 2023</div>
          <div>Opening Date</div><div class="info-circular"><span>Jan</span><span>1</span><span>2024</span></div>
        </div>`;

    async function extract(input, html, engine = new RecipeEngine()) {
        engine.browserManager.page = browser.page;
        let loads = 0;
        engine.browserManager.loadPage = async target => {
            expect(target).toBe(input);
            loads++;
            await browser.page.setContent(html);
        };
        const result = await engine.executeRecipe(playbill, "url_steps", input);
        expect(loads).toBe(1);
        return Object.fromEntries(playbill.url_steps.filter(step => step.output?.show && result[step.output.name])
            .map(({output}) => [output.name, result[output.name]]));
    }

    test("keep each production's venue and first program cover and use only the opening year", async () => {
        for (const [slug, place, cover] of [
            ["storm-a", "The Adelphi", "//assets.playbill.com/playbill-covers/storm-a.jpg"],
            ["storm-b", "The Lyceum", "https://assets.playbill.com/playbill-covers/storm-b.png"]
        ]) {
            const url = `https://www.playbill.com/production/${slug}/?ref=share#cast`;
            expect(await extract(url, page(slug, cover, place))).toEqual({
                URL: url, TITLE: "The Storm", PLACE: place, GENRE: "Play", DATE: "2024",
                DESCRIPTION: "A new production", DURATION: "90 minutes", AUTHOR: "Jamie Lee",
                COVER: new URL(cover, url).href
            });
        }
    });

    test("reject contradictory canonicals anywhere on the page", async () => {
        const url = "https://playbill.com/production/storm-a";
        const html = page("storm-a", "//assets.playbill.com/playbill-covers/a.jpg", "Lyceum");
        const other = '<link rel="canonical" href="https://playbill.com/production/storm-b">';
        expect(await extract(url, other + html)).toEqual({URL: url});
        expect(await extract(url, html + other)).toEqual({URL: url});
    });

    test("separate results between page and URL-only recipes on a reused engine", async () => {
        const engine = new RecipeEngine();
        const url = "https://playbill.com/production/storm-a";
        await extract(url, page("storm-a", "//assets.playbill.com/playbill-covers/a.jpg", "Lyceum"), engine);
        const first = engine.getAllVariables();
        const next = "https://ibdb.com/broadway-production/cabaret-538277";
        const second = await engine.executeRecipe(ibdb, "url_steps", next);
        expect(first.URL).toBe(url);
        expect(first.TITLE).toBe("The Storm");
        expect(second.URL).toBe(next);
        expect(second.TITLE).toBeUndefined();
        expect(second.COVER).toBeUndefined();
    });

    test("omit absent, placeholder, cropped and off-site images", async () => {
        const url = "https://playbill.com/production/storm-a";
        for (const cover of ["", "//assets.playbill.com/site/pb.Listing.Placeholder.LONDON.V4.jpg",
            "//assets.playbill.com/playbill-covers/Placeholder.jpg", "//assets.playbill.com.evil.example/playbill-covers/a.jpg",
            "http://assets.playbill.com/playbill-covers/a.jpg", "//assets.playbill.com/playbill-covers/a.jpg?crop=landscape"]) {
            const result = await extract(url, page("storm-a", cover, "Lyceum"));
            expect(result.COVER).toBeUndefined();
            expect(result.TITLE).toBe("The Storm");
        }
    });

    test("keep only the URL if the page is unrelated or lacks a matching canonical", async () => {
        const url = "https://playbill.com/production/storm-a";
        const engine = new RecipeEngine();
        const other = page("storm-b", "//assets.playbill.com/playbill-covers/b.jpg", "Other");
        expect((await extract("https://playbill.com/production/storm-b", other, engine)).PLACE).toBe("Other");
        expect(await extract(url, other, engine)).toEqual({URL: url});
        expect(await extract(url, '<div class="bsp-bio-content"><h2 class="bsp-bio-title">News</h2></div>')).toEqual({URL: url});
    });
});
