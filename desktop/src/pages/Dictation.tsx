import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Copy,
  History,
  Mic,
  RotateCcw,
  Square,
  X,
} from "lucide-react";
import { isPreview, native, navigate, request } from "../lib/backend";
import { engineName, hotkeyName, plural, wordCount } from "../lib/format";
import { isListening, useRuntime } from "../lib/runtime";
import { notify, useApp } from "../store";
import { statusLabels } from "../types";
import { Button, Clock, KeyCap, useAction } from "../components/ui";
import { VoiceWave } from "../components/VoiceWave";

const previewVoice = [
  0, 0.02, 0.05, 0.04, 0.1, 0.18, 0.3, 0.22, 0.12, 0.2, 0.42, 0.55, 0.3, 0.16,
  0.28, 0.6, 0.72, 0.4, 0.2, 0.34, 0.52, 0.8, 0.62, 0.3, 0.44, 0.7, 0.9, 0.66,
  0.38, 0.5, 0.78, 0.6,
];

export function DictationPage() {
  return (
    <section aria-labelledby="page-title" className="dictation">
      <h1 id="page-title" className="sr-only">
        Dictation
      </h1>
      <Stage />
      <div className="dictation-body">
        <Problem />
        <Transcript />
      </div>
    </section>
  );
}

function Elapsed() {
  const seconds = useApp((s) => Math.floor(s.runtime?.elapsedSeconds ?? 0));
  return (
    <p className="elapsed numeric">
      <strong>
        <Clock seconds={seconds} />
      </strong>
      <span>of 5:00</span>
    </p>
  );
}

/** The status word widens with your voice, so you can see you are heard. */
function StatusWord({ live, children }: { live: boolean; children: string }) {
  const word = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const node = word.current;
    if (!node) return;
    if (!live || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.style.fontStretch = "";
      return;
    }
    let level = 0,
      width = 100;
    return useApp.subscribe((state, before) => {
      if (state.meter === before.meter || document.hidden) return;
      const target = Math.pow(state.meter.at(-1) ?? 0, 0.6);
      level += (target - level) * (target > level ? 0.5 : 0.18);
      const next = Math.round(100 + 25 * level);
      if (next === width) return; // Too small to see, so not worth a layout.
      width = next;
      node.style.fontStretch = `${next}%`;
    });
  }, [live]);
  return (
    <p className="stage-word" ref={word} role="status">
      {children}
    </p>
  );
}

