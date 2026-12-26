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
export type IslandSize = "hidden" | "compact" | "live" | "peek" | "expanded";
/** The native window has one footprint per size; see `island_view` in Rust. */
export function islandSize(
  view: "compact" | "peek" | "expanded",
  kind: IslandKind | "success",
): IslandSize {
  if (view !== "compact") return view;
  // One wide pill from the first word until the text has landed.
  return ["recording", "processing", "success", "delivery"].includes(kind)
    ? "live"
    : "compact";
}
/** Growing happens before the pill moves; shrinking waits for it to finish. */
export function shrinkDelay(from: IslandSize, to: IslandSize) {
  if (from === "live" && to === "compact") return 200;
  if ((from === "live" || from === "compact") && to === "hidden") return 170;
  return 0;
}
export function unseenNotices(hub: HubSnapshot | null, defer: boolean) {
  return defer
    ? []
    : (hub?.notifications ?? []).filter(
        (item) => item.presented_revision !== item.revision,
      );
}
