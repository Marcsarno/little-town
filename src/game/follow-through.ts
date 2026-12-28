// What a body does on top of its clip when it sets off, stops or turns: the hair swings behind, the shoulders lean
// into the turn and the head looks where she is going first. A clip knows none of that (it only ever goes straight on
// at one speed), so without it she turned like a toy on a spindle. All of it is zero while she stands still or goes
// straight on at one speed: the walk itself is exactly the clip's.
import * as THREE from 'three';
import { angleDelta, damp } from '../core/tween';

const rad = THREE.MathUtils.degToRad;
/** The furthest each part goes. */
const HAIR_SIDE = rad(34), HAIR_BACK = rad(24), HAIR_FRONT = rad(9);
const BANK = rad(6), PITCH = rad(6), LEAD = rad(17);
/** The hair's spring: stiffness (1/s2) and damping (1/s): swings about twice before it hangs still. */
const K = 95, C = 7.5;

const AX = new THREE.Vector3(), Q = new THREE.Quaternion(), QP = new THREE.Quaternion(), QA = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export class FollowThrough {
  private hair: THREE.Object3D[] = [];
  private spine: THREE.Object3D | null;
  private head: THREE.Object3D | null;
  private x = NaN;
  private z = 0;
  private yaw = 0;
  private turn = 0;      // rad/s, smoothed
  private v = 0;         // m/s forward, smoothed
  private acc = 0;       // m/s2 forward, smoothed
  private side = 0;
  private sideV = 0;
  private back = 0;
  private backV = 0;

  constructor(private model: THREE.Object3D) {
    // (three.js drops the dots of a glTF's node names)
    for (const n of ['hair.1', 'hair.2']) {
      const b = model.getObjectByName(n) ?? model.getObjectByName(n.replace('.', ''));
      if (b) this.hair.push(b);
    }
    this.spine = model.getObjectByName('spine') ?? null;
    this.head = model.getObjectByName('head') ?? null;
  }

  /** Turn a bone by `angle` about an axis of the person's own frame (x her left, y up, z her front). */
  private add(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
    if (Math.abs(angle) < 1e-4 || !bone.parent) return;
    QP.identity();
    for (let o: THREE.Object3D | null = bone.parent; o && o !== this.model.parent; o = o.parent) QP.premultiply(o.quaternion);
    AX.copy(axis).applyQuaternion(QA.copy(QP).invert());
    bone.quaternion.premultiply(Q.setFromAxisAngle(AX, angle));
  }

  /** Put somewhere at once: nothing is left of the way she was moving. */
  settle() {
    this.v = this.acc = this.turn = this.side = this.sideV = this.back = this.backV = 0;
    this.x = NaN;
  }

  /** After the clip (and the chin tip) of this frame; `on`: she is on her feet. */
  update(dt: number, x: number, z: number, yaw: number, on: boolean) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 1 / 20);
    const dx = x - this.x, dz = z - this.z, dy = angleDelta(this.yaw, yaw);
    const jump = !(Math.hypot(dx, dz) < 0.45) || Math.abs(dy) > 0.7 || dt > 0.2;   // (put somewhere else, or the first frame)
    this.x = x; this.z = z; this.yaw = yaw;
    if (jump) { this.settle(); this.x = x; }
    else {
      const v = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / dt;
      const was = this.v;
      this.v += (v - this.v) * damp(16, h);
      this.acc += (THREE.MathUtils.clamp((this.v - was) / h, -14, 14) - this.acc) * damp(14, h);
      this.turn += (THREE.MathUtils.clamp(dy / dt, -9, 9) - this.turn) * damp(14, h);
    }
    // the hair: it stays behind in a turn and when she sets off; it swings past and settles
    const wantSide = this.turn * 0.13, wantBack = this.acc * 0.05;
    for (let i = 0, n = Math.ceil(h / 0.017); i < n; i++) {
      const s = h / n;
      this.sideV += ((wantSide - this.side) * K - this.sideV * C) * s;
      this.side += this.sideV * s;
      this.backV += ((wantBack - this.back) * K - this.backV * C) * s;
      this.back += this.backV * s;
    }
    this.side = THREE.MathUtils.clamp(this.side, -HAIR_SIDE, HAIR_SIDE);
    this.back = THREE.MathUtils.clamp(this.back, -HAIR_FRONT, HAIR_BACK);
    if (!on) return;
    const go = Math.min(1, Math.abs(this.v) / 0.9);
    if (this.spine) {
      this.add(this.spine, Z, THREE.MathUtils.clamp(-this.turn * 0.022, -BANK, BANK) * go);
      this.add(this.spine, X, THREE.MathUtils.clamp(this.acc * 0.016, -PITCH, PITCH));
    }
    if (this.head) this.add(this.head, Y, THREE.MathUtils.clamp(this.turn * 0.06, -LEAD, LEAD));
    if (this.hair[0]) {
      this.add(this.hair[0], Z, this.side * 0.65);
      this.add(this.hair[0], X, this.back * 0.6);
    }
    if (this.hair[1]) {
      this.add(this.hair[1], Z, this.side * 0.5);
      this.add(this.hair[1], X, this.back * 0.5);
    }
  }
}

