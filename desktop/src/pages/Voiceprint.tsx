import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ImageDown, Play, ZoomIn } from "lucide-react";
import { request } from "../lib/backend";
import { clockTime, plural } from "../lib/format";
import { motionAllowed, useMotion, useTheme } from "../lib/preferences";
import { useRuntime } from "../lib/runtime";
import { saveFile } from "../lib/save";
import {
  dayAt,
  dayTones,
  dayDate,
  dayIndex,
  drawPicture,
  drawWave,
  duration,
  focusOn,
  hold,
  longDay,
  loudness,
  place,
  savedSeconds,
  smooth,
  spans,
  waveOf,
  type Colours,
  type Lens,
  type Motion,
  type Summary,
  type Use,
  type View,
  type VoiceDay,
  type Wave,
  type Zoom,
} from "../lib/voiceprint";
import { notify } from "../store";
import { Button } from "../components/ui";
import { providerName, useText } from "../lib/providers";

const zooms = Object.keys(spans) as Zoom[];
/** The view that suits how much there is to see. */
const suited = (wave: Wave): Zoom =>
  wave.today - wave.first > 40 ? "Year" : "Month";
const nearest = (span: number) =>
  zooms.reduce((best, zoom) =>
    Math.abs(Math.log(spans[zoom] / span)) <
    Math.abs(Math.log(spans[best] / span))
      ? zoom
      : best,
  );

function colours(): Colours & { display: string } {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(`--${name}`).trim();
  return {
    tones: dayTones(read("live"), read("background"), read("mark-2")),
    quiet: read("wave-quiet") || read("accent"),
    loud: read("live"),
    bright: read("text"),
    muted: read("muted"),
    ground: read("background"),
    font: read("text-font"),
    display: read("display"),
  };
}

function useSummary() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const last = useRuntime("lastSaved")?.id;
  const load = useCallback(() => {
    void request<Summary>("stats.summary")
      .then(setSummary)
      .catch(() => undefined);
  }, []);
  useEffect(load, [load, last]);
  return { summary, load };
}

export function VoiceprintPage() {
  const { summary, load } = useSummary();
  if (!summary) return <section aria-busy="true" />;
  return <Voiceprint summary={summary} reload={load} />;
}

function Voiceprint({
  summary,
  reload,
}: {
  summary: Summary;
  reload: () => void;
}) {
  const wave = useMemo(() => waveOf(summary), [summary]);
  const [chosen, setChosen] = useState(wave.today),
    [zoom, setZoom] = useState<Zoom>(() => suited(wave)),
    [replay, setReplay] = useState(0);
  const moving = useMotion();
  const day = wave.days.get(chosen),
    totals = useMemo(() => {
      let words = 0,
        saved = 0;
      for (const day of summary.days) {
        words += day.words;
        saved += savedSeconds(day.words, day.seconds, summary.typingSpeed);
      }
      return { words, saved };
    }, [summary]);
  async function picture() {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 900;
    const theme = colours();
    drawPicture(
      canvas.getContext("2d")!,
      wave,
      focusOn(wave, suited(wave), wave.today),
      theme,
      theme.display,
      {
        title: "My voiceprint",
        lines: [
          { value: totals.words.toLocaleString(), label: "words spoken" },
          { value: duration(totals.saved), label: "saved from typing" },
          { value: String(summary.streak.best), label: "days, best streak" },
        ],
        foot: "VoicePrompt",
      },
    );
    const data = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/png"),
    );
    try {
      const said =
        data && (await saveFile("My voiceprint.png", "Picture", data));
      if (said) notify(said);
    } catch {
      notify("The picture could not be saved there. Try another folder.");
    }
  }
  return (
    <section className="voiceprint" aria-labelledby="page-title">
      <header className="page-heading">
        <h1 id="page-title">Voiceprint</h1>
        <div className="button-row">
          <div className="segments" role="group" aria-label="Show">
            {zooms.map((name) => (
              <button
                key={name}
                aria-pressed={zoom === name}
                onClick={() => setZoom(name)}
              >
                {name}
              </button>
            ))}
          </div>
          {moving && wave.days.size > 2 && (
            <Button
              onClick={() => {
                setZoom(suited(wave));
                setChosen(wave.today);
                setReplay((n) => n + 1);
              }}
            >
              <Play size={14} fill="currentColor" />
              Replay
            </Button>
          )}
          {wave.days.size > 0 && (
            <Button onClick={() => void picture()}>
              <ImageDown size={16} />
              Save picture
            </Button>
          )}
        </div>
      </header>
      <WaveCanvas
        wave={wave}
        speed={summary.typingSpeed}
        chosen={chosen}
        zoom={zoom}
        replay={replay}
        onChoose={setChosen}
        onZoom={setZoom}
      />
      <DayFacts
        index={chosen}
        day={day}
        today={wave.today}
        speed={summary.typingSpeed}
        empty={!wave.days.size}
        onOpen={zoom === "Day" ? undefined : () => setZoom("Day")}
      />
      <div className="figures">
        <Streak summary={summary} wave={wave} />
        <dl className="totals">
          <div>
            <dt>Words spoken</dt>
            <dd>{totals.words.toLocaleString()}</dd>
          </div>
          <div
            title={`Compared with typing ${summary.typingSpeed} words a minute`}
          >
            <dt>Saved from typing</dt>
            <dd>{duration(totals.saved)}</dd>
          </div>
          {summary.best && (
            <div>
              <dt>Best day</dt>
              <dd>
                <button onClick={() => setChosen(dayIndex(summary.best!.date))}>
                  {summary.best.words.toLocaleString()} words
                </button>
              </dd>
            </div>
          )}
          {summary.longest > 0 && (
            <div>
              <dt>Longest dictation</dt>
              <dd>{plural(summary.longest, "word")}</dd>
            </div>
          )}
        </dl>
      </div>
      {summary.recap && <Recap recap={summary.recap} />}
      <CloudUse use={summary.use} />
      <DayTable summary={summary} reload={reload} />
    </section>
  );
}

