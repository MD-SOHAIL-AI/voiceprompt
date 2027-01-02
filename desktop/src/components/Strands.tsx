import { useEffect, useRef, type RefObject } from "react";
import { useMotion, useTheme } from "../lib/preferences";
import { useApp } from "../store";

/** The scene calls this with every picture it draws. */
export type Beat = RefObject<((time: number) => void) | null>;
const pitch = 3.5,
  height = 36;

/**
 * Your voice on its way into the drop. What you say appears on the right and
 * gets smaller on the way in. It has no clock of its own: the scene in the drop
 * beats for both, so that the window is drawn once for each picture.
 */
export function Strands({
  beat,
  voice,
  count,
  sample,
}: {
  beat: Beat;
  voice: "live" | "busy";
  count: number;
  sample?: number[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    theme = useTheme(),
    motion = useMotion();
  useEffect(() => {
    const box = canvas.current,
      c = box?.getContext("2d");
    if (!box || !c) return;
    const ratio = devicePixelRatio || 1,
      width = count * pitch;
    box.width = Math.round(width * ratio);
    box.height = Math.round(height * ratio);
    const style = getComputedStyle(box),
      ink = c.createLinearGradient(0, 0, width, 0);
    ink.addColorStop(
      0.1,
      style.getPropertyValue("--island-strong").trim() || "#fff",
    );
    ink.addColorStop(0.75, style.color);
    const draw = (time: number) => {
      const readings = sample ?? useApp.getState().meter,
        newest = readings.length - 1,
        pulse = 1.15 - ((time * 0.9) % 1.4);
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, width, height);
      c.fillStyle = ink;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const heard = Number(readings[Math.max(0, newest - (count - 1 - i))]);
        const level =
          voice === "busy"
            ? 0.06 + 0.8 * Math.exp(-(((t - pulse) / 0.16) ** 2))
            : 0.05 + 0.95 * Math.pow(Math.max(0, Math.min(1, heard || 0)), 0.6);
        const way =
          Math.min(1, 0.12 + 1.25 * Math.pow(t, 0.8)) *
          Math.min(1, (1 - t) * 6 + 0.35);
        const h = Math.max(2, 27 * level * way);
        c.globalAlpha = 1 - 0.45 * t * t;
        c.beginPath();
        c.roundRect(i * pitch, (height - h) / 2, 2, h, 1);
        c.fill();
      }
    };
    draw(motion ? 0 : 0.6);
    beat.current = draw;
    return () => {
      if (beat.current === draw) beat.current = null;
    };
  }, [theme, voice, count, motion, sample]);
  return (
    <canvas
      ref={canvas}
      className="strands"
      style={{ width: count * pitch }}
      aria-hidden="true"
    />
  );
}
