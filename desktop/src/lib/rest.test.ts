import { describe, expect, it } from "vitest";
import { parsePlace } from "./rest";

describe("coming back to a window that rested", () => {
  it("returns to the page and settings tab that were open", () => {
    expect(parsePlace('{"page":"Settings","tab":"Models"}')).toEqual({
      page: "Settings",
      tab: "Models",
    });
  });
  it("starts at Home when the saved place is missing or unknown", () => {
    const home = { page: "Dictation", tab: "Voice" };
    for (const text of [null, "", "{", "7", '{"page":"Elsewhere","tab":1}'])
      expect(parsePlace(text)).toEqual(home);
  });
});
