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

const curve = (c: number) =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const uncurve = (c: number) =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
/** Lightness, chroma and hue as the eye judges them (OKLCH). */
export function perceive(hex: string) {
  const [r, g, b] = parse(hex).map((c) => curve(c / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    d = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    light: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    chroma: Math.hypot(a, d),
    hue: (Math.atan2(d, a) * 180) / Math.PI,
  };
}
export function fromPerceived(light: number, chroma: number, hue: number) {
  const a = chroma * Math.cos((hue * Math.PI) / 180),
    d = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (light + 0.3963377774 * a + 0.2158037573 * d) ** 3,
    m = (light - 0.1055613458 * a - 0.0638541728 * d) ** 3,
    s = (light - 0.0894841775 * a - 1.291485548 * d) ** 3;
  return print(
    [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((c) => 255 * uncurve(Math.max(0, Math.min(1, c)))),
  );
}
