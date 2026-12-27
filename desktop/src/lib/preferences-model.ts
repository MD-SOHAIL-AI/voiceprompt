import { isTheme, type ThemeId } from "../themes";

export interface Preferences {
  version: 2;
  /** The app's theme. With `followWindows` it is the one for dark mode. */
  theme: ThemeId;
  followWindows: boolean;
  dayTheme: ThemeId;
  /** The floating window can wear a theme of its own. */
  islandTheme: ThemeId | "same";
  motion: "full" | "calm";
  /** Full sharpness, or a softer picture that asks less of the laptop. */
  detail: "sharp" | "light";
  /** How much is made of a good moment. */
  wins: "full" | "soft" | "off";
  islandEnabled: boolean;
  islandPinned: boolean;
  islandTransparency: number;
}
export const defaultPreferences: Preferences = {
  version: 2,
  theme: "rift",
  followWindows: false,
  dayTheme: "metro",
  islandTheme: "same",
  motion: "full",
  detail: "sharp",
  wins: "full",
  islandEnabled: true,
  islandPinned: false,
  islandTransparency: 0,
};

/** The nearest new theme for each palette of 0.8 and older, dark then light. */
const successors: Record<string, [ThemeId, ThemeId]> = {
  black: ["rift", "metro"],
  forest: ["aurora", "culture"],
  graphite: ["eclipse", "ink"],
  ocean: ["tide", "helix"],
  lavender: ["nebula", "bloom"],
  sand: ["ember", "vinyl"],
};

export function parsePreferences(value: unknown): Preferences {
  const start = { ...defaultPreferences };
  if (!value || typeof value !== "object") return start;
  const p = value as Record<string, unknown>;
  if (p.version !== 1 && p.version !== 2) return start;
  const flag = (key: keyof Preferences & string, usual: boolean) =>
    typeof p[key] === "boolean" ? (p[key] as boolean) : usual;
  const island = {
    islandEnabled: flag("islandEnabled", true),
    islandPinned: flag("islandPinned", false),
    islandTransparency:
      typeof p.islandTransparency === "number" &&
      Number.isFinite(p.islandTransparency)
        ? Math.max(0, Math.min(25, Math.round(p.islandTransparency)))
        : 0,
  };
  if (p.version === 1) {
    const [dark, light] = successors[String(p.palette)] ?? successors.black;
    return {
      ...start,
      ...island,
      theme: p.appearance === "light" ? light : dark,
      dayTheme: light,
      followWindows: p.appearance === "system",
    };
  }
  return {
    ...start,
    ...island,
    theme: isTheme(p.theme) ? p.theme : start.theme,
    dayTheme: isTheme(p.dayTheme) ? p.dayTheme : start.dayTheme,
    followWindows: flag("followWindows", false),
    islandTheme: isTheme(p.islandTheme) ? p.islandTheme : "same",
    motion: p.motion === "calm" ? "calm" : "full",
    detail: p.detail === "light" ? "light" : "sharp",
    wins: p.wins === "soft" || p.wins === "off" ? p.wins : "full",
  };
}

/** The theme one window should wear right now. */
export function activeTheme(
  preferences: Preferences,
  systemDark: boolean,
  island: boolean,
): ThemeId {
  if (island && preferences.islandTheme !== "same")
    return preferences.islandTheme;
  return preferences.followWindows && !systemDark
    ? preferences.dayTheme
    : preferences.theme;
}
