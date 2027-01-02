import type { ThemeId } from "../themes";
import { dropStills } from "./stills";

export interface DropPicture {
  whole: HTMLCanvasElement;
  /** Only what shines in it, without the ground it lies on. */
  light: HTMLCanvasElement;
}
const ready = new Map<string, Promise<DropPicture | null>>();
/** The drop of a theme in exactly the pixels that the screen has for it. */
export function dropPicture(theme: ThemeId, pixels: number) {
  const key = `${theme} ${pixels}`;
  let picture = ready.get(key);
  if (!picture) {
    picture = prepare(dropStills[theme], pixels).catch(() => {
      ready.delete(key);
      return null;
    });
    ready.set(key, picture);
  }
  return picture;
}

async function prepare(url: string | undefined, pixels: number) {
  if (!url) return null;
  const image = new Image();
  image.src = url;
  await image.decode();
  const from = surface(image.naturalWidth, image.naturalHeight);
  from.c.drawImage(image, 0, 0);
  const width = Math.round(72 * pixels),
    height = Math.round(36 * pixels);
  const whole = surface(width, height),
    light = surface(width, height);
  const colours = shrink(
    from.c.getImageData(0, 0, from.box.width, from.box.height),
    width,
    height,
  );
  whole.c.putImageData(new ImageData(colours, width, height), 0, 0);
  light.c.putImageData(new ImageData(shine(colours), width, height), 0, 0);
  return { whole: whole.box, light: light.box };
}
/** What is brighter than the ground, which is the colour most pixels have. */
export function shine(colours: Uint8ClampedArray) {
  const middle = (channel: number) => {
    const all = [];
    for (let i = channel; i < colours.length; i += 4) all.push(colours[i]);
    return all.sort((a, b) => a - b)[all.length >> 1];
  };
  const ground = [middle(0), middle(1), middle(2)];
  return colours.map((value, i) =>
    i % 4 === 3 ? value : value - ground[i % 4],
  );
}
function surface(width: number, height: number) {
  const box = document.createElement("canvas");
  box.width = width;
  box.height = height;
  const c = box.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("No canvas.");
  return { box, c };
}

/**
 * Every new pixel is the mean of all that it covers, parts of pixels included.
 * Browsers take a shortcut here, and a thin bright ring turns into dots.
 */
export function shrink(
  { data, width, height }: Pick<ImageData, "data" | "width" | "height">,
  w: number,
  h: number,
) {
  const across = shares(width, w),
    down = shares(height, h);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0, 0];
      for (const [row, tall] of down[y])
        for (const [column, wide] of across[x]) {
          const at = (row * width + column) * 4;
          for (let i = 0; i < 4; i++) sum[i] += data[at + i] * tall * wide;
        }
      out.set(sum, (y * w + x) * 4);
    }
  return out;
}
/** Which old pixels each new one covers, and how much each of them counts. */
function shares(from: number, to: number) {
  const size = from / to;
  return Array.from({ length: to }, (_, i) => {
    const start = i * size,
      end = Math.min(from, start + size);
    const found: [number, number][] = [];
    for (let at = Math.floor(start); at < end - 1e-9; at++)
      found.push([
        at,
        (Math.min(at + 1, end) - Math.max(at, start)) / (end - start),
      ]);
    return found;
  });
}
