// Tennis sounds, synthesised like the rest of the game. The racket "pock" and the bounce need a
// short noise click that src/core/audio.ts does not offer publicly, so this file reads the shared
// AudioContext and output from it (they exist once the title's Play tap unlocked audio) and falls
// back to audio.pop() otherwise. Request to the boss: an `audio.racket(q)` and `audio.bounce()`
// in core/audio.ts would let this file go.
import { audio } from '../../core/audio';

interface Shared { ctx: AudioContext | null; out?: GainNode; noiseBuf?: AudioBuffer }
const shared = () => audio as unknown as Shared;

function live() {
  const s = shared();
  return s.ctx && s.out && s.noiseBuf && s.ctx.state === 'running' ? (s as Required<Shared>) : null;
}

function tone(freq: number, to: number, dur: number, vol: number, type: OscillatorType = 'sine', when = 0) {
  const s = live();
  if (!s) return;
  const t0 = s.ctx!.currentTime + when;
  const o = s.ctx!.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  const g = s.ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0003, t0 + dur);
  o.connect(g).connect(s.out);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

function click(freq: number, dur: number, vol: number, q = 1.2, when = 0) {
  const s = live();
  if (!s) return;
  const t0 = s.ctx!.currentTime + when;
  const src = s.ctx!.createBufferSource();
  src.buffer = s.noiseBuf;
  const f = s.ctx!.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = s.ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0003, t0 + dur);
  src.connect(f).connect(g).connect(s.out);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.03);
}

/** Counts of the sounds played (for the test hook). */
export const played: Record<string, number> = {};
const note = (k: string) => (played[k] = (played[k] ?? 0) + 1);

export const sfx = {
  /** The racket meeting the ball: a hollow pock; brighter and with a chime for a perfect hit. */
  hit(q: number) {
    note('hit');
    if (!live()) { audio.pop(0.6 + q * 0.15, 0.4); return; }
    tone(620 + q * 60, 260, 0.09, 0.5);
    tone(1250 + q * 120, 700, 0.05, 0.18, 'triangle');
    click(2400, 0.035, 0.35, 0.9);
    if (q === 2) audio.ding(1.2);
  },
  /** The ball on the court. */
  bounce(vol = 1) {
    note('bounce');
    if (!live()) return;
    tone(190, 110, 0.07, 0.16 * vol);
    click(900, 0.03, 0.12 * vol, 1.5);
  },
  /** The ball in the net. */
  net() {
    note('net');
    if (!live()) return;
    click(500, 0.18, 0.18, 0.7);
    tone(150, 90, 0.12, 0.08);
  },
  swing() {
    note('swing');
    audio.whoosh(1.1);
  },
  /** A happy point. */
  point(n = 0) {
    note('point');
    audio.pop(1.2 + (n % 5) * 0.08, 0.25);
  },
  /** The coach's whistle between drills. */
  whistle() {
    note('whistle');
    if (!live()) { audio.ding(1.5); return; }
    tone(2300, 2500, 0.18, 0.12, 'triangle');
    tone(2300, 2450, 0.25, 0.12, 'triangle', 0.22);
  },
  cone() {
    note('cone');
    audio.pop(0.9, 0.3);
    audio.squeak(0.8);
  },
};
