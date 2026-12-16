// Gym sounds, synthesised with the public voices of src/core/audio.ts. Silent until the title's Play tap
// unlocks audio; the counts still go up so the tests can see which sounds would have played.
import { audio } from '../../core/audio';

export const played: Record<string, number> = {};
const note = (k: string) => (played[k] = (played[k] ?? 0) + 1);

export const sfx = {
  /** The class bell. */
  bell() {
    note('bell');
    audio.tone({ freq: 1320, to: 1300, dur: 1.2, vol: 0.18, type: 'triangle' });
    audio.tone({ freq: 2640, to: 2600, dur: 0.6, vol: 0.06 });
  },
  /** A tap on the beat: perfect is brighter. */
  beat(perfect: boolean) {
    note('beat');
    audio.pop(perfect ? 1.5 : 1.2, 0.28);
    if (perfect) audio.ding(1.3);
  },
  /** Hands slapping the soft mat, a body landing. */
  mat(vol = 1) {
    note('mat');
    audio.noise({ freq: 380, dur: 0.12, vol: 0.32 * vol });
    audio.tone({ freq: 120, to: 70, dur: 0.12, vol: 0.2 * vol });
  },
  whoosh() {
    note('whoosh');
    audio.whoosh(0.9);
  },
  /** The swipe was the right way. */
  good() {
    note('good');
    audio.pop(1.35, 0.25);
    audio.sparkle(0.1);
  },
  /** The swipe went another way: a soft boop, never a buzzer. */
  again() {
    note('again');
    audio.tone({ freq: 420, to: 380, dur: 0.12, vol: 0.12, type: 'triangle' });
  },
  slap() {
    note('slap');
    audio.noise({ freq: 2200, dur: 0.05, vol: 0.3 });
    audio.pop(1.6, 0.2);
  },
  clap() {
    note('clap');
    audio.noise({ freq: 1800, dur: 0.04, vol: 0.16 });
  },
  stripe() {
    note('stripe');
    audio.sparkle(0.14);
    audio.ding(1.5);
  },
  fanfare() {
    note('fanfare');
    [0, 0.14, 0.28, 0.5].forEach((d, i) => audio.tone({ freq: [523, 659, 784, 1046][i], dur: 0.3, vol: 0.18, type: 'triangle', when: d }));
    audio.jingle();
  },
  /** A strike lands on the bag: a padded thump (louder for kicks). */
  thump(strength = 0.6) {
    note('thump');
    audio.noise({ freq: 220 + 160 * strength, dur: 0.09 + 0.05 * strength, vol: 0.22 + 0.2 * strength });
    audio.tone({ freq: 95 + 30 * strength, to: 52, dur: 0.14, vol: 0.18 + 0.14 * strength });
  },
  /** A pad pressed in the right order: a little rising pop per step. */
  pad(i = 0) {
    note('pad');
    audio.pop(1.15 + 0.09 * Math.min(6, i), 0.22);
  },
  /** The coach calls a move: a soft count tick. */
  call(i = 0) {
    note('call');
    audio.tone({ freq: 660 + 80 * Math.min(6, i), dur: 0.08, vol: 0.09, type: 'triangle' });
  },
  /** The noodle bounces off her block. */
  boing() {
    note('boing');
    audio.boing(0.8);
  },
  /** The noodle bonks her (soft, funny). */
  bonk() {
    note('bonk');
    audio.boing(0.3);
    audio.tone({ freq: 520, to: 300, dur: 0.18, vol: 0.1, type: 'sine', when: 0.08 });
  },
  /** A combo done: a little rising run. */
  combo(big = false) {
    note('combo');
    [0, 0.08, 0.16].forEach((d, i) => audio.tone({ freq: [660, 830, 990][i] * (big ? 1.26 : 1), dur: 0.14, vol: 0.12, type: 'triangle', when: d }));
    audio.sparkle(0.1);
  },
  star(n = 0) {
    note('star');
    audio.pop(1.2 + (n % 5) * 0.08, 0.25);
  },
};
