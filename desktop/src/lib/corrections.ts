export interface Correction {
  from: string;
  to: string;
}
const bare = (word: string) =>
  word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, "");

/**
 * Finds the words somebody corrected, like "jason" to "JSON". Rewritten
 * sentences are left alone: only short swaps between unchanged words count.
 */
export function corrections(before: string, after: string): Correction[] {
  const a = before.trim().split(/\s+/),
    b = after.trim().split(/\s+/);
  if (a.length > 400 || b.length > 400) return [];
  // Longest common subsequence of words.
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
  if (table[0][0] < Math.min(a.length, b.length) / 2 && a.length > 3) return [];
  const found: Correction[] = [];
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    const from: string[] = [],
      to: string[] = [];
    while (
      (i < a.length || j < b.length) &&
      !(i < a.length && j < b.length && a[i] === b[j])
    ) {
      if (j >= b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1]))
        from.push(a[i++]);
      else to.push(b[j++]);
    }
    const heard = bare(from.join(" ")),
      meant = bare(to.join(" "));
    if (
      heard &&
      meant &&
      heard !== meant &&
      from.length <= 3 &&
      to.length <= 3 &&
      heard.length > 2 &&
      !found.some((item) => item.from.toLowerCase() === heard.toLowerCase())
    )
      found.push({ from: heard.toLowerCase(), to: meant });
  }
  return found.slice(0, 3);
}
