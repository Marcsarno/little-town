// The gym camera: for each moment of the class a view direction (yaw, pitch, field of view) and the world
// boxes that must be in the picture; the camera finds the nearest distance and the sideways / up shift that
// put every corner of those boxes inside the play rect (docs/PORTRAIT.md) with a margin, exactly, for any
// column shape (390 x 844 to 600 x 800). It glides from one framing to the next.
import * as THREE from 'three';
import type { Rect } from '../../core/stage';

export interface View {
  /** Turn of the camera round the target: 0 = from the south (+Z) looking north, + = from the east. */
  yaw: number;
  /** Radians above the horizon. */
  pitch: number;
  /** Vertical field of view, degrees. */
  fov: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A camera pose; `at` (optional) is the point it looks at (camera moves then turn by moving that point, not by spinning). */
export interface Shot { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number; at?: THREE.Vector3 }

/**
 * The camera that puts every corner of `boxes` inside `rect` (column px, minus `margin` px; `bottomExtra`
 * more at the bottom) for a W x H column.
 */
export function fit(boxes: THREE.Box3[], view: View, W: number, H: number, rect: Rect, margin = 18, bottomExtra = 0): Shot {
  const back = new THREE.Vector3(Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), Math.cos(view.yaw) * Math.cos(view.pitch));
  const f = back.clone().negate();
  const r = new THREE.Vector3().crossVectors(f, UP).normalize();
  const u = new THREE.Vector3().crossVectors(r, f).normalize();
  const pts: THREE.Vector3[] = [];
  for (const b of boxes) {
    if (b.isEmpty()) continue;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(new THREE.Vector3(x, y, z));
  }
  const c = new THREE.Vector3();
  pts.forEach((p) => c.add(p));
  if (pts.length) c.multiplyScalar(1 / pts.length);
  const loc = pts.map((p) => { const d = p.clone().sub(c); return { x: d.dot(r), y: d.dot(u), z: d.dot(f) }; });
  const tanV = Math.tan(THREE.MathUtils.degToRad(view.fov / 2));
  const tanH = tanV * (W / H);
  // the allowed rectangle in normalised device coordinates
  const xa = -1 + (2 * (rect.x + margin)) / W, xb = -1 + (2 * (rect.x + rect.w - margin)) / W;
  const yb = 1 - (2 * (rect.y + margin)) / H, ya = 1 - (2 * (rect.y + rect.h - margin - bottomExtra)) / H;
  const solve = (D: number) => {
    let lx = -Infinity, hx = Infinity, ly = -Infinity, hy = Infinity;
    for (const p of loc) {
      const z = p.z + D;
      if (z < 0.3) return null;
      lx = Math.max(lx, p.x - xb * tanH * z); hx = Math.min(hx, p.x - xa * tanH * z);
      ly = Math.max(ly, p.y - yb * tanV * z); hy = Math.min(hy, p.y - ya * tanV * z);
    }
    return lx <= hx && ly <= hy ? { ox: (lx + hx) / 2, oy: (ly + hy) / 2 } : null;
  };
  let lo = 0.5, hi = 80;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (solve(mid)) hi = mid; else lo = mid;
  }
  const s = solve(hi) ?? { ox: 0, oy: 0 };
  const pos = c.clone().addScaledVector(f, -hi).addScaledVector(r, s.ox).addScaledVector(u, s.oy);
  const m = new THREE.Matrix4().lookAt(pos, pos.clone().add(f), UP);
  // `at`: the point on the view's axis as deep as the middle of the boxes (camera moves aim through it)
  return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m), fov: view.fov, at: pos.clone().addScaledVector(f, hi) };
}

/** A box round a person-sized thing: local extents (own frame, facing +Z) placed at pos turned by yaw. */
export function placeBox(local: THREE.Box3, pos: THREE.Vector3, yaw: number, out = new THREE.Box3()) {
  out.makeEmpty();
  const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  const v = new THREE.Vector3();
  for (const x of [local.min.x, local.max.x]) for (const y of [local.min.y, local.max.y]) for (const z of [local.min.z, local.max.z]) {
    out.expandByPoint(v.set(x, y, z).applyQuaternion(q).add(pos));
  }
  return out;
}

/** A camera pose looking from `pos` at `at` (field of view in degrees). */
export function lookShot(pos: THREE.Vector3, at: THREE.Vector3, fov: number): Shot {
  const m = new THREE.Matrix4().lookAt(pos, at, UP);
  return { pos: pos.clone(), quat: new THREE.Quaternion().setFromRotationMatrix(m), fov, at: at.clone() };
}

/** Between two poses: the position on a straight line, the look point on a straight line too (so the view sweeps across the scene, never off into a wall), or a turn when there is no look point. */
function mix(a: Shot, b: Shot, f: number): Shot {
  const pos = a.pos.clone().lerp(b.pos, f);
  const fov = a.fov + (b.fov - a.fov) * f;
  if (a.at || b.at) {
    const fwd = (s: Shot) => new THREE.Vector3(0, 0, -1).applyQuaternion(s.quat);
    const depth = (a.at ?? b.at)!.distanceTo(a.at ? a.pos : b.pos);
    const ta = a.at ?? a.pos.clone().addScaledVector(fwd(a), b.at ? b.at.distanceTo(b.pos) : depth);
    const tb = b.at ?? b.pos.clone().addScaledVector(fwd(b), a.at ? a.at.distanceTo(a.pos) : depth);
    return lookShot(pos, ta.clone().lerp(tb, f), fov);
  }
  return { pos, quat: a.quat.clone().slerp(b.quat, f), fov };
}

