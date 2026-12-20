import { beforeAll, afterAll, expect, test } from 'bun:test';
import { RecipeEngine } from '../Engine/src/recipe.js';
import { validateRecipeFields } from '../Engine/src/fieldValidator.js';
import { Log } from '../Engine/src/logger.js';
import { loadEnvVariables } from '../Engine/utils/test_utils.js';
import ikea from './ikea.json';

const browser = new RecipeEngine().browserManager;
const debug = Log.isDebug;

beforeAll(async () => {
    await loadEnvVariables();
    Log.setDebug(false);
    await browser.initialize();
    await browser.page.setOfflineMode(true);
});

afterAll(async () => {
    try { await browser.close(); } finally { Log.setDebug(debug); }
});

async function extract(url, html) {
    expect(ikea.urls.some(prefix => url.toLowerCase().startsWith(prefix))).toBe(true);
    const engine = new RecipeEngine();
    engine.browserManager.page = browser.page;
    engine.browserManager.loadPage = async () => browser.page.setContent(html);
    const result = await engine.executeRecipe(ikea, 'url_steps', url);
    // SwiftSoup joins every match while the CLI reads the first one.
    for (const step of ikea.url_steps.filter(step => step.command === 'store_text')) {
        expect(await browser.countElements(step.locator)).toBeLessThanOrEqual(1);
    }
    return result;
}

const vastmarke = 'https://www.ikea.com/es/es/p/vastmarke-cargador-inalambrico-con-luz-50598214/';
const upsell = `
    <div class="pipf-upsell">
        <span>SJÖSS</span>
        <span class="pipcom-price-module__current-price">
            <span aria-hidden="true">2,99€</span>
            <span class="pipcom-price__sr-text">Precio 2,99€</span>
        </span>
    </div>`;

test('keeps the gallery private and loads the product only once', () => {
    expect(ikea.list_type).toBe('generic');
    expect(ikea.engine_version).toBe(29);
    expect(ikea.autocomplete_steps).toBeNull();
    expect(validateRecipeFields(ikea, 'url_steps').size).toBe(0);
    expect(ikea.url_steps.filter(step => ['load', 'api_request'].includes(step.command))).toHaveLength(1);
    expect(ikea.url_steps.filter(step => step.output?.show).map(step => step.output.name))
        .toEqual(['URL', 'TITLE', 'COVER', 'DESCRIPTION', 'SKU', 'PRICE', 'BRAND']);
});

test('saves the main article number and price without the SJÖSS upsell or package numbers', async () => {
    const result = await extract(vastmarke, `
        <meta property="og:title" content="VÄSTMÄRKE Cargador inalámbrico con luz - IKEA">
        <meta property="og:image" content="https://www.ikea.com/es/es/images/products/charger.jpg">
        <div class="pipf-price-package">
            <span class="pipcom-price-module__current-price">
                <span aria-hidden="true">19,99€</span>
                <span class="pipcom-price__sr-text">Precio 19,99€</span>
            </span>
        </div>
        ${upsell}
        <div class="pipf-overview-summary">
            <span class="pipf-product-identifier__value">505.982.14</span>
        </div>
        <div class="pipf-measurements-tab__package">
            <span class="pipf-product-identifier__value">606.097.40</span>
        </div>`);
    expect(result).toMatchObject({
        URL: vastmarke, TITLE: 'VÄSTMÄRKE Cargador inalámbrico con luz',
        COVER: 'https://www.ikea.com/es/es/images/products/charger.jpg',
        BRAND: 'IKEA', PRICE: '19,99€', SKU: '505.982.14'
    });
});

test('keeps the displayed US price when the currency precedes the amount', async () => {
    const result = await extract('https://www.ikea.com/us/en/p/billy-bookcase-white-20522046/', `
        <div class="pipf-price-package">
            <span class="pipcom-price-module__current-price">
                <span aria-hidden="true">$65.00</span>
                <span class="pipcom-price__sr-text">Price $ 65.00</span>
            </span>
            <span>Regular price: $79.00</span>
        </div>`);
    expect(result.PRICE).toBe('$65.00');
});

test('leaves missing product fields empty when only recommendations and packaging remain', async () => {
    const result = await extract(vastmarke, `
        ${upsell}
        <div class="pipf-measurements-tab__package">
            <span class="pipf-product-identifier__value">606.097.40</span>
        </div>`);
    expect(result.PRICE).toBe('');
    expect(result.SKU).toBe('');
});

test('does not save challenge text as a generic title', async () => {
    const result = await extract(vastmarke, '<title>Just a moment...</title>');
    expect(result.TITLE).toBe('');
});
