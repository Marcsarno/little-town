// Tennis strokes made in code: the people skeleton has no tennis clips yet, so forehand, backhand,
// volleys, the serve (toss + swing) and the ready bounce are pose tables on the contract's bone
// names (blender/people/lib/rig.py; three.js strips the dots: "upper_arm.R" -> "upper_armR").
// They are laid OVER whatever the Actor plays (idle, run...) with a weight, so the same table works
// on the real skeleton (every rest rotation is the identity, so an offset in the character's own
// frame is the same on every person) and on the placeholder figure (fewer joints: arm, body, legs).
//
// Angles in radians, in the model's frame (facing +Z, her right hand on -X):
//   rx + tips a part backward (a hanging arm swings back), rx - forward;
//   ry + turns to her left, ry - to her right;
//   rz on the right arm: - lifts it out to her right; on the left arm: + lifts it out to her left.
import * as THREE from 'three';
import type { Actor } from '../../game/actor';

export type Joint = 'hips' | 'spine' | 'chest' | 'head' | 'upper_armR' | 'forearmR' | 'handR' | 'upper_armL' | 'forearmL' | 'thighL' | 'thighR' | 'shinL' | 'shinR';
type R3 = [number, number, number];
export type Pose = Partial<Record<Joint, R3>> & { drop?: number };

export interface StrokeClip {
  dur: number;
  /** Seconds into the clip where the racket meets the ball. */
  contact: number;
  loop?: boolean;
  keys: [number, Pose][];
}

const JOINTS: Joint[] = ['hips', 'spine', 'chest', 'head', 'upper_armR', 'forearmR', 'handR', 'upper_armL', 'forearmL', 'thighL', 'thighR', 'shinL', 'shinR'];

// Knees a little bent, weight forward: the base of most strokes.
const KNEES: Pose = { thighL: [-0.3, 0, 0], thighR: [-0.3, 0, 0], shinL: [0.55, 0, 0], shinR: [0.55, 0, 0], drop: 0.035 };
const P = (p: Pose): Pose => ({ ...KNEES, ...p });

