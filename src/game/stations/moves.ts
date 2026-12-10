// Little motions the activities share: hop along an arc, pop in, shrink away, wiggle, tilt.
import * as THREE from 'three';
import { arcPoint, setWorldPos, worldPos } from './kit';
import type { ActivityCtx } from './types';

/** Hop an object along an arc to a world point (optionally spinning about its own x axis). */
export async function hop(c: ActivityCtx, o: THREE.Object3D, to: THREE.Vector3, h = 0.25, dur = 0.5, spin = 0) {
  const from = worldPos(o);
  const rx = o.rotation.x;
  const p = new THREE.Vector3();
  await c.tween(dur, (k) => {
    setWorldPos(o, arcPoint(from, to, h, k, p));
    if (spin) o.rotation.x = rx + spin * k;
  });
  if (spin) o.rotation.x = rx;
}

/** Show a hidden object growing out of nothing. */
export async function popIn(c: ActivityCtx, o: THREE.Object3D, dur = 0.35, to = o.scale.clone()) {
  o.visible = true;
  await c.tween(dur, (k) => {
    const s = k < 0.75 ? (k / 0.75) * 1.15 : 1.15 - ((k - 0.75) / 0.25) * 0.15;
    o.scale.copy(to).multiplyScalar(Math.max(0.001, s));
  });
  o.scale.copy(to);
}

/** Shrink an object away and hide it (its scale is put back for later). */
export async function popOut(c: ActivityCtx, o: THREE.Object3D, dur = 0.3) {
  const s0 = o.scale.clone();
  await c.tween(dur, (k) => o.scale.copy(s0).multiplyScalar(Math.max(0.001, 1 - k)));
  o.visible = false;
  o.scale.copy(s0);
}

/** A squash-and-stretch bounce in place. */
export async function boing(c: ActivityCtx, o: THREE.Object3D, dur = 0.35) {
  const s0 = o.scale.clone();
  await c.tween(dur, (k) => {
    const w = Math.sin(k * Math.PI * 2) * (1 - k) * 0.25;
    o.scale.set(s0.x * (1 - w * 0.5), s0.y * (1 + w), s0.z * (1 - w * 0.5));
  });
  o.scale.copy(s0);
}

/** Tilt about the object's local x (pouring), hold, and come back. */
export async function tilt(c: ActivityCtx, o: THREE.Object3D, angle: number, hold: number, axis: 'x' | 'z' = 'x') {
  const r0 = o.rotation[axis];
  await c.tween(0.3, (k) => (o.rotation[axis] = r0 + angle * k));
  await c.wait(hold);
  await c.tween(0.3, (k) => (o.rotation[axis] = r0 + angle * (1 - k)));
}

/** Where the floor is under a world point, raised by `y`. */
export const at = (v: THREE.Vector3, y: number) => new THREE.Vector3(v.x, y, v.z);

/** A point in front of Arianna at hand height (to hold things). */
export function handPoint(c: ActivityCtx, height = 0.85, ahead = 0.28) {
  const p = c.player.pos;
  return new THREE.Vector3(p.x + c.forward.x * ahead, height, p.z + c.forward.z * ahead);
}
