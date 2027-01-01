import { expect, test } from "bun:test";
import { deniedResponse } from "../utils/providerPage.js";

test("only explicit provider denials can make a live check unavailable", () => {
    expect(deniedResponse(403, "www.vivino.com", false)).toBe(true);
    expect(deniedResponse(202, "html.duckduckgo.com", true)).toBe(true);
    expect(deniedResponse(202, "html.duckduckgo.com", false)).toBe(false);
    expect(deniedResponse(202, "www.vivino.com", true)).toBe(false);
    for (const status of [200, 204, 301, 404, 429, 500, undefined]) {
        expect(deniedResponse(status, "html.duckduckgo.com", true)).toBe(false);
    }
});
