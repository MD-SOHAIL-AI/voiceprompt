import type { CanvasScene } from "../types";

/** The segment meter of the recorder's display. Every cell is faintly printed. */
const scene: CanvasScene = {
  kind: "canvas",
  drop: [137, 23, 0.8],
  fit: "stretch",
  flow: "right",
  backdrop(c, w, h) {
    c.clearRect(0, 0, w, h);
  },
  draw(c, { levels, pill }) {
    const columns = pill ? 26 : 54,
      rows = pill ? 6 : 9;
    const area = pill
      ? { x: 76, y: 11, w: 122, h: 24 }
      : { x: 0, y: 0, w: 1180, h: 760 };
    const w = area.w / columns,
      h = area.h / rows;
    c.fillStyle = "#1d2817";
    for (let x = 0; x < columns; x++) {
      const level = levels[Math.floor((x / columns) * 32)];
      const lit = Math.round(rows * Math.min(1, level * 1.05));
      for (let y = 0; y < rows; y++) {
        c.globalAlpha = rows - y <= lit ? 0.92 : 0.08;
        c.fillRect(area.x + x * w, area.y + y * h, w * 0.76, h * 0.72);
      }
    }
    c.globalAlpha = 1;
  },
};
export default scene;
