import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { getCurrentWindow, Window } from "@tauri-apps/api/window";
import {
  AlarmClock,
  AlertTriangle,
  Bell,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Pin,
  PinOff,
  Plus,
  X,
} from "lucide-react";
import { act, isNative, isPreview, native, useBackend } from "../lib/backend";
import {
  phaseSeconds,
  timerActive,
  timerProgress,
  timerRemaining,
  useNow,
} from "../lib/clock";
import {
  countdown,
  dateTime,
  engineName,
  hotkeyName,
  plural,
  wordCount,
} from "../lib/format";
import {
  islandKind,
  islandSize,
  shrinkDelay,
  unseenNotices,
  type IslandKind,
  type IslandSize,
} from "../lib/island-state";
import { isListening, useRuntime } from "../lib/runtime";
import { notify, useApp } from "../store";
import { statusLabels, type Notice } from "../types";
import { Recent } from "../pages/Home";
import { AlarmEditor, TimerComposer, TimerControls } from "../pages/Planner";
import { NotificationList, noticeDescription } from "./Notifications";
import {
  Button,
  Clock,
  Empty,
  Keys,
  Mark,
  TimeRing,
  Toggle,
  useAction,
} from "./ui";
import { Scene } from "./Scene";
import { AppIcon } from "./AppIcon";
import { Burst, momentIcon, savedText, useArrival } from "./Win";
import type { Moment } from "../types";
import {
  updatePreferences,
  usePreferences,
  useTheme,
} from "../lib/preferences";

const tabs = ["Voice", "Focus", "Alarms", "Reminders"] as const;
type Tab = (typeof tabs)[number];
type View = "compact" | "expanded" | "peek";
const params = new URLSearchParams(location.search);
const previewVoice = [
  0.1, 0.3, 0.2, 0.5, 0.32, 0.6, 0.42, 0.2, 0.5, 0.82, 0.55, 0.36, 0.7, 0.9,
  0.6, 0.78, 0.4, 0.3, 0.5, 0.7, 0.85, 0.6, 0.4, 0.55, 0.75, 0.9, 0.66, 0.38,
  0.5, 0.78, 0.6, 0.84,
];

