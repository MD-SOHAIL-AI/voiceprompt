/** Voice shortcuts and the dictionary as one plain file, to move them to
 * another computer. Everything in a file is checked before it is shown. */
export interface Words {
  shortcuts: Record<string, string>;
  dictionary: Record<string, string>;
}
const limits = {
  shortcuts: { entries: 100, from: 80, to: 4000, name: "voice shortcuts" },
  dictionary: { entries: 500, from: 240, to: 240, name: "dictionary words" },
} as const;
type Kind = keyof typeof limits;
export const kinds = Object.keys(limits) as Kind[];
/** The engine accepts 128 KB of settings, so a real file is never larger. */
export const largestFile = 1_000_000;

export function writeBackup(words: Words, now = new Date()) {
  return JSON.stringify(
    {
      app: "VoicePrompt",
      kind: "words",
      version: 1,
      saved: now.toISOString(),
      ...words,
    },
    null,
    2,
  );
}
export function backupName(now = new Date()) {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
  return `VoicePrompt words ${day}.json`;
}

function entries(value: unknown, kind: Kind) {
  const { entries: most, from, to, name } = limits[kind];
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`The ${name} in this file can't be read.`);
  const all = Object.entries(value).map(([key, text]) => {
    if (typeof text !== "string")
      throw new Error(`The ${name} in this file can't be read.`);
    return [key.trim(), text.trim()] as const;
  });
  if (all.length > most)
    throw new Error(`This file has more than ${most} ${name}.`);
  const bad = all.find(
    ([key, text]) => !key || !text || key.length > from || text.length > to,
  );
  if (bad)
    throw new Error(
      `One of the ${name} is empty or too long: “${(bad[0] || bad[1]).slice(0, 40)}”.`,
    );
  return Object.fromEntries(all);
}

export function readBackup(text: string): Words {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("This isn't a VoicePrompt backup.");
  }
  if (file?.app !== "VoicePrompt" || file.kind !== "words")
    throw new Error("This isn't a VoicePrompt backup.");
  if (typeof file.version !== "number" || file.version > 1)
    throw new Error("This backup needs a newer VoicePrompt. Update it first.");
  const words = {
    shortcuts: entries(file.shortcuts, "shortcuts"),
    dictionary: entries(file.dictionary, "dictionary"),
  };
  if (!kinds.some((kind) => Object.keys(words[kind]).length))
    throw new Error("This backup is empty.");
  return words;
}

/** What a file would add, and where it disagrees with what is here. */
export function compare(mine: Words, theirs: Words) {
  const added: Words = { shortcuts: {}, dictionary: {} };
  const different: Words = { shortcuts: {}, dictionary: {} };
  for (const kind of kinds) {
    const here = new Map(
      Object.entries(mine[kind]).map(([key, text]) => [
        key.toLowerCase(),
        text,
      ]),
    );
    for (const [key, text] of Object.entries(theirs[kind])) {
      const existing = here.get(key.toLowerCase());
      if (existing === undefined) added[kind][key] = text;
      else if (existing !== text) different[kind][key] = text;
    }
  }
  return { added, different };
}
export function combine(mine: Words, theirs: Words, replace: boolean): Words {
  const { added, different } = compare(mine, theirs);
  const result = {} as Words;
  for (const kind of kinds) {
    const changed = new Map(
      replace
        ? Object.entries(different[kind]).map(([key, text]) => [
            key.toLowerCase(),
            text,
          ])
        : [],
    );
    result[kind] = {
      ...Object.fromEntries(
        Object.entries(mine[kind]).map(([key, text]) => [
          key,
          changed.get(key.toLowerCase()) ?? text,
        ]),
      ),
      ...added[kind],
    };
    const { entries: most, name } = limits[kind];
    if (Object.keys(result[kind]).length > most)
      throw new Error(`Together that is more than ${most} ${name}.`);
  }
  return result;
}
export const count = (words: Words) =>
  kinds.reduce((sum, kind) => sum + Object.keys(words[kind]).length, 0);
