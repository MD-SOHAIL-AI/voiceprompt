import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AppWindow,
  AudioLines,
  Bell,
  BookA,
  MessageSquareCode,
  Mic,
  Palette,
  Play,
  Plus,
  Save,
  Trash2,
  Zap,
} from "lucide-react";
import { notify, settingsTabs, useApp, type SettingsTab } from "../store";
import type { AppKind, Settings, SoundPack, WritingStyle } from "../types";
import {
  Button,
  Field,
  KeyCap,
  Mark,
  Toggle,
  useAction,
} from "../components/ui";
import { Backup } from "../components/Backup";
import { HotkeyField } from "../components/HotkeyField";
import { AppearanceSettings } from "../components/AppearanceSettings";
import { version as appVersion } from "../../package.json";
import { Updates } from "../components/Updates";
import { DeviceCompare } from "../components/DeviceCompare";
import { ModelLibrary } from "../components/ModelLibrary";
import { useUnsavedChanges } from "../lib/updates";
import { PromptMode, VoiceChoice } from "../components/Cloud";
import { useMicrophones } from "./Home";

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
  // Keys are kept as soon as they are pressed.
  "hotkey",
  "repaste_hotkey",
  "undo_hotkey",
  "prompt_hotkey",
  "edit_hotkey",
  "sound_pack",
  "speech_source",
  "cloud_provider",
  "cloud_language",
  "tanglish_style",
  "azure_resource",
  "cloud_agreed",
  "cloud_models",
  "cloud_limits",
  "prompt_mode",
] as const;

