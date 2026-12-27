import type { Use } from "./voiceprint";

/** What each cloud provider is called and what it counts. */
const providers: Record<string, { name: string; unit: keyof Use }> = {
  gemini: { name: "Gemini", unit: "tokens" },
  deepgram: { name: "Deepgram", unit: "seconds" },
  sarvam: { name: "Sarvam", unit: "seconds" },
  groq: { name: "Groq", unit: "seconds" },
  assemblyai: { name: "AssemblyAI", unit: "seconds" },
  openai: { name: "OpenAI", unit: "seconds" },
  elevenlabs: { name: "ElevenLabs", unit: "seconds" },
  google: { name: "Google Cloud", unit: "seconds" },
  azure: { name: "Azure", unit: "seconds" },
  speechmatics: { name: "Speechmatics", unit: "seconds" },
  gladia: { name: "Gladia", unit: "seconds" },
};
export const providerName = (id: string) => providers[id]?.name ?? id;

export function amount(unit: keyof Use, value: number) {
  if (unit === "tokens")
    return `${Math.round(value).toLocaleString()} ${value === 1 ? "token" : "tokens"}`;
  if (unit === "requests")
    return `${Math.round(value).toLocaleString()} ${value === 1 ? "request" : "requests"}`;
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