// ------------------------------------------------------------------------------------------------ eye contact

/** Clips in which a head is free to turn to somebody, and how much of the way it goes. */
const FREE: Record<string, number> = { idle: 1, sit: 1, talk: 0.75, wave: 0.8, nod: 0.6, clap: 0.8 };
const GAZE_YAW = rad(58), GAZE_UP = rad(20), GAZE_DOWN = rad(24);

export interface Gazer {
  name: string;
  object: THREE.Object3D;
  /** Height of the eyes over the origin (m). */
  eyes: number;
  yaw: number;
  clip: string;
  moving: boolean;
}

/** The people (and the dog) of the place that is on screen: who can look at whom. */
const around = new Set<Gazer>();
const stamps = new WeakMap<Gazer, number>();
/** Off while everybody has to look at the camera (the family photo). */
export const gaze = { on: true };

const root = (o: THREE.Object3D) => { let r = o; while (r.parent) r = r.parent; return r; };
const isHer = (g: Gazer) => g.name.startsWith('arianna');

/**
 * People look at Arianna when she stops near them, for a few seconds, then somewhere else for a while; she looks back
 * at whoever is nearest in front of her, or at Baxter. Only the neck and head turn (the body keeps its place), only in
 * clips that leave the head free, never further than a neck goes.
 */
export class Gaze {
  private yawNow = 0;
  private pitchNow = 0;
  private t: number;
  private target: Gazer | null = null;
  private neck: THREE.Object3D | null;
  private head: THREE.Object3D | null;
  private W1 = new THREE.Vector3();
  private W2 = new THREE.Vector3();

  constructor(private me: Gazer, model: THREE.Object3D, seed: number) {
    this.neck = model.getObjectByName('neck') ?? null;
    this.head = model.getObjectByName('head') ?? null;
    this.t = seed * 7;
  }

  private angleTo(o: Gazer) {
    this.me.object.getWorldPosition(this.W1);
    o.object.getWorldPosition(this.W2);
    const dx = this.W2.x - this.W1.x, dz = this.W2.z - this.W1.z;
    return { d: Math.hypot(dx, dz), a: angleDelta(this.me.yaw, Math.atan2(dx, dz)), h: this.W2.y + o.eyes - this.W1.y - this.me.eyes };
  }

  private pick(): Gazer | null {
    const her = isHer(this.me), top = root(this.me.object);
    let best: Gazer | null = null, bd = her ? 2.0 : 2.3;
    for (const o of around) {
      if (o === this.me || (!her && !isHer(o)) || !o.object.visible || root(o.object) !== top) continue;
      const { d, a } = this.angleTo(o);
      // (a person before the dog; nobody who would have to be looked at over the shoulder)
      const far = d + (o.name === 'baxter' ? 0.8 : 0);
      if (d > 0.25 && far < bd && Math.abs(a) < rad(her ? 80 : 95)) { best = o; bd = far; }
    }
    return best;
  }

  /** `free`: nothing else is posing her head. */
  update(dt: number, free: boolean) {
    const now = performance.now();
    stamps.set(this.me, now);
    around.add(this.me);
    // (she looks for 3.6 s of every 7; each person at their own moment)
    const was = this.t;
    this.t += dt;
    const w = free && gaze.on && !this.me.moving ? FREE[this.me.clip] ?? 0 : 0;
    if (Math.floor(was * 5) !== Math.floor(this.t * 5)) {
      for (const o of around) if (now - (stamps.get(o) ?? 0) > 3000) around.delete(o);
      const on = this.t % 7 < 3.6 || (this.me.clip !== 'idle' && this.me.clip !== 'sit');
      this.target = w > 0 && on ? this.pick() : null;
    }
    let y = 0, p = 0;
    if (this.target && w > 0) {
      const { d, a, h } = this.angleTo(this.target);
      y = THREE.MathUtils.clamp(a, -GAZE_YAW, GAZE_YAW) * w;
      p = THREE.MathUtils.clamp(Math.atan2(h, Math.max(0.3, d)), -GAZE_DOWN, GAZE_UP) * w;
    }
    const k = damp(w > 0 ? 5.5 : 9, dt);
    this.yawNow += (y - this.yawNow) * k;
    this.pitchNow += (p - this.pitchNow) * k;
    if (Math.abs(this.yawNow) + Math.abs(this.pitchNow) < 1e-3) return;
    if (this.neck) this.neck.rotateY(this.yawNow * 0.35);
    if (this.head) {
      this.head.rotateY(this.yawNow * 0.65);
      this.head.rotateX(-this.pitchNow);
    }
  }
}

/** Somebody without a neck of ours (the dog): he can be looked at. */
export function canBeSeen(g: Gazer) {
  stamps.set(g, performance.now());
  around.add(g);
}
