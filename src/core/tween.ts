// Game clock, tweens and springs. Everything runs on game time, so tests can step the game by
// hand (window.__lt.tick) and get exactly what the real loop would do.

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Tw {
  t: number;
  dur: number;
  fn: (k: number) => void;
  resolve: () => void;
}

class Clock {
  private tweens: Tw[] = [];

  step(dt: number) {
    const list = this.tweens;
    this.tweens = [];
    for (const tw of list) {
      tw.t += dt;
      const raw = tw.dur <= 0 ? 1 : Math.min(1, tw.t / tw.dur);
      tw.fn(easeInOut(raw));
      if (raw >= 1) tw.resolve();
      else this.tweens.push(tw);
    }
  }

  /** Call fn(k) every step with k easing 0 -> 1 over dur seconds; resolves at the end. */
  tween(dur: number, fn: (k: number) => void): Promise<void> {
    return new Promise((resolve) => {
      fn(0);
      this.tweens.push({ t: 0, dur, fn, resolve });
    });
  }
}

export const clock = new Clock();
export const tween = clock.tween.bind(clock);

/** Damped spring toward a target. freq in Hz, damping ratio (1 = critical, lower = bouncier). */
export class Spring {
  x: number;
  v = 0;
  target: number;
  constructor(x = 0, public freq = 4, public damping = 0.35) {
    this.x = x;
    this.target = x;
  }
  kick(v: number) {
    this.v += v;
  }
  step(dt: number) {
    const w = this.freq * Math.PI * 2;
    let left = Math.min(dt, 0.1);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 240);
      const a = -w * w * (this.x - this.target) - 2 * this.damping * w * this.v;
      this.v += a * h;
      this.x += this.v * h;
      left -= h;
    }
    return this.x;
  }
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Frame-rate independent exponential approach: fraction to move this frame for a rate in 1/s. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Shortest signed angle from a to b. */
export const angleDelta = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
