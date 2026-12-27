import { ensure, fromPerceived, mix, perceive } from "./colour";
import { clockTime } from "./format";

/** A year of dictation drawn as one sound wave. Every day is a peak. This file
 * holds the arithmetic and the drawing; Voiceprint.tsx holds the controls. */
export interface Use {
  requests?: number;
  tokens?: number;
  seconds?: number;
}
export interface VoiceDay {
  date: string;
  words: number;
  seconds: number;
  recordings: number;
  /** Words in each hour, or nothing when the hours are not known. */
  hours: number[];
  app: string;
  use: Record<string, Use>;
}
export interface Summary {
  today: string;
  days: VoiceDay[];
  streak: {
    current: number;
    best: number;
    runs: [string, string, number][];
    since: string;
    restsLeft: number;
    today: boolean;
  };
  typingSpeed: number;
  best: { date: string; words: number } | null;
  longest: number;
  recap: {
    monday: string;
    words: number[];
    total: number;
    before: number;
    saved: number;
    seconds: number;
    days: number;
    app: string;
  } | null;
  use: Record<string, { today: Use; week: Use; all: Use }>;
  rewards: Reward[];
}
/** A theme that comes with use, and how far along it is. */
export interface Reward {
  theme: string;
  kind: "streak" | "words";
  goal: number;
  have: number;
  won: boolean;
}

/** Days are counted from 1970, so distances are plain subtraction. */
export const dayIndex = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};
export const dayDate = (index: number) => new Date(index * 86_400_000);
const label = (index: number, options: Intl.DateTimeFormatOptions) =>
  dayDate(index).toLocaleDateString(undefined, { timeZone: "UTC", ...options });
export const longDay = (index: number) =>
  label(index, { weekday: "long", day: "numeric", month: "long" });

export const savedSeconds = (words: number, seconds: number, speed = 40) =>
  Math.max(0, (words / speed) * 60 - seconds);
export function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  if (seconds > 0 && minutes < 1)
    return `${Math.max(1, Math.round(seconds))} s`;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60),
    rest = minutes % 60;
  return rest && hours < 10 ? `${hours} h ${rest} min` : `${hours} h`;
}

export const spans = { Year: 365, Month: 31, Week: 7, Day: 1 } as const;
export type Zoom = keyof typeof spans;
export interface View {
  /** The day in the middle. Day n covers n to n + 1. */
  at: number;
  span: number;
}
export interface Lens {
  x: number;
  power: number;
}
export interface Colours {
  quiet: string;
  loud: string;
  bright: string;
  muted: string;
  ground: string;
  font: string;
  /** From the first hour of the day to the last. */
  tones: string[];
}
/**
 * The theme's own colour, leaning one way in the morning and the other at
 * night. Every step still reads on the page.
 */
export function dayTones(accent: string, ground: string, spare: string) {
  const { light, chroma, hue } = perceive(accent);
  const dark = perceive(ground).light < 0.5;
  return Array.from({ length: 9 }, (_, i) => {
    const t = i / 8 - 0.5;
    const tone =
      chroma > 0.045
        ? fromPerceived(
            Math.max(dark ? 0.72 : 0, Math.min(dark ? 0.82 : 0.6, light)),
            Math.max(dark ? 0.145 : 0.12, chroma),
            hue + t * 132,
          )
        : mix(accent, spare, Math.abs(t) * 1.5);
    return ensure(tone, ground, dark ? 4.5 : 3.2, dark ? "#ffffff" : "#000000");
  });
}
/** The middle of a day's talking, from 0 for early to 1 for late. */
export function lean(hours: number[]) {
  let sum = 0,
    words = 0;
  hours.forEach((count, hour) => {
    words += count;
    sum += count * (hour + 0.5);
  });
  return words ? Math.max(0, Math.min(1, (sum / words - 7) / 15)) : 0.5;
}
export interface Wave {
  days: Map<number, VoiceDay>;
  first: number;
  today: number;
  most: number;
  runs: { from: number; to: number; current: boolean }[];
}

export function waveOf(summary: Summary): Wave {
  const days = new Map(summary.days.map((day) => [dayIndex(day.date), day]));
  const today = dayIndex(summary.today);
  return {
    days,
    today,
    first: summary.days.length ? dayIndex(summary.days[0].date) : today,
    // A first quiet day should look like a beginning, not like a record.
    most: Math.max(240, ...summary.days.map((day) => day.words)),
    runs: summary.streak.runs.map(([from, to]) => ({
      from: dayIndex(from),
      to: dayIndex(to),
      current: from === summary.streak.since,
    })),
  };
}

