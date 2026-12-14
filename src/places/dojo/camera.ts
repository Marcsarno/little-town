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

export interface Shot { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number }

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
  return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m), fov: view.fov };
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

/** Glides a camera toward a shot (k per second), or jumps there. */
export class Glide {
  private goal: Shot | null = null;
  constructor(readonly cam: THREE.PerspectiveCamera) {}

  set(shot: Shot, snap = false) {
    this.goal = shot;
    if (snap) this.apply(1);
  }

  update(dt: number, rate = 2.2) {
    if (this.goal) this.apply(1 - Math.exp(-rate * dt));
  }

  private apply(k: number) {
    const g = this.goal!;
    const c = this.cam;
    c.position.lerp(g.pos, k);
    c.quaternion.slerp(g.quat, k);
    c.fov += (g.fov - c.fov) * k;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
  }
}
