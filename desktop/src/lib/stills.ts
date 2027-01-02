import type { ThemeId } from "../themes";

type Pictures = Partial<Record<ThemeId, string>>;
const named = (files: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(files).map(([path, url]) => [
      path.split("/").at(-1)!.replace(".webp", ""),
      url,
    ]),
  ) as Pictures;

/** A small picture of every scene, for the theme picker and the first moment. */
export const stills = named(
  import.meta.glob<string>("../assets/stills/*.webp", {
    eager: true,
    import: "default",
    query: "?url",
  }),
);
/** The floating window of every theme, for the picker. */
export const pillStills = named(
  import.meta.glob<string>("../assets/pills/*.webp", {
    eager: true,
    import: "default",
    query: "?url",
  }),
);
/** The same drop that the floating window shows at rest. */
export const dropStills = named(
  import.meta.glob<string>("../assets/drops/*.webp", {
    eager: true,
    import: "default",
    query: "?url",
  }),
);