/** Keeps a view inside the days there are. */
export function hold(wave: Wave, view: View): View {
  const span = Math.max(1, Math.min(spans.Year, view.span));
  const last = wave.today + 1 - span / 2 + span * 0.02,
    first = Math.min(last, wave.first + span / 2);
  return { span, at: Math.max(first, Math.min(last, view.at)) };
}
export function focusOn(wave: Wave, zoom: Zoom, day: number): View {
  const span = spans[zoom];
  if (zoom === "Day") return { at: day + 0.5, span };
  return hold(wave, { at: day + 0.5, span });
}

const reach = 170,
  strength = 3.4;
/** Where a moment is on screen. Under the lens, days near the pointer spread. */
export function place(
  value: number,
  view: View,
  width: number,
  lens?: Lens | null,
) {
  const x = ((value - view.at) / view.span + 0.5) * width;
  if (!lens || lens.power <= 0) return x;
  const away = x - lens.x,
    far = Math.abs(away);
  if (far >= reach) return x;
  const m = strength * lens.power,
    u = far / reach;
  return lens.x + (Math.sign(away) * reach * (m + 1) * u) / (m * u + 1);
}
/** The day under a point on screen. */
export function dayAt(
  x: number,
  view: View,
  width: number,
  lens?: Lens | null,
) {
  let low = view.at - view.span / 2 - 1,
    high = view.at + view.span / 2 + 1;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (place(middle, view, width, lens) < x) low = middle;
    else high = middle;
  }
  return Math.floor(low + 1e-6);
}

/** Small days stay visible next to a record. */
export const loudness = (words: number, most: number) =>
  words > 0 ? 0.07 + 0.93 * Math.pow(Math.min(1, words / most), 0.62) : 0;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const smooth = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
/** Rises past its mark, then settles on it. */
const settle = (t: number) =>
  t <= 0
    ? 0
    : t >= 1
      ? 1
      : 1 - Math.cos(t * 7.5) * Math.exp(-t * 5.2) * (1 - t);

export interface Motion {
  /** Seconds since the wave began to rise, or Infinity when it is all there. */
  rise: number;
  /** How long the rise takes from the first day to the last. */
  sweep: number;
  ripples: { at: number; age: number; power: number }[];
  /** Days on their way from an older height. */
  growing: Map<number, { from: number; age: number }>;
  /** Seconds that light has been running along the streak, or -1. */
  light: number;
  /** Where the threads have drifted to, in seconds. */
  drift: number;
}
export const still: Motion = {
  rise: Infinity,
  sweep: 0,
  ripples: [],
  growing: new Map(),
  light: -1,
  drift: 0,
};

const bright = (colour: string) => {
  const hex = /^#([0-9a-f]{6})/i.exec(colour)?.[1];
  if (!hex) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 > 128;
};
/** The peaks, copied very small and drawn large again, are their own light. */
let spill: HTMLCanvasElement | null = null;
const threads = 7;

