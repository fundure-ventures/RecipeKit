import { describe, expect, test } from "bun:test";
import { spotifyFixture } from "../Engine/utils/spotifyFixtures.js";
import recipe from "./spotify.json";

describe("Spotify artists", () => {
  const extract = spotifyFixture(recipe, "artist");

  test("uses the portrait, biography and popular titles without play counts", async () => {
    const result = await extract(`
      <meta property="og:title" content="Duo">
      <meta property="og:image" content="https://i.scdn.co/image/portrait">
      <meta property="og:description" content="Artist · 5M monthly listeners.">
      <div data-testid="expandable-description">Two musicians … see more</div>
      <div><div data-testid="track-row"><p data-encore-id="listRowTitle">First</p><span>92,800</span></div></div>`);
    expect(result).toMatchObject({
      TITLE: "Duo", COVER: "https://i.scdn.co/image/portrait", DESCRIPTION: "Two musicians …",
      TRACK_TITLE1: "First"
    });
    expect(result.AUTHOR).toBeUndefined();
  });

  test("keeps complete bios and omits missing bios instead of saving listener counts", async () => {
    const complete = await extract('<div data-testid="expandable-description">Live since 2008.</div>');
    expect(complete.DESCRIPTION).toBe("Live since 2008.");
    const sparse = await extract('<meta property="og:description" content="Artist · 5M monthly listeners.">');
    expect(sparse.DESCRIPTION).toBeFalsy();
    expect(sparse.TRACK_TITLE1).toBeUndefined();
  });
});
