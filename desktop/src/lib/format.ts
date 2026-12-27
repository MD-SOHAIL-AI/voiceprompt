import { providerName } from "./providers";
export function countdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  if (total >= 86400)
    return `${Math.floor(total / 86400)}d ${Math.floor((total % 86400) / 3600)}h`;
  const h = Math.floor(total / 3600),
    m = Math.floor((total % 3600) / 60),
    s = total % 60;
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}
export function dateTime(timestamp: number | null | undefined, zone?: string) {
  if (!timestamp || !Number.isFinite(timestamp)) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  }).format(new Date(timestamp * 1000));
}
export function clockTime(timestamp: number, zone?: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  }).format(new Date(timestamp * 1000));
}
/** "Today", "Yesterday", "Tomorrow" or a short date, in the given zone. */
export function dayName(timestamp: number, now: number, zone?: string) {
  const key = (value: number) =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
      new Date(value * 1000),
    );
  const day = key(timestamp);
  if (day === key(now)) return "Today";
  if (day === key(now - 86400)) return "Yesterday";
  if (day === key(now + 86400)) return "Tomorrow";
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: zone,
  }).format(new Date(timestamp * 1000));
}
/** Coarse time left, for schedules: "in 25 min", "in 3 h 10 min", "in 2 days". */
export function untilText(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes < 60) return `in ${minutes} min`;
  if (minutes < 1440)
    return `in ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
  const days = Math.floor(minutes / 1440);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}
export const wordCount = (text: string) =>
  text.trim() ? text.trim().split(/\s+/).length : 0;
export const plural = (count: number, word: string, many = `${word}s`) =>
  `${count.toLocaleString()} ${count === 1 ? word : many}`;
export function engineName(settings: {
  backend: string;
  model: string;
  streaming_model: string;
  selected_model_id: string;
  speech_source?: string;
  cloud_provider?: string;
}) {
  if (settings.speech_source === "cloud")
    return providerName(settings.cloud_provider ?? "");
  if (settings.selected_model_id === "none") return "No model selected";
  return (
    (
      {
        moonshine: `Moonshine ${settings.streaming_model}`,
        parakeet: "Parakeet",
        nemotron: "Nemotron",
        cohere: "Cohere Nano",
        compact: "Parakeet 110M",
      } as Record<string, string>
    )[settings.backend] ?? `Whisper ${settings.model.split("/").at(-1)}`
  );
}
export function localInput(timestamp?: number | null, zone?: string) {
  const value = timestamp ? new Date(timestamp * 1000) : new Date();
  if (zone)
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(value)
      .replace(" ", "T");
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function unixInput(value: string) {
  return value ? new Date(value).getTime() / 1000 : null;
}
const symbols: Record<string, string> = {
  semicolon: ";",
  equals: "=",
  comma: ",",
  minus: "-",
  period: ".",
  slash: "/",
  backquote: "`",
  left_bracket: "[",
  backslash: "\\",
  right_bracket: "]",
  quote: "'",
  extra_backslash: "\\",
};
/** One label for each key: "ctrl+shift+space" is Ctrl, Shift and Space. */
export function hotkeyParts(key: string) {
  return key
    .split("+")
    .filter(Boolean)
    .map(
      (part) =>
        symbols[part] ??
        part.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    );
}
export function hotkeyName(key: string) {
  return hotkeyParts(key).join(" + ");
}
