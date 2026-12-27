import { expect, test } from "vitest";
import {
  dayAt,
  dayDate,
  dayIndex,
  duration,
  focusOn,
  hold,
  loudness,
  place,
  savedSeconds,
  waveOf,
  type Summary,
} from "./voiceprint";

const summary = (days: [string, number][]): Summary => ({
  today: "2026-12-27",
  days: days.map(([date, words]) => ({
    date,
    words,
    seconds: 10,
    recordings: 1,
    hours: [],
    app: "",
    use: {},
  })),
  streak: {
    current: 2,
    best: 2,
    runs: [["2026-12-26", "2026-12-27", 2]],
    since: "2026-12-26",
    restsLeft: 2,
    today: true,
  },
  typingSpeed: 40,
  best: null,
  longest: 0,
  recap: null,
  use: {},
  rewards: [],
});

test("a day keeps its number across months and clock changes", () => {
  expect(dayIndex("2027-01-01") - dayIndex("2026-12-31")).toBe(1);
  expect(dayDate(dayIndex("2026-03-29")).toISOString().slice(0, 10)).toBe(
    "2026-03-29",
  );
});

test("every view ends at today and never leaves the days there are", () => {
  const wave = waveOf(
    summary([
      ["2025-01-01", 5],
      ["2026-12-27", 9],
    ]),
  );
  for (const zoom of ["Year", "Month", "Week"] as const) {
    const view = focusOn(wave, zoom, wave.today);
    const right = view.at + view.span / 2;
    expect(right).toBeGreaterThanOrEqual(wave.today + 1);
    expect(right).toBeLessThan(wave.today + 1 + view.span * 0.05);
  }
  expect(hold(wave, { at: -50, span: 7 }).at).toBe(wave.first + 3.5);
  expect(hold(wave, { at: 0, span: 9999 }).span).toBe(365);
  expect(focusOn(wave, "Day", wave.first)).toEqual({
    at: wave.first + 0.5,
    span: 1,
  });
});

test("the lens spreads days without mixing them up", () => {
  const view = { at: 500, span: 365 };
  for (const lens of [null, { x: 400, power: 1 }]) {
    let last = -Infinity;
    for (let day = 318; day < 682; day++) {
      const x = place(day, view, 900, lens),
        next = place(day + 1, view, 900, lens);
      expect(x).toBeGreaterThan(last);
      expect(dayAt((x + next) / 2, view, 900, lens)).toBe(day);
      last = x;
    }
  }
  const at = dayAt(400, view, 900, null);
  const wide = (lens: { x: number; power: number } | null) =>
    place(at + 1, view, 900, lens) - place(at, view, 900, lens);
  expect(wide({ x: 400, power: 1 })).toBeGreaterThan(wide(null) * 3);
});

test("a small day stays visible and a bigger one is always taller", () => {
  expect(loudness(0, 1000)).toBe(0);
  expect(loudness(3, 5000)).toBeGreaterThan(0.06);
  let last = 0;
  for (const words of [10, 50, 200, 800, 1000]) {
    expect(loudness(words, 1000)).toBeGreaterThan(last);
    last = loudness(words, 1000);
  }
  expect(last).toBeCloseTo(1);
});

test("saved time compares talking with typing", () => {
  expect(savedSeconds(40, 20)).toBe(40);
  expect(savedSeconds(1, 20)).toBe(0);
  expect([12, 90, 3600, 5400, 40000].map(duration)).toEqual([
    "12 s",
    "2 min",
    "1 h",
    "1 h 30 min",
    "11 h",
  ]);
});
