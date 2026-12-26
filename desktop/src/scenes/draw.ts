/** The logo's five rays, for scenes that print it. */
export const rays = (() => {
  const top = [9, 27, 43, 59, 74, 91],
    reach = [0.34, 0.2, 0.42, 0.14, 0.36];
  return reach.map((q, i) => {
    const mix = (from: number, to: number) => from + (to - from) * q;
    const left = top[i] + (i ? 1.15 : 0),
      right = top[i + 1] - (i < 4 ? 1.15 : 0);
    const y = mix(87, -2),
      a = mix(50, left),
      b = mix(50, right);
    return `M${left} -2L${a.toFixed(2)} ${y.toFixed(2)}L${((a + b) / 2).toFixed(2)} ${(y + ((b - a) / 2) * 1.5).toFixed(2)}L${b.toFixed(2)} ${y.toFixed(2)}L${right} -2Z`;
  });
})();
/** Repeatable noise for one whole number. */
export const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return v - Math.floor(v);
};
type Point = [number, number];
export function line(
  c: CanvasRenderingContext2D,
  points: Point[],
  width: number,
  colour: string,
) {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.lineWidth = width;
  c.strokeStyle = colour;
  c.stroke();
}
export function block(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number | number[],
  fill: string | CanvasGradient,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fillStyle = fill;
  c.fill();
}
export function disc(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string | CanvasGradient,
) {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fillStyle = fill;
  c.fill();
}
