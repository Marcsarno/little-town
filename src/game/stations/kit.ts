// Small building blocks for the station placeholders (used only for parts the house does not have
// yet) and for moving parts around: soft-coloured primitives with their pivot where the contract
// puts it (usually the bottom centre), and arcs.
import * as THREE from 'three';

const mats = new Map<string, THREE.MeshStandardMaterial>();

/** A shared matte material per colour (placeholders only). */
export function mat(color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = color + JSON.stringify(extra);
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
    mats.set(key, m);
  }
  return m;
}

function mesh(geo: THREE.BufferGeometry, color: number | THREE.Material, y = 0) {
  const m = new THREE.Mesh(geo, typeof color === 'number' ? mat(color) : color);
  m.position.y = y;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Wrap meshes in a group whose origin is the pivot. */
export function group(name: string, ...children: THREE.Object3D[]) {
  const g = new THREE.Group();
  g.name = name;
  g.add(...children);
  return g;
}

/** Box resting on its pivot (bottom centre). */
export const box = (w: number, h: number, d: number, color: number | THREE.Material) => mesh(new THREE.BoxGeometry(w, h, d), color, h / 2);
/** Cylinder resting on its pivot. */
export const cyl = (rTop: number, rBot: number, h: number, color: number | THREE.Material, seg = 18) =>
  mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), color, h / 2);
/** Sphere resting on its pivot. */
export const ball = (r: number, color: number | THREE.Material) => mesh(new THREE.SphereGeometry(r, 18, 12), color, r);
/** A flat disc lying on its pivot. */
export const disc = (r: number, color: number | THREE.Material, h = 0.012) => mesh(new THREE.CylinderGeometry(r, r, h, 24), color, h / 2);
/** A cone resting on its pivot. */
export const cone = (r: number, h: number, color: number | THREE.Material) => mesh(new THREE.ConeGeometry(r, h, 16), color, h / 2);

/** An empty (for slots, sockets). */
export function empty(name: string) {
  const o = new THREE.Object3D();
  o.name = name;
  return o;
}

/** World position of an object. */
export const worldPos = (o: THREE.Object3D, out = new THREE.Vector3()) => {
  o.updateWorldMatrix(true, false);
  return out.setFromMatrixPosition(o.matrixWorld);
};

/** Move an object (in its parent's space) so its world position is `p`. */
export function setWorldPos(o: THREE.Object3D, p: THREE.Vector3) {
  const parent = o.parent;
  if (parent) {
    parent.updateWorldMatrix(true, false);
    o.position.copy(parent.worldToLocal(p.clone()));
  } else o.position.copy(p);
}

/** Give an object a world rotation (in its parent's space). */
export function setWorldQuat(o: THREE.Object3D, q: THREE.Quaternion) {
  const pq = o.parent ? o.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
  o.quaternion.copy(pq.invert().multiply(q));
}

/** Point on a parabola from a to b with a peak `h` above the higher end. */
export function arcPoint(a: THREE.Vector3, b: THREE.Vector3, h: number, k: number, out = new THREE.Vector3()) {
  out.lerpVectors(a, b, k);
  out.y += Math.sin(Math.PI * k) * h;
  return out;
}

/** Give an object (and its children) their own materials, so colour/opacity changes stay local. */
export function ownMaterials(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh || m.userData.ownMat) return;
    m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
    m.userData.ownMat = true;
  });
}

/** Make every material of an object glow (k = 0 off .. 1 full) in a colour. */
export function glow(o: THREE.Object3D, k: number, color = 0xffe680) {
  ownMaterials(o);
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
      const s = x as THREE.MeshStandardMaterial;
      if (!s.emissive) continue;
      s.emissive.setHex(color);
      s.emissiveIntensity = k;
    }
  });
}

/** Fade an object (and children) to an opacity; 1 restores it fully opaque. */
export function setOpacity(o: THREE.Object3D, a: number) {
  ownMaterials(o);
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
      x.transparent = a < 0.999;
      x.opacity = a;
      x.depthWrite = a > 0.5;
    }
  });
}
