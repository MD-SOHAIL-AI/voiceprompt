import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { getCurrentWindow, Window } from "@tauri-apps/api/window";
import {
  AlarmClock,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Check,
  ClipboardPaste,
  Copy,
  Mic,
  MicOff,
  Plus,
  Timer as TimerIcon,
  X,
} from "lucide-react";
import { act, isNative, isPreview, native, useBackend } from "../lib/backend";
import {
  timerActive,
  timerProgress,
  timerRemaining,
  useNow,
} from "../lib/clock";
import { countdown, hotkeyName, plural, wordCount } from "../lib/format";
import {
  covering,
  islandKind,
  islandSize,
  shrinkDelay,
  unseenNotices,
  type IslandKind,
  type IslandSize,
} from "../lib/island-state";
import { isListening, useRuntime } from "../lib/runtime";
import { notify, useApp } from "../store";
import type { Moment, Notice } from "../types";
import { usePreferences, useTheme } from "../lib/preferences";
import { dropStills } from "../lib/stills";
import { Scene } from "./Scene";
import { AppIcon } from "./AppIcon";
import { Burst, momentIcon, savedText, useArrival } from "./Win";
import { Strands, type Beat } from "./Strands";
import {
  Act,
  AlarmSheet,
  IconAct,
  ReminderSheet,
  TimerSheet,
  VoiceSheet,
} from "./IslandSheets";
import { Clock, TimeRing, useAction } from "./ui";

