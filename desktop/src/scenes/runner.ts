import {
  arrange,
  bars,
  cameraFor,
  createPainter,
  dropCamera,
  frameFor,
  resting,
  travelling,
  type Painter,
} from "./engine";
import type { Mood, SceneModule } from "./types";

export type Voice = "rest" | "live" | "busy";
/** Reading is Home with a finished text on it. */
export type Place = "home" | "reading" | "page";
export interface RunnerOptions {
  pill?: boolean;
  /** The floating window shows your voice while another app is in front. */
  pillShown?: () => boolean;
  /** Loudness readings, oldest first. */
  readings: () => ArrayLike<number>;
  /** Off for people who asked for less motion. */
  motion: boolean;
  /** Read for every picture, so that a change shows at once. */
  detail?: () => Detail;
  onLost?: () => void;
  /** Called with every picture, so that what moves beside it keeps its rhythm. */
  onPicture?: (time: number) => void;
}

export type Detail = "sharp" | "light";

/** How much of the graphics card's time a scene may take. While you talk, the
 *  speech model may be using the same card, so the scene steps back. */
export const share = { idle: 0.34, talking: 0.17 };
/** Steps down from the screen's own sharpness, for graphics that can't keep up. */
export const ladder = [1, 0.85, 0.7, 0.6];
const smooth = 1000 / 60,
  steady = 1000 / 30;

/**
 * Milliseconds between pictures. Sixty pictures a second whenever somebody looks
 * at the scene and the graphics have time for it; every second one otherwise,
 * because an even rhythm looks smoother than a faster one that stumbles.
 */
export function pace(state: {
  motion: boolean;
  pill: boolean;
  /** The doors or the camera are on their way somewhere. */
  moving: boolean;
  /** This window has the keyboard. */
  front: boolean;
  talking: boolean;
  /** The processor draws the scene. */
  soft: boolean;
  detail: Detail;
  /** Milliseconds of graphics time for one picture, once known. */
  cost?: number;
  /** Pictures kept coming late. */
  late?: boolean;
}) {
  if (!state.motion) return 100;
  if (state.pill) return state.detail === "light" ? 50 : 33;
  if (!state.front) return 80;
  if (state.soft) return 33;
  if (state.detail === "light") return state.moving ? 15 : 33;
  if (state.late) return 33;
  const allowed = state.talking && !state.moving ? share.talking : share.idle;
  return (state.cost ?? 0) / smooth <= allowed ? 15 : 33;
}

/** A light picture, or one that the processor draws, is never larger than this. */
const lightPixels = 700_000;
/** Beyond this the eye gains nothing, however large the screen. */
const mostPixels = 5_000_000;
export function sharpness(
  width: number,
  height: number,
  screen: number,
  step: number,
  detail: Detail,
) {
  const area = Math.max(1, width * height);
  return detail === "light"
    ? Math.min(
        Math.min(1.25, screen) * 0.8 * ladder[step],
        Math.sqrt(lightPixels / area),
      )
    : Math.min(screen, Math.sqrt(mostPixels / area)) * ladder[step];
}

/**
 * The sharpest step that thirty pictures a second have time for. The pictures
 * become fewer before they become softer.
 */
export function stepFor(cost: number, step: number, talking: boolean) {
  const full = cost / ladder[step] ** 2;
  const allowed = (talking ? share.talking : share.idle) * steady;
  // A sharper step needs some room to spare, or the picture would flicker.
  const fits = (at: number) =>
    full * ladder[at] ** 2 <= allowed * (at < step ? 0.8 : 1.15);
  const found = ladder.findIndex((_, at) => fits(at));
  return found < 0 ? ladder.length - 1 : found;
}
const settled = 0.0015;
/** A quiet window keeps drifting this long after the last sign of its user. */
const attention = 25_000;

/**
 * Draws one scene and decides when to stop. A picture that has nothing left to
 * say costs nothing: the loop ends, and the last frame stays on screen.
 */
export class SceneRunner {
  private painter: Painter | null;
  private frame = 0;
  private pause?: ReturnType<typeof setTimeout>;
  private last = 0;
  private time = Math.random() * 40;
  private speed = 0;
  private levels = resting(0, new Float32Array(bars));
  private target = new Float32Array(bars);
  private pose: number[] = [];
  private camera: number[] = [0, 0, 1];
  private flash = 0;
  private place: Place = "home";
  private voice: Voice = "rest";
  private step = 0;
  private judged = 0;
  private slow = 0;
  private late = false;
  private exact?: { w: number; h: number };
  private seen = performance.now();
  private width = 0;
  private height = 0;
  private opened: boolean;
  private stopWatching: () => void;

