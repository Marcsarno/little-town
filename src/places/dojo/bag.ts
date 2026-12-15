// The gym's free-standing bag (models/dojo_props.glb, blender/places/dojo/props.py): a weighted base and
// a padded column that rocks about its foot when it is hit, and settles. The strike clips are made for a
// column this thick; where a person stands to reach it comes from each clip's fitted `reach` (packFit).
import * as THREE from 'three';
import { cloneModel, loadModel } from '../../core/models';

interface PropsJson { bag?: { radius: number; base_radius: number; pivot: number; height: number; rings: { high: number; low: number } } }

const SPEC = { radius: 0.15, base_radius: 0.3, pivot: 0.22, height: 1.47, rings: { high: 0.68, low: 0.46 } };

export class Bag {
  readonly object = new THREE.Group();
  readonly radius: number;
  readonly height: number;
  /** True when the real model loaded (else a grey-box stand-in of the same size). */
  readonly real: boolean;
  /** Hits taken (tests). */
  hits = 0;
  private column: THREE.Object3D;
  // the lean of the column: a damped spring in two directions (radians about its foot)
  private lean = new THREE.Vector2();
  private vel = new THREE.Vector2();

  private constructor(root: THREE.Object3D, column: THREE.Object3D, spec: typeof SPEC, real: boolean) {
    this.object.add(root);
    this.column = column;
    this.radius = spec.radius;
    this.height = spec.height;
    this.real = real;
  }

  static async load(): Promise<Bag> {
    const asset = await loadModel('dojo_props');
    const spec = (asset?.sidecar as PropsJson | null)?.bag ?? SPEC;
    if (asset) {
      const all = cloneModel(asset);
      const base = all.getObjectByName('dojo_bag');
      const column = all.getObjectByName('dojo_bag_column');
      if (base && column) {
        base.removeFromParent();
        base.position.set(0, 0, 0);
        base.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
        return new Bag(base, column, spec, true);
      }
    }
    const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(spec.base_radius * 0.8, spec.base_radius, spec.pivot, 20), mat(0x3d4f8a));
    base.position.y = spec.pivot / 2;
    const column = new THREE.Group();
    column.position.y = spec.pivot;
    const tall = spec.height - spec.pivot;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(spec.radius, spec.radius, tall, 20), mat(0xf07a63));
    pad.position.y = tall / 2;
    column.add(pad);
    const root = new THREE.Group();
    root.add(base, column);
    return new Bag(root, column, spec, false);
  }

  place(x: number, z: number, y = 0.04) {
    this.object.position.set(x, y, z);
  }

  /** A strike lands: push the column along (dx, dz) in the room, strength 0..1 (a jab about 0.5, a kick 1). */
  hit(dx: number, dz: number, strength = 0.6) {
    const l = Math.hypot(dx, dz) || 1;
    this.vel.x += (dx / l) * strength * 1.5;
    this.vel.y += (dz / l) * strength * 1.5;
    this.hits++;
  }

  /** How far the column leans now (radians). */
  get tilt() {
    return this.lean.length();
  }

  update(dt: number) {
    // a soft spring: it rocks back and forth two or three times and stands still again
    const k = 70, c = 5.5;
    const steps = Math.max(1, Math.ceil(dt / 0.01));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.vel.x += (-k * this.lean.x - c * this.vel.x) * h;
      this.vel.y += (-k * this.lean.y - c * this.vel.y) * h;
      this.lean.x += this.vel.x * h;
      this.lean.y += this.vel.y * h;
    }
    if (this.lean.length() > 0.3) this.lean.setLength(0.3);
    // leaning toward +x is a turn about z (negative), toward +z a turn about x
    this.column.rotation.set(this.lean.y, 0, -this.lean.x);
  }

  /** The column as a box in the room (for the camera's framing). */
  box(): THREE.Box3 {
    const p = this.object.position;
    return new THREE.Box3(new THREE.Vector3(p.x - this.radius, p.y, p.z - this.radius), new THREE.Vector3(p.x + this.radius, p.y + this.height, p.z + this.radius));
  }
}
