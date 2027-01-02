import type { CanvasScene } from "../types";
import { chance, disc } from "../draw";

type Node = [number, number];
function network(pill: boolean) {
  const layers = pill ? [3, 4, 3] : [5, 8, 9, 7, 4];
  const [from, to, middle, height] = pill
    ? [80, 186, 23, 34]
    : [470, 1110, 352, 560];
  const most = Math.max(...layers) - 0.4;
  return layers.map((count, i) =>
    Array.from({ length: count }, (_, j): Node => [
      from +
        ((to - from) * i) / (layers.length - 1) +
        (pill ? 0 : 22 * Math.sin(j * 2.1 + i)),
      middle +
        ((j - (count - 1) / 2) * height) / most +
        (pill ? 0 : 9 * Math.cos(j * 3.3 + i * 2)),
    ]),
  );
}
const whole = network(false),
  small = network(true);

const scene: CanvasScene = {
  kind: "canvas",
  drop: [133, 23, 0.9],
  focus: { x: 800, y: 352, zoom: 0.36 },
  backdrop(c, w, h) {
    const glow = c.createRadialGradient(
      w * 0.68,
      h * 0.45,
      0,
      w * 0.68,
      h * 0.45,
      w * 0.7,
    );
    glow.addColorStop(0, "#17463f");
    glow.addColorStop(1, "#0a1f20");
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
  },
  draw(c, { levels, time, pill }) {
    const nodes = pill ? small : whole;
    const active = nodes.map((layer, i) =>
      layer.map((_, j) => levels[(i * 7 + j * 5) % 32]),
    );
    c.lineCap = "round";
    for (let i = 0; i < nodes.length - 1; i++)
      nodes[i].forEach((a, j) =>
        nodes[i + 1].forEach((b, k) => {
          const signal =
            active[i][j] *
            active[i + 1][k] *
            chance(i * 97 + j * 13 + k * 31) *
            2.6;
          const wire = c.createLinearGradient(...a, ...b);
          wire.addColorStop(0, `rgba(150,255,214,${0.06 + signal * 0.8})`);
          wire.addColorStop(1, `rgba(255,196,110,${0.05 + signal * 0.9})`);
          const m = (a[0] + b[0]) / 2;
          c.beginPath();
          c.moveTo(...a);
          c.bezierCurveTo(m, a[1], m, b[1], ...b);
          c.lineWidth = (pill ? 0.35 : 0.8) + signal * (pill ? 1.2 : 3.4);
          c.strokeStyle = wire;
          c.stroke();
          if (signal < 0.33 || pill) return;
          // A spark that runs along a busy wire.
          const t = (chance(j * 7 + k * 3 + i) + time * 0.3) % 1,
            u = 1 - t;
          const x = u ** 3 * a[0] + 3 * u * t * m + t ** 3 * b[0],
            y =
              (u ** 3 + 3 * u * u * t) * a[1] + (3 * u * t * t + t ** 3) * b[1];
          const spark = c.createRadialGradient(x, y, 0, x, y, 11);
          spark.addColorStop(0, "rgba(255,244,214,1)");
          spark.addColorStop(0.3, "rgba(255,190,96,.8)");
          spark.addColorStop(1, "rgba(255,170,70,0)");
          c.fillStyle = spark;
          c.fillRect(x - 11, y - 11, 22, 22);
        }),
      );
    nodes.forEach((layer, i) =>
      layer.forEach(([x, y], j) => {
        const level = active[i][j],
          r = pill ? 1.6 + 2.2 * level : 7 + 13 * level;
        const halo = c.createRadialGradient(x, y, 0, x, y, r * 3.2);
        halo.addColorStop(0, `rgba(140,255,212,${0.5 * level})`);
        halo.addColorStop(1, "rgba(140,255,212,0)");
        disc(c, x, y, r * 3.2, halo);
        const ball = c.createRadialGradient(
          x - r * 0.35,
          y - r * 0.4,
          0,
          x,
          y,
          r,
        );
        ball.addColorStop(0, "#fff");
        ball.addColorStop(0.45, level > 0.5 ? "#ffd693" : "#aef7da");
        ball.addColorStop(1, level > 0.5 ? "#f08c2f" : "#2fa78c");
        disc(c, x, y, r, ball);
      }),
    );
  },
};
export default scene;