const tabs = [
  ["Voice", Mic, "Dictation"],
  ["Timer", TimerIcon, "Focus timer"],
  ["Alarms", AlarmClock, "Alarms"],
  ["Reminders", Bell, "Notifications"],
] as const;
type Tab = (typeof tabs)[number][0];
/** One line with something to do in it, for a few seconds. */
type Notable = { notice: Notice } | { win: Moment };
const params = new URLSearchParams(location.search);
/** A voice for the design preview. */
const sample = isPreview()
  ? [
      0.1, 0.3, 0.2, 0.5, 0.32, 0.6, 0.42, 0.2, 0.5, 0.82, 0.55, 0.36, 0.7, 0.9,
      0.6, 0.78, 0.4, 0.3, 0.5, 0.7, 0.85, 0.6, 0.4, 0.55, 0.75, 0.9, 0.66,
      0.38, 0.5, 0.78, 0.6, 0.84,
    ]
  : undefined;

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
  const [opened, setOpened] = useState(params.has("panel"));
  const [tab, setTab] = useState<Tab>(
    tabs.find(([name]) => name.toLowerCase() === params.get("panel"))?.[0] ??
      "Voice",
  );
  const [notable, setNotable] = useState<Notable | null>(null),
    [adding, setAdding] = useState(false),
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
            ? "Timer"
            : pending
              ? "Reminders"
              : hub?.nextAlarm
                ? "Alarms"
                : "Voice"),
    );
    setNotable(null);
    setAdding(false);
    setOpened(true);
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
    setOpened(false);
    setNotable(null);
  };
  const fold = () => {
    markPresented();
    setNotable(null);
    setAdding(false);
    setOpened(false);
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
  const calm = !opened && !notable;
  useEffect(() => {
    if (!calm || !connected || !enabled || waiting) return;
    const candidates = unseenNotices(hub, deferred).filter(
      (n) => !presented.current.has(`${n.id}:${n.revision}`),
    );
    if (!candidates.length) return;
    candidates.forEach((n) => presented.current.add(`${n.id}:${n.revision}`));
    showing.current = candidates;
    setNotable({ notice: candidates[0] });
  }, [hub, deferred, calm, connected, enabled, waiting]);
  useEffect(() => {
    if (!enabled) putBack();
  }, [enabled]);
  useEffect(() => {
    if (!notable || !enabled) return;
    const timer = setTimeout(fold, "win" in notable ? 5200 : 8000);
    return () => clearTimeout(timer);
  }, [notable, enabled]);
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

  // A record gets its own line once the window has said that the text landed.
  // VoicePrompt's own window celebrates by itself when it's in front.
  useEffect(() => {
    if (!moment || wins !== "full" || deferred || !calm || !enabled) return;
    let gone = false;
    const show = setTimeout(() => {
      void mainInFront().then((front) => {
        if (!gone && !front) setNotable({ win: moment });
      });
    }, 1500);
    return () => {
      gone = true;
      clearTimeout(show);
    };
  }, [moment?.id, deferred, enabled]);

  const visible =
    ready && enabled && (pinned || kind !== "hidden" || !calm || !!success);
  const shown: LineKind =
    success && !deferred
      ? "success"
      : notable
        ? "win" in notable
          ? "win"
          : "notice"
        : kind;
  // Keep the last line on screen while it fades, then unmount.
  const last = useRef<LineKind>("hidden");
  if (visible) last.current = shown;
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), 170);
    return () => clearTimeout(timer);
  }, [visible]);

  const held = useRef(false);
  const { hover, near } = useHover(visible && !opened, held);
  const words = useRef<HTMLDivElement>(null),
    line = useLength(words);
  const size = islandSize(visible, opened, line);
  const { lean, moved } = useNativeWindow(size, opened, held);
  useFocusLoss(opened, fold);
  const drag = useDragging(!opened, held, moved);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (adding) setAdding(false);
      else fold();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [adding]);

  const theme = useTheme(),
    beat: Beat = useRef(null);
  const listening = useApp((s) => !!s.runtime && isListening(s.runtime)),
    writing = kind === "processing";
  const voice = listening ? "live" : writing ? "busy" : "rest";
  const current = visible ? shown : last.current;
  const face = opened ? undefined : faces[current];
  const at = useRef({ w: 36, h: 36 });
  if (visible) at.current = size;
  if (!visible && !mounted) return null;
  return (
    <div
      className={`island-frame ${visible ? "" : "leaving"}`}
      style={
        {
          "--right": `${lean.right}px`,
          "--up": `${lean.up}px`,
        } as CSSProperties
      }
    >
      <section
        className={`pill kind-${current} ${opened ? "opened" : ""}`}
        {...near}
        style={
          {
            "--w": `${at.current.w}px`,
            "--h": `${at.current.h}px`,
          } as CSSProperties
        }
      >
        {!face && (
          <div className={`pill-art ${voice === "rest" ? "still" : ""}`}>
            {voice === "rest" ? (
              <DropPicture theme={theme} />
            ) : (
              <Scene
                pill
                theme={theme}
                voice={voice}
                sample={voice === "live" ? sample : undefined}
                onPicture={(time) => beat.current?.(time)}
              />
            )}
          </div>
        )}
        {opened && (
          <Sheet tab={tab} adding={adding} done={() => setAdding(false)} />
        )}
        <div className="pill-line" ref={words}>
          {opened ? (
            <Foot
              tab={tab}
              choose={(name) => {
                setTab(name);
                setAdding(false);
                if (name === "Reminders") markPresented();
              }}
              add={() => setAdding(!adding)}
              adding={adding}
              fold={fold}
            />
          ) : (
            <Line
              kind={current}
              success={success}
              notable={notable}
              hover={hover}
              pending={pending}
              drag={drag}
              open={open}
              fold={() => {
                closeMoment();
                fold();
              }}
              presented={markPresented}
              beat={beat}
            />
          )}
        </div>
      </section>
    </div>
  );
}

/** The drop at rest costs nothing: a picture, and no graphics behind it. */
function DropPicture({ theme }: { theme: ReturnType<typeof useTheme> }) {
  return (
    <div className="scene for-pill" aria-hidden="true">
      {dropStills[theme] && <img src={dropStills[theme]} alt="" />}
    </div>
  );
}

/** Resting under the mouse, not passing by. */
function useHover(active: boolean, held: RefObject<boolean>) {
  const [hover, setHover] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const soon = (value: boolean, wait: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // While you drag the window, the mouse seems to leave it.
      if (held.current) soon(value, 200);
      else setHover(value);
    }, wait);
  };
  useEffect(() => {
    if (!active) soon(false, 0);
    return () => clearTimeout(timer.current);
  }, [active]);
  return {
    hover: hover && active,
    near: {
      onPointerEnter: () => soon(true, 90),
      onPointerLeave: () => soon(false, 160),
    },
  };
}

