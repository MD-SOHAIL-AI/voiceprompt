import { describe, expect, it } from "vitest";
import { drawWave, frameFrom } from "./wave";

describe("voice wave", () => {
  it("puts the newest level in the centre and mirrors older ones", () => {
    const frame = frameFrom(new Float32Array(5), [0, 0, 1]);
    expect(frame[2]).toBeGreaterThan(0.6);
    expect(frame[1]).toBeCloseTo(frame[3]);
    expect(frame[0]).toBe(0);
  });
  it("ignores malformed levels", () => {
    expect([...frameFrom(new Float32Array(3), [NaN, Infinity, -4])]).toEqual([
      0, 0, 0,
    ]);
    expect([...frameFrom(new Float32Array(3), [])]).toEqual([0, 0, 0]);
  });
  it.each(["idle", "live", "busy"] as const)(
    "keeps every %s bar inside the canvas",
    (mode) => {
      const ys: number[] = [];
      const point = (_x: number, y: number) => void ys.push(y);
      const noop = () => undefined;
      drawWave(
        {
          clearRect: noop,
          beginPath: noop,
          moveTo: point,
          lineTo: point,
          closePath: noop,
          fill: noop,
          fillStyle: "",
          globalAlpha: 1,
        },
        new Float32Array(21).fill(1),
        {
          width: 240,
          height: 60,
          ramp: ["a", "b", "c"],
          compact: true,
          mode,
          tick: 3,
        },
      );
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-4);
      expect(Math.max(...ys)).toBeLessThanOrEqual(64);
      expect(ys.every(Number.isFinite)).toBe(true);
    },
  );
});
