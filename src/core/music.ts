// Background music and ambience, all made in code with the Web Audio API (no audio files).
//
//  * a look-ahead sequencer: a 30 ms timer schedules the next 0.25 s of notes on the AudioContext clock
//    (never on the timer's), so a busy frame cannot make the music stutter;
//  * one tune per scene (tunes.ts) plus a quiet ambience bed (ambience.ts); a scene change cross-fades
//    the two over a second;
//  * it finds the scene by itself by looking at the page (data-place on #game, the title, the town's and
//    the school's own state), so no game code has to call it: see detectScene();
//  * music has its own bus below the sound effects, with a soft limiter, and ducks a little while a
//    loud effect plays;
//  * at most MAX_VOICES notes sound at once; every node is stopped and disconnected when it ends; the
//    timer stops when the tab is hidden or the music is off.
import { Ambience } from './ambience';
import { fanfareEvents, lullabyEvents, rng, TUNES, type Ev, type InstId, type SceneId, type TuneId } from './tunes';

export type SoundMode = 'all' | 'fx' | 'off';
export const MAX_VOICES = 12;
const AHEAD = 0.25;      // seconds scheduled in advance
const TICK_MS = 30;      // timer period
const XFADE = 1.0;       // cross-fade between scenes, seconds
const POLL_MS = 250;     // how often the page is looked at to find the scene

const freqOf = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ------------------------------------------------------------------ voice budget
/** Counts the notes sounding at once; a note that would be the 13th is dropped. */
class Budget {
  private starts: number[] = [];
  private ends: number[] = [];
  peak = 0;
  dropped = 0;
  constructor(public max: number) {}
  /** Notes sounding at time t. */
  active(t: number) {
    let n = 0;
    for (let i = 0; i < this.ends.length; i++) if (this.starts[i] <= t && this.ends[i] > t) n++;
    return n;
  }
  reserve(t0: number, t1: number, max = this.max): boolean {
    // forget what ended long ago
    if (this.ends.length > 64) {
      const keep: number[] = [];
      for (let i = 0; i < this.ends.length; i++) if (this.ends[i] > t0 - 3) keep.push(i);
      this.starts = keep.map((i) => this.starts[i]);
      this.ends = keep.map((i) => this.ends[i]);
    }
    const n = this.active(t0) + 1;
    if (n > max) { this.dropped++; return false; }
    this.starts.push(t0);
    this.ends.push(t1);
    if (n > this.peak) this.peak = n;
    return true;
  }
  reset() { this.starts = []; this.ends = []; this.peak = 0; this.dropped = 0; }
}

// ------------------------------------------------------------------ instruments
interface Cx { ctx: BaseAudioContext; dst: AudioNode; nb: AudioBuffer; t: number; f: number; v: number; d: number }
interface Part { type?: OscillatorType; r: number; a: number; d: number; slide?: number }
interface Inst { gain: number; life: (f: number, d: number) => number; make: (c: Cx) => void }

/** A note made of a few sine / triangle partials, each with its own decay, optionally through a lowpass that closes. */
function partials(c: Cx, parts: Part[], atk = 0.004, lp?: [number, number, number]) {
  const { ctx, dst, t } = c;
  let head: AudioNode = dst;
  let filt: BiquadFilterNode | null = null;
  if (lp) {
    filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(lp[0], t);
    filt.frequency.exponentialRampToValueAtTime(lp[1], t + lp[2]);
    filt.connect(dst);
    head = filt;
  }
  const gains: GainNode[] = [];
  let last: OscillatorNode | null = null, lastEnd = 0;
  for (const p of parts) {
    const fr = c.f * p.r;
    if (fr > 8000) continue;
    const o = ctx.createOscillator();
    o.type = p.type ?? 'sine';
    if (p.slide) {
      o.frequency.setValueAtTime(fr * p.slide, t);
      o.frequency.exponentialRampToValueAtTime(fr, t + 0.06);
    } else o.frequency.setValueAtTime(fr, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, c.v * p.a), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + p.d);
    o.connect(g).connect(head);
    o.start(t);
    o.stop(t + p.d + 0.03);
    gains.push(g);
    if (p.d >= lastEnd) { last = o; lastEnd = p.d; }
  }
  if (last) last.onended = () => { for (const g of gains) g.disconnect(); filt?.disconnect(); };
}

