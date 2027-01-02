import { describe, expect, it } from "vitest";
import {
  covering,
  foldTime,
  islandKind,
  islandSize,
  leaves,
  nextDue,
  shrinkDelay,
  unseenNotices,
} from "./island-state";
import type { HubSnapshot, Runtime } from "../types";
const runtime = {
  status: "ready",
  ready: true,
  recording: false,
  error: "",
} as Runtime;
const hub = {
  timer: { status: "running" },
  pendingCount: 2,
  nextAlarm: { due: 500 },
  notifications: [{ id: "a", revision: 0, presented_revision: -1 }],
} as HubSnapshot;
describe("island interaction priority", () => {
  it("keeps uninserted text visible after recording finishes", () =>
    expect(islandKind({ ...runtime, deliveryPending: true }, null)).toBe(
      "delivery",
    ));
  it("keeps waveform ahead of timer and reminders", () =>
    expect(islandKind({ ...runtime, recording: true }, hub)).toBe("recording"));
  it("returns to focus before next alarm", () =>
    expect(islandKind(runtime, hub)).toBe("focus"));
  it("hides when nothing is active or pending", () =>
    expect(
      islandKind(runtime, {
        ...hub,
        timer: null,
        nextAlarm: null,
        pendingCount: 0,
      }),
    ).toBe("hidden"));
  it("defers previews during dictation", () => {
    expect(unseenNotices(hub, true)).toEqual([]);
    expect(unseenNotices(hub, false)).toHaveLength(1);
  });
  it("does not present the same delivery twice", () =>
    expect(
      unseenNotices(
        {
          ...hub,
          notifications: [{ ...hub.notifications[0], presented_revision: 0 }],
        },
        false,
      ),
    ).toEqual([]));
  it("does not pretend a disconnected timer is running", () =>
    expect(islandKind(runtime, hub, false)).toBe("error"));
  it("keeps empty recognition recoverable even without an error message", () =>
    expect(islandKind({ ...runtime, failedAudio: true }, hub)).toBe("error"));
  it("is a drop at rest, as long as its words, and never longer than opened", () => {
    expect(islandSize(true, false, 36)).toEqual({ mode: "line", w: 36, h: 36 });
    expect(islandSize(true, false, 221.2).w).toBe(222);
    expect(islandSize(true, false, 900).w).toBe(320);
    expect(islandSize(true, false, Number.NaN).w).toBe(36);
    expect(islandSize(true, true, 36)).toEqual({
      mode: "expanded",
      w: 320,
      h: 112,
    });
    expect(islandSize(false, true, 222).mode).toBe("hidden");
  });
  it("grows at once and waits for the line to fold", () => {
    const drop = islandSize(true, false, 36),
      line = islandSize(true, false, 222),
      open = islandSize(true, true, 222),
      none = islandSize(false, false, 36);
    expect(shrinkDelay(drop, line)).toBe(0);
    expect(shrinkDelay(none, line)).toBe(0);
    expect(shrinkDelay(line, open)).toBe(0);
    expect(shrinkDelay(line, drop)).toBe(foldTime);
    expect(shrinkDelay(open, line)).toBe(foldTime);
    expect(shrinkDelay(line, none)).toBeGreaterThan(0);
    expect(covering(open, drop)).toEqual(open);
    expect(covering(line, drop).w).toBe(222);
  });
  it("sets an alarm for today, or for tomorrow once the hour is gone", () => {
    expect(nextDue("19:30", "2027-01-02T08:00")).toBe("2027-01-02T19:30");
    expect(nextDue("06:00", "2027-01-31T08:00")).toBe("2027-02-01T06:00");
    expect(nextDue("08:00", "2027-12-31T08:00")).toBe("2028-01-01T08:00");
  });
  it("leafs through the last texts without showing one twice", () => {
    const said = [
      { text: "b", app: "Word" },
      { text: "a", app: "" },
      { text: "c" },
    ];
    expect(leaves("b", said, 2)).toEqual([said[0], said[1]]);
    expect(leaves("new", said, 3).map(({ text }) => text)).toEqual([
      "new",
      "b",
      "a",
    ]);
    expect(leaves("", [], 3)).toEqual([]);
  });
});
