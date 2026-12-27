import { useEffect, useRef, useState } from "react";
import type { SceneModule } from "../scenes/types";
import { SceneRunner, type Place, type Voice } from "../scenes/runner";
import { useMotion, usePreferences } from "../lib/preferences";
import { stills } from "../lib/stills";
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
}: {
  theme: ThemeId;
  place?: Place;
  voice: Voice;
  pill?: boolean;
  /** Fixed readings for the preview. */
  sample?: number[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    runner = useRef<SceneRunner>(null),
    state = useRef({ place, voice, sample });
  const [ready, setReady] = useState(false),
    [attempt, setAttempt] = useState(0);
  const motion = useMotion();
  state.current = { place, voice, sample };
  useEffect(() => {
    let closed = false,
      retry: ReturnType<typeof setTimeout>;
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
      });
      runner.current = next;
      if (!next.working) return;
      next.show(state.current.place, state.current.voice);
      setReady(true);
    });
    return () => {
      closed = true;
      clearTimeout(retry);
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
      {!pill && stills[theme] && <img src={stills[theme]} alt="" />}
      <canvas ref={canvas} key={`${theme} ${motion} ${attempt}`} />
    </div>
  );
}