export function drawWave(
  c: CanvasRenderingContext2D,
  width: number,
  height: number,
  wave: Wave,
  view: View,
  colours: Colours,
  {
    motion = still,
    lens = null,
    chosen = null,
    axis = true,
  }: {
    motion?: Motion;
    lens?: Lens | null;
    chosen?: number | null;
    axis?: boolean;
  } = {},
) {
  const foot = axis ? 26 : 0,
    middle = (height - foot) / 2,
    tall = middle - 14,
    left = view.at - view.span / 2,
    first = Math.floor(left) - 1,
    last = Math.min(wave.today, Math.ceil(left + view.span) + 1);
  const px = (value: number) => place(value, view, width, lens);
  // Closer than a few days, the line under the wave tells the time.
  const opened = smooth((4.6 - view.span) / 3);
  // A day with room for them shows the hours it is made of, so looking closer
  // always finds a smaller wave inside.
  const split = smooth((width / view.span - 42) / 44);
  const light = bright(colours.ground);

  const stir = (value: number) => {
    let push = 0;
    for (const { at, age, power } of motion.ripples) {
      const away = Math.abs(value - at) / view.span,
        front = away - age * 0.62;
      push +=
        power *
        Math.exp(-(front * front) / 0.0022) *
        Math.exp(-age * 1.5) *
        Math.cos(front * 46);
    }
    return push;
  };
  const start = Math.max(wave.first, Math.floor(left)),
    length = Math.max(1, wave.today - start);
  const risen = (day: number) =>
    motion.rise === Infinity
      ? 1
      : settle(
          (motion.rise - clamp((day - start) / length) * motion.sweep) / 0.9,
        );
  const size = (day: number) => {
    const words = wave.days.get(day)?.words ?? 0,
      change = motion.growing.get(day);
    const to = loudness(words, wave.most);
    const now = change
      ? change.from + (to - change.from) * settle(change.age / 1.1)
      : to;
    return Math.max(0, now * risen(day) * (1 + 0.55 * stir(day + 0.5)));
  };

  c.clearRect(0, 0, width, height);
  const { tones } = colours;
  const heats = tones.map((tone) => {
    const heat = c.createLinearGradient(0, middle - tall, 0, middle + tall);
    heat.addColorStop(0, colours.bright);
    heat.addColorStop(0.24, tone);
    heat.addColorStop(0.76, tone);
    heat.addColorStop(1, colours.bright);
    return heat;
  });
  const toneAt = (part: number) => Math.round(clamp(part) * (tones.length - 1));

  // Threads run the length of the year and swell where there was more to say.
  const every = 5,
    count = Math.ceil(width / every) + 1,
    body = new Float32Array(count),
    leans = new Float32Array(count);
  {
    let day = first,
      from = px(day + 0.5),
      a = size(day);
    let to = px(day + 1.5),
      b = size(day + 1);
    let known = 0.5;
    for (let i = 0; i < count; i++) {
      const x = i * every;
      const here = wave.days.get(day);
      if (here) known = lean(here.hours);
      leans[i] = known;
      while (x > to && day <= last) {
        day++;
        from = to;
        a = b;
        to = px(day + 1.5);
        b = day + 1 > wave.today ? 0 : size(day + 1);
      }
      body[i] = a + (b - a) * smooth((x - from) / Math.max(0.001, to - from));
    }
    // One loud day should bend the threads, not break them.
    for (const reach of [5, 3]) {
      const old = body.slice();
      for (let i = 0; i < count; i++) {
        let sum = 0,
          n = 0;
        for (let j = -reach; j <= reach; j++)
          if (old[i + j] !== undefined) {
            sum += old[i + j];
            n++;
          }
        body[i] = sum / n;
      }
    }
  }
  // Mornings lean one way and nights the other, all along the year.
  const run = c.createLinearGradient(0, 0, width, 0);
  for (let i = 0; i <= 24; i++) {
    const at = Math.min(count - 1, Math.round((i / 24) * (count - 1)));
    let sum = 0,
      n = 0;
    for (let j = at - 6; j <= at + 6; j++)
      if (leans[j] !== undefined) {
        sum += leans[j];
        n++;
      }
    run.addColorStop(i / 24, tones[toneAt(sum / n)]);
  }
  // Veils: the same wave as folds of light, one sliding over the other.
  c.fillStyle = run;
  for (const [gain, pace, wide] of [
    [1.5, 0.21, 150],
    [1.12, -0.33, 96],
    [0.8, 0.5, 61],
  ]) {
    const edge = (i: number, side: number) =>
      middle +
      side *
        body[i] *
        tall *
        gain *
        (0.86 +
          0.2 *
            Math.sin((i * every) / wide + motion.drift * pace + side * 1.1));
    c.globalAlpha = (light ? 0.13 : 0.15) * (1 - opened * 0.6);
    c.beginPath();
    c.moveTo(0, edge(0, -1));
    for (let i = 1; i < count; i++) c.lineTo(i * every, edge(i, -1));
    for (let i = count - 1; i >= 0; i--) c.lineTo(i * every, edge(i, 1));
    c.closePath();
    c.fill();
  }
  c.lineJoin = "round";
  for (let thread = 0; thread < threads; thread++) {
    const place = thread / (threads - 1) - 0.5,
      pitch = 0.0105 + thread * 0.0016,
      pace = 0.55 + thread * 0.11;
    c.beginPath();
    for (let i = 0; i < count; i++) {
      const x = i * every,
        turn = x * pitch + motion.drift * pace + thread * 0.9;
      const y =
        (Math.sin(turn) * 0.82 + Math.sin(turn * 0.47 + 1.7) * 0.42) *
        body[i] *
        tall *
        (1.5 - Math.abs(place) * 0.6);
      if (i) c.lineTo(x, middle + y);
      else c.moveTo(x, middle + y);
    }
    c.strokeStyle = thread % 3 === 1 ? colours.bright : run;
    c.lineWidth = thread % 3 === 1 ? 0.9 : 1.4;
    c.globalAlpha = (light ? 0.5 : 0.62) * (1 - opened * 0.55);
    c.stroke();
  }

  if (chosen !== null && chosen >= first && chosen <= last && opened < 1) {
    const x = px(chosen),
      wide = px(chosen + 1) - x;
    const beam = c.createLinearGradient(0, 0, 0, height - foot);
    beam.addColorStop(0, "transparent");
    beam.addColorStop(0.5, colours.bright);
    beam.addColorStop(1, "transparent");
    c.fillStyle = beam;
    c.globalAlpha = 0.2 * (1 - opened);
    c.fillRect(x - 3, 0, wide + 6, height - foot);
  }

  // A streak is one line of light from its first day to its last.
  c.lineCap = "round";
  for (const run of wave.runs) {
    if (run.to < first || run.from > last) continue;
    const from = px(Math.max(run.from, first) + 0.5),
      full = px(Math.min(run.to, last) + 0.5),
      to = from + (full - from) * smooth((risen(run.to) + risen(run.from)) / 2);
    c.strokeStyle = colours.bright;
    for (const [wide, alpha] of run.current
      ? [
          [10, 0.16],
          [2.6, 0.95],
        ]
      : [
          [7, 0.09],
          [1.8, 0.6],
        ]) {
      c.lineWidth = wide;
      c.globalAlpha = alpha * (1 - opened * 0.8);
      c.beginPath();
      c.moveTo(from, middle);
      c.lineTo(to, middle);
      c.stroke();
    }
    if (run.current && motion.light >= 0) {
      const at = from + (to - from) * ((motion.light * 0.55) % 1);
      const spark = c.createRadialGradient(at, middle, 0, at, middle, 34);
      spark.addColorStop(0, colours.bright);
      spark.addColorStop(1, "transparent");
      c.fillStyle = spark;
      c.globalAlpha = 0.75 * Math.sin(Math.PI * clamp(motion.light / 3.6));
      c.fillRect(at - 34, middle - 16, 68, 32);
    }
  }

  const bar = (x: number, wide: number, half: number) => {
    const w = Math.max(1.1, Math.min(54, wide - Math.min(5, wide * 0.3)));
    c.beginPath();
    c.roundRect(
      x + (wide - w) / 2,
      middle - half,
      w,
      half * 2,
      Math.min(w / 2, 9),
    );
    c.fill();
  };
  for (let day = Math.max(first, wave.first - 400); day <= last; day++) {
    const x = px(day),
      wide = px(day + 1) - x;
    if (x > width || x + wide < 0) continue;
    const value = size(day);
    if (value <= 0) {
      // A quiet day is a dot on the line. It never looks like a number.
      c.fillStyle = colours.muted;
      c.globalAlpha = 0.5 * (1 - opened);
      const r = Math.min(1.6, wide * 0.24);
      c.beginPath();
      c.arc(x + wide / 2, middle + stir(day + 0.5) * 11, r, 0, 7);
      c.fill();
      continue;
    }
    const hours = wave.days.get(day)!.hours,
      inside = hours.length ? split : 0,
      heat = heats[toneAt(lean(hours))];
    c.fillStyle = day === chosen ? colours.bright : heat;
    // Once its hours show, the day itself is only a glass around them.
    c.globalAlpha =
      (0.62 + 0.38 * value) * (1 - inside) +
      (day === chosen ? 0.2 : 0.13) * inside * (1 - opened);
    if (c.globalAlpha > 0.004) bar(x, wide, value * tall);
    if (inside > 0) {
      const most = Math.max(1, ...hours),
        full = value + (1 - value) * opened;
      hours.forEach((words, hour) => {
        c.fillStyle = heats[toneAt((hour + 0.5 - 7) / 15)];
        // The hours stand inside their day until the day fills the view.
        const inset = 0.09 * (1 - opened),
          from = px(day + inset + (hour / 24) * (1 - 2 * inset)),
          room = px(day + inset + ((hour + 1) / 24) * (1 - 2 * inset)) - from;
        c.globalAlpha = inside;
        if (words) bar(from, room, loudness(words, most) * tall * full * 0.96);
        else if (opened > 0) {
          c.globalAlpha = 0.45 * opened;
          c.beginPath();
          c.arc(from + room / 2, middle, 1.6, 0, 7);
          c.fill();
        }
      });
    }
  }

  if (!light) {
    spill ??= document.createElement("canvas");
    const small = [Math.ceil(width / 11), Math.ceil(height / 11)];
    if (spill.width !== small[0] || spill.height !== small[1])
      [spill.width, spill.height] = small;
    const ink = spill.getContext("2d")!;
    ink.globalCompositeOperation = "copy";
    ink.imageSmoothingQuality = "high";
    ink.drawImage(c.canvas, 0, 0, small[0], small[1]);
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = 0.5;
    c.imageSmoothingQuality = "high";
    c.drawImage(spill, 0, 0, width, height);
    c.globalCompositeOperation = "source-over";
  }

  if (!axis) {
    c.globalAlpha = 1;
    return;
  }
  c.font = `600 12.5px ${colours.font}`;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  let free = -Infinity;
  const mark = (at: number, text: string, strong = false) => {
    const x = px(at),
      half = c.measureText(text).width / 2;
    if (x - half < free || x - half < 0 || x + half > width) return;
    free = x + half + 14;
    c.fillStyle = strong ? colours.bright : colours.muted;
    c.fillText(text, x, height - 6);
  };
  c.globalAlpha = 1;
  // Today keeps its place, so the others leave room for it.
  const now = c.measureText("Today").width / 2,
    today = px(wave.today + 0.5);
  const clear = (at: number) =>
    opened > 0.5 || Math.abs(px(at) - today) > now + 34;
  for (let day = first; day <= last; day++) {
    const date = dayDate(day);
    if (opened > 0.5) {
      for (const hour of [0, 3, 6, 9, 12, 15, 18, 21])
        mark(
          day + (hour + 0.5) / 24,
          clockTime(day * 86400 + hour * 3600, "UTC"),
        );
    } else if (!clear(day + 0.5)) continue;
    else if (view.span > 120) {
      if (date.getUTCDate() === 1)
        mark(
          day + 0.5,
          label(
            day,
            date.getUTCMonth() ? { month: "short" } : { year: "numeric" },
          ),
        );
    } else if (view.span > 16) {
      if (date.getUTCDay() === 1)
        mark(day + 0.5, label(day, { day: "numeric", month: "short" }));
    } else mark(day + 0.5, label(day, { weekday: "short", day: "numeric" }));
  }
  if (opened <= 0.5) {
    free = -Infinity;
    mark(Math.min(wave.today + 0.5, wave.today + 0.5), "Today", true);
  }
}

