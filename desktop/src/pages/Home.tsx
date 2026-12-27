import { useEffect, useRef, useState } from "react";
import {
  AlarmClock,
  AlertTriangle,
  Check,
  ClipboardPaste,
  Copy,
  Mic,
  Pencil,
  RotateCcw,
  Square,
  Timer as TimerIcon,
  Trophy,
  Undo2,
  X,
} from "lucide-react";
import { native, navigate, request } from "../lib/backend";
import { timerActive, timerRemaining, useNow } from "../lib/clock";
import {
  clockTime,
  dayName,
  engineName,
  plural,
  wordCount,
} from "../lib/format";
import { isListening, useRuntime } from "../lib/runtime";
import { useTheme } from "../lib/preferences";
import { themes } from "../themes";
import { notify, useApp } from "../store";
import { statusLabels, type HistoryItem } from "../types";
import { Button, Clock, KeyCap, Keys, useAction } from "../components/ui";
import { AppIcon } from "../components/AppIcon";
import { FixText } from "../components/FixText";
import { Count, SavedLine } from "../components/Win";
import { CloudBadge } from "../components/Cloud";

/** How long a finished text stays up before the room goes back to rest. */
const keepResult = 120_000;

export function HomePage() {
  const layout = themes[useTheme()].layout;
  const recording = useApp((s) => !!s.runtime && isListening(s.runtime)),
    working = useRuntime("working");
  const result = useFreshResult();
  const trouble = useRuntime("failedAudio") || !!useRuntime("error");
  const mode = recording
    ? "live"
    : working
      ? "busy"
      : trouble || result
        ? "result"
        : "rest";
  useEffect(() => {
    useApp.setState({ reading: mode === "result" });
    return () => useApp.setState({ reading: false });
  }, [mode]);
  return (
    <section aria-labelledby="page-title" className={`home is-${mode}`}>
      <h1 id="page-title" className="sr-only">
        Home
      </h1>
      <div className="home-words">
        <StorageWarning />
        {mode === "live" ? (
          <Listening />
        ) : mode === "busy" ? (
          <Working />
        ) : trouble ? (
          <Trouble />
        ) : mode === "result" ? (
          <Result />
        ) : (
          <Invitation />
        )}
      </div>
      <Status live={recording} busy={working} />
      <Recent count={layout === "centre" || layout === "deck" ? 5 : 3} />
      {layout === "centre" && !recording && !working && <Ahead />}
    </section>
  );
}

/** True while the last text is worth looking at. */
function useFreshResult() {
  const text = useRuntime("latestText"),
    session = useRuntime("deliverySessionId"),
    pending = useRuntime("deliveryPending"),
    command = useRuntime("command")?.id ?? "",
    working = useRuntime("working");
  const key = `${session ?? 0} ${command} ${text}`;
  const seen = useRef(key);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (working || seen.current === key) return;
    seen.current = key;
    if (!text && !command) return;
    setFresh(true);
    const timer = setTimeout(() => setFresh(false), keepResult);
    return () => clearTimeout(timer);
  }, [key, working, text, command]);
  return (fresh && !!(text || command)) || !!pending;
}

