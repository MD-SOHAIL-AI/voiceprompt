import { useEffect, useRef, useState } from "react";
import type { SceneModule } from "../scenes/types";
import { SceneRunner, type Place, type Voice } from "../scenes/runner";
import { useMotion, usePreferences } from "../lib/preferences";
import { dropStills, stills } from "../lib/stills";
import { useApp } from "../store";
import type { ThemeId } from "../themes";

const modules = import.meta.glob<SceneModule>("../scenes/list/*.ts", {
  import: "default",
});
const loaded = new Map<string, SceneModule>();
async function load(id: ThemeId) {
  const known = loaded.get(id);
  if (known) return known;
  const scene = await modules[`../scenes/list/${id}.ts`]();
  loaded.set(id, scene);
  return scene;
}

/** The living picture behind the app. A still stands in until it is ready. */
export function Scene({
  theme,
  place = "home",
  voice,
  pill = false,
  sample,
  onPicture,
}: {
  theme: ThemeId;
  place?: Place;
  voice: Voice;
  pill?: boolean;
  /** Fixed readings for the preview. */
  sample?: number[];
  /** Draws what moves beside the scene, in the same beat. */
  onPicture?: (time: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    runner = useRef<SceneRunner>(null),
    state = useRef({ place, voice, sample, onPicture });
  const [ready, setReady] = useState(false),
    [attempt, setAttempt] = useState(0);
  const motion = useMotion();
  state.current = { place, voice, sample, onPicture };
  useEffect(() => {
    let closed = false,
      retry: ReturnType<typeof setTimeout>,
      beat: ReturnType<typeof setInterval>;
    setReady(false);
    void load(theme).then((scene) => {
      if (closed || !canvas.current) return;
      const next = new SceneRunner(canvas.current, scene, {
        pill,
        motion,
        detail: () => usePreferences.getState().detail,
        pillShown: () => usePreferences.getState().islandEnabled,
        readings: () => state.current.sample ?? useApp.getState().meter,
        onLost: () => {
          // Graphics drivers restart. Start again, but not for ever.
          if (attempt % 4 < 3)
            retry = setTimeout(() => setAttempt(attempt + 1), 800);
        },
        onPicture: (time) => state.current.onPicture?.(time),
      });
      runner.current = next;
      if (!next.working) {
        // No graphics for the scene. The voice beside it still moves.
        if (state.current.onPicture)
          beat = setInterval(
            () => state.current.onPicture?.(performance.now() / 1000),
            motion ? 50 : 100,
          );
        return;
      }
      next.show(state.current.place, state.current.voice);
      setReady(true);
    });
    return () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(beat);
      runner.current?.dispose();
      runner.current = null;
    };
  }, [theme, motion, pill, attempt]);
  useEffect(() => {
    runner.current?.show(place, voice);
  }, [place, voice]);
  // The still picture stands in for graphics that did not come back. Coming
  // back to the window is a good time to try again.
  useEffect(() => {
    if (ready) return;
    const again = () => {
      if (!document.hidden && runner.current && !runner.current.working)
        setAttempt((n) => n + (4 - (n % 4)));
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [ready]);
  return (
    <div
      className={`scene ${pill ? "for-pill" : ""} ${ready ? "ready" : ""}`}
      aria-hidden="true"
    >
      {(pill ? dropStills : stills)[theme] && (
        <img src={(pill ? dropStills : stills)[theme]} alt="" />
      )}
      <canvas ref={canvas} key={`${theme} ${motion} ${attempt}`} />
    </div>
  );
}