/** A burst of filtered noise. */
function noiseBurst(c: Cx, o: { type: BiquadFilterType; f: number; q: number; atk: number; dur: number; to?: number }) {
  const { ctx, dst, t } = c;
  const src = ctx.createBufferSource();
  src.buffer = c.nb;
  const f = ctx.createBiquadFilter();
  f.type = o.type;
  f.frequency.setValueAtTime(o.f, t);
  if (o.to) f.frequency.linearRampToValueAtTime(o.to, t + o.dur);
  f.Q.value = o.q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, c.v), t + o.atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g).connect(dst);
  src.start(t, Math.random() * 0.5);
  src.stop(t + o.dur + 0.03);
  src.onended = () => g.disconnect();
}

/** A long soft note (pad, drone, hum): slow fade in, slow fade out. */
function swell(c: Cx, parts: { type: OscillatorType; r: number; a: number; detune?: number }[], atk: number, rel: number, lp?: number) {
  const { ctx, dst, t, d } = c;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(c.v, t + atk);
  g.gain.linearRampToValueAtTime(c.v * 0.8, t + Math.max(atk, d));
  g.gain.linearRampToValueAtTime(0, t + d + rel);
  let head: AudioNode = g;
  let filt: BiquadFilterNode | null = null;
  if (lp) { filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = lp; g.connect(filt); head = filt; }
  head.connect(dst);
  let last: OscillatorNode | null = null;
  for (const p of parts) {
    const o = ctx.createOscillator();
    o.type = p.type;
    o.frequency.value = c.f * p.r;
    if (p.detune) o.detune.value = p.detune;
    const pg = ctx.createGain();
    pg.gain.value = p.a;
    o.connect(pg).connect(g);
    o.start(t);
    o.stop(t + d + rel + 0.05);
    last = o;
  }
  if (last) last.onended = () => { g.disconnect(); filt?.disconnect(); };
}

