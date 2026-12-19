import { describe, expect, test } from "bun:test";
import { runEngine } from "../Engine/utils/test_utils.js";

const recipe = "anime/anilist.json";
const frieren = "https://anilist.co/anime/154587";

// The CLI emits empty slots for fixed loops. Mobile suggestions require a title and URL.
async function search(query) {
    const rows = await runEngine(recipe, "autocomplete", query);
    return rows.filter(row => row.TITLE && row.URL);
}

describe("AniList live", () => {
    test("returns ten selectable results for a large franchise", async () => {
        const rows = await search("Attack on Titan");
        expect(rows).toHaveLength(10);
        expect(rows).toContainEqual(expect.objectContaining({
            TITLE: "Attack on Titan",
            URL: "https://anilist.co/anime/16498",
            SUBTITLE: "TV · 2013",
        }));
        for (const row of rows) {
            expect(row.COVER).toMatch(/^https:\/\//);
            expect(row.URL).toMatch(/^https:\/\/anilist\.co\/anime\/\d+$/);
            expect(row.SUBTITLE).not.toMatch(/null|\$|·$/);
        }
    }, 30000);

    test("finds the original series by its Japanese title", async () => {
        const rows = await search("葬送のフリーレン");
        expect(rows.some(row => row.TITLE.startsWith("Sousou no Frieren"))).toBe(true);
        expect(rows.find(row => row.URL === frieren)?.SUBTITLE).toBe("TV · 2023");
    }, 30000);

    test("resolves a shared URL with a slug to the canonical anime", async () => {
        const item = await runEngine(recipe, "url", frieren + "/Sousou-no-Frieren/?ref=share");
        expect(item.URL).toBe(frieren);
        expect(item.TITLE).toMatch(/^Frieren: Beyond Journey[’']s End$/);
        expect(item.PRODUCTION_COMPANIES).toBe("MADHOUSE");
        expect(item.ORIGINAL_TITLE).toBe("葬送のフリーレン");
        expect(item.DATE).toBe("2023");
        expect(item.EPISODES).toBe("28");
        expect(item.DESCRIPTION.length).toBeGreaterThan(50);
        expect(item.COVER).toMatch(/^https:\/\//);
    }, 30000);

    test("leaves an unknown episode count empty", async () => {
        const item = await runEngine(recipe, "url", "https://anilist.co/anime/21");
        expect(item.TITLE.toUpperCase()).toBe("ONE PIECE");
        expect(item.DATE).toBe("1999");
        expect(item.EPISODES ?? "").toBe("");
    }, 30000);
});
