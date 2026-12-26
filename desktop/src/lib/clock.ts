import { useEffect, useState } from "react";
import type { HubSnapshot, Timer } from "../types";

/** A one-second clock that rests while the window is hidden or nothing counts. */
export function useNow(active = true) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(Date.now() / 1000);
      timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 15);
    };
    const wake = () => {
      clearTimeout(timer);
      if (!document.hidden) tick();
    };
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [active]);
  return now;
}
export const timerActive = (timer?: Timer | null) =>
  !!timer && ["running", "paused"].includes(timer.status);
export function phaseSeconds(timer: Timer) {
  return Math.max(
    1,
    timer[
      timer.phase === "short_break"
        ? "short_break"
        : timer.phase === "long_break"
          ? "long_break"
          : "work"
    ],
  );
}
/** The engine sends a timer only when it changes, so windows count locally. */
export function timerRemaining(timer: Timer, now: number) {
  return Math.max(
    0,
    timer.status === "running" ? timer.ends_at - now : timer.remaining,
  );
}
export function timerProgress(timer: Timer, now: number) {
  return Math.max(
    0,
    Math.min(1, 1 - timerRemaining(timer, now) / phaseSeconds(timer)),
  );
}
export const hubCounts = (hub: HubSnapshot | null) =>
  !!hub && (timerActive(hub.timer) || !!hub.nextAlarm);
