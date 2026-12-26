import { useEffect, useState, type FormEvent } from "react";
import { useUnsavedChanges } from "../lib/updates";
import {
  Check,
  Edit3,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Timer as TimerIcon,
  Trash2,
} from "lucide-react";
import { act, navigate, request } from "../lib/backend";
import {
  clockTime,
  countdown,
  dateTime,
  dayName,
  localInput,
  untilText,
} from "../lib/format";
import {
  timerActive,
  timerProgress,
  timerRemaining,
  useNow,
} from "../lib/clock";
import { notify, useApp } from "../store";
import type { Alarm, Task } from "../types";
import {
  Button,
  Clock,
  Empty,
  Field,
  Modal,
  Toggle,
  useAction,
} from "../components/ui";

export function usePaged<T>(kind: string, initial: T[], total: number) {
  const [offset, setOffset] = useState(0);
  const [previous, setPrevious] = useState<number[]>([]);
  const [items, setItems] = useState<T[]>([]);
  const revision = useApp((s) => s.mutation);
  useEffect(() => {
    if (offset >= total && offset) {
      setOffset(0);
      setPrevious([]);
    }
  }, [offset, total]);
  useEffect(() => {
    let alive = true;
    if (offset)
      void request<{ items: T[] }>("planner.page", { kind, offset })
        .then((result) => {
          if (alive) setItems(result.items);
        })
        .catch((error) => notify(String(error)));
    return () => {
      alive = false;
    };
  }, [kind, offset, total, revision]);
  const visible = offset ? items : initial;
  return {
    items: visible,
    footer:
      offset || total > visible.length ? (
        <div className="pagination">
          <Button
            disabled={!offset}
            onClick={() => {
              setOffset(previous.at(-1) ?? 0);
              setPrevious(previous.slice(0, -1));
            }}
          >
            Previous
          </Button>
          <span>
            {total ? offset + 1 : 0}–{Math.min(offset + visible.length, total)}{" "}
            of {total}
          </span>
          <Button
            disabled={!visible.length || offset + visible.length >= total}
            onClick={() => {
              setPrevious([...previous, offset]);
              setOffset(offset + visible.length);
              setItems([]);
            }}
          >
            Next
          </Button>
        </div>
      ) : null,
  };
}

