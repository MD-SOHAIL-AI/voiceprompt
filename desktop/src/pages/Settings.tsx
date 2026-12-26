import { useEffect, useRef, useState, type ReactNode } from "react";
import { Play, Plus, Save, Trash2 } from "lucide-react";
import { notify, settingsTabs, useApp, type SettingsTab } from "../store";
import type { Settings } from "../types";
import {
  Button,
  Field,
  KeyCap,
  Mark,
  Toggle,
  useAction,
} from "../components/ui";
import { AppearanceSettings } from "../components/AppearanceSettings";
import { version as appVersion } from "../../package.json";
import { Updates } from "../components/Updates";
import { ModelLibrary } from "../components/ModelLibrary";
import { useUnsavedChanges } from "../lib/updates";
import { useMicrophones } from "./Dictation";

type Pair = { id: number; from: string; to: string };
let pairId = 0;
const toPairs = (replacements: Record<string, string>): Pair[] =>
  Object.entries(replacements).map(([from, to]) => ({
    id: ++pairId,
    from,
    to,
  }));
const filled = (pairs: Pair[]) =>
  pairs
    .filter((pair) => pair.from.trim() || pair.to.trim())
    .map((pair) => [pair.from.trim(), pair.to.trim()]);

/** The engine canonicalises some values; compare only what this page edits. */
const speechKeys = [
  "selected_model_id",
  "backend",
  "model",
  "streaming_model",
] as const;

