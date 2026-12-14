// See-through silhouettes for the park: the town's trees are one merged mesh and cannot fade, so when Arianna
// (or Baxter) walks behind a crown a soft flat shape of her still shows through it.
// How: every body mesh gets a twin (same geometry, same skeleton) drawn with `depthFunc: GreaterDepth`, which
// only draws where something nearer is in the depth buffer. The twin is an OPAQUE-list object (so it is not
// pushed after her) at render order 1, and the real body is moved to render order 2: when the twin is drawn
// her own body is not in the depth buffer yet, so the twin never shows through her own front, back or arms;
// then her real body is drawn on top wherever she is not hidden. A small negative polygon offset keeps her
// shoes from tinting the ground they stand on. Accessories (`look_*` items) get no twin.
import * as THREE from 'three';

const TWIN_ORDER = 1;
const BODY_ORDER = 2;

export class Silhouettes {
  private twins: THREE.Mesh[] = [];
  private bodies: { m: THREE.Mesh; order: number }[] = [];
  private mat: THREE.MeshBasicMaterial;

  constructor(colour = 0xffe08a, opacity = 0.5) {
    this.mat = new THREE.MeshBasicMaterial({
      color: colour, transparent: false, opacity, depthFunc: THREE.GreaterDepth, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
    });
  }

  /** Give every body mesh under `root` a twin. */
  add(root: THREE.Object3D) {
    const found: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.silhouette) return;
      for (let p: THREE.Object3D | null = m; p && p !== root.parent; p = p.parent) if (p.name.startsWith('look_')) return;
      found.push(m);
    });
    for (const m of found) {
      const skinned = m as THREE.SkinnedMesh;
      const t: THREE.Mesh = skinned.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, this.mat) : new THREE.Mesh(m.geometry, this.mat);
      t.userData.silhouette = true;
      t.name = m.name + '_ghost';
      t.position.copy(m.position);
      t.quaternion.copy(m.quaternion);
      t.scale.copy(m.scale);
      t.frustumCulled = false;
      t.castShadow = false;
      t.receiveShadow = false;
      t.renderOrder = TWIN_ORDER;
      if (skinned.isSkinnedMesh) (t as THREE.SkinnedMesh).bind(skinned.skeleton, skinned.bindMatrix);
      m.parent?.add(t);
      t.updateMatrixWorld(true);   // at once: her screen box (tests) reads it before the first draw
      this.twins.push(t);
      this.bodies.push({ m, order: m.renderOrder });
      m.renderOrder = BODY_ORDER;
    }
  }

  dispose() {
    for (const t of this.twins) t.removeFromParent();
    for (const b of this.bodies) b.m.renderOrder = b.order;
    this.twins = [];
    this.bodies = [];
    this.mat.dispose();
  }
}
