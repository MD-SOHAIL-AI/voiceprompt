import { useEffect, useRef } from "react";
import { usePreferences } from "../lib/preferences";
import { drawWave, frameFrom, type WaveMode } from "../lib/wave";
import { useApp } from "../store";

/**
 * The voice, drawn as the logo's V. The newest sound sits in the middle and
 * travels outwards. It paints only when the microphone reports a new level, so
 * an idle or finished recording costs nothing.
 */
export function VoiceWave({
  mode,
  bars = 63,
  sample,
  className = "",
}: {
  mode: WaveMode;
  bars?: number;
  sample?: number[];
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const palette = usePreferences((p) => p.palette),
    appearance = usePreferences((p) => p.appearance);
  useEffect(() => {
    const node = canvas.current;
    const context = node?.getContext("2d");
    if (!node || !context) return;
    const style = getComputedStyle(node);
    const ramp = ["--wave-low", "--wave-mid", "--wave-high"].map((name) =>
      style.getPropertyValue(name).trim(),
    );
    const compact = bars < 40;
    let levels = new Float32Array(bars),
      tick = 0,
      timer: ReturnType<typeof setInterval> | undefined;
    const paint = () => {
      const scale = Math.min(2, devicePixelRatio || 1);
      const width = Math.round(node.clientWidth * scale),
        height = Math.round(node.clientHeight * scale);
      if (!width || !height) return;
      if (node.width !== width || node.height !== height) {
        node.width = width;
        node.height = height;
      }
      drawWave(context, levels, { width, height, ramp, compact, mode, tick });
    };
    const receive = (values: number[]) => {
      levels = frameFrom(levels, values);
      if (!document.hidden) paint();
    };
    if (sample) receive(sample);
    else if (mode === "live") receive(useApp.getState().meter);
    paint();
    const stop =
      mode === "live" && !sample
        ? useApp.subscribe((state, before) => {
            if (state.meter !== before.meter) receive(state.meter);
          })
        : undefined;
    if (
      mode === "busy" &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      timer = setInterval(() => {
        tick++;
        if (!document.hidden) paint();
      }, 90);
    const resize = new ResizeObserver(paint);
    resize.observe(node);
    return () => {
      stop?.();
      clearInterval(timer);
      resize.disconnect();
    };
  }, [mode, bars, sample, palette, appearance]);
  return (
    <canvas
      ref={canvas}
      className={`voice-wave ${className}`}
      role="img"
      aria-label={
        mode === "live"
          ? "Live microphone level"
          : mode === "busy"
            ? "Working"
            : "Microphone inactive"
      }
    />
  );
}
