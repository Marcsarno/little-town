// Hands on things (docs/PIEROGI.md 3): after a person's clip has posed her each frame (Actor.afterPose), her arms are
// re-aimed by two-bone IK so the middle of each mitten lands exactly on a world point (the dough, the crank's handle,
// the glass), whatever the body: Arianna on her step stool and Babcia standing at the worktop get the same targets.
// On top: a lean forward from the waist (kneading, pressing), and the head turned to look at the work. What is added
// lasts one frame (Actor.unpose puts the clip's pose back), so nothing piles up.
import * as THREE from 'three';
import type { Actor } from '../../actor';

type Side = 'L' | 'R';

interface Arm {
  upper: THREE.Object3D;
  fore: THREE.Object3D;
  hand: THREE.Object3D;
  sock: THREE.Object3D | null;
  /** The world point for the middle of the mitten. */
  at: THREE.Vector3;
  /** Weight now and wanted (eased). */
  w: number;
  wTo: number;
  /** Which way the elbow points (world, roughly: out and down). */
  pole: THREE.Vector3;
  /** 0..1: the palm turned flat onto the work (palm down, fingers forward). */
  flat: number;
  flatTo: number;
}

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const ease = (cur: number, to: number, rate: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-rate * dt));

/** Turn `bone` (in world terms) so its child at `tip` (world) moves along from `from` to `to` about `pivot`. */
function aim(bone: THREE.Object3D, pivot: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3, w: number) {
  const a = _v.copy(from).sub(pivot).normalize(), b = _v2.copy(to).sub(pivot).normalize();
  if (a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8) return;
  const dq = _q.setFromUnitVectors(a, b);
  const bw = bone.getWorldQuaternion(_q2);
  const pw = bone.parent ? bone.parent.getWorldQuaternion(_q3) : _q3.identity();
  // local = parent^-1 * dq * world
  const local = pw.invert().multiply(dq.multiply(bw));
  bone.quaternion.slerp(local, w);
  bone.updateMatrixWorld(true);
}

/** Rotate a bone about a world axis by `angle` (its parent may be turned). */
function turnWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  if (Math.abs(angle) < 1e-6) return;
  const pw = bone.parent ? bone.parent.getWorldQuaternion(_q3) : _q3.identity();
  const ax = _v3.copy(axis).applyQuaternion(pw.invert()).normalize();
  bone.quaternion.premultiply(_q.setFromAxisAngle(ax, angle));
  bone.updateMatrixWorld(true);
}

export class Reach {
  private arms: Partial<Record<Side, Arm>> = {};
  private spine: THREE.Object3D | null;
  private chest: THREE.Object3D | null;
  private neck: THREE.Object3D | null;
  private head: THREE.Object3D | null;
  /** Forward bend from the waist (radians), now and wanted. */
  lean = 0;
  leanTo = 0;
  /** A turn of the trunk toward her left (+) or right (-) (radians), now and wanted. */
  twist = 0;
  twistTo = 0;
  /** Where the head looks (world), with its weight. */
  look: THREE.Vector3 | null = null;
  private lookW = 0;
  /** The look's own easing (radians), kept from frame to frame so the head glides. */
  private yawNow = 0;
  private pitchNow = 0;
  /**
   * The mitten's palm, in the hand socket's frame (the socket's +Y runs up the forearm, +Z out of the fist):
   * the side that faces down when the hand lies flat on the board.
   */
  palm: Record<Side, THREE.Vector3> = { R: new THREE.Vector3(1, 0, 0), L: new THREE.Vector3(-1, 0, 0) };

  constructor(readonly actor: Actor) {
    const m = actor.model;
    this.spine = m.getObjectByName('spine') ?? null;
    this.chest = m.getObjectByName('chest') ?? null;
    this.neck = m.getObjectByName('neck') ?? null;
    this.head = m.getObjectByName('head') ?? null;
    for (const s of ['L', 'R'] as Side[]) {
      const upper = m.getObjectByName('upper_arm' + s), fore = m.getObjectByName('forearm' + s), hand = m.getObjectByName('hand' + s);
      if (!upper || !fore || !hand) continue;
      this.arms[s] = {
        upper, fore, hand, sock: m.getObjectByName(`socket_hand_${s}`) ?? null, at: new THREE.Vector3(), w: 0, wTo: 0,
        pole: new THREE.Vector3(), flat: 0, flatTo: 0,
      };
    }
    actor.afterPose = (dt) => this.apply(dt);
  }

