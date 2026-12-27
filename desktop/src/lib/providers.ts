import type { Use } from "./voiceprint";
import { plural } from "./format";

/** What each cloud provider is called and what it counts. */
const providers: Record<string, { name: string; unit: keyof Use }> = {
  gemini: { name: "Gemini", unit: "tokens" },
  deepgram: { name: "Deepgram", unit: "seconds" },
  sarvam: { name: "Sarvam", unit: "seconds" },
  groq: { name: "Groq", unit: "seconds" },
  assemblyai: { name: "AssemblyAI", unit: "seconds" },
  openai: { name: "OpenAI", unit: "seconds" },
  elevenlabs: { name: "ElevenLabs", unit: "seconds" },
  azure: { name: "Azure", unit: "seconds" },
  speechmatics: { name: "Speechmatics", unit: "seconds" },
  gladia: { name: "Gladia", unit: "seconds" },
};
/** These get the sound while it is spoken. The others get it at the end. */
export const speaking = new Set(["deepgram", "sarvam", "elevenlabs"]);
export const providerName = (id: string) => providers[id]?.name ?? id;

export type Language = "en" | "ta" | "mix";
export const languages: { id: Language; name: string }[] = [
  { id: "en", name: "English" },
  { id: "ta", name: "Tamil" },
  { id: "mix", name: "Tanglish" },
];
export interface MeterRow {
  unit: keyof Use;
  used: number;
  /** Zero when nobody set one. */
  limit: number;
  /** The person's own limit, and not the provider's published figure. */
  own: boolean;
}
export interface Meter {
  provider: string;
  rows: MeterRow[];
  /** When the provider's day ends, in seconds. */
  resets: number;
  share: number;
  near: boolean;
  full: boolean;
  checked: string;
}
export interface Provider {
  id: string;
  name: string;
  about: string;
  offer: string;
  note: string;
  tamil: "" | "tamil" | "both";
  models: string[];
  keyPage: string;
  hasKey: boolean;
  unit: keyof Use;
  published: Partial<Record<keyof Use, number>>;
  meter: Meter;
}
export interface KeyCheck {
  provider: string;
  state: "checking" | "good" | "bad" | "saved";
  message: string;
}
export interface CloudStatus {
  checked: string;
  check: KeyCheck | null;
  providers: Provider[];
}
export const writes = (provider: Pick<Provider, "tamil">, language: Language) =>
  language === "en" ||
  provider.tamil === "both" ||
  (provider.tamil === "tamil" && language === "ta");

export function amount(unit: keyof Use, value: number) {
  if (unit === "tokens" || unit === "requests")
    return plural(Math.round(value), unit.slice(0, -1));
  return value < 60
    ? `${Math.round(value)} s of audio`
    : `${(value / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })} min of audio`;
}
/** An amount in the provider's own unit, with the requests beside it. */
export function useText(id: string, use: Use) {
  const unit = providers[id]?.unit ?? "requests";
  return [unit, unit === "requests" ? null : ("requests" as const)]
    .filter((name) => name !== null)
    .filter((name) => (use[name] ?? 0) > 0)
    .map((name) => amount(name, use[name]!))
    .join(", ");
}
/** "18 of 100 requests", with sound in minutes. */
export function rowText({ unit, used, limit }: MeterRow) {
  if (!limit) return amount(unit, used);
  if (unit !== "seconds")
    return `${used.toLocaleString()} of ${amount(unit, limit)}`;
  const minutes = (seconds: number) =>
    (seconds / 60).toLocaleString(undefined, { maximumFractionDigits: 1 });
  return `${minutes(used)} of ${minutes(limit)} min of audio`;
}
export function leftText({ unit, used, limit }: MeterRow) {
  const left = Math.max(0, limit - used);
  return unit === "seconds"
    ? `${(left / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })} min left`
    : `${left.toLocaleString()} left`;
}
