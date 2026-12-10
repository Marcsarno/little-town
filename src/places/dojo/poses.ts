// The jiu-jitsu moves as small keyframe tables. There are no baked jiu-jitsu clips on the people
// skeleton yet, so these poses are laid over whatever the body is (the placeholder figure or the
// real skeleton, see fighter.ts). Made to read well from the game camera, not to be anatomically
// perfect.
//
// Channels (radians unless noted; "L" = her left, +X when she faces +Z):
//   x, y, z     whole-body offset in metres for a 1.2 m person (scaled by height), her local frame
//   pitch       whole body tips forward (+) / back (-) about a point `pv` m above her feet
//   roll        whole body turns about its own head-to-toe axis (lying: onto her side)
//   lean        whole body leans sideways, to her right (+), about the same point
//   turn        whole body turns about the world's up axis
//   (applied as turn, then pitch, then roll, then lean)
//   pv          height of that pivot (m, 1.2 m person)
//   sp spz spy  spine: bend forward (+), bend to her left (+), twist
//   hd hdy hdz  head: nod forward (+), turn, tilt to her left (+)
//   aLr aLf eL  left arm: raise out to the side (+), swing forward/up (+), elbow bend (+)
//   aRr aRf eR  right arm
//   lLf lLo kL  left leg: swing forward/up (+), out to the side (+), knee bend (+)
//   lRf lRo kR  right leg
export const CHANNELS = ['x', 'y', 'z', 'pitch', 'roll', 'turn', 'lean', 'pv', 'sp', 'spz', 'spy', 'hd', 'hdy', 'hdz',
  'aLr', 'aLf', 'eL', 'aRr', 'aRf', 'eR', 'lLf', 'lLo', 'kL', 'lRf', 'lRo', 'kR'] as const;
export type Channel = (typeof CHANNELS)[number];
export type PoseV = Partial<Record<Channel, number>>;

export interface MoveDef {
  dur: number;
  loop?: boolean;
  keys: [number, PoseV][];
  /** At the end the x/z offset is added to where she stands (she travelled). */
  travel?: boolean;
  /** Moments inside the move (seconds), e.g. the slap of a break-fall. */
  marks?: Record<string, number>;
}

const PI = Math.PI;
const smooth = (t: number) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------- base postures
/** On her back, head toward -Z (behind her), arms a little out. */
export const LIE: PoseV = { pitch: -PI / 2, y: 0.11, aLr: 0.35, aRr: 0.35, hd: 0.15 };
/** Ready stance ("base"): knees soft, hands up. */
export const STANCE: PoseV = { y: -0.03, kL: 0.35, kR: 0.35, lLf: 0.18, lRf: 0.18, lLo: 0.12, lRo: 0.12, sp: 0.15, aLf: 0.9, aRf: 0.9, eL: 1.3, eR: 1.3, aLr: 0.15, aRr: 0.15 };
/** Sitting on the mat, legs out in front. */
export const SIT_MAT: PoseV = { y: -0.27, lLf: 1.45, lRf: 1.45, lLo: 0.1, lRo: 0.1, sp: 0.15, aLf: 0.25, aRf: 0.25, aLr: 0.3, aRr: 0.3 };
/** Sitting cross-legged, watching. */
export const CROSS: PoseV = { y: -0.28, lLf: 1.3, lRf: 1.3, lLo: 0.75, lRo: 0.75, kL: 1.9, kR: 1.9, sp: 0.12, aLf: 0.5, aRf: 0.5, eL: 0.6, eR: 0.6 };
/** Kneeling up on both knees (combat base without the posted foot). */
export const KNEEL: PoseV = { y: -0.3, lLf: 0.1, lRf: 0.1, lLo: 0.3, lRo: 0.3, kL: 1.6, kR: 1.6, sp: 0.15, aLf: 0.6, aRf: 0.6, eL: 0.8, eR: 0.8 };
/** On top in mount: kneeling astride, sitting low, hands on the partner's chest. */
export const MOUNT_TOP: PoseV = { y: -0.33, lLf: 0.35, lRf: 0.35, lLo: 0.75, lRo: 0.75, kL: 2.2, kR: 2.2, sp: 0.45, aLf: 1.0, aRf: 1.0, eL: 0.5, eR: 0.5, hd: 0.2 };
/** On her back with legs up and round the partner (closed guard). */
export const GUARD: PoseV = { ...LIE, lLf: 1.3, lRf: 1.3, lLo: 0.45, lRo: 0.45, kL: 1.0, kR: 1.0, aLf: 1.4, aRf: 1.4, aLr: 0.1, aRr: 0.1, eL: 0.5, eR: 0.5, hd: 0.45 };
/** Kneeling in front of someone's guard (the passer). */
export const IN_GUARD: PoseV = { y: -0.3, lLf: 0.25, lRf: 0.25, lLo: 0.45, lRo: 0.45, kL: 1.7, kR: 1.7, sp: 0.3, aLf: 1.1, aRf: 1.1, eL: 0.4, eR: 0.4 };
/** Lying on her side (after being rolled over). */
export const ON_SIDE: PoseV = { ...LIE, roll: 1.2, y: 0.13, lLf: 0.7, lRf: 0.4, kL: 1.0, kR: 0.8, aLf: 1.0, aRf: 0.8 };

