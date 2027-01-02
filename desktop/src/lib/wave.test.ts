import { describe, expect, it } from "vitest";
import { Level, Wave } from "./wave";

/**
 * A recording the way the engine really delivers it: thirty readings a second,
 * that come with every block of sound, sent by a loop that wakes up late.
 */
function listen(
  wake: (i: number) => number,
  loudness: (reading: number) => number,
  block = 64,
) {
  const wave = new Wave(),
    pictures: number[][] = [];
  let sent = 0,
    due = 0,
    turn = 0;
  for (let now = 0; now < 6000; now += 1000 / 60) {
    while (due <= now) {
      const count = Math.floor((Math.floor(due / block) * block * 30) / 1000);
      if (count !== sent) {
        sent = count;
        wave.hear(
          Array.from({ length: 32 }, (_, i) =>
            count - 32 + i < 0 ? 0 : loudness(count - 32 + i),
          ),
          count,
        );
      }
      due += wake(turn++);
    }
    wave.play(now + 1);
    pictures.push(Array.from({ length: 26 }, (_, age) => wave.at(age)));
  }
  return pictures;
}
const ramp = (reading: number) => (reading % 400) / 400;
/** How far the wave moves from one picture to the next, in readings. */
const steps = (pictures: number[][]) =>
  pictures
    .slice(90)
    .map((picture, i) => (picture[10] - pictures[i + 89][10]) * 400)
    .filter((step) => step > -50);

describe("how tall a voice looks", () => {
  /** The tallest strand of this voice's third second. */
  const tallest = (loudness: number) => {
    const level = new Level();
    return Math.max(
      ...Array.from({ length: 90 }, (_, i) =>
        level.of(loudness * (0.2 + 0.8 * Math.abs(Math.sin(i / 4)))),
      ).slice(60),
    );
  };
  it("fills the line for a loud voice and for a quiet microphone", () => {
    expect(tallest(1)).toBeCloseTo(0.85, 1);
    expect(tallest(0.3)).toBeCloseTo(0.85, 1);
    expect(tallest(0.12)).toBeGreaterThan(0.45);
  });
  it("keeps a quiet word quieter than a loud one", () => {
    const level = new Level();
    expect(level.of(0.8)).toBeGreaterThan(2 * level.of(0.3));
  });
  it("does not hold a shout against the next recording", () => {
    const wave = new Wave(new Level());
    wave.hear(Array(32).fill(1), 32);
    wave.clear();
    wave.hear(Array(32).fill(0.2), 32);
    wave.play(1);
    expect(wave.at(0)).toBeGreaterThan(0.5);
  });
  it("leaves a silent room flat", () => {
    expect(tallest(0.015)).toBeLessThan(0.01);
  });
});

describe("the voice line", () => {
  it("moves evenly though the engine's readings come in clumps", () => {
    const moved = steps(listen((i) => [47, 31, 47, 62][i % 4], ramp));
    // Half a reading for each picture, give or take a fifth.
    expect(Math.min(...moved)).toBeGreaterThan(0.38);
    expect(Math.max(...moved)).toBeLessThan(0.68);
  });
  it("moves evenly whatever length of block the microphone sends", () => {
    for (const block of [3, 10, 32, 100]) {
      const moved = steps(listen((i) => [47, 31, 47, 62][i % 4], ramp, block));
      expect(Math.min(...moved)).toBeGreaterThan(0.25);
      expect(Math.max(...moved)).toBeLessThan(0.8);
    }
  });
  it("does not stop while the computer is busy with the words", () => {
    const moved = steps(listen((i) => (i % 9 ? 47 : 110), ramp));
    expect(Math.min(...moved)).toBeGreaterThan(0.25);
    expect(Math.max(...moved)).toBeLessThan(0.8);
  });
  it("shows a word soon after it was said", () => {
    const pictures = listen(
      () => 47,
      (reading) => (reading >= 60 ? 1 : 0),
    );
    const shown = pictures.findIndex((picture) => picture[0] > 0.5);
    // That reading ends at 2,033 milliseconds.
    expect((shown * 1000) / 60 - 2033).toBeLessThan(260);
  });
  it("starts again with the next recording", () => {
    const wave = new Wave();
    wave.hear(Array(32).fill(1), 90);
    wave.play(1);
    expect(wave.at(0)).toBe(1);
    wave.hear(Array(32).fill(0), 2);
    wave.play(17);
    for (let age = 0; age < 30; age++) expect(wave.at(age)).toBe(0);
  });
  it("can stand still for a picture", () => {
    const wave = new Wave();
    wave.hold([0.1, 0.5, 0.9]);
    expect([wave.at(0), wave.at(1), wave.at(2), wave.at(3)]).toEqual([
      expect.closeTo(0.9),
      expect.closeTo(0.5),
      expect.closeTo(0.1),
      0,
    ]);
  });
});
