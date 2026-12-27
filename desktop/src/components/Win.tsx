import { useEffect, useRef, useState } from "react";
import { AudioLines, Clock3, Flame, Palette, Trophy, X } from "lucide-react";
import { duration } from "../lib/voiceprint";
import { plural } from "../lib/format";
import {
  motionAllowed,
  updatePreferences,
  useMotion,
  usePreferences,
} from "../lib/preferences";
import { useRuntime } from "../lib/runtime";
import { useApp } from "../store";
import type { Moment, Runtime } from "../types";
import { isTheme } from "../themes";
import { Button } from "./ui";

/** Seconds saved, only when there is something honest to say. */
export const savedText = (last: Runtime["lastSaved"]) =>
  last && last.saved >= 1 ? `+${duration(last.saved)}` : "";

/** Gives a value only when it arrives while you watch, never an old one. */
export function useArrival<T extends { id: string }>(
  value: T | null | undefined,
  keep: number,
) {
  const seen = useRef<string | undefined>(undefined),
    ready = useApp((s) => !!s.runtime);
  const [shown, setShown] = useState<T | null>(null);
  useEffect(() => {
    if (!ready) return;
    const id = value?.id ?? "";
    if (seen.current === undefined || seen.current === id) {
      seen.current = id;
      return;
    }
    seen.current = id;
    if (!value) return;
    setShown(value);
    const timer = setTimeout(() => setShown(null), keep);
    return () => clearTimeout(timer);
  }, [value?.id, ready]);
  return [shown, () => setShown(null)] as const;
}

/** A number that runs to its new value and stops there. */
export function Count({
  value,
  from = 0,
  format = (n: number) => Math.round(n).toLocaleString(),
}: {
  value: number;
  from?: number;
  format?: (value: number) => string;
}) {
  const box = useRef<HTMLSpanElement>(null),
    at = useRef(from);
  useEffect(() => {
    const start = at.current,
      began = performance.now();
    if (!motionAllowed() || start === value) {
      at.current = value;
      if (box.current) box.current.textContent = format(value);
      return;
    }
    let frame = 0;
    const run = (now: number) => {
      const t = Math.min(1, (now - began) / 700),
        eased = 1 - Math.pow(1 - t, 4);
      at.current = start + (value - start) * eased;
      if (box.current) box.current.textContent = format(at.current);
      if (t < 1) frame = requestAnimationFrame(run);
      else at.current = value;
    };
    frame = requestAnimationFrame(run);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <>
      <span className="sr-only">{format(value)}</span>
      <span ref={box} className="numeric" aria-hidden="true">
        {format(from)}
      </span>
    </>
  );
}

/** Bars of sound that fly out once. It draws for about a second, then never again. */
export function Burst({
  play,
  count = 26,
  power = 1,
  from = [0.5, 0.5],
  fall = 260,
}: {
  /** Another value plays it again. */
  play: string | number;
  count?: number;
  power?: number;
  from?: [number, number];
  fall?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const box = canvas.current;
    if (!box || !motionAllowed()) return;
    const w = box.clientWidth,
      h = box.clientHeight,
      ratio = Math.min(2, devicePixelRatio || 1);
    box.width = w * ratio;
    box.height = h * ratio;
    const c = box.getContext("2d")!,
      style = getComputedStyle(box);
    c.scale(ratio, ratio);
    const inks = ["--burst-1", "--burst-2", "--burst-3"].map((name) =>
      style.getPropertyValue(name).trim(),
    );
    const bits = Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5,
        speed = (150 + Math.random() * 260) * power;
      return {
        x: Math.cos(angle) * speed,
        y: Math.sin(angle) * speed - 70 * power,
        size: 5 + Math.random() * 9,
        turn: angle,
        spin: (Math.random() - 0.5) * 9,
        life: 0.55 + Math.random() * 0.5,
        ink: inks[i % 3],
      };
    });
    let frame = 0,
      began = 0;
    const run = (now: number) => {
      began ||= now;
      const t = (now - began) / 1000 / (0.8 + power * 0.35);
      c.clearRect(0, 0, w, h);
      for (const bit of bits) {
        const k = t / bit.life;
        if (k >= 1) continue;
        const drag = (1 - Math.exp(-t * 4)) / 4;
        c.save();
        c.translate(
          w * from[0] + bit.x * drag,
          h * from[1] + bit.y * drag + fall * t * t * 0.5,
        );
        c.rotate(bit.turn + bit.spin * t);
        c.globalAlpha = 1 - k * k;
        c.fillStyle = bit.ink;
        c.beginPath();
        c.roundRect(-bit.size / 2, -1.6, bit.size, 3.2, 1.6);
        c.fill();
        c.restore();
      }
      if (t < 1.05) frame = requestAnimationFrame(run);
      else box.width = 0;
    };
    frame = requestAnimationFrame(run);
    return () => cancelAnimationFrame(frame);
  }, [play]);
  return <canvas ref={canvas} className="burst" aria-hidden="true" />;
}

