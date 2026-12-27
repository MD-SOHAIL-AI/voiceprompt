import { useEffect, useState } from "react";
import { Check, Download, Mic } from "lucide-react";
import { act, native, request } from "../lib/backend";
import { useRuntime } from "../lib/runtime";
import { notify, useApp } from "../store";
import { Button, Keys, Mark, Modal, useAction } from "../components/ui";
import { HotkeyField } from "../components/HotkeyField";
import { MicrophonePicker } from "./Home";
import { CloudVoices, VoiceSource } from "../components/Cloud";
import { diskSize, type Library, type Model } from "../components/ModelLibrary";

const steps = ["Microphone", "Speech model", "First words"] as const;
/** Starting points; the full library stays in Settings. */
const suggestions: Record<string, string> = {
  "whisper-base-en": "Small and quick. A good first model.",
  "cohere-nano-q4": "The most accurate English in our tests.",
  "whisper-small": "Understands many languages.",
};

export function Onboarding() {
  const pending = useApp(
    (s) => !!s.settings && !!s.runtime && !s.settings.onboarding_completed,
  );
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("voiceprompt:setup", show);
    return () => window.removeEventListener("voiceprompt:setup", show);
  }, []);
  if (!pending) return null;
  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="Welcome to VoicePrompt"
      description="Speak anywhere on Windows and get text. Three quick steps."
      className="setup"
    >
      <SetupSteps close={() => setOpen(false)} />
    </Modal>
  );
}

function SetupSteps({ close }: { close: () => void }) {
  const action = useAction();
  const [step, setStep] = useState(0);
  const settings = useApp((s) => s.settings)!,
    latest = useApp((s) => s.runtime?.latestText ?? "");
  const ready = useRuntime("ready"),
    working = useRuntime("working"),
    status = useRuntime("status"),
    error = useRuntime("error"),
    detail = useRuntime("detail");
  const [source, setSource] = useState(settings.speech_source);
  const [checked, setChecked] = useState(false);
  const [before] = useState(latest);
  const [models, setModels] = useState<Model[]>([]);
  const [operation, setOperation] = useState<Library["operation"]>();
  useEffect(() => {
    if (step !== 1) return;
    let closed = false;
    const load = async () => {
      const library = await request<Library>("models.list").catch(() => null);
      if (closed || !library) return;
      setModels(
        library.models.filter(
          (m) => m.compatible && (suggestions[m.id] || m.installed),
        ),
      );
      setOperation(library.operation);
    };
    void load();
    const timer = setInterval(() => void load(), 1000);
    return () => {
      closed = true;
      clearInterval(timer);
    };
  }, [step]);
  const model = async (method: string, id: string) => {
    try {
      await act(method, { id });
    } catch {
      // The toast already explains the failure.
    }
  };
  const spoken = latest !== before && latest;
  const message = (error || detail).replace(/^\w*Error: /, "");
  return (
    <>
      <ol className="setup-steps" aria-label="Setup steps">
        {steps.map((name, i) => (
          <li
            key={name}
            aria-current={step === i ? "step" : undefined}
            className={i < step ? "done" : ""}
          >
            <button onClick={() => setStep(i)}>
              <i>{i < step ? <Check size={13} strokeWidth={3.5} /> : i + 1}</i>
              {name}
            </button>
          </li>
        ))}
      </ol>
      <div className="setup-body">
        {step === 0 && (
          <>
            <h3>Can VoicePrompt hear you?</h3>
            <p>
              Pick your microphone, press Check, and talk for three seconds.
            </p>
            <div className="button-row">
              <MicrophonePicker disabled={working || action.pending} />
              <Button
                disabled={working || action.pending}
                onClick={async () => {
                  if (await action.run("microphone.check")) setChecked(true);
                }}
              >
                <Mic size={16} />
                Check microphone
              </Button>
            </div>
            <p role="status" className={error ? "form-error" : "muted"}>
              {checked || error ? message : "No audio is saved."}
            </p>
          </>
        )}
        {step === 1 && (
          <>
            <h3>Who turns your voice into text?</h3>
            <VoiceSource value={source} onChange={setSource} />
            {source === "cloud" && <CloudVoices short />}
            <ul className="setup-models" hidden={source === "cloud"}>
              {models.map((item) => {
                const downloading =
                  operation?.id === item.id &&
                  operation.state === "downloading";
                const chosen =
                  item.selected && ready && settings.speech_source === "local";
                return (
                  <li key={item.id}>
                    <div>
                      <strong>{item.name}</strong>
                      <p>
                        {suggestions[item.id] ?? "Already on this computer."}{" "}
                        <span className="numeric">
                          {diskSize(item.downloadBytes)}
                        </span>
                      </p>
                      {downloading && (
                        <progress
                          aria-label={`Downloading ${item.name}`}
                          value={operation.completed ?? 0}
                          max={operation.total || 1}
                        />
                      )}
                    </div>
                    {chosen ? (
                      <span className="outcome good">
                        <Check size={15} strokeWidth={3} />
                        Ready
                      </span>
                    ) : item.installed ? (
                      <Button
                        tone="primary"
                        disabled={working || action.pending}
                        onClick={() => void model("models.select", item.id)}
                      >
                        {item.selected && status === "loading model"
                          ? "Loading…"
                          : "Use model"}
                      </Button>
                    ) : downloading ? (
                      <Button onClick={() => void act("models.cancel")}>
                        Cancel download
                      </Button>
                    ) : (
                      <Button
                        disabled={operation?.state === "downloading"}
                        onClick={() => void model("models.download", item.id)}
                      >
                        <Download size={15} />
                        Download
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
            {(working || error || operation?.state === "error") && (
              <p role="status" className={working ? "muted" : "form-error"}>
                {working ? detail : error ? message : operation?.error}
              </p>
            )}
            {source === "local" && (
              <Button
                tone="ghost"
                onClick={() => {
                  close();
                  useApp.setState({ page: "Settings", settingsTab: "Models" });
                }}
              >
                See every model
              </Button>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <h3>Say something</h3>
            <p>
              {settings.recording_mode === "ptt" ? "Hold " : "Press "}
              <Keys keys={settings.hotkey} down={status === "recording"} />
              {settings.recording_mode === "ptt"
                ? ", say a sentence, then let go."
                : ", say a sentence, then press it again."}
            </p>
            <div className="setup-try" role="status">
              {spoken ? (
                spoken
              ) : (
                <span className="muted">
                  <Mark size={22} busy={status === "transcribing"} />
                  {status === "recording"
                    ? "Listening…"
                    : status === "transcribing"
                      ? "Finishing…"
                      : ready
                        ? "Your words will appear here."
                        : "Load a speech model first."}
                </span>
              )}
            </div>
            <p className="muted">
              In other apps the text goes straight to your cursor.
            </p>
            <HotkeyField
              role="hotkey"
              label="Rather use another key?"
              value={settings.hotkey}
            />
          </>
        )}
      </div>
      <footer className="setup-foot">
        <Button
          tone="ghost"
          onClick={() => {
            close();
            void native("open_main");
          }}
        >
          Continue setup later
        </Button>
        {step < 2 ? (
          <Button
            tone="primary"
            disabled={step === 1 && !ready}
            onClick={() => setStep(step + 1)}
          >
            Next
          </Button>
        ) : (
          <Button
            tone="primary"
            disabled={!ready || action.pending}
            onClick={async () => {
              if (
                await action.run("settings.save", {
                  settings: { onboarding_completed: true },
                })
              ) {
                close();
                notify("You're set. Dictate in any app.");
              }
            }}
          >
            Finish setup
          </Button>
        )}
      </footer>
    </>
  );
}
