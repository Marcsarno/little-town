// A little cinema for the places (tennis, school, shoe store, squishy shop): the scene computes its own play camera
// every frame as usual, then `Cine.apply` bends it for a moment:
//   arrive(): an eased move from a starting pose into the play view (under 1.5 s, a tap skips it);
//   punch():  a short push toward a point and back (a winning shot, a happy finish);
//   orbit():  a short swing round a point and back (the end of a match).
// Every move ends exactly on the scene's own camera, so nothing she must touch ever depends on it.
import * as THREE from 'three';

const ease = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
/** 0 -> 1 -> 0, quick in and a softer way back. */
const bump = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k < 0.3 ? ease(k / 0.3) : 1 - ease((k - 0.3) / 0.7); };

export interface Pose { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

export class Cine {
  private arr: { from: Pose; t: number; dur: number } | null = null;
  private pun: { at: THREE.Vector3; amt: number; t: number; dur: number } | null = null;
  private orb: { at: THREE.Vector3; angle: number; t: number; dur: number } | null = null;
  /** What ran (tests). */
  readonly log: string[] = [];

  /** The arrival: from `from` into the play view over `dur` seconds (a tap: skip()). */
  arrive(from: Pose, dur = 1.3) {
    this.arr = { from: { pos: from.pos.clone(), look: from.look.clone(), fov: from.fov }, t: 0, dur };
    this.log.push('arrive');
  }

  /** The arrival is still moving. */
  get arriving() {
    return !!this.arr;
  }

  /** A tap during the arrival: straight to the play view. */
  skip() {
    if (this.arr) { this.arr = null; this.log.push('skip'); }
  }

  /** A short push toward `at` (amt: share of the way, 0.2-0.35 reads well) and back. */
  punch(at: THREE.Vector3, amt = 0.28, dur = 0.9) {
    this.pun = { at: at.clone(), amt, t: 0, dur };
    this.log.push('punch');
  }

  /** A short swing round `at` by up to `angle` radians and back (the camera turns as one piece round it). */
  orbit(at: THREE.Vector3, angle = 0.55, dur = 2.0) {
    this.orb = { at: at.clone(), angle, t: 0, dur };
    this.log.push('orbit');
  }

  get busy() {
    return !!(this.arr || this.pun || this.orb);
  }

  /** After the scene placed `cam` for play (looking at `look`): bend it, then update its matrices. */
  apply(cam: THREE.PerspectiveCamera, look: THREE.Vector3, dt: number) {
    if (!this.arr && !this.pun && !this.orb) return;
    const pos = cam.position.clone();
    const lk = look.clone();
    let fov = cam.fov;
    let offK = 1;
    if (this.orb) {
      const o = this.orb;
      o.t += dt;
      // the whole camera turns round the point (it stays where it was on the screen)
      const a = o.angle * Math.sin(Math.PI * Math.min(1, o.t / o.dur));
      const up = new THREE.Vector3(0, 1, 0);
      pos.sub(o.at).applyAxisAngle(up, a).add(o.at);
      lk.sub(o.at).applyAxisAngle(up, a).add(o.at);
      if (o.t >= o.dur) this.orb = null;
    }
    if (this.pun) {
      const p = this.pun;
      p.t += dt;
      const k = bump(p.t / p.dur);
      pos.lerp(p.at, p.amt * k);
      lk.lerp(p.at, 0.45 * k);
      if (p.t >= p.dur) this.pun = null;
    }
    if (this.arr) {
      const a = this.arr;
      a.t += dt;
      const k = ease(a.t / a.dur);
      pos.lerpVectors(a.from.pos, pos, k);
      lk.lerpVectors(a.from.look, lk, k);
      fov = a.from.fov + (fov - a.from.fov) * k;
      offK = k;
      if (a.t >= a.dur) this.arr = null;
    }
    cam.position.copy(pos);
    cam.fov = fov;
    if (cam.view && cam.view.enabled) cam.view.offsetY *= offK;
    cam.lookAt(lk);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
  }
}
