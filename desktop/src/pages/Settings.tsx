import { useEffect, useState, useRef } from "react";
import { Save } from "lucide-react";
import { notify, useApp } from "../store";
import type { Settings } from "../types";
import { Button, Field, Toggle, useAction } from "../components/ui";
import { AppearanceSettings } from "../components/AppearanceSettings";
import { version as appVersion } from "../../package.json";
import { Updates } from "../components/Updates";
import { ModelLibrary } from "../components/ModelLibrary";
import { useUnsavedChanges } from "../lib/updates";

export function SettingsPage() {
  const saved = useApp((s) => s.settings)!,
    planner = useApp((s) => s.planner),
    runtime = useApp((s) => s.runtime);
  const action = useAction();
  const baseline = useRef(saved);
  const [form, setForm] = useState<Settings>(() => structuredClone(saved)),
    [dictionary, setDictionary] = useState(() =>
      Object.entries(saved.replacements)
        .map(([from, to]) => `${from}=${to}`)
        .join("\n"),
    ),
    [zone, setZone] = useState(planner?.preferences.timezone ?? "Asia/Kolkata");
  useUnsavedChanges(
    JSON.stringify(form) !== JSON.stringify(baseline.current) ||
      dictionary !==
        Object.entries(baseline.current.replacements)
          .map(([from, to]) => `${from}=${to}`)
          .join("\n") ||
      zone !== (planner?.preferences.timezone ?? "Asia/Kolkata"),
    "settings changes",
  );
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));
  useEffect(() => {
    // Model selection is applied immediately by the library; keep unrelated
    // unsaved settings while adopting the authoritative speech choice.
    const speech = { selected_model_id: saved.selected_model_id, backend: saved.backend, model: saved.model, streaming_model: saved.streaming_model };
    baseline.current = { ...baseline.current, ...speech };
    setForm((draft) => ({ ...draft, ...speech }));
  }, [saved.selected_model_id, saved.backend, saved.model, saved.streaming_model]);
  const select = <K extends keyof Settings>(
    key: K,
    label: string,
    options: [string, string][],
  ) => (
    <Field label={label}>
      <select
        value={String(form[key])}
        onChange={(e) => set(key, e.target.value as Settings[K])}
      >
        {options.map(([value, text]) => (
          <option value={value} key={value}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
  async function save() {
    const replacements: Record<string, string> = {};
    for (const line of dictionary.split("\n").filter((line) => line.trim())) {
      const split = line.indexOf("=");
      if (split < 1 || !line.slice(split + 1).trim()) {
        notify("Use source=replacement on each dictionary line.");
        return;
      }
      replacements[line.slice(0, split).trim()] = line.slice(split + 1).trim();
    }
    if (
      planner &&
      zone !== planner.preferences.timezone &&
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
    if (await action.run("settings.save", { settings: patch })) {
      baseline.current = structuredClone(draft);
      setForm(structuredClone(draft));
      notify(
        "Settings queued. They apply after any current recording finishes.",
      );
    }
  }
  return (
    <section>
      <header className="page-heading">
        <h1>Settings</h1>
        <Button
          tone="primary"
          disabled={action.pending}
          onClick={() => void save()}
        >
          <Save size={16} />
          Save settings
        </Button>
      </header>
      <fieldset
        className="settings-sections"
        aria-label="Settings preferences"
        disabled={action.pending}
        style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
      >
        <AppearanceSettings />
        <section className="settings-section">
          <h2>Recording</h2>
          <div className="button-row">
            <Button
              disabled={action.pending || runtime?.working}
              onClick={() => void action.run("sound.preview", { cue: "start" })}
            >
              Preview start click
            </Button>
            <Button
              disabled={action.pending || runtime?.working}
              onClick={() => void action.run("sound.preview", { cue: "stop" })}
            >
              Preview release click
            </Button>
          </div>
          <div className="form-grid">
            {select("hotkey", "Recording key", [
              ["right_ctrl", "Right Ctrl"],
              ["left_ctrl", "Left Ctrl"],
              ["right_alt", "Right Alt"],
              ["left_alt", "Left Alt"],
              ["f8", "F8"],
              ["f9", "F9"],
            ])}
            {select("recording_mode", "Recording mode", [
              ["ptt", "Hold to talk"],
              ["toggle", "Press to start / stop"],
            ])}
          </div>
          <Field
            label="Microphone"
            hint="Leave blank to use your Windows default input."
          >
            <input
              value={form.microphone}
              onChange={(e) => set("microphone", e.target.value)}
            />
          </Field>
          <Toggle
            label="Play recording sounds"
            checked={form.sound_feedback}
            onChange={(value) => set("sound_feedback", value)}
          />
          <Toggle
            label="Prepare model when VoicePrompt opens"
            checked={form.preload_model}
            onChange={(value) => set("preload_model", value)}
          />
          <Field
            label="Free model memory when idle"
            hint="Gives the speech model's RAM back to Windows. Your next recording starts at once and finishes after the model reloads."
          >
            <select
              value={String(form.idle_unload_minutes)}
              onChange={(e) => set("idle_unload_minutes", Number(e.target.value))}
            >
              <option value="5">After 5 minutes</option>
              <option value="15">After 15 minutes</option>
              <option value="30">After 30 minutes</option>
              <option value="60">After 1 hour</option>
              <option value="0">Never</option>
            </select>
          </Field>
          <Toggle
            label="Start after Windows sign-in"
            checked={form.startup_on_boot}
            onChange={(value) => set("startup_on_boot", value)}
          />
          <Toggle
            label="Paste completed text automatically"
            checked={form.paste_injection}
            onChange={(value) => set("paste_injection", value)}
          />
          <Toggle
            label="Restore clipboard after automatic paste"
            hint="Restores after an observed destination read. If that cannot be confirmed, use Restore previous clipboard."
            checked={form.preserve_clipboard}
            onChange={(value) => set("preserve_clipboard", value)}
          />
        </section>
        <ModelLibrary />
        <section className="settings-section">
          <h2>Speech preferences</h2>
          <p className="muted">Choose and prepare your recognition model in the library above.</p>
          <details>
            <summary>Advanced speech settings</summary>
            <div className="form-grid">
              <Field label="Whisper model">
                <input
                  value={form.model}
                  readOnly={form.selected_model_id !== "legacy"}
                  onChange={(e) => set("model", e.target.value)}
                />
              </Field>
              <Field label="Whisper language">
                <input
                  value={form.language}
                  onChange={(e) => set("language", e.target.value)}
                />
              </Field>
              {form.backend === "moonshine" && <p className="muted">Moonshine {saved.streaming_model}. Choose a different model in the library.</p>}
              {select("nemotron_device", "Nemotron and Cohere device", [
                ["vulkan", "Graphics (Vulkan)"],
                ["cpu", "CPU"],
              ])}
              {select("device", "Whisper device", [
                ["cpu", "CPU"],
                ["cuda", "CUDA"],
                ["auto", "Automatic"],
              ])}
              {select("compute_type", "Compute type", [
                ["int8", "INT8"],
                ["float16", "Float16"],
                ["float32", "Float32"],
                ["int8_float16", "INT8 / Float16"],
                ["auto", "Automatic"],
              ])}
              {select("capture_mode", "Capture host", [
                ["auto", "Automatic"],
                ["wasapi", "WASAPI"],
                ["mme", "MME"],
              ])}
              <Field label="CPU threads (Whisper, Parakeet, Cohere)">
                <input
                  type="number"
                  min="1"
                  max="12"
                  disabled={!["whisper", "parakeet", "cohere"].includes(form.backend)}
                  value={form.cpu_threads}
                  onChange={(e) => set("cpu_threads", Number(e.target.value))}
                />
              </Field>
              <Field label="Beam size">
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={form.beam_size}
                  onChange={(e) => set("beam_size", Number(e.target.value))}
                />
              </Field>
            </div>
            <Toggle
              label="Filter silence during recognition"
              checked={form.vad_filter}
              onChange={(value) => set("vad_filter", value)}
            />
            {form.backend === "whisper" && (
              <Toggle
                label="Process phrases while speaking (preview)"
                hint="Optional local optimization. Keep off unless it improves speed and accuracy on this computer."
                checked={form.whisper_phrase_decoding}
                onChange={(value) => set("whisper_phrase_decoding", value)}
              />
            )}
            <Toggle
              label="RNNoise suppression"
              checked={form.noise_suppression}
              onChange={(value) => set("noise_suppression", value)}
            />
            <p className="muted">
              Moonshine, Parakeet, Nemotron, and Cohere use English recognition.
              Existing downloaded models are preserved.
            </p>
          </details>
        </section>
        <section className="settings-section">
          <h2>History and dictionary</h2>
          <Field
            label="Saved transcripts"
            hint="0 disables future history. Existing transcripts can be cleared on History."
          >
            <input
              type="number"
              min="0"
              max="500"
              value={form.max_history}
              onChange={(e) => set("max_history", Number(e.target.value))}
            />
          </Field>
          <Field
            label="Custom dictionary"
            hint="One source=replacement pair per line. Names and terminology stay on this device."
          >
            <textarea
              className="dictionary-input"
              rows={6}
              value={dictionary}
              onChange={(e) => setDictionary(e.target.value)}
              spellCheck={false}
            />
          </Field>
        </section>
        <section className="settings-section">
          <h2>Alarms and reminders</h2>
          {planner && (
            <>
              <Field label="Time zone">
                <input
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  placeholder="Asia/Kolkata"
                />
              </Field>
              <Toggle
                label="Play reminder sounds"
                checked={planner.preferences.reminder_sound}
                disabled={action.pending}
                onChange={(value) =>
                  void action.run("planner.preferences", {
                    reminder_sound: value,
                  })
                }
              />
              <p className="muted">
                During dictation, the island shows a quiet badge. Reminder
                sounds wait until your recording and paste are finished.
              </p>
            </>
          )}
        </section>
        <section className="settings-section">
          <h2>VoicePrompt</h2>
          {runtime?.credentialWarning && (
            <div className="notice warning" role="status">
              <p>{runtime?.credentialWarning}</p>
              <Button
                disabled={action.pending}
                onClick={() => void action.run("privacy.retire_credentials")}
              >
                Retry old credential removal
              </Button>
            </div>
          )}
          <p className="muted">
            Version {appVersion} · local Windows voice typing and daily focus
            tools
          </p>
          <div className="button-row">
            <Button
              onClick={async () => {
                useApp.setState({ page: "Dictation" });
                if (await action.run("settings.save", {
                  settings: { onboarding_completed: false },
                })) window.dispatchEvent(new Event("voiceprompt:setup"));
              }}
            >
              Run setup again
            </Button>
          </div>
        </section>
        <Updates />
      </fieldset>
      <div className="settings-save-footer">
        <Button
          tone="primary"
          disabled={action.pending}
          onClick={() => void save()}
        >
          <Save size={16} />
          Save settings
        </Button>
      </div>
    </section>
  );
}
