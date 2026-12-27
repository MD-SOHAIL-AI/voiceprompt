import { describe, expect, it } from "vitest";
import { average } from "./engine";
import { ladder, pace, sharpness, stepFor } from "./runner";

const front = {
  motion: true,
  pill: false,
  moving: false,
  front: true,
  talking: false,
  soft: false,
  detail: "sharp" as const,
};
const screens = [
  [1920, 1032, 1],
  [1536, 824, 1.25],
  [1280, 680, 1.5],
  [1366, 728, 1],
];

describe("how sharp a moving scene is", () => {
  it("gives every point of a laptop screen its own colour", () => {
    for (const [width, height, screen] of screens)
      expect(sharpness(width, height, screen, 0, "sharp")).toBe(screen);
  });
  it("does not grow without end on a very large screen", () => {
    const density = sharpness(3840, 2100, 1.5, 0, "sharp");
    expect(3840 * 2100 * density * density).toBeLessThan(5_010_000);
  });
  it("stays small in light mode", () => {
    for (const [width, height, screen] of screens) {
      const density = sharpness(width, height, screen, 0, "light");
      expect(width * height * density * density).toBeLessThan(701_000);
    }
  });
});

describe("how often a scene is drawn", () => {
  it("is as smooth as the screen while somebody looks", () => {
    expect(pace(front)).toBe(15);
    expect(pace({ ...front, cost: 4, talking: false })).toBe(15);
    expect(pace({ ...front, cost: 2, talking: true })).toBe(15);
  });
  it("leaves the graphics to the speech model while you talk", () => {
    expect(pace({ ...front, cost: 4, talking: true })).toBe(33);
    expect(pace({ ...front, front: false, talking: true })).toBe(80);
  });
  it("draws fewer pictures when they come late, never uneven ones", () =>
    expect(pace({ ...front, late: true })).toBe(33));
  it("asks less of a processor that has to draw", () =>
    expect(pace({ ...front, soft: true, moving: true })).toBe(33));
  it("asks less in light mode", () => {
    expect(pace({ ...front, detail: "light" })).toBe(33);
    expect(pace({ ...front, detail: "light", pill: true })).toBe(50);
  });
  it("keeps an even rhythm in the pill", () =>
    expect(pace({ ...front, pill: true, front: false })).toBe(33));
  it("hardly draws when motion is off", () =>
    expect(pace({ ...front, motion: false })).toBe(100));
});

describe("graphics that can't keep up", () => {
  it("keep full sharpness as long as thirty pictures a second fit", () => {
    expect(stepFor(4, 0, true)).toBe(0);
    expect(stepFor(10, 0, false)).toBe(0);
  });
  it("get a softer picture only after that", () => {
    expect(stepFor(9, 0, true)).toBeGreaterThan(0);
    expect(stepFor(100, 0, false)).toBe(ladder.length - 1);
  });
  it("don't swing between two steps", () => {
    for (let cost = 1; cost < 60; cost += 0.5)
      for (const talking of [true, false]) {
        const first = stepFor(cost, 0, talking);
        const there = (cost * ladder[first] ** 2) / ladder[0] ** 2;
        expect(stepFor(there, first, talking)).toBe(first);
      }
  });
  it("are judged by what is usual, not by the first pictures", () => {
    const mean = average();
    mean.add(90);
    mean.add(70);
    for (let i = 0; i < 20; i++) mean.add(3);
    expect(mean.get()).toBeCloseTo(3);
  });
});
