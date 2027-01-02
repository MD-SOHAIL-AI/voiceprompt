import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Pause,
  Play,
  Square,
} from "lucide-react";
import { native, openLink, request } from "../lib/backend";
import {
  timerActive,
  timerProgress,
  timerRemaining,
  useNow,
} from "../lib/clock";
import { clockTime, dayName, localInput } from "../lib/format";
import { leaves, nextDue } from "../lib/island-state";
import { useRuntime } from "../lib/runtime";
import { useApp } from "../store";
import type { HistoryItem, Notice } from "../types";
import { noticeDescription } from "./Notifications";
import { Clock, Keys, useAction } from "./ui";

/** A word to press, 28 px high. */
export function Act({
  main = false,
  label,
  children,
  ...rest
}: {
  main?: boolean;
  label?: string;
  disabled?: boolean;
  type?: "submit";
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={`act ${main ? "main" : ""}`}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}
/** A sign to press. Its name shows when the mouse rests on it. */
export function IconAct({
  label,
  children,
  ...rest
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      {...rest}
      className="icon-act"
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

const Blank = ({ title, children }: { title: string; children: ReactNode }) => (
  <p className="sheet-blank">
    <b>{title}</b>
    <span>{children}</span>
  </p>
);

/** The last three texts, one at a time. Scroll, or press the count. */
export function VoiceSheet() {
  const action = useAction();
  const connected = useApp((s) => s.connected),
    fatal = useApp((s) => s.error),
    settings = useApp((s) => s.settings)!,
    zone = useApp((s) => s.planner?.preferences.timezone);
  const error = useRuntime("error"),
    detail = useRuntime("detail"),
    failedAudio = useRuntime("failedAudio"),
    working = useRuntime("working"),
    text = useRuntime("latestText"),
    session = useRuntime("deliverySessionId"),
    canPaste = useRuntime("canPastePrevious");
  const [said, setSaid] = useState<HistoryItem[]>([]),
    [at, setAt] = useState(0),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    let alive = true;
    void request<{ items: HistoryItem[] }>("history.list", {
      query: "",
      offset: 0,
    })
      .then(({ items }) => alive && setSaid(items.slice(0, 4)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [text, session]);
  useEffect(() => setAt(0), [text, session]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);
  const turned = useRef(0);
  const busy = working || action.pending;
  if (error || fatal || failedAudio || !connected) {
    const unheard = connected && failedAudio && !error && !fatal;
    return (
      <div className="sheet-problem" role="alert">
        <p>
          {unheard ? (
            <>
              <b>Didn’t catch that.</b> Your recording is kept.
            </>
          ) : (
            (fatal || error || detail).replace(/^\w*(Error|Recording): /, "") ||
            "The speech engine stopped."
          )}
        </p>
        <div className="acts">
          {failedAudio && connected && (
            <>
              <Act
                main
                disabled={busy}
                onClick={() => void action.run("record.retry")}
              >
                Retry
              </Act>
              <Act
                disabled={busy}
                onClick={() => void action.run("record.discard")}
              >
                Discard
              </Act>
            </>
          )}
          {!connected ? (
            <Act main onClick={() => void native("restart_engine")}>
              Restart engine
            </Act>
          ) : (
            <Act
              onClick={() =>
                void native("open_main", {
                  page: unheard ? "Settings" : "Dictation",
                })
              }
            >
              {unheard ? "Check mic" : "Details"}
            </Act>
          )}
        </div>
      </div>
    );
  }
  const pages = leaves(text, said, 3),
    page = pages[Math.min(at, pages.length - 1)];
  if (!page)
    return (
      <Blank title="Nothing said yet">
        {settings.recording_mode === "ptt" ? "Hold" : "Press"}{" "}
        <Keys keys={settings.hotkey} /> in any app and speak.
      </Blank>
    );
  const turn = (by: number) =>
    setAt((old) => Math.max(0, Math.min(pages.length - 1, old + by)));
  const when = page.created_at ? Date.parse(page.created_at) / 1000 : NaN;
  const day = Number.isFinite(when)
    ? dayName(when, Date.now() / 1000, zone)
    : "";
  return (
    <div
      className="sheet-said"
      onWheel={(event) => {
        // A touchpad sends many small steps. One page for each of them is wild.
        const now = performance.now();
        if (Math.abs(event.deltaY) < 4 || now - turned.current < 260) return;
        turned.current = now;
        turn(Math.sign(event.deltaY));
      }}
    >
      <div key={at} role="group" aria-label="Latest transcript">
        <p>{page.text}</p>
        <small>
          <span>
            {[
              page.app,
              day && (day === "Today" ? clockTime(when, zone) : day),
            ]
              .filter(Boolean)
              .join(", ")}
          </span>
          {pages.length > 1 && (
            <button
              title="Show an earlier text"
              onClick={() => setAt((at + 1) % pages.length)}
            >
              {at + 1} of {pages.length}
            </button>
          )}
        </small>
      </div>
      <div className="sheet-side">
        <IconAct
          label={copied ? "Copied" : "Copy"}
          disabled={action.pending}
          onClick={() =>
            void (async () => {
              const whole =
                page.truncated && page.id
                  ? await action.run<HistoryItem>("history.item", {
                      id: page.id,
                    })
                  : page;
              if (
                whole &&
                (await action.run("clipboard.copy", { text: whole.text }))
              )
                setCopied(true);
            })()
          }
        >
          {copied ? (
            <Check size={17} strokeWidth={3} />
          ) : (
            <Copy size={16} strokeWidth={2.2} />
          )}
        </IconAct>
        {at === 0 && canPaste && !!session && (
          <IconAct
            label="Paste again"
            disabled={busy}
            onClick={() =>
              void action.run("dictation.paste", { sessionId: session })
            }
          >
            <ClipboardPaste size={16} strokeWidth={2.2} />
          </IconAct>
        )}
      </div>
    </div>
  );
}

export function TimerSheet() {
  const action = useAction();
  const timer = useApp((s) => s.planner?.timer);
  const active = timerActive(timer);
  const now = useNow(active && timer?.status === "running");
  const [ending, setEnding] = useState(false),
    [title, setTitle] = useState("Focus session"),
    [minutes, setMinutes] = useState("25");
  const change = (name: string) =>
    action.run("planner.timer.action", {
      action: name,
      session: timer!.session,
    });
  if (active && timer && ending)
    return (
      <div className="sheet-problem">
        <p>
          <b>End this session?</b> Your task and alarms stay.
        </p>
        <div className="acts">
          <Act
            main
            disabled={action.pending}
            onClick={() =>
              void change("cancel").then((done) => done && setEnding(false))
            }
          >
            End session
          </Act>
          <Act onClick={() => setEnding(false)}>Keep going</Act>
        </div>
      </div>
    );
  if (active && timer) {
    const running = timer.status === "running",
      gone = timerProgress(timer, now);
    return (
      <div className="sheet-timer">
        <div>
          <strong>
            <Clock seconds={timerRemaining(timer, now)} />
          </strong>
          <small title={timer.title}>{timer.title}</small>
        </div>
        <button
          className="round main"
          aria-label={running ? "Pause" : "Resume"}
          title={running ? "Pause" : "Resume"}
          disabled={action.pending}
          onClick={() => void change(running ? "pause" : "resume")}
        >
          {running ? (
            <Pause size={17} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={16} fill="currentColor" strokeWidth={0} />
          )}
        </button>
        <button
          className="round"
          aria-label="End session"
          title="End session"
          disabled={action.pending}
          onClick={() => setEnding(true)}
        >
          <Square size={13} fill="currentColor" strokeWidth={0} />
        </button>
        <i
          className="sheet-left"
          role="progressbar"
          aria-label="Focus session progress"
          aria-valuenow={Math.round(gone * 100)}
        >
          <i style={{ transform: `scaleX(${(1 - gone).toFixed(4)})` }} />
        </i>
      </div>
    );
  }
  const begin = (length: number) => {
    setEnding(false);
    void action.run("planner.timer.start", {
      title: title.trim() || "Focus session",
      seconds: length * 60,
      mode: "countdown",
      shortBreak: 300,
      longBreak: 900,
      rounds: 4,
      taskId: null,
      replace: false,
      expectedSession: timer?.session,
    });
  };
  return (
    <form
      className="sheet-form"
      onSubmit={(event) => {
        event.preventDefault();
        begin(Number(minutes));
      }}
    >
      <input
        aria-label="Session name"
        maxLength={240}
        value={title}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className="acts">
        {[25, 50].map((length) => (
          <Act
            key={length}
            disabled={action.pending}
            onClick={() => begin(length)}
          >
            {length} min
          </Act>
        ))}
        <span className="own">
          <input
            aria-label="Your own minutes"
            type="number"
            required
            min="0.01"
            step="any"
            value={minutes}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setMinutes(event.target.value)}
          />
          min
        </span>
        <Act main type="submit" disabled={action.pending}>
          Start
        </Act>
      </div>
    </form>
  );
}

const week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function AlarmSheet({
  adding,
  done,
}: {
  adding: boolean;
  done: () => void;
}) {
  const action = useAction();
  const alarms = useApp((s) => s.planner?.alarms ?? null);
  const now = useNow();
  if (adding) return <AlarmForm done={done} />;
  if (!alarms?.length)
    return (
      <Blank title="No alarms yet">Press + to add one right here.</Blank>
    );
  return (
    <ul className="sheet-list">
      {alarms.map((alarm) => {
        const day = dayName(alarm.due, now, alarm.timezone);
        return (
          <li key={alarm.id}>
            <b>{clockTime(alarm.due, alarm.timezone)}</b>
            <span title={alarm.title}>
              {alarm.title}
              {day !== "Today" && <small>{day}</small>}
            </span>
            <input
              className="switch"
              type="checkbox"
              aria-label={`Enable ${alarm.title}`}
              checked={alarm.enabled}
              disabled={action.pending}
              onChange={() =>
                void action.run("planner.alarm.toggle", { id: alarm.id })
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
function AlarmForm({ done }: { done: () => void }) {
  const action = useAction();
  const zone = useApp((s) => s.planner?.preferences.timezone ?? "Asia/Kolkata");
  const [title, setTitle] = useState(""),
    [time, setTime] = useState(() =>
      localInput(Date.now() / 1000 + 3600, zone).slice(11, 16),
    ),
    [days, setDays] = useState<number[]>([]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (
      await action.run("planner.alarm.save", {
        title: title.trim() || "Alarm",
        localDue: nextDue(time, localInput(Date.now() / 1000, zone)),
        weekdays: days,
        enabled: true,
      })
    )
      done();
  }
  return (
    <form className="sheet-form" onSubmit={(event) => void save(event)}>
      <div className="acts">
        <input
          autoFocus
          aria-label="Alarm name"
          placeholder="Name it, like stretch break"
          maxLength={240}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Act main type="submit" disabled={action.pending}>
          Save
        </Act>
      </div>
      <div className="acts">
        <span className="own">
          <input
            aria-label="Time"
            type="time"
            required
            value={time}
            onChange={(event) => setTime(event.target.value)}
          />
        </span>
        <span className="days" role="group" aria-label="Repeat on">
          {week.map((day, index) => (
            <button
              type="button"
              key={day}
              aria-label={day}
              title={day}
              aria-pressed={days.includes(index)}
              onClick={() =>
                setDays(
                  days.includes(index)
                    ? days.filter((d) => d !== index)
                    : [...days, index].sort(),
                )
              }
            >
              {day[0]}
            </button>
          ))}
        </span>
      </div>
    </form>
  );
}

/** "Now", the minutes until a contest, or the time it was due. */
function noticeTime(item: Notice, now: number, zone?: string) {
  const until = (item.contest?.start ?? item.due) - now;
  if (until > 0) return `${Math.max(1, Math.ceil(until / 60))} min`;
  return now - item.due < 120 ? "Now" : clockTime(item.due, zone);
}
export function ReminderSheet() {
  const planner = useApp((s) => s.planner),
    action = useAction();
  const now = useNow();
  const notices = planner?.notifications ?? [];
  const answer = (item: Notice, snooze: boolean) =>
    void action.run("planner.notification.act", {
      id: item.id,
      revision: item.revision,
      snooze,
    });
  if (!notices.length)
    return (
      <Blank title="You’re all caught up">
        Timers, alarms and contests show up here.
      </Blank>
    );
  return (
    <ul className="sheet-list">
      {notices.map((item) => (
        <li key={`${item.id}:${item.revision}`} className={`kind-${item.kind}`}>
          <b>{noticeTime(item, now, planner?.preferences.timezone)}</b>
          {item.url ? (
            <button
              className="sheet-link"
              title={`${item.title}. ${noticeDescription(item, now)}`}
              aria-label={`${item.contest ? "Open contest" : "Open"}: ${item.title}`}
              onClick={() => void openLink(item.url).catch(() => undefined)}
            >
              <span>{item.title}</span>
              <ExternalLink size={13} strokeWidth={2.3} />
            </button>
          ) : (
            <span title={`${item.title}. ${noticeDescription(item, now)}`}>
              {item.title}
            </span>
          )}
          <Act
            label={`Snooze ${item.title} for 5 minutes`}
            disabled={action.pending}
            onClick={() => answer(item, true)}
          >
            5 min
          </Act>
          <IconAct
            label={`Done: ${item.title}`}
            disabled={action.pending}
            onClick={() => answer(item, false)}
          >
            <Check size={17} strokeWidth={2.6} />
          </IconAct>
        </li>
      ))}
    </ul>
  );
}
