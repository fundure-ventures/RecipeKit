import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { RecipeEngine } from "../Engine/src/recipe.js";
import { validateField } from "../Engine/src/fieldValidator.js";
import { loadEnvVariables } from "../Engine/utils/test_utils.js";
import recipe from "./pornhub.json";

await loadEnvVariables();

describe("pornhub.json", () => {
    const engine = new RecipeEngine();
    beforeAll(async () => { await engine.initialize(); });
    afterAll(async () => { await engine.close(); });

    const matches = url => recipe.urls.some(prefix => url.startsWith(prefix));
    const visible = recipe.url_steps.filter(step => step.output?.show);

    async function extract(html) {
        const url = "https://es.pornhub.com/view_video.php?viewkey=example&t=42";
        let loads = 0;
        engine.browserManager.loadPage = async input => {
            loads++;
            expect(input).toBe(url);
            await engine.browserManager.page.setContent(html);
        };
        const result = await engine.executeRecipe(recipe, "url_steps", url);
        expect(loads).toBe(1);
        return result;
    }

    test("matches shared video links only and exposes a fixed set of fields", () => {
        for (const host of ["es.pornhub.com", "www.pornhub.com", "pornhub.com", "m.pornhub.com"]) {
            expect(matches(`https://${host}/view_video.php?viewkey=example`)).toBe(true);
        }
        expect(matches("https://es.pornhub.com/model/example")).toBe(false);
        expect(matches("https://es.pornhub.com.evil.example/view_video.php?viewkey=test")).toBe(false);
        expect(matches("https://es.pornhub.com/view_video.php?other=test")).toBe(false);
        expect(recipe.autocomplete_steps).toBeNull();
        expect(recipe.url_steps[0].config.js).toBe(false);
        expect(visible.map(step => step.output.name)).toEqual(["TITLE", "COVER", "AUTHOR", "DURATION", "DATE", "VIEWS"]);
        for (const step of visible) expect(validateField(step, "url_steps").valid).toBe(true);
    });

    test("uses the uploader and watch count regardless of counter order", async () => {
        const result = await extract(`
            <meta property="og:type" content="video.movie">
            <meta property="og:title" content="A &amp; B">
            <meta property="og:image" content="https://example.org/preview.jpg?exp=123&amp;sig=abc">
            <script type="application/ld+json">{
                "@type": "VideoObject",
                "author": {"name": "Studio"},
                "duration": "PT00H11M18S",
                "uploadDate": "2026-11-20T18:29:24+00:00",
                "interactionStatistic": [
                    {"interactionType": "https://schema.org/LikeAction", "userInteractionCount": 11},
                    {"userInteractionCount": 12345, "interactionType": "https://schema.org/WatchAction"}
                ]
            }</script>
        `);
        expect(result.TITLE).toBe("A & B");
        expect(result.AUTHOR).toBe("Studio");
        expect(result.DURATION).toBe("PT00H11M18S");
        expect(result.DATE).toBe("2026-11-20");
        expect(String(result.VIEWS)).toBe("12345");
        expect(result.URL).toBeUndefined();
        expect(result.COVER).toBe("https://example.org/preview.jpg?exp=123&sig=abc");
    });

    test("does not mistake likes for views or carry over missing fields", async () => {
        const result = await extract(`
            <meta property="og:type" content="video">
            <meta property="og:title" content="Short film">
            <script type="application/ld+json">{"@type":"VideoObject","interactionStatistic":[
                {"interactionType":"https://schema.org/LikeAction","userInteractionCount":3}
            ]}</script>
        `);
        expect(result.TITLE).toBe("Short film");
        for (const key of ["COVER", "AUTHOR", "DURATION", "DATE", "VIEWS"]) expect(result[key]).toBeFalsy();
    });

    test("ignores age checks and unavailable pages", async () => {
        const result = await extract(`
            <title>Check your age</title>
            <meta property="og:type" content="website">
            <meta property="og:title" content="Verification">
            <meta property="og:image" content="https://example.org/logo.png">
            <script type="application/ld+json">{"@type":"WebSite","author":{"name":"Site"}}</script>
        `);
        for (const step of visible) expect(result[step.output.name]).toBeFalsy();
    });
});