const quiet = (): Motion => ({
  rise: Infinity,
  sweep: 0,
  ripples: [],
  growing: new Map(),
  light: -1,
  drift: 0,
});
/** The threads drift this long after anything happens, then come to rest. */
const awake = 14;

function WaveCanvas({
  wave,
  speed,
  chosen,
  zoom,
  replay,
  onChoose,
  onZoom,
}: {
  wave: Wave;
  speed: number;
  chosen: number;
  zoom: Zoom;
  replay: number;
  onChoose: (day: number) => void;
  onZoom: (zoom: Zoom) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    tip = useRef<HTMLDivElement>(null),
    counter = useRef<HTMLDivElement>(null);
  const theme = useTheme(),
    moving = useMotion();
  const own = useRef({
    wave,
    chosen,
    view: focusOn(wave, zoom, chosen) as View,
    from: null as View | null,
    goal: focusOn(wave, zoom, chosen) as View,
    turn: 1,
    lens: { x: 0, power: 0 } as Lens,
    pointer: null as number | null,
    motion: quiet(),
    replaying: false,
    frame: 0,
    last: 0,
    colours: null as Colours | null,
    drag: null as { x: number; at: number; moved: boolean } | null,
    idle: 0,
    drawn: 0,
  }).current;
  own.wave = wave;
  own.chosen = chosen;

  const paint = useCallback(
    (now: number) => {
      own.frame = 0;
      const box = canvas.current;
      if (!box) return;
      const width = box.clientWidth,
        height = box.clientHeight,
        ratio = Math.min(2, window.devicePixelRatio || 1);
      if (!width || !height) return;
      if (
        box.width !== Math.round(width * ratio) ||
        box.height !== Math.round(height * ratio)
      ) {
        box.width = Math.round(width * ratio);
        box.height = Math.round(height * ratio);
      }
      const step = Math.min(0.05, own.last ? (now - own.last) / 1000 : 0.016);
      own.last = now;
      const { motion, lens } = own;
      let busy = false,
        drifting = false;
      if (own.turn < 1 && own.from) {
        own.turn = Math.min(1, own.turn + step / 0.62);
        const t = smooth(own.turn);
        // Spans are felt as ratios, so they are crossed as ratios.
        const span = own.from.span * Math.pow(own.goal.span / own.from.span, t);
        const part =
          own.from.span === own.goal.span
            ? t
            : (own.from.span - span) / (own.from.span - own.goal.span);
        own.view = {
          span,
          at: own.from.at + (own.goal.at - own.from.at) * part,
        };
        busy = true;
      }
      if (motion.rise !== Infinity) {
        motion.rise += step;
        if (motion.rise > motion.sweep + 1) {
          motion.rise = Infinity;
          own.replaying = false;
          motion.light = 0;
        }
        busy = true;
      }
      if (motion.light >= 0) {
        motion.light += step;
        if (motion.light > 3.6) motion.light = -1;
        busy = true;
      }
      motion.ripples = motion.ripples.filter((ripple) => {
        ripple.age += step;
        return ripple.age < 2.4;
      });
      for (const [day, change] of motion.growing) {
        change.age += step;
        if (change.age > 1.2) motion.growing.delete(day);
      }
      if (motion.ripples.length || motion.growing.size) busy = true;
      if (motionAllowed() && own.idle < awake) {
        own.idle += step;
        motion.drift += step * smooth((awake - own.idle) / 3);
        // Drifting alone needs half the frames.
        if (!busy && own.turn >= 1 && own.pointer === null) own.drawn ^= 1;
        else own.drawn = 0;
        drifting = true;
      } else own.drawn = 0;
      const wanted =
        own.pointer !== null && own.view.span > 45 && !own.replaying ? 1 : 0;
      if (own.pointer !== null) {
        const gap = own.pointer - lens.x;
        lens.x =
          lens.power < 0.02
            ? own.pointer
            : lens.x + gap * Math.min(1, step * 18);
        if (Math.abs(gap) > 0.4) busy = true;
      }
      if (Math.abs(wanted - lens.power) > 0.004) {
        lens.power += (wanted - lens.power) * Math.min(1, step * 11);
        busy = true;
      } else lens.power = wanted;

      if (own.drawn && !busy) {
        own.frame = requestAnimationFrame(paint);
        return;
      }
      const c = box.getContext("2d")!;
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      own.colours ??= colours();
      drawWave(c, width, height, own.wave, own.view, own.colours, {
        motion,
        lens,
        chosen: own.replaying ? null : own.chosen,
      });
      const label = tip.current;
      if (label) {
        const x =
          (place(own.chosen, own.view, width, lens) +
            place(own.chosen + 1, own.view, width, lens)) /
          2;
        const seen = !own.replaying && own.view.span > 3 && x > 0 && x < width;
        label.style.opacity = seen ? "1" : "0";
        const half = label.offsetWidth / 2 + 4;
        label.style.transform = `translateX(${Math.max(half, Math.min(width - half, x))}px) translateX(-50%)`;
        const words = own.wave.days.get(own.chosen)?.words ?? 0;
        const tall = (height - 26) / 2 - 14;
        label.style.bottom = `${Math.min(height - 26, (height + 26) / 2 + loudness(words, own.wave.most) * tall + 8)}px`;
      }
      const count = counter.current;
      if (count) {
        count.style.opacity = own.replaying ? "1" : "0";
        if (own.replaying) {
          const start = Math.max(
              own.wave.first,
              Math.floor(own.view.at - own.view.span / 2),
            ),
            reached = Math.min(
              own.wave.today,
              start +
                ((motion.rise - 0.2) / motion.sweep) * (own.wave.today - start),
            );
          let words = 0;
          for (const [day, { words: spoken }] of own.wave.days)
            if (day <= reached) words += spoken;
          count.firstElementChild!.textContent = words.toLocaleString();
          count.lastElementChild!.textContent = dayDate(
            Math.floor(reached),
          ).toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          });
        }
      }
      if (busy || drifting) own.frame = requestAnimationFrame(paint);
      else own.last = 0;
    },
    [own],
  );
  const wake = useCallback(() => {
    own.idle = 0;
    if (!own.frame) own.frame = requestAnimationFrame(paint);
  }, [own, paint]);
  const go = useCallback(
    (goal: View, jump = false) => {
      own.goal = goal;
      if (jump || !motionAllowed()) {
        own.view = goal;
        own.turn = 1;
      } else if (goal.at !== own.view.at || goal.span !== own.view.span) {
        own.from = own.view;
        own.turn = 0;
      }
      wake();
    },
    [own, wake],
  );
  const ripple = (at: number, power: number) => {
    if (motionAllowed()) own.motion.ripples.push({ at, age: 0, power });
  };

  // It rises from the first day to today when the page opens.
  useEffect(() => {
    if (motionAllowed()) {
      own.motion.rise = 0;
      own.motion.sweep = 0.9;
      ripple(own.wave.today + 0.5, 0.8);
    }
    wake();
    const watch = new ResizeObserver(() => wake());
    watch.observe(canvas.current!);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(own.frame);
      own.frame = 0;
      own.last = 0;
    };
  }, []);
  useEffect(() => {
    own.colours = null;
    // The page sets its colours in the same turn, so read them after it.
    const later = setTimeout(() => {
      own.colours = null;
      wake();
    }, 60);
    void document.fonts?.ready.then(wake);
    return () => clearTimeout(later);
  }, [theme, moving]);
  // A dictation lands while the page is open: its day grows, and is heard.
  const before = useRef(wave);
  useEffect(() => {
    const old = before.current;
    before.current = wave;
    if (old === wave) return;
    const was = old.days.get(wave.today)?.words ?? 0,
      is = wave.days.get(wave.today)?.words ?? 0;
    if (is !== was && motionAllowed()) {
      own.motion.growing.set(wave.today, {
        from: loudness(was, wave.most),
        age: 0,
      });
      own.motion.light = 0;
      ripple(wave.today + 0.5, 1);
    }
    wake();
  }, [wave]);
  const level = useRef(zoom);
  useEffect(() => {
    if (level.current === zoom && nearest(own.goal.span) === zoom) return;
    level.current = zoom;
    go(focusOn(own.wave, zoom, own.chosen));
  }, [zoom]);
  useEffect(() => {
    // Follow a day that was chosen outside the picture.
    const { at, span } = own.goal;
    if (span <= 1.5) go(focusOn(own.wave, "Day", chosen));
    else if (chosen < at - span / 2 || chosen + 1 > at + span / 2 + 0.6)
      go(hold(own.wave, { at: chosen + 0.5, span }));
    else wake();
  }, [chosen]);
  useEffect(() => {
    if (!replay) return;
    own.motion.rise = 0;
    own.motion.sweep = 5.5;
    own.motion.ripples = [];
    own.motion.light = -1;
    own.replaying = true;
    go(focusOn(own.wave, suited(own.wave), own.wave.today));
  }, [replay]);

  const at = (event: { clientX: number }) => {
    const box = canvas.current!.getBoundingClientRect();
    return (
      ((event.clientX - box.left) / box.width) * canvas.current!.clientWidth
    );
  };
  const pick = (x: number) =>
    Math.max(
      Math.min(own.wave.first, own.wave.today - 6),
      Math.min(
        own.wave.today,
        dayAt(x, own.view, canvas.current!.clientWidth, own.lens),
      ),
    );
  const closer = (day: number) => {
    const next = zooms[zooms.indexOf(nearest(own.goal.span)) + 1];
    onChoose(day);
    if (next) onZoom(next);
  };
  const move = (event: PointerEvent) => {
    const x = at(event);
    if (own.drag) {
      const away = x - own.drag.x;
      if (Math.abs(away) > 5) own.drag.moved = true;
      if (own.drag.moved && own.view.span < spans.Year) {
        const width = canvas.current!.clientWidth;
        own.view = own.goal = hold(own.wave, {
          span: own.view.span,
          at: own.drag.at - (away / width) * own.view.span,
        });
        own.turn = 1;
      }
    } else if (event.pointerType === "mouse") {
      own.pointer = moving ? x : null;
      if (own.view.span > 3) onChoose(pick(x));
    }
    wake();
  };
  const keys = (event: KeyboardEvent) => {
    const step = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowDown: -7,
      ArrowUp: 7,
      PageDown: -30,
      PageUp: 30,
    }[event.key];
    const first = Math.min(wave.first, wave.today),
      go = (day: number) =>
        onChoose(Math.max(first, Math.min(wave.today, day)));
    if (step) go(chosen + step);
    else if (event.key === "Home") go(first);
    else if (event.key === "End") go(wave.today);
    else if (event.key === "Enter" || event.key === "+" || event.key === "=")
      closer(chosen);
    else if (event.key === "-" || event.key === "Escape") {
      const wider = zooms[zooms.indexOf(zoom) - 1];
      if (wider) onZoom(wider);
      else return;
    } else return;
    event.preventDefault();
  };
  const day = wave.days.get(chosen);
  return (
    <div
      className="wave"
      role="slider"
      tabIndex={0}
      aria-label="Your days"
      aria-valuemin={Math.min(wave.first, wave.today)}
      aria-valuemax={wave.today}
      aria-valuenow={chosen}
      aria-valuetext={`${longDay(chosen)}, ${
        day?.words
          ? `${plural(day.words, "word")}, ${duration(savedSeconds(day.words, day.seconds, speed))} saved`
          : "nothing said"
      }`}
      onKeyDown={keys}
    >
      <canvas
        ref={canvas}
        onPointerMove={move}
        onPointerDown={(event) => {
          own.drag = { x: at(event), at: own.view.at, moved: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          const drag = own.drag;
          own.drag = null;
          if (!drag || drag.moved || own.view.span <= 3) return;
          const day = pick(at(event));
          onChoose(day);
          ripple(day + 0.5, 0.55);
          wake();
        }}
        onPointerCancel={() => (own.drag = null)}
        onPointerLeave={() => {
          own.pointer = null;
          wake();
        }}
        onDoubleClick={(event) => closer(pick(at(event)))}
        onWheel={(event) => {
          if (event.deltaX) {
            own.view = own.goal = hold(own.wave, {
              span: own.view.span,
              at: own.view.at + (event.deltaX / 900) * own.view.span,
            });
            own.turn = 1;
            wake();
          }
        }}
      />
      <div className="wave-tip" ref={tip} aria-hidden="true">
        <strong>{day?.words ? plural(day.words, "word") : "Quiet"}</strong>
        <span>
          {dayDate(chosen).toLocaleDateString(undefined, {
            weekday: "short",
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          })}
        </span>
      </div>
      <div className="wave-key" aria-hidden="true">
        Morning
        <i
          style={{
            background: `linear-gradient(90deg, ${colours().tones.join(", ")})`,
          }}
        />
        Night
      </div>
      <div className="wave-count" ref={counter} aria-hidden="true">
        <strong />
        <span />
      </div>
    </div>
  );
}

