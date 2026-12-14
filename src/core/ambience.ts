// Very quiet beds of sound under the music: birds and a soft breeze outdoors, a clock tick and a
// fridge hum at home. They are random and sparse on purpose: a chirp now and then, never a loop.
// This file only decides WHEN something happens (the same note events the tunes use); music.ts
// makes the sound.
import { rng, type AmbKind, type Ev } from './tunes';

/** Hz -> MIDI number (chirps are tonal, so they ride the same event type). */
const hz = (f: number) => 69 + 12 * Math.log2(f / 440);

export class Ambience {
  private r: () => number;
  private nextBird: number;
  private nextGust: number;
  private nextTick: number;
  private nextHum: number;
  private tock = false;

  /** `t0` = when this bed starts (AudioContext seconds). */
  constructor(private kind: Exclude<AmbKind, null>, t0: number, seed = 1) {
    this.r = rng(seed * 977 + Math.floor(t0 * 10));
    this.nextBird = t0 + 1.2 + this.r() * 3;
    this.nextGust = t0 + 0.5 + this.r() * 3;
    this.nextTick = t0 + 0.4;
    this.nextHum = t0;
  }

  private between(a: number, b: number) { return a + this.r() * (b - a); }

  /** Everything that starts before `until`. */
  upTo(until: number): Ev[] {
    const out: Ev[] = [];
    const r = this.r;
    if (this.kind === 'outdoor' || this.kind === 'park') {
      const park = this.kind === 'park';
      while (this.nextBird < until) {
        // a little bird: two to five chirps that glide up, sometimes answered a moment later
        const base = this.between(2300, 3700);
        const n = 2 + Math.floor(r() * 4);
        let t = this.nextBird;
        for (let k = 0; k < n; k++) {
          const f = base * (1 + (r() - 0.5) * 0.25);
          out.push({ t, inst: 'chirp', m: hz(f), d: this.between(0.05, 0.1), v: this.between(0.1, 0.18), });
          t += this.between(0.09, 0.2);
        }
        if (park && r() < 0.5) {
          const f2 = base * 0.8;
          t += this.between(0.5, 1.2);
          for (let k = 0; k < 2 + Math.floor(r() * 2); k++) { out.push({ t, inst: 'chirp', m: hz(f2 * (1 + (r() - 0.5) * 0.2)), d: 0.08, v: 0.1 }); t += this.between(0.12, 0.2); }
        }
        this.nextBird += (park ? this.between(2.5, 6.5) : this.between(4, 11));
      }
      while (this.nextGust < until) {
        const d = this.between(2.8, 5.5);
        out.push({ t: this.nextGust, inst: 'gust', m: hz(this.between(450, 900)), d, v: this.between(0.1, 0.16) });
        this.nextGust += d * this.between(0.8, 1.6) + this.between(1.5, 6);
      }
    } else {
      // home: a clock on the wall (tick, tock) and the fridge humming to itself
      while (this.nextTick < until) {
        out.push({ t: this.nextTick, inst: 'tick', m: this.tock ? 84 : 88, d: 0.03, v: 0.1 });
        this.tock = !this.tock;
        this.nextTick += 1;
      }
      while (this.nextHum < until) {
        const d = this.between(6, 9);
        out.push({ t: this.nextHum, inst: 'hum', m: 52, d, v: 0.1 });
        this.nextHum += d - 1.5;
      }
    }
    return out;
  }
}
