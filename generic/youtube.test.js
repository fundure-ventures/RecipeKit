import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { RecipeEngine } from "../Engine/src/recipe.js";
import { loadEnvVariables } from "../Engine/utils/test_utils.js";
import recipe from "./youtube.json";

await loadEnvVariables();

describe("youtube.json", () => {
    const engine = new RecipeEngine();
    beforeAll(async () => { await engine.initialize(); });
    afterAll(async () => { await engine.close(); });

    async function extract(url, html) {
        expect(recipe.urls.some(prefix => url.startsWith(prefix))).toBe(true);
        engine.browserManager.loadPage = async input => {
            expect(input).toBe(url);
            await engine.browserManager.page.setContent(html);
        };
        return engine.executeRecipe(recipe, "url_steps", url);
    }

    test("reads video metadata from the share link without replacing its timestamp", async () => {
        const video = await extract("https://youtu.be/aqz-KE-bpKQ?si=share&t=42", `
            <link rel="icon" sizes="32x32" href="https://www.youtube.com/favicon.png">
            <meta property="og:title" content="A film">
            <meta property="og:image" content="https://i.ytimg.com/vi/aqz-KE-bpKQ/maxresdefault.jpg">
            <meta property="og:description" content="A short film">
            <meta itemprop="name" content="A film">
            <span itemprop="author"><link itemprop="name" content="A &amp; B"></span>
            <meta itemprop="duration" content="PT10M35S">
            <div><meta itemprop="interactionType" content="https://schema.org/LikeAction"><meta itemprop="userInteractionCount" content="99"></div>
            <div><meta itemprop="interactionType" content="https://schema.org/WatchAction"><meta itemprop="userInteractionCount" content="12345"></div>
            <meta itemprop="datePublished" content="2014-11-10T23:30:55-08:00">
            <meta name="keywords" content="video, sharing, camera phone">
            <meta itemprop="keywords" content="blender, animation, 4K">
            <meta property="og:video:tag" content="blender">
            <meta property="og:video:tag" content="animation">
            <meta itemprop="genre" content="Film &amp; Animation">
        `);
        expect(video.TITLE).toBe("A film");
        expect(video.COVER).toContain("maxresdefault.jpg");
        expect(video.DESCRIPTION).toBe("A short film");
        expect(video.AUTHOR).toBe("A & B");
        expect(video.DATE).toBe("2014-11-10");
        expect(video.DURATION).toBe("PT10M35S");
        expect(video.GENRE).toBe("Film & Animation");
        expect(video.VIDEO_KEYWORDS).toBe("blender, animation, 4K");
        expect(video.VIDEO_TAG).toBe("blender");
        for (const key of ["VIDEO_KEYWORDS", "VIDEO_TAG"]) {
            expect(recipe.url_steps.find(step => step.output?.name === key).output.show).toBe(false);
        }
        expect(video.VIEWS).toBe("12345");
        expect(video.URL).toBeUndefined();
        expect(video.FAVICON_URL).toBe("https://www.youtube.com/favicon.png");
    });

    test("keeps a first Open Graph tag when the keyword list is missing", async () => {
        const video = await extract("https://www.youtube.com/shorts/aqz-KE-bpKQ", `
            <meta property="og:title" content="A tutorial">
            <meta property="og:video:tag" content="Arts &amp; crafts">
        `);
        expect(video.VIDEO_TAG).toBe("Arts & crafts");
        expect(video.VIDEO_KEYWORDS).toBeFalsy();
    });

    test("keeps a sparse video without inventing fields", async () => {
        const video = await extract("https://m.youtube.com/watch?v=aqz-KE-bpKQ", `
            <meta name="twitter:title" content="A live video">
            <meta name="twitter:image" content="https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg">
            <meta itemprop="interactionType" content="https://schema.org/LikeAction">
            <meta itemprop="userInteractionCount" content="34">
        `);
        expect(video.TITLE).toBe("A live video");
        expect(video.COVER).toContain("hqdefault.jpg");
        for (const key of ["AUTHOR", "DATE", "DURATION", "VIEWS", "VIDEO_KEYWORDS", "VIDEO_TAG"]) expect(video[key]).toBeFalsy();
    });

    test("does not import the title or icon of a consent page", async () => {
        const video = await extract("https://www.youtube.com/shorts/aqz-KE-bpKQ", `
            <title>Before you continue to YouTube</title>
            <link rel="shortcut icon" href="//www.google.com/favicon.ico">
        `);
        for (const key of ["TITLE", "COVER", "DESCRIPTION", "AUTHOR", "FAVICON", "FAVICON_URL", "VIDEO_KEYWORDS", "VIDEO_TAG"]) expect(video[key]).toBeFalsy();
    });
});
