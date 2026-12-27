import { useCallback, useEffect, useRef } from "react";
import { motionAllowed, useMotion, useTheme } from "../lib/preferences";

type Path = "local" | "cloud";
interface Ink {
  text: string;
  live: string;
  muted: string;
}
const bars = 13;
/** A calm sentence: the same one every time, so both paths carry equal words. */
const voice = (i: number, t: number) =>
  0.24 +
  0.76 *
    Math.abs(
      Math.sin(i * 0.9 + t * 2.3) * 0.6 + Math.sin(i * 0.43 - t * 1.7) * 0.4,
    );
const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.max(0, Math.min(1, t));

/** The laptop: a lid with room for a voice, and a base below it. */
function laptop(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, 9);
  c.moveTo(x - w / 2 - 15, y + h / 2 + 7);
  c.lineTo(x + w / 2 + 15, y + h / 2 + 7);
  c.stroke();
}
function sound(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  size: number,
  shown = () => 1,
) {
  for (let i = 0; i < bars; i++) {
    const tall = voice(i, t) * size,
      alpha = (shown as (i: number) => number)(i);
    if (alpha <= 0) continue;
    c.globalAlpha = alpha;
    c.beginPath();
    c.roundRect(x + (i - (bars - 1) / 2) * 8 - 2, y - tall / 2, 4, tall, 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

/** Its voice goes round inside the lid and comes out as words. It never leaves. */
function local(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  ink: Ink,
) {
  const x = w / 2,
    y = h / 2 - 5,
    lid = Math.min(190, w * 0.62),
    tall = h * 0.66;
  // Light laps the edge of the lid and turns back at every corner.
  const around = 2 * (lid + tall),
    at = (t * 90) % around;
  c.lineWidth = 2.5;
  c.strokeStyle = ink.muted;
  laptop(c, x, y, lid, tall);
  c.save();
  c.strokeStyle = ink.live;
  c.lineWidth = 3.5;
  c.lineCap = "round";
  c.setLineDash([around * 0.17, around]);
  c.lineDashOffset = -at;
  c.beginPath();
  c.roundRect(x - lid / 2, y - tall / 2, lid, tall, 9);
  c.stroke();
  c.setLineDash([Math.max(0, at + around * 0.17 - around), around]);
  c.lineDashOffset = 0;
  c.stroke();
  c.restore();
  // Every few seconds the bars lie down one by one and become a line of words.
  const turn = (t % 4.6) / 4.6,
    into = (i: number) =>
      ease(clamp((turn - 0.42 - i * 0.012) / 0.12)) -
      ease(clamp((turn - 0.86 - i * 0.004) / 0.1));
  c.fillStyle = ink.live;
  for (let i = 0; i < bars; i++) {
    const k = into(i),
      line = Math.floor(i / 5),
      place = i % 5;
    const wide = [22, 14, 27, 18, 12][(i * 3) % 5];
    const tallBar = voice(i, t) * tall * 0.52;
    const from = x + (i - (bars - 1) / 2) * 8 - 2,
      to = x - lid * 0.34 + place * lid * 0.145;
    c.globalAlpha = 1;
    c.fillStyle = k > 0.5 ? ink.text : ink.live;
    c.beginPath();
    c.roundRect(
      from + (to - from) * k,
      (y - tallBar / 2) * (1 - k) + (y - 16 + line * 13) * k,
      4 + (Math.min(wide, lid * 0.125) - 4) * k,
      tallBar * (1 - k) + 5 * k,
      2.5,
    );
    c.fill();
  }
  c.globalAlpha = 1;
}

/** Its voice rises to someone else's computer and comes back as words. */
function cloud(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  ink: Ink,
) {
  const lid = Math.min(96, w * 0.32),
    tall = h * 0.34,
    x = w * 0.27,
    y = h * 0.69,
    cx = w * 0.72,
    cy = h * 0.33;
  c.lineWidth = 2.5;
  c.strokeStyle = ink.muted;
  laptop(c, x, y, lid, tall);
  // The cloud is three round shapes with one outline.
  const breathe = 1 + Math.sin(t * 1.4) * 0.02;
  c.save();
  c.translate(cx, cy);
  c.scale(breathe, breathe);
  c.beginPath();
  c.moveTo(-34, 22);
  c.arc(-34, 4, 18, Math.PI / 2, -Math.PI * 0.42);
  c.arc(-6, -9, 24, -Math.PI * 0.86, -Math.PI * 0.14);
  c.arc(29, 3, 19, -Math.PI * 0.55, Math.PI / 2);
  c.closePath();
  c.stroke();
  c.restore();
  const turn = (t % 3.8) / 3.8;
  const way = (k: number, back: boolean): [number, number] => {
    const from: [number, number] = back ? [cx + 4, cy + 26] : [x, y - tall / 2],
      to: [number, number] = back
        ? [x + lid / 2 + 8, y - 2]
        : [cx - 40, cy + 2],
      mid: [number, number] = back ? [cx + 6, y + 8] : [x + 4, cy - 12];
    const q = 1 - k;
    return [
      q * q * from[0] + 2 * q * k * mid[0] + k * k * to[0],
      q * q * from[1] + 2 * q * k * mid[1] + k * k * to[1],
    ];
  };
  c.setLineDash([2, 7]);
  c.lineWidth = 2;
  for (const back of [false, true]) {
    c.beginPath();
    for (let i = 0; i <= 20; i++) c.lineTo(...way(i / 20, back));
    c.globalAlpha = 0.75;
    c.stroke();
  }
  c.setLineDash([]);
  c.globalAlpha = 1;
  c.fillStyle = ink.live;
  // Up it goes as sound…
  for (let i = 0; i < 9; i++) {
    const k = clamp((turn - i * 0.022) / 0.36);
    if (k <= 0 || k >= 1) continue;
    const [px, py] = way(ease(k), false),
      size = (0.4 + voice(i, t)) * 14 * (1 - k * 0.35);
    c.beginPath();
    c.roundRect(px - 2, py - size / 2, 4, size, 2);
    c.fill();
  }
  // …it is thought about…
  const busy = clamp((turn - 0.3) / 0.12) * (1 - clamp((turn - 0.62) / 0.1));
  if (busy > 0)
    for (let i = 0; i < 3; i++) {
      c.globalAlpha = busy * (0.45 + 0.55 * Math.abs(Math.sin(t * 5 + i)));
      c.beginPath();
      c.arc(cx - 14 + i * 13, cy + 3, 3.6, 0, 7);
      c.fill();
    }
  // …and down it comes as words.
  c.fillStyle = ink.text;
  for (let i = 0; i < 5; i++) {
    const k = clamp((turn - 0.56 - i * 0.035) / 0.3);
    if (k <= 0 || k >= 1) continue;
    const [px, py] = way(ease(k), true),
      wide = [15, 9, 18, 11, 14][i];
    c.globalAlpha = Math.min(1, k * 8, (1 - k) * 8);
    c.beginPath();
    c.roundRect(px - wide / 2, py - 2.5, wide, 5, 2.5);
    c.fill();
  }
  c.globalAlpha = 1;
  // The laptop hears, then shows what came back.
  const read = clamp((turn - 0.84) / 0.1) + clamp(1 - turn / 0.06);
  if (read > 0 && read <= 1.01) {
    for (let i = 0; i < 4; i++) {
      c.globalAlpha = Math.min(1, read);
      c.beginPath();
      c.roundRect(
        x - lid * 0.36 + (i % 2) * lid * 0.4,
        y - 9 + (i >> 1) * 11,
        [lid * 0.32, lid * 0.26, lid * 0.24, lid * 0.33][i],
        5,
        2.5,
      );
      c.fill();
    }
    c.globalAlpha = 1;
  } else {
    c.fillStyle = ink.live;
    c.save();
    c.translate(x, y);
    c.scale(0.62, 0.62);
    sound(
      c,
      0,
      0,
      t,
      tall * 0.85,
      ((i: number) =>
        clamp((turn - 0.06) * 20 - i * 0.2) *
        (0.35 + 0.65 * clamp(1 - (turn - 0.3) * 6))) as () => number,
    );
    c.restore();
  }
}
const draw = { local, cloud };
/** A moment that explains the picture when nothing may move. */
const still = { local: 3.1, cloud: 0.75 };

/** Where a voice goes. It moves only while it is looked at or in use. */
export function VoicePath({ path, active }: { path: Path; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useTheme(),
    moving = useMotion();
  const own = useRef({
    frame: 0,
    last: 0,
    time: still[path],
    ink: null as Ink | null,
    active,
    on: true,
  }).current;
  own.active = active;
  const paint = useCallback(
    (now: number) => {
      own.frame = 0;
      const box = canvas.current;
      if (!box) return;
      const running = own.active && own.on && motionAllowed();
      if (running && own.last && now - own.last < 30) {
        own.frame = requestAnimationFrame(paint);
        return;
      }
      if (running && own.last)
        own.time += Math.min(0.1, (now - own.last) / 1000);
      own.last = running ? now : 0;
      const w = box.clientWidth,
        h = box.clientHeight,
        ratio = Math.min(2, devicePixelRatio || 1);
      if (!w || !h) return;
      if (box.width !== Math.round(w * ratio))
        box.width = Math.round(w * ratio);
      if (box.height !== Math.round(h * ratio))
        box.height = Math.round(h * ratio);
      if (!own.ink) {
        const style = getComputedStyle(box);
        const read = (name: string) => style.getPropertyValue(name).trim();
        own.ink = {
          text: read("--text"),
          live: read("--accent"),
          muted: read("--button-border"),
        };
      }
      const c = box.getContext("2d")!;
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, w, h);
      draw[path](c, w, h, motionAllowed() ? own.time : still[path], own.ink);
      if (running) own.frame = requestAnimationFrame(paint);
    },
    [own, path],
  );
  const wake = useCallback(() => {
    if (!own.frame) own.frame = requestAnimationFrame(paint);
  }, [own, paint]);
  useEffect(wake, [active, moving, wake]);
  useEffect(() => {
    // The page puts on its colours in the same turn.
    const later = setTimeout(() => {
      own.ink = null;
      wake();
    }, 60);
    return () => clearTimeout(later);
  }, [theme, wake]);
  useEffect(() => {
    const size = new ResizeObserver(wake),
      seen = new IntersectionObserver(([entry]) => {
        own.on = entry.isIntersecting;
        if (own.on) wake();
      });
    size.observe(canvas.current!);
    seen.observe(canvas.current!);
    return () => {
      size.disconnect();
      seen.disconnect();
      cancelAnimationFrame(own.frame);
      own.frame = 0;
    };
  }, []);
  return <canvas ref={canvas} aria-hidden="true" />;
}
