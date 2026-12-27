import { expect, test } from "vitest";
import {
  activeTheme,
  defaultPreferences,
  parsePreferences,
} from "./preferences-model";

test("a first start wears Rift", () => {
  expect(parsePreferences(null)).toEqual(defaultPreferences);
  expect(parsePreferences({ version: 99, theme: "deck" })).toEqual(
    defaultPreferences,
  );
  expect(defaultPreferences.theme).toBe("rift");
});
test("a saved theme and floating window survive a restart", () => {
  const saved = {
    ...defaultPreferences,
    theme: "orbit" as const,
    islandTheme: "deck" as const,
    motion: "calm" as const,
    detail: "light" as const,
    islandPinned: true,
    islandTransparency: 15,
  };
  expect(parsePreferences(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
});
test("an unknown theme falls back without losing the other choices", () => {
  const parsed = parsePreferences({
    version: 2,
    theme: "gone",
    islandTheme: "constructor",
    islandPinned: true,
  });
  expect(parsed.theme).toBe("rift");
  expect(parsed.islandTheme).toBe("same");
  expect(parsed.islandPinned).toBe(true);
});
test("choices from 0.8 carry over to the nearest theme", () => {
  const old = (palette: string, appearance: string) =>
    parsePreferences({
      version: 1,
      palette,
      appearance,
      islandEnabled: false,
      islandPinned: true,
      islandTransparency: 10,
    });
  expect(old("black", "dark").theme).toBe("rift");
  expect(old("ocean", "dark").theme).toBe("tide");
  expect(old("lavender", "light").theme).toBe("bloom");
  const system = old("forest", "system");
  expect([system.theme, system.dayTheme, system.followWindows]).toEqual([
    "aurora",
    "culture",
    true,
  ]);
  expect([
    system.islandEnabled,
    system.islandPinned,
    system.islandTransparency,
  ]).toEqual([false, true, 10]);
});
test("each window works out its own theme", () => {
  const base = { ...defaultPreferences, dayTheme: "ink" as const };
  expect(activeTheme(base, false, false)).toBe("rift");
  const follows = { ...base, followWindows: true };
  expect(activeTheme(follows, false, false)).toBe("ink");
  expect(activeTheme(follows, true, true)).toBe("rift");
  expect(activeTheme({ ...follows, islandTheme: "deck" }, false, true)).toBe(
    "deck",
  );
});
test("transparency stays inside its range", () => {
  for (const [value, kept] of [
    [90, 25],
    [-4, 0],
    [Number.NaN, 0],
  ])
    expect(
      parsePreferences({ version: 2, islandTransparency: value })
        .islandTransparency,
    ).toBe(kept);
});
