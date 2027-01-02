import type { CanvasScene } from "../types";

const colours = ["#e5243b", "#0072ce", "#00a651", "#f7941d", "#7b3fa0"];

function lines(
  c: CanvasRenderingContext2D,
  levels: ArrayLike<number>,
  width: number,
  rows: number[],
  thick: number,
  step: number,
  stops: number,
) {
  c.lineJoin = "round";
  c.lineWidth = thick;
  const run = width / stops;
  rows.forEach((start, i) => {
    let y = start,
      x = 0;
    c.beginPath();
    c.moveTo(-20, start);
    for (let k = 0; k < stops; k++) {
      // Lines on a map bend at fixed angles, so the voice moves in steps.
      const next = start - levels[(k * 4 + i * 7) % 32] * 3.4 * step;
      const half = Math.abs(next - y) / 2,
        middle = x + run / 2;
      c.lineTo(middle - half, y);
      c.lineTo(middle + half, next);
      y = next;
      x += run;
    }
    c.lineTo(width + 20, y);
    c.strokeStyle = colours[i];
    c.stroke();
  });
}

const scene: CanvasScene = {
  kind: "canvas",
  drop: [134, 29, 0.8],
  fit: "stretch",
  backdrop(c, w, h) {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, w, h);
  },
  draw(c, { levels, pill }) {
    if (pill) {
      lines(c, levels, 264, [27, 33, 39], 4.2, 5, 7);
      return;
    }
    lines(c, levels, 1180, [430, 462, 494, 526, 558], 15, 26, 9);
  },
};
export default scene;