const icons: Record<Moment["kind"], typeof Trophy> = {
  words: AudioLines,
  streak: Flame,
  day: Trophy,
  longest: Clock3,
  theme: Palette,
};
export const momentIcon = (moment: Moment) => icons[moment.kind] ?? Trophy;

/** Now and then a dictation is a record. The main window says so, then lets go. */
export function Celebration() {
  const wins = usePreferences((p) => p.wins),
    moment = useRuntime("moment"),
    recording = useRuntime("recording");
  const [shown, close] = useArrival(moment, 9000);
  useMotion();
  if (!shown || recording || wins === "off") return null;
  const Icon = momentIcon(shown),
    theme = shown.theme && isTheme(shown.theme) ? shown.theme : null;
  return (
    <aside className="celebration" role="status">
      {wins === "full" && (
        <Burst play={shown.id} count={64} power={1.7} fall={420} />
      )}
      <span className="celebration-icon">
        <Icon size={26} />
      </span>
      <div>
        <strong>{shown.title}</strong>
        <p>{shown.detail}</p>
      </div>
      <Button
        onClick={() => {
          if (theme) {
            updatePreferences({ theme });
            useApp.setState({ page: "Settings", settingsTab: "Look" });
          } else useApp.getState().setPage("Voiceprint");
          close();
        }}
      >
        {theme ? "Put it on" : "See my voiceprint"}
      </Button>
      <Button tone="ghost" aria-label="Close" onClick={close}>
        <X size={16} />
      </Button>
    </aside>
  );
}

/** The burst belongs to the moment the text lands, not to coming back here. */
let landed = "";
function LandingBurst({ id }: { id: string }) {
  const [fresh] = useState(landed !== id);
  useEffect(() => {
    landed = id;
  }, [id]);
  return fresh ? (
    <Burst play={id} count={14} power={0.5} from={[0.1, 0.5]} />
  ) : null;
}

/** Under a finished text: what it saved, and what today adds up to. */
export function SavedLine() {
  const wins = usePreferences((p) => p.wins),
    last = useRuntime("lastSaved"),
    today = useRuntime("today");
  if (!last || !today || wins === "off") return null;
  const saved = savedText(last);
  return (
    <p className="saved-line">
      {saved && (
        <strong key={last.id} title="Compared with typing 40 words a minute">
          {wins === "full" && <LandingBurst id={last.id} />}
          {saved} saved
        </strong>
      )}
      <span className="so-far">
        <Count
          value={today.words}
          from={Math.max(0, today.words - last.words)}
        />{" "}
        {today.words === 1 ? "word" : "words"} today
      </span>
      {(today.streak ?? 0) > 1 && (
        <span>{plural(today.streak!, "day")} in a row</span>
      )}
    </p>
  );
}
