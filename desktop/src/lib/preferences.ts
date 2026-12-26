import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { create } from "zustand";
import { emit, listen } from "@tauri-apps/api/event";
import { notify } from "../store";
import { themes, themeTokens, themeType, type ThemeId } from "../themes";
import {
  activeTheme,
  parsePreferences,
  type Preferences,
} from "./preferences-model";

const storageKey = "voiceprompt.preferences.v2";
// Left in place, so going back to an older version keeps its look.
const previousKey = "voiceprompt.preferences.v1";
export const isIsland =
  new URLSearchParams(location.search).get("surface") === "island";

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
const system = window.matchMedia("(prefers-color-scheme: dark)"),
  stillness = window.matchMedia("(prefers-reduced-motion: reduce)");
export const usePreferences = create<Preferences>(() => readPreferences());
const useActive = create<{ theme: ThemeId }>(() => ({
  theme: activeTheme(readPreferences(), system.matches, isIsland),
}));
/** The theme this window wears. */
export const useTheme = () => useActive((s) => s.theme);

/** False when Windows or the user asked for less motion. */
export const motionAllowed = () =>
  !stillness.matches && usePreferences.getState().motion === "full";
const watchMotion = (changed: () => void) => {
  stillness.addEventListener("change", changed);
  const stop = usePreferences.subscribe(changed);
  return () => {
    stillness.removeEventListener("change", changed);
    stop();
  };
};
export const useMotion = () => useSyncExternalStore(watchMotion, motionAllowed);

/** CSS variables for one theme, for the page or for a sample of it. */
export function themeStyle(id: ThemeId) {
  const theme = themes[id];
  return Object.fromEntries(
    Object.entries({ ...themeTokens(theme), ...themeType(theme) }).map(
      ([name, value]) => [`--${name}`, value],
    ),
  );
}

function wear(preferences: Preferences) {
  const root = document.documentElement;
  const id = activeTheme(preferences, system.matches, isIsland),
    theme = themes[id];
  for (const [name, value] of Object.entries(themeStyle(id)))
    root.style.setProperty(name, value);
  root.dataset.theme = id;
  root.dataset.layout = theme.layout;
  root.dataset.scheme = root.style.colorScheme = theme.light ? "light" : "dark";
  root.toggleAttribute("data-square", !!theme.square);
  root.toggleAttribute("data-calm", preferences.motion === "calm");
  root.dataset.islandTranslucent = String(preferences.islandTransparency > 0);
  root.style.setProperty(
    "--island-opacity",
    `${100 - preferences.islandTransparency}%`,
  );
  usePreferences.setState(preferences);
  useActive.setState({ theme: id });
}

/** A new theme opens in a growing circle from the place that was clicked. */
function apply(preferences: Preferences, from?: { x: number; y: number }) {
  const next = activeTheme(preferences, system.matches, isIsland);
  if (
    next === useActive.getState().theme ||
    !document.documentElement.dataset.theme ||
    isIsland ||
    document.hidden ||
    !document.startViewTransition ||
    !motionAllowed() ||
    preferences.motion === "calm"
  ) {
    wear(preferences);
    return;
  }
  const x = from?.x ?? innerWidth / 2,
    y = from?.y ?? innerHeight / 2;
  const root = document.documentElement;
  root.style.setProperty("--reveal-x", `${x}px`);
  root.style.setProperty("--reveal-y", `${y}px`);
  root.style.setProperty(
    "--reveal-size",
    `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`,
  );
  const change = document.startViewTransition(() =>
    flushSync(() => wear(preferences)),
  );
  // A second choice skips the first animation. That is not an error.
  change.ready.catch(() => undefined);
  change.finished.catch(() => undefined);
}

export function updatePreferences(
  patch: Partial<Omit<Preferences, "version">>,
  from?: { x: number; y: number },
) {
  const preferences = parsePreferences({
    ...usePreferences.getState(),
    ...patch,
  });
  // Quick clicks must build on each other, even while a theme is opening.
  usePreferences.setState(preferences);
  apply(preferences, from);
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences));
  } catch {
    notify(
      "Your theme changed for this session, but could not be saved on this device.",
    );
  }
  if ("__TAURI_INTERNALS__" in window)
    void emit("preferences-changed", preferences).catch(() =>
      notify(
        "The other window could not update. Reopen it to apply your theme.",
      ),
    );
}
export function initializePreferences() {
  wear(readPreferences());
  system.addEventListener("change", () => apply(usePreferences.getState()));
  window.addEventListener("storage", (event) => {
    if (event.key === storageKey || event.key === null)
      apply(readPreferences());
  });
  if ("__TAURI_INTERNALS__" in window) {
    void listen<Preferences>("preferences-changed", ({ payload }) => {
      const next = parsePreferences(payload);
      if (JSON.stringify(next) !== JSON.stringify(usePreferences.getState()))
        apply(next);
    })
      .then(() => {
        const saved = readPreferences();
        if (JSON.stringify(saved) !== JSON.stringify(usePreferences.getState()))
          apply(saved);
      })
      .catch(() =>
        notify(
          "Live theme updates are unavailable. Reopen the other window to apply changes.",
        ),
      );
  }
}