export function Island() {
  useBackend();
  const enabled = usePreferences((p) => p.islandEnabled);
  const pinned = usePreferences((p) => p.islandPinned);
  const hub = useApp((s) => s.planner),
    connected = useApp((s) => s.connected),
    ready = useApp((s) => !!s.settings && !!s.runtime),
    kind = useApp((s) => islandKind(s.runtime, s.planner, s.connected));
  const deferred = useRuntime("deferReminders") ?? false,
    sessionId = useRuntime("sessionId"),
    insertion = useRuntime("insertionStatus"),
    failed = useRuntime("error"),
    latest = useRuntime("latestText"),
    command = useRuntime("command");
  const [view, setView] = useState<View>(
    params.has("panel") ? "expanded" : "compact",
  );
  const [tab, setTab] = useState<Tab>(
    tabs.find((name) => name.toLowerCase() === params.get("panel")) ?? "Focus",
  );
  const [peek, setPeek] = useState<Notice | null>(null),
    [win, setWin] = useState<Moment | null>(null),
    [addingAlarm, setAddingAlarm] = useState(false),
    [success, setSuccess] = useState("");
  const wins = usePreferences((p) => p.wins),
    [moment, closeMoment] = useArrival(useRuntime("moment"), 8000);
  const pending = hub?.pendingCount ?? 0;
  const presented = useRef(new Set<string>()),
    showing = useRef<Notice[]>([]),
    previousBusy = useRef(false),
    lastResult = useRef("");
  const open = (selected?: Tab) => {
    setTab(
      selected ??
        (kind === "error" || kind === "delivery"
          ? "Voice"
          : timerActive(hub?.timer)
            ? "Focus"
            : pending
              ? "Reminders"
              : hub?.nextAlarm
                ? "Alarms"
                : "Voice"),
    );
    setView("expanded");
  };
  const markPresented = () => {
    const items = showing.current.map((item) => ({
      id: item.id,
      revision: item.revision,
    }));
    showing.current = [];
    if (items.length)
      void act("planner.notifications.presented", { items }).catch(
        () => undefined,
      );
  };
  const putBack = () => {
    showing.current.forEach((n) =>
      presented.current.delete(`${n.id}:${n.revision}`),
    );
    showing.current = [];
    setView("compact");
    setPeek(null);
  };
  const collapse = () => {
    markPresented();
    setPeek(null);
    setView("compact");
  };

  useEffect(() => {
    if (deferred && !previousBusy.current) putBack();
    previousBusy.current = deferred;
  }, [deferred]);
  // Text that still needs a place goes first. A reminder waits its turn, though
  // never for long.
  const undelivered = kind === "delivery";
  const [heldLongEnough, setHeldLongEnough] = useState(-1);
  useEffect(() => {
    if (!undelivered) return;
    const timer = setTimeout(() => setHeldLongEnough(sessionId ?? 0), 20_000);
    return () => clearTimeout(timer);
  }, [undelivered, sessionId]);
  const waiting = undelivered && heldLongEnough !== (sessionId ?? 0);
  useEffect(() => {
    if (view !== "compact" || !connected || !enabled || waiting) return;
    const candidates = unseenNotices(hub, deferred).filter(
      (n) => !presented.current.has(`${n.id}:${n.revision}`),
    );
    if (!candidates.length) return;
    candidates.forEach((n) => presented.current.add(`${n.id}:${n.revision}`));
    showing.current = candidates;
    setPeek(candidates[0]);
    setView("peek");
  }, [hub, deferred, view, connected, enabled, waiting]);
  useEffect(() => {
    if (!enabled) putBack();
  }, [enabled]);
  useEffect(() => {
    if (view !== "peek" || !enabled) return;
    const timer = setTimeout(collapse, win && !peek ? 5200 : 8000);
    return () => clearTimeout(timer);
  }, [view, enabled]);
  useEffect(() => {
    if (deferred || failed || !latest) return;
    if (!command && insertion !== "sent" && insertion !== "copied") return;
    const key = `${sessionId}:${command?.id ?? insertion}:${latest}`;
    if (lastResult.current === key) return;
    lastResult.current = key;
    setSuccess(command ? "Done" : insertion === "sent" ? "Pasted" : "Copied");
  }, [sessionId, insertion, deferred, failed, latest, command]);
  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(
      () => setSuccess(""),
      useApp.getState().runtime?.command ? 3200 : 1700,
    );
    return () => clearTimeout(timer);
  }, [success]);

  // A record gets the bigger card once the pill has said that the text landed.
  // VoicePrompt's own window celebrates by itself when it's in front.
  useEffect(() => {
    if (
      !moment ||
      wins !== "full" ||
      deferred ||
      view !== "compact" ||
      !enabled
    )
      return;
    let gone = false;
    const show = setTimeout(() => {
      void mainInFront().then((front) => {
        if (gone || front) return;
        setWin(moment);
        setView("peek");
      });
    }, 1500);
    return () => {
      gone = true;
      clearTimeout(show);
    };
  }, [moment?.id, deferred, enabled]);
  useEffect(() => {
    if (view !== "peek") setWin(null);
  }, [view]);

  const visible =
    ready &&
    enabled &&
    (pinned || kind !== "hidden" || view !== "compact" || !!success);
  const shownKind = success && !deferred ? "success" : kind;
  const size = visible ? islandSize(view, shownKind) : "hidden";
  useNativeWindow(size, view === "expanded");
  useFocusLoss(view === "expanded" && !addingAlarm, () => setView("compact"));
  const drag = useDragging(view === "compact");
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (addingAlarm) setAddingAlarm(false);
      else if (!document.querySelector('[role="dialog"]')) collapse();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [addingAlarm]);

  // Keep the last pill on screen while it fades, then unmount.
  const last = useRef<IslandKind | "success">("hidden");
  if (visible) last.current = shownKind;
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), 170);
    return () => clearTimeout(timer);
  }, [visible]);
  if (!visible && !mounted) return null;
  return (
    <div
      className={`island-frame view-${view} size-${size === "hidden" ? islandSize("compact", last.current) : size} ${visible ? "" : "leaving"}`}
    >
      {view === "compact" && (
        <Pill
          kind={visible ? shownKind : last.current}
          success={success}
          pending={pending}
          drag={drag}
          open={open}
        />
      )}
      {view === "peek" && win && !peek && (
        <WinCard
          moment={win}
          open={() => {
            closeMoment();
            collapse();
            void native("open_main", { page: "Voiceprint" });
          }}
          collapse={() => {
            closeMoment();
            collapse();
          }}
        />
      )}
      {view === "peek" && peek && (
        <Peek
          notice={peek}
          more={pending - 1}
          open={() => {
            markPresented();
            open("Reminders");
          }}
          collapse={collapse}
        />
      )}
      {view === "expanded" && (
        <Panel
          tab={tab}
          pinned={pinned}
          collapse={collapse}
          choose={(name) => {
            setTab(name);
            if (name === "Reminders") markPresented();
          }}
          addAlarm={() => setAddingAlarm(true)}
          leave={() => setView("compact")}
        />
      )}
      {addingAlarm && (
        <AlarmEditor
          zone={hub?.preferences.timezone ?? "Asia/Kolkata"}
          onClose={() => setAddingAlarm(false)}
        />
      )}
    </div>
  );
}

