import { expect, test } from "vitest";
import { corrections } from "./corrections";

test("learns a name or term that was swapped", () => {
  expect(
    corrections("send the jason file to me.", "send the JSON file to me."),
  ).toEqual([{ from: "jason", to: "JSON" }]);
  expect(
    corrections("I use pie torch for this", "I use PyTorch for this"),
  ).toEqual([{ from: "pie torch", to: "PyTorch" }]);
});
test("keeps punctuation out of the dictionary", () => {
  expect(corrections("Ask mohammed, please", "Ask Mohamed, please")).toEqual([
    { from: "mohammed", to: "Mohamed" },
  ]);
});
test("does not learn from added, removed or rewritten text", () => {
  expect(corrections("hello there", "hello there my friend")).toEqual([]);
  expect(corrections("please do it now", "do it now")).toEqual([]);
  expect(
    corrections(
      "we should move the meeting to friday",
      "Could everyone join on Monday at noon instead",
    ),
  ).toEqual([]);
  expect(corrections("same text", "same text")).toEqual([]);
});
