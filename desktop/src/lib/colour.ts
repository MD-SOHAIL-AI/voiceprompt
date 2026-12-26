type Channels = [number, number, number];
const parse = (hex: string): Channels => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const print = (channels: number[]) =>
  `#${channels.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

/** `share` of `to` painted over `from`. */
export function mix(from: string, to: string, share: number) {
  const b = parse(to);
  return print(parse(from).map((c, i) => c + (b[i] - c) * share));
}
function luminance(hex: string) {
  const [r, g, b] = parse(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast ratio between two colours. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Moves a colour towards `anchor` until it reads on `behind`. */
export function ensure(
  colour: string,
  behind: string,
  ratio: number,
  anchor: string,
) {
  let result = colour;
  for (
    let share = 0.08;
    contrast(result, behind) < ratio && share <= 1;
    share += 0.08
  )
    result = mix(colour, anchor, share);
  return result;
}
export const readable = (behind: string) =>
  contrast("#ffffff", behind) >= contrast("#101318", behind)
    ? "#ffffff"
    : "#101318";