/** Resize the native window around the visible pill, never the other way. */
function useNativeWindow(size: IslandSize, focus: boolean) {
  const loaded = useApp((s) => !!s.settings);
  const restored = useRef(false),
    current = useRef<IslandSize>("hidden");
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    const apply = async () => {
      if (!restored.current) {
        restored.current = true;
        const settings = useApp.getState().settings!;
        await native("restore_island", {
          x: settings.pill_position_x,
          y: settings.pill_position_y,
        });
      }
      if (cancelled) return;
      current.current = size;
      await native("island_view", { mode: size, focus });
    };
    const timer = setTimeout(
      () => void apply().catch((error) => notify(String(error))),
      shrinkDelay(current.current, size),
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [size, focus, loaded]);
}

function useFocusLoss(active: boolean, onLoss: () => void) {
  const callback = useRef(onLoss);
  callback.current = onLoss;
  useEffect(() => {
    if (!active || !isNative()) return;
    const window = getCurrentWindow();
    let closed = false,
      // Windows can report the end of an earlier focus just after the panel
      // opens. Only a focus that the panel really had can be lost.
      held = false,
      timer: ReturnType<typeof setTimeout>,
      off: (() => void) | undefined;
    void window
      .onFocusChanged(({ payload }) => {
        clearTimeout(timer);
        if (payload) held = true;
        else if (held)
          timer = setTimeout(() => {
            void window.isFocused().then((focused) => {
              if (!closed && !focused) callback.current();
            });
          }, 120);
      })
      .then(async (dispose) => {
        if (closed) return dispose();
        off = dispose;
        held ||= await window.isFocused();
      })
      .catch(() => undefined);
    return () => {
      closed = true;
      clearTimeout(timer);
      off?.();
    };
  }, [active]);
}

type Drag = {
  moved: () => boolean;
  handlers: {
    onPointerDown: (event: ReactPointerEvent) => void;
    onPointerMove: (event: ReactPointerEvent) => void;
  };
};
function useDragging(active: boolean): Drag {
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  useEffect(() => {
    if (!isNative() || !active) return;
    let closed = false,
      off: (() => void) | undefined,
      timer: ReturnType<typeof setTimeout>;
    const window = getCurrentWindow();
    void window
      .onMoved(() => {
        if (!drag.current?.moved) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          drag.current = null;
          void native("remember_island").catch((error) =>
            notify(String(error)),
          );
        }, 350);
      })
      .then((dispose) => {
        if (closed) dispose();
        else off = dispose;
      });
    return () => {
      closed = true;
      clearTimeout(timer);
      off?.();
    };
  }, [active]);
  return {
    moved: () => !!drag.current?.moved,
    handlers: {
      onPointerDown: (event) => {
        drag.current = { x: event.clientX, y: event.clientY, moved: false };
      },
      onPointerMove: (event) => {
        const start = drag.current;
        if (
          !start ||
          start.moved ||
          event.buttons !== 1 ||
          Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 5
        )
          return;
        start.moved = true;
        if (isNative()) void getCurrentWindow().startDragging();
      },
    },
  };
}

