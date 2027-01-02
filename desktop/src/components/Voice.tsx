import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { useMotion, usePreferences, useTheme } from "../lib/preferences";
import { dropPicture } from "../lib/drop";
import { Level, Wave } from "../lib/wave";
import { useApp } from "../store";

/** What the floating window does with a voice. */
export type Voice = "rest" | "live" | "busy";
/** One moment of it, for everything that moves. */
interface Moment {
  voice: Voice;
  wave: Wave;
  /** Where the pulse is while speech turns into text: 1 is far, 0 is home. */
  pulse: number;
}
/** The parts of the window that are drawn together, each in its own canvas. */
export interface Stage {
  strands: ((moment: Moment) => void) | null;
  drop: ((moment: Moment, step: number, motion: boolean) => boolean) | null;
  length: number;
}
export type StageRef = RefObject<Stage>;

const height = 36;

/** Real pixels for each CSS pixel, also after a move to another screen. */
export function usePixels() {
  return useSyncExternalStore(
    (changed) => {
      const media = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
      media.addEventListener("change", changed);
      window.addEventListener("resize", changed);
      return () => {
        media.removeEventListener("change", changed);
        window.removeEventListener("resize", changed);
      };
    },
    () => devicePixelRatio || 1,
  );
}
/** The nearest length that ends on a whole pixel. Half ones look soft. */
export const whole = (length: number, pixels: number) =>
  Math.round(length * pixels) / pixels;

/**
 * The one clock of the floating window. It draws with the processor and never
 * asks the graphics card for a scene, because the speech model may be using
 * all of that card at this very moment.
 */
