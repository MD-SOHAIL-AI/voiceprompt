import { expect, test } from "vitest";
import { contrast } from "./lib/colour";
import { themeGroups, themeList, themeTokens } from "./themes";

const scenes = import.meta.glob("./scenes/list/*.ts");

test("there are thirty-two free themes and four earned ones, each with a scene and a group", () => {
  expect(themeList).toHaveLength(36);
  expect(new Set(themeList.map((theme) => theme.name)).size).toBe(36);
  expect(themeList.filter((theme) => !theme.earned)).toHaveLength(32);
  for (const theme of themeList) {
    expect(themeGroups).toContain(theme.group);
    expect(Object.keys(scenes)).toContain(`./scenes/list/${theme.id}.ts`);
  }
});

test.each(themeList.map((theme) => [theme.name, theme] as const))(
  "%s keeps text readable",
  (_, theme) => {
    const t = themeTokens(theme);
    const weak: string[] = [];
    const check = (front: string, behind: string, least: number) => {
      const ratio = contrast(t[front], t[behind]);
      if (ratio < least)
        weak.push(`${front} on ${behind} is ${ratio.toFixed(2)}`);
    };
    for (const behind of [
      "background",
      "rail",
      "surface",
      "input",
      "hover",
      "selected",
      "button",
    ])
      check("text", behind, 4.5);
    for (const behind of [
      "background",
      "surface",
      "input",
      "hover",
      "selected",
    ])
      check("muted", behind, 4.5);
    for (const behind of ["background", "surface", "input"]) {
      check("accent", behind, 4.5);
      check("button-border", behind, 3);
    }
    check("primary-ink", "primary", 4.5);
    check("primary-ink", "primary-hover", 4.5);
    check("amber", "warning-bg", 4.5);
    check("text", "warning-bg", 4.5);
    check("amber-ink", "amber", 4.5);
    check("danger", "danger-bg", 4.5);
    check("text", "danger-bg", 4.5);
    check("success", "background", 4.5);
    check("island-ink", "island", 4.5);
    check("island-muted", "island", 4.5);
    check("island-strong", "island", 4.5);
    expect(weak).toEqual([]);
  },
);

test("every theme has a drop for the floating window and a picture of its line", () => {
  const names = (files: Record<string, unknown>) =>
    Object.keys(files).map((path) =>
      path.split("/").at(-1)!.replace(".webp", ""),
    );
  const ids = themeList.map(({ id }) => id).sort();
  expect(names(import.meta.glob("./assets/drops/*.webp")).sort()).toEqual(ids);
  expect(names(import.meta.glob("./assets/pills/*.webp")).sort()).toEqual(ids);
});
