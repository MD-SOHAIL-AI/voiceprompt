import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  KeyRound,
  Laptop,
  Cloud as CloudIcon,
} from "lucide-react";
import { openLink, request } from "../lib/backend";
import { clockTime } from "../lib/format";
import {
  languages,
  leftText,
  rowText,
  speaking,
  writes,
  type CloudStatus,
  type Language,
  type Meter,
  type Provider,
} from "../lib/providers";
import type { Use } from "../lib/voiceprint";
import { useRuntime } from "../lib/runtime";
import { notify, useApp } from "../store";
import type { Settings } from "../types";
import { Button, Field, Modal, Toggle, useAction } from "./ui";
import { VoicePath } from "./VoicePaths";

/** Changes that are kept straight away, like the choice of a model. */
function useSave() {
  const action = useAction();
  const save = (settings: Partial<Settings>) =>
    action.run("settings.save", { settings });
  return { save, pending: action.pending };
}

export function useCloud() {
  const [cloud, setCloud] = useState<CloudStatus | null>(null);
  const check = useRuntime("keyCheck"),
    now = useRuntime("cloud"),
    last = useRuntime("lastSaved")?.id,
    limits = useApp((s) => s.settings?.cloud_limits);
  const load = useCallback(
    () =>
      request<CloudStatus>("cloud.status")
        .then(setCloud)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    void load();
  }, [load, last, limits, now?.id, check?.state]);
  return { cloud, check, setCloud, load };
}

/** Two ways to be heard, side by side. */
export function VoiceSource({
  value,
  onChange,
}: {
  value: "local" | "cloud";
  onChange: (value: "local" | "cloud") => void;
}) {
  const [near, setNear] = useState<"local" | "cloud" | null>(null);
  const choices = [
    {
      id: "local" as const,
      icon: Laptop,
      name: "On this computer",
      hint: "Private and free. Needs a download and some memory.",
    },
    {
      id: "cloud" as const,
      icon: CloudIcon,
      name: "In the cloud",
      hint: "Very light on this computer. Needs internet and your own key.",
    },
  ];
  return (
    <div
      className="voice-source"
      role="radiogroup"
      aria-label="Where your speech becomes text"
    >
      {choices.map(({ id, icon: Icon, name, hint }) => (
        <label
          key={id}
          onPointerEnter={() => setNear(id)}
          onPointerLeave={() => setNear(null)}
        >
          <input
            type="radio"
            name="voice-source"
            checked={value === id}
            onChange={() => onChange(id)}
          />
          <VoicePath path={id} active={near ? near === id : value === id} />
          <span>
            <strong>
              <Icon size={17} />
              {name}
            </strong>
            <small>{hint}</small>
          </span>
        </label>
      ))}
    </div>
  );
}

/** Used and left today. The bar grows as you talk. */
export function UsageMeter({
  meter,
  name,
  compact = false,
}: {
  meter: Meter;
  name: string;
  compact?: boolean;
}) {
  const rows = compact
    ? meter.rows.filter((row) => row.limit).slice(0, 1)
    : meter.rows;
  if (!rows.length) return null;
  return (
    <div className={`usage ${meter.near ? "near" : ""}`}>
      {rows.map((row) => {
        const share = row.limit ? Math.min(1, row.used / row.limit) : 0;
        return (
          <div key={row.unit}>
            <p>
              <span>{rowText(row)}</span>
              {!!row.limit && <strong>{leftText(row)}</strong>}
            </p>
            {!!row.limit && (
              <div
                className="usage-bar"
                role="meter"
                aria-label={`${name} today, ${row.unit}`}
                aria-valuemin={0}
                aria-valuemax={row.limit}
                aria-valuenow={Math.min(row.limit, row.used)}
                aria-valuetext={`${rowText(row)}, ${leftText(row)}`}
              >
                <i style={{ transform: `scaleX(${share})` }} />
              </div>
            )}
          </div>
        );
      })}
      {!compact && (
        <small>
          Today starts again at {clockTime(meter.resets)}.
          {meter.rows.some((row) => row.limit && !row.own) &&
            ` The daily figures are the ones ${name} publishes, read on ${new Date(
              `${meter.checked}T00:00`,
            ).toLocaleDateString(undefined, {
              day: "numeric",
              month: "long",
            })}. Yours may differ.`}{" "}
          Only VoicePrompt's use is counted.
        </small>
      )}
    </div>
  );
}