export function SettingsPage() {
  const saved = useApp((s) => s.settings)!,
    zoneSaved = useApp((s) => s.planner?.preferences.timezone),
    hasPlanner = useApp((s) => !!s.planner),
    reminderSound = useApp(
      (s) => s.planner?.preferences.reminder_sound ?? false,
    ),
    working = useApp((s) => s.runtime?.working ?? false),
    credentialWarning = useApp((s) => s.runtime?.credentialWarning),
    tab = useApp((s) => s.settingsTab);
  const setTab = (settingsTab: SettingsTab) => useApp.setState({ settingsTab });
  const action = useAction();
  const baseline = useRef(saved);
  const [form, setForm] = useState<Settings>(() => structuredClone(saved)),
    [pairs, setPairs] = useState<Pair[]>(() => toPairs(saved.replacements)),
    [zone, setZone] = useState(zoneSaved ?? "Asia/Kolkata");
  const dirty =
    JSON.stringify(form) !== JSON.stringify(baseline.current) ||
    JSON.stringify(filled(pairs)) !==
      JSON.stringify(Object.entries(baseline.current.replacements)) ||
    zone !== (zoneSaved ?? "Asia/Kolkata");
  useUnsavedChanges(dirty, "settings changes");
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));
  useEffect(() => {
    // Model selection is applied immediately by the library; keep unrelated
    // unsaved settings while adopting the authoritative speech choice.
    const speech = Object.fromEntries(
      speechKeys.map((key) => [key, saved[key]]),
    );
    baseline.current = { ...baseline.current, ...speech };
    setForm((draft) => ({ ...draft, ...speech }));
  }, [
    saved.selected_model_id,
    saved.backend,
    saved.model,
    saved.streaming_model,
  ]);
  const select = <K extends keyof Settings>(
    key: K,
    label: string,
    options: [string, string][],
    hint?: string,
  ) => (
    <Field label={label} hint={hint}>
      <select
        value={String(form[key])}
        onChange={(e) =>
          set(
            key,
            (typeof form[key] === "number"
              ? Number(e.target.value)
              : e.target.value) as Settings[K],
          )
        }
      >
        {options.map(([value, text]) => (
          <option value={value} key={value}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
  const toggle = (
    key: {
      [K in keyof Settings]: Settings[K] extends boolean ? K : never;
    }[keyof Settings],
    label: string,
    hint?: string,
  ) => (
    <Toggle
      label={label}
      hint={hint}
      checked={form[key]}
      onChange={(value) => set(key, value)}
    />
  );
  const number = (key: "cpu_threads" | "beam_size", max: number) => (
    <input
      type="number"
      min="1"
      max={max}
      value={form[key]}
      onChange={(e) => set(key, Number(e.target.value))}
    />
  );
  function discard() {
    setForm(structuredClone(baseline.current));
    setPairs(toPairs(baseline.current.replacements));
    setZone(zoneSaved ?? "Asia/Kolkata");
  }
  async function save() {
    const entries = filled(pairs);
    if (entries.some(([from, to]) => !from || !to)) {
      setTab("Text");
      notify("Fill in both sides of each dictionary entry.");
      return;
    }
    const replacements = Object.fromEntries(entries);
    if (Object.keys(replacements).length !== entries.length) {
      setTab("Text");
      notify("The dictionary has the same spoken words twice.");
      return;
    }
    if (
      hasPlanner &&
      zone !== zoneSaved &&
      !(await action.run("planner.preferences", { timezone: zone }))
    )
      return;
    const draft = { ...form, replacements };
    const patch = Object.fromEntries(
      Object.entries(draft).filter(
        ([key, value]) =>
          JSON.stringify(value) !==
          JSON.stringify(baseline.current[key as keyof Settings]),
      ),
    );
    if (
      !Object.keys(patch).length ||
      (await action.run("settings.save", { settings: patch }))
    ) {
      baseline.current = structuredClone(draft);
      setForm(structuredClone(draft));
      setPairs(toPairs(replacements));
      notify(
        working
          ? "Saved. It applies when this recording is done."
          : "Settings saved.",
      );
    }
  }
  const panels: Record<SettingsTab, () => ReactNode> = {
    Voice: () => (
      <>
        <Group title="Recording key">
          <div className="form-grid">
            {select("hotkey", "Key", [
              ["right_ctrl", "Right Ctrl"],
              ["left_ctrl", "Left Ctrl"],
              ["right_alt", "Right Alt"],
              ["left_alt", "Left Alt"],
              ["f8", "F8"],
              ["f9", "F9"],
            ])}
            {select("recording_mode", "How it works", [
              ["ptt", "Hold to talk"],
              ["toggle", "Press to start, press to stop"],
            ])}
          </div>
          <p className="muted">
            <KeyCap>Esc</KeyCap> cancels a recording, and nothing is pasted.
          </p>
        </Group>
        <Group title="Microphone">
          <MicrophoneField
            value={form.microphone}
            onChange={(value) => set("microphone", value)}
          />
          {toggle(
            "noise_suppression",
            "Reduce background noise",
            "Helps with fans and traffic. Uses a little more processor.",
          )}
        </Group>
        <Group title="When you finish speaking">
          {toggle("paste_injection", "Paste the text automatically")}
          {toggle(
            "preserve_clipboard",
            "Put my clipboard back after pasting",
            "It returns once the other app has read the text. If that can't be confirmed, use Restore previous clipboard.",
          )}
        </Group>
        <Group title="Sounds">
          {toggle(
            "sound_feedback",
            "Play a click when recording starts and ends",
          )}
          <div className="button-row">
            {(
              [
                ["start", "Start sound"],
                ["stop", "Finish sound"],
              ] as const
            ).map(([cue, name]) => (
              <Button
                key={cue}
                disabled={action.pending || working}
                onClick={() => void action.run("sound.preview", { cue })}
              >
                <Play size={14} fill="currentColor" />
                {name}
              </Button>
            ))}
          </div>
        </Group>
      </>
    ),
    Models: () => (
      <>
        <ModelLibrary />
        <Group title="Memory">
          {toggle(
            "preload_model",
            "Load the model when VoicePrompt opens",
            "Your first recording is faster, and the model uses memory from the start.",
          )}
          {select(
            "idle_unload_minutes",
            "Free the model's memory when idle",
            [
              ["5", "After 5 minutes"],
              ["15", "After 15 minutes"],
              ["30", "After 30 minutes"],
              ["60", "After 1 hour"],
              ["0", "Never"],
            ],
            "Your next recording still starts at once. It finishes after the model reloads.",
          )}
        </Group>
        <details className="settings-section">
          <summary>Advanced speech settings</summary>
          <div className="form-grid">
            {select("nemotron_device", "Nemotron and Cohere run on", [
              ["vulkan", "Graphics (Vulkan)"],
              ["cpu", "Processor (CPU)"],
            ])}
            {select("device", "Whisper runs on", [
              ["cpu", "Processor (CPU)"],
              ["cuda", "NVIDIA graphics (CUDA)"],
              ["auto", "Automatic"],
            ])}
            <Field label="Whisper language" hint="For example en, hi or ta.">
              <input
                value={form.language}
                disabled={form.backend !== "whisper"}
                onChange={(e) => set("language", e.target.value)}
              />
            </Field>
            <Field label="Whisper model">
              <input
                value={form.model}
                readOnly={form.selected_model_id !== "legacy"}
                onChange={(e) => set("model", e.target.value)}
              />
            </Field>
            {select("compute_type", "Whisper precision", [
              ["int8", "INT8"],
              ["float16", "Float16"],
              ["float32", "Float32"],
              ["int8_float16", "INT8 / Float16"],
              ["auto", "Automatic"],
            ])}
            <Field label="Whisper beam size">{number("beam_size", 10)}</Field>
            <Field label="CPU threads (Whisper, Parakeet, Cohere)">
              {number("cpu_threads", 12)}
            </Field>
            {select("capture_mode", "Windows audio system", [
              ["auto", "Automatic"],
              ["wasapi", "WASAPI"],
              ["mme", "MME"],
            ])}
          </div>
          {toggle("vad_filter", "Skip silence (Whisper)")}
          {form.backend === "whisper" &&
            toggle(
              "whisper_phrase_decoding",
              "Process phrases while speaking (preview)",
              "Keep this off unless it is faster and as accurate on this computer.",
            )}
          <p className="muted">
            Moonshine, Parakeet, Nemotron and Cohere recognize English only.
          </p>
        </details>
      </>
    ),
    Text: () => (
      <>
        <Group
          title="Your dictionary"
          hint="Fix names and terms the model gets wrong. Stays on this computer."
        >
          <div className="pairs">
            <div className="pairs-head" aria-hidden="true">
              <span>When it hears</span>
              <span>Write</span>
            </div>
            {pairs.map((pair, index) => (
              <div className="pair" key={pair.id}>
                {(["from", "to"] as const).map((side) => (
                  <input
                    key={side}
                    aria-label={`${side === "from" ? "Spoken words" : "Written as"}, entry ${index + 1}`}
                    maxLength={240}
                    spellCheck={false}
                    value={pair[side]}
                    onChange={(e) =>
                      setPairs((all) =>
                        all.map((item) =>
                          item.id === pair.id
                            ? { ...item, [side]: e.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                ))}
                <Button
                  tone="ghost"
                  aria-label={`Remove ${pair.from || "entry"}`}
                  onClick={() =>
                    setPairs((all) => all.filter((item) => item.id !== pair.id))
                  }
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            ))}
            <Button
              onClick={() =>
                setPairs((all) => [...all, { id: ++pairId, from: "", to: "" }])
              }
            >
              <Plus size={15} />
              Add word
            </Button>
          </div>
        </Group>
        <Group title="Clean up as I speak">
          {toggle(
            "remove_fillers",
            'Leave out "um", "uh" and "hmm"',
            "English only.",
          )}
          {toggle(
            "spoken_line_breaks",
            'Say "new line" or "new paragraph" to break the text',
            "These words then always become a break, even inside a sentence.",
          )}
        </Group>
        <Group title="History">
          <Field
            label="Transcripts to keep"
            hint="0 stops saving new ones. Clear old ones on the History page."
          >
            <input
              type="number"
              min="0"
              max="500"
              value={form.max_history}
              onChange={(e) => set("max_history", Number(e.target.value))}
            />
          </Field>
        </Group>
      </>
    ),
    Look: () => <AppearanceSettings />,
    Reminders: () =>
      hasPlanner ? (
        <Group title="Alarms, tasks and contests">
          <Field label="Time zone" hint="For example Asia/Kolkata.">
            <input value={zone} onChange={(e) => setZone(e.target.value)} />
          </Field>
          <Toggle
            label="Play reminder sounds"
            hint="They wait until your recording and paste are finished."
            checked={reminderSound}
            disabled={action.pending}
            onChange={(value) =>
              void action.run("planner.preferences", { reminder_sound: value })
            }
          />
        </Group>
      ) : (
        <p className="notice warning">
          Reminders are unavailable. Your saved data has been kept.
        </p>
      ),
    App: () => (
      <>
        <section className="about">
          <Mark size={52} />
          <div>
            <h2>VoicePrompt</h2>
            <p className="muted">
              Version {appVersion}. Speech and text stay on this computer.
            </p>
          </div>
          <Button
            disabled={action.pending}
            onClick={async () => {
              if (
                await action.run("settings.save", {
                  settings: { onboarding_completed: false },
                })
              )
                window.dispatchEvent(new Event("voiceprompt:setup"));
            }}
          >
            Run setup again
          </Button>
        </section>
        <Updates />
        <Group title="Windows">
          {toggle(
            "startup_on_boot",
            "Open VoicePrompt when I sign in to Windows",
          )}
          {credentialWarning && (
            <div className="notice warning" role="status">
              <p>{credentialWarning}</p>
              <Button
                disabled={action.pending}
                onClick={() => void action.run("privacy.retire_credentials")}
              >
                Retry old credential removal
              </Button>
            </div>
          )}
        </Group>
      </>
    ),
  };
  return (
    <section className="settings">
      <header className="page-heading">
        <h1>Settings</h1>
      </header>
      <div className="settings-tabs" role="tablist" aria-label="Settings">
        {settingsTabs.map((name, index) => (
          <button
            key={name}
            id={`settings-${name}`}
            role="tab"
            aria-selected={tab === name}
            aria-controls="settings-panel"
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={(event) => {
              const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
              if (!step) return;
              event.preventDefault();
              const next =
                settingsTabs[
                  (index + step + settingsTabs.length) % settingsTabs.length
                ];
              setTab(next);
              document.getElementById(`settings-${next}`)?.focus();
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <fieldset
        key={tab}
        id="settings-panel"
        role="tabpanel"
        className="settings-panel"
        aria-labelledby={`settings-${tab}`}
        disabled={action.pending}
      >
        {panels[tab]()}
      </fieldset>
      {dirty && (
        <div className="save-bar" role="region" aria-label="Unsaved changes">
          <span>Unsaved changes</span>
          <Button tone="ghost" disabled={action.pending} onClick={discard}>
            Discard
          </Button>
          <Button
            tone="primary"
            disabled={action.pending}
            onClick={() => void save()}
          >
            <Save size={16} />
            Save settings
          </Button>
        </div>
      )}
    </section>
  );
}

export function Group({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="settings-section">
      <h2>{title}</h2>
      {hint && <p className="muted">{hint}</p>}
      {children}
    </section>
  );
}

function MicrophoneField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const names = useMicrophones(value);
  return (
    <Field label="Microphone">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Windows default microphone</option>
        {names.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </Field>
  );
}