function DayFacts({
  index,
  day,
  today,
  speed,
  empty,
  onOpen,
}: {
  index: number;
  day: VoiceDay | undefined;
  today: number;
  speed: number;
  empty: boolean;
  onOpen?: () => void;
}) {
  if (empty)
    return (
      <div className="day-facts">
        <p>
          <strong>Your wave starts here.</strong> Every day you talk becomes a
          peak. The more you say, the taller and brighter it gets.
        </p>
      </div>
    );
  const saved = day ? savedSeconds(day.words, day.seconds, speed) : 0,
    busiest = day?.hours.length
      ? day.hours.indexOf(Math.max(...day.hours))
      : -1;
  const cloud = Object.entries(day?.use ?? {})
    .map(([id, use]) => `${providerName(id)}: ${useText(id, use)}`)
    .join(", ");
  return (
    <div className="day-facts">
      <h2>{index === today ? "Today" : longDay(index)}</h2>
      {day?.words ? (
        <p>
          {[
            plural(day.words, "word"),
            saved >= 1 && `${duration(saved)} saved`,
            busiest >= 0 &&
              `most around ${clockTime(index * 86400 + busiest * 3600, "UTC")}`,
            day.app && `mainly in ${day.app}`,
          ]
            .filter(Boolean)
            .join(", ")}
          .{cloud && ` ${cloud}.`}
        </p>
      ) : (
        <p>{index === today ? "Nothing said yet." : "A quiet day."}</p>
      )}
      {onOpen && !!day?.hours.length && (
        <Button tone="ghost" onClick={onOpen}>
          <ZoomIn size={15} />
          Open this day
        </Button>
      )}
    </div>
  );
}