  /** Put hand s on a world point (w: how fully; flat: palm down on it). The weight eases in. */
  hand(s: Side, at: THREE.Vector3, o: { w?: number; flat?: number; pole?: THREE.Vector3; snap?: boolean } = {}) {
    const a = this.arms[s];
    if (!a) return;
    a.at.copy(at);
    a.wTo = o.w ?? 1;
    a.flatTo = o.flat ?? a.flatTo;
    if (o.pole) a.pole.copy(o.pole);
    else this.defaultPole(s, a.pole);
    if (o.snap) { a.w = a.wTo; a.flat = a.flatTo; }
  }

  /** Let hand s go back to the clip (eased). */
  free(s: Side) {
    const a = this.arms[s];
    if (a) a.wTo = 0;
  }

  freeAll() {
    this.free('L');
    this.free('R');
    this.leanTo = 0;
    this.twistTo = 0;
    this.look = null;
  }

  /** Is hand s on (mostly)? */
  holding(s: Side) {
    return (this.arms[s]?.w ?? 0) > 0.5;
  }

  /** The middle of mitten s now (world). */
  handPos(s: Side, out = new THREE.Vector3()) {
    const a = this.arms[s];
    if (!a) return out.set(0, 0, 0);
    return (a.sock ?? a.hand).getWorldPosition(out);
  }

  dispose() {
    if (this.actor.afterPose) this.actor.afterPose = null;
  }

  /** Elbows out to the side and a little down and back (the person's own frame). */
  private defaultPole(s: Side, out: THREE.Vector3) {
    const yaw = this.actor.yaw;
    const fwd = _v.set(Math.sin(yaw), 0, Math.cos(yaw));
    const right = _v2.set(-fwd.z, 0, fwd.x);   // her right
    return out.copy(right).multiplyScalar(s === 'R' ? 1 : -1).addScaledVector(fwd, -0.35).add(_v3.set(0, -0.6, 0)).normalize();
  }