  constructor(
    private canvas: HTMLCanvasElement,
    private scene: SceneModule,
    private options: RunnerOptions,
  ) {
    this.opened = !options.motion || !!options.pill;
    this.painter = createPainter(canvas, scene);
    if (this.painter?.soft) this.step = ladder.length - 1;
    const watch = new ResizeObserver(([entry]) => {
      this.width = canvas.clientWidth;
      this.height = canvas.clientHeight;
      const box = entry?.devicePixelContentBoxSize?.[0];
      this.exact = box && { w: box.inlineSize, h: box.blockSize };
      this.late = false;
      this.slow = 0;
      this.jump();
      this.wake();
    });
    try {
      watch.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      watch.observe(canvas);
    }
    const lost = (event: Event) => {
      event.preventDefault();
      options.onLost?.();
    };
    const notice = () => {
      const now = performance.now();
      const idle = now - this.seen > attention;
      this.seen = now;
      if (idle) this.wake();
    };
    const wake = () => {
      this.seen = performance.now();
      this.wake();
    };
    canvas.addEventListener("webglcontextlost", lost);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    if (!options.pill) window.addEventListener("pointermove", notice);
    this.stopWatching = () => {
      watch.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("pointermove", notice);
    };
  }

  get working() {
    return !!this.painter;
  }

