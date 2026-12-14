// Tennis sounds, synthesised like the rest of the game with the public voices of src/core/audio.ts
// (tone, noise). Before the title's Play tap unlocks audio every call is silent; the counts below
// still go up, so the tests can see which sounds would have played.
import { audio } from '../../core/audio';

/** Counts of the sounds played (for the test hook). */
export const played: Record<string, number> = {};
const note = (k: string) => (played[k] = (played[k] ?? 0) + 1);

export const sfx = {
  /** The racket meeting the ball: a hollow pock; a clean hit is brighter and adds a chime. */
  hit(clean: boolean) {
    note('hit');
    audio.tone({ freq: clean ? 700 : 560, to: 260, dur: 0.09, vol: 0.45 });
    audio.tone({ freq: clean ? 1400 : 1100, to: 700, dur: 0.05, vol: 0.16, type: 'triangle' });
    audio.noise({ freq: 2400, dur: 0.035, vol: 0.3 });
    if (clean) audio.ding(1.25);
  },
  /** The ball on the court. */
  bounce(vol = 1) {
    note('bounce');
    audio.tone({ freq: 190, to: 110, dur: 0.07, vol: 0.16 * vol });
    audio.noise({ freq: 900, dur: 0.03, vol: 0.1 * vol });
  },
  swing() {
    note('swing');
    audio.whoosh(1.1);
  },
  /** A star for a ball over the net. */
  star(n = 0) {
    note('star');
    audio.pop(1.2 + (n % 5) * 0.08, 0.25);
  },
  /** A target hit: a bright pop and a sparkle. */
  target() {
    note('target');
    audio.pop(1.5, 0.3);
    audio.sparkle(0.12);
    audio.squeak(1.1);
  },
  /** Cans falling over. */
  cans() {
    note('cans');
    for (let i = 0; i < 5; i++) audio.tone({ freq: 900 + i * 140, to: 500, dur: 0.07, vol: 0.12, type: 'triangle', when: i * 0.06 });
    audio.noise({ freq: 3000, dur: 0.25, vol: 0.12 });
  },
  /** The coach's whistle between steps. */
  whistle() {
    note('whistle');
    audio.tone({ freq: 2300, to: 2500, dur: 0.18, vol: 0.1, type: 'triangle' });
    audio.tone({ freq: 2300, to: 2450, dur: 0.25, vol: 0.1, type: 'triangle', when: 0.22 });
  },
  /** A big star for a finished step. */
  bigStar() {
    note('bigStar');
    audio.jingle();
  },
  /** The high-five slap. */
  slap() {
    note('slap');
    audio.noise({ freq: 1800, dur: 0.08, vol: 0.35 });
    audio.tone({ freq: 300, to: 160, dur: 0.08, vol: 0.2 });
  },
};