const INST: Record<InstId, Inst> = {
  box: {
    gain: 0.45, life: (f) => clamp(1.3 * Math.pow(600 / f, 0.35), 0.6, 1.8) + 0.05,
    make: (c) => { const d = clamp(1.3 * Math.pow(600 / c.f, 0.35), 0.6, 1.8); partials(c, [{ r: 1, a: 1, d }, { r: 4, a: 0.16, d: d * 0.22 }], 0.003); },
  },
  celesta: {
    gain: 0.42, life: (f) => clamp(1.2 * Math.pow(600 / f, 0.3), 0.6, 1.5) + 0.05,
    make: (c) => { const d = clamp(1.2 * Math.pow(600 / c.f, 0.3), 0.6, 1.5); partials(c, [{ type: 'triangle', r: 1, a: 1, d }, { r: 4, a: 0.14, d: 0.2 }], 0.004); },
  },
  marimba: {
    gain: 0.65, life: (f) => clamp(0.55 * Math.pow(440 / f, 0.6), 0.15, 0.9) + 0.05,
    make: (c) => { const d = clamp(0.55 * Math.pow(440 / c.f, 0.6), 0.15, 0.9); partials(c, [{ r: 1, a: 1, d }, { r: 3.9, a: 0.3, d: d * 0.2 }], 0.003); },
  },
  uke: {
    gain: 0.2, life: () => 0.5,
    make: (c) => partials(c, [{ type: 'sawtooth', r: 1, a: 0.5, d: 0.45 }, { type: 'triangle', r: 1, a: 0.6, d: 0.35 }], 0.004, [2600, 450, 0.3]),
  },
  pluck: {
    gain: 0.6, life: () => 1.1,
    make: (c) => partials(c, [{ type: 'triangle', r: 1, a: 1, d: 1.0, slide: 1.012 }, { r: 2, a: 0.25, d: 0.35 }, { r: 3, a: 0.08, d: 0.15 }], 0.004, [3500, 900, 0.4]),
  },
  toy: {
    gain: 0.4, life: () => 0.3,
    make: (c) => partials(c, [{ type: 'triangle', r: 1, a: 1, d: 0.22, slide: 0.97 }, { r: 2, a: 0.4, d: 0.12 }], 0.003, [4200, 1500, 0.2]),
  },
  bubble: {
    gain: 0.34, life: () => 0.2,
    make: (c) => partials(c, [{ r: 1, a: 1, d: 0.16, slide: 0.65 }], 0.006),
  },
  bass: {
    gain: 0.45, life: () => 0.6,
    make: (c) => partials(c, [{ type: 'triangle', r: 1, a: 1, d: 0.5 }, { r: 2, a: 0.3, d: 0.25 }], 0.006),
  },
  kick: {
    gain: 0.45, life: () => 0.28,
    make: (c) => partials(c, [{ r: 1, a: 1, d: 0.2, slide: 2.4 }, { type: 'triangle', r: 2, a: 0.3, d: 0.1, slide: 2 }], 0.004),
  },
  block: {
    gain: 0.4, life: () => 0.12,
    make: (c) => partials(c, [{ r: 1, a: 1, d: 0.07 }, { type: 'triangle', r: 2.4, a: 0.3, d: 0.04 }], 0.002),
  },
  shaker: {
    gain: 0.5, life: () => 0.12,
    make: (c) => noiseBurst(c, { type: 'bandpass', f: 4500, q: 0.8, atk: 0.012, dur: 0.07 }),
  },
  bells: {
    gain: 0.5, life: () => 0.2,
    make: (c) => noiseBurst(c, { type: 'bandpass', f: 3300, q: 3, atk: 0.004, dur: 0.14 }),
  },
  pad: {
    gain: 0.26, life: (_f, d) => d + 0.65,
    make: (c) => swell(c, [{ type: 'triangle', r: 1, a: 0.6, detune: -5 }, { type: 'triangle', r: 1, a: 0.6, detune: 5 }], 0.45, 0.6, 1000),
  },
  drone: {
    gain: 0.26, life: (_f, d) => d + 1.7,
    make: (c) => swell(c, [{ type: 'sine', r: 1, a: 1 }, { type: 'sine', r: 2, a: 0.2 }], 1.6, 1.6),
  },
  // ---- ambience
  chirp: {
    gain: 0.3, life: (_f, d) => d + 0.08,
    make: (c) => {
      const { ctx, dst, t, d } = c;
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(c.f * 0.9, t);
      o.frequency.exponentialRampToValueAtTime(c.f * 1.18, t + d * 0.6);
      o.frequency.exponentialRampToValueAtTime(c.f, t + d);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(c.v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(dst);
      o.start(t);
      o.stop(t + d + 0.03);
      o.onended = () => g.disconnect();
    },
  },
  gust: {
    gain: 0.22, life: (_f, d) => d + 0.1,
    make: (c) => {
      const { ctx, dst, t, d } = c;
      const src = ctx.createBufferSource();
      src.buffer = c.nb;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 0.7;
      f.frequency.setValueAtTime(c.f * 0.8, t);
      f.frequency.linearRampToValueAtTime(c.f * 1.25, t + d);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(c.v, t + d * 0.45);
      g.gain.linearRampToValueAtTime(0, t + d);
      src.connect(f).connect(g).connect(dst);
      src.start(t, Math.random() * 0.5);
      src.stop(t + d + 0.05);
      src.onended = () => g.disconnect();
    },
  },
  tick: {
    gain: 0.4, life: () => 0.08,
    make: (c) => partials(c, [{ r: 1, a: 1, d: 0.03 }], 0.001),
  },
  hum: {
    gain: 0.3, life: (_f, d) => d + 1.6,
    make: (c) => swell(c, [{ type: 'sine', r: 1, a: 1 }, { type: 'sine', r: 2, a: 0.4 }], 1.5, 1.5),
  },
};
const AMBIENT = new Set<InstId>(['chirp', 'gust', 'tick', 'hum']);

// ------------------------------------------------------------------ layers: one playing scene
class Layer {
  evs: Ev[] = [];
  ei = 0;
  loop: number;
  loopStart: number;
  loopLen = 0;
  amb: Ambience | null;
  gain: GainNode | null = null;
  constructor(public id: TuneId, loop: number, startAt: number) {
    this.loop = loop;
    this.loopStart = startAt;
    const def = TUNES[id];
    this.amb = def.ambience ? new Ambience(def.ambience, startAt, 1 + id.length) : null;
    this.load();
  }
  private load() {
    const b = TUNES[this.id].build(this.loop);
    this.evs = b.evs;
    this.loopLen = b.len;
    this.ei = 0;
  }
  next() {
    this.loopStart += this.loopLen;
    this.loop++;
    this.load();
  }
}

// ------------------------------------------------------------------ the sequencer
export class Music {
  ctx: BaseAudioContext | null = null;
  private nb: AudioBuffer | null = null;
  private duckNode: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private bus: GainNode | null = null;
  readonly budget = new Budget(MAX_VOICES);
  private realtime = false;

  private wantScene: SceneId | null = null;
  private night = false;
  private curId: TuneId | null = null;
  private cur: Layer | null = null;
  private loops: Partial<Record<TuneId, number>> = {};
  private timer = 0;
  private watch = 0;
  private lastPump = 0;
  private duckUntil = 0;
  private duckDepth = 1;
  private lastLullaby = -99;
  private played = 0;
  private ambPlayed = 0;
  private droppedBy: Partial<Record<InstId, number>> = {};
  private fanfares = 0;
  private lullabies = 0;
  private finShown = false;
  private dayText: string | null = null;
  mode: SoundMode = 'all';
  /** the tune the page detector last chose (for tests) */
  detected: { scene: SceneId | null; night: boolean } = { scene: null, night: false };

  get enabled() { return this.mode === 'all'; }

  /** Called by audio.ts once the context exists. `dest` is the master the effects also go to. */
  attach(ctx: BaseAudioContext, dest: AudioNode, nb: AudioBuffer, realtime = true) {
    this.ctx = ctx;
    this.nb = nb;
    this.realtime = realtime;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -26;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.15;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.5;
    this.duckNode = ctx.createGain();
    this.duckNode.connect(this.limiter).connect(this.bus).connect(dest);
    if (realtime) this.startWatching();
  }

  setMode(m: SoundMode) {
    this.mode = m;
    this.sync();
  }

  // ---------------------------------------------------------------- scenes
  /** Choose the scene to play (null = silence). Normally the page detector does this by itself. */
  setScene(scene: SceneId | null, night = false) {
    const id: TuneId | null = scene === null ? null : scene === 'home' && night ? 'home_night' : scene;
    this.wantScene = scene;
    this.night = night;
    if (id === this.curId) return;
    this.curId = id;
    this.sync();
  }

  private get running() {
    return !!this.ctx && this.realtime && this.enabled && !document.hidden && this.curId !== null;
  }

  /** Make the sound match what is wanted: start, cross-fade or fade out. */
  private sync() {
    const ctx = this.ctx;
    if (!ctx || !this.duckNode) return;
    if (!this.running) {
      this.retire(this.cur, document.hidden ? 0.01 : 0.3);
      this.cur = null;
      this.stopTimer();
      return;
    }
    if (!this.cur || this.cur.id !== this.curId) {
      const first = !this.cur;
      this.retire(this.cur, XFADE);
      this.cur = this.makeLayer(this.curId!, ctx.currentTime + 0.05, first ? 0.7 : XFADE);
      this.lastPump = ctx.currentTime;
    }
    this.startTimer();
  }

  private makeLayer(id: TuneId, startAt: number, fadeIn: number): Layer {
    const ctx = this.ctx!;
    const L = new Layer(id, this.loops[id] ?? 0, startAt);
    const g = ctx.createGain();
    const level = TUNES[id].level;
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(level, ctx.currentTime + fadeIn);
    g.connect(this.duckNode!);
    L.gain = g;
    return L;
  }

  /** Fade a layer out and disconnect it afterwards. */
  private retire(L: Layer | null, sec: number) {
    if (!L || !L.gain || !this.ctx) return;
    const g = L.gain;
    const t = this.ctx.currentTime;
    const hold = (g.gain as AudioParam & { cancelAndHoldAtTime?: (t: number) => void }).cancelAndHoldAtTime;
    if (hold) hold.call(g.gain, t); else g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, sec / 4);
    L.gain = null;
    setTimeout(() => g.disconnect(), sec * 1000 * 1.6 + 60);
    this.loops[L.id] = L.loop + 1;
  }

  // ---------------------------------------------------------------- the timer
  private startTimer() {
    if (this.timer) return;
    this.timer = window.setTimeout(this.tick, TICK_MS);
  }
  private stopTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
  }
  private tick = () => {
    this.timer = 0;
    if (!this.running || !this.cur || !this.ctx) return;
    if (this.ctx.state === 'running') {
      const now = this.ctx.currentTime;
      if (this.lastPump > 0 && now - this.lastPump > 1.5 && this.cur) {
        // we were away (tab hidden, phone locked): start the scene over instead of catching up
        const id = this.cur.id;
        this.retire(this.cur, 0.05);
        this.cur = this.makeLayer(id, now + 0.05, 0.4);
      }
      this.lastPump = now;
      this.pump(this.cur, now + AHEAD, now);
    }
    this.timer = window.setTimeout(this.tick, this.ctx.state === 'running' ? TICK_MS : 250);
  };

  /** Schedule every note of layer L that starts before `until` (`now` = the clock). */
  private pump(L: Layer, until: number, now: number) {
    let guard = 0;
    while (guard++ < 4000) {
      if (L.ei >= L.evs.length) L.next();
      const ev = L.evs[L.ei];
      if (!ev) break;
      const t = L.loopStart + ev.t;
      if (t >= until) break;
      L.ei++;
      if (t < now - 0.08) continue;   // too late (we were suspended): skip, do not burst
      this.play(L, ev, Math.max(t, now + 0.01));
    }
    if (L.amb) for (const ev of L.amb.upTo(until)) if (ev.t >= now - 0.08) this.play(L, ev, Math.max(ev.t, now + 0.01));
  }

  private play(L: Layer, ev: Ev, t: number) {
    const I = INST[ev.inst];
    const f = freqOf(ev.m);
    const amb = AMBIENT.has(ev.inst);
    if (!this.budget.reserve(t, t + I.life(f, ev.d), amb ? MAX_VOICES - 3 : MAX_VOICES)) { this.droppedBy[ev.inst] = (this.droppedBy[ev.inst] ?? 0) + 1; return; }
    this.played++;
    if (amb) this.ambPlayed++;
    if (!this.ctx || !L.gain || !this.nb) return;
    I.make({ ctx: this.ctx, dst: L.gain, nb: this.nb, t, f, v: ev.v * I.gain, d: ev.d });
  }

  // ---------------------------------------------------------------- one-shots and ducking
  /** Lower the music for a moment (a loud sound effect is playing). */
  duck(depth = 0.55, hold = 0.2, rel = 0.45) {
    const ctx = this.ctx;
    if (!ctx || !this.duckNode || !this.realtime || !this.cur) return;
    const t = ctx.currentTime, g = this.duckNode.gain, tau = rel / 3;
    const nowV = t < this.duckUntil ? this.duckDepth : 1 - (1 - this.duckDepth) * Math.exp(-(t - this.duckUntil) / tau);
    g.cancelScheduledValues(t);
    g.setValueAtTime(nowV, t);
    g.linearRampToValueAtTime(Math.min(depth, nowV), t + 0.03);
    g.setTargetAtTime(1, t + 0.03 + hold, tau);
    this.duckUntil = t + 0.03 + hold;
    this.duckDepth = Math.min(depth, nowV);
  }

  /** Play a few notes on top of the music (the music ducks under them). */
  private oneShot(evs: Ev[], level: number, duckTo: number, duckFor: number, count: 'fanfares' | 'lullabies') {
    const ctx = this.ctx;
    if (!ctx || !this.duckNode || !this.limiter || !this.nb || !this.realtime || !this.enabled || document.hidden || ctx.state !== 'running') return;
    this[count]++;
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(this.limiter);
    const t0 = ctx.currentTime + 0.05;
    let end = t0;
    for (const ev of evs) {
      const I = INST[ev.inst], f = freqOf(ev.m), t = t0 + ev.t;
      const life = I.life(f, ev.d);
      if (!this.budget.reserve(t, t + life)) continue;
      I.make({ ctx, dst: g, nb: this.nb, t, f, v: ev.v * I.gain, d: ev.d });
      end = Math.max(end, t + life);
    }
    this.duck(duckTo, duckFor, 0.6);
    setTimeout(() => g.disconnect(), (end - ctx.currentTime) * 1000 + 200);
  }
  /** A short happy fanfare (finish cards). */
  fanfare() { this.oneShot(fanfareEvents(), 1.4, 0.3, 1.6, 'fanfares'); }
  /** A soft falling flourish (bedtime). */
  lullaby() {
    const now = this.ctx?.currentTime ?? 0;
    if (now - this.lastLullaby < 6) return;
    this.lastLullaby = now;
    this.oneShot(lullabyEvents(), 1.2, 0.25, 2.6, 'lullabies');
  }

  // ---------------------------------------------------------------- finding the scene from the page
  private startWatching() {
    if (this.watch || typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      // back in the tab: wake the context (main.ts suspends it on hide; a browser may refuse until the next touch, which is fine)
      if (!document.hidden && this.ctx && this.ctx.state !== 'running' && this.enabled) (this.ctx as AudioContext).resume?.().catch(() => {});
      this.sync();
      if (!document.hidden) this.poll();
    });
    // a tap on "Good night" plays the lullaby flourish
    document.addEventListener('pointerdown', (e) => {
      const b = (e.target as Element | null)?.closest?.('.hud .action[data-id="goodnight"]');
      if (b && !(b as HTMLElement).hidden) this.lullaby();
    }, true);
    this.poll();
  }

  private poll = () => {
    if (this.watch) clearTimeout(this.watch);
    this.watch = 0;
    if (!document.hidden) {
      const d = detectScene();
      this.detected = d;
      this.setScene(d.scene, d.night);
      this.edges();
    }
    this.watch = window.setTimeout(this.poll, document.hidden ? 1000 : POLL_MS);
  };

  /** Moments to mark: a finish card showing up (fanfare), a new day starting (lullaby). */
  private edges() {
    const fin = !!document.querySelector('#game .pl-school-card.end:not([hidden]), #game .pl-xmas-card:not([hidden]), #game .pl-tennis-end:not([hidden]):not(:empty), #game .pl-dojo-end:not([hidden]):not(:empty)');
    if (fin && !this.finShown) this.fanfare();
    this.finShown = fin;
    const day = document.querySelector('#game .hud [data-c="day"] span')?.textContent ?? null;
    if (this.dayText !== null && day !== null && day !== this.dayText && this.wantScene === 'home') this.lullaby();
    if (day !== null) this.dayText = day;
  }

  // ---------------------------------------------------------------- tests
  state() {
    const ctx = this.ctx;
    const def = this.curId ? TUNES[this.curId] : null;
    const running = !!ctx && !!this.cur && this.running && ctx.state === 'running';
    return {
      scene: this.wantScene,
      tune: this.curId,
      night: this.night,
      playing: running,
      bpm: def?.bpm ?? 0,
      voices: ctx && this.realtime ? this.budget.active(ctx.currentTime) : 0,
      peakVoices: this.budget.peak,
      dropped: this.budget.dropped,
      fanfares: this.fanfares,
      lullabies: this.lullabies,
      setting: this.mode,
      scheduling: this.timer !== 0,
      loop: this.cur?.loop ?? null,
      ctx: ctx ? ctx.state : 'none',
      hidden: typeof document !== 'undefined' && document.hidden,
      detected: this.detected,
    };
  }

  /** Schedule `seconds` of one tune on an OfflineAudioContext (tests: renders a tune to samples). */
  renderTune(id: TuneId, seconds: number, loop = 0) {
    if (!this.ctx) throw new Error('not attached');
    const L = this.makeLayer(id, 0, 0.001);
    L.gain!.gain.cancelScheduledValues(0);
    L.gain!.gain.setValueAtTime(TUNES[id].level, 0);
    L.loop = loop;
    L.evs = TUNES[id].build(loop).evs;
    for (let t = 0; t < seconds; t += 0.25) this.pump(L, t + AHEAD, t);
  }

  /** The same scheduling with no sound at all: how many notes sound at once over `seconds`. */
  static simulate(id: TuneId, seconds: number, loop = 0) {
    const m = new Music();
    const L = new Layer(id, loop, 0);
    for (let t = 0; t < seconds; t += 0.25) m.pump(L, t + AHEAD, t);
    return { tune: id, seconds, maxVoices: m.budget.peak, dropped: m.budget.dropped, events: m.played, ambient: m.ambPlayed, droppedBy: m.droppedBy, loops: L.loop - loop + 1 };
  }
}

