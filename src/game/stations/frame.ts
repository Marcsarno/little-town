// Close-up framing for the portrait column (docs/PORTRAIT.md 3 and 4): the camera keeps the
// activity's own angle (side and pitch) and is placed so that the whole working area (every target
// of every step, plus her hands or the tool) fills the play rect, inset by a margin, as big as it
// can be. Nothing here is set per aspect: the same code frames 390 x 844 and 600 x 800.
import * as THREE from 'three';

export interface Rect { x: number; y: number; w: number; h: number }

/** Every corner of an object's world box (or its position when it has no mesh), appended to `out`. */
export function cornersOf(o: THREE.Object3D, out: THREE.Vector3[] = []) {
  const box = new THREE.Box3().setFromObject(o);
  if (box.isEmpty()) {
    o.updateWorldMatrix(true, false);
    out.push(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
    return out;
  }
  for (let i = 0; i < 8; i++) out.push(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  return out;
}

/** Points to frame from a mixed list of objects and points. */
export function framePoints(list: (THREE.Object3D | THREE.Vector3)[]) {
  const out: THREE.Vector3[] = [];
  for (const x of list) {
    if ((x as THREE.Vector3).isVector3) out.push((x as THREE.Vector3).clone());
    else cornersOf(x as THREE.Object3D, out);
  }
  return out;
}

export interface Shot {
  /** Camera position. */
  pos: THREE.Vector3;
  /** A point straight ahead of the camera (on the working area's middle plane). */
  look: THREE.Vector3;
  /** Distance from pos to look. */
  dist: number;
}

/** A point to frame and the screen rect (px, y down) it must land in. */
export interface FramePoint { p: THREE.Vector3; rect: Rect }

/**
 * Place a camera looking along -`back` (unit: from the work toward the camera) with vertical field
 * of view `fovDeg` on a screen `w` x `h` px, so that every point lands inside its own rect (screen
 * px, y down) and the picture is as big as possible. The camera is never nearer than `near` m to any
 * point. Exact: with the angle fixed, "inside the rect" is two linear conditions per point and axis
 * on the camera position; the nearest feasible depth is solved per axis and the slack is centred.
 */
export function fitShot(back: THREE.Vector3, fovDeg: number, w: number, h: number, items: FramePoint[], near = 1.1): Shot {
  const f = back.clone().normalize().negate();          // camera forward
  const worldUp = Math.abs(f.y) > 0.999 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const r = new THREE.Vector3().crossVectors(f, worldUp).normalize();
  const u = new THREE.Vector3().crossVectors(r, f).normalize();
  const ty = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
  const tx = ty * (w / h);
  // per point, with the camera at (a, b, c) in the (r, u, f) frame: lo0 <= (R - a) / ((F - c) tx) <= lo1
  // is  a <= R - lo0 tx F + lo0 tx c  and  a >= R - lo1 tx F + lo1 tx c  (the same for U, b, ty)
  interface Axis { k0: number; c0: number; k1: number; c1: number }   // a <= k0 + c0 c, a >= k1 + c1 c
  const hs: Axis[] = [], vs: Axis[] = [];
  let fMin = Infinity, mid = 0;
  for (const { p, rect } of items) {
    const ax0 = (rect.x / w) * 2 - 1, ax1 = ((rect.x + rect.w) / w) * 2 - 1;
    const ay0 = 1 - ((rect.y + rect.h) / h) * 2, ay1 = 1 - (rect.y / h) * 2;
    const R = p.dot(r), U = p.dot(u), F = p.dot(f);
    hs.push({ k0: R - ax0 * tx * F, c0: ax0 * tx, k1: R - ax1 * tx * F, c1: ax1 * tx });
    vs.push({ k0: U - ay0 * ty * F, c0: ay0 * ty, k1: U - ay1 * ty * F, c1: ay1 * ty });
    fMin = Math.min(fMin, F);
    mid += F;
  }
  // the largest c (nearest camera) for which every lower bound stays under every upper bound
  const limit = (ax: Axis[]) => {
    let c = Infinity;
    for (const i of ax) for (const j of ax) {
      const k = i.c1 - j.c0;
      if (k > 1e-9) c = Math.min(c, (j.k0 - i.k1) / k);
    }
    return c;
  };
  const c = Math.min(limit(hs), limit(vs), fMin - near);
  const centre = (ax: Axis[]) => {
    let lo = -Infinity, hi = Infinity;
    for (const x of ax) { lo = Math.max(lo, x.k1 + x.c1 * c); hi = Math.min(hi, x.k0 + x.c0 * c); }
    return (lo + hi) / 2;
  };
  const a = centre(hs), b = centre(vs);
  const pos = new THREE.Vector3().addScaledVector(r, a).addScaledVector(u, b).addScaledVector(f, c);
  // look at the middle depth of the work, so lookAt() reproduces exactly this orientation
  const dist = Math.max(0.5, mid / Math.max(1, items.length) - c);
  return { pos, look: pos.clone().addScaledVector(f, dist), dist };
}

/** The play rect inset by `margin` px on every side. */
export const inset = (r: Rect, margin: number): Rect => ({ x: r.x + margin, y: r.y + margin, w: r.w - margin * 2, h: r.h - margin * 2 });
