import { describe, expect, it } from "vitest";
import {
  islandKind,
  islandSize,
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
  it("keeps one wide pill from the first word until the text has landed", () => {
    for (const kind of [
      "recording",
      "processing",
      "success",
      "delivery",
    ] as const)
      expect(islandSize("compact", kind)).toBe("live");
    expect(islandSize("compact", "focus")).toBe("compact");
    expect(islandSize("expanded", "recording")).toBe("expanded");
  });
  it("resizes the window at once except while a pill shrinks", () => {
    expect(shrinkDelay("compact", "live")).toBe(0);
    expect(shrinkDelay("hidden", "live")).toBe(0);
    expect(shrinkDelay("live", "compact")).toBeGreaterThan(0);
    // The panel holds the keyboard, so it must let go immediately.
    expect(shrinkDelay("expanded", "compact")).toBe(0);
  });
});
