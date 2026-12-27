import { describe, expect, it } from "vitest";
import { pace, sharpness } from "./runner";

const front = {
  motion: true,
  pill: false,
  moving: false,
  front: true,
  soft: false,
};

describe("how large a moving scene is drawn", () => {
  it("stops growing with the window", () => {
    for (const [width, height, screen] of [
      [1920, 1032, 1],
      [1536, 824, 1.25],
      [1280, 680, 1.5],
      [3840, 2100, 1],
    ]) {
      const density = sharpness(width, height, screen, 0);
      expect(width * height * density * density).toBeLessThan(701_000);
    }
  });
  it("keeps a small window as sharp as before", () =>
    expect(sharpness(900, 560, 1, 0)).toBeCloseTo(0.8));
});

describe("how often a scene is drawn", () => {
  it("never asks for sixty pictures a second for a voice alone", () =>
    expect(pace(front)).toBe(33));
  it("is smooth while the scene itself moves, on a graphics card", () => {
    expect(pace({ ...front, moving: true })).toBe(15);
    expect(pace({ ...front, moving: true, soft: true })).toBe(33);
  });
  it("makes way while you talk into another app", () =>
    expect(pace({ ...front, front: false, moving: true })).toBe(80));
  it("keeps the pill alive and light", () =>
    expect(pace({ ...front, pill: true, front: false })).toBe(41));
  it("hardly draws when motion is off", () =>
    expect(pace({ ...front, motion: false })).toBe(100));
});
