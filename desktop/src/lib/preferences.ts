import { create } from "zustand";
import { emit, listen } from "@tauri-apps/api/event";
import { notify } from "../store";
import {
  parsePreferences,
  resolveAppearance,
  type Preferences,
} from "./preferences-model";

const storageKey = "voiceprompt.preferences.v2";
// Left in place, so going back to an older version keeps its look.
const previousKey = "voiceprompt.preferences.v1";
function readPreferences() {
  try {
    return parsePreferences(
      JSON.parse(
        localStorage.getItem(storageKey) ??
          localStorage.getItem(previousKey) ??
          "null",
      ),
    );
  } catch {
    return parsePreferences(null);
  }
}
export const usePreferences = create<Preferences>(() => readPreferences());
const system = window.matchMedia("(prefers-color-scheme: dark)");
function apply(preferences: Preferences) {
  const resolved = resolveAppearance(preferences.appearance, system.matches);
  const root = document.documentElement;
  // A theme change is instant. Letting every control fade at its own speed
  // leaves unreadable colours on screen for a moment.
  root.classList.add("switching-theme");
  root.dataset.appearance = resolved;
  root.dataset.palette = preferences.palette;
  root.dataset.islandTranslucent = String(preferences.islandTransparency > 0);
  root.style.setProperty(
    "--island-opacity",
    `${100 - preferences.islandTransparency}%`,
  );
  root.style.colorScheme = resolved;
  void root.offsetHeight;
  root.classList.remove("switching-theme");
  // Last, so anything that reads the new colours finds them in place.
  usePreferences.setState(preferences);
}
export function updatePreferences(
  patch: Partial<Omit<Preferences, "version">>,
) {
  const preferences = parsePreferences({
    ...usePreferences.getState(),
    ...patch,
  });
  apply(preferences);
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences));
  } catch {
    notify(
      "Your appearance changed for this session, but could not be saved on this device.",
    );
  }
  if ("__TAURI_INTERNALS__" in window)
    void emit("preferences-changed", preferences).catch(() =>
      notify(
        "The other window could not update. Reopen it to apply your appearance.",
      ),
    );
}
export function initializePreferences() {
  apply(readPreferences());
  system.addEventListener("change", () => apply(usePreferences.getState()));
  window.addEventListener("storage", (event) => {
    if (event.key === storageKey || event.key === null)
      apply(readPreferences());
  });
  if ("__TAURI_INTERNALS__" in window) {
    void listen<Preferences>("preferences-changed", ({ payload }) =>
      apply(parsePreferences(payload)),
    )
      .then(() => apply(readPreferences()))
      .catch(() =>
        notify(
          "Live appearance updates are unavailable. Reopen the other window to apply changes.",
        ),
      );
  }
}