export function TasksPage() {
  const planner = useApp((s) => s.planner);
  const action = useAction();
  const now = useNow();
  const [quick, setQuick] = useState(""),
    [editing, setEditing] = useState<Task | "new" | null>(null),
    [removing, setRemoving] = useState<Task | null>(null);
  useUnsavedChanges(Boolean(quick.trim()), "task entry");
  const paged = usePaged<Task>(
    "task",
    planner?.tasks ?? [],
    planner?.counts.tasks ?? 0,
  );
  if (!planner)
    return (
      <Empty title="Tasks are unavailable">
        Your planner data has been kept. Check Dictation for the storage error.
      </Empty>
    );
  const open = paged.items.filter((task) => !task.done),
    done = paged.items.filter((task) => task.done);
  const row = (task: Task) => (
    <li key={task.id} className={task.done ? "done" : ""}>
      <button
        className="task-check"
        aria-label={`${task.done ? "Reopen" : "Complete"} ${task.title}`}
        disabled={action.pending}
        onClick={() =>
          void action.run("planner.task.complete", { id: task.id })
        }
      >
        <Check size={14} strokeWidth={3.2} />
      </button>
      <div className="task-body">
        <strong>{task.title}</strong>
        {task.notes && <p>{task.notes}</p>}
      </div>
      {task.due !== null && (
        <span
          className={`task-due numeric ${!task.done && task.due < now ? "late" : ""}`}
        >
          {dateTime(task.due, planner.preferences.timezone)}
        </span>
      )}
      <div className="row-actions">
        {!task.done && (
          <Button
            tone="ghost"
            aria-label={`Start timer for ${task.title}`}
            title="Focus on this"
            onClick={() => {
              useApp.setState({ focusTask: task });
              navigate("Focus timer");
            }}
          >
            <TimerIcon size={16} />
          </Button>
        )}
        <Button
          tone="ghost"
          aria-label={`Edit ${task.title}`}
          title="Edit"
          onClick={async () => {
            const detail = await action.run<Task>("planner.item", {
              kind: "task",
              id: task.id,
            });
            if (detail) setEditing(detail);
          }}
        >
          <Edit3 size={16} />
        </Button>
        <Button
          tone="ghost"
          aria-label={`Delete ${task.title}`}
          title="Delete"
          onClick={() => setRemoving(task)}
        >
          <Trash2 size={16} />
        </Button>
      </div>
    </li>
  );
  return (
    <section>
      <header className="page-heading">
        <h1>Tasks</h1>
        <Button tone="ghost" onClick={() => setEditing("new")}>
          <Plus size={16} />
          Add with details
        </Button>
      </header>
      <form
        className="quick-entry"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await action.run("planner.task.save", { title: quick }))
            setQuick("");
        }}
      >
        <input
          aria-label="New task"
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          placeholder="What do you need to do?"
          required
          maxLength={240}
        />
        <Button
          tone="primary"
          type="submit"
          disabled={action.pending || !quick.trim()}
        >
          Add task
        </Button>
      </form>
      {open.length > 0 && <ul className="task-list">{open.map(row)}</ul>}
      {done.length > 0 && (
        <>
          <h2 className="task-done-heading">Done</h2>
          <ul className="task-list">{done.map(row)}</ul>
        </>
      )}
      {!paged.items.length && (
        <Empty title="Nothing on your list">
          Add a task above. You can start a focus timer from any of them.
        </Empty>
      )}
      {paged.footer}
      {editing && (
        <TaskEditor
          task={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          zone={planner.preferences.timezone}
        />
      )}
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Delete this task?"
        description="Its pending reminders will be dismissed. Other tasks are kept."
      >
        <p>{removing?.title}</p>
        <div className="button-row">
          <Button
            tone="danger"
            disabled={action.pending}
            onClick={async () => {
              if (
                await action.run("planner.delete", {
                  kind: "task",
                  id: removing?.id,
                })
              )
                setRemoving(null);
            }}
          >
            Delete task
          </Button>
          <Button onClick={() => setRemoving(null)}>Cancel</Button>
        </div>
      </Modal>
    </section>
  );
}
function TaskEditor({
  task,
  zone,
  onClose,
}: {
  task?: Task;
  zone: string;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(task?.title ?? ""),
    [notes, setNotes] = useState(task?.notes ?? ""),
    [due, setDue] = useState(task?.due ? localInput(task.due, zone) : "");
  const action = useAction();
  return (
    <Modal open onClose={onClose} title={task ? "Edit task" : "Add task"}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await action.run("planner.task.save", {
              id: task?.id,
              title,
              notes,
              localDue: due || null,
              due: null,
            })
          )
            onClose();
        }}
      >
        <Field label="Task">
          <input
            autoFocus
            required
            maxLength={240}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Notes">
          <textarea
            rows={5}
            maxLength={10000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        <Field label="Reminder" hint={`Optional · ${zone}`}>
          <input
            type="datetime-local"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </Field>
        <div className="button-row">
          <Button tone="primary" type="submit" disabled={action.pending}>
            Save task
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
}

