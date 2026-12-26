import { describe, expect, it } from "vitest";
import type { Timer } from "../types";
import { timerProgress, timerRemaining } from "./clock";

const timer = {
  status: "running",
  phase: "work",
  work: 100,
  short_break: 10,
  long_break: 20,
  ends_at: 1040,
  remaining: 90,
} as Timer;

describe("local countdowns", () => {
  it("counts a running timer from its end, without new engine updates", () => {
    expect(timerRemaining(timer, 1000)).toBe(40);
    expect(timerProgress(timer, 1000)).toBeCloseTo(0.6);
    expect(timerRemaining(timer, 2000)).toBe(0);
  });
  it("holds a paused timer still", () => {
    const paused = { ...timer, status: "paused" } as Timer;
    expect(timerRemaining(paused, 5000)).toBe(90);
    expect(timerProgress(paused, 5000)).toBeCloseTo(0.1);
  });
  it("measures breaks against their own length", () => {
    expect(
      timerProgress(
        { ...timer, phase: "short_break", ends_at: 1005 } as Timer,
        1000,
      ),
    ).toBeCloseTo(0.5);
  });
});
