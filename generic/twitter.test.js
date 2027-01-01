import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { RecipeEngine } from "../Engine/src/recipe.js";
import recipe from "./twitter.json";
import { loadEnvVariables } from "../Engine/utils/test_utils.js";

await loadEnvVariables();

describe("twitter.json", () => {
    const engine = new RecipeEngine();
    beforeAll(async () => { await engine.initialize(); });
    afterAll(async () => { await engine.close(); });

    test("allows rendering X articles without exposing their body as a post field", () => {
        expect(recipe.url_steps[0].config.js).toBe(true);
        expect(recipe.url_steps.filter(step => step.output?.show).map(step => step.output.name))
            .toEqual(["TITLE", "AUTHOR", "DESCRIPTION", "COVER", "AVATAR", "DATE"]);
    });

    // Exercise the recipe against the metadata available before X renders its timeline.
    async function extract(url, metadata) {
        expect(recipe.urls.some(prefix => url.startsWith(prefix))).toBe(true);
        engine.browserManager.loadPage = async input => {
            expect(input).toBe(url);
            await engine.browserManager.page.setContent(`<head>${metadata}</head>`);
        };
        return engine.executeRecipe(recipe, "url_steps", url);
    }

    test("reads a public post without a hydrated timeline", async () => {
        const post = await extract("https://x.com/listy_app/status/123?s=20", `
            <meta property="og:title" content="Listy (App) (@listy_app) on X">
            <meta name="twitter:creator" content="@listy_app">
            <meta property="og:description" content="Books &amp; movies">
            <meta property="og:image" content="https://pbs.twimg.com/media/photo?format=webp&amp;name=large">
            <meta property="article:published_time" content="2026-03-09T09:49:29.000Z">
        `);
        expect(post.TITLE).toBe("Listy (App) (@listy_app)");
        expect(post.AUTHOR).toBe("Listy (App) @listy_app");
        expect(post).not.toHaveProperty("USERNAME");
        expect(post.DESCRIPTION).toBe("Books & movies");
        expect(post.COVER).toBe("https://pbs.twimg.com/media/photo?format=webp&name=large");
        expect(post.AVATAR).toBeFalsy();
        expect(post.DATE).toBe("2026-03-09T09:49:29.000Z");
    });

    test("keeps a legacy Twitter link's profile image out of the post cover", async () => {
        const post = await extract("https://twitter.com/listy/status/456", `
            <meta property="og:title" content="Listy (@listy) en X">
            <meta name="twitter:creator" content="@listy">
            <meta property="og:description" content="Hola">
            <meta property="og:image" content="https://pbs.twimg.com/profile_images/123/avatar.png">
        `);
        expect(post.AUTHOR).toBe("Listy @listy");
        expect(post).not.toHaveProperty("USERNAME");
        expect(post.AVATAR).toBe("https://pbs.twimg.com/profile_images/123/avatar.png");
        expect(post.COVER).toBeFalsy();
        expect(post.DATE).toBeFalsy();
    });

    test("keeps the handle from the display title when creator metadata is missing", async () => {
        const profile = await extract("https://x.com/listy_app", `
            <meta property="og:title" content="Listy 📚 (@listy_app) / X">
        `);
        expect(profile.AUTHOR).toBe("Listy 📚 @listy_app");
        expect(profile).not.toHaveProperty("USERNAME");
    });

    test("ignores site branding when a post is unavailable", async () => {
        const post = await extract("https://mobile.x.com/listy/status/789", `
            <meta property="og:title" content="Post Not Found - X | 404 Error">
            <meta property="og:description" content="This post is unavailable.">
            <meta property="og:image" content="https://abs.twimg.com/icons/logo.png">
        `);
        for (const key of ["TITLE", "AUTHOR", "USERNAME", "DESCRIPTION", "COVER", "AVATAR", "DATE"]) {
            expect(post[key]).toBeFalsy();
        }
    });
});