export function useStage(voice: Voice, sample?: number[]): StageRef {
  const stage = useRef<Stage>({ strands: null, drop: null, length: 30 });
  const wave = useRef<Wave>(null);
  wave.current ??= new Wave(new Level());
  const motion = useMotion(),
    light = usePreferences((p) => p.detail === "light");
  useEffect(() => {
    const heard = wave.current!;
    if (voice !== "live") return;
    if (sample) heard.hold(sample);
    // What the last recording left behind is not your voice now.
    else heard.clear();
  }, [voice, sample]);
  useEffect(() => {
    if (sample) return;
    return useApp.subscribe((state, before) => {
      if (state.meter !== before.meter)
        wave.current!.hear(state.meter, state.heard);
    });
  }, [sample]);
  useEffect(() => {
    let frame = 0,
      last = 0,
      time = 0;
    const wanted = !motion ? 100 : light ? 32 : 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const since = last ? now - last : 1000;
      // A little early is on time: screens don't count in whole milliseconds.
      if (since < wanted - 4) return;
      last = now;
      const step = Math.min(0.1, since / 1000);
      time += step;
      if (!sample) wave.current!.play(now);
      const moment = {
        voice,
        wave: wave.current!,
        pulse: motion ? 1.15 - ((time * 0.9) % 1.4) : 0.5,
      };
      stage.current.strands?.(moment);
      const moving = stage.current.drop?.(moment, step, motion);
      // At rest the last picture stays, and nothing runs.
      if (voice === "rest" && !moving) cancelAnimationFrame(frame);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [voice, sample, motion, light]);
  return stage;
}

/** What a loudness looks like. */
const loud = (heard: number) =>
  0.05 + 0.95 * Math.pow(Math.max(0, Math.min(1, heard)), 0.85);
const near = (pulse: number, place: number) =>
  Math.exp(-(((place - pulse) / 0.16) ** 2));

/**
 * The theme, small enough for a fingertip. It is one picture, drawn ahead of
 * time with many samples for each pixel, and it lights up when a word arrives.
 */
export function Drop({ stage, away }: { stage: StageRef; away: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    theme = useTheme(),
    pixels = usePixels();
  useLayoutEffect(() => {
    const box = canvas.current,
      c = box?.getContext("2d");
    if (!box || !c) return;
    let closed = false;
    const mine = stage.current;
    void dropPicture(theme, pixels).then((picture) => {
      if (closed || !picture) return;
      const middle = (height / 2) * pixels;
      let glow = 0,
        reach = 48;
      box.width = picture.whole.width;
      box.height = picture.whole.height;
      const draw = () => {
        c.globalCompositeOperation = "copy";
        c.drawImage(picture.whole, 0, 0);
        if (glow > 0.01) {
          const grown = 1 + 0.07 * glow;
          // The picture itself never changes its size. It would turn soft.
          c.globalCompositeOperation = "lighter";
          c.setTransform(
            grown,
            0,
            0,
            grown,
            middle * (1 - grown),
            middle * (1 - grown),
          );
          c.globalAlpha = 0.6 * glow;
          c.drawImage(picture.light, 0, 0);
          c.resetTransform();
          c.globalAlpha = 1;
        }
        // Towards the words it fades away.
        const fade = c.createLinearGradient(30 * pixels, 0, reach * pixels, 0);
        fade.addColorStop(0, "#000");
        fade.addColorStop(1, "transparent");
        c.globalCompositeOperation = "destination-in";
        c.fillStyle = fade;
        c.fillRect(0, 0, box.width, box.height);
      };
      draw();
      mine.drop = ({ voice, wave, pulse }, step, motion) => {
        const target = !motion
          ? 0
          : voice === "live"
            ? Math.max(0, loud(wave.at(mine.length)) - 0.15)
            : voice === "busy"
              ? near(pulse, 0) * 0.8
              : 0;
        const far = voice === "rest" ? 48 : 66;
        const was = glow + reach;
        glow += (target - glow) * Math.min(1, step * (target > glow ? 16 : 7));
        reach += (far - reach) * Math.min(1, step * 9);
        if (voice === "rest" && glow < 0.01) glow = 0;
        if (Math.abs(far - reach) < 0.2) reach = far;
        if (glow + reach !== was) draw();
        return glow > 0 || reach !== far;
      };
    });
    return () => {
      closed = true;
      mine.drop = null;
    };
  }, [theme, pixels]);
  return (
    <div className={`pill-art ${away ? "away" : ""}`} aria-hidden="true">
      <canvas
        ref={canvas}
        className="drop-art"
        style={{
          width: whole(72, pixels),
          height: whole(height, pixels),
        }}
      />
    </div>
  );
}

/**
 * Your voice on its way into the drop. What you say appears on the right and
 * gets smaller on the way in.
 */
export function Strands({
  stage,
  length,
}: {
  stage: StageRef;
  length: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    theme = useTheme(),
    pixels = usePixels();
  // Every strand and every gap is a whole number of pixels, or some of them
  // would look sharp and some soft.
  const thick = Math.max(2, Math.round(2 * pixels)),
    pitch = thick + Math.max(1, Math.round(1.5 * pixels)),
    count = Math.round((length * pixels) / pitch),
    width = count * pitch,
    tall = Math.round(height * pixels);
  useEffect(() => {
    const box = canvas.current,
      c = box?.getContext("2d");
    if (!box || !c) return;
    box.width = width;
    box.height = tall;
    const style = getComputedStyle(box),
      ink = c.createLinearGradient(0, 0, width, 0);
    ink.addColorStop(
      0.1,
      style.getPropertyValue("--island-strong").trim() || "#fff",
    );
    ink.addColorStop(0.75, style.color);
    const mine = stage.current;
    mine.length = count;
    const draw = ({ voice, wave, pulse }: Moment) => {
      if (voice === "rest") return;
      c.clearRect(0, 0, width, tall);
      c.fillStyle = ink;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const level =
          voice === "busy"
            ? 0.06 + 0.8 * near(pulse, t)
            : loud(wave.at(count - 1 - i));
        const way =
          Math.min(1, 0.12 + 1.25 * Math.pow(t, 0.8)) *
          Math.min(1, (1 - t) * 6 + 0.35);
        // The ends may lie between two pixels. Whole ones would make it tick.
        const long = Math.max(thick, 27 * pixels * level * way);
        c.globalAlpha = 1 - 0.45 * t * t;
        c.beginPath();
        // Two pixels have no room for a round end.
        if (thick > 2)
          c.roundRect(i * pitch, (tall - long) / 2, thick, long, thick / 2);
        else c.rect(i * pitch, (tall - long) / 2, thick, long);
        c.fill();
      }
    };
    mine.strands = draw;
    return () => {
      if (mine.strands === draw) mine.strands = null;
    };
  }, [theme, pixels, count, width, tall]);
  return (
    <canvas
      ref={canvas}
      className="strands"
      style={{
        width: width / pixels,
        height: tall / pixels,
        marginLeft: whole(2, pixels),
      }}
      aria-hidden="true"
    />
  );
}