export interface Picture {
  title: string;
  lines: { value: string; label: string }[];
  foot: string;
}
/** A picture to share. Totals only, never a word of what was said. */
export function drawPicture(
  c: CanvasRenderingContext2D,
  wave: Wave,
  view: View,
  colours: Colours,
  display: string,
  { title, lines, foot }: Picture,
) {
  const w = 1600,
    h = 900;
  c.fillStyle = colours.ground;
  c.fillRect(0, 0, w, h);
  const layer = document.createElement("canvas");
  layer.width = w - 160;
  layer.height = 440;
  const inner = layer.getContext("2d")!;
  inner.scale(1.25, 1.25);
  drawWave(inner, layer.width / 1.25, layer.height / 1.25, wave, view, colours);
  c.drawImage(layer, 80, 190);
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  c.fillStyle = colours.bright;
  c.font = `700 64px ${display}`;
  c.fillText(title, 80, 140);
  lines.forEach(({ value, label }, i) => {
    const x = 80 + i * ((w - 160) / lines.length);
    c.fillStyle = colours.bright;
    c.font = `700 58px ${display}`;
    c.fillText(value, x, 750);
    c.fillStyle = colours.muted;
    c.font = `600 26px ${colours.font}`;
    c.fillText(label, x, 794);
  });
  c.textAlign = "right";
  c.fillStyle = colours.muted;
  c.font = `600 26px ${colours.font}`;
  c.fillText(foot, w - 80, 136);
}