export const STROKES: Record<string, StrokeClip> = {
  /** Racket up in front, little bounces on the toes (loops). */
  ready: {
    dur: 0.7, contact: 0, loop: true,
    keys: [
      [0, P({ chest: [0.22, 0, 0], upper_armR: [-0.55, 0, -0.25], forearmR: [-0.9, 0, 0], upper_armL: [-0.6, 0, 0.35], forearmL: [-0.9, 0, 0], drop: 0.02 })],
      [0.35, P({ chest: [0.26, 0, 0], upper_armR: [-0.6, 0, -0.25], forearmR: [-0.9, 0, 0], upper_armL: [-0.62, 0, 0.35], forearmL: [-0.9, 0, 0], drop: 0.055 })],
      [0.7, P({ chest: [0.22, 0, 0], upper_armR: [-0.55, 0, -0.25], forearmR: [-0.9, 0, 0], upper_armL: [-0.6, 0, 0.35], forearmL: [-0.9, 0, 0], drop: 0.02 })],
    ],
  },
  /** Ball on her right: turn, racket back, sweep across and finish over the left shoulder. */
  forehand: {
    dur: 0.8, contact: 0.32,
    keys: [
      [0, P({ chest: [0.2, -0.85, 0], hips: [0, -0.35, 0], head: [0, 0.6, 0], upper_armR: [0.1, -0.95, -1.2], forearmR: [0, 0, -0.2], upper_armL: [-1.1, 0, 0.5] })],
      [0.16, P({ chest: [0.2, -0.95, 0], hips: [0, -0.4, 0], head: [0, 0.7, 0], upper_armR: [0.15, -1.1, -1.25], forearmR: [0, 0, -0.2], upper_armL: [-1.2, 0, 0.6] })],
      [0.32, P({ chest: [0.15, 0.05, 0], hips: [0, 0.05, 0], head: [0, -0.05, 0], upper_armR: [0, 0.05, -1.3], forearmR: [0, 0.1, 0], upper_armL: [-0.6, 0, 0.6] })],
      [0.5, P({ chest: [0.1, 0.85, 0], hips: [0, 0.35, 0], head: [0, -0.5, 0], upper_armR: [-0.2, 1.25, -1.75], forearmR: [0, 0.3, -0.5], upper_armL: [-0.2, 0, 0.4] })],
      [0.8, P({ chest: [0.15, 0.6, 0], hips: [0, 0.25, 0], head: [0, -0.3, 0], upper_armR: [-0.3, 1.05, -1.6], forearmR: [0, 0.3, -0.6], upper_armL: [-0.3, 0, 0.3] })],
    ],
  },
  /** Ball on her left: turn the other way, racket across the body, sweep out to the left. */
  backhand: {
    dur: 0.8, contact: 0.32,
    keys: [
      [0, P({ chest: [0.2, 0.9, 0], hips: [0, 0.4, 0], head: [0, -0.7, 0], upper_armR: [-0.2, -1.1, 0.75], forearmR: [0, 0, 0.3], upper_armL: [-0.9, 0, 0.3], forearmL: [-0.8, 0, 0] })],
      [0.16, P({ chest: [0.2, 1.0, 0], hips: [0, 0.45, 0], head: [0, -0.8, 0], upper_armR: [-0.2, -1.2, 0.8], forearmR: [0, 0, 0.3], upper_armL: [-0.95, 0, 0.3], forearmL: [-0.8, 0, 0] })],
      [0.32, P({ chest: [0.15, 0.1, 0], hips: [0, 0.05, 0], head: [0, -0.1, 0], upper_armR: [0, -0.25, 1.25], forearmR: [0, 0, 0.1], upper_armL: [-0.2, 0, 0.9] })],
      [0.5, P({ chest: [0.1, -0.55, 0], hips: [0, -0.25, 0], head: [0, 0.3, 0], upper_armR: [-0.1, 0.5, 1.9], forearmR: [0, 0, 0.3], upper_armL: [0.2, 0, 1.0] })],
      [0.8, P({ chest: [0.15, -0.4, 0], hips: [0, -0.2, 0], head: [0, 0.2, 0], upper_armR: [-0.1, 0.4, 1.7], forearmR: [0, 0, 0.3], upper_armL: [0.1, 0, 0.7] })],
    ],
  },
  /** Short punch on her right, no backswing, low knees. */
  volley_fh: {
    dur: 0.5, contact: 0.16,
    keys: [
      [0, P({ chest: [0.25, -0.35, 0], upper_armR: [-0.3, -0.5, -1.0], forearmR: [-0.3, 0, 0], upper_armL: [-0.9, 0, 0.4], drop: 0.07 })],
      [0.16, P({ chest: [0.3, -0.05, 0], upper_armR: [-0.55, 0.15, -1.05], forearmR: [-0.2, 0, 0], upper_armL: [-0.7, 0, 0.5], drop: 0.08 })],
      [0.3, P({ chest: [0.3, 0.05, 0], upper_armR: [-0.6, 0.3, -1.0], forearmR: [-0.2, 0, 0], upper_armL: [-0.6, 0, 0.5], drop: 0.07 })],
      [0.5, P({ chest: [0.25, 0, 0], upper_armR: [-0.55, 0, -0.5], forearmR: [-0.6, 0, 0], upper_armL: [-0.6, 0, 0.4], drop: 0.04 })],
    ],
  },
  volley_bh: {
    dur: 0.5, contact: 0.16,
    keys: [
      [0, P({ chest: [0.25, 0.4, 0], upper_armR: [-0.3, -0.8, 0.8], forearmR: [0, 0, 0.2], upper_armL: [-0.8, 0, 0.3], drop: 0.07 })],
      [0.16, P({ chest: [0.3, 0.1, 0], upper_armR: [-0.5, -0.3, 1.1], forearmR: [0, 0, 0.1], upper_armL: [-0.4, 0, 0.7], drop: 0.08 })],
      [0.3, P({ chest: [0.3, 0, 0], upper_armR: [-0.55, -0.15, 1.15], forearmR: [0, 0, 0.1], upper_armL: [-0.3, 0, 0.7], drop: 0.07 })],
      [0.5, P({ chest: [0.25, 0, 0], upper_armR: [-0.55, 0, 0.2], forearmR: [-0.6, 0, 0], upper_armL: [-0.6, 0, 0.4], drop: 0.04 })],
    ],
  },
  /** The toss: left arm lifts the ball up, racket goes back behind the head ("trophy"); holds. */
  toss: {
    dur: 0.45, contact: 0,
    keys: [
      [0, { chest: [0, -0.5, 0], upper_armL: [-0.5, 0, 0.3], upper_armR: [0, -0.4, -0.5] }],
      [0.45, { chest: [-0.15, -0.6, 0], head: [-0.35, 0.3, 0], upper_armL: [-0.2, 0, 2.7], upper_armR: [0.6, -0.3, -2.2], forearmR: [1.5, 0, 0], thighL: [-0.25, 0, 0], thighR: [-0.25, 0, 0], shinL: [0.5, 0, 0], shinR: [0.5, 0, 0], drop: 0.05 }],
    ],
  },
  /** The serve swing from the trophy pose: up, hit high, finish across the body. */
  serve: {
    dur: 0.75, contact: 0.18,
    keys: [
      [0, { chest: [-0.15, -0.6, 0], head: [-0.35, 0.3, 0], upper_armL: [-0.2, 0, 2.7], upper_armR: [0.6, -0.3, -2.2], forearmR: [1.5, 0, 0], thighL: [-0.25, 0, 0], thighR: [-0.25, 0, 0], shinL: [0.5, 0, 0], shinR: [0.5, 0, 0], drop: 0.05 }],
      [0.18, { chest: [-0.1, -0.1, 0], head: [-0.4, 0.1, 0], upper_armL: [-0.6, 0, 1.2], upper_armR: [-0.3, 0, -2.85], forearmR: [0, 0, 0], drop: -0.04 }],
      [0.42, { chest: [0.45, 0.5, 0], head: [0.1, -0.2, 0], upper_armL: [-0.4, 0, 0.5], upper_armR: [-1.3, 0.5, 0.2], forearmR: [-0.3, 0, 0], thighR: [-0.6, 0, 0], shinR: [0.8, 0, 0] }],
      [0.75, P({ chest: [0.3, 0.3, 0], upper_armL: [-0.4, 0, 0.4], upper_armR: [-0.9, 0.3, 0.1], forearmR: [-0.5, 0, 0] })],
    ],
  },
  /** The coach's feed: a small underarm push. */
  feed: {
    dur: 0.6, contact: 0.25,
    keys: [
      [0, { chest: [0.15, -0.3, 0], upper_armR: [0.5, -0.3, -0.5], upper_armL: [-1.0, 0, 0.3] }],
      [0.25, { chest: [0.15, 0.1, 0], upper_armR: [-0.7, 0.2, -0.4], upper_armL: [-0.4, 0, 0.3] }],
      [0.6, { chest: [0.05, 0.1, 0], upper_armR: [-1.0, 0.3, -0.3], upper_armL: [-0.2, 0, 0.2] }],
    ],
  },
};

