import { useApp } from "../store";
import type { Runtime } from "../types";

/** Subscribe to one runtime field, so a ticking clock does not redraw a page. */
export function useRuntime<K extends keyof Runtime>(key: K) {
  return useApp((s) => s.runtime?.[key]) as Runtime[K];
}
export const isListening = (runtime: Pick<Runtime, "recording" | "status">) =>
  runtime.recording ||
  runtime.status === "recording" ||
  runtime.status === "catching up";
