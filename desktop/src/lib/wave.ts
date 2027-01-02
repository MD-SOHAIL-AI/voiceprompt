/** How many loudness readings the engine takes in a second. */
export const pace = 30;
/** How far the picture stays behind the newest reading, in readings. They come
 *  in clumps and never on time, and this much patience hides it. */
export const patience = 5.5;
const kept = 128;

/**
 * How tall a voice should look. Laptop microphones hear the same voice ten times
 * quieter than a headset, and the line would lie flat. So the loudest of the
 * last seconds fills it, whatever that is, and a silent room stays silent.
 */
export class Level {
  private top = 0.3;

  /** Another recording. A quiet microphone is still quiet, but what was loud
   *  may have been another one, or a shout. */
  again() {
    this.top = Math.min(this.top, 0.3);
  }

  of(value: number) {
    this.top = Math.max(value, this.top * 0.995, 0.1);
    const clear = Math.max(0, Math.min(1, (value - 0.01) / 0.05));
    return Math.min(
      1,
      ((value * 0.85) / this.top) * clear * clear * (3 - 2 * clear),
    );
  }
}

/**
 * Your voice as an even stream. The engine's readings arrive late and in
 * clumps. A picture that moved on with each of them would stumble, so this
 * plays them back at a steady speed instead.
 */
export class Wave {
  private past = new Float32Array(kept);
  private count = 0;
  private head = -patience;
  private behind = 0;
  private last = 0;

  constructor(private level?: Level) {}

  /** The newest readings, and how many there have been since you started. */
  hear(values: ArrayLike<number>, count: number) {
    let fresh = count - this.count;
    if (fresh < 0) {
      // Another recording.
      this.clear();
      fresh = count;
    }
    this.count = count;
    for (let back = Math.min(fresh, values.length); back > 0; back--) {
      const heard = Number(values[values.length - back]),
        value = Number.isFinite(heard) ? Math.max(0, Math.min(1, heard)) : 0;
      this.past[(count - back) % kept] = this.level?.of(value) ?? value;
    }
  }

  clear() {
    this.past.fill(0);
    this.count = 0;
    this.head = -patience;
    this.behind = this.last = 0;
    this.level?.again();
  }

  /** Stands still on these readings, for a picture of it. */
  hold(values: ArrayLike<number>) {
    this.clear();
    this.count = values.length;
    for (let i = 0; i < values.length; i++) this.past[i % kept] = values[i];
    this.head = values.length - 1;
  }

  /** Moves on to this moment, in milliseconds. */
  play(now: number) {
    const step = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const gap = this.count - patience - this.head;
    if (Math.abs(gap) > 16) {
      // The window slept, or this is a new recording that is already running.
      this.head = this.count - patience;
      this.behind = 0;
      return;
    }
    // A clump of readings is no reason to hurry. Only a lasting gap is.
    this.behind += (gap - this.behind) * Math.min(1, step * 2);
    const hurry = Math.max(-0.35, Math.min(0.5, this.behind * 0.08));
    // With nothing new to show it slows down first, and never just stops.
    const left = Math.max(0, this.count - 1 - this.head);
    const speed = pace * (1 + hurry) * Math.min(1, left / 2);
    this.head += Math.min(left, step * speed);
  }

  /** How loud it was this many readings ago, and everything in between. */
  at(age: number) {
    const place = this.head - age,
      low = Math.floor(place);
    const value = (index: number) =>
      index < 0 || index >= this.count || index < this.count - kept
        ? 0
        : this.past[index % kept];
    const before = value(low);
    return before + (value(low + 1) - before) * (place - low);
  }
}
