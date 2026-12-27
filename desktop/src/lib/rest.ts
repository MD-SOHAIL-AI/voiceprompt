import { useEffect } from "react";
import { isNative, native } from "./backend";
import { restartBlocker } from "./updates";
import { settingsTabs, useApp, type SettingsTab } from "../store";
import { pages, type Page } from "../types";

declare global {
  interface Window {
    /** Set by the shell when it builds this window again. */
    voicepromptReopened?: { page: string | null };
  }
}

const placeKey = "voiceprompt.place.v1";
const patience = 60_000;

export function parsePlace(text: string | null) {
  try {
    const value = JSON.parse(text ?? "null") as Record<string, unknown> | null;
    const page = pages.find((name) => name === value?.page),
      tab = settingsTabs.find((name) => name === value?.tab);
    return { page: page ?? "Dictation", tab: tab ?? "Voice" } as const;
  } catch {
    return { page: "Dictation", tab: "Voice" } as const;
  }
}

/** Reopening the window shows the page you left, as if it had never gone. */
export function returnToPlace() {
  const reopened = window.voicepromptReopened;
  if (!reopened) return;
  const { page, tab }: { page: Page; tab: SettingsTab } = parsePlace(
    localStorage.getItem(placeKey),
  );
  const asked = pages.find((name) => name === reopened.page);
  useApp.setState({
    page: asked ?? page,
    settingsTab: tab,
    inboxOpen: reopened.page === "Notifications",
  });
}

/**
 * A closed window still holds its whole page in memory. After a minute in the
 * tray it is taken down, unless something in it is unfinished.
 */
export function useRest() {
  useEffect(() => {
    if (!isNative()) return;
    let timer: ReturnType<typeof setTimeout>;
    const watch = () => {
      clearTimeout(timer);
      if (document.hidden) timer = setTimeout(rest, patience);
    };
    const rest = () => {
      if (!document.hidden) return;
      timer = setTimeout(rest, patience);
      if (restartBlocker()) return;
      const { page, settingsTab } = useApp.getState();
      localStorage.setItem(
        placeKey,
        JSON.stringify({ page, tab: settingsTab }),
      );
      // Refused while the window is only minimized.
      void native("rest_main").catch(() => undefined);
    };
    watch();
    document.addEventListener("visibilitychange", watch);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", watch);
    };
  }, []);
}