export function TimerControls({ compact = false }: { compact?: boolean }) {
  const timer = useApp((s) => s.planner?.timer);
  const action = useAction();
  const [ending, setEnding] = useState(false);
  if (!timer || !timerActive(timer)) return null;
  const change = (name: string) =>
    action.run("planner.timer.action", {
      action: name,
      session: timer.session,
    });
  return (
    <>
      <div className={`button-row ${compact ? "timer-buttons-compact" : ""}`}>
        <Button
          tone="primary"
          disabled={action.pending}
          onClick={() =>
            void change(timer.status === "running" ? "pause" : "resume")
          }
        >
          {timer.status === "running" ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
          {timer.status === "running" ? "Pause" : "Resume"}
        </Button>
        {!compact && (
          <Button
            disabled={action.pending}
            onClick={() => void change("restart")}
          >
            <RotateCcw size={15} />
            Restart
          </Button>
        )}
        <Button disabled={action.pending} onClick={() => setEnding(true)}>
          <Square size={14} />
          End session
        </Button>
      </div>
      <Modal
        open={ending}
        onClose={() => setEnding(false)}
        title="End this focus session?"
        description="The timer stops. Your task and scheduled alarms are kept."
      >
        <div className="button-row">
          <Button
            tone="danger"
            disabled={action.pending}
            onClick={async () => {
              if (await change("cancel")) setEnding(false);
            }}
          >
            End session
          </Button>
          <Button onClick={() => setEnding(false)}>Keep going</Button>
        </div>
      </Modal>
    </>
  );
}

export function TimerComposer({ compact = false }: { compact?: boolean }) {
  const focusTask = useApp((s) => s.focusTask),
    timer = useApp((s) => s.planner?.timer);
  const action = useAction();
  const [title, setTitle] = useState(focusTask?.title ?? "Focus session"),
    [minutes, setMinutes] = useState(25),
    [mode, setMode] = useState("countdown"),
    [shortBreak, setShortBreak] = useState(5),
    [longBreak, setLongBreak] = useState(15),
    [rounds, setRounds] = useState(4),
    [custom, setCustom] = useState(!compact),
    [replacement, setReplacement] = useState<Record<string, unknown> | null>(
      null,
    );
  const timerDraft = JSON.stringify({
    title,
    minutes,
    mode,
    shortBreak,
    longBreak,
    rounds,
  });
  const [savedTimerDraft, setSavedTimerDraft] = useState(timerDraft);
  useUnsavedChanges(timerDraft !== savedTimerDraft, "focus timer changes");
  useEffect(() => {
    if (focusTask) setTitle(focusTask.title);
  }, [focusTask]);
  async function begin(duration = minutes, replace = false) {
    const params = {
      title,
      seconds: duration * 60,
      mode,
      shortBreak: shortBreak * 60,
      longBreak: longBreak * 60,
      rounds,
      taskId: focusTask?.id ?? null,
      replace,
      expectedSession: timer?.session,
    };
    if (!replace && timer && ["running", "paused"].includes(timer.status)) {
      setReplacement(params);
      return;
    }
    if (await action.run("planner.timer.start", params)) {
      notify("Focus session started.");
      setSavedTimerDraft(timerDraft);
      useApp.setState({ focusTask: null });
    }
  }
  return (
    <>
      <div className={compact ? "quick-timer" : "timer-composer"}>
        {compact && (
          <>
            <h3>Quick timer</h3>
            <div className="preset-row">
              <Button disabled={action.pending} onClick={() => void begin(25)}>
                25 min
              </Button>
              <Button disabled={action.pending} onClick={() => void begin(50)}>
                50 min
              </Button>
              <Button aria-expanded={custom} onClick={() => setCustom(!custom)}>
                Custom
              </Button>
            </div>
          </>
        )}
        {custom && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void begin();
            }}
          >
            {!compact && (
              <div
                className="preset-row"
                role="group"
                aria-label="Common durations"
              >
                {[15, 25, 45, 60, 90].map((value) => (
                  <Button
                    key={value}
                    aria-pressed={minutes === value}
                    onClick={() => setMinutes(value)}
                  >
                    {value} min
                  </Button>
                ))}
              </div>
            )}
            <Field label="Session name">
              <input
                required
                maxLength={240}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <div className="form-grid">
              <Field label="Duration (minutes)">
                <input
                  type="number"
                  required
                  min="0.01"
                  step="any"
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                />
              </Field>
              {!compact && (
                <Field label="Timer mode">
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    <option value="countdown">Single session</option>
                    <option value="pomodoro">Pomodoro cycles</option>
                  </select>
                </Field>
              )}
            </div>
            {!compact && mode === "pomodoro" && (
              <div className="form-grid three">
                <Field label="Short break (min)">
                  <input
                    type="number"
                    required
                    min="1"
                    value={shortBreak}
                    onChange={(e) => setShortBreak(Number(e.target.value))}
                  />
                </Field>
                <Field label="Long break (min)">
                  <input
                    type="number"
                    required
                    min="1"
                    value={longBreak}
                    onChange={(e) => setLongBreak(Number(e.target.value))}
                  />
                </Field>
                <Field label="Work rounds">
                  <input
                    type="number"
                    required
                    min="1"
                    max="100"
                    value={rounds}
                    onChange={(e) => setRounds(Number(e.target.value))}
                  />
                </Field>
              </div>
            )}
            {focusTask && <p className="muted">Linked to {focusTask.title}</p>}
            <Button tone="primary" type="submit" disabled={action.pending}>
              <Play size={15} fill="currentColor" />
              Start focus session
            </Button>
          </form>
        )}
      </div>
      <Modal
        open={!!replacement}
        onClose={() => setReplacement(null)}
        title="Replace the current timer?"
        description="Starting this session will end the current timer. Scheduled alarms are kept."
      >
        <p>{timer?.title}</p>
        <div className="button-row">
          <Button
            tone="primary"
            disabled={action.pending}
            onClick={async () => {
              if (
                replacement &&
                (await action.run("planner.timer.start", {
                  ...replacement,
                  replace: true,
                }))
              ) {
                setReplacement(null);
                useApp.setState({ focusTask: null });
              }
            }}
          >
            Replace timer
          </Button>
          <Button onClick={() => setReplacement(null)}>
            Keep current timer
          </Button>
        </div>
      </Modal>
    </>
  );
}