const with_ = (a: PoseV, b: PoseV): PoseV => ({ ...a, ...b });

// ---------------------------------------------------------------- the moves
export const MOVES: Record<string, MoveDef> = {
  stand: { dur: 1, loop: true, keys: [[0, {}], [1, {}]] },
  stance: { dur: 2, loop: true, keys: [[0, STANCE], [1, with_(STANCE, { y: -0.04, sp: 0.18 })], [2, STANCE]] },
  /** Hands together in front, a polite bow from the hips. */
  bow: {
    dur: 1.6, keys: [
      [0, {}],
      [0.55, { sp: 0.85, hd: 0.35, aLf: 0.25, aRf: 0.25, aLr: -0.05, aRr: -0.05 }],
      [1.05, { sp: 0.85, hd: 0.35, aLf: 0.25, aRf: 0.25, aLr: -0.05, aRr: -0.05 }],
      [1.6, {}],
    ],
  },
  /** Held bow (the hold-to-bow): scrubbed from 0 (up) to 1 (down). */
  bow_hold: { dur: 1, keys: [[0, {}], [1, { sp: 0.9, hd: 0.4, aLf: 0.25, aRf: 0.25 }]] },
  lie: { dur: 3, loop: true, keys: [[0, LIE], [1.5, with_(LIE, { y: 0.115 })], [3, LIE]] },
  lie_down: { dur: 1.1, keys: [[0, {}], [0.45, SIT_MAT], [1.1, LIE]] },
  sit_down: { dur: 0.9, keys: [[0, {}], [0.9, SIT_MAT]] },
  sit_mat: { dur: 3, loop: true, keys: [[0, SIT_MAT], [1.5, with_(SIT_MAT, { sp: 0.2 })], [3, SIT_MAT]] },
  cross: { dur: 3, loop: true, keys: [[0, CROSS], [1.5, with_(CROSS, { hdy: 0.15 })], [3, CROSS]] },
  /** Shrimp (hip escape) on her back: turn on the side, hips out, push with the feet, slide toward her head. */
  shrimp_l: shrimp(1),
  shrimp_r: shrimp(-1),
  /** Bear crawl: hands and feet on the mat, hips up; a looping gait. */
  bear: {
    dur: 0.7, loop: true, keys: [
      [0, { y: -0.07, sp: 1.3, hd: -0.75, aLf: 1.45, aRf: 1.05, lLf: 0.05, lRf: 0.45, kL: 0.2, kR: 0.55, lLo: 0.12, lRo: 0.12 }],
      [0.35, { y: -0.07, sp: 1.3, hd: -0.75, aLf: 1.05, aRf: 1.45, lLf: 0.45, lRf: 0.05, kL: 0.55, kR: 0.2, lLo: 0.12, lRo: 0.12 }],
      [0.7, { y: -0.07, sp: 1.3, hd: -0.75, aLf: 1.45, aRf: 1.05, lLf: 0.05, lRf: 0.45, kL: 0.2, kR: 0.55, lLo: 0.12, lRo: 0.12 }],
    ],
  },
  bear_still: { dur: 1, loop: true, keys: [[0, { y: -0.07, sp: 1.3, hd: -0.75, aLf: 1.25, aRf: 1.25, lLf: 0.25, lRf: 0.25, kL: 0.35, kR: 0.35, lLo: 0.12, lRo: 0.12 }], [1, { y: -0.07, sp: 1.3, hd: -0.75, aLf: 1.25, aRf: 1.25, lLf: 0.25, lRf: 0.25, kL: 0.35, kR: 0.35, lLo: 0.12, lRo: 0.12 }]] },
  /** Forward roll: squat, tuck the chin, tumble over the shoulders, come up to the feet 1 m ahead. */
  roll: {
    dur: 1.5, travel: true, keys: [
      [0, {}],
      [0.3, { y: -0.3, pv: 0.3, sp: 1.0, hd: 0.8, kL: 2.0, kR: 2.0, lLf: 1.4, lRf: 1.4, aLf: 1.5, aRf: 1.5, eL: 0.3, eR: 0.3 }],
      [0.55, { y: -0.3, z: 0.25, pv: 0.3, pitch: 1.4, sp: 1.1, hd: 0.9, kL: 2.2, kR: 2.2, lLf: 1.7, lRf: 1.7, aLf: 1.0, aRf: 1.0, eL: 1.2, eR: 1.2 }],
      [0.8, { y: -0.3, z: 0.55, pv: 0.3, pitch: PI, sp: 1.1, hd: 0.9, kL: 2.3, kR: 2.3, lLf: 1.8, lRf: 1.8, aLf: 0.8, aRf: 0.8, eL: 1.5, eR: 1.5 }],
      [1.05, { y: -0.3, z: 0.85, pv: 0.3, pitch: 1.6 * PI, sp: 1.0, hd: 0.8, kL: 2.2, kR: 2.2, lLf: 1.6, lRf: 1.6, aLf: 1.2, aRf: 1.2, eL: 1.0, eR: 1.0 }],
      [1.25, { y: -0.25, z: 1.0, pv: 0.3, pitch: 2 * PI, sp: 0.7, hd: 0.3, kL: 1.8, kR: 1.8, lLf: 1.2, lRf: 1.2, aLf: 1.6, aRf: 1.6 }],
      [1.5, { z: 1.0, pitch: 2 * PI, aLr: 0.4, aRr: 0.4 }],
    ],
  },
  /** Back break-fall: squat, sit back, roll onto the back and slap the mat with both arms, chin tucked. */
  breakfall: {
    dur: 1.6, marks: { slap: 0.95 }, keys: [
      [0, {}],
      [0.3, { y: -0.28, sp: 0.5, kL: 1.7, kR: 1.7, lLf: 1.1, lRf: 1.1, aLf: 1.5, aRf: 1.5, hd: 0.4 }],
      [0.6, { y: -0.28, pv: 0.05, pitch: -0.7, sp: 0.6, kL: 1.4, kR: 1.4, lLf: 1.4, lRf: 1.4, aLf: 1.6, aRf: 1.6, hd: 0.7 }],
      [0.85, with_(LIE, { sp: 0.35, hd: 0.8, lLf: 1.2, lRf: 1.2, kL: 0.6, kR: 0.6, aLf: 2.0, aRf: 2.0, aLr: 0.2, aRr: 0.2 })],
      [0.95, with_(LIE, { sp: 0.3, hd: 0.8, lLf: 1.0, lRf: 1.0, kL: 0.5, kR: 0.5, aLf: 0.1, aRf: 0.1, aLr: 0.75, aRr: 0.75 })],
      [1.6, with_(LIE, { sp: 0.25, hd: 0.7, lLf: 0.8, lRf: 0.8, kL: 0.6, kR: 0.6, aLf: 0.05, aRf: 0.05, aLr: 0.75, aRr: 0.75 })],
    ],
  },
  /** Technical stand-up from sitting: post the right hand behind, lift the hips, swing the leg back, stand in base. */
  standup: {
    dur: 2, keys: [
      [0, SIT_MAT],
      [0.55, { y: -0.27, lean: 0.18, sp: -0.15, aRf: -0.75, aRr: 0.45, aLf: 1.3, eL: 1.2, lLf: 1.2, kL: 1.7, lRf: 1.4, hdy: 0.3 }],
      [1.0, { y: -0.12, lean: 0.25, sp: 0.2, aRf: -0.6, aRr: 0.5, aLf: 1.3, eL: 1.2, lLf: 0.8, kL: 1.4, lRf: -0.4, kR: 1.5, hdy: 0.2 }],
      [1.4, { y: -0.08, sp: 0.4, aLf: 1.1, aRf: 0.8, eL: 1.2, eR: 1.2, lLf: 0.5, kL: 0.8, lRf: -0.2, kR: 0.6 }],
      [2.0, STANCE],
    ],
  },
  /** Bridge from the bottom of mount (feet planted, hips high), then roll to her left. */
  bridge: {
    dur: 1.5, keys: [
      [0, with_(LIE, { lLf: 0.85, lRf: 0.85, kL: 1.7, kR: 1.7, aLf: 1.0, aRf: 1.0, eL: 1.2, eR: 1.2 })],
      [0.45, with_(LIE, { y: 0.28, sp: -0.35, lLf: 0.35, lRf: 0.35, kL: 1.2, kR: 1.2, aLf: 1.4, aRf: 0.6, eL: 1.0, eR: 0.6, hd: 0.5 })],
      [0.9, with_(LIE, { y: 0.2, roll: 0.9, sp: 0.2, lLf: 0.6, lRf: 0.9, kL: 1.4, kR: 1.4, aLf: 1.4, aRf: 1.2 })],
      [1.5, with_(KNEEL, {})],
    ],
  },
  /** Bottom of mount, feet planted, waiting to bridge. */
  mount_bottom: { dur: 2, loop: true, keys: [
    [0, with_(LIE, { lLf: 0.85, lRf: 0.85, kL: 1.7, kR: 1.7, aLf: 1.0, aRf: 1.0, eL: 1.2, eR: 1.2 })],
    [1, with_(LIE, { lLf: 0.85, lRf: 0.85, kL: 1.7, kR: 1.7, aLf: 1.05, aRf: 1.05, eL: 1.25, eR: 1.25, y: 0.115 })],
    [2, with_(LIE, { lLf: 0.85, lRf: 0.85, kL: 1.7, kR: 1.7, aLf: 1.0, aRf: 1.0, eL: 1.2, eR: 1.2 })]] },
  mount_top: { dur: 2.4, loop: true, keys: [[0, MOUNT_TOP], [1.2, with_(MOUNT_TOP, { sp: 0.5, y: -0.32 })], [2.4, MOUNT_TOP]] },
  /** The partner, rolled off: tips to the side and lands on the back, laughing. */
  tipped: {
    dur: 1.2, keys: [
      [0, MOUNT_TOP],
      [0.45, with_(MOUNT_TOP, { lean: 0.9, y: -0.2, aRr: 1.2, aLr: 0.6 })],
      [1.2, with_(LIE, { lLf: 0.6, lRf: 0.6, kL: 0.8, kR: 0.8, aLr: 1.0, aRr: 1.0 })],
    ],
  },
  kneel: { dur: 2, loop: true, keys: [[0, KNEEL], [1, with_(KNEEL, { y: -0.31 })], [2, KNEEL]] },
  guard: { dur: 2, loop: true, keys: [[0, GUARD], [1, with_(GUARD, { lLf: 1.35, lRf: 1.35 })], [2, GUARD]] },
  in_guard: { dur: 2, loop: true, keys: [[0, IN_GUARD], [1, with_(IN_GUARD, { sp: 0.35 })], [2, IN_GUARD]] },
  /** Scissor sweep from guard: one leg chops, the other kicks, she comes up on top. */
  scissor: {
    dur: 1.4, keys: [
      [0, GUARD],
      [0.4, with_(GUARD, { roll: 0.6, lLf: 1.6, lRf: 0.2, kL: 0.3, kR: 0.2, lLo: 0.1, lRo: 0.1 })],
      [0.8, with_(GUARD, { roll: 1.0, lLf: 0.3, lRf: 1.6, kL: 0.4, kR: 0.3, y: 0.15 })],
      [1.4, MOUNT_TOP],
    ],
  },
  /** Side escape from the bottom: shrimp away, knee in, back to guard. */
  side_escape: {
    dur: 1.6, keys: [
      [0, with_(LIE, { aLf: 1.2, aRf: 1.2, eL: 1.4, eR: 1.4, lLf: 0.8, lRf: 0.8, kL: 1.6, kR: 1.6 })],
      [0.5, with_(LIE, { roll: 1.0, sp: 0.8, aLf: 1.4, aRf: 1.4, eL: 1.2, eR: 1.2, lLf: 1.3, lRf: 1.3, kL: 1.8, kR: 1.8, z: 0.15 })],
      [1.0, with_(LIE, { roll: 0.5, sp: 0.6, lLf: 1.6, lRf: 0.9, kL: 2.2, kR: 1.4, aLf: 1.4, aRf: 1.2, z: 0.2 })],
      [1.6, with_(GUARD, { z: 0.2 })],
    ],
  },
  /** On top in side control (the partner's role). */
  side_top: { dur: 2, loop: true, keys: [
    [0, { y: -0.36, pitch: 0.55, sp: 0.75, lLf: 0.1, lRf: -0.5, kL: 1.6, kR: 0.6, lLo: 0.35, aLf: 1.3, aRf: 1.0, eL: 0.6, eR: 0.9, hd: -0.3 }],
    [2, { y: -0.36, pitch: 0.55, sp: 0.75, lLf: 0.1, lRf: -0.5, kL: 1.6, kR: 0.6, lLo: 0.35, aLf: 1.3, aRf: 1.0, eL: 0.6, eR: 0.9, hd: -0.3 }]] },
  /** Clapping (watching friends, the family on the bench). */
  clap: {
    dur: 0.45, loop: true, keys: [
      [0, { aLf: 1.25, aRf: 1.25, eL: 1.1, eR: 1.1, aLr: 0.45, aRr: 0.45 }],
      [0.22, { aLf: 1.3, aRf: 1.3, eL: 1.2, eR: 1.2, aLr: -0.05, aRr: -0.05 }],
      [0.45, { aLf: 1.25, aRf: 1.25, eL: 1.1, eR: 1.1, aLr: 0.45, aRr: 0.45 }],
    ],
  },
  /** Jumping cheer with both arms up (works seated too: no legs). */
  hooray: {
    dur: 0.6, loop: true, keys: [
      [0, { aLr: 2.5, aRr: 2.5, hd: -0.2 }],
      [0.3, { y: 0.06, aLr: 2.8, aRr: 2.8, hd: -0.3, eL: 0.3, eR: 0.3 }],
      [0.6, { aLr: 2.5, aRr: 2.5, hd: -0.2 }],
    ],
  },
  /** Coach tying a belt / wrapping tape: hands busy in front at waist height. */
  tie: {
    dur: 0.8, loop: true, keys: [
      [0, { sp: 0.55, hd: 0.4, aLf: 1.0, aRf: 1.2, eL: 1.0, eR: 0.8, aLr: -0.1, aRr: 0.1 }],
      [0.4, { sp: 0.55, hd: 0.4, aLf: 1.2, aRf: 1.0, eL: 0.8, eR: 1.0, aLr: 0.1, aRr: -0.1 }],
      [0.8, { sp: 0.55, hd: 0.4, aLf: 1.0, aRf: 1.2, eL: 1.0, eR: 0.8, aLr: -0.1, aRr: 0.1 }],
    ],
  },
  /** Showing off the belt for the photo: hands on the belt ends, chest out. */
  proud: { dur: 2, loop: true, keys: [
    [0, { sp: -0.12, hd: -0.12, aLf: 0.55, aRf: 0.55, eL: 1.3, eR: 1.3, aLr: 0.25, aRr: 0.25 }],
    [1, { y: 0.01, sp: -0.14, hd: -0.15, aLf: 0.55, aRf: 0.55, eL: 1.3, eR: 1.3, aLr: 0.25, aRr: 0.25 }],
    [2, { sp: -0.12, hd: -0.12, aLf: 0.55, aRf: 0.55, eL: 1.3, eR: 1.3, aLr: 0.25, aRr: 0.25 }]] },
  /** Coach pointing / calling out: one arm forward. */
  point: { dur: 1.2, loop: true, keys: [
    [0, { aRf: 1.5, aRr: 0.1, aLf: 0.2, hd: -0.05 }],
    [0.6, { aRf: 1.55, aRr: 0.15, aLf: 0.2, hd: 0.02 }],
    [1.2, { aRf: 1.5, aRr: 0.1, aLf: 0.2, hd: -0.05 }]] },
};

