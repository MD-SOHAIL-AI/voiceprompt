import { expect, test } from "vitest";
import {
  backupName,
  combine,
  compare,
  count,
  readBackup,
  writeBackup,
} from "./backup";

const mine = {
  shortcuts: { "my mail": "me@example.com", "sign off": "Thanks" },
  dictionary: { "chat g p t": "ChatGPT" },
};

test("a backup comes back exactly as it was", () => {
  const day = new Date(2026, 11, 27, 9);
  expect(readBackup(writeBackup(mine, day))).toEqual(mine);
  expect(backupName(day)).toBe("VoicePrompt words 2026-12-27.json");
});

test("anything that is not a whole backup is refused", () => {
  const file = (extra: object) =>
    JSON.stringify({ app: "VoicePrompt", kind: "words", version: 1, ...extra });
  for (const text of [
    "",
    "[]",
    "null",
    "{}",
    file({}),
    file({ version: 2, ...mine }),
    file({ shortcuts: ["a"] }),
    file({ shortcuts: { a: 5 } }),
    file({ shortcuts: { a: " " } }),
    file({ dictionary: { a: "x".repeat(241) } }),
    file({
      shortcuts: Object.fromEntries(
        Array.from({ length: 101 }, (_, i) => [`word ${i}`, "x"]),
      ),
    }),
  ])
    expect(() => readBackup(text), text.slice(0, 60)).toThrow();
});

test("nothing of yours changes unless you say so", () => {
  const theirs = {
    shortcuts: { "My mail": "new@example.com", hello: "Hi there" },
    dictionary: { "chat g p t": "ChatGPT" },
  };
  const { added, different } = compare(mine, theirs);
  expect([count(added), count(different)]).toEqual([1, 1]);
  expect(combine(mine, theirs, false).shortcuts).toEqual({
    "my mail": "me@example.com",
    "sign off": "Thanks",
    hello: "Hi there",
  });
  expect(combine(mine, theirs, true).shortcuts["my mail"]).toBe(
    "new@example.com",
  );
});