function Streak({ summary, wave }: { summary: Summary; wave: Wave }) {
  const { current, best, today } = summary.streak;
  const week = Array.from({ length: 7 }, (_, i) => wave.today - 6 + i);
  return (
    <div className="streak">
      <div className="streak-count">
        <strong className="numeric">{current}</strong>
        <span>
          {current === 1 ? "day" : "days"} in a row
          <small>
            {best > current ? `Your best is ${best}. ` : ""}Two days off a week
            are free.
          </small>
        </span>
      </div>
      <ol aria-label="The last seven days">
        {week.map((day) => {
          const spoke = !!wave.days.get(day)?.words,
            open = day === wave.today && !today;
          const name = dayDate(day).toLocaleDateString(undefined, {
            weekday: "long",
            timeZone: "UTC",
          });
          return (
            <li
              key={day}
              className={spoke ? "spoke" : open ? "open" : "rest"}
              title={`${name}: ${spoke ? "you talked" : open ? "still open" : "rest day"}`}
            >
              <span className="sr-only">
                {name}:{" "}
                {spoke ? "you talked" : open ? "still open" : "rest day"}
              </span>
              <i aria-hidden="true" />
              <small aria-hidden="true">{name[0]}</small>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Recap({ recap }: { recap: NonNullable<Summary["recap"]> }) {
  const most = Math.max(...recap.words),
    monday = dayIndex(recap.monday),
    best = recap.words.indexOf(most),
    // Good news only. A slower week is nobody's business.
    more = recap.before
      ? Math.round((recap.total / recap.before - 1) * 100)
      : 0;
  return (
    <section className="recap" aria-labelledby="recap-title">
      <div>
        <h2 id="recap-title">Last week</h2>
        <p>
          <strong>{plural(recap.total, "word")}</strong> on{" "}
          {plural(recap.days, "day")}, and {duration(recap.saved)} saved.{" "}
          {longDay(monday + best).split(/[ ,]/)[0]} was the loudest
          {recap.app ? `, mostly in ${recap.app}` : ""}.
          {more >= 5 ? ` That's ${more}% more than the week before.` : ""}
        </p>
      </div>
      <ol aria-hidden="true">
        {recap.words.map((words, i) => (
          <li key={i} className={i === best ? "best" : ""}>
            <i style={{ height: `${Math.max(3, (words / most) * 58)}px` }} />
            <small>
              {dayDate(monday + i).toLocaleDateString(undefined, {
                weekday: "narrow",
                timeZone: "UTC",
              })}
            </small>
          </li>
        ))}
      </ol>
    </section>
  );
}

function CloudUse({ use }: { use: Summary["use"] }) {
  const ids = Object.keys(use);
  if (!ids.length) return null;
  const row = (id: string, amount: Use) => useText(id, amount) || "0";
  return (
    <section className="cloud-use" aria-labelledby="cloud-title">
      <h2 id="cloud-title">Cloud use</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Provider</th>
            <th scope="col">Today</th>
            <th scope="col">This week</th>
            <th scope="col">All time</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => (
            <tr key={id}>
              <th scope="row">{providerName(id)}</th>
              <td>{row(id, use[id].today)}</td>
              <td>{row(id, use[id].week)}</td>
              <td>{row(id, use[id].all)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        This counts what VoicePrompt used. The same key in another app is not in
        here.
      </p>
    </section>
  );
}

function DayTable({
  summary,
  reload,
}: {
  summary: Summary;
  reload: () => void;
}) {
  const [open, setOpen] = useState(false),
    [asking, setAsking] = useState(false),
    [shown, setShown] = useState(31);
  const days = summary.days.filter((day) => day.words).reverse();
  if (!days.length) return null;
  return (
    <details
      className="day-table"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>See the days as a list</summary>
      {open && (
        <>
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Words</th>
                <th scope="col">Saved</th>
                <th scope="col">Dictations</th>
              </tr>
            </thead>
            <tbody>
              {days.slice(0, shown).map((day) => (
                <tr key={day.date}>
                  <th scope="row">{longDay(dayIndex(day.date))}</th>
                  <td>{day.words.toLocaleString()}</td>
                  <td>
                    {duration(
                      savedSeconds(day.words, day.seconds, summary.typingSpeed),
                    )}
                  </td>
                  <td>{day.recordings}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="button-row">
            {days.length > shown && (
              <Button onClick={() => setShown((n) => n + 62)}>
                Show more days
              </Button>
            )}
            {asking ? (
              <>
                <Button
                  tone="danger"
                  onClick={() =>
                    void request("stats.clear")
                      .then(() => {
                        setAsking(false);
                        reload();
                      })
                      .catch(() => undefined)
                  }
                >
                  Erase every count
                </Button>
                <Button tone="ghost" onClick={() => setAsking(false)}>
                  Keep them
                </Button>
              </>
            ) : (
              <Button tone="ghost" onClick={() => setAsking(true)}>
                Erase my counts
              </Button>
            )}
          </div>
          <p className="muted">
            Only counts, kept on this computer. Saved time compares talking with
            typing {summary.typingSpeed} words a minute.
          </p>
        </>
      )}
    </details>
  );
}