const smooth = (k: number) => k * k * (3 - 2 * k);

/** The pose of a clip at time t (joints a key leaves out are 0). */
export function samplePose(c: StrokeClip, t: number, out: Map<string, number>) {
  out.clear();
  const tt = c.loop ? ((t % c.dur) + c.dur) % c.dur : Math.max(0, Math.min(c.dur, t));
  let i = 0;
  while (i < c.keys.length - 2 && c.keys[i + 1][0] <= tt) i++;
  const [ta, a] = c.keys[i];
  const [tb, b] = c.keys[Math.min(i + 1, c.keys.length - 1)];
  const k = tb > ta ? smooth(Math.max(0, Math.min(1, (tt - ta) / (tb - ta)))) : 1;
  for (const j of JOINTS) {
    const va = a[j] ?? [0, 0, 0], vb = b[j] ?? [0, 0, 0];
    for (let n = 0; n < 3; n++) {
      const v = va[n] + (vb[n] - va[n]) * k;
      if (v) out.set(j + '.' + n, v);
    }
  }
  const d = (a.drop ?? 0) + ((b.drop ?? 0) - (a.drop ?? 0)) * k;
  if (d) out.set('drop', d);
}

// ---------------------------------------------------------------------------- the racket
const mats = new Map<number, THREE.MeshStandardMaterial>();
const mat = (c: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
  const key = c + (extra.opacity ? 0.5 : 0);
  let m = mats.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...extra }); mats.set(key, m); }
  return m;
};

