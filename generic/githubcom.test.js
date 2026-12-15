import { describe, expect, test } from "bun:test";
import { loadEnvVariables, runEngine } from "../Engine/utils/test_utils.js";

await loadEnvVariables();
const timeout = Number(process.env.TEST_TIMEOUT);
const preview = url => runEngine("generic/githubcom.json", "url", url);

describe("GitHub link previews", () => {
  test("extracts repository details without the GitHub boilerplate", async () => {
    const url = "https://github.com/swiftlang/swift";
    const item = await preview(url);
    expect(item.URL).toBe(url);
    expect(item.TITLE).toBe("swift");
    expect(item.AUTHOR).toBe("swiftlang");
    expect(item.DESCRIPTION).toMatch(/^The Swift Programming Language\.?$/);
    expect(item.COVER).toStartWith("https://");
    expect(item.ICON).toStartWith("https://avatars.githubusercontent.com/");
    expect(item.STARS).toMatch(/^\d/);
    expect(item.FORKS).toMatch(/^\d/);
    expect(item.LICENSE).toContain("Apache-2.0");
    expect(item.WEBSITE).toContain("swift.org");
  }, timeout);

  test("cleans the owner suffix and preserves the original link", async () => {
    const url = "https://github.com/fundure-ventures/RecipeKit#readme";
    const item = await preview(url);
    expect(item.URL).toBe(url);
    expect(item.TITLE).toBe("RecipeKit");
    expect(item.DESCRIPTION).not.toContain(" - fundure-ventures/RecipeKit");
    expect(item.AUTHOR).toBe("fundure-ventures");
    if (item.LANGUAGE) expect(item.LANGUAGE).toBe("JavaScript");
    if (item.LAST_COMMIT) expect(item.LAST_COMMIT).toMatch(/^\d{4}-\d{2}-\d{2}/);
  }, timeout);

  test("keeps a file's title and line anchor", async () => {
    const url = "https://github.com/fundure-ventures/RecipeKit/blob/main/README.md#L1";
    const item = await preview(url);
    expect(item.URL).toBe(url);
    expect(item.TITLE).toContain("README.md");
    expect(item.STARS).toBeFalsy();
    expect(item.FORKS).toBeFalsy();
  }, timeout);

  test("keeps an issue distinct from its repository", async () => {
    const url = "https://github.com/rails/rails/issues/1";
    const item = await preview(url);
    expect(item.URL).toBe(url);
    expect(item.TITLE).toContain("#1");
    expect(item.STARS).toBeFalsy();
  }, timeout);
});
