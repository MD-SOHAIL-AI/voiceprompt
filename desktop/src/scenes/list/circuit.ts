import type { CanvasScene } from "../types";
import { chance, disc, line, rays } from "../draw";

const logo = rays.map((d) => new Path2D(d));

const scene: CanvasScene = {
  kind: "canvas",
  drop: [132, 23, 0.95],
  focus: { x: 830, y: 360, zoom: 0.42 },
  backdrop(c, w, h) {
    const board = c.createLinearGradient(0, 0, w, h);
    board.addColorStop(0, "#0f6b4c");
    board.addColorStop(1, "#07402f");
    c.fillStyle = board;
    c.fillRect(0, 0, w, h);
  },
  draw(c, { levels, pill }) {
    const cx = pill ? 132 : 830,
      cy = pill ? 23 : 360,
      size = pill ? 12 : 128,
      count = pill ? 4 : 11,
      pitch = pill ? 5.2 : 20,
      middle = (count - 1) / 2;
    c.lineJoin = c.lineCap = "round";
    // Each side turns "away from the chip, along the edge" into x and y.
    const sides: ((away: number, along: number) => [number, number])[] = [
      (a, b) => [cx + size + a, cy + b],
      (a, b) => [cx - size - a, cy + b],
      (a, b) => [cx + b, cy - size - a],
      (a, b) => [cx + b, cy + size + a],
    ];
    sides.forEach((at, side) => {
      for (let i = 0; i < count; i++) {
        const edge = (i - middle) * pitch,
          k = Math.abs(i - middle),
          r = chance(side * 31 + i * 7),
          level = levels[(side * 8 + i * 3) % 32],
          sign = Math.sign(edge) || 1;
        const out = pill ? 6 + r * 4 : 28 + k * 15,
          bend = pill ? 4 : 26 + (count / 2 - k) * 8 + r * 42,
          run = pill ? 22 + r * 30 : side === 1 ? 14 + r * 46 : 80 + r * 330;
        const points = [
          at(0, edge),
          at(out, edge),
          at(out + bend, edge + sign * bend),
          at(out + bend + (side > 1 ? run * 0.35 : run), edge + sign * bend),
        ];
        line(
          c,
          points.map(([x, y]) => [
            x + (pill ? 0.4 : 1.5),
            y + (pill ? 0.6 : 2.5),
          ]),
          pill ? 1.6 : 6,
          "rgba(0,30,20,.35)",
        );
        line(c, points, pill ? 1.3 : 5, "#c9963a");
        if (level > 0.22) {
          const length = points
            .slice(1)
            .reduce(
              (sum, p, z) =>
                sum + Math.hypot(p[0] - points[z][0], p[1] - points[z][1]),
              0,
            );
          c.setLineDash([length * level, length]);
          line(c, points, pill ? 2.6 : 10, "rgba(255,243,176,.22)");
          line(c, points, pill ? 1.3 : 4.4, "#fff2b8");
          c.setLineDash([]);
        }
        const [x, y] = points[3],
          via = pill ? 1.5 : 6.5;
        disc(c, x, y, via, level > 0.45 ? "#ffe9a8" : "#d8a443");
        disc(c, x, y, via * 0.42, "#06281f");
      }
    });
    c.save();
    c.shadowColor = "rgba(0,20,14,.6)";
    c.shadowBlur = pill ? 4 : 30;
    c.shadowOffsetY = pill ? 1 : 14;
    c.fillStyle = "#17201f";
    c.beginPath();
    c.roundRect(cx - size, cy - size, size * 2, size * 2, pill ? 2.5 : 14);
    c.fill();
    c.restore();
    c.fillStyle = "#d8dccf";
    const leg = pill ? 1 : 5;
    for (let i = 0; i < count; i++) {
      const at = (i - middle) * pitch - leg * 0.9;
      c.fillRect(cx + size - leg * 0.4, cy + at, leg * 2, leg * 1.8);
      c.fillRect(cx - size - leg * 1.6, cy + at, leg * 2, leg * 1.8);
      c.fillRect(cx + at, cy - size - leg * 1.6, leg * 1.8, leg * 2);
      c.fillRect(cx + at, cy + size - leg * 0.4, leg * 1.8, leg * 2);
    }
    c.save();
    c.translate(cx - size * 0.7, cy - size * 0.62);
    c.scale((size * 1.4) / 100, (size * 1.4) / 100);
    c.beginPath();
    c.rect(0, 0, 100, 100);
    c.clip();
    logo.forEach((ray, i) => {
      c.fillStyle = i % 2 ? "#d8a443" : "#ffe9a8";
      c.fill(ray);
    });
    c.restore();
  },
};
export default scene;
