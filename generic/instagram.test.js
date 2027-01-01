import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { validateRecipeFields } from "../Engine/src/fieldValidator.js";
import { Log } from "../Engine/src/logger.js";
import { RecipeEngine } from "../Engine/src/recipe.js";
import { loadEnvVariables } from "../Engine/utils/test_utils.js";
import recipe from "./instagram.json";

await loadEnvVariables();

const post = "https://www.instagram.com/p/Example/?img_index=2";
const reel = "https://instagram.com/reel/Example/";
const image = "https://scontent.cdninstagram.com/example.jpg?size=640&signature=abc";
const preview = (title, creator = "") => `
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="823 likes, 4 comments - example on December 4">
  <meta property="og:image" content="${image.replace("&", "&amp;")}">
  <meta name="twitter:title" content="${creator}">`;

describe("Instagram links", () => {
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

  async function extract(html, url = post) {
    const engine = new RecipeEngine();
    engine.browserManager.page = browser.page;
    engine.browserManager.loadPage = async target => {
      expect(target).toBe(url);
      await browser.page.setContent(html);
    };
    const values = await engine.executeRecipe(recipe, "url_steps", url);
    return Object.fromEntries(recipe.url_steps
      .filter(step => step.output?.show)
      .map(({ output }) => [output.name, values[output.name]]));
  }

  test("loads only the shared Instagram page and returns existing link fields", () => {
    expect(recipe.list_type).toBe("generic");
    expect(recipe.recipe_shortcut).toBe("instagram_generic");
    expect(recipe.autocomplete_steps).toBeNull();
    for (const url of [post, reel, "https://m.instagram.com/example/reels/clip/"]) {
      expect(recipe.urls.some(prefix => url.startsWith(prefix))).toBe(true);
    }
    expect(recipe.urls.some(prefix => "https://instagram.com.example.org/".startsWith(prefix))).toBe(false);
    const loads = recipe.url_steps.filter(step => ["load", "api_request"].includes(step.command));
    expect(loads.map(step => [step.command, step.url, step.config.js])).toEqual([["load", "$INPUT", false]]);
    expect(validateRecipeFields(recipe, "url_steps").size).toBe(0);
  });

  test("separates the headline, expandable caption and byline on a reel", async () => {
    const html = preview('Studio on Instagram: &quot;Where next?\n\nA walk through the valley. #travel&quot;',
      "Studio (@studio.one_2) • Instagram reel");
    expect(await extract(html, reel)).toEqual({
      URL: reel, TITLE: "Where next?", DESCRIPTION: "A walk through the valley. #travel",
      AUTHOR: "Studio (@studio.one_2)", COVER: image, FOLLOWERS: "", FOLLOWING: "", POSTS: ""
    });
  });

  test("keeps a headline without punctuation separate from the following paragraphs", async () => {
    const item = await extract(preview('Studio on Instagram: &quot;First light 🌄\n\nBefore dawn\nOver the hills&quot;'));
    expect(item.TITLE).toBe("First light 🌄");
    expect(item.DESCRIPTION).toBe("Before dawn\nOver the hills");
  });

  test("keeps the carousel slide and a short caption without duplicating it", async () => {
    const item = await extract(preview("Mar en Instagram: «Luz &amp; color 🌊»"));
    expect(item).toMatchObject({ URL: post, TITLE: "Luz & color 🌊", AUTHOR: "Mar", COVER: image });
    expect(item.DESCRIPTION).toBeFalsy();
  });

  test("bounds a long heading at a word boundary and keeps the original text", async () => {
    const text = "A remarkably long caption ".repeat(35).trim();
    const item = await extract(preview(`Studio on Instagram: “${text}”`));
    expect(item.TITLE.length).toBeLessThanOrEqual(96);
    expect(text.startsWith(item.TITLE + " ")).toBe(true);
    expect(item.DESCRIPTION).toBe(text);
  });

  test("keeps embedded quotes and does not mistake mentions in the caption for the author", async () => {
    const item = await extract(preview('Studio on Instagram: &quot;She said &quot;hello&quot; (@friend). And left.&quot;'));
    expect(item.AUTHOR).toBe("Studio");
    expect(item.TITLE).toBe('She said "hello" (@friend).');
    expect(item.DESCRIPTION).toBe("And left.");
  });

  test("uses a profile name without follower counts or a redundant author", async () => {
    const profile = "https://www.instagram.com/studio/";
    const item = await extract(preview("Studio (@studio) • Instagram photos and videos"), profile);
    expect(item).toMatchObject({ URL: profile, TITLE: "Studio (@studio)", COVER: image });
    expect(item.AUTHOR).toBeFalsy();
    expect(item.DESCRIPTION).toBeFalsy();
  });

  test("separates profile counters from the Instagram boilerplate", async () => {
    const url = "https://www.instagram.com/nasa/?igsh=share";
    const html = preview("NASA (@nasa) • Instagram photos and videos")
      .replace("823 likes, 4 comments - example on December 4",
        "104M Followers, 96 Following, 5,058 Posts - See Instagram photos and videos from NASA (@nasa)");
    expect(await extract(html, url)).toMatchObject({
      TITLE: "NASA (@nasa)", FOLLOWERS: "104M", FOLLOWING: "96", POSTS: "5,058", DESCRIPTION: ""
    });
    for (const other of [post, reel]) {
      const item = await extract(html, other);
      for (const key of ["FOLLOWERS", "FOLLOWING", "POSTS"]) expect(item[key]).toBeFalsy();
    }
  });

  test("preserves localized units and genuine zeros for normalization", async () => {
    for (const [summary, followers, following, posts] of [
      ["1,2 M seguidores, 0 seguidos, 5.058 publicaciones", "1,2 M", "0", "5.058"],
      ["12.5K followers, 1,004 following, 1 post", "12.5K", "1,004", "1"],
      ["1 seguidor, 4 siguiendo, 1 publicación", "1", "4", "1"]
    ]) {
      const item = await extract('<meta property="og:description" content="' + summary + '">',
        "https://m.instagram.com/example/");
      expect(item).toMatchObject({ FOLLOWERS: followers, FOLLOWING: following, POSTS: posts });
    }
  });

  test("keeps a captionless post identifiable", async () => {
    const item = await extract(preview("Studio on Instagram", "Studio (@studio) • Instagram photo"));
    expect(item.TITLE).toBe("Studio");
    expect(item.AUTHOR).toBe("Studio (@studio)");
    expect(item.DESCRIPTION).toBeFalsy();
  });

  test("can identify a post from the creator card alone", async () => {
    const item = await extract(preview("", "Studio | Art (@studio) • Instagram photo"));
    expect(item.TITLE).toBe("Studio | Art (@studio)");
    expect(item.DESCRIPTION).toBeFalsy();
  });

  test("leaves inaccessible pages as links without login prompts or fabricated fields", async () => {
    const item = await extract(`<title>Login • Instagram</title>
      <meta property="og:title" content="Log in to Instagram">
      <meta property="og:description" content="Join Instagram to see more">
      <meta property="og:image" content="data:text/plain,login">`);
    expect(item.URL).toBe(post);
    for (const key of ["TITLE", "AUTHOR", "COVER", "DESCRIPTION"]) expect(item[key]).toBeFalsy();
  });
});