function Pill({
  kind,
  success,
  pending,
  drag,
  open,
}: {
  kind: IslandKind | "success";
  success: string;
  pending: number;
  drag: Drag;
  open: () => void;
}) {
  const action = useAction();
  const hub = useApp((s) => s.planner),
    settings = useApp((s) => s.settings)!,
    text = useRuntime("latestText"),
    detail = useRuntime("detail"),
    canPaste = useRuntime("canPastePrevious"),
    session = useRuntime("deliverySessionId"),
    ready = useRuntime("ready"),
    target = useRuntime("target"),
    command = useRuntime("command"),
    reason = useRuntime("insertionReason"),
    last = useRuntime("lastSaved"),
    wins = usePreferences((p) => p.wins);
  const theme = useTheme();
  const timer = hub?.timer,
    alarm = hub?.nextAlarm;
  const now = useNow(
    (kind === "focus" && timer?.status === "running") || kind === "alarm",
  );
  const toggling = settings.recording_mode === "toggle";
  let label = ready
      ? "VoicePrompt ready. Open floating controls"
      : "VoicePrompt is not ready yet. Open floating controls",
    body: ReactNode = !ready ? (
      <>
        <Mark size={24} />
        <span className="pill-hint">Not ready</span>
      </>
    ) : (
      <>
        <Mark size={24} />
        <span className="pill-hint">
          <span className="sr-only">{toggling ? "Press" : "Hold"} </span>
          <b>{hotkeyName(settings.hotkey)}</b>
        </span>
      </>
    );
  let press: () => void = open;
  if (kind === "success") {
    label = command?.message ?? success;
    body = (
      <>
        <span className="pill-check">
          <Check size={17} strokeWidth={3.2} />
        </span>
        <span className="pill-text">
          {command?.message ??
            `${success || "Done"} ${plural(wordCount(text), "word")}`}
        </span>
        {!command && wins !== "off" && savedText(last) && (
          <strong className="pill-saved">{savedText(last)}</strong>
        )}
      </>
    );
  } else if (kind === "recording") {
    label = toggling
      ? `Listening. Click to finish. ${pending} pending reminders.`
      : `Listening. ${pending} pending reminders.`;
    // Never open the panel here: it would take the cursor away from the
    // app that is about to receive the text.
    press = () => {
      if (toggling) void action.run("record.stop");
    };
    body = <PillElapsed />;
  } else if (kind === "processing") {
    label = target ? `Finishing the text for ${target.name}` : "Finishing";
    body = (
      <>
        <span>Writing</span>
        {target && (
          <span className="pill-target">
            <AppIcon name={target.name} kind={target.kind} size={15} />
            <span className="pill-text">{target.name}</span>
          </span>
        )}
      </>
    );
  } else if (kind === "preparing") {
    label = "Preparing the speech model";
    body = (
      <>
        <Mark size={24} busy />
        <span>Preparing</span>
      </>
    );
  } else if (kind === "delivery") {
    label = `Text needs insertion. ${detail} Open Dictation to paste or copy your transcript.`;
    press = () => void native("open_main", { page: "Dictation" });
    body = (
      <span>{reason === "manual_mode" ? "Text ready" : "Not pasted"}</span>
    );
  } else if (kind === "error") {
    label = "VoicePrompt needs attention";
    body = (
      <>
        <AlertTriangle size={16} />
        <span>Needs you</span>
      </>
    );
  } else if (kind === "focus" && timer) {
    const left = countdown(timerRemaining(timer, now));
    label = `${timer.title}, ${left} remaining, ${timer.status}`;
    body = (
      <>
        <TimeRing
          value={timerProgress(timer, now)}
          paused={timer.status === "paused"}
        />
        <Clock seconds={timerRemaining(timer, now)} />
      </>
    );
  } else if (kind === "alarm" && alarm) {
    const left = alarm.due - now;
    const text =
      left >= 3600
        ? `${Math.floor(left / 3600)} h ${Math.floor((left % 3600) / 60)} m`
        : countdown(left);
    label = `${alarm.title}, ${text} until alarm`;
    body = (
      <>
        <AlarmClock size={16} className="due" />
        {left >= 3600 ? <span>{text}</span> : <Clock seconds={left} />}
      </>
    );
  } else if (kind === "notifications") {
    label = `${pending} pending reminders`;
    body = (
      <>
        <Bell size={16} className="due" />
        <span>{plural(pending, "reminder")}</span>
      </>
    );
  }
  const voice =
    kind === "recording" ? "live" : kind === "processing" ? "busy" : "rest";
  const lit = voice !== "rest" || kind === "success";
  return (
    <div className={`pill kind-${kind}`}>
      {lit && (
        <>
          <Scene
            pill
            theme={theme}
            voice={voice}
            sample={voice === "live" && isPreview() ? previewVoice : undefined}
          />
          <i className="pill-fade" />
        </>
      )}
      {kind === "success" && !command && wins === "full" && (
        <Burst
          play={last?.id ?? "done"}
          count={18}
          power={0.62}
          from={[0.09, 0.5]}
          fall={60}
        />
      )}
      <button
        className="island-capsule"
        aria-label={label}
        title={kind === "recording" ? undefined : label}
        onClick={() => {
          if (!drag.moved()) press();
        }}
        {...drag.handlers}
      >
        {body}
        {pending > 0 &&
          ![
            "notifications",
            "success",
            "recording",
            "processing",
            "delivery",
          ].includes(kind) && <span className="pending-dot" />}
      </button>
      {kind === "recording" && (
        <button
          className="pill-action"
          aria-label="Cancel recording"
          disabled={action.pending}
          onClick={() => void action.run("record.cancel")}
        >
          <X size={15} strokeWidth={2.6} />
        </button>
      )}
      {kind === "delivery" && (
        <>
          {canPaste && !!session && (
            <button
              className="pill-button strong"
              disabled={action.pending}
              onClick={() =>
                void action.run("dictation.paste", { sessionId: session })
              }
            >
              <ClipboardPaste size={14} />
              Paste
            </button>
          )}
          <button
            className={
              canPaste && session ? "pill-action" : "pill-button strong"
            }
            aria-label="Copy"
            title="Copy"
            disabled={action.pending}
            onClick={() => void action.run("clipboard.copy", { text })}
          >
            <Copy size={15} />
            {!(canPaste && session) && "Copy"}
          </button>
        </>
      )}
    </div>
  );
}
async function mainInFront() {
  if (!isNative()) return false;
  try {
    return !!(await (await Window.getByLabel("main"))?.isFocused());
  } catch {
    return false;
  }
}
/** A record, a streak or a new theme, in the size of a reminder. */
function WinCard({
  moment,
  open,
  collapse,
}: {
  moment: Moment;
  open: () => void;
  collapse: () => void;
}) {
  const Icon = momentIcon(moment);
  return (
    <section className="island-peek island-win" role="status">
      <Burst
        play={moment.id}
        count={40}
        power={0.9}
        from={[0.12, 0.5]}
        fall={150}
      />
      <span className="win-icon">
        <Icon size={26} />
      </span>
      <button className="win-words" onClick={open}>
        <strong>{moment.title}</strong>
        <small>{moment.detail}</small>
      </button>
      <button className="pill-action" aria-label="Close" onClick={collapse}>
        <X size={15} />
      </button>
    </section>
  );
}
function PillElapsed() {
  const seconds = useApp((s) => Math.floor(s.runtime?.elapsedSeconds ?? 0));
  return (
    <span className="numeric">
      <Clock seconds={seconds} />
    </span>
  );
}

