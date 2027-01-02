/** Turns positions on the 1180 by 760 drawing into the window's own size. */
export interface Frame {
  w: number;
  h: number;
  x: (value: number) => number;
  y: (value: number) => number;
  /** For lengths that must keep their proportions, like a radius. */
  r: (value: number) => number;
}
export type Pose = [number, number, number, number];
/** What the app is doing, as far as a scene cares. */
export type Mood = "home" | "live" | "busy" | "page" | "shut";
/** Where to look when only a strip of the window shows the scene. */
export interface Focus {
  x: number;
  y: number;
  zoom: number;
}
/** What the floating window's drop looks at in the small drawing: x, y, zoom. */
export type Drop = [x: number, y: number, zoom: number];
export interface ShaderScene {
  kind: "shader";
  code: string;
  pose?: (frame: Frame, mood: Mood) => number[];
  /** The pose for the floating window's drop, which is drawn ahead of time. */
  pillPose?: number[];
  drop?: Drop;
  focus?: Focus;
  /** Where the newest sound appears. Older sound moves away from it. */
  flow?: "centre" | "right";
}
export interface Paint {
  /** Thirty-two voice levels from 0 to 1. */
  levels: ArrayLike<number>;
  time: number;
  pill: boolean;
}
export interface CanvasScene {
  kind: "canvas";
  /** Fills the whole surface behind the drawing. */
  backdrop: (c: CanvasRenderingContext2D, w: number, h: number) => void;
  /** Draws in 1180 by 760, or in 264 by 46 for the floating window. */
  draw: (c: CanvasRenderingContext2D, paint: Paint) => void;
  drop?: Drop;
  focus?: Focus;
  /** Keep the drawing whole instead of anchoring it to the right edge. */
  fit?: "right" | "centre" | "stretch";
  flow?: "centre" | "right";
}
export type SceneModule = ShaderScene | CanvasScene;
