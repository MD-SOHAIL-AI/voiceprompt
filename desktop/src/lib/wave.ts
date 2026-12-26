export type WaveMode = "idle" | "live" | "busy";

/** Newest level in the centre, older ones mirrored outwards, eased per bar. */
export function frameFrom(previous: Float32Array, values: number[]) {
  const next = new Float32Array(previous.length),
    middle = (previous.length - 1) / 2;
  for (let i = 0; i < next.length; i++) {
    const age = Math.round(
      (Math.abs(i - middle) / Math.max(1, middle)) * (values.length - 1),
    );
    const value = Number(values[values.length - 1 - age]);
    // Speech levels crowd the bottom of a linear scale; open them up.
    const target = Number.isFinite(value)
      ? Math.pow(Math.max(0, Math.min(1, value)), 0.6)
      : 0;
    next[i] = previous[i] + (target - previous[i]) * 0.65;
  }
  return next;
}

type Drawing = Pick<
  CanvasRenderingContext2D,
  | "clearRect"
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "closePath"
  | "fill"
  | "fillStyle"
  | "globalAlpha"
>;

export function drawWave(
  context: Drawing,
  levels: ArrayLike<number>,
  {
    width,
    height,
    ramp,
    compact,
    mode,
    tick,
  }: {
    width: number;
    height: number;
    ramp: string[];
    compact: boolean;
    mode: WaveMode;
    tick: number;
  },
) {
  context.clearRect(0, 0, width, height);
  const count = levels.length,
    middle = (count - 1) / 2;
  const pitch = width / count,
    bar = pitch * (compact ? 0.62 : 0.6);
  // The whole wave sags towards its centre, like the logo.
  const sag = height * (compact ? 0.18 : 0.42),
    slant = (sag / (width / 2)) * bar * (compact ? 2.4 : 3.2);
  const quiet = height * (compact ? 0.16 : 0.09),
    room = height - sag - quiet - slant;
  const sweep = (tick * (compact ? 0.7 : 2)) % (middle + (compact ? 6 : 16));
  for (let i = 0; i < count; i++) {
    const distance = Math.abs(i - middle),
      near = 1 - distance / Math.max(1, middle);
    let level = mode === "live" ? levels[i] : 0;
    if (mode === "busy")
      level = Math.max(
        0,
        0.34 - Math.abs(middle - distance - sweep) * (compact ? 0.12 : 0.045),
      );
    const tall =
      quiet * (0.7 + near * 0.9) + room * level * (0.55 + 0.45 * near);
    const centre = height / 2 - sag / 2 + sag * near,
      x = i * pitch + (pitch - bar) / 2;
    const top = Math.max(0, centre - tall / 2),
      bottom = Math.min(height, centre + tall / 2);
    const colour = mode === "idle" ? near * near : Math.max(level, 0);
    context.fillStyle = ramp[colour > 0.55 ? 2 : colour > 0.22 ? 1 : 0];
    context.globalAlpha = 0.45 + 0.55 * Math.min(1, near * 2.2);
    context.beginPath();
    const tip = i === middle ? 0 : i < middle ? -1 : 1; // Which way the ends lean.
    if (tip === 0) {
      context.moveTo(x, top - slant / 2);
      context.lineTo(x + bar / 2, top + slant / 2);
      context.lineTo(x + bar, top - slant / 2);
      context.lineTo(x + bar, bottom - slant / 2);
      context.lineTo(x + bar / 2, bottom + slant / 2);
      context.lineTo(x, bottom - slant / 2);
    } else {
      context.moveTo(x, top + (tip * slant) / 2);
      context.lineTo(x + bar, top - (tip * slant) / 2);
      context.lineTo(x + bar, bottom - (tip * slant) / 2);
      context.lineTo(x, bottom + (tip * slant) / 2);
    }
    context.closePath();
    context.fill();
  }
  context.globalAlpha = 1;
}
