import { testProviderPage } from "../Engine/utils/providerPage.js";
import { expect, test, describe } from "bun:test";
import { runEngine, findEntry, loadEnvVariables } from '../Engine/utils/test_utils.js';

// Add process.env variables from the .env file
await loadEnvVariables();
const TIMEOUT = parseInt(process.env.TEST_TIMEOUT);

const RECIPE = "boardgamegeek.json";
const INPUT = {
    AUTOCOMPLETE: "Trivial Pursuit",
    URL: "https://boardgamegeek.com/boardgame/2952/trivial-pursuit-genus-edition"
}

const ENTRY = {TITLE: "Trivial Pursuit: Genus Edition", SUBTITLE: "1981"};

describe(RECIPE, () => {
    testProviderPage({
        recipe: `boardgames/${RECIPE}`,
        type: "autocomplete",
        input: INPUT.AUTOCOMPLETE,
        url: "https://www.boardgamegeek.com/search/boardgame?q=Trivial%20Pursuit&showcount=20",
        html: `<table class="collection_table">
            <tr><th>Title</th></tr>
            <tr><td class="collection_objectname"><a href="/boardgame/2">Trivial Pursuit</a><span>(1981)</span></td></tr>
            <tr><td><img src="https://example.org/game.jpg"></td>
              <td class="collection_objectname">
                <a href="/boardgame/2952/trivial-pursuit-genus-edition">Trivial Pursuit: Genus Edition</a>
                <span>(1981)</span>
              </td>
            </tr>
        </table>`
    }, results => {
        const entry = findEntry(results, ENTRY.TITLE, ENTRY.SUBTITLE);
        expect(entry.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
        expect(entry.URL).toMatch(/^https:\/\/www\.boardgamegeek\.com\/boardgame\/2952\/trivial-pursuit-genus-edition$/i);
    });

    test("--type url", async () => {
        const result = await runEngine (`boardgames/${RECIPE}`, "url", INPUT.URL);

        expect(result.URL).toBe(INPUT.URL);
        expect(result.TITLE).toBe(ENTRY.TITLE);
        expect(result.DATE).toBe(ENTRY.SUBTITLE);
        expect(result.DESCRIPTION).toBeDefined();
        expect(result.PLAYERS).toBeDefined();
        expect(result.TIME).toBeDefined();
        expect(result.CATEGORY).toBeDefined();
        expect(result.RATING).toBeDefined();
        expect(result.COVER).toMatch(/^https:\/\/.*\.(jpg|jpeg|png|webp)$/i);
    }, TIMEOUT);
});