const unitNames: Record<keyof Use, string> = {
  requests: "requests",
  tokens: "tokens",
  seconds: "minutes of audio",
};
/** The person's own daily limit. It stops a request before it is sent. */
export function DailyLimit({ provider }: { provider: Provider }) {
  const limits = useApp((s) => s.settings?.cloud_limits) ?? {},
    { save, pending } = useSave();
  const units = [...new Set<keyof Use>([provider.unit, "requests"])],
    set = units.find((unit) => limits[`${provider.id}:${unit}`]);
  const [unit, setUnit] = useState<keyof Use>(set ?? units[0]);
  const kept = limits[`${provider.id}:${unit}`] ?? 0,
    shown = (value: number) =>
      value ? String(unit === "seconds" ? Math.round(value / 60) : value) : "";
  const [draft, setDraft] = useState(shown(kept));
  useEffect(() => setDraft(shown(kept)), [kept, unit]);
  const keep = (text: string) => {
    const count = Math.max(0, Math.round(Number(text) || 0)),
      next = Object.fromEntries(
        Object.entries(limits).filter(
          ([name]) => !name.startsWith(`${provider.id}:`),
        ),
      );
    if (count)
      next[`${provider.id}:${unit}`] = unit === "seconds" ? count * 60 : count;
    if (JSON.stringify(next) !== JSON.stringify(limits))
      void save({ cloud_limits: next });
  };
  return (
    <div className="daily-limit">
      <label>
        <span>My own daily limit</span>
        <input
          type="number"
          min="0"
          inputMode="numeric"
          placeholder="None"
          value={draft}
          disabled={pending}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => keep(draft)}
          onKeyDown={(event) => event.key === "Enter" && keep(draft)}
        />
      </label>
      <select
        aria-label="Count the limit in"
        value={unit}
        onChange={(event) => setUnit(event.target.value as keyof Use)}
      >
        {units.map((name) => (
          <option key={name} value={name}>
            {unitNames[name]}
          </option>
        ))}
      </select>
      <small>
        You get a warning at 80%. At the limit nothing more is sent, and your
        recording is kept.
      </small>
    </div>
  );
}

/** A key goes in and never comes back out. */
export function KeyField({
  provider,
  onSaved,
  auto = false,
}: {
  provider: Provider;
  onSaved?: (status: CloudStatus) => void;
  auto?: boolean;
}) {
  const [key, setKey] = useState(""),
    [replacing, setReplacing] = useState(false),
    action = useAction(),
    check = useRuntime("keyCheck");
  const mine = check?.provider === provider.id ? check : null;
  const entering = !provider.hasKey || replacing;
  async function save() {
    const status = await action.run<CloudStatus>("cloud.key.save", {
      provider: provider.id,
      key,
    });
    if (!status) return;
    setKey("");
    setReplacing(false);
    onSaved?.(status);
  }
  return (
    <div className="key-field">
      {entering ? (
        <>
          <ol>
            <li>
              <button
                type="button"
                className="link"
                onClick={() =>
                  void openLink(provider.keyPage).catch((error) =>
                    notify(String(error)),
                  )
                }
              >
                Open {provider.name}'s key page
                <ExternalLink size={14} />
              </button>{" "}
              and make a key.
            </li>
            <li>Paste it here.</li>
          </ol>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              autoFocus={auto}
              aria-label={`${provider.name} key`}
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
            <Button
              tone="primary"
              type="submit"
              disabled={!key.trim() || action.pending}
            >
              Save key
            </Button>
            {provider.hasKey && (
              <Button
                tone="ghost"
                onClick={() => {
                  setKey("");
                  setReplacing(false);
                }}
              >
                Keep the old one
              </Button>
            )}
          </form>
        </>
      ) : (
        <div className="key-kept">
          <KeyRound size={16} />
          <span>Your key is saved.</span>
          <Button tone="ghost" onClick={() => setReplacing(true)}>
            Replace
          </Button>
          <Button
            tone="ghost"
            disabled={action.pending}
            onClick={async () => {
              const status = await action.run<CloudStatus>("cloud.key.remove", {
                provider: provider.id,
              });
              if (status) onSaved?.(status);
            }}
          >
            Remove
          </Button>
        </div>
      )}
      <small
        role="status"
        className={
          mine?.state === "bad"
            ? "problem"
            : mine?.state === "good"
              ? "good"
              : ""
        }
      >
        {mine?.message ??
          "Windows keeps it in your own Credential Manager. It never goes into a backup, and VoicePrompt can't show it again."}
      </small>
    </div>
  );
}

