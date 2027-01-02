import { describe, expect, it } from "vitest";
import { shine, shrink } from "./drop";

const grey = (values: number[]) =>
  new Uint8ClampedArray(values.flatMap((value) => [value, value, value, 255]));
const levels = (data: Uint8ClampedArray) =>
  Array.from({ length: data.length / 4 }, (_, i) => data[i * 4]);

describe("the picture in the drop", () => {
  it("counts every sample, also the ones that two pixels share", () => {
    const row = { data: grey([0, 0, 200, 0, 0]), width: 5, height: 1 };
    // Five samples on two pixels: the bright one lies half on each of them.
    expect(levels(shrink(row, 2, 1))).toEqual([40, 40]);
    expect(levels(shrink(row, 5, 1))).toEqual([0, 0, 200, 0, 0]);
  });
  it("keeps a thin ring even instead of breaking it into dots", () => {
    const size = 180,
      ring = grey(
        Array.from({ length: size * size }, (_, i) => {
          const r = Math.hypot((i % size) - 89.5, Math.floor(i / size) - 89.5);
          return Math.abs(r - 60) < 1 ? 255 : 0;
        }),
      );
    const small = levels(
      shrink({ data: ring, width: size, height: size }, 45, 45),
    );
    const around = Array.from({ length: 72 }, (_, i) => {
      const angle = (i / 72) * 2 * Math.PI;
      // All the light across the ring at this angle.
      let sum = 0;
      for (let r = 12; r <= 18; r += 0.25)
        sum +=
          small[
            Math.round(22 + Math.sin(angle) * r) * 45 +
              Math.round(22 + Math.cos(angle) * r)
          ];
      return sum;
    });
    const mean = around.reduce((a, b) => a + b) / around.length;
    for (const light of around)
      expect(Math.abs(light - mean) / mean).toBeLessThan(0.45);
  });
  it("lets only what shines light up", () =>
    expect(levels(shine(grey([30, 30, 30, 230, 10])))).toEqual([
      0, 0, 0, 200, 0,
    ]));
});