function shrimp(side: number): MoveDef {
  // side +1: turns onto her right side (rolls to her left? no: hips go to her left), -1 the mirror
  const r = side;
  return {
    dur: 1.0, travel: true, keys: [
      [0, LIE],
      [0.35, with_(LIE, { roll: 1.15 * r, y: 0.13, sp: 0.85, spz: 0.2 * r, lLf: 1.35, lRf: 1.35, kL: 1.8, kR: 1.8, aLf: 1.35, aRf: 1.35, eL: 1.0, eR: 1.0, hd: 0.5 })],
      [0.7, with_(LIE, { roll: 0.7 * r, y: 0.12, z: -0.4, sp: 0.35, lLf: 0.45, lRf: 0.45, kL: 0.5, kR: 0.5, aLf: 1.1, aRf: 1.1, eL: 0.7, eR: 0.7, hd: 0.4 })],
      [1.0, with_(LIE, { z: -0.45 })],
    ],
  };
}

/** Sample a move at time t into `out` (every channel written; missing ones are 0). */
export function sampleMove(m: MoveDef, t: number, out: Float32Array) {
  const keys = m.keys;
  const tt = m.loop ? ((t % m.dur) + m.dur) % m.dur : Math.max(0, Math.min(m.dur, t));
  let i = 0;
  while (i < keys.length - 2 && tt > keys[i + 1][0]) i++;
  const [t0, a] = keys[i];
  const [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  const k = t1 > t0 ? smooth(Math.max(0, Math.min(1, (tt - t0) / (t1 - t0)))) : 1;
  for (let c = 0; c < CHANNELS.length; c++) {
    const ch = CHANNELS[c];
    const va = a[ch] ?? 0, vb = b[ch] ?? 0;
    out[c] = va + (vb - va) * k;
  }
}

export const CH = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Channel, number>;