const tanglish = {
  latin: { name: "English letters", sample: "Naan naalaikku office-ku varen." },
  tamil: { name: "Tamil letters", sample: "நான் நாளைக்கு office-க்கு வரேன்." },
};
/** What is spoken, and how a mix of Tamil and English is written. */
export function SpokenLanguage() {
  const settings = useApp((s) => s.settings)!,
    { save, pending } = useSave();
  const language = settings.cloud_language;
  return (
    <div className="spoken-language">
      <div className="segments" role="radiogroup" aria-label="I speak">
        {languages.map(({ id, name }) => (
          <label key={id}>
            <input
              type="radio"
              name="spoken"
              checked={language === id}
              disabled={pending}
              onChange={() => void save({ cloud_language: id })}
            />
            <span>{name}</span>
          </label>
        ))}
      </div>
      {language === "mix" && (
        <div
          className="tanglish"
          role="radiogroup"
          aria-label="Write Tanglish in"
        >
          {(["latin", "tamil"] as const).map((style) => (
            <label key={style}>
              <input
                type="radio"
                name="tanglish"
                checked={settings.tanglish_style === style}
                disabled={pending}
                onChange={() => void save({ tanglish_style: style })}
              />
              <span>
                {tanglish[style].sample}
                <small>{tanglish[style].name}</small>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** The list of providers. One is in use, and it opens to show its day. */
export function CloudVoices({ short = false }: { short?: boolean }) {
  const settings = useApp((s) => s.settings)!,
    working = useRuntime("working");
  const { cloud, setCloud } = useCloud(),
    { save, pending } = useSave();
  const [open, setOpen] = useState<string | null>(null),
    [asking, setAsking] = useState<Provider | null>(null),
    [all, setAll] = useState(!short);
  const language = settings.cloud_language as Language,
    inUse = settings.speech_source === "cloud" ? settings.cloud_provider : "";
  const use = (provider: Provider) =>
    settings.cloud_agreed[provider.id]
      ? save({ speech_source: "cloud", cloud_provider: provider.id })
      : (setAsking(provider), undefined);
  if (!cloud)
    return (
      <p className="muted" role="status">
        Loading the providers…
      </p>
    );
  const fits = cloud.providers.filter((item) => writes(item, language)),
    others = cloud.providers.filter((item) => !writes(item, language));
  const first = language === "en" ? "" : "sarvam";
  const sorted = [...fits].sort(
    (a, b) =>
      Number(b.id === inUse) - Number(a.id === inUse) ||
      Number(b.id === first) - Number(a.id === first),
  );
  const shown = all
    ? sorted
    : sorted.filter(
        (item, i) => i < 3 || item.id === inUse || item.id === open,
      );
  return (
    <>
      <SpokenLanguage />
      <ul className="model-list cloud-list">
        {shown.map((item) => {
          const using = item.id === inUse,
            opened = open === item.id || (using && !short);
          return (
            <li key={item.id} className={using ? "in-use" : ""}>
              <div className="model-description">
                <strong>{item.name}</strong>
                {using && <span className="tag">In use</span>}
                <p>{item.about}</p>
                <small>
                  {[
                    item.offer,
                    item.tamil === "both"
                      ? "Tamil and Tanglish."
                      : item.tamil && "Tamil.",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </small>
              </div>
              <div className="button-row">
                {item.hasKey && !using && (
                  <Button
                    tone="primary"
                    disabled={pending || working}
                    onClick={() => void use(item)}
                  >
                    Use {item.name}
                  </Button>
                )}
                {!using && (
                  <Button
                    tone={item.hasKey ? "ghost" : "default"}
                    aria-expanded={opened}
                    onClick={() => setOpen(opened ? null : item.id)}
                  >
                    {!item.hasKey && <KeyRound size={15} />}
                    {item.hasKey
                      ? opened
                        ? "Close"
                        : "Key and limits"
                      : opened
                        ? "Not now"
                        : "Add a key"}
                  </Button>
                )}
              </div>
              {opened && (
                <div className="cloud-details">
                  <KeyField
                    provider={item}
                    auto={open === item.id}
                    onSaved={(status) => {
                      setCloud(status);
                      const saved = status.providers.find(
                        ({ id }) => id === item.id,
                      );
                      if (saved?.hasKey && !using) void use(saved);
                    }}
                  />
                  {item.id === "azure" && <AzureResource />}
                  {item.hasKey && (
                    <>
                      {item.models.length > 1 && (
                        <Field label="Model">
                          <select
                            value={
                              settings.cloud_models[item.id] ?? item.models[0]
                            }
                            disabled={pending || working}
                            onChange={(event) =>
                              void save({
                                cloud_models: {
                                  ...settings.cloud_models,
                                  [item.id]: event.target.value,
                                },
                              })
                            }
                          >
                            {[
                              ...new Set([
                                ...item.models,
                                settings.cloud_models[item.id] ??
                                  item.models[0],
                              ]),
                            ].map((model) => (
                              <option key={model}>{model}</option>
                            ))}
                          </select>
                        </Field>
                      )}
                      <h3>Used today</h3>
                      <UsageMeter meter={item.meter} name={item.name} />
                      <DailyLimit provider={item} />
                    </>
                  )}
                  {item.note && <p className="muted">{item.note}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!all && sorted.length > shown.length && (
        <Button tone="ghost" onClick={() => setAll(true)}>
          Show {sorted.length - shown.length} more
        </Button>
      )}
      {all && others.length > 0 && (
        <p className="muted">
          {others.map((item) => item.name).join(", ")}{" "}
          {others.length === 1 ? "doesn't" : "don't"} write{" "}
          {language === "ta" ? "Tamil" : "Tanglish"}, so{" "}
          {others.length === 1 ? "it isn't" : "they aren't"} listed.
        </p>
      )}
      <Modal
        open={!!asking}
        onClose={() => setAsking(null)}
        title={`Send your recordings to ${asking?.name}?`}
        description={`From now on, ${asking?.name} turns your speech into text. ${asking && speaking.has(asking.id) ? "Your voice leaves this computer while you speak" : "Each recording leaves this computer when you stop"}, over a secure connection, with your own key.`}
      >
        <ul className="agree">
          <li>
            <Check size={16} />
            {asking?.name}'s own terms, privacy rules and prices apply.
          </li>
          {asking?.note && (
            <li>
              <Check size={16} />
              {asking.note}
            </li>
          )}
          <li>
            <Check size={16} />
            If it can't be reached, a model on this computer steps in when you
            have one. It never works the other way round.
          </li>
          <li>
            <Check size={16} />
            You can go back to this computer at any time.
          </li>
        </ul>
        <div className="button-row">
          <Button onClick={() => setAsking(null)}>Not now</Button>
          <Button
            tone="primary"
            disabled={pending}
            onClick={async () => {
              const id = asking!.id;
              if (
                await save({
                  speech_source: "cloud",
                  cloud_provider: id,
                  cloud_agreed: { ...settings.cloud_agreed, [id]: true },
                })
              ) {
                setAsking(null);
                setOpen(null);
              }
            }}
          >
            Send them to {asking?.name}
          </Button>
        </div>
      </Modal>
    </>
  );
}

function AzureResource() {
  const kept = useApp((s) => s.settings?.azure_resource ?? ""),
    { save, pending } = useSave();
  const [draft, setDraft] = useState(kept);
  const keep = () => {
    const name = draft
      .trim()
      .replace(/^https:\/\//, "")
      .replace(/\.cognitiveservices\.azure\.com\/?$/, "");
    if (name !== kept) void save({ azure_resource: name });
  };
  return (
    <Field
      label="Name of your Azure resource"
      hint="The first part of its address, before .cognitiveservices.azure.com."
    >
      <input
        value={draft}
        disabled={pending}
        spellCheck={false}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={keep}
        onKeyDown={(event) => event.key === "Enter" && keep()}
      />
    </Field>
  );
}

/** Small and quiet, wherever a cloud provider is at work. */
export function CloudBadge() {
  const cloud = useRuntime("cloud");
  if (!cloud) return null;
  return (
    <button
      type="button"
      className={`cloud-badge ${cloud.meter.near ? "near" : ""}`}
      onClick={() =>
        useApp.setState({ page: "Settings", settingsTab: "Models" })
      }
    >
      <CloudIcon size={15} />
      {cloud.meter.near ? (
        <span>
          {cloud.name}:{" "}
          {leftText(
            cloud.meter.rows
              .filter((row) => row.limit)
              .sort((a, b) => b.used / b.limit - a.used / a.limit)[0],
          )}{" "}
          today
        </span>
      ) : (
        <span>{cloud.name} is listening</span>
      )}
    </button>
  );
}

/** Speech settings: the two paths, and what belongs to the chosen one. */
export function VoiceChoice({ children }: { children: React.ReactNode }) {
  const settings = useApp((s) => s.settings)!,
    { save } = useSave();
  const [shown, setShown] = useState(settings.speech_source);
  const asked = useRef(settings.speech_source);
  useEffect(() => {
    if (asked.current !== settings.speech_source) {
      asked.current = settings.speech_source;
      setShown(settings.speech_source);
    }
  }, [settings.speech_source]);
  return (
    <section className="settings-section model-library">
      <h2>Where your speech becomes text</h2>
      <VoiceSource value={shown} onChange={setShown} />
      <div className="voice-panel" key={shown}>
        {shown === "local" ? (
          <>
            {settings.speech_source === "cloud" && (
              <div className="notice" role="status">
                <p>
                  Your recordings still go to the cloud. Pick a model below, or
                  switch back to the one you had.
                </p>
                {settings.selected_model_id !== "none" && (
                  <Button onClick={() => void save({ speech_source: "local" })}>
                    Use this computer again
                  </Button>
                )}
              </div>
            )}
            {children}
          </>
        ) : (
          <CloudVoices />
        )}
      </div>
    </section>
  );
}

const rambling =
  "So um I want like a login page, with Google, and uh dark mode, no wait, it should follow the system, and don't touch the database code";
const shaped = [
  "Build a login page with Google sign-in.",
  "Requirements:",
  "- Follow the system's light or dark mode",
  "Constraints:",
  "- Don't change the database code",
];

export function PromptMode({
  keys,
}: {
  keys: (disabled: boolean) => React.ReactNode;
}) {
  const settings = useApp((s) => s.settings)!,
    { save, pending } = useSave(),
    { cloud, setCloud } = useCloud();
  const [asking, setAsking] = useState(false);
  const gemini = cloud?.providers.find(({ id }) => id === "gemini"),
    on = settings.prompt_mode;
  const models = [
    ...new Set([
      ...(gemini?.models ?? []),
      settings.cloud_models.prompts ?? gemini?.models[0] ?? "",
    ]),
  ].filter(Boolean);
  return (
    <>
      <section className="settings-section wide">
        <h2>Prompt mode</h2>
        <p className="muted">
          Think out loud. Gemini turns it into a clear prompt for your AI coding
          tool, and it lands where your cursor is.
        </p>
        <div className="prompt-sample" aria-hidden="true">
          <p>{rambling}</p>
          <pre>{shaped.join("\n")}</pre>
        </div>
        <Toggle
          label="Turn on Prompt mode and editing by voice"
          hint="Only the text goes to Google, never your voice, and only when you press one of the two keys below."
          checked={on}
          disabled={pending}
          onChange={(value) =>
            value && !settings.cloud_agreed.prompts
              ? setAsking(true)
              : void save({ prompt_mode: value })
          }
        />
      </section>
      <section className="settings-section">
        <h2>Two more keys</h2>
        <p className="muted">
          Press once and talk. Press again when you're done.
        </p>
        {keys(!on)}
      </section>
      {gemini && (
        <section className="settings-section">
          <h2>Your Gemini key</h2>
          <KeyField provider={gemini} onSaved={setCloud} />
          <Field
            label="Model"
            hint="If Google retires it, the newest Flash model is used."
          >
            <select
              value={settings.cloud_models.prompts ?? gemini.models[0]}
              disabled={pending}
              onChange={(event) =>
                void save({
                  cloud_models: {
                    ...settings.cloud_models,
                    prompts: event.target.value,
                  },
                })
              }
            >
              {models.map((model) => (
                <option key={model}>{model}</option>
              ))}
            </select>
          </Field>
          {gemini.hasKey && (
            <>
              <h3>Used today</h3>
              <UsageMeter meter={gemini.meter} name="Gemini" />
              <DailyLimit provider={gemini} />
            </>
          )}
        </section>
      )}
      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title="Send text to Google's Gemini?"
        description="When you press the Prompt mode key, the words you said go to Gemini. When you press the editing key, the text you selected goes along too."
      >
        <ul className="agree">
          <li>
            <Check size={16} />
            Your voice itself is never sent for this.
          </li>
          <li>
            <Check size={16} />
            On Google's free plan, Google may use what you send to improve its
            products. So keep passwords and private text out of a selection.
          </li>
          <li>
            <Check size={16} />
            If Gemini doesn't answer, your own words are pasted instead.
          </li>
        </ul>
        <div className="button-row">
          <Button onClick={() => setAsking(false)}>Not now</Button>
          <Button
            tone="primary"
            disabled={pending}
            onClick={async () => {
              if (
                await save({
                  prompt_mode: true,
                  cloud_agreed: { ...settings.cloud_agreed, prompts: true },
                })
              )
                setAsking(false);
            }}
          >
            Turn it on
          </Button>
        </div>
      </Modal>
    </>
  );
}
