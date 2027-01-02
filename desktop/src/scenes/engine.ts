import { head } from "./glsl";
import type {
  CanvasScene,
  Frame,
  Mood,
  SceneModule,
  ShaderScene,
} from "./types";

export const drawing = { w: 1180, h: 760 };
/** The small drawing of every scene, for the floating window. */
const pillDrawing = { w: 264, h: 46 };
/** The floating window at rest: a round drop, as high as the line it opens into. */
export const dropSize = 36;
export const bars = 32;

const tail = /* glsl */ `
uniform vec3 cam;
uniform float H;
void main() {
  vec2 q = vec2(gl_FragCoord.x, H * px - gl_FragCoord.y) / px;
  vec3 c = scene((q - cam.xy) / cam.z);
  c += (h2(gl_FragCoord.xy) - .5) / 255. * 1.5;
  o = vec4(c, 1);
}`;
const vertex = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0, 1); }`;

export function frameFor(w: number, h: number): Frame {
  const scale = Math.min(w / drawing.w, h / drawing.h);
  return {
    w,
    h,
    x: (value) => (value / drawing.w) * w,
    y: (value) => (value / drawing.h) * h,
    r: (value) => value * scale,
  };
}

/** How a canvas scene sits in the window: scale, then distance from the left. */
function placement(scene: CanvasScene, w: number, h: number, pill: boolean) {
  // The camera alone places the small drawing.
  if (pill) return { sx: 1, sy: 1, left: 0, top: 0 };
  let sx = w / drawing.w,
    sy = h / drawing.h,
    left = 0;
  if (scene.fit !== "stretch") {
    sx = sy = Math.min(sx, sy);
    left = (w - drawing.w * sx) / (scene.fit === "centre" ? 2 : 1);
  }
  return { sx, sy, left, top: (h - drawing.h * sy) / 2 };
}

/** Puts the subject of the small drawing into the drop. */
export function dropCamera({ drop = [134, 23, 0.8] }: SceneModule): number[] {
  const [x, y, zoom] = drop;
  return [dropSize / 2 - x * zoom, dropSize / 2 - y * zoom, zoom];
}

/** Moves the scene's subject into the strip that stays visible beside a page. */
export function cameraFor(
  scene: SceneModule,
  mood: Mood,
  w: number,
  h: number,
): number[] {
  const { focus } = scene;
  if (mood !== "page" || !focus) return [0, 0, 1];
  let x: number, y: number;
  if (scene.kind === "canvas") {
    const place = placement(scene, w, h, false);
    x = place.left + focus.x * place.sx;
    y = place.top + focus.y * place.sy;
  } else {
    const frame = frameFor(w, h);
    x = frame.x(focus.x);
    y = frame.y(focus.y);
  }
  return [
    w - stripWidth(w) / 2 - x * focus.zoom,
    h * 0.46 - y * focus.zoom,
    focus.zoom,
  ];
}
/** Matches `--strip` in styles.css. */
export const stripWidth = (w: number) => Math.max(96, Math.min(180, w * 0.13));

/** Turns the last thirty-two loudness readings into bars for a scene. */
export function arrange(
  readings: ArrayLike<number>,
  flow: "centre" | "right",
  out: Float32Array,
) {
  const newest = readings.length - 1;
  for (let i = 0; i < bars; i++) {
    const age =
      flow === "right"
        ? bars - 1 - i
        : Math.round(Math.abs(i - (bars - 1) / 2) * 1.7);
    const value = Number(readings[Math.max(0, newest - age)]);
    // Speech sits at the bottom of a linear scale, so open that part up.
    out[i] = Number.isFinite(value)
      ? 0.05 + 0.95 * Math.pow(Math.max(0, Math.min(1, value)), 0.6)
      : 0.05;
  }
  return out;
}
/** Slow, low swell for a room where nobody is talking. */
export function resting(time: number, out: Float32Array) {
  for (let i = 0; i < bars; i++)
    out[i] =
      0.2 +
      0.09 * Math.sin(i * 0.47 + time * 0.8) +
      0.05 * Math.sin(i * 1.13 - time * 0.55);
  return out;
}
/** One pulse that travels while speech turns into text. */
export function travelling(time: number, out: Float32Array) {
  const at = ((time * 0.62) % 1.3) * bars - 4;
  for (let i = 0; i < bars; i++)
    out[i] = 0.12 + 0.72 * Math.exp(-((i - at) ** 2) / 14);
  return out;
}

export interface Drawn {
  levels: Float32Array;
  time: number;
  pill: boolean;
  /** The four numbers a shader scene is posed by. */
  pose: number[];
  camera: readonly number[];
  /** Device pixels per CSS pixel. */
  density: number;
  /** The exact number of pixels on screen, when the picture is that sharp. */
  exact?: { w: number; h: number };
}
export interface Painter {
  paint: (w: number, h: number, frame: Drawn) => void;
  dispose: () => void;
  /** Milliseconds that one picture keeps the graphics busy, once known. */
  cost: () => number | undefined;
  /** The processor draws this picture, because no graphics card will. */
  soft?: boolean;
}

export function createPainter(
  canvas: HTMLCanvasElement,
  scene: SceneModule,
): Painter | null {
  return scene.kind === "shader"
    ? shaderPainter(canvas, scene)
    : canvasPainter(canvas, scene);
}

function resize(canvas: HTMLCanvasElement, w: number, h: number) {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

/** Follows a figure that jumps about, and starts over when the size changes. */
export function average() {
  let value: number | undefined,
    count = 0;
  return {
    add(next: number) {
      count++;
      if (count < 3) return; // The first pictures also build the shader.
      value = value === undefined ? next : value + (next - value) * 0.12;
    },
    reset() {
      value = undefined;
      count = 0;
    },
    get: () => (count > 8 ? value : undefined),
  };
}

const timeElapsed = 0x88bf,
  disjoint = 0x8fbb;
/** Asks the graphics card how long each picture took, without waiting for it. */
function stopwatch(gl: WebGL2RenderingContext) {
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const waiting: WebGLQuery[] = [];
  const mean = average();
  return {
    time(draw: () => void) {
      if (!timer || waiting.length > 3) {
        draw();
      } else {
        const query = gl.createQuery();
        gl.beginQuery(timeElapsed, query);
        draw();
        gl.endQuery(timeElapsed);
        waiting.push(query);
      }
      while (
        waiting.length &&
        gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)
      ) {
        const query = waiting.shift()!;
        const nanoseconds = Number(
          gl.getQueryParameter(query, gl.QUERY_RESULT),
        );
        if (!gl.getParameter(disjoint) && nanoseconds > 0)
          mean.add(nanoseconds / 1e6);
        gl.deleteQuery(query);
      }
    },
    mean,
  };
}

function shaderPainter(
  canvas: HTMLCanvasElement,
  scene: ShaderScene,
): Painter | null {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, head + scene.code + tail],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost())
      console.error("A scene could not start.", gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  const about = gl.getExtension("WEBGL_debug_renderer_info");
  const soft =
    !!about &&
    /basic render|swiftshader|llvmpipe|software/i.test(
      String(gl.getParameter(about.UNMASKED_RENDERER_WEBGL)),
    );
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  // One triangle that covers the whole surface.
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(
    ["R", "H", "px", "T", "pill", "g", "L", "cam"].map((name) => [
      name,
      gl.getUniformLocation(program, name),
    ]),
  );
  const watch = stopwatch(gl);
  return {
    soft,
    cost: watch.mean.get,
    paint(w, h, { levels, time, pill, pose, camera, density, exact }) {
      if (gl.isContextLost()) return;
      const width = exact?.w ?? Math.round(w * density),
        height = exact?.h ?? Math.round(h * density);
      if (canvas.width !== width || canvas.height !== height)
        watch.mean.reset();
      resize(canvas, width, height);
      gl.viewport(0, 0, canvas.width, canvas.height);
      // A scene knows its own drawing, and the camera looks at a part of it.
      if (pill) gl.uniform2f(at.R, pillDrawing.w, pillDrawing.h);
      else gl.uniform2f(at.R, w, h);
      gl.uniform1f(at.H, h);
      gl.uniform1f(at.px, density);
      gl.uniform1f(at.T, time);
      gl.uniform1f(at.pill, pill ? 1 : 0);
      gl.uniform4f(at.g, pose[0], pose[1], pose[2], pose[3]);
      gl.uniform3f(at.cam, camera[0], camera[1], camera[2]);
      gl.uniform1fv(at.L, levels);
      watch.time(() => gl.drawArrays(gl.TRIANGLES, 0, 3));
    },
    dispose() {
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
      // Hand the memory back now instead of waiting for garbage collection.
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

function canvasPainter(
  canvas: HTMLCanvasElement,
  scene: CanvasScene,
): Painter | null {
  const c = canvas.getContext("2d");
  if (!c) return null;
  // The backdrop never moves, so it is drawn once for each size.
  const still = document.createElement("canvas");
  let drawnFor = "";
  const mean = average();
  return {
    cost: mean.get,
    paint(w, h, { levels, time, pill, camera, density, exact }) {
      const began = performance.now();
      const width = exact?.w ?? Math.round(w * density),
        height = exact?.h ?? Math.round(h * density);
      if (canvas.width !== width || canvas.height !== height) mean.reset();
      resize(canvas, width, height);
      const key = `${width} ${height}`;
      if (drawnFor !== key) {
        drawnFor = key;
        resize(still, width, height);
        const behind = still.getContext("2d");
        if (behind) {
          behind.setTransform(density, 0, 0, density, 0, 0);
          scene.backdrop(behind, w, h);
        }
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, width, height);
      c.drawImage(still, 0, 0);
      const { sx, sy, left, top } = placement(scene, w, h, pill);
      c.save();
      c.setTransform(
        density * camera[2] * sx,
        0,
        0,
        density * camera[2] * sy,
        density * (camera[0] + left * camera[2]),
        density * (camera[1] + top * camera[2]),
      );
      scene.draw(c, { levels, time, pill });
      c.restore();
      mean.add(performance.now() - began);
    },
    dispose() {
      canvas.width = canvas.height = still.width = still.height = 0;
    },
  };
}
