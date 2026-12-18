import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { validateRecipeFields } from "../Engine/src/fieldValidator.js";
import { Log } from "../Engine/src/logger.js";
import { RecipeEngine } from "../Engine/src/recipe.js";
import { loadEnvVariables, runEngine } from "../Engine/utils/test_utils.js";
import amazon from "./amazon.json";
import us from "./amazoncom.json";

await loadEnvVariables();

const link = "https://amzn.eu/d/example";
const photo = "https://m.media-amazon.com/images/I/product.jpg";
const offer = amount => `<span class="a-price priceToPay"><span class="a-offscreen">${amount}</span></span>`;
const priceBlock = html => `<div id="corePriceDisplay_desktop_feature_div">${html}</div>`;

describe("Amazon shared links", () => {
    const browser = new RecipeEngine().browserManager;
    const debug = Log.isDebug;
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

    async function extract(html, input = link, recipe = amazon) {
        const engine = new RecipeEngine();
        engine.browserManager.page = browser.page;
        engine.browserManager.loadPage = async target => {
            expect(target).toBe(input);
            await browser.page.setContent(html);
        };
        const values = await engine.executeRecipe(recipe, "url_steps", input);
        return Object.fromEntries(recipe.url_steps
            .filter(step => step.output?.show && values[step.output.name])
            .map(({ output }) => [output.name, values[output.name]]));
    }

    test("keeps both installed shortcuts in sync and loads only the shared page", () => {
        expect([amazon.recipe_shortcut, us.recipe_shortcut]).toEqual(["amazon_generic", "amazoncom"]);
        expect(us.url_steps).toEqual(amazon.url_steps);
        for (const recipe of [amazon, us]) {
            expect(recipe.list_type).toBe("generic");
            expect(validateRecipeFields(recipe, "url_steps").size).toBe(0);
            expect(recipe.url_steps.filter(step => ["load", "api_request"].includes(step.command))
                .map(step => step.url)).toEqual(["$INPUT"]);
            expect(recipe.urls).toContain("https://www.amazon.com/");
        }
        for (const host of ["amzn.eu", "a.co", "amzn.in", "amzn.to", "www.amazon.fr", "amazon.es", "www.amazon.com.br", "www.amazon.co.uk"]) {
            expect(amazon.urls).toContain(`https://${host}/`);
        }
        for (const url of ["https://a.com/", "https://www.amazon.com.example.org/dp/123"]) {
            expect(amazon.urls.some(prefix => url.startsWith(prefix))).toBe(false);
        }
    });

    test("prefers selected product details over social images, related items and list prices", async () => {
        const html = `
            <meta name="title" content="Amazon.com: Travel Mug">
            <meta name="description" content="Store copy">
            <meta property="og:image" content="https://example.org/social.jpg">
            <link rel="icon" href="https://example.org/icon.ico">
            <link rel="canonical" href="https://www.amazon.com/dp/OTHER">
            <span class="a-icon-alt">5 out of 5 stars</span>
            ${offer("$2.50")}
            <h1><span id="productTitle">Travel Mug | Blue</span></h1>
            <img id="landingImage" src="https://example.org/small.jpg" data-old-hires="${photo}">
            <a id="bylineInfo">Visit the Other Store</a>
            <div id="productOverview_feature_div"><table><tr class="po-brand">
                <td>Brand</td><td><span class="po-break-word">Studio</span></td>
            </tr></table></div>
            <div id="variation_size_name"><span class="selection">350 ml</span></div>
            <div id="productDescription"><p>Vacuum insulated.</p></div>
            <span id="acrPopover" title="4.6 out of 5 stars"></span>
            ${priceBlock('<s class="a-price"><span class="a-offscreen">$50.00</span></s>' + offer("$29.95"))}`;
        const details = {
            TITLE: "Travel Mug | Blue", COVER: photo, DESCRIPTION: "Vacuum insulated.",
            BRAND: "Studio", SIZE: "350 ml", PRICE: "$29.95", STARS: "4.6 / 5",
            FAVICON: "https://example.org/icon.ico"
        };
        expect(await extract(html)).toEqual({ URL: link, ...details });
        const direct = "https://www.amazon.com/dp/EXAMPLE001?th=1&psc=1";
        expect(await extract(html, direct, us)).toEqual({ URL: direct, ...details });
    });

    test("keeps the original scale and currency for localized products", async () => {
        const url = "https://a.co/d/example";
        expect(await extract(`
            <span id="productTitle">Cafetera</span>
            <img id="landingImage" data-old-hires="" src="${photo}">
            <a id="bylineInfo">Visita la tienda de Norte</a>
            <div id="feature-bullets"><ul><li><span class="a-list-item">Acero inoxidable</span></li></ul></div>
            <span id="acrPopover" title="4,7 de 5 estrellas"></span>
            ${priceBlock(offer("49,99 €"))}`, url)).toEqual({
            URL: url, TITLE: "Cafetera", BRAND: "Norte", COVER: photo,
            STARS: "4,7 / 5", PRICE: "49,99 €", DESCRIPTION: "Acero inoxidable"
        });
    });

    test("supports books without labeling an author as a brand", async () => {
        expect(await extract(`
            <span id="ebooksProductTitle">The Coast</span>
            <img id="ebooksImgBlkFront" src="${photo}">
            <a id="bylineInfo">Writer (Author)</a>
            <meta name="description" content="The Coast : Amazon.co.uk: Books">
            <span id="priceblock_ourprice">£12.50</span>`)).toEqual({
            URL: link, TITLE: "The Coast", COVER: photo, PRICE: "£12.50"
        });
    });

    test("keeps useful metadata when product selectors are unavailable", async () => {
        expect(await extract(`
            <meta name="title" content="Amazon.com: Desk Lamp">
            <meta property="og:image" content="${photo}">
            <meta property="og:description" content="Dimmable light.">
            <a id="bylineInfo">Visit the Northern Lights Store</a>`)).toEqual({
            URL: link, TITLE: "Desk Lamp", COVER: photo, DESCRIPTION: "Dimmable light.", BRAND: "Northern Lights"
        });
    });

    test("uses one buy box amount even when the central display contains a placeholder", async () => {
        const buyBox = amount => `<div id="corePrice_feature_div">
            <span class="a-price apex-pricetopay-value"><span class="a-offscreen">${amount}</span></span>
        </div>`;
        expect(await extract(buyBox("EUR29.95") + priceBlock(offer(" "))))
            .toEqual({ URL: link, PRICE: "EUR29.95" });
        expect(await extract(buyBox("15,00€") + buyBox("12,00€") + priceBlock(offer("15,00€"))))
            .toEqual({ URL: link });
    });

    test("omits ambiguous offers and unrelated ratings", async () => {
        for (const prices of [offer("10.00"), offer("$10.00 – $30.00"), offer("$5/mo"), offer("$9") + offer("$18")]) {
            expect(await extract(priceBlock(prices) + '<span id="acrPopover" title="7 out of 10"></span>'))
                .toEqual({ URL: link });
        }
    });

    test("does not turn a challenge or sign-in page into product data", async () => {
        expect(await extract('<title>Amazon.com</title><h1>Enter the characters you see below</h1>'))
            .toEqual({ URL: link });
        expect(await extract('<meta name="title" content="Robot Check"><img src="https://example.org/captcha.jpg">'))
            .toEqual({ URL: link });
    });
});

test.skipIf(!process.env.AMAZON_TEST_URL)("live Amazon product", async () => {
    const result = await runEngine("generic/amazon.json", "url", process.env.AMAZON_TEST_URL);
    expect(result.TITLE).toBeTruthy();
    expect(result.COVER).toStartWith("https://");
}, Number(process.env.TEST_TIMEOUT));
