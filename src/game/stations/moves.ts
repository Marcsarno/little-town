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

/**
 * The bathroom sink's step stool (docs/CLIPS_HANDOFF.md "At the bathroom sink"): the brushing and washing clips
 * are made for her standing ON the stool, 0.40 m from the sink's axis. The house has the stool and the station
 * spot 0.605 m out, so the house's `step_stool` is moved STOOL.toward m nearer the sink (once, from `prepare`)
 * and she stands on its top, STOOL.up m above the floor.
 */
export const STOOL = { toward: 0.2, up: 0.21 };

/** Move the house's step stool nearer the sink, once (the activity's `prepare`; safe to call again). */
export function stoolToSink(c: ActivityCtx) {
  const s = c.scene.getObjectByName('step_stool');
  if (!s || s.userData.toSink) return;
  s.userData.toSink = true;
  const w = worldPos(s).addScaledVector(c.forward, STOOL.toward);
  setWorldPos(s, w);
}

/** Where she stands at the sink: on the stool (the activity's `stand`). */
export const sinkStand = (c: ActivityCtx) => ({ at: c.local(0, 0, STOOL.toward), face: c.local(0, 0, 2) });

/** She steps up onto the stool (a little hop); back down to the floor when the activity ends or is left. */
export async function stepUp(c: ActivityCtx) {
  const o = c.player.actor.object;
  if (o.position.y > STOOL.up - 0.01) return;
  c.cleanup(() => { o.position.y = 0; });
  await c.tween(0.25, (k) => { o.position.y = STOOL.up * k + Math.sin(k * Math.PI) * 0.08; });
  o.position.y = STOOL.up;
}

/** Where the floor is under a world point, raised by `y`. */
export const at = (v: THREE.Vector3, y: number) => new THREE.Vector3(v.x, y, v.z);

/** A point in front of Arianna at hand height (to hold things). */
export function handPoint(c: ActivityCtx, height = 0.85, ahead = 0.28) {
  const p = c.player.pos;
  return new THREE.Vector3(p.x + c.forward.x * ahead, height, p.z + c.forward.z * ahead);
}

/** How a clip holds a thing (the pack json's `hold`, in the socket's own axes): handle-to-far-end axis, the way the far end's face points, how far the far end is from the socket (m). */
export interface Hold { axis: [number, number, number]; face?: [number, number, number]; reach?: number }

/**
 * Hold a thing in her hand: parented to the hand socket (`socket_hand_R` / `_L`), its world size kept.
 * Without `hold`: its long side along the socket's +Z (out of her fist, forward with the arm hanging; the
 * socket's +Y runs up her forearm), gripped `grip` of the way up from its handle end. With `hold` (a clip's
 * own grip, e.g. `brush_teeth`): its handle-to-far-end axis along `hold.axis`, the far end's face (the
 * bristles: the side that sticks out most from the handle) toward `hold.face`, the far end `hold.reach` m
 * from the socket. Returns false (and leaves it where it is) when the model has no such socket.
 */
export function gripInHand(c: ActivityCtx, o: THREE.Object3D, side: 'R' | 'L' = 'R', grip = 0.3, hold?: Hold | null) {
  const sock = c.player.actor.model.getObjectByName(`socket_hand_${side}`);
  if (!sock) return false;
  o.updateWorldMatrix(true, false);
  const worldScale = o.getWorldScale(new THREE.Vector3()).x;
  // the thing's own box (its local frame, without its current turn) tells its long side and its far end
  const q0 = o.quaternion.clone(), p0 = o.position.clone(), s0 = o.scale.clone(), parent = o.parent;
  o.removeFromParent();
  o.position.set(0, 0, 0);
  o.quaternion.identity();
  o.scale.set(1, 1, 1);
  o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o);
  if (parent) { parent.add(o); o.position.copy(p0); o.quaternion.copy(q0); o.scale.copy(s0); }
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const axes = ['x', 'y', 'z'] as const;
  const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
  const dir = new THREE.Vector3();
  dir[axis] = Math.abs(box.max[axis]) >= Math.abs(box.min[axis]) ? 1 : -1;   // toward the far end (the bristles)
  sock.updateWorldMatrix(true, false);
  sock.add(o);
  const k = worldScale / Math.max(1e-4, sock.getWorldScale(new THREE.Vector3()).x);
  o.scale.setScalar(k);
  if (hold) {
    // the far end's face: of the two short sides, the one that sticks out most from the handle's line
    let face = new THREE.Vector3(), best = -1;
    for (const a of axes) {
      if (a === axis) continue;
      for (const sgn of [1, -1]) {
        const ext = sgn > 0 ? box.max[a] : -box.min[a];
        if (ext > best) { best = ext; face = new THREE.Vector3(); face[a] = sgn; }
      }
    }
    const A = new THREE.Vector3(...hold.axis).normalize();
    const F = hold.face ? new THREE.Vector3(...hold.face) : new THREE.Vector3(0, 1, 0);
    F.addScaledVector(A, -F.dot(A)).normalize();
    const from = new THREE.Matrix4().makeBasis(dir, face, new THREE.Vector3().crossVectors(dir, face));
    const to = new THREE.Matrix4().makeBasis(A, F, new THREE.Vector3().crossVectors(A, F));
    o.quaternion.setFromRotationMatrix(to.multiply(from.transpose()));
    // the far end `reach` m out along the axis
    const far = mid.clone().addScaledVector(dir, size[axis] / 2).applyQuaternion(o.quaternion).multiplyScalar(k);
    o.position.copy(A.clone().multiplyScalar((hold.reach ?? 0.15) / Math.max(1e-4, sock.getWorldScale(new THREE.Vector3()).x)).sub(far));
    return true;
  }
  o.quaternion.setFromUnitVectors(dir, new THREE.Vector3(0, 0, 1));
  // the grip point (grip of the way from the handle end) at the socket
  const handleEnd = mid.clone().addScaledVector(dir, -size[axis] / 2);
  const gripPt = handleEnd.addScaledVector(dir, size[axis] * grip);
  o.position.copy(gripPt.applyQuaternion(o.quaternion).multiplyScalar(-k));
  return true;
}

/** Let go of a held thing: back into the scene where it is now (world place kept). */
export function letGo(c: ActivityCtx, o: THREE.Object3D) {
  c.scene.attach(o);
}

/**
 * Her mouth (world), from her head bone and the head socket, a little in front of her face. Falls back to a
 * height above where she stands.
 */
export function mouthPoint(c: ActivityCtx) {
  const m = c.player.actor.model;
  const head = m.getObjectByName('head'), top = m.getObjectByName('socket_head');
  const p = c.player.pos;
  if (!head) return new THREE.Vector3(p.x + c.forward.x * 0.12, p.y + 0.95, p.z + c.forward.z * 0.12);
  const h = head.getWorldPosition(new THREE.Vector3());
  const t = top ? top.getWorldPosition(new THREE.Vector3()) : h.clone().setY(h.y + 0.3);
  // the head is about a third of her: the mouth sits a quarter of the way from the head bone to the crown
  return h.lerp(t, 0.22).addScaledVector(c.forward, 0.13);
}