const appKinds: Record<AppKind, { name: string; hint: string }> = {
  code: { name: "Code tools", hint: "VS Code, Cursor, terminals" },
  chat: { name: "Chat", hint: "WhatsApp, Slack, Discord, Teams" },
  email: { name: "Email", hint: "Outlook, Thunderbird, Gmail" },
  other: { name: "Everything else", hint: "Browsers, notes, documents" },
};
const styleNames: [WritingStyle, string][] = [
  ["as_said", "As I said it"],
  ["relaxed", "Relaxed, no final full stop"],
  ["one_line", "One line, no final full stop"],
  ["polished", "Full sentences"],
];
const sayings = [
  "Add a task, send the report tomorrow at 5 pm",
  "Start a 25 minute timer",
  "Set an alarm for 7 30 am",
  "Pause the timer",
  "Open history",
];
const soundPacks: { id: SoundPack; name: string; hint: string }[] = [
  { id: "classic", name: "Classic", hint: "A soft click" },
  { id: "glass", name: "Glass", hint: "Thin and clear" },
  { id: "marimba", name: "Marimba", hint: "Warm wood" },
  { id: "tape", name: "Tape", hint: "Old buttons" },
  { id: "arcade", name: "Arcade", hint: "Tiny square waves" },
  { id: "space", name: "Space", hint: "Slow and wide" },
];
const tabIcons: Record<SettingsTab, typeof Mic> = {
  Voice: Mic,
  Models: AudioLines,
  Text: BookA,
  "Prompt mode": MessageSquareCode,
  Shortcuts: Zap,
  Look: Palette,
  Reminders: Bell,
  App: AppWindow,
};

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
  const next = useRef<ReturnType<typeof setTimeout>>(undefined);
  const baseline = useRef(saved);
  const [form, setForm] = useState<Settings>(() => structuredClone(saved)),
    [pairs, setPairs] = useState<Pair[]>(() => toPairs(saved.replacements)),
    [snippets, setSnippets] = useState<Pair[]>(() => toPairs(saved.snippets)),
    [zone, setZone] = useState(zoneSaved ?? "Asia/Kolkata");
  const dirty =
    JSON.stringify(form) !== JSON.stringify(baseline.current) ||
    JSON.stringify(filled(pairs)) !==
      JSON.stringify(Object.entries(baseline.current.replacements)) ||
    JSON.stringify(filled(snippets)) !==
      JSON.stringify(Object.entries(baseline.current.snippets)) ||
    zone !== (zoneSaved ?? "Asia/Kolkata");
  useUnsavedChanges(dirty, "settings changes");
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));
  // These are kept the moment they change, by the model list and the keys.
  // Unsaved changes to everything else stay as they are.
  const immediate = JSON.stringify(speechKeys.map((key) => saved[key]));
  useEffect(() => {
    const speech = Object.fromEntries(
      speechKeys.map((key) => [key, saved[key]]),
    );
    baseline.current = { ...baseline.current, ...speech };
    setForm((draft) => ({ ...draft, ...speech }));
  }, [immediate]);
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
    setSnippets(toPairs(baseline.current.snippets));
    setZone(zoneSaved ?? "Asia/Kolkata");
  }
  /** Pairs as an object, or nothing when one still needs attention. */
  function collect(list: Pair[], tab: SettingsTab, what: string) {
    const entries = filled(list);
    const result = Object.fromEntries(entries);
    const unfinished = entries.some(([from, to]) => !from || !to),
      heard = entries.map(([from]) => from.toLowerCase());
    if (!unfinished && new Set(heard).size === heard.length) return result;
    setTab(tab);
    notify(
      unfinished
        ? `Fill in both sides of each ${what}.`
        : `Two entries listen for the same words. Change one ${what}.`,
    );
  }
  async function save() {
    const replacements = collect(pairs, "Text", "dictionary entry"),
      phrases = collect(snippets, "Shortcuts", "voice shortcut");
    if (!replacements || !phrases) return;
    if (
      hasPlanner &&
      zone !== zoneSaved &&
      !(await action.run("planner.preferences", { timezone: zone }))
    )
      return;
    const draft = { ...form, replacements, snippets: phrases };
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
      setSnippets(toPairs(phrases));
      notify(
        working
          ? "Saved. It applies when this recording is done."
          : "Settings saved.",
      );
    }
  }
  /** The start and the end, then what landing sounds like. */
  const hear = (pack: SoundPack) => {
    void action.run("sound.preview", { cue: "start", pack });
    clearTimeout(next.current);
    next.current = setTimeout(
      () => void action.run("sound.preview", { cue: "win", pack }),
      450,
    );
  };
  const localModels = () => (
    <>
      {["nemotron", "cohere", "compact"].includes(saved.backend) && (
        <Group
          title="Processor or graphics"
          hint="Graphics is usually faster. VoicePrompt checks that yours writes the right words, and uses the processor if it doesn't."
        >
          {select("nemotron_device", "The model runs on", [
            ["vulkan", "Graphics (Vulkan)"],
            ["cpu", "Processor (CPU)"],
          ])}
          <DeviceCompare />
        </Group>
      )}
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
          <Field label="CPU threads (not Nemotron or Moonshine)">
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
          Every engine except Whisper recognizes English only.
        </p>
      </details>
    </>
  );
  const panels: Record<SettingsTab, () => ReactNode> = {
    Voice: () => (
      <>
        <Group
          title="Your keys"
          hint="Click a box and press the keys you want. They work in every app."
        >
          <div className="hotkeys">
            <HotkeyField role="hotkey" label="Talk" value={saved.hotkey} />
            <HotkeyField
              role="repaste_hotkey"
              label="Paste my last text again"
              hint="Where your cursor is now"
              value={saved.repaste_hotkey}
            />
            <HotkeyField
              role="undo_hotkey"
              label="Take back the last dictation"
              hint="Only if you haven't typed since"
              value={saved.undo_hotkey}
            />
          </div>
          {select("recording_mode", "How the talk key works", [
            ["ptt", "Hold to talk"],
            ["toggle", "Press to start, press to stop"],
          ])}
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
          {toggle("sound_feedback", "Play sounds while I dictate")}
          <fieldset className="sound-packs" disabled={!form.sound_feedback}>
            <legend className="sr-only">Set of sounds</legend>
            {soundPacks.map(({ id, name, hint }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="sound-pack"
                  checked={saved.sound_pack === id}
                  onChange={async () => {
                    if (
                      await action.run("settings.save", {
                        settings: { sound_pack: id },
                      })
                    )
                      hear(id);
                  }}
                  onClick={() => saved.sound_pack === id && hear(id)}
                />
                <span>
                  <strong>
                    <Play size={13} fill="currentColor" />
                    {name}
                  </strong>
                  <small>{hint}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {form.sound_feedback &&
            toggle(
              "win_sounds",
              "A small sound when my words land",
              "And a bigger one for a record.",
            )}
        </Group>
      </>
    ),
    Models: () => (
      <>
        <VoiceChoice>
          <ModelLibrary />
        </VoiceChoice>
        {saved.speech_source === "local" && localModels()}
      </>
    ),
    "Prompt mode": () => (
      <PromptMode
        keys={(disabled) => (
          <div className="hotkeys">
            <HotkeyField
              role="prompt_hotkey"
              label="Talk in Prompt mode"
              hint="Pastes a clear prompt"
              value={saved.prompt_hotkey}
              disabled={disabled}
            />
            <HotkeyField
              role="edit_hotkey"
              label="Change the selected text"
              hint="Say “make this shorter” or “fix the grammar”"
              value={saved.edit_hotkey}
              disabled={disabled}
            />
          </div>
        )}
      />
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
    Shortcuts: () => (
      <>
        <Group
          title="Voice shortcuts"
          hint="Say a phrase on its own, and VoicePrompt types the saved text instead."
        >
          <div className="snippets">
            {snippets.map((snippet, index) => (
              <div className="snippet" key={snippet.id}>
                <input
                  aria-label={`When I say, shortcut ${index + 1}`}
                  placeholder="When I say"
                  maxLength={80}
                  value={snippet.from}
                  onChange={(e) =>
                    setSnippets((all) =>
                      all.map((item) =>
                        item.id === snippet.id
                          ? { ...item, from: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <textarea
                  aria-label={`Type this, shortcut ${index + 1}`}
                  placeholder="Type this"
                  rows={Math.min(6, snippet.to.split("\n").length + 1)}
                  maxLength={4000}
                  value={snippet.to}
                  onChange={(e) =>
                    setSnippets((all) =>
                      all.map((item) =>
                        item.id === snippet.id
                          ? { ...item, to: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <Button
                  tone="ghost"
                  aria-label={`Remove ${snippet.from || "shortcut"}`}
                  onClick={() =>
                    setSnippets((all) =>
                      all.filter((item) => item.id !== snippet.id),
                    )
                  }
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            ))}
            <Button
              disabled={snippets.length >= 100}
              onClick={() =>
                setSnippets((all) => [
                  ...all,
                  { id: ++pairId, from: "", to: "" },
                ])
              }
            >
              <Plus size={15} />
              Add shortcut
            </Button>
          </div>
        </Group>
        <Group
          title="Writing style"
          hint="Pick how your words look in each kind of app. You can always copy your exact words afterwards."
        >
          <div className="form-grid">
            {(Object.keys(appKinds) as AppKind[]).map((kind) => (
              <Field
                key={kind}
                label={appKinds[kind].name}
                hint={appKinds[kind].hint}
              >
                <select
                  value={form.writing_styles[kind]}
                  onChange={(e) =>
                    set("writing_styles", {
                      ...form.writing_styles,
                      [kind]: e.target.value as WritingStyle,
                    })
                  }
                >
                  {styleNames.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
        </Group>
        <Group
          title="Move to another computer"
          hint="A backup holds your voice shortcuts and dictionary in one file. It stays where you save it."
        >
          <Backup
            words={{
              shortcuts: Object.fromEntries(filled(snippets)),
              dictionary: Object.fromEntries(filled(pairs)),
            }}
            onChange={(words) => {
              setSnippets(toPairs(words.shortcuts));
              setPairs(toPairs(words.dictionary));
            }}
          />
        </Group>
        <Group
          title="Tell VoicePrompt what to do"
          hint="This works only while this window is in front, so it never gets mixed up with dictation."
        >
          <ul className="sayings">
            {sayings.map((words) => (
              <li key={words}>“{words}”</li>
            ))}
          </ul>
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
            <h2>VoicePrompt {appVersion.split(".", 2).join(".")}</h2>
            <p className="muted">
              Version {appVersion}.{" "}
              {saved.speech_source === "cloud" || saved.prompt_mode
                ? "Your history and settings stay on this computer."
                : "Speech and text stay on this computer."}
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
      <div className="settings-body">
        <div
          className="settings-tabs"
          role="tablist"
          aria-label="Settings"
          aria-orientation="vertical"
        >
          {settingsTabs.map((name, index) => {
            const Icon = tabIcons[name];
            return (
              <button
                key={name}
                id={`settings-${name}`}
                role="tab"
                aria-selected={tab === name}
                aria-controls="settings-panel"
                tabIndex={tab === name ? 0 : -1}
                onClick={() => setTab(name)}
                onKeyDown={(event) => {
                  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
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
                <Icon size={17} />
                {name}
              </button>
            );
          })}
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
      </div>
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