  private apply(dt: number) {
    const a = this.actor;
    const yaw = a.yaw;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    // her left: a turn about it by +angle tips the top of her forward (three.js turns are right-handed)
    const left = right.clone().negate();
    a.object.updateMatrixWorld(true);
    // the trunk: bend forward from the waist and turn, split over spine and chest
    this.lean = ease(this.lean, this.leanTo, 5, dt);
    this.twist = ease(this.twist, this.twistTo, 5, dt);
    if (this.spine && this.chest) {
      turnWorld(this.spine, left, this.lean * 0.55);
      turnWorld(this.chest, left, this.lean * 0.45);
      turnWorld(this.spine, _v.set(0, 1, 0), this.twist * 0.5);
      turnWorld(this.chest, _v.set(0, 1, 0), this.twist * 0.5);
    }
    // the arms
    for (const s of ['L', 'R'] as Side[]) {
      const arm = this.arms[s];
      if (!arm) continue;
      arm.w = ease(arm.w, arm.wTo, 7, dt);
      arm.flat = ease(arm.flat, arm.flatTo, 7, dt);
      if (arm.w < 0.002) continue;
      for (let pass = 0; pass < 2; pass++) this.solve(arm, s, fwd);
    }
    // the head looks at the work (the clip's own small head moves stay on top)
    const lw = this.look ? 1 : 0;
    this.lookW = ease(this.lookW, lw, 4, dt);
    if (this.head && this.neck && this.lookW > 0.002) {
      let yawT = this.yawNow, pitchT = this.pitchNow;
      if (this.look) {
        const hp = this.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0));
        const d = this.look.clone().sub(hp);
        const flat = Math.hypot(d.x, d.z);
        yawT = THREE.MathUtils.clamp(Math.atan2(d.x * right.x + d.z * right.z, d.x * fwd.x + d.z * fwd.z), -1.0, 1.0);
        pitchT = THREE.MathUtils.clamp(Math.atan2(-d.y, flat) - this.lean, -0.4, 0.75);
      }
      this.yawNow = ease(this.yawNow, yawT, 5, dt);
      this.pitchNow = ease(this.pitchNow, pitchT, 5, dt);
      const k = this.lookW;
      // a look to her right is a turn about -up; looking down tips about her left axis
      turnWorld(this.neck, new THREE.Vector3(0, 1, 0), -this.yawNow * 0.4 * k);
      turnWorld(this.head, new THREE.Vector3(0, 1, 0), -this.yawNow * 0.6 * k);
      turnWorld(this.neck, left, this.pitchNow * 0.4 * k);
      turnWorld(this.head, left, this.pitchNow * 0.6 * k);
    }
  }

  /** One pass of the arm: the wrist placed so the mitten's middle lands on the target, the elbow toward the pole. */
  private solve(arm: Arm, s: Side, fwd: THREE.Vector3) {
    const S = arm.upper.getWorldPosition(new THREE.Vector3());
    const E0 = arm.fore.getWorldPosition(new THREE.Vector3());
    const W0 = arm.hand.getWorldPosition(new THREE.Vector3());
    const l1 = E0.distanceTo(S), l2 = W0.distanceTo(E0);
    // the palm flat: turn the hand so its palm faces down and its fingers (the socket's -Y) point forward and down a bit
    if (arm.flat > 0.002 && arm.sock) {
      const hw = arm.hand.getWorldQuaternion(new THREE.Quaternion());
      const sl = arm.sock.quaternion;   // the socket's turn in the hand
      const sockW = hw.clone().multiply(sl);
      const palmW = this.palm[s].clone().applyQuaternion(sockW);
      const fingW = new THREE.Vector3(0, -1, 0).applyQuaternion(sockW);
      const wantPalm = new THREE.Vector3(0, -1, 0);
      const wantFing = fwd.clone().multiplyScalar(0.92).add(new THREE.Vector3(0, -0.38, 0)).normalize();
      // a basis turn taking (palm, fingers) to (wantPalm, wantFing)
      const from = _m.makeBasis(palmW, fingW, new THREE.Vector3().crossVectors(palmW, fingW).normalize());
      const fromQ = new THREE.Quaternion().setFromRotationMatrix(from);
      const wf = wantFing.clone().addScaledVector(wantPalm, -wantFing.dot(wantPalm)).normalize();
      const toQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(wantPalm, wf, new THREE.Vector3().crossVectors(wantPalm, wf).normalize()));
      const dq = toQ.multiply(fromQ.invert());
      const pw = arm.fore.getWorldQuaternion(new THREE.Quaternion());
      const local = pw.invert().multiply(dq.multiply(hw));
      arm.hand.quaternion.slerp(local, arm.flat * arm.w);
      arm.hand.updateMatrixWorld(true);
    }
    // where the wrist must be: the target less the mitten's middle as the hand is turned now
    const sockOff = arm.sock ? arm.sock.getWorldPosition(new THREE.Vector3()).sub(W0) : new THREE.Vector3();
    const T = arm.at.clone().sub(sockOff);
    const d0 = T.clone().sub(S);
    const dist = THREE.MathUtils.clamp(d0.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999);
    const n = d0.normalize();
    const A = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - A * A));
    const p = arm.pole.clone().addScaledVector(n, -arm.pole.dot(n));
    if (p.lengthSq() < 1e-6) p.copy(fwd).negate();
    p.normalize();
    const E = S.clone().addScaledVector(n, A).addScaledVector(p, h);
    const Tc = S.clone().addScaledVector(n, dist);
    aim(arm.upper, S, E0, E, arm.w);
    const E1 = arm.fore.getWorldPosition(new THREE.Vector3());
    const W1 = arm.hand.getWorldPosition(new THREE.Vector3());
    aim(arm.fore, E1, W1, Tc.clone().sub(E).add(E1), arm.w);
  }
}
