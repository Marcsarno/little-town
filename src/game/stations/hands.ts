// Her hands do the work (Dec 21): the pierogi session's arm reach (quests/pierogi/reach.ts) for the everyday
// chores. A tool that moves by itself while she stands with limp arms reads as watching, not doing; here her
// mitten follows the sponge, the ladle, the pan's handle or the watering can on every frame, she looks at the
// work and leans into it. Also the step stool that brings her up to a worktop.
import * as THREE from 'three';
import { Reach } from '../quests/pierogi/reach';
import type { ActivityCtx } from './types';

type Side = 'L' | 'R';

export interface Hands {
  /** Hand `s` follows a thing (its origin plus a world offset, or the point `at` gives) until let go. */
  on(s: Side, o: THREE.Object3D | (() => THREE.Vector3), off?: THREE.Vector3, flat?: number): void;
  off(s: Side): void;
  /** Where she looks. */
  look(p: THREE.Vector3 | null): void;
  /** Bend forward from the waist (radians) and turn (+ to her left). */
  lean(a: number, twist?: number): void;
  /** Both hands go back to the clip and she may cheer. */
  free(): void;
}

/** Hands for one run of an activity; put away by itself when it ends or is left. */
export function useHands(c: ActivityCtx): Hands {
  const r = new Reach(c.player.actor);
  const held: Partial<Record<Side, { at: () => THREE.Vector3; flat: number }>> = {};
  c.every(() => {
    for (const s of ['L', 'R'] as Side[]) {
      const h = held[s];
      if (h) r.hand(s, h.at(), { flat: h.flat });
    }
  });
  c.cleanup(() => r.dispose());
  return {
    on(s, o, off = new THREE.Vector3(), flat = 0) {
      const at = typeof o === 'function' ? o : () => { o.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).add(off); };
      held[s] = { at, flat };
    },
    off(s) { delete held[s]; r.free(s); },
    look(p) { r.look = p ? p.clone() : null; },
    lean(a, twist = 0) { r.leanTo = a; r.twistTo = twist; },
    free() { delete held.L; delete held.R; r.freeAll(); },
  };
}

/** A step stool under her at a worktop: she hops up onto it, and it goes when the activity ends. */
export async function onStool(c: ActivityCtx, height = 0.22) {
  const src = c.house.getObjectByName('step_stool');
  const o = c.player.actor.object;
  let s: THREE.Object3D;
  if (src) {
    s = src.clone(true);
    s.quaternion.identity();
    s.position.set(0, 0, 0);
    s.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(s);
    s.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    const g = new THREE.Group();
    g.add(s);
    g.scale.y = height / Math.max(0.05, b.max.y - b.min.y);
    s = g;
  } else {
    s = new THREE.Mesh(new THREE.BoxGeometry(0.34, height, 0.28).translate(0, height / 2, 0), new THREE.MeshStandardMaterial({ color: 0x1f9e8a, roughness: 0.8 }));
  }
  s.name = 'work_stool';
  s.position.set(o.position.x, 0, o.position.z);
  s.rotation.y = c.player.actor.yaw;
  c.scene.add(s);
  c.cleanup(() => { s.removeFromParent(); o.position.y = 0; });
  await c.tween(0.25, (k) => { o.position.y = height * k + Math.sin(k * Math.PI) * 0.08; });
  o.position.y = height;
}