/** Words that arrive one after another, so new ones can settle into place. */
function Words({
  text,
  tail = false,
  quiet = false,
}: {
  text: string;
  /** Follow the end of a growing text. */
  tail?: boolean;
  quiet?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const words = text.split(/(\s+)/);
  // A long talk would put thousands of spans on the page.
  const from = tail ? Math.max(0, words.length - 160) : 0,
    animated = words.length < 260;
  useEffect(() => {
    if (tail && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, tail]);
  const size =
    text.length < 130
      ? ""
      : text.length < 260
        ? "longer"
        : text.length < 480
          ? "long"
          : "longest";
  return (
    <div
      className={`words ${size} ${quiet ? "quiet" : ""}`}
      ref={box}
      tabIndex={0}
      role="group"
      aria-label="Latest transcript"
    >
      {animated
        ? words.slice(from).map((word, i) =>
            /^\s*$/.test(word) ? (
              word
            ) : (
              <span
                key={from + i}
                style={
                  tail
                    ? undefined
                    : { animationDelay: `${Math.min(i * 9, 420)}ms` }
                }
              >
                {word}
              </span>
            ),
          )
        : text}
    </div>
  );
}

function Listening() {
  const action = useAction();
  const settings = useApp((s) => s.settings)!;
  const text = useRuntime("liveText"),
    here = useRuntime("target") === null,
    behind = useApp((s) => (s.runtime?.backlogSeconds ?? 0) >= 2);
  const key = <Keys keys={settings.hotkey} down />;
  return (
    <>
      <p className="sr-only" role="status">
        Listening
      </p>
      {text ? (
        <Words text={text} tail />
      ) : (
        <div className="words headline">Listening</div>
      )}
      <p className="hint">
        <span>
          {settings.recording_mode === "ptt" ? "Let go of" : "Press"} {key}{" "}
          {here ? "when you're done" : "to paste"}
        </span>
        <span>
          Press <KeyCap>Esc</KeyCap> to throw it away
        </span>
      </p>
      {behind && <p className="hint">Catching up. Your words are kept.</p>}
      <div className="button-row home-actions">
        <Button
          tone="primary"
          disabled={action.pending}
          onClick={() => void action.run("record.stop")}
        >
          <Square size={14} fill="currentColor" />
          Finish recording
        </Button>
        <Button
          disabled={action.pending}
          onClick={() => void action.run("record.cancel")}
        >
          <X size={16} />
          Cancel
        </Button>
      </div>
    </>
  );
}

function Working() {
  const action = useAction();
  const status = useRuntime("status"),
    detail = useRuntime("detail"),
    text = useRuntime("liveText"),
    stalled = useApp(
      (s) =>
        !!s.runtime?.working &&
        (s.runtime.operationSeconds ?? 0) >= 5 &&
        (s.runtime.status === "starting" ||
          s.runtime.detail.startsWith("Cancelling")),
    );
  return (
    <>
      {text ? (
        <Words text={text} tail quiet />
      ) : (
        <div className="words headline">
          {status === "transcribing" ? "Writing it down" : statusLabels[status]}
        </div>
      )}
      <p className="hint" role="status">
        {detail}
      </p>
      <div className="button-row home-actions">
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
        <Button
          disabled={action.pending}
          onClick={() => void action.run("record.cancel")}
        >
          <X size={16} />
          Cancel
        </Button>
      </div>
    </>
  );
}

function Invitation() {
  const action = useAction();
  const settings = useApp((s) => s.settings)!;
  const ready = useRuntime("ready"),
    status = useRuntime("status");
  const none =
    settings.selected_model_id === "none" && settings.speech_source !== "cloud";
  if (none || !ready)
    return (
      <>
        <div className="words headline" role="status">
          {none ? "Pick a voice model" : statusLabels[status]}
        </div>
        <p className="hint">
          {none
            ? "One on this computer works without the internet. A cloud one needs no download."
            : status === "error"
              ? "Something stopped working. The details are here."
              : "Load the voice model once, then talk in any app."}
        </p>
        <div className="button-row home-actions">
          {none ? (
            <Button
              tone="primary"
              onClick={() =>
                useApp.setState({ page: "Settings", settingsTab: "Models" })
              }
            >
              Choose a model
            </Button>
          ) : (
            <Button
              tone="primary"
              disabled={action.pending}
              onClick={() => void action.run("prepare")}
            >
              Load {engineName(settings)}
            </Button>
          )}
        </div>
      </>
    );
  return (
    <>
      <div className="words headline">
        {settings.recording_mode === "ptt" ? "Hold" : "Press"}{" "}
        <Keys keys={settings.hotkey} /> and talk
      </div>
      <p className="hint">
        In any app. Here, you can also say “add a task” or “start a 25 minute
        timer”.
      </p>
      <div className="button-row home-actions">
        <Button
          tone="primary"
          disabled={action.pending}
          onClick={() => void action.run("record.start")}
        >
          <Mic size={16} />
          Start recording
        </Button>
        <MicrophonePicker disabled={action.pending} />
      </div>
    </>
  );
}

function Result() {
  const action = useAction();
  const [fixing, setFixing] = useState(false);
  const text = useRuntime("latestText"),
    insertion = useRuntime("insertionStatus"),
    reason = useRuntime("insertionReason"),
    pending = useRuntime("deliveryPending"),
    delivery = useRuntime("deliverySessionId"),
    canPaste = useRuntime("canPastePrevious") && !!delivery,
    canRetry = useRuntime("canRetryRecent"),
    canRestore = useRuntime("canRestoreClipboard"),
    detail = useRuntime("detail"),
    command = useRuntime("command"),
    changedBy = useRuntime("changedBy"),
    spoken = useRuntime("spokenText"),
    writtenBy = useRuntime("writtenBy");
  const paste = (extra = {}) =>
    void action.run("dictation.paste", { sessionId: delivery, ...extra });
  const copy = async (words: string) => {
    if (await action.run("clipboard.copy", { text: words }))
      notify("Text copied.");
  };
  if (command && command.kind !== "key")
    return (
      <>
        <div className="words headline done" role="status">
          {command.message}
        </div>
        <div className="button-row home-actions">
          {command.canUndo && (
            <Button
              disabled={action.pending}
              onClick={() =>
                void action.run("command.undo", { id: command.id })
              }
            >
              <Undo2 size={16} />
              Undo
            </Button>
          )}
          <Button disabled={action.pending} onClick={() => void copy(text)}>
            <Copy size={16} />
            Copy what I said
          </Button>
        </div>
      </>
    );
  if (fixing && delivery)
    return (
      <FixText
        text={text}
        session={delivery}
        onClose={() => setFixing(false)}
      />
    );
  return (
    <>
      <p className={`outcome ${pending ? "due" : "good"}`} role="status">
        {pending ? (
          <>
            <AlertTriangle size={17} />
            {reason === "manual_mode" ? "Ready to paste" : "Not pasted yet"}
          </>
        ) : (
          <>
            <Check size={17} strokeWidth={3} />
            {insertion === "copied"
              ? "Copied"
              : insertion === "removed"
                ? "Taken back"
                : "Pasted"}
          </>
        )}
        <span className="numeric">{plural(wordCount(text), "word")}</span>
      </p>
      <Words text={text} />
      <div className="after">
        {!pending && insertion !== "removed" && <SavedLine />}
        {writtenBy && <p className="hint">{writtenBy}</p>}
        {command ? (
          <p className="hint">{command.message}</p>
        ) : (
          pending && <p className="hint">{detail}</p>
        )}
        {changedBy && spoken && (
          <p className="hint changed">
            <span className="reason">{changedBy}. </span>
            <button
              className="link"
              disabled={action.pending}
              onClick={() => void copy(spoken)}
            >
              Copy my exact words
            </button>
          </p>
        )}
      </div>
      <div className="button-row home-actions">
        {pending && canPaste && (
          <Button
            tone="primary"
            disabled={action.pending}
            onClick={() => paste()}
          >
            <ClipboardPaste size={16} />
            Paste to previous app
          </Button>
        )}
        <Button
          tone={pending && !canPaste ? "primary" : "default"}
          disabled={!text || action.pending}
          onClick={() => void copy(text)}
        >
          <Copy size={16} />
          Copy
        </Button>
        {!!delivery && (
          <Button disabled={action.pending} onClick={() => setFixing(true)}>
            <Pencil size={15} />
            Fix
          </Button>
        )}
        {!pending && canPaste && (
          <Button disabled={action.pending} onClick={() => paste()}>
            <ClipboardPaste size={16} />
            Paste to previous app
          </Button>
        )}
        {reason === "clipboard_preservation" && (
          <Button
            disabled={action.pending}
            onClick={() => paste({ replaceClipboard: true })}
          >
            Paste and replace clipboard
          </Button>
        )}
        {canRetry && (
          <Button
            disabled={action.pending}
            onClick={() => void action.run("record.retry_recent")}
          >
            <RotateCcw size={16} />
            Retry recognition
          </Button>
        )}
        {canRestore && (
          <Button
            disabled={action.pending}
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
      </div>
    </>
  );
}

function Trouble() {
  const action = useAction();
  const error = useRuntime("error"),
    failedAudio = useRuntime("failedAudio"),
    detail = useRuntime("detail"),
    ready = useRuntime("ready");
  return (
    <div className="trouble" role="alert">
      <div className="words headline">
        {failedAudio
          ? "That recording was not finished"
          : "Something needs attention"}
      </div>
      <p className="hint">
        {(error || detail).replace(/^\w*(Error|Recording): /, "")}
      </p>
      <div className="button-row home-actions">
        {failedAudio ? (
          <>
            <Button
              tone="primary"
              disabled={action.pending}
              onClick={() => void action.run("record.retry")}
            >
              <RotateCcw size={16} />
              Retry recording
            </Button>
            <Button
              disabled={action.pending}
              onClick={() => void action.run("record.discard")}
            >
              Discard
            </Button>
          </>
        ) : ready ? (
          <Button
            tone="primary"
            disabled={action.pending}
            onClick={() => void action.run("record.start")}
          >
            <Mic size={16} />
            Start recording
          </Button>
        ) : (
          <Button
            tone="primary"
            disabled={action.pending}
            onClick={() => void action.run("prepare")}
          >
            <RotateCcw size={16} />
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}

function StorageWarning() {
  const text = useRuntime("storageWarning");
  return text ? (
    <p className="notice warning" role="status">
      {text}
    </p>
  ) : null;
}

/** While you talk: the clock and where the text goes. At rest: what is next. */
function Status({ live, busy }: { live: boolean; busy: boolean }) {
  const seconds = useApp((s) => Math.floor(s.runtime?.elapsedSeconds ?? 0)),
    target = useRuntime("target"),
    transcribing = useRuntime("status") === "transcribing";
  if (live || (busy && transcribing))
    return (
      <div className="home-status">
        <div className="big-clock numeric">
          <Clock seconds={seconds} />
        </div>
        <div className="going-to">
          <span>{target === null ? "Talking to" : "Typing into"}</span>
          <strong>
            <AppIcon
              name={target?.name ?? "VoicePrompt"}
              kind={target?.kind ?? "other"}
              size={20}
            />
            {target === null ? "VoicePrompt" : target?.name || "your app"}
          </strong>
          <CloudBadge />
        </div>
      </div>
    );
  return <Next />;
}

/** One line on what comes next, or what today added up to. */
function Next() {
  const hub = useApp((s) => s.planner),
    today = useRuntime("today");
  const running = timerActive(hub?.timer) ? hub!.timer! : null;
  const now = useNow(running?.status === "running");
  if (running)
    return (
      <button
        className="home-status"
        onClick={() => navigate("Focus timer")}
        aria-label={`Focus timer: ${running.title}`}
      >
        <span className="big-clock numeric">
          <Clock seconds={timerRemaining(running, now)} />
        </span>
        <span className="going-to">
          <span>
            {running.status === "paused" ? "Paused" : "Focus time left"}
          </span>
          <strong>{running.title}</strong>
        </span>
      </button>
    );
  const streak = today?.streak ?? 0;
  return (
    <button
      className="home-status"
      onClick={() => navigate("Voiceprint")}
      title="See your voiceprint"
    >
      <span className="big-clock numeric">
        <Count value={today?.words ?? 0} />
      </span>
      <span className="going-to">
        <span>{today?.words === 1 ? "word" : "words"} today</span>
        {!!today && (savedMinutes(today) > 0 || streak > 1) && (
          <strong>
            {streak > 1
              ? `${streak} days in a row`
              : `${savedMinutes(today)} min saved`}
          </strong>
        )}
      </span>
    </button>
  );
}

export function Recent({
  count,
  inPanel = false,
}: {
  count: number;
  /** In the floating panel the newest text is already on show. */
  inPanel?: boolean;
}) {
  const [items, setItems] = useState<HistoryItem[]>([]),
    [copied, setCopied] = useState("");
  const action = useAction();
  const newest = useRuntime("latestText"),
    session = useRuntime("deliverySessionId"),
    kept = useApp((s) => s.settings?.max_history ?? 0);
  useEffect(() => {
    let alive = true;
    void request<{ items: HistoryItem[] }>("history.list", {
      query: "",
      offset: 0,
    })
      .then((result) => {
        if (!alive) return;
        const others = result.items.filter(
          (item) => !inPanel || item.text !== newest,
        );
        setItems(others.slice(0, count));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [newest, session, count, kept, inPanel]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 1400);
    return () => clearTimeout(timer);
  }, [copied]);
  const now = Date.now() / 1000;
  if (inPanel && !items.length) return null;
  return (
    <section
      className={inPanel ? "panel-recent" : "home-recent"}
      aria-labelledby="recent-title"
    >
      <h2 id="recent-title">Said lately</h2>
      {items.map((item) => {
        const at = Date.parse(item.created_at) / 1000;
        const when = !Number.isFinite(at)
          ? ""
          : dayName(at, now) === "Today"
            ? clockTime(at)
            : dayName(at, now);
        return (
          <button
            key={item.id}
            title="Copy this text"
            disabled={action.pending}
            onClick={async () => {
              const full = item.truncated
                ? await action.run<HistoryItem>("history.item", { id: item.id })
                : item;
              if (
                full &&
                (await action.run("clipboard.copy", { text: full.text }))
              )
                setCopied(item.id);
            }}
          >
            <span>{item.text}</span>
            <small>
              {copied === item.id ? (
                <>
                  <Check size={14} strokeWidth={3} />
                  Copied
                </>
              ) : (
                <>
                  <AppIcon name={item.app ?? ""} size={14} />
                  {[item.app, when].filter(Boolean).join(", ")}
                </>
              )}
            </small>
          </button>
        );
      })}
      {!items.length && <p>Your texts will wait here, ready to copy.</p>}
    </section>
  );
}

/** Timers, contests and tasks, for themes with room on both sides. */
function Ahead() {
  const hub = useApp((s) => s.planner),
    action = useAction();
  if (!hub) return null;
  const zone = hub.preferences.timezone,
    soon = hub.contests
      .filter((contest) => !contest.muted && contest.end > hub.now)
      .sort((a, b) => a.start - b.start)[0],
    open = hub.tasks.filter((task) => !task.done).slice(0, 3);
  const when = (at: number) => {
    const day = dayName(at, hub.now, zone);
    return day === "Today" ? clockTime(at, zone) : day;
  };
  return (
    <section className="home-ahead" aria-label="Coming up">
      {(hub.nextAlarm || soon || timerActive(hub.timer)) && <h2>Coming up</h2>}
      {hub.timer && timerActive(hub.timer) && (
        <button onClick={() => navigate("Focus timer")}>
          <span>
            <strong>{hub.timer.title}</strong>
            <small>
              {hub.timer.status === "paused"
                ? "Paused"
                : `Until ${clockTime(hub.timer.ends_at, zone)}`}
            </small>
          </span>
          <TimerIcon size={19} />
        </button>
      )}
      {soon && (
        <button onClick={() => navigate("Contests")}>
          <span>
            <strong>{soon.name}</strong>
            <small>{when(soon.start)}</small>
          </span>
          <Trophy size={19} />
        </button>
      )}
      {hub.nextAlarm && (
        <button onClick={() => navigate("Alarms")}>
          <span>
            <strong>{hub.nextAlarm.title}</strong>
            <small>{when(hub.nextAlarm.due)}</small>
          </span>
          <AlarmClock size={19} />
        </button>
      )}
      {open.length > 0 && <h2>To do</h2>}
      {open.map((task) => (
        <button
          key={task.id}
          className="ahead-task"
          aria-label={`Complete ${task.title}`}
          disabled={action.pending}
          onClick={() =>
            void action.run("planner.task.complete", { id: task.id })
          }
        >
          <span>
            <strong>{task.title}</strong>
            {task.due && <small>{when(task.due)}</small>}
          </span>
          <i>
            <Check size={14} strokeWidth={3.2} />
          </i>
        </button>
      ))}
    </section>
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
export function savedMinutes(day: { words: number; seconds: number }) {
  return Math.floor(day.words / 40 - day.seconds / 60);
}
