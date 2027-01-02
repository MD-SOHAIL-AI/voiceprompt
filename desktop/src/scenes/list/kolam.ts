import type { CanvasScene } from "../types";
import { disc } from "../draw";

type Vector = [number, number];
const reach = 5,
  cell = 58;
const inside = (x: number, y: number) => Math.abs(x) + Math.abs(y) <= reach;
/** Places where the line turns back instead of crossing to the next dot. */
const closed = (x: number, y: number, across: boolean) => {
  const a = Math.abs(across ? x + 0.5 : x),
    b = Math.abs(across ? y : y + 0.5);
  return [
    [1.5, 1],
    [1, 1.5],
    [0.5, 3],
    [3, 0.5],
    [2.5, 2],
    [2, 2.5],
  ].some(([p, q]) => a === p && b === q);
};
const ways: Vector[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
/** One line that loops round every dot, as a kolam is drawn by hand. */
function kolam() {
  const dots: Vector[] = [];
  let path = "";
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) if (inside(x, y)) dots.push([x, y]);
  for (const [x, y] of dots) {
    const joined = ways.map(
      ([a, b]) =>
        inside(x + a, y + b) &&
        !closed(Math.min(x, x + a), Math.min(y, y + b), a !== 0),
    );
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        p = ways[i],
        q = ways[j];
      const from: Vector = joined[i]
          ? [p[0] * 0.5, p[1] * 0.5]
          : [p[0] * 0.4, p[1] * 0.4],
        to: Vector = joined[j]
          ? [q[0] * 0.5, q[1] * 0.5]
          : [q[0] * 0.4, q[1] * 0.4];
      const slope: Vector = [(q[0] - p[0]) * 0.707, (q[1] - p[1]) * 0.707];
      const leave = joined[i] ? slope : q,
        arrive: Vector = joined[j] ? slope : [-p[0], -p[1]];
      const at = ([a, b]: Vector) =>
        `${((x + a) * cell).toFixed(1)} ${((y + b) * cell).toFixed(1)}`;
      path += `M${at(from)}C${at([from[0] + leave[0] * 0.24, from[1] + leave[1] * 0.24])} ${at([to[0] - arrive[0] * 0.24, to[1] - arrive[1] * 0.24])} ${at(to)}`;
    }
  }
  return {
    path: new Path2D(path),
    dots: dots.map(([x, y]): Vector => [x * cell, y * cell]),
  };
}
let whole: ReturnType<typeof kolam> | undefined;

const scene: CanvasScene = {
  kind: "canvas",
  drop: [124, 23, 1.15],
  focus: { x: 826, y: 384, zoom: 0.28 },
  backdrop(c, w, h) {
    const floor = c.createRadialGradient(
      w * 0.7,
      h * 0.45,
      0,
      w * 0.7,
      h * 0.45,
      w * 0.8,
    );
    floor.addColorStop(0, "#ad3026");
    floor.addColorStop(1, "#7c1a14");
    c.fillStyle = floor;
    c.fillRect(0, 0, w, h);
  },
  draw(c, { levels, pill, time }) {
    c.strokeStyle = "#fff6ea";
    if (pill) {
      c.lineWidth = 2.2;
      for (let i = 0; i < 6; i++) {
        const x = 84 + i * 20;
        c.beginPath();
        c.moveTo(x - 10, 23);
        c.bezierCurveTo(x - 4, 9, x + 4, 9, x + 10, 23);
        c.moveTo(x - 10, 23);
        c.bezierCurveTo(x - 4, 37, x + 4, 37, x + 10, 23);
        c.stroke();
        disc(c, x, 23, 1.6 + 3.6 * levels[i * 5], "#ffc43a");
      }
      return;
    }
    whole ??= kolam();
    c.translate(826, 384);
    c.lineWidth = 5.4;
    c.lineCap = "round";
    c.stroke(whole.path);
    for (const [x, y] of whole.dots) {
      // Sound spreads from the middle dot outwards.
      const level =
        levels[16 + Math.min(15, Math.floor((Math.hypot(x, y) / 292) * 15))];
      const lamp = Math.max(0, Math.min(1, (level - 0.34) * 6));
      const r = 4 + 13 * level * level;
      disc(c, x, y, r, "#fff6ea");
      if (lamp) {
        c.globalAlpha = lamp;
        disc(c, x, y, r + 0.4, "#ffc43a");
        c.globalAlpha =
          lamp * (0.16 + 0.04 * Math.sin(time * 5 + x * 0.1 + y * 0.07));
        disc(c, x, y, r * 2, "#ffc43a");
        c.globalAlpha = 1;
      }
    }
  },
};
export default scene;
