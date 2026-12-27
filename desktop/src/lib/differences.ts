export interface Piece {
  text: string;
  /** The other version has something else here. */
  other: boolean;
}
const plain = (word: string) =>
  word.toLocaleLowerCase().replace(/[^\p{L}\p{N}']+/gu, "");

/** Splits `text` into stretches that `original` has too and ones that it doesn't. */
export function differences(original: string, text: string): Piece[] {
  const a = original.split(/\s+/).map(plain).filter(Boolean).slice(0, 400);
  const shown = text.split(/\s+/).filter(Boolean).slice(0, 400);
  const b = shown.map(plain);
  const table = Array.from(
    { length: a.length + 1 },
    () => new Uint16Array(b.length + 1),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i][j] =
        a[i] === b[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
  const pieces: Piece[] = [];
  let i = 0;
  shown.forEach((word, j) => {
    while (i < a.length && a[i] !== b[j] && table[i + 1][j] >= table[i][j + 1])
      i++;
    const same = !b[j] || (i < a.length && a[i] === b[j]);
    if (same && b[j]) i++;
    const last = pieces.at(-1);
    if (last && last.other === !same) last.text += ` ${word}`;
    else pieces.push({ text: word, other: !same });
  });
  return pieces;
}