/** The natural length of a line, so that the window can fit its words. */
function useLength(box: RefObject<HTMLElement | null>) {
  const [length, setLength] = useState(36);
  const measure = () => {
    const node = box.current;
    if (!node || node.querySelector(".pill-foot")) return;
    // Not its box on screen: that one shrinks while the window pops up.
    const next = Math.ceil(parseFloat(getComputedStyle(node).width));
    if (next) setLength(next);
  };
  // No list of reasons: any picture can bring other words.
  useLayoutEffect(measure);
  useEffect(() => {
    void document.fonts?.ready.then(measure);
  }, []);
  return length;
}

/** Shape the native window around the visible line, never the other way. */
function useNativeWindow(
  size: IslandSize,
  opened: boolean,
  held: RefObject<boolean>,
) {
  const loaded = useApp((s) => !!s.settings);
  const restored = useRef(false),
    current = useRef<IslandSize>({ mode: "hidden", w: 0, h: 0 });
  const [lean, setLean] = useState({ right: 0, up: 0 });
  const moved = (value: unknown) => {
    const { right = 0, up = 0 } = (value ?? {}) as Partial<typeof lean>;
    setLean((old) =>
      old.right === right && old.up === up ? old : { right, up },
    );
  };
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    const show = async (next: IslandSize) => {
      if (!restored.current) {
        restored.current = true;
        const settings = useApp.getState().settings!;
        await native("restore_island", {
          x: settings.pill_position_x,
          y: settings.pill_position_y,
        });
      }
      // Never pull the window out of the hand that drags it.
      while (held.current && !cancelled)
        await new Promise((resolve) => setTimeout(resolve, 120));
      if (cancelled) return;
      current.current = next;
      const place = await native("island_view", {
        mode: next.mode,
        width: next.w,
        focus: opened,
      });
      if (!cancelled && next.mode !== "hidden") moved(place);
    };
    const from = current.current,
      delay = shrinkDelay(from, size);
    const run = (next: IslandSize) =>
      void show(next).catch((error) => notify(String(error)));
    // The bigger of the two stays until the line has folded. The keyboard goes
    // back to the other app at once.
    if (size.mode !== "hidden") run(delay ? covering(from, size) : size);
    const timer = delay ? setTimeout(() => run(size), delay) : undefined;
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [size.mode, size.w, size.h, opened, loaded]);
  return { lean, moved };
}

function useFocusLoss(active: boolean, onLoss: () => void) {
  const callback = useRef(onLoss);
  callback.current = onLoss;
  useEffect(() => {
    if (!active || !isNative()) return;
    const window = getCurrentWindow();
    let closed = false,
      // Windows can report the end of an earlier focus just after the window
      // opens. Only a focus that it really had can be lost.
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
  /** This press turned into a drag, so it is no click. */
  moved: () => boolean;
  handlers: {
    onPointerDown: (event: ReactPointerEvent) => void;
    onPointerMove: (event: ReactPointerEvent) => void;
  };
};
function useDragging(
  active: boolean,
  held: RefObject<boolean>,
  settled: (lean: unknown) => void,
): Drag {
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Windows answers nothing while the button is still down. */
  const settle = (wait: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void native("remember_island")
        .then((place) => {
          if (!place) return settle(200);
          drag.current = null;
          held.current = false;
          settled(place);
        })
        .catch((error) => {
          held.current = false;
          notify(String(error));
        });
    }, wait);
  };
  useEffect(() => {
    if (!isNative() || !active) return;
    let closed = false,
      off: (() => void) | undefined;
    const window = getCurrentWindow();
    void window
      .onMoved(() => {
        if (drag.current?.moved) settle(250);
      })
      .then((dispose) => {
        if (closed) dispose();
        else off = dispose;
      });
    return () => {
      closed = true;
      clearTimeout(timer.current);
      held.current = false;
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
        if (!isNative()) return;
        held.current = true;
        // Also when it is let go without having moved.
        settle(600);
        void native("drag_island").catch((error) => notify(String(error)));
      },
    },
  };
}