// ------------------------------------------------------------------ what scene is the game in?
/**
 * Looks at the page: nothing in the game or place code has to say what is playing.
 *  - the title card (.hud .title) showing: 'title'
 *  - #game[data-place] (the router sets it; ?place= in the URL before it does): town, school, tennis, dojo, squishy_shop
 *  - none of those: the home. Evening (she has been out today) gives the night tune.
 *  - in the town: on foot (the park) or driving; in the school: lesson or recess. These read the scene
 *    object the test hooks (window.__lt.scene) already expose, with the DOM as a fallback.
 */
export function detectScene(): { scene: SceneId | null; night: boolean } {
  const w = window as unknown as { __lt?: { scene?: Record<string, unknown> | null } };
  const title = document.querySelector<HTMLElement>('#game .hud .title');
  if (title && !title.hidden) return { scene: 'title', night: false };
  const g = document.getElementById('game');
  const place = g?.dataset.place || new URLSearchParams(location.search).get('place');
  const sc = w.__lt?.scene ?? null;
  switch (place) {
    case 'town': {
      const mode = typeof sc?.mode === 'string' ? sc.mode : null;
      const onFoot = mode ? mode === 'foot' || mode === 'board' : !!document.querySelector('#game .pl-town-park-toy:not([hidden])');
      return { scene: onFoot ? 'park' : 'town', night: false };
    }
    case 'school': {
      const phase = typeof sc?.phase === 'string' ? sc.phase : null;
      return { scene: phase === 'recess' || phase === 'toClass' ? 'recess' : 'school', night: false };
    }
    case 'tennis': case 'dojo': case 'squishy_shop': return { scene: place, night: false };
    case null: case undefined: case '': case 'home': return { scene: 'home', night: isEvening(sc) };
    default: return { scene: null, night: false };   // an unknown or tool-only place: quiet
  }
}

