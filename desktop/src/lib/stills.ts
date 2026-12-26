import type { ThemeId } from "../themes";

const files = import.meta.glob<string>("../assets/stills/*.webp", {
  eager: true,
  import: "default",
  query: "?url",
});
/** A small picture of every scene, for the theme picker and the first moment. */
export const stills = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [
    path.split("/").at(-1)!.replace(".webp", ""),
    url,
  ]),
) as Partial<Record<ThemeId, string>>;