const phaseNames: Record<string, string> = {
  work: "Focus",
  short_break: "Short break",
  long_break: "Long break",
  finished: "Finished",
};
const beats = 60;
/** Sixty blades, one falling dark for each sixtieth of the session. */
function TimeBlades({ value }: { value: number }) {
  const spent = Math.floor(value * beats);
  return (
    <div
      className="time-blades"
      role="progressbar"
      aria-label="Focus session progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      {Array.from({ length: beats }, (_, i) => (
        <i
          key={i}
          className={
            i < spent ? "spent" : i === spent && value > 0 ? "now" : ""
          }
          style={{
            transform: `translateY(${(1 - Math.abs(i - (beats - 1) / 2) / (beats / 2)) * 26}px) skewY(${i < beats / 2 ? 30 : -30}deg)`,
          }}
        />
      ))}
    </div>
  );
}

export function FocusPage() {
  const planner = useApp((s) => s.planner),
    task = useApp((s) => s.focusTask);
  const timer = planner?.timer;
  const active = timerActive(timer);
  const now = useNow(active && timer?.status === "running");
  if (!planner) return <Empty title="Focus timer is unavailable" />;
  const left = active && timer ? timerRemaining(timer, now) : 0;
  return (
    <section>
      <header className="page-heading">
        <h1>Focus timer</h1>
        {active && timer?.mode === "pomodoro" && (
          <span className="muted">
            Round {Math.min(timer.rounds, timer.completed + 1)} of{" "}
            {timer.rounds}
          </span>
        )}
      </header>
      {active && timer ? (
        <div className={`focus-session ${timer.status} phase-${timer.phase}`}>
          <h2>{timer.title}</h2>
          <p className="muted">
            {timer.status === "paused"
              ? "Paused"
              : `${phaseNames[timer.phase]} until ${clockTime(timer.ends_at, planner.preferences.timezone)}`}
          </p>
          <div
            className="timer-digits numeric"
            role="timer"
            aria-label={`${countdown(left)} remaining`}
          >
            <Clock seconds={left} />
          </div>
          <TimeBlades value={timerProgress(timer, now)} />
          <TimerControls />
        </div>
      ) : (
        <div className="focus-start">
          <h2>{task ? task.title : "Give one thing your attention"}</h2>
          <p className="muted">
            The countdown stays on the floating pill while you work.
          </p>
        </div>
      )}
      {active ? (
        <details className="next-session">
          <summary>Start a different session</summary>
          <TimerComposer />
        </details>
      ) : (
        <TimerComposer />
      )}
    </section>
  );
}