function Stage() {
  const action = useAction();
  const settings = useApp((s) => s.settings)!;
  const status = useRuntime("status"),
    recording = useApp((s) => !!s.runtime && isListening(s.runtime)),
    ready = useRuntime("ready"),
    working = useRuntime("working"),
    detail = useRuntime("detail"),
    failedAudio = useRuntime("failedAudio"),
    behind = useApp((s) => (s.runtime?.backlogSeconds ?? 0) >= 2),
    stalled = useApp(
      (s) =>
        !!s.runtime?.working &&
        (s.runtime.operationSeconds ?? 0) >= 5 &&
        (s.runtime.status === "starting" ||
          s.runtime.detail.startsWith("Cancelling")),
    );
  const key = <KeyCap down={recording}>{hotkeyName(settings.hotkey)}</KeyCap>;
  const holding = settings.recording_mode === "ptt";
  const none = settings.selected_model_id === "none";
  return (
    <div className={`stage ${recording ? "live" : ""} state-${status}`}>
      <div className="stage-top">
        <div>
          <StatusWord live={recording}>{statusLabels[status]}</StatusWord>
          <p className="stage-hint">
            {recording ? (
              <>
                {holding ? (
                  <>Release {key} to paste.</>
                ) : (
                  <>Press {key} to finish.</>
                )}{" "}
                <KeyCap>Esc</KeyCap> cancels.
                {behind && " Catching up, your words are being kept."}
              </>
            ) : working ? (
              detail
            ) : status === "error" ? (
              failedAudio ? (
                "Your last recording is safe. Retry it below."
              ) : (
                "Something stopped working. Details are below."
              )
            ) : none ? (
              "Download a speech model to start dictating."
            ) : !ready ? (
              "Load the speech model once, then dictate anywhere."
            ) : holding ? (
              <>Hold {key} in any app and speak. Release to paste.</>
            ) : (
              <>Press {key} in any app to start, and again to finish.</>
            )}
          </p>
        </div>
        {(recording || status === "transcribing") && <Elapsed />}
      </div>
      <VoiceWave
        mode={recording ? "live" : working ? "busy" : "idle"}
        sample={recording && isPreview() ? previewVoice : undefined}
      />
      <div className="stage-controls">
        <MicrophonePicker disabled={working || action.pending} />
        <div className="button-row">
          {stalled && (
            <Button
              onClick={() =>
                void native("restart_engine").catch((error) =>
                  notify(String(error)),
                )
              }
            >
              <RotateCcw size={16} />
              Restart stalled audio engine
            </Button>
          )}
          {working && (
            <Button
              disabled={action.pending}
              onClick={() => void action.run("record.cancel")}
            >
              <X size={16} />
              Cancel
            </Button>
          )}
          {recording ? (
            <Button
              tone="primary"
              disabled={action.pending}
              onClick={() => void action.run("record.stop")}
            >
              <Square size={14} fill="currentColor" />
              Finish recording
            </Button>
          ) : none ? (
            <Button
              tone="primary"
              onClick={() =>
                useApp.setState({ page: "Settings", settingsTab: "Models" })
              }
            >
              Choose a model
            </Button>
          ) : !ready && !working ? (
            <Button
              tone="primary"
              disabled={action.pending}
              onClick={() => void action.run("prepare")}
            >
              Load {engineName(settings)}
            </Button>
          ) : (
            !working && (
              <Button
                tone="primary"
                disabled={action.pending}
                onClick={() => void action.run("record.start")}
              >
                <Mic size={16} />
                Start recording
              </Button>
            )
          )}
        </div>
      </div>
    </div>
  );
}

export function MicrophonePicker({ disabled }: { disabled: boolean }) {
  const action = useAction();
  const saved = useApp((s) => s.settings?.microphone ?? "");
  const names = useMicrophones(saved);
  return (
    <label className="microphone-select">
      <Mic size={16} />
      <span className="sr-only">Microphone</span>
      <select
        aria-label="Microphone"
        value={saved}
        disabled={disabled || action.pending}
        onChange={(e) =>
          void action.run("settings.save", {
            settings: { microphone: e.target.value },
          })
        }
      >
        <option value="">Windows default microphone</option>
        {names.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </label>
  );
}
export function useMicrophones(saved: string) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    request<string[]>("microphone.list")
      .then((found) => alive && setNames(found))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return Array.from(new Set([saved, ...names])).filter(Boolean);
}

function Problem() {
  const action = useAction();
  const error = useRuntime("error"),
    failedAudio = useRuntime("failedAudio"),
    detail = useRuntime("detail"),
    working = useRuntime("working"),
    storage = useRuntime("storageWarning");
  return (
    <>
      {(error || failedAudio) && (
        <div className="notice danger" role="alert">
          <AlertTriangle size={18} />
          <div>
            <strong>
              {failedAudio
                ? "That recording was not finished"
                : "Something needs attention"}
            </strong>
            <p>{(error || detail).replace(/^\w*(Error|Recording): /, "")}</p>
          </div>
          {failedAudio && (
            <>
              <Button
                tone="primary"
                disabled={working || action.pending}
                onClick={() => void action.run("record.retry")}
              >
                Retry recording
              </Button>
              <Button
                disabled={working || action.pending}
                onClick={() => void action.run("record.discard")}
              >
                Discard
              </Button>
            </>
          )}
        </div>
      )}
      {storage && (
        <p className="notice warning" role="status">
          {storage}
        </p>
      )}
    </>
  );
}

