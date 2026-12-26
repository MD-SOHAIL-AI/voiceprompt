/** `live` and `voice` preview each theme's listening colours in Settings. */
export const palettes = [
  { id: "umbra", name: "Umbra", live: "#5b3df5", voice: "#ffffff" },
  { id: "black", name: "Black", live: "#ececec", voice: "#111112" },
  { id: "forest", name: "Forest", live: "#1a7a55", voice: "#ffffff" },
  { id: "graphite", name: "Graphite", live: "#4d6985", voice: "#ffffff" },
  { id: "ocean", name: "Ocean", live: "#146cab", voice: "#ffffff" },
  { id: "lavender", name: "Lavender", live: "#8657c4", voice: "#ffffff" },
  { id: "sand", name: "Sand", live: "#e2ad4b", voice: "#241a08" },
] as const;
export type Palette = (typeof palettes)[number]["id"];
export type Appearance = "system" | "light" | "dark";
export interface Preferences {
  version: 2;
  appearance: Appearance;
  palette: Palette;
  islandEnabled: boolean;
  islandPinned: boolean;
  islandTransparency: number;
}
export const defaultPreferences: Preferences = {
  version: 2,
  appearance: "dark",
  palette: "umbra",
  islandEnabled: true,
  islandPinned: false,
  islandTransparency: 0,
};
export function parsePreferences(value: unknown): Preferences {
  if (!value || typeof value !== "object") return { ...defaultPreferences };
  const p = value as Record<string, unknown>;
  if (p.version !== 1 && p.version !== 2) return { ...defaultPreferences };
  // Black was the default before 0.9, so an old "black" is rarely a choice.
  // Themes that somebody picked on purpose carry over.
  const palette =
    p.version === 1 && p.palette === "black" ? undefined : p.palette;
  return {
    version: 2,
    appearance: ["system", "light", "dark"].includes(String(p.appearance))
      ? (p.appearance as Appearance)
      : defaultPreferences.appearance,
    palette: palettes.some((known) => known.id === palette)
      ? (palette as Palette)
      : defaultPreferences.palette,
    islandEnabled:
      typeof p.islandEnabled === "boolean" ? p.islandEnabled : true,
    islandPinned: typeof p.islandPinned === "boolean" ? p.islandPinned : false,
    islandTransparency:
      typeof p.islandTransparency === "number" &&
      Number.isFinite(p.islandTransparency)
        ? Math.max(0, Math.min(25, Math.round(p.islandTransparency)))
        : 0,
  };
}
export function resolveAppearance(appearance: Appearance, systemDark: boolean) {
  return appearance === "system" ? (systemDark ? "dark" : "light") : appearance;
}