let eveningAt = 0, eveningVal = false;
function isEvening(sc: Record<string, unknown> | null): boolean {
  const now = performance.now();
  if (now - eveningAt < 1000) return eveningVal;
  eveningAt = now;
  try {
    const snap = (sc as { snapshot?: () => { evening?: boolean } } | null)?.snapshot?.();
    if (snap && typeof snap.evening === 'boolean') return (eveningVal = snap.evening);
    const raw = JSON.parse(localStorage.getItem('little-town-save-v1') || 'null');
    eveningVal = raw?.outingDoneToday === true;
  } catch { eveningVal = false; }
  return eveningVal;
}

/** The test hooks (window.__music): used by tools/tests/sound.mjs. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function installMusicHooks(music: Music, audioCtor: new () => any) {
  const w = window as unknown as Record<string, unknown>;
  w.__music = {
    state: () => music.state(),
    detect: () => detectScene(),
    setScene: (s: SceneId | null, night = false) => music.setScene(s, night),
    fanfare: () => music.fanfare(),
    lullaby: () => music.lullaby(),
    simulate: (id: TuneId, seconds: number, loop = 0) => Music.simulate(id, seconds, loop),
    tunes: () => Object.keys(TUNES),
    level: (id: TuneId, v?: number) => { if (v !== undefined) TUNES[id].level = v; return TUNES[id].level; },
    rng,
    /** Render a tune ('tune:<id>') or a sound effect ('fx:pop') to mono float samples (base64 of Float32), through the same master chain. */
    async render(what: string, seconds = 30, sampleRate = 22050, loop = 0, under: string | null = null) {
      const off = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
      const a = new audioCtor();
      a.attach(off, false);
      const [kind, name] = what.split(':');
      if (kind === 'tune') a.music.renderTune(name as TuneId, seconds, loop);
      else if (kind === 'fx') {
        // the effect fires at 1.0 s, after a second of silence (or of the tune `under` it): its level in the real chain
        if (under) a.music.renderTune(under as TuneId, seconds, loop);
        void off.suspend(1.0).then(() => { a[name](); void off.resume(); });
      }
      const buf = await off.startRendering();
      const data = buf.getChannelData(0);
      const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
      return btoa(s);
    },
  };
}