function Transcript() {
  const action = useAction();
  const text = useRuntime("latestText"),
    working = useRuntime("working"),
    insertion = useRuntime("insertionStatus"),
    reason = useRuntime("insertionReason"),
    pending = useRuntime("deliveryPending"),
    delivery = useRuntime("deliverySessionId"),
    canPaste = useRuntime("canPastePrevious"),
    canRetry = useRuntime("canRetryRecent"),
    canRestore = useRuntime("canRestoreClipboard"),
    detail = useRuntime("detail"),
    today = useRuntime("today");
  const busy = working || action.pending;
  return (
    <section className="transcript" aria-labelledby="transcript-title">
      <header>
        <h2 id="transcript-title">Latest transcript</h2>
        {insertion === "sent" && !working && (
          <span className="outcome good">
            <Check size={15} strokeWidth={3} />
            Pasted
          </span>
        )}
        {insertion === "copied" && !working && (
          <span className="outcome good">
            <Check size={15} strokeWidth={3} />
            Copied
          </span>
        )}
        {text && (
          <span className="muted numeric">
            {plural(wordCount(text), "word")}
          </span>
        )}
      </header>
      {pending && !working && (
        <div className="notice warning delivery-notice" role="status">
          <AlertTriangle size={18} />
          <div>
            <strong>Text needs insertion</strong>
            <p>{detail}</p>
          </div>
        </div>
      )}
      <div
        className={`transcript-text ${text ? "" : "blank"}`}
        tabIndex={0}
        role="group"
        aria-label="Latest transcript"
      >
        {text || "Your words land here, and in the app you were typing in."}
      </div>
      <div className="button-row delivery-actions">
        {pending && delivery && canPaste && (
          <Button
            tone="primary"
            disabled={busy}
            onClick={() =>
              void action.run("dictation.paste", { sessionId: delivery })
            }
          >
            <ClipboardPaste size={16} />
            Paste to previous app
          </Button>
        )}
        <Button
          tone={pending && !canPaste ? "primary" : "default"}
          disabled={!text || action.pending}
          onClick={async () => {
            if (await action.run("clipboard.copy", { text }))
              notify("Text copied.");
          }}
        >
          <Copy size={16} />
          Copy
        </Button>
        {!pending && delivery && canPaste && (
          <Button
            disabled={busy}
            onClick={() =>
              void action.run("dictation.paste", { sessionId: delivery })
            }
          >
            <ClipboardPaste size={16} />
            Paste to previous app
          </Button>
        )}
        {reason === "clipboard_preservation" && (
          <Button
            disabled={busy}
            onClick={() =>
              void action.run("dictation.paste", {
                sessionId: delivery,
                replaceClipboard: true,
              })
            }
          >
            Paste and replace clipboard
          </Button>
        )}
        {canRetry && (
          <Button
            disabled={busy}
            onClick={() => void action.run("record.retry_recent")}
          >
            <RotateCcw size={16} />
            Retry recognition
          </Button>
        )}
        {canRestore && (
          <Button
            disabled={busy}
            onClick={() => void action.run("clipboard.restore")}
          >
            Restore previous clipboard
          </Button>
        )}
        {pending && (
          <Button
            tone="ghost"
            disabled={action.pending}
            onClick={() => void action.run("dictation.dismiss")}
          >
            Dismiss notice
          </Button>
        )}
        <Button
          tone="ghost"
          className="push"
          onClick={() => navigate("History")}
        >
          <History size={16} />
          Open history
        </Button>
      </div>
      {!!today?.recordings && (
        <p className="today">
          <strong>{plural(today.words, "word")}</strong> today in{" "}
          {plural(today.recordings, "recording")}
          {savedMinutes(today) > 0 && (
            <>
              , about <strong>{savedMinutes(today)} min</strong> faster than
              typing at 40 words a minute
            </>
          )}
          .
        </p>
      )}
    </section>
  );
}
export function savedMinutes(day: { words: number; seconds: number }) {
  return Math.floor(day.words / 40 - day.seconds / 60);
}
