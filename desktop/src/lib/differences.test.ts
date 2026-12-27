import { expect, test } from "vitest";
import { differences } from "./differences";

test("only the words that differ are marked", () => {
  expect(
    differences(
      "I like gardening in the morning.",
      "I like guarding in the morning",
    ),
  ).toEqual([
    { text: "I like", other: false },
    { text: "guarding", other: true },
    { text: "in the morning", other: false },
  ]);
});
test("capitals and full stops are no difference", () =>
  expect(differences("Hello there.", "hello there")).toEqual([
    { text: "hello there", other: false },
  ]));
test("invented and missing words don't shift the rest", () => {
  expect(differences("one two three four", "one three four five")).toEqual([
    { text: "one three four", other: false },
    { text: "five", other: true },
  ]);
  expect(differences("", "all new")).toEqual([
    { text: "all new", other: true },
  ]);
  expect(differences("gone", "")).toEqual([]);
});