/** A kid's racket (about 0.48 m) from simple shapes: handle down local -Y, the head's face along Z. */
export function makeRacket(frame = 0xff6f91, grip = 0x3d3a66, scale = 1) {
  const g = new THREE.Group();
  g.name = 'racket';
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.17, 10), mat(grip));
  handle.position.y = -0.085;
  const throatL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6), mat(frame));
  throatL.position.set(-0.03, -0.205, 0);
  throatL.rotation.z = -0.4;
  const throatR = throatL.clone();
  throatR.position.x = 0.03;
  throatR.rotation.z = 0.4;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.11, 8, 28), mat(frame));
  rim.scale.set(0.1, 0.13, 0.1);
  rim.position.y = -0.37;
  const strings = new THREE.Mesh(new THREE.CircleGeometry(1, 24), mat(0xfff8ee, { transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  strings.scale.set(0.095, 0.125, 1);
  strings.position.y = -0.37;
  g.add(handle, throatL, throatR, rim, strings);
  for (const m of [handle, throatL, throatR, rim]) m.castShadow = true;
  g.scale.setScalar(scale);
  return g;
}

// ---------------------------------------------------------------------------- the rig
interface Slot { obj: THREE.Object3D; set: THREE.Quaternion; base: THREE.Quaternion; fresh: boolean }

/**
 * Plays tennis strokes over an Actor. Call `update(dt)` right AFTER `actor.update(dt)` each frame.
 * `stance` = 'ready' adds the racket-up ready bounce whenever no stroke plays (weight follows
 * `standing`, so running shows the run clip).
 */
export class StrokeRig {
  readonly racket: THREE.Group;
  readonly real: boolean;
  private bones = new Map<string, THREE.Object3D>();
  private slots = new Map<THREE.Object3D, Slot>();
  private place = new Map<string, THREE.Object3D>();   // placeholder parts
  private placeholderRoot: THREE.Object3D | null = null;
  private realRoot: THREE.Object3D | null = null;
  private rootBaseY = 0;
  private lastRootY = NaN;
  private clip: StrokeClip | null = null;
  clipName = '';
  private t = 0;
  private w = 0;
  private readyW = 0;
  private readyT = 0;
  /** Show the ready bounce while standing. */
  stance = true;
  /** Set by the scene: she is standing (not running). */
  standing = true;
  /** A stroke clip held at its last frame (the toss) until the next play(). */
  private hold = false;
  private pose = new Map<string, number>();
  private ready = new Map<string, number>();
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();

  constructor(private actor: Actor, frame = 0xff6f91, grip = 0x3d3a66) {
    const m = actor.model;
    const upper = m.getObjectByName('upper_armR');
    this.real = !!upper;
    this.racket = makeRacket(frame, grip, actor.sidecar.height ? Math.max(0.8, Math.min(1.25, actor.sidecar.height / 1.2)) : 1);
    if (this.real) {
      for (const j of JOINTS) { const b = m.getObjectByName(j); if (b) this.bones.set(j, b); }
      this.realRoot = m.getObjectByName('root') ?? null;
      if (this.realRoot) this.rootBaseY = this.realRoot.position.y;
      const sock = m.getObjectByName('socket_hand_R') ?? m.getObjectByName('socket_hand_r') ?? this.bones.get('handR') ?? upper!;
      this.racket.rotation.x = -0.6;
      sock.add(this.racket);
    } else {
      m.traverse((o) => { if (o.name) this.place.set(o.name, o); });
      this.placeholderRoot = this.place.get('root') ?? null;
      const arm = this.place.get('armR');
      if (arm) {
        // the hand is the arm's lowest child
        let hand: THREE.Object3D | null = null;
        for (const c of arm.children) if (!hand || c.position.y < hand.position.y) hand = c;
        this.racket.position.copy(hand ? hand.position : new THREE.Vector3(0, -0.3, 0));
        this.racket.rotation.x = -0.6;
        arm.add(this.racket);
      } else m.add(this.racket);
    }
  }

  /** Start a stroke; `at` seconds into it (to land the contact frame on time), `rate` its speed. */
  play(name: string, at = 0, rate = 1) {
    const c = STROKES[name];
    if (!c) return;
    this.clip = c;
    this.clipName = name;
    this.t = at;
    this.rate = rate;
    this.hold = name === 'toss';
  }
  private rate = 1;

  get playing() {
    return !!this.clip && (this.hold || this.t < this.clip.dur);
  }

  /** Seconds from the start of a clip to its contact frame. */
  static contact(name: string) {
    return STROKES[name]?.contact ?? 0;
  }

  stop() {
    this.clip = null;
    this.clipName = '';
  }

  update(dt: number) {
    if (this.clip) {
      this.t += dt * this.rate;
      const end = this.t >= this.clip.dur;
      this.w = Math.min(1, this.w + dt / 0.06);
      if (end && !this.hold) {
        this.clip = null;
        this.clipName = '';
      }
    } else this.w = Math.max(0, this.w - dt / 0.22);
    const wantReady = this.stance && this.standing ? 1 : 0;
    this.readyW += (wantReady - this.readyW) * Math.min(1, dt * 8);
    this.readyT += dt;

    const pose = this.pose;
    if (this.clip) samplePose(this.clip, this.t, pose);
    else if (this.w <= 0) pose.clear();
    // else: keep the last pose while it fades out
    samplePose(STROKES.ready, this.readyT, this.ready);

    const wr = this.readyW * (1 - this.w);
    const get = (key: string) => (pose.get(key) ?? 0) * this.w + (this.ready.get(key) ?? 0) * wr;
    if (this.real) this.applyReal(get);
    else this.applyPlaceholder(get);
  }

  private applyPlaceholder(get: (k: string) => number) {
    const p = this.place;
    const add = (part: string, joints: [Joint, number][]) => {
      const o = p.get(part);
      if (!o) return;
      let x = 0, y = 0, z = 0;
      for (const [j, k] of joints) { x += get(j + '.0') * k; y += get(j + '.1') * k; z += get(j + '.2') * k; }
      o.rotation.x += x; o.rotation.y += y; o.rotation.z += z;
    };
    add('body', [['hips', 1], ['spine', 1], ['chest', 1]]);
    add('head', [['head', 1]]);
    add('armR', [['upper_armR', 1], ['forearmR', 0.5]]);
    add('armL', [['upper_armL', 1], ['forearmL', 0.5]]);
    add('legL', [['thighL', 1]]);
    add('legR', [['thighR', 1]]);
    if (this.placeholderRoot) this.placeholderRoot.position.y -= get('drop');
  }

  private applyReal(get: (k: string) => number) {
    for (const [j, b] of this.bones) {
      let s = this.slots.get(b);
      if (!s) { s = { obj: b, set: new THREE.Quaternion(), base: new THREE.Quaternion(), fresh: true }; this.slots.set(b, s); }
      // the mixer only rewrites bones it animates: undo last frame's offset on the others
      if (!s.fresh && b.quaternion.equals(s.set)) b.quaternion.copy(s.base);
      s.fresh = false;
      s.base.copy(b.quaternion);
      const x = get(j + '.0'), y = get(j + '.1'), z = get(j + '.2');
      if (x || y || z) {
        this.q.setFromEuler(this.e.set(x, y, z));
        b.quaternion.premultiply(this.q);
      }
      s.set.copy(b.quaternion);
    }
    const r = this.realRoot;
    if (r) {
      if (r.position.y === this.lastRootY) r.position.y = this.rootBaseY;
      else this.rootBaseY = r.position.y;
      r.position.y = this.rootBaseY - get('drop') / Math.max(0.01, this.actor.model.scale.y);
      this.lastRootY = r.position.y;
    }
  }

  /** World position of the racket head (for the hit sparkle). */
  headWorld(out = new THREE.Vector3()) {
    return this.racket.localToWorld(out.set(0, -0.37, 0));
  }
}
