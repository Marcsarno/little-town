// Every sound is synthesised in code. iOS only starts audio inside a user gesture, so the
// title screen's Play tap calls unlock(); before that every call is silently ignored.
// The first touch anywhere also unlocks it (so the title music can start), and the music, its
// scene finder and the ambience live in music.ts (they need no calls from the game).
// Sound setting (title screen switch): 'all' | 'fx' (music off, effects stay) | 'off', kept in
// localStorage under 'little-town-sound', not in the game save.
import { installMusicHooks, Music, type SoundMode } from './music';

export type { SoundMode };
const SOUND_KEY = 'little-town-sound';
const readMode = (): SoundMode => {
  try {
    const v = localStorage.getItem(SOUND_KEY);
    return v === 'fx' || v === 'off' ? v : 'all';
  } catch { return 'all'; }
};

const FIRST = ['pointerdown', 'touchend', 'pointerup', 'click'];
const PENTA = [0, 2, 4, 7, 9];
/** i-th note of a major pentatonic scale above `base` Hz. */
const penta = (i: number, base = 523.25) => base * Math.pow(2, (PENTA[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);

export interface ToneOpts {
  freq: number;
  to?: number;          // pitch slide target
  type?: OscillatorType;
  dur?: number;
  vol?: number;
  when?: number;        // delay in seconds
  lp?: number;          // lowpass cutoff
}

export interface NoiseOpts {
  dur?: number;
  vol?: number;
  type?: BiquadFilterType;
  freq?: number;
  to?: number;
  when?: number;
}

export class Audio {
  private ctx: BaseAudioContext | null = null;
  private out!: GainNode;
  private noiseBuf!: AudioBuffer;
  private stepFlip = false;
  /** the background music and ambience (music.ts) */
  readonly music = new Music();
  mode: SoundMode = readMode();

  constructor() {
    this.music.mode = this.mode;
  }

  /** The first touch anywhere unlocks the sound (iOS wants a gesture): the title music starts then. */
  armFirstTouch() {
    if (typeof window === 'undefined') return;
    const first = () => {
      this.unlock();
      if (this.ctx) for (const ev of FIRST) window.removeEventListener(ev, first, true);
    };
    for (const ev of FIRST) window.addEventListener(ev, first, true);
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.attach(new AC(), true);
    }
    this.resume();
  }

  /**
   * Build the sound graph on a context: effects (out) and music both go through one master and the
   * compressor the effects always had. `realtime` false = an OfflineAudioContext (the tests render with it).
   */
  attach(ctx: BaseAudioContext, realtime = true) {
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    const master = ctx.createGain();
    master.connect(comp).connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = this.mode === 'off' ? 0 : 0.8;
    this.out.connect(master);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.music.attach(ctx, master, this.noiseBuf, realtime);
  }

  /** Change the sound setting (the title switch): saved, applied to effects and music. */
  setMode(m: SoundMode) {
    this.mode = m;
    try { localStorage.setItem(SOUND_KEY, m); } catch { /* private mode: it just will not be remembered */ }
    if (this.ctx) this.out.gain.setTargetAtTime(m === 'off' ? 0 : 0.8, this.ctx.currentTime, 0.02);
    this.music.setMode(m);
  }

  /** Wake the context after the browser suspended it (app switch, screen lock). */
  resume() {
    const c = this.ctx as AudioContext | null;
    if (c && c.state !== 'running') c.resume().catch(() => {});
  }
  suspend() {
    const c = this.ctx as AudioContext | null;
    if (c && c.state === 'running') c.suspend().catch(() => {});
  }

  /** One synth voice (public so places can make their own sounds). */
  tone(o: ToneOpts) {
    const ctx = this.ctx;
    if (!ctx || this.mode === 'off') return;
    const t0 = ctx.currentTime + (o.when ?? 0);
    const dur = o.dur ?? 0.15;
    const vol = o.vol ?? 0.3;
    if (vol >= 0.15 && !o.when) this.music.duck();   // a loud effect: the music steps back a little
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.01), t0 + dur);
    g.gain.linearRampToValueAtTime(0, t0 + dur + 0.03);
    let head: AudioNode = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      head = head.connect(f);
    }
    head.connect(g).connect(this.out);
    osc.start(t0);
    osc.stop(t0 + dur + 0.06);
  }

  /** Filtered noise (public so places can make their own sounds). */
  noise(o: NoiseOpts) {
    const ctx = this.ctx;
    if (!ctx || this.mode === 'off') return;
    const t0 = ctx.currentTime + (o.when ?? 0);
    const dur = o.dur ?? 0.1;
    const vol = o.vol ?? 0.2;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.freq ?? 1500, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.01), t0 + dur);
    g.gain.linearRampToValueAtTime(0, t0 + dur + 0.03);
    src.connect(f).connect(g).connect(this.out);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  /** Soft footstep; alternates feet. `heavy` 0..1 for running. */
  step(heavy = 0) {
    this.stepFlip = !this.stepFlip;
    const p = this.stepFlip ? 1 : 0.88;
    this.noise({ type: 'lowpass', freq: 520 * p, to: 180, dur: 0.07, vol: 0.07 + heavy * 0.05 });
    this.tone({ freq: 140 * p, to: 80, dur: 0.06, vol: 0.06 + heavy * 0.04 });
  }

  /** Bubbly pop (pokes, collecting). `p` scales the pitch. */
  pop(p = 1, vol = 0.3) {
    this.tone({ freq: 620 * p, to: 300 * p, dur: 0.09, vol });
    this.tone({ freq: 1240 * p, dur: 0.04, vol: vol * 0.25, type: 'triangle' });
  }

  /** A squishy being squeezed: a wet squash then a bright pop. */
  squish() {
    this.noise({ freq: 1100, to: 300, dur: 0.14, vol: 0.25 });
    this.tone({ freq: 210, to: 90, dur: 0.12, vol: 0.3 });
    this.pop(1.5, 0.25);
  }

  /** Twinkly run up a pentatonic scale. */
  sparkle(vol = 0.1) {
    for (let k = 0; k < 6; k++) this.tone({ freq: penta(k + 10), dur: 0.22, vol, when: k * 0.045 });
  }

  /** A happy small-dog yip (two of them). */
  bark() {
    for (const w of [0, 0.17]) {
      this.tone({ freq: 720, to: 430, dur: 0.1, vol: 0.22, type: 'sawtooth', lp: 1900, when: w });
      this.noise({ freq: 1400, dur: 0.06, vol: 0.12, when: w });
    }
  }

  /** The found-it jingle: a rising chime with sleigh-bell shimmer. */
  jingle() {
    [0, 2, 4, 7, 9].forEach((n, k) => {
      this.tone({ freq: penta(n), dur: 0.4, vol: 0.24, when: k * 0.1 });
      this.tone({ freq: penta(n) * 2, dur: 0.2, vol: 0.08, type: 'triangle', when: k * 0.1 });
      this.noise({ type: 'highpass', freq: 6000, dur: 0.08, vol: 0.06, when: k * 0.1 + 0.05 });
    });
  }
  // ---------------------------------------------------------------- station sounds
  /** A happy little bell for each finished step. */
  ding(p = 1) {
    this.tone({ freq: 1568 * p, dur: 0.5, vol: 0.16 });
    this.tone({ freq: 3136 * p, dur: 0.25, vol: 0.05, type: 'triangle' });
  }

  /** Batter or butter in a hot pan. */
  sizzle(dur = 0.8) {
    this.noise({ type: 'highpass', freq: 4200, dur, vol: 0.09 });
    this.noise({ type: 'bandpass', freq: 2600, to: 1800, dur: dur * 0.7, vol: 0.05, when: 0.05 });
  }

  /** Water: a pour or a splash. */
  splash(vol = 0.2, dur = 0.45) {
    this.noise({ type: 'bandpass', freq: 900, to: 2400, dur, vol });
    this.tone({ freq: 380, to: 900, dur: 0.12, vol: vol * 0.4, when: 0.04 });
  }

  /** A clean plate (or a rubber duck). */
  squeak(p = 1) {
    this.tone({ freq: 1500 * p, to: 2300 * p, dur: 0.1, vol: 0.12, type: 'triangle' });
    this.tone({ freq: 2300 * p, to: 1700 * p, dur: 0.08, vol: 0.08, type: 'triangle', when: 0.09 });
  }

  /** A few bubbles popping. */
  bubbles(n = 4) {
    for (let k = 0; k < n; k++) this.tone({ freq: 700 + Math.random() * 900, to: 1600 + Math.random() * 800, dur: 0.06, vol: 0.12, when: k * 0.07 + Math.random() * 0.03 });
  }

  /** Scrubbing that counts: a soft swish and a little squeak that climbs as the thing gets cleaner (k 0..1). */
  rubTick(k = 0) {
    this.noise({ type: 'bandpass', freq: 1600 + Math.random() * 700 + k * 600, dur: 0.09, vol: 0.05 });
    this.tone({ freq: 900 + k * 1100, to: 1250 + k * 1300, dur: 0.06, vol: 0.035 + k * 0.02, type: 'triangle', when: 0.02 });
  }

  /** Scrub, brush, mop: a short soft swish. */
  scrub() {
    this.noise({ type: 'bandpass', freq: 1800 + Math.random() * 900, dur: 0.12, vol: 0.06 });
  }

  /** Kibble rattling into a bowl. */
  rattle() {
    for (let k = 0; k < 9; k++) this.noise({ type: 'bandpass', freq: 2500 + Math.random() * 2500, dur: 0.03, vol: 0.09, when: k * 0.05 + Math.random() * 0.02 });
  }

  /** Toy piano key i (0..7 = C4 D4 E4 F4 G4 A4 B4 C5). */
  note(i: number) {
    const semis = [0, 2, 4, 5, 7, 9, 11, 12][Math.max(0, Math.min(7, i))];
    const f = 261.63 * Math.pow(2, semis / 12);
    this.tone({ freq: f, dur: 0.7, vol: 0.22, type: 'triangle' });
    this.tone({ freq: f * 2, dur: 0.3, vol: 0.06 });
    this.tone({ freq: f * 4.02, dur: 0.12, vol: 0.03 });
  }

  /** Whoosh (a throw, a flip, the swing going by). */
  whoosh(p = 1) {
    this.noise({ type: 'bandpass', freq: 500 * p, to: 2200 * p, dur: 0.25, vol: 0.1 });
  }

  /** A friendly toy-car horn (two short honks). */
  horn() {
    for (const w of [0, 0.16]) {
      this.tone({ freq: 440, dur: 0.12, vol: 0.18, type: 'square', lp: 1400, when: w });
      this.tone({ freq: 554, dur: 0.12, vol: 0.12, type: 'square', lp: 1400, when: w });
    }
  }

  /** A soft rubbery bump (strength 0..1). */
  boing(strength = 0.6) {
    this.tone({ freq: 180 + strength * 120, to: 420 + strength * 200, dur: 0.22, vol: 0.12 + strength * 0.14, type: 'triangle' });
    this.tone({ freq: 90, to: 60, dur: 0.12, vol: 0.12 * strength });
  }

  /** Wheee at the top of the swing. */
  whee() {
    this.tone({ freq: 660, to: 1320, dur: 0.35, vol: 0.12, type: 'triangle' });
    this.sparkle(0.05);
  }
}

export const audio = new Audio();
audio.armFirstTouch();
export const music = audio.music;
installMusicHooks(music, Audio);

// the speaker switch on the title screen is its own module (loaded after this one, so it can import audio)
void import('../ui/sound-toggle');