type LineKind = IslandKind | "success" | "notice" | "win";
/** When something happened, the drop turns into a plain sign of it. */
const faces: Partial<Record<LineKind, "good" | "bad" | "due" | "ink">> = {
  success: "good",
  win: "good",
  error: "bad",
  notice: "due",
  delivery: "ink",
};

function Line({
  kind,
  success,
  notable,
  hover,
  pending,
  drag,
  open,
  fold,
  presented,
  beat,
}: {
  kind: LineKind;
  success: string;
  notable: Notable | null;
  hover: boolean;
  pending: number;
  drag: Drag;
  open: (tab?: Tab) => void;
  fold: () => void;
  presented: () => void;
  beat: Beat;
}) {
  const action = useAction();
  const hub = useApp((s) => s.planner),
    connected = useApp((s) => s.connected),
    settings = useApp((s) => s.settings)!,
    text = useRuntime("latestText"),
    detail = useRuntime("detail"),
    canPaste = useRuntime("canPastePrevious"),
    session = useRuntime("deliverySessionId"),
    ready = useRuntime("ready"),
    target = useRuntime("target"),
    command = useRuntime("command"),
    reason = useRuntime("insertionReason"),
    error = useRuntime("error"),
    failedAudio = useRuntime("failedAudio"),
    saved = useRuntime("lastSaved"),
    wins = usePreferences((p) => p.wins);
  const timer = hub?.timer,
    alarm = hub?.nextAlarm;
  const now = useNow(
    (kind === "focus" && timer?.status === "running") || kind === "alarm",
  );
  const toggling = settings.recording_mode === "toggle";
  const notice = notable && "notice" in notable ? notable.notice : null,
    win = notable && "win" in notable ? notable.win : null;
  const answer = async (snooze: boolean) => {
    if (
      notice &&
      (await action.run("planner.notification.act", {
        id: notice.id,
        revision: notice.revision,
        snooze,
      }))
    )
      fold();
  };
  let label = ready
      ? "VoicePrompt is ready. Open the floating window"
      : "VoicePrompt is not ready yet. Open the floating window",
    body: ReactNode = hover && (
      <span className="pill-say quiet">
        {ready ? (
          <>
            {toggling ? "Press" : "Hold"} <b>{hotkeyName(settings.hotkey)}</b>
          </>
        ) : (
          "Not ready"
        )}
      </span>
    ),
    sign: ReactNode = null,
    actions: ReactNode = null,
    press: () => void = () => open();
  if (kind === "success") {
    label = command?.message ?? success;
    sign = <Check size={19} strokeWidth={3.2} />;
    body = (
      <span className="pill-say">
        <span className="pill-text">
          {command?.message ??
            `${success || "Done"} ${plural(wordCount(text), "word")}`}
        </span>
        {!command && wins !== "off" && savedText(saved) && (
          <strong className="pill-saved">{savedText(saved)}</strong>
        )}
      </span>
    );
  } else if (kind === "recording") {
    label = toggling
      ? `Listening. Click to finish. ${pending} pending reminders.`
      : `Listening. ${pending} pending reminders.`;
    // Never open the window here: it would take the cursor away from the
    // app that is about to receive the text.
    press = () => {
      if (toggling) void action.run("record.stop");
    };
    body = (
      <>
        <Strands beat={beat} voice="live" count={30} sample={sample} />
        <PillElapsed />
      </>
    );
    actions = (
      <IconAct
        label="Cancel recording"
        disabled={action.pending}
        onClick={() => void action.run("record.cancel")}
      >
        <X size={16} strokeWidth={2.4} />
      </IconAct>
    );
  } else if (kind === "processing") {
    label = target ? `Writing the text for ${target.name}` : "Writing";
    body = (
      <>
        <Strands beat={beat} voice="busy" count={14} />
        <span className="pill-say">
          {target ? (
            <>
              <AppIcon name={target.name} kind={target.kind} size={16} />
              <span className="pill-text">{target.name}</span>
            </>
          ) : (
            "Writing"
          )}
        </span>
      </>
    );
  } else if (kind === "preparing") {
    label = "Preparing the speech model";
    body = <span className="pill-say">Preparing</span>;
  } else if (kind === "delivery") {
    label = `Text needs insertion. ${detail} Open Dictation to paste or copy your transcript.`;
    sign = <ClipboardPaste size={17} strokeWidth={2.2} />;
    press = () => void native("open_main", { page: "Dictation" });
    body = (
      <span className="pill-say">
        {reason === "manual_mode" ? "Text ready" : "Not pasted"}
      </span>
    );
    const copy = () => void action.run("clipboard.copy", { text });
    actions =
      canPaste && !!session ? (
        <>
          <Act
            main
            disabled={action.pending}
            onClick={() =>
              void action.run("dictation.paste", { sessionId: session })
            }
          >
            Paste
          </Act>
          <IconAct label="Copy" disabled={action.pending} onClick={copy}>
            <Copy size={16} strokeWidth={2.2} />
          </IconAct>
        </>
      ) : (
        <Act main disabled={action.pending} onClick={copy}>
          Copy
        </Act>
      );
  } else if (kind === "error") {
    const unheard = connected && failedAudio && !error;
    label = `${unheard ? detail : error || "VoicePrompt needs attention."} Open the floating window`;
    sign = unheard ? (
      <MicOff size={17} strokeWidth={2.2} />
    ) : (
      <AlertTriangle size={17} strokeWidth={2.3} />
    );
    body = (
      <span className="pill-say">
        {!connected
          ? "Engine stopped"
          : unheard
            ? "Didn’t catch that"
            : failedAudio
              ? "Recording kept"
              : "Needs you"}
      </span>
    );
    actions = !connected ? (
      <Act main onClick={() => void native("restart_engine")}>
        Restart
      </Act>
    ) : failedAudio ? (
      <>
        <Act
          main
          disabled={action.pending}
          onClick={() => void action.run("record.retry")}
        >
          Retry
        </Act>
        <IconAct
          label="Discard recording"
          disabled={action.pending}
          onClick={() => void action.run("record.discard")}
        >
          <X size={16} strokeWidth={2.4} />
        </IconAct>
      </>
    ) : null;
  } else if (kind === "notice" && notice) {
    label = `${notice.title}. ${notice.detail}. Open reminders`;
    sign =
      notice.kind === "alarm" ? (
        <AlarmClock size={17} strokeWidth={2.3} />
      ) : (
        <Bell size={17} strokeWidth={2.3} />
      );
    press = () => {
      presented();
      open("Reminders");
    };
    body = (
      <span className="pill-say">
        <span className="pill-text">{notice.title}</span>
      </span>
    );
    actions = (
      <>
        <Act
          label="Snooze for 5 minutes"
          disabled={action.pending}
          onClick={() => void answer(true)}
        >
          5 min
        </Act>
        <Act main disabled={action.pending} onClick={() => void answer(false)}>
          Done
        </Act>
      </>
    );
  } else if (kind === "win" && win) {
    const Icon = momentIcon(win);
    label = `${win.title}. ${win.detail} Open Voiceprint`;
    sign = <Icon size={18} strokeWidth={2.4} />;
    press = () => {
      fold();
      void native("open_main", { page: "Voiceprint" });
    };
    body = (
      <span className="pill-say">
        <span className="pill-text">{win.title}</span>
      </span>
    );
  } else if (kind === "focus" && timer) {
    const left = timerRemaining(timer, now);
    label = `${timer.title}, ${countdown(left)} remaining, ${timer.status}`;
    body = (
      <span className="pill-time">
        <Clock seconds={left} />
      </span>
    );
  } else if (kind === "alarm" && alarm) {
    const left = alarm.due - now;
    const long = left >= 3600;
    const words = long
      ? `${Math.floor(left / 3600)} h ${Math.floor((left % 3600) / 60)} m`
      : countdown(left);
    label = `${alarm.title}, ${words} until alarm`;
    body = (
      <span className="pill-say">
        <AlarmClock size={16} strokeWidth={2.3} className="due" />
        {long ? words : <Clock seconds={left} />}
      </span>
    );
  } else if (kind === "notifications") {
    label = `${pending} pending reminders. Open the floating window`;
    body = (
      <span className="pill-say">
        <Bell size={16} strokeWidth={2.3} className="due" />
        {plural(pending, "reminder")}
      </span>
    );
  }
  const face = faces[kind];
  return (
    <>
      <button
        className="island-capsule"
        aria-label={label}
        onClick={() => {
          if (!drag.moved()) press();
        }}
        {...drag.handlers}
      >
        <span className={`drop ${face ? `face ${face}` : ""}`}>
          {sign && <i key={kind}>{sign}</i>}
          {kind === "focus" && timer && (
            <TimeRing
              size={36}
              value={timerProgress(timer, now)}
              paused={timer.status === "paused"}
            />
          )}
          {kind === "preparing" && <TimeRing size={36} value={0.74} />}
          {pending > 0 && ["hidden", "focus", "alarm"].includes(kind) && (
            <span className="pending-dot" />
          )}
        </span>
        {body && (
          <span className="pill-words" key={kind}>
            {body}
          </span>
        )}
      </button>
      {actions && <span className="pill-actions">{actions}</span>}
      {(win || (kind === "success" && !command)) && wins === "full" && (
        <Burst
          play={win?.id ?? saved?.id ?? "done"}
          count={win ? 30 : 18}
          power={win ? 0.8 : 0.62}
          from={[0.08, 0.5]}
          fall={60}
        />
      )}
    </>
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
function PillElapsed() {
  const seconds = useApp((s) => Math.floor(s.runtime?.elapsedSeconds ?? 0));
  return (
    <span className="pill-time">
      <Clock seconds={seconds} />
    </span>
  );
}

/** The row that stays where the closed line was. */
function Foot({
  tab,
  choose,
  add,
  adding,
  fold,
}: {
  tab: Tab;
  choose: (tab: Tab) => void;
  add: () => void;
  adding: boolean;
  fold: () => void;
}) {
  const pending = useApp((s) => s.planner?.pendingCount ?? 0);
  return (
    <div className="pill-foot">
      <button
        className="drop"
        aria-label="Fold up the floating window"
        onClick={fold}
      />
      <div
        className="island-tabs"
        role="tablist"
        aria-label="Floating controls"
      >
        {tabs.map(([name, Icon], index) => (
          <button
            id={`tab-${name}`}
            key={name}
            role="tab"
            aria-label={
              name === "Reminders" && pending
                ? `Reminders, ${pending} waiting`
                : name
            }
            title={tab === name ? undefined : name}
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
              const [next] = tabs[(target + tabs.length) % tabs.length];
              choose(next);
              document.getElementById(`tab-${next}`)?.focus();
            }}
          >
            <Icon size={16} strokeWidth={2.2} />
            {tab === name && <span>{name}</span>}
            {name === "Reminders" && tab !== name && pending > 0 && (
              <i>{pending > 9 ? "9+" : pending}</i>
            )}
          </button>
        ))}
      </div>
      {tab === "Alarms" && (
        <IconAct
          label={adding ? "Back to the alarms" : "Add alarm"}
          onClick={add}
        >
          <Plus
            size={17}
            strokeWidth={2.4}
            className={adding ? "turned" : undefined}
          />
        </IconAct>
      )}
      <IconAct
        label="Open VoicePrompt"
        onClick={() => {
          fold();
          void native("open_main", {
            page: tabs.find(([name]) => name === tab)![2],
          });
        }}
      >
        <ArrowUpRight size={17} strokeWidth={2.2} />
      </IconAct>
    </div>
  );
}

function Sheet({
  tab,
  adding,
  done,
}: {
  tab: Tab;
  adding: boolean;
  done: () => void;
}) {
  const toast = useApp((s) => s.toast);
  return (
    <div
      className="island-sheet"
      role="tabpanel"
      id="island-body"
      aria-labelledby={`tab-${tab}`}
      key={tab}
    >
      {tab === "Voice" && <VoiceSheet />}
      {tab === "Timer" && <TimerSheet />}
      {tab === "Alarms" && <AlarmSheet adding={adding} done={done} />}
      {tab === "Reminders" && <ReminderSheet />}
      {toast && (
        <div className="island-toast" role="status" title={toast}>
          {toast}
        </div>
      )}
    </div>
  );
}
