// The music of Little Town as data: every tune is a function that writes one loop of note events.
// Nothing here makes sound (music.ts does); it only says which instrument plays which pitch when.
// Everything is gentle on purpose: major or pentatonic, 70 to 110 bpm, never busy. The carols used
// (Jingle Bells, Deck the Halls, We Wish You a Merry Christmas, Silent Night) are public domain; the
// notes below are written out by hand for this game.

export type InstId =
  | 'box' | 'celesta' | 'marimba' | 'pad' | 'uke' | 'pluck' | 'toy' | 'bubble' | 'bass' | 'drone'
  | 'bells' | 'kick' | 'shaker' | 'block'
  // ambience (ambience.ts)
  | 'chirp' | 'gust' | 'tick' | 'hum';

/** One note. `t` and `d` are seconds, `m` is a MIDI pitch (60 = middle C), `v` is 0..1 loudness. */
export interface Ev { t: number; inst: InstId; m: number; d: number; v: number }
export interface Built { evs: Ev[]; len: number }

export type TuneId = 'title' | 'home' | 'home_night' | 'town' | 'park' | 'school' | 'recess' | 'squishy_shop' | 'tennis' | 'dojo';
/** The scene names the rest of the game knows (home_night is home in the evening). */
export type SceneId = Exclude<TuneId, 'home_night'>;
export type AmbKind = 'outdoor' | 'park' | 'home' | null;

export interface TuneDef {
  id: TuneId;
  bpm: number;
  /** Layer gain: set so each tune sits at a similar loudness (measured by tools/tests/sound.mjs). */
  level: number;
  ambience: AmbKind;
  build(loop: number): Built;
}

// ------------------------------------------------------------------ small helpers
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'F#4' -> 66, 'Bb3' -> 58 (C4 = 60). */
export function midi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error('bad note ' + name);
  return PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (Number(m[3]) + 1);
}

