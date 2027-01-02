import type { HubSnapshot, Runtime } from "../types";
export type IslandKind =
  | "hidden"
  | "delivery"
  | "error"
  | "recording"
  | "processing"
  | "preparing"
  | "focus"
  | "alarm"
  | "notifications";
export function islandKind(
  runtime: Runtime | null,
  hub: HubSnapshot | null,
  connected = true,
): IslandKind {
  if (!runtime) return "hidden";
  if (!connected) return "error";
  if (
    runtime.recording ||
    runtime.status === "recording" ||
    runtime.status === "catching up"
  )
    return "recording";
  if (runtime.status === "transcribing" || runtime.status === "starting")
    return "processing";
  if (runtime.error || runtime.failedAudio) return "error";
  if (runtime.deliveryPending) return "delivery";
  if (runtime.status === "loading model") return "preparing";
  if (hub?.timer && ["running", "paused"].includes(hub.timer.status))
    return "focus";
  if (hub?.nextAlarm) return "alarm";
  if (hub?.pendingCount) return "notifications";
  return "hidden";
}
/** A resting window is a drop this wide, and every line is this high. */
export const dropSize = 36;
/** Opened, and the longest a line can get. `island.rs` has the same sizes. */
export const openSize = { w: 320, h: 112 };

export interface IslandSize {
  mode: "hidden" | "line" | "expanded";
  w: number;
  h: number;
}
/** What the native window has to cover for a line of this length. */
export function islandSize(
  visible: boolean,
  open: boolean,
  line: number,
): IslandSize {
  if (!visible) return { mode: "hidden", w: 0, h: 0 };
  if (open) return { mode: "expanded", ...openSize };
  const w = Math.min(openSize.w, Math.max(dropSize, Math.ceil(line) || 0));
  return { mode: "line", w, h: dropSize };
}
/** How long the window takes to fold, in step with `--fold` in styles.css. */
export const foldTime = 280;
/** Growing happens before the line moves; shrinking waits for it to finish. */
export function shrinkDelay(from: IslandSize, to: IslandSize) {
  if (to.mode === "hidden") return from.mode === "hidden" ? 0 : 170;
  return to.w < from.w || to.h < from.h ? foldTime : 0;
}
/** The size that holds both the old and the new window while one becomes the other. */
export const covering = (from: IslandSize, to: IslandSize): IslandSize =>
  from.mode === "expanded" || to.mode === "expanded"
    ? { mode: "expanded", ...openSize }
    : { ...to, w: Math.max(from.w, to.w) };

/** When an alarm set by hour and day goes off next, as the engine reads dates. */
export function nextDue(time: string, now: string) {
  const [day, clock] = now.split("T");
  if (time > clock.slice(0, 5)) return `${day}T${time}`;
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return `${next.toISOString().slice(0, 10)}T${time}`;
}
/** The texts to leaf through: the newest first, and nothing twice. */
export function leaves<T extends { text: string }>(
  newest: string,
  said: T[],
  count: number,
): (Partial<T> & { text: string })[] {
  const own = said.find((item) => item.text === newest);
  const others = said.filter((item) => item.text !== newest);
  return [...(newest ? [own ?? { text: newest }] : []), ...others].slice(
    0,
    count,
  ) as (Partial<T> & { text: string })[];
}
export function unseenNotices(hub: HubSnapshot | null, defer: boolean) {
  return defer
    ? []
    : (hub?.notifications ?? []).filter(
        (item) => item.presented_revision !== item.revision,
      );
}
