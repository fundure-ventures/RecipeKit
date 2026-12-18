import { describe, expect, test } from "bun:test";
import { spotifyFixture } from "../Engine/utils/spotifyFixtures.js";
import recipe from "./spotify.json";

describe("Spotify albums", () => {
  const extract = spotifyFixture(recipe, "album");

  test("keeps the clean title, credits and year with a partial track list", async () => {
    const result = await extract(`
      <meta property="og:title" content="Listen to A &amp; B - Album by One, Two | Spotify">
      <meta property="og:description" content="One, Two · Album · 2023 · 3 songs">
      <meta name="music:release_date" content="2023-02-14">
      <meta property="og:image" content="https://i.scdn.co/image/art">
      <meta name="music:song"><meta name="music:song"><meta name="music:song">
      <h1>A &amp; B</h1>
      <div data-testid="infinite-scroll-list">
        <div data-testid="track-row"><p data-encore-id="listRowTitle">Intro</p><span>One</span></div>
        <div data-testid="track-row"><p data-encore-id="listRowTitle">Outro</p><span>Two</span></div>
      </div>`);
    expect(result).toMatchObject({
      TITLE: "A & B", AUTHOR: "One, Two", DATE: "2023", COVER: "https://i.scdn.co/image/art",
      TRACK_COUNT: "3", TRACK_TITLE1: "Intro", TRACK_TITLE2: "Outro"
    });
    expect(result.TRACK_TITLE3).toBeUndefined();
  });

  test("cleans the social title when the heading is missing", async () => {
    const result = await extract(`
      <meta property="og:title" content="Listen to Late Night - EP by Duo | Spotify">
      <meta property="og:description" content="Listen on Spotify">
      <meta name="music:release_date" content="unknown">`, "");
    expect(result.TITLE).toBe("Late Night");
    expect(result.AUTHOR).toBeFalsy();
    expect(result.DATE).toBeFalsy();
    expect(result.TRACK_TITLE1).toBeUndefined();
  });
});