function Peek({
  notice,
  more,
  open,
  collapse,
}: {
  notice: Notice;
  more: number;
  open: () => void;
  collapse: () => void;
}) {
  const action = useAction();
  const now = useNow();
  const answer = async (snooze: boolean) => {
    if (
      await action.run("planner.notification.act", {
        id: notice.id,
        revision: notice.revision,
        snooze,
      })
    )
      collapse();
  };
  return (
    <div className={`island-peek kind-${notice.kind}`} role="status">
      <span className="peek-icon">
        {notice.kind === "alarm" ? (
          <AlarmClock size={18} />
        ) : (
          <Bell size={18} />
        )}
      </span>
      <div className="peek-copy">
        <strong>{notice.title}</strong>
        <p>{noticeDescription(notice, now)}</p>
      </div>
      <button
        className="pill-action"
        aria-label="Collapse reminder preview"
        onClick={collapse}
      >
        <X size={15} strokeWidth={2.6} />
      </button>
      <div className="peek-actions">
        <button
          className="pill-button strong"
          disabled={action.pending}
          onClick={() => void answer(false)}
        >
          Dismiss
        </button>
        <button
          className="pill-button"
          disabled={action.pending}
          onClick={() => void answer(true)}
        >
          Snooze 5 min
        </button>
        <button
          className="pill-button"
          aria-label="Open reminders"
          onClick={open}
        >
          {more > 0 ? `${more} more` : "Open"}
        </button>
      </div>
    </div>
  );
}