/**
 * Glides a camera toward a shot (k per second), or jumps there. The glide keeps its own pose; what the camera
 * shows is that pose plus a short "kick" (a strike landing: a small punch-in of the field of view and a shake
 * that dies away in a quarter of a second), so the kick never builds up and never moves the glide.
 */
export class Glide {
  private goal: Shot | null = null;
  readonly cur: Shot = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 34 };
  private started = false;
  private kickA = 0;
  private kickT = 0;
  private t = 0;
  constructor(readonly cam: THREE.PerspectiveCamera) {}

  set(shot: Shot, snap = false) {
    this.goal = shot;
    if (snap || !this.started) this.apply(1);
  }

  get target(): Shot | null {
    return this.goal;
  }

  update(dt: number, rate = 2.2) {
    if (this.goal) this.apply(1 - Math.exp(-rate * dt));
  }

  /** A cinematic move has the camera: the glide carries on from where it leaves it. */
  hold(s: Shot) {
    this.cur.pos.copy(s.pos);
    this.cur.quat.copy(s.quat);
    this.cur.fov = s.fov;
    this.started = true;
  }

  /** How far the camera still is from its goal (metres). */
  get off() {
    return this.goal ? this.cur.pos.distanceTo(this.goal.pos) + this.cur.quat.angleTo(this.goal.quat) : 0;
  }

  /** A strike lands: strength 0..1. */
  kick(strength: number) {
    this.kickA = Math.max(this.kickA * Math.exp(-this.kickT * 9), Math.min(1, strength));
    this.kickT = 0;
  }

  private apply(k: number) {
    const g = this.goal!;
    const c = this.cur;
    if (!this.started) { c.pos.copy(g.pos); c.quat.copy(g.quat); c.fov = g.fov; this.started = true; }
    c.pos.lerp(g.pos, k);
    c.quat.slerp(g.quat, k);
    c.fov += (g.fov - c.fov) * k;
  }

  /** Put the pose (and the kick) on the camera; dt in real seconds. */
  write(dt: number) {
    const c = this.cam, p = this.cur;
    this.t += dt;
    this.kickT += dt;
    const a = this.kickA * Math.exp(-this.kickT * 9);
    c.position.copy(p.pos);
    c.quaternion.copy(p.quat);
    c.fov = p.fov;
    if (a > 0.002) {
      c.fov = p.fov * (1 - 0.06 * a);
      const r = new THREE.Vector3(1, 0, 0).applyQuaternion(p.quat), u = new THREE.Vector3(0, 1, 0).applyQuaternion(p.quat);
      const w = this.t * 70;
      c.position.addScaledVector(r, Math.sin(w) * 0.018 * a).addScaledVector(u, Math.cos(w * 1.3) * 0.014 * a);
    }
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
  }
}

/** A key of a camera move: a pose, or a function giving one (read every frame: "back to the play view"). */
export type CineKey = Shot | (() => Shot | null);

/**
 * A short cinematic camera move through a few poses: one eased ride from the first to the last (slow at both
 * ends, never a cut), the poses spaced by how far apart they are. Real seconds; `skip()` (a tap) ends it.
 */
export class Cine {
  t = 0;
  done = false;
  /**
   * Without `times` the poses are spaced by distance along one eased ride; with `times` (real seconds, one per
   * key, the last is the length) each leg is eased on its own (so the camera can rest on a pose).
   */
  constructor(readonly name: string, private keys: CineKey[], readonly dur: number, private times: number[] | null = null, private ease: (x: number) => number = (x) => x * x * (3 - 2 * x)) {}

  skip() {
    this.t = this.dur;
  }

  private key(i: number): Shot | null {
    const k = this.keys[i];
    return typeof k === 'function' ? k() : k;
  }

  /** The pose at the current time (and moves time on by dt). */
  step(dt: number): Shot | null {
    this.t = Math.min(this.dur, this.t + dt);
    const ks = this.keys.map((_, i) => this.key(i)).filter((k): k is Shot => !!k);
    if (!ks.length) { this.done = true; return null; }
    if (this.t >= this.dur) this.done = true;
    if (ks.length === 1) return ks[0];
    if (this.times && this.times.length === ks.length) {
      const T = this.times;
      let j = 0;
      while (j < T.length - 2 && this.t > T[j + 1]) j++;
      const f = this.ease(Math.min(1, Math.max(0, (this.t - T[j]) / Math.max(1e-4, T[j + 1] - T[j]))));
      return mix(ks[j], ks[j + 1], f);
    }
    const u = this.ease(this.dur > 0 ? this.t / this.dur : 1);
    // spacing by distance (plus a little for turning on the spot)
    const seg = ks.slice(1).map((k, i) => k.pos.distanceTo(ks[i].pos) + 0.6 * k.quat.angleTo(ks[i].quat) + 1e-4);
    const total = seg.reduce((a, b) => a + b, 0);
    let d = u * total, i = 0;
    while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
    const f = Math.min(1, d / seg[i]);
    return mix(ks[i], ks[i + 1], f);
  }
}