  show(place: Place, voice: Voice) {
    if (this.voice !== "rest" && voice === "rest") this.flash = 1;
    this.place = place;
    this.voice = voice;
    this.seen = performance.now();
    this.wake();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.pause);
    this.stopWatching();
    this.painter?.dispose();
    this.painter = null;
  }

  private get mood(): Mood {
    if (!this.opened) return "shut";
    if (this.place === "page") return "page";
    if (this.voice !== "rest") return this.voice;
    return this.place === "reading" ? "busy" : "home";
  }

  private goal() {
    const { scene, width: w, height: h, mood } = this;
    const pose =
      scene.kind === "canvas"
        ? [0, 0, 0, 0]
        : this.options.pill
          ? (scene.pillPose ?? [0, 0, 0, 0])
          : (scene.pose?.(frameFor(w, h), mood) ?? [0, 0, 0, 0]);
    const camera = this.options.pill
      ? dropCamera(scene)
      : cameraFor(scene, mood, w, h);
    return { pose, camera };
  }

  /** Goes straight to where things belong, for a new size. */
  private jump() {
    if (!this.width || !this.height) return;
    const goal = this.goal();
    this.pose = goal.pose;
    this.camera = goal.camera;
  }

  private wake() {
    if (this.frame || this.pause || !this.painter || document.hidden) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.frame = 0;
    const { painter, options, voice, width, height } = this;
    if (!painter || !width || !height || document.hidden) return;
    const { motion, pill = false } = options;
    const calm = voice === "rest";
    const wanted = pace({
      motion,
      pill,
      moving: this.moving(),
      front: document.hasFocus(),
      talking: !calm,
      soft: !!painter.soft,
      detail: this.detail,
      cost: painter.cost(),
      late: this.late,
    });
    const since = this.last ? now - this.last : wanted;
    if (since < wanted - 3) {
      this.next(wanted - since);
      return;
    }
    this.adapt(now, since, wanted);
    this.last = now;
    const step = Math.min(0.1, since / 1000);

    const drifting =
      motion && !pill && document.hasFocus() && now - this.seen < attention;
    const flow = !motion ? 0 : calm ? (drifting ? 0.42 : 0) : 1;
    this.speed += (flow - this.speed) * Math.min(1, step * 2.4);
    if (this.speed < 0.004 && !flow) this.speed = 0;
    this.time += step * this.speed;

    this.listen();
    this.flash = Math.max(0, this.flash - step * 1.5);
    let change = 0;
    for (let i = 0; i < bars; i++) {
      const wave =
        this.flash * Math.max(0, 1 - Math.abs(i / bars - (1 - this.flash)) * 3);
      const target = Math.min(1, this.target[i] + wave * 0.8);
      const gap = target - this.levels[i];
      const reply = calm ? 3 : gap > 0 ? 22 : 9;
      this.levels[i] += gap * (motion ? Math.min(1, step * reply) : 1);
      change = Math.max(change, Math.abs(gap));
    }
    if (!this.pose.length) this.jump();
    const near = this.approach(step);
    const rested = calm && near && !this.speed && !this.flash && change < 0.01;
    this.draw(rested || !motion);
    if (!this.opened) {
      this.opened = true;
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    // You are talking into another app and looking at the pill. The doors
    // open, and then this picture leaves the graphics to the speech model.
    const waiting =
      !calm &&
      near &&
      !this.flash &&
      !document.hasFocus() &&
      !pill &&
      !!options.pillShown?.();
    if (!rested && !waiting) this.next(wanted);
  };

  /** Sleeps between pictures. Asking for every one would keep the page awake. */
  private next(wait: number) {
    if (wait < 20) this.frame = requestAnimationFrame(this.tick);
    else
      this.pause = setTimeout(() => {
        this.pause = undefined;
        this.frame = requestAnimationFrame(this.tick);
      }, wait - 12);
  }

  private listen() {
    if (this.voice === "live")
      arrange(
        this.options.readings(),
        this.scene.flow ?? "centre",
        this.target,
      );
    else if (this.voice === "busy") travelling(this.time, this.target);
    else resting(this.time, this.target);
  }

  private moving() {
    const goal = this.goal();
    return (
      this.flash > 0 ||
      distance(this.pose, goal.pose, this.width) > settled * 4 ||
      distance(this.camera, goal.camera, this.width) > settled * 4
    );
  }

  /** Eases the doors and the camera to where they belong. */
  private approach(step: number) {
    const goal = this.goal();
    const ease = this.options.motion ? 1 - Math.exp(-step * 7.5) : 1;
    const towards = (from: number[], to: number[]) =>
      from.map((value, i) => value + (to[i] - value) * ease);
    this.pose = towards(this.pose, goal.pose);
    this.camera = towards(this.camera, goal.camera);
    if (
      distance(this.pose, goal.pose, this.width) > settled ||
      distance(this.camera, goal.camera, this.width) > settled
    )
      return false;
    this.pose = goal.pose;
    this.camera = goal.camera;
    return true;
  }

  private get detail(): Detail {
    return this.painter?.soft ? "light" : (this.options.detail?.() ?? "sharp");
  }

  /** Slower graphics get fewer pictures first, and a softer one only after that. */
  private adapt(now: number, since: number, wanted: number) {
    if (!this.last || !this.options.motion || this.options.pill) return;
    const cost = this.painter?.cost();
    if (
      cost !== undefined &&
      this.scene.kind === "shader" &&
      !this.painter?.soft
    ) {
      if (now - this.judged < 1200) return;
      this.judged = now;
      this.step = stepFor(cost, this.step, this.voice !== "rest");
      return;
    }
    // This card doesn't tell, so go by pictures that come late.
    this.slow = since > wanted * 1.6 + 4 ? this.slow + 1 : 0;
    if (this.slow <= 8) return;
    this.slow = 0;
    if (!this.late && wanted < 20) this.late = true;
    else if (this.step < ladder.length - 1) this.step++;
  }

  private draw(still: boolean) {
    const screen = devicePixelRatio || 1;
    const { width, height, detail } = this;
    const density = this.options.pill
      ? Math.max(1, screen)
      : still && !this.painter?.soft
        ? sharpness(width, height, screen, 0, "sharp")
        : sharpness(width, height, screen, this.step, detail);
    this.painter?.paint(width, height, {
      levels: this.levels,
      time: this.time,
      pill: !!this.options.pill,
      pose: this.pose,
      camera: this.camera,
      density,
      exact: density === screen ? this.exact : undefined,
    });
    this.options.onPicture?.(this.time);
  }
}

function distance(a: number[], b: number[], scale: number) {
  let most = 0;
  for (let i = 0; i < a.length; i++) {
    const gap = Math.abs(a[i] - b[i]);
    // Poses mix positions in pixels with shares of the window.
    most = Math.max(most, Math.abs(b[i]) > 4 ? gap / scale : gap);
  }
  return most;
}
