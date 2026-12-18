import { describe, expect, test } from "bun:test";
import { spotifyFixture } from "../Engine/utils/spotifyFixtures.js";
import recipe from "./spotify.json";

describe("Spotify songs", () => {
  const extract = spotifyFixture(recipe, "track");

  test("keeps all credited artists, the album and the full song duration", async () => {
    const result = await extract(`
      <meta property="og:title" content="Song (feat. Two)">
      <meta property="og:description" content="One, Two · A · B · Song · 2020">
      <meta name="music:musician_description" content="One, Two">
      <meta name="music:release_date" content="2020-03-20">
      <meta name="music:duration" content="200">
      <meta property="og:image" content="https://i.scdn.co/image/cover">`, "intl-es/");
    expect(result).toMatchObject({
      TITLE: "Song (feat. Two)", AUTHOR: "One, Two", ALBUM: "A · B", DATE: "2020",
      COVER: "https://i.scdn.co/image/cover", TRACK_TITLE1: "Song (feat. Two)", TRACK_DURATION_MS1: "200000"
    });
    expect(result.TRACK_TITLE2).toBeUndefined();
  });

  test("does not turn a partial summary or missing duration into song details", async () => {
    const result = await extract(`
      <meta property="og:title" content="Solo">
      <meta property="og:description" content="One · Song · 2020">`, "");
    expect(result.TITLE).toBe("Solo");
    expect(result.ALBUM).toBeFalsy();
    expect(result.TRACK_DURATION_MS1).toBeFalsy();
  });
});