export function AlarmsPage() {
  const planner = useApp((s) => s.planner),
    action = useAction();
  const now = useNow();
  const [editing, setEditing] = useState<Alarm | "new" | null>(null),
    [removing, setRemoving] = useState<Alarm | null>(null);
  const paged = usePaged<Alarm>(
    "alarm",
    planner?.alarms ?? [],
    planner?.counts.alarms ?? 0,
  );
  if (!planner) return <Empty title="Alarms are unavailable" />;
  return (
    <section>
      <header className="page-heading">
        <h1>Alarms</h1>
        <Button tone="primary" onClick={() => setEditing("new")}>
          <Plus size={16} />
          Add alarm
        </Button>
      </header>
      <div className="alarm-list">
        {paged.items.map((alarm) => (
          <article
            className={`alarm-item ${alarm.enabled ? "" : "off"}`}
            key={alarm.id}
          >
            <time className="numeric">
              {clockTime(alarm.due, alarm.timezone)}
            </time>
            <div>
              <strong>{alarm.title}</strong>
              <p className="muted">
                {alarm.enabled && alarm.due > now
                  ? `${dayName(alarm.due, now, alarm.timezone)}, ${untilText(alarm.due - now)}`
                  : "Off"}{" "}
                ·{" "}
                {alarm.weekdays.length === 7
                  ? "Every day"
                  : alarm.weekdays.length
                    ? alarm.weekdays
                        .map(
                          (day) =>
                            ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][
                              day
                            ],
                        )
                        .join(", ")
                    : "One time"}
              </p>
            </div>
            <Toggle
              label={`Enable ${alarm.title}`}
              checked={alarm.enabled}
              onChange={() =>
                void action.run("planner.alarm.toggle", { id: alarm.id })
              }
              disabled={action.pending}
            />
            <Button
              tone="ghost"
              aria-label={`Edit ${alarm.title}`}
              onClick={() => setEditing(alarm)}
            >
              <Edit3 size={16} />
            </Button>
            <Button
              tone="ghost"
              aria-label={`Delete ${alarm.title}`}
              onClick={() => setRemoving(alarm)}
            >
              <Trash2 size={16} />
            </Button>
          </article>
        ))}
        {!paged.items.length && (
          <Empty title="No alarms scheduled">
            Add one and the floating pill counts down to it.
          </Empty>
        )}
      </div>
      {paged.footer}
      <p className="page-footnote">
        Alarms work while VoicePrompt runs in the tray and Windows is awake.
        Missed reminders are recovered when you return.
      </p>
      {editing && (
        <AlarmEditor
          alarm={editing === "new" ? undefined : editing}
          zone={planner.preferences.timezone}
          onClose={() => setEditing(null)}
        />
      )}
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Delete this alarm?"
        description="Its pending reminders will also be dismissed."
      >
        <p>{removing?.title}</p>
        <div className="button-row">
          <Button
            tone="danger"
            disabled={action.pending}
            onClick={async () => {
              if (
                await action.run("planner.delete", {
                  kind: "alarm",
                  id: removing?.id,
                })
              )
                setRemoving(null);
            }}
          >
            Delete alarm
          </Button>
          <Button onClick={() => setRemoving(null)}>Cancel</Button>
        </div>
      </Modal>
    </section>
  );
}

export function AlarmEditor({
  alarm,
  zone,
  onClose,
}: {
  alarm?: Alarm;
  zone: string;
  onClose: () => void;
}) {
  const action = useAction();
  const [title, setTitle] = useState(alarm?.title ?? ""),
    [due, setDue] = useState(
      localInput(
        alarm && alarm.due > Date.now() / 1000
          ? alarm.due
          : Date.now() / 1000 + 3600,
        zone,
      ),
    ),
    [weekdays, setWeekdays] = useState<number[]>(alarm?.weekdays ?? []),
    [enabled, setEnabled] = useState(alarm?.enabled ?? true);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      await action.run("planner.alarm.save", {
        id: alarm?.id,
        title: title.trim() || "Alarm",
        localDue: due,
        weekdays,
        enabled,
      })
    )
      onClose();
  }
  return (
    <Modal open onClose={onClose} title={alarm ? "Edit alarm" : "Add alarm"}>
      <form onSubmit={(e) => void submit(e)}>
        <Field label="Alarm name">
          <input
            autoFocus
            placeholder="For example, stretch break"
            maxLength={240}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Date and time" hint={zone}>
          <input
            required
            type="datetime-local"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </Field>
        <fieldset className="weekday-field">
          <legend>Repeat on</legend>
          <div>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
              (day, index) => (
                <label key={day}>
                  <input
                    type="checkbox"
                    checked={weekdays.includes(index)}
                    onChange={(e) =>
                      setWeekdays(
                        e.target.checked
                          ? [...weekdays, index]
                          : weekdays.filter((d) => d !== index),
                      )
                    }
                  />
                  <span>{day}</span>
                </label>
              ),
            )}
          </div>
          <small>Leave all days clear for a one-time alarm.</small>
        </fieldset>
        <Toggle label="Alarm enabled" checked={enabled} onChange={setEnabled} />
        <div className="button-row">
          <Button tone="primary" type="submit" disabled={action.pending}>
            Save alarm
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
}