function Panel({
  tab,
  pinned,
  collapse,
  choose,
  addAlarm,
  leave,
}: {
  tab: Tab;
  pinned: boolean;
  collapse: () => void;
  choose: (tab: Tab) => void;
  addAlarm: () => void;
  leave: () => void;
}) {
  const pending = useApp((s) => s.planner?.pendingCount ?? 0),
    toast = useApp((s) => s.toast);
  return (
    <div className="island-panel">
      <header className="island-header">
        <Mark size={26} />
        <strong>VoicePrompt</strong>
        <button
          className="icon-button island-pin"
          aria-label="Keep island visible"
          aria-pressed={pinned}
          title={
            pinned
              ? "Unpin: hide when nothing is happening"
              : "Pin: stay visible when idle"
          }
          onClick={() => updatePreferences({ islandPinned: !pinned })}
        >
          {pinned ? <PinOff size={15} /> : <Pin size={15} />}
        </button>
        <button
          className="icon-button"
          aria-label="Collapse island"
          onClick={collapse}
        >
          <ChevronDown size={17} />
        </button>
      </header>
      <div
        className="island-tabs"
        role="tablist"
        aria-label="Floating controls"
      >
        {tabs.map((name, index) => (
          <button
            id={`tab-${name}`}
            key={name}
            role="tab"
            aria-selected={tab === name}
            aria-controls="island-body"
            tabIndex={tab === name ? 0 : -1}
            onClick={() => choose(name)}
            onKeyDown={(event) => {
              const target = {
                ArrowRight: index + 1,
                ArrowLeft: index - 1,
                Home: 0,
                End: tabs.length - 1,
              }[event.key];
              if (target === undefined) return;
              event.preventDefault();
              const next = tabs[(target + tabs.length) % tabs.length];
              choose(next);
              document.getElementById(`tab-${next}`)?.focus();
            }}
          >
            {name}
            {name === "Reminders" && pending > 0 && (
              <span className="count">{pending > 9 ? "9+" : pending}</span>
            )}
          </button>
        ))}
      </div>
      <div
        key={tab}
        className="island-panel-body"
        role="tabpanel"
        id="island-body"
        aria-labelledby={`tab-${tab}`}
      >
        {tab === "Voice" && <VoiceTab />}
        {tab === "Focus" && <FocusTab />}
        {tab === "Alarms" && <AlarmsTab add={addAlarm} />}
        {tab === "Reminders" && <NotificationList compact />}
      </div>
      <footer>
        <Button
          tone="ghost"
          onClick={() => {
            leave();
            void native("open_main", {
              page: {
                Voice: "Dictation",
                Focus: "Focus timer",
                Alarms: "Alarms",
                Reminders: "Notifications",
              }[tab],
            });
          }}
        >
          Open VoicePrompt
        </Button>
      </footer>
      {toast && (
        <div className="island-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function VoiceTab() {
  const action = useAction();
  const connected = useApp((s) => s.connected),
    fatal = useApp((s) => s.error),
    settings = useApp((s) => s.settings)!;
  const status = useRuntime("status"),
    error = useRuntime("error"),
    detail = useRuntime("detail"),
    failedAudio = useRuntime("failedAudio"),
    working = useRuntime("working"),
    text = useRuntime("latestText"),
    session = useRuntime("deliverySessionId"),
    canPaste = useRuntime("canPastePrevious"),
    listening = useApp((s) => !!s.runtime && isListening(s.runtime));
  const busy = working || action.pending,
    theme = useTheme();
  return (
    <div className="island-voice">
      <div className="island-status">
        <Scene
          pill
          theme={theme}
          voice={listening ? "live" : working ? "busy" : "rest"}
        />
        <p>
          <strong>{statusLabels[status]}</strong>
          <span>{engineName(settings)}</span>
        </p>
      </div>
      {(error || fatal || failedAudio) && (
        <div className="island-error" role="alert">
          <p>
            {(fatal || error || detail).replace(/^\w*(Error|Recording): /, "")}
          </p>
          <div className="button-row">
            {failedAudio && (
              <>
                <Button
                  tone="primary"
                  disabled={busy}
                  onClick={() => void action.run("record.retry")}
                >
                  Retry recording
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => void action.run("record.discard")}
                >
                  Discard
                </Button>
              </>
            )}
            <Button
              onClick={() =>
                connected
                  ? void native("open_main", { page: "Dictation" })
                  : void native("restart_engine")
              }
            >
              {connected ? "Open dictation" : "Restart engine"}
            </Button>
          </div>
        </div>
      )}
      {text ? (
        <>
          <div
            className="island-transcript"
            tabIndex={0}
            role="group"
            aria-label="Latest transcript"
          >
            {text}
          </div>
          <div className="button-row">
            <Button
              tone="primary"
              disabled={action.pending}
              onClick={async () => {
                if (await action.run("clipboard.copy", { text }))
                  notify("Text copied.");
              }}
            >
              <Copy size={14} />
              Copy
            </Button>
            {canPaste && !!session && (
              <Button
                disabled={busy}
                onClick={() =>
                  void action.run("dictation.paste", { sessionId: session })
                }
              >
                <ClipboardPaste size={14} />
                Paste again
              </Button>
            )}
          </div>
          {!busy && <Recent count={2} inPanel />}
        </>
      ) : (
        <Empty title="Nothing said yet">
          {settings.recording_mode === "ptt" ? "Hold" : "Press"}{" "}
          <Keys keys={settings.hotkey} /> in any app and speak.
        </Empty>
      )}
    </div>
  );
}

function FocusTab() {
  const action = useAction();
  const hub = useApp((s) => s.planner);
  const timer = hub?.timer;
  const active = timerActive(timer);
  const now = useNow(active && timer?.status === "running");
  return (
    <>
      <div className="island-timer">
        {active && timer ? (
          <>
            <p>{timer.title}</p>
            <div className="island-digits numeric">
              <Clock seconds={timerRemaining(timer, now)} />
            </div>
            <progress
              max={phaseSeconds(timer)}
              value={timerProgress(timer, now) * phaseSeconds(timer)}
              aria-label="Focus session progress"
            />
            <span className="sr-only">{timer.status}</span>
            <TimerControls compact />
          </>
        ) : (
          <p className="island-idle">Pick a length and get going.</p>
        )}
      </div>
      <TimerComposer compact />
      {hub?.nextAlarm && (
        <div className="next-alarm">
          <Toggle
            label={hub.nextAlarm.title}
            hint={dateTime(hub.nextAlarm.due, hub.preferences.timezone)}
            checked={hub.nextAlarm.enabled}
            disabled={action.pending}
            onChange={() =>
              void action.run("planner.alarm.toggle", {
                id: hub.nextAlarm!.id,
              })
            }
          />
        </div>
      )}
    </>
  );
}

function AlarmsTab({ add }: { add: () => void }) {
  const action = useAction();
  const alarms = useApp((s) => s.planner?.alarms ?? null);
  return (
    <>
      {alarms?.length ? (
        alarms.map((alarm) => (
          <div className="island-alarm" key={alarm.id}>
            <Toggle
              label={alarm.title}
              hint={dateTime(alarm.due, alarm.timezone)}
              checked={alarm.enabled}
              disabled={action.pending}
              onChange={() =>
                void action.run("planner.alarm.toggle", { id: alarm.id })
              }
            />
          </div>
        ))
      ) : (
        <Empty title="No alarms yet">Add one without leaving your work.</Empty>
      )}
      <Button onClick={add}>
        <Plus size={15} />
        Add alarm
      </Button>
    </>
  );
}