/** A small seeded random generator so a tune varies the same way every time it is built. */
export function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Chord { root: number; tones: number[] }
const CHORD_TONES: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10] };
/** 'Am' -> pitch classes, with the whole tune transposed by `tr` semitones. */
function chord(name: string, tr = 0): Chord {
  const m = /^([A-G])([#b]?)(m7|m|7)?$/.exec(name);
  if (!m) throw new Error('bad chord ' + name);
  const root = (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + tr + 120) % 12;
  return { root, tones: CHORD_TONES[m[3] ?? ''].map((t) => (root + t) % 12) };
}
/** The pitch class `pc` placed in the octave window starting at `lo`. */
const inWindow = (pc: number, lo: number) => lo + (((pc - lo) % 12) + 12) % 12;
/** Chord notes for a pad or a strum, kept between lo and lo + 11. */
const voicing = (c: Chord, lo = 55) => c.tones.map((p) => inWindow(p, lo)).sort((a, b) => a - b);
const bassOf = (c: Chord) => inWindow(c.root, 48);   // C3..B3: low, but a phone speaker can still show it

/** Collects the events of one loop. Times are written in beats and stored in seconds. */
class Score {
  evs: Ev[] = [];
  readonly spb: number;
  constructor(readonly bpm: number, readonly bpb: number, public bars: number) { this.spb = 60 / bpm; }
  get len() { return this.bars * this.bpb * this.spb; }
  note(beat: number, inst: InstId, m: number, dBeats: number, v: number) {
    this.evs.push({ t: beat * this.spb, inst, m, d: dBeats * this.spb, v });
  }
  /**
   * A melody written as text: 'E5:1.5 G5 C6:2 r:1' (name:beats, 1 beat by default, r = rest, | is ignored).
   * `tr` transposes, `gate` shortens the written length, `keep` can thin the notes out. Returns the end beat.
   */
  line(beat: number, s: string, inst: InstId, v: number, o: { tr?: number; gate?: number; keep?: (i: number) => boolean; vs?: (i: number) => number } = {}): number {
    let b = beat, i = 0;
    for (const tok of s.split(/\s+/)) {
      if (!tok || tok === '|') continue;
      const [n, ds] = tok.split(':');
      const d = ds === undefined ? 1 : Number(ds);
      if (n !== 'r' && (!o.keep || o.keep(i))) this.note(b, inst, midi(n) + (o.tr ?? 0), d * (o.gate ?? 0.95), v * (o.vs ? o.vs(i) : 1));
      if (n !== 'r') i++;
      b += d;
    }
    return b;
  }
  finish(): Built {
    this.evs.sort((a, b) => a.t - b.t);
    return { evs: this.evs, len: this.len };
  }
}

/** Chords written one per bar ('F/G' = two chords in a bar). Calls f(chord, startBeat, lengthBeats). */
function eachChord(sc: Score, chords: string[], tr: number, f: (c: Chord, beat: number, len: number, bar: number) => void) {
  chords.forEach((spec, bar) => {
    const parts = spec.split('/');
    const len = sc.bpb / parts.length;
    parts.forEach((p, k) => f(chord(p, tr), bar * sc.bpb + k * len, len, bar));
  });
}

/** A soft pad: each chord held for its length, `n` of its notes. */
function padLayer(sc: Score, chords: string[], tr: number, v: number, n = 2, lo = 57) {
  eachChord(sc, chords, tr, (c, beat, len) => {
    const vo = voicing(c, lo);
    const pick = n >= vo.length ? vo : n === 1 ? [vo[1]] : n === 2 ? [vo[1], vo[2]] : vo.slice(0, n);
    for (const m of pick) sc.note(beat, 'pad', m, len, v);
  });
}

/** Uke chuck: a quick down-strum of the chord. */
function strum(sc: Score, beat: number, c: Chord, v: number, up = false) {
  const vo = voicing(c, 60).slice(0, 3);
  (up ? [...vo].reverse() : vo).forEach((m, k) => sc.note(beat + k * 0.035, 'uke', m, 0.5, v * (k === 0 ? 1 : 0.85)));
}

// ------------------------------------------------------------------ the carols (public domain)
const C = (...s: string[]) => s.join(' ');
const JINGLE_BELLS = C(
  'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:.5 E4:4',
  'F4:1 F4:1 F4:1.5 F4:.5 F4:1 E4:1 E4:1 E4:.5 E4:.5 E4:1 D4:1 D4:1 E4:1 D4:2 G4:2',
  'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:.5 E4:4',
  'F4:1 F4:1 F4:1.5 F4:.5 F4:1 E4:1 E4:1 E4:1 G4:1 G4:1 F4:1 D4:1 C4:4');
const JINGLE_CHORDS = ['C', 'C', 'C', 'C', 'F', 'C', 'G7', 'G7', 'C', 'C', 'C', 'C', 'F', 'C', 'G7', 'C'];
const DECK_A = 'G4:1.5 F4:.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 C4:1 B3:1 C4:2';
const DECK = C(
  DECK_A, DECK_A,
  'D4:1.5 E4:.5 F4:1 D4:1 E4:1.5 F4:.5 G4:1 D4:1 E4:.5 F#4:.5 G4:1 A4:.5 B4:.5 C5:1 B4:1 A4:1 G4:2',
  'G4:1.5 F4:.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 A4:.5 A4:.5 A4:.5 A4:.5 G4:1.5 F4:.5 E4:1 D4:1 C4:2');
const DECK_CHORDS = ['C', 'C', 'G7/C', 'G7/C', 'C', 'C', 'G7/C', 'G7/C', 'G7', 'C', 'G/D', 'G', 'C', 'C', 'F/C', 'G7/C'];
// 3/4, key of G: seven bars, then an ending bar (or a lead-in bar for the second time round)
const WISH = C(
  'G4:1 G4:.5 A4:.5 G4:.5 F#4:.5 E4:1 E4:1 E4:1',
  'A4:1 A4:.5 B4:.5 A4:.5 G4:.5 F#4:1 D4:1 D4:1',
  'B4:1 B4:.5 C5:.5 B4:.5 A4:.5 G4:1 E4:1 D4:.5 D4:.5',
  'E4:1 A4:1 F#4:1');
const WISH_CHORDS = ['G', 'C', 'D', 'D', 'G', 'Em', 'D', 'G'];
// 6/8 written in dotted-quarter beats (a quarter note is .667, an eighth .333)
const SILENT = C(
  'G4:1 A4:.333 G4:.667 E4:2 G4:1 A4:.333 G4:.667 E4:2',
  'D5:1.333 D5:.667 B4:2 C5:1.333 C5:.667 G4:2',
  'A4:1.333 A4:.667 C5:1 B4:.333 A4:.667 G4:1 A4:.333 G4:.667 E4:2',
  'A4:1.333 A4:.667 C5:1 B4:.333 A4:.667 G4:1 A4:.333 G4:.667 E4:2',
  'D5:1.333 D5:.667 F5:1 D5:.333 B4:.667 C5:2 E5:2',
  'C5:.667 G4:.667 E4:.667 G4:1 F4:.333 D4:.667 C4:2 r:2');
const SILENT_CHORDS = ['C', 'C', 'C', 'C', 'G7', 'G7', 'C', 'C', 'F', 'F', 'C', 'C', 'F', 'F', 'C', 'C', 'G7', 'G7', 'C', 'C', 'C', 'G7', 'C', 'C'];

// ------------------------------------------------------------------ title and home: music box and pad
function title(loop: number): Built {
  const sc = new Score(72, 4, 16), tr = -5;   // G major
  const A1 = 'E5:1.5 G5:.5 C6:1 G5:1 A5:1.5 G5:.5 E5:2 F5:1 A5:1 G5:1 E5:1 D5:3 r:1';
  const A2 = 'E5:1.5 G5:.5 C6:1 E6:1 D6:1.5 C6:.5 A5:2 G5:1 A5:1 F5:1 D5:1 C5:4';
  const B = 'A5:1 C6:1 A5:1 F5:1 G5:1 E5:1 G5:2 F5:1 A5:1 D6:2 B5:1 G5:1 D5:2';
  const second = loop % 2 === 1;
  sc.line(0, A1, 'box', 0.8, { tr });
  sc.line(16, A2, 'box', 0.8, { tr });
  sc.line(32, B, 'box', 0.75, { tr });
  sc.line(48, A2, second ? 'celesta' : 'box', 0.8, { tr });
  const chords = ['C', 'Am', 'F', 'G', 'C', 'Am', 'F/G', 'C', 'F', 'C', 'Dm', 'G', 'C', 'Am', 'F/G', 'C'];
  padLayer(sc, chords, tr, 0.55, 2);
  // a twinkle of the chord, high up, every other loop
  if (second) eachChord(sc, chords, tr, (c, b, _len, bar) => { if (bar % 2 === 0) voicing(c, 79).forEach((m, k) => sc.note(b + 2.5 + k * 0.25, 'celesta', m, 0.5, 0.28)); });
  eachChord(sc, chords, tr, (c, b, _len, bar) => { if (bar % 4 === 0) sc.note(b, 'bass', bassOf(c), 3, 0.4); });
  return sc.finish();
}

function home(loop: number): Built {
  const k = loop % 6;
  if (k === 1) return carolLoop(JINGLE_BELLS, JINGLE_CHORDS, 76, 4, 0, 16);
  if (k === 3) return carolLoop(DECK, DECK_CHORDS, 76, 4, 0, 16);
  if (k === 5) return wishLoop();
  const sc = new Score(76, 4, 16);
  const A = 'G4:1 C5:1 E5:1.5 D5:.5 A4:1 C5:1 F5:2 E5:1 G5:1 E5:1 C5:1 D5:3 r:1';
  const A2 = 'G4:1 C5:1 E5:1.5 D5:.5 C5:1 E5:1 A5:2 G5:1 F5:1 E5:1 D5:1 D5:2 C5:2';
  const B = 'E5:1.5 C5:.5 E5:1 A5:1 A5:1 F5:1 D5:2 B4:1 D5:1 G5:2 E5:1 G5:1 C6:2';
  const B2 = 'E5:1.5 C5:.5 E5:1 A5:1 A5:1 G5:.5 F5:.5 E5:1 C5:1 D5:1 F5:1 B4:1 D5:1 C5:3 r:1';
  const echo = k === 2;
  sc.line(0, A, 'box', 0.8, {});
  sc.line(16, A2, 'box', 0.8, {});
  sc.line(32, B, 'box', 0.78, {});
  sc.line(48, B2, 'box', 0.78, {});
  if (echo) {
    sc.line(0, A, 'celesta', 0.3, { tr: 12, keep: (i) => i % 2 === 0 });
    sc.line(32, B, 'celesta', 0.3, { tr: 12, keep: (i) => i % 2 === 1 });
  }
  const chords = ['C', 'F', 'C', 'G', 'C', 'Am', 'F', 'G/C', 'Am', 'Dm', 'G', 'C', 'Am', 'F', 'G7', 'C'];
  padLayer(sc, chords, 0, 0.55, 2);
  eachChord(sc, chords, 0, (c, b, _len, bar) => { if (bar % 2 === 0) sc.note(b, 'bass', bassOf(c), 3.5, 0.38); });
  return sc.finish();
}

/** A carol quoted softly in 4/4 (music box, pad); `twice` plays an 8-bar carol two times (the second on celesta). */
function carolLoop(melody: string, chords: string[], bpm: number, bpb: number, tr: number, bars: number, twice = false): Built {
  const sc = new Score(bpm, bpb, bars);
  const shift = 12 + tr;
  sc.line(0, melody, 'box', 0.6, { tr: shift });
  if (twice) sc.line(8 * bpb, melody, 'celesta', 0.5, { tr: shift });
  const full = twice ? [...chords, ...chords] : chords;
  padLayer(sc, full, tr, 0.5, 2);
  eachChord(sc, full, tr, (c, b, _len, bar) => { if (bar % 2 === 0) sc.note(b, 'bass', bassOf(c), 3, 0.3); });
  return sc.finish();
}

/** We Wish You a Merry Christmas in 3/4: a lead-in bar, then eight bars two times (17 bars). */
function wishLoop(): Built {
  const sc = new Score(84, 3, 17), shift = 12;
  sc.note(2, 'box', midi('D4') + shift, 0.9, 0.55);
  sc.line(3, WISH + ' G4:2 D4:1', 'box', 0.6, { tr: shift });
  sc.line(27, WISH + ' G4:3', 'celesta', 0.55, { tr: shift });
  const all = ['D', ...WISH_CHORDS, ...WISH_CHORDS];
  padLayer(sc, all, 0, 0.5, 2);
  all.forEach((cn, bar) => { if (bar > 0) sc.note(bar * 3, 'bass', bassOf(chord(cn)), 1.2, 0.3); });
  return sc.finish();
}

/** Home at night: Silent Night (6/8, slow) every other loop, a rocking lullaby in between. */
function homeNight(loop: number): Built {
  const sc = new Score(54, 2, 24);   // a beat is a dotted quarter
  if (loop % 2 === 0) {
    sc.line(0, SILENT, 'box', 0.7, { tr: 12 });
    padLayer(sc, SILENT_CHORDS, 0, 0.5, 2);
    SILENT_CHORDS.forEach((cn, bar) => { if (bar % 2 === 0) sc.note(bar * 2, 'bass', bassOf(chord(cn)), 3.5, 0.28); });
    // a few soft celesta notes over the two held bars at the end
    const hi = voicing(chord('C'), 64);
    hi.forEach((m, j) => sc.note(44 + j * 0.667, 'celesta', m + 12, 0.8, 0.22));
    sc.note(46.667, 'celesta', hi[0] + 24, 1.2, 0.18);
  } else {
    // the lullaby: rocking arpeggios over C Am F G, a pentatonic tune on top
    const chords = ['C', 'Am', 'F', 'G', 'C', 'Am', 'F', 'G', 'Am', 'F', 'C', 'G', 'F', 'C', 'G', 'C', 'C', 'Am', 'F', 'G', 'C', 'F', 'G', 'C'];
    chords.forEach((cn, bar) => {
      const vo = voicing(chord(cn), 60);
      [0, 1, 2].forEach((ix, j) => sc.note(bar * 2 + (j * 2) / 3, 'celesta', vo[ix] + 12, 0.5, 0.32));
      sc.note(bar * 2, 'pad', vo[1], 2.2, 0.4);
      sc.note(bar * 2, 'pad', vo[2], 2.2, 0.4);
    });
    sc.line(0, 'E5:2 G5:2 A5:1 G5:1 E5:2 D5:4 r:2 E5:2 G5:2 C6:1 A5:1 G5:2 E5:2', 'box', 0.65, {});
    sc.line(24, 'A5:2 G5:2 E5:1 G5:1 A5:2 C6:4 r:2 A5:2 G5:2 E5:1 D5:1 C5:4', 'box', 0.6, {});
  }
  return sc.finish();
}

// ------------------------------------------------------------------ town (driving), park (on foot), recess
const TOWN_A = 'A4:.5 C5:.5 D5:1 C5:.5 A4:.5 G4:1 | A4:.5 G4:.5 F4:1 r:.5 G4:.5 A4:1 | D5:.5 C5:.5 Bb4:1 A4:.5 Bb4:.5 C5:1 | A4:2 G4:1 r:1';
const TOWN_A2 = 'A4:.5 C5:.5 D5:1 C5:.5 A4:.5 G4:1 | F5:1 D5:1 A4:.5 D5:.5 C5:1 | Bb4:1 D5:1 C5:1 G4:1 | F4:2 r:1 A4:.5 C5:.5';
const TOWN_B = 'D5:1 F5:1 E5:.5 D5:.5 C5:1 | D5:1.5 C5:.5 Bb4:2 | A4:.5 C5:.5 F5:1 E5:.5 C5:.5 A4:1 | G4:2 r:1 G4:.5 A4:.5 | D5:1 A4:1 D5:1 F5:1 | D5:1 C5:.5 Bb4:.5 A4:2 | G4:1 A4:1 C5:1 D5:1 | C5:2 r:2';
const TOWN_CHORDS = ['F', 'F', 'Bb', 'C', 'F', 'Dm', 'Bb/C', 'F', 'Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'C', 'C7'];

interface TownOpts { bpm: number; tr: number; thin: number; shaker: boolean; kick: boolean; bright: boolean; seed: number }

function townBuild(loop: number, o: TownOpts): Built {
  const sc = new Score(o.bpm, 4, 16), r = rng(o.seed + loop * 7);
  const mel = (i: number) => (o.thin >= 1 || i % 4 === 0 || r() < o.thin);
  const second = loop % 2 === 1;
  sc.line(0, TOWN_A, 'marimba', 0.62, { tr: o.tr, keep: mel });
  sc.line(16, TOWN_A2, 'marimba', 0.62, { tr: o.tr, keep: mel });
  sc.line(32, TOWN_B, 'marimba', 0.62, { tr: o.tr, keep: mel });
  if (second || o.bright) sc.line(32, TOWN_B, o.bright ? 'toy' : 'celesta', 0.22, { tr: o.tr + 12, keep: (i) => i % 2 === 0 });
  eachChord(sc, TOWN_CHORDS, o.tr, (c, b, len, bar) => {
    if (o.thin >= 1) {
      // bouncy: chuck on 2 and 4, a little up-strum after 2
      strum(sc, b + 1, c, 0.55);
      if (len === 4) { strum(sc, b + 3, c, 0.55); if (bar % 2 === 1) strum(sc, b + 1.5, c, 0.28, true); }
      sc.note(b, 'bass', bassOf(c), 0.9, 0.55);
      if (len === 4) sc.note(b + 2, 'bass', inWindow((c.root + 7) % 12, 48), 0.9, 0.45);
      if (o.kick && len === 4) { sc.note(b, 'kick', 36, 0.3, 0.34); sc.note(b + 2, 'kick', 36, 0.3, 0.25); }
      if (o.shaker && len === 4) for (let k = 0; k < 8; k++) if (k % 2 === 1 || bar % 4 === 3) sc.note(b + k * 0.5, 'shaker', 90, 0.1, k % 2 === 1 ? 0.5 : 0.28);
      if (!o.shaker && len === 4 && bar % 4 === 3) sc.note(b + 3.5, 'bells', 90, 0.2, 0.3);
    } else {
      // thinned out for the park: one soft chuck, a pad underneath
      if (len === 4) strum(sc, b + 1, c, 0.32);
      if (len === 4 && bar % 2 === 0) sc.note(b, 'bass', bassOf(c), 1.2, 0.4);
    }
  });
  padLayer(sc, TOWN_CHORDS, o.tr, o.thin < 1 ? 0.45 : 0.4, o.thin < 1 ? 2 : 1);
  return sc.finish();
}

// ------------------------------------------------------------------ school: bright marimba, light
const SCHOOL_A = 'D5:1 B4:.5 D5:.5 G5:1 D5:1 | E5:1 D5:.5 B4:.5 G4:2 | E5:1 G5:1 E5:1 C5:1 | A4:1 B4:1 A4:2';
const SCHOOL_A2 = 'D5:1 B4:.5 D5:.5 G5:1 B5:1 | A5:1 G5:.5 E5:.5 D5:2 | E5:1 D5:1 C5:1 B4:1 | G4:3 r:1';
const SCHOOL_B = 'C5:1 E5:1 A5:1 E5:1 | D5:1 F#5:1 A5:2 | G5:1 D5:1 B4:1 D5:1 | E5:2 G5:1 B5:1 | C6:1 B5:.5 A5:.5 G5:1 E5:1 | F#5:1 A5:1 D6:2 | B5:1 G5:1 D5:1 B4:1 | A4:2 r:2';
const SCHOOL_CHORDS = ['G', 'Em', 'C/D', 'G', 'G', 'Em', 'C/D', 'G', 'Am', 'D', 'G', 'Em', 'C', 'D', 'G', 'D'];

function school(loop: number): Built {
  const sc = new Score(92, 4, 16), second = loop % 2 === 1;
  sc.line(0, SCHOOL_A, 'marimba', 0.85, {});
  sc.line(16, SCHOOL_A2, 'marimba', 0.85, {});
  sc.line(32, SCHOOL_B, 'marimba', 0.85, {});
  if (second) sc.line(0, SCHOOL_A, 'celesta', 0.3, { tr: 12, keep: (i) => i % 2 === 0 });
  eachChord(sc, SCHOOL_CHORDS, 0, (c, b, len, bar) => {
    const vo = voicing(c, 64);
    if (len === 4 && bar % 2 === 1) [0, 1, 2, 1].forEach((ix, k) => sc.note(b + 2 + k * 0.5, 'marimba', vo[ix] + 12, 0.5, 0.2));
    if (len === 4) sc.note(b, 'bass', bassOf(c), 1.5, 0.38);
    if (len === 4) { sc.note(b + 1, 'block', 80, 0.1, 0.16); sc.note(b + 3, 'block', 76, 0.1, 0.12); }
  });
  padLayer(sc, SCHOOL_CHORDS, 0, 0.4, 2);
  return sc.finish();
}

// ------------------------------------------------------------------ squishy shop: bubbly, toy-like, plucky
function squishy(loop: number): Built {
  const sc = new Score(100, 4, 16), r = rng(41 + loop * 5);
  const H1 = 'D5:.5 F#5:.5 A5:.5 F#5:.5 D5:.5 F#5:.5 A5:1 | B5:.5 A5:.5 F#5:.5 A5:.5 D5:2 | B4:.5 D5:.5 F#5:.5 D5:.5 B4:.5 D5:.5 F#5:1 | G5:.5 F#5:.5 D5:.5 F#5:.5 B4:2';
  const H2 = 'G4:.5 B4:.5 D5:.5 B4:.5 G5:1 D5:1 | A4:.5 C#5:.5 E5:.5 C#5:.5 A5:1 E5:1 | F#5:1 A5:1 D6:1 A5:1 | E5:2 C#5:1 r:1';
  const H3 = 'D5:.5 F#5:.5 A5:.5 D6:.5 A5:1 F#5:1 | G5:1 E5:.5 G5:.5 B5:2 | B4:.5 D5:.5 F#5:.5 A5:.5 F#5:1 D5:1 | E5:1 G5:1 A5:1 C#6:1';
  const H4 = 'G5:.5 F#5:.5 D5:.5 F#5:.5 B4:2 | A4:.5 C#5:.5 E5:.5 A5:.5 E5:1 C#5:1 | F#5:1 D5:1 A4:1 D5:1 | D5:3 r:1';
  sc.line(0, H1, 'toy', 0.8, {});
  sc.line(16, H2, 'toy', 0.8, {});
  sc.line(32, loop % 2 ? H3 : H1, 'toy', 0.8, {});
  sc.line(48, H4, 'toy', 0.8, {});
  const chords = ['D', 'D', 'Bm', 'Bm', 'G', 'A', 'D', 'A', 'D', 'G', 'Bm', 'A', 'G', 'A', 'D', 'D'];
  eachChord(sc, chords, 0, (c, b, _len, bar) => {
    sc.note(b, 'bass', bassOf(c), 0.8, 0.5);
    sc.note(b + 2.5, 'bass', inWindow((c.root + 7) % 12, 48), 0.6, 0.38);
    sc.note(b + 1, 'shaker', 90, 0.1, 0.3);
    sc.note(b + 3, 'shaker', 90, 0.1, 0.3);
    if (bar % 4 === 3) sc.note(b + 3.5, 'bells', 90, 0.2, 0.35);
    // bubbles at random places, from the D pentatonic scale
    const n = r() < 0.6 ? 1 : 2;
    for (let k = 0; k < n; k++) sc.note(b + 0.25 + r() * 3.5, 'bubble', [74, 76, 78, 81, 83, 86][Math.floor(r() * 6)], 0.2, 0.3 + r() * 0.2);
  });
  padLayer(sc, chords, 0, 0.3, 2);
  return sc.finish();
}

// ------------------------------------------------------------------ tennis: light, steady, sparse (it leaves room for the ball)
function tennis(loop: number): Built {
  const sc = new Score(100, 4, 16), r = rng(77 + loop * 3);
  const chords = ['A', 'F#m', 'D', 'E', 'A', 'F#m', 'D', 'E', 'D', 'E', 'A', 'F#m', 'D', 'E', 'A', 'E'];
  const motifs = ['E5:1 r:.5 C#5:.5 B4:1 A4:1', 'F#5:1.5 E5:.5 C#5:2', 'D5:1 r:.5 E5:.5 F#5:1 E5:1', 'E5:1 B4:1 r:2'];
  const sparse = [1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0, 1, 0, 1, 1];
  chords.forEach((cn, bar) => {
    const c = chord(cn), b = bar * 4;
    sc.note(b, 'bass', bassOf(c), 1, 0.5);
    sc.note(b + 2, 'bass', inWindow((c.root + 7) % 12, 48), 1, 0.42);
    sc.note(b, 'kick', 36, 0.3, 0.38);
    sc.note(b + 1, 'block', 70, 0.1, 0.14);
    sc.note(b + 3, 'block', 66, 0.1, 0.12);
    if (sparse[bar] && (loop % 2 === 0 || r() < 0.7)) sc.line(b, motifs[bar % 4], 'marimba', 0.5, {});
  });
  padLayer(sc, chords, 0, 0.2, 2, 52);
  return sc.finish();
}

// ------------------------------------------------------------------ dojo: calm pentatonic, a wooden block, a low drone
function dojo(loop: number): Built {
  const sc = new Score(70, 4, 16), r = rng(13 + loop * 11);
  const phrases = [
    'D5:1.5 r:.5 F5:1 G5:1 | A5:3 r:1 | G5:1 F5:1 D5:2 | C5:2 r:2',
    'D5:1 F5:1 A5:1 C6:1 | A5:2 G5:2 | F5:1.5 G5:.5 F5:1 D5:1 | D5:3 r:1',
    'A4:2 C5:1 D5:1 | F5:3 r:1 | G5:1 A5:1 G5:1 F5:1 | D5:4',
    'C5:1.5 D5:.5 F5:2 | G5:2 F5:1 D5:1 | C5:2 A4:2 | D5:4',
  ];
  for (let ph = 0; ph < 4; ph++) {
    // two bars of calm, two of listening
    const s = phrases[(ph + loop) % 4].split('|').map((x) => x.trim());
    sc.line(ph * 16, s.slice(0, 2).join(' '), 'pluck', 0.55, { keep: () => r() > 0.08 });
    if (ph % 2 === 1) sc.line(ph * 16 + 8, s.slice(2).join(' '), 'pluck', 0.5, {});
  }
  for (let bar = 0; bar < 16; bar += 4) {
    sc.note(bar * 4, 'drone', 50, 16, 0.07);   // D3 and its fifth
    sc.note(bar * 4, 'drone', 57, 16, 0.15);
  }
  for (let bar = 0; bar < 16; bar++) {
    if (bar % 2 === 0) sc.note(bar * 4, 'block', 70, 0.1, 0.28);
    if (bar % 4 === 2) sc.note(bar * 4 + 2, 'block', 66, 0.1, 0.18);
  }
  return sc.finish();
}

// ------------------------------------------------------------------ one-shots
/** A short happy fanfare for a finish card (about 2 s). */
export function fanfareEvents(): Ev[] {
  const sc = new Score(120, 4, 2);
  sc.line(0, 'C5:.5 E5:.5 G5:.5 C6:.5 E6:1.5', 'celesta', 0.9, {});
  sc.line(0, 'C5:.5 E5:.5 G5:.5 C6:.5 E6:1.5', 'marimba', 0.5, { tr: -12 });
  sc.line(2.5, 'G5:.5 C6:2', 'celesta', 0.8, {});
  for (const m of [72, 76, 79, 84]) sc.note(2.5, 'box', m, 2, 0.35);
  for (let k = 0; k < 5; k++) sc.note(2.5 + k * 0.12, 'bells', 90, 0.2, 0.3);
  sc.note(0, 'kick', 36, 0.3, 0.45);
  return sc.finish().evs;
}

/** A soft falling flourish at bedtime (about 3 s). */
export function lullabyEvents(): Ev[] {
  const sc = new Score(66, 4, 3);
  sc.line(0, 'E6:1 C6:1 A5:1 G5:1 E5:2 C5:3', 'box', 0.6, {});
  for (const m of [60, 64, 67, 72]) sc.note(0, 'pad', m, 4, 0.35);
  sc.line(1, 'G6:1 E6:1 C6:1', 'celesta', 0.25, {});
  return sc.finish().evs;
}

export const TUNES: Record<TuneId, TuneDef> = {
  title: { id: 'title', bpm: 72, level: 0.121, ambience: null, build: title },
  home: { id: 'home', bpm: 76, level: 0.125, ambience: 'home', build: home },
  home_night: { id: 'home_night', bpm: 54, level: 0.144, ambience: 'home', build: homeNight },
  town: { id: 'town', bpm: 104, level: 0.202, ambience: 'outdoor', build: (l) => townBuild(l, { bpm: 104, tr: 0, thin: 1, shaker: false, kick: true, bright: false, seed: 5 }) },
  park: { id: 'park', bpm: 96, level: 0.16, ambience: 'park', build: (l) => townBuild(l, { bpm: 96, tr: 0, thin: 0.55, shaker: false, kick: false, bright: false, seed: 9 }) },
  school: { id: 'school', bpm: 92, level: 0.164, ambience: null, build: school },
  recess: { id: 'recess', bpm: 108, level: 0.209, ambience: 'outdoor', build: (l) => townBuild(l, { bpm: 108, tr: 2, thin: 1, shaker: true, kick: true, bright: true, seed: 21 }) },
  squishy_shop: { id: 'squishy_shop', bpm: 100, level: 0.249, ambience: null, build: squishy },
  tennis: { id: 'tennis', bpm: 100, level: 0.262, ambience: 'outdoor', build: tennis },
  dojo: { id: 'dojo', bpm: 70, level: 0.248, ambience: null, build: dojo },
};
