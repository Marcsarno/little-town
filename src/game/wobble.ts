// "Every touch does something": a poked object squashes and wobbles back (volume-keeping springs).
import type * as THREE from 'three';
import { Spring } from '../core/tween';

interface Wob { base: THREE.Vector3; rz: number; y: Spring; tilt: Spring }

export class Wobbler {
  private items = new Map<THREE.Object3D, Wob>();

  poke(o: THREE.Object3D, strength = 1) {
    let w = this.items.get(o);
    if (!w) {
      w = { base: o.scale.clone(), rz: o.rotation.z, y: new Spring(1, 3.5, 0.18), tilt: new Spring(0, 3, 0.15) };
      this.items.set(o, w);
    }
    w.y.kick(-5 * strength);
    w.tilt.kick((Math.random() < 0.5 ? -1 : 1) * 1.2 * strength);
  }

  update(dt: number) {
    for (const [o, w] of this.items) {
      const y = Math.max(0.5, w.y.step(dt));
      const tilt = w.tilt.step(dt);
      const xz = 1 / Math.sqrt(y);
      o.scale.set(w.base.x * xz, w.base.y * y, w.base.z * xz);
      o.rotation.z = w.rz + tilt * 0.08;
      if (Math.abs(y - 1) < 0.002 && Math.abs(w.y.v) < 0.01 && Math.abs(tilt) < 0.002 && Math.abs(w.tilt.v) < 0.01) {
        o.scale.copy(w.base);
        o.rotation.z = w.rz;
        this.items.delete(o);
      }
    }
  }
}
