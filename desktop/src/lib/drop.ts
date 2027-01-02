import type { ThemeId } from "../themes";
import { dropStills } from "./stills";

const ready = new Map<string, Promise<HTMLCanvasElement | null>>();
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
  const to = surface(Math.round(72 * pixels), Math.round(36 * pixels));
  const { width, height } = to.box;
  const source = from.c.getImageData(0, 0, from.box.width, from.box.height);
  to.c.putImageData(
    new ImageData(shrink(source, width, height), width, height),
    0,
    0,
  );
  return to.box;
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
