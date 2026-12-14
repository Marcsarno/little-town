// One geometry per squishy (1.0 tall, origin at the centre of its base, facing +Z, vertex colours):
// from models/squishies.glb (object `sq_<id>`) when it is there, else the placeholder from shapes.ts.
// Shared by the shop shelves, the machine, the book's pictures and squeeze time.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadModel, type ModelAsset } from '../../core/models';
import { byId, type SquishyDef } from './collection';
import { buildShape, FINISH, type Finish } from './shapes';

const geos = new Map<string, THREE.BufferGeometry>();
let glb: ModelAsset | null = null;
let glbTried = false;
let glbUsed = false;

/** Look for models/squishies.glb once (null = placeholders). */
export async function loadSquishyModels() {
  if (!glbTried) {
    glbTried = true;
    glb = await loadModel('squishies');
    glbUsed = glb !== null;
  }
  return glb;
}

export const usingGlb = () => glbUsed;

/**
 * Let go of the parsed squishies.glb when she leaves the shop (the models cache forgets it too). The
 * geometries already taken from it stay in `geos`; the next visit looks for the file again.
 */
export function releaseSquishyModels() {
  glb = null;
  glbTried = false;
}

/** Merge the meshes under `sq_<id>` into one 1.0-tall geometry with vertex colours (null if absent). */
function fromGlb(id: string): THREE.BufferGeometry | null {
  const node = glb?.scene.getObjectByName('sq_' + id);
  if (!node) return null;
  node.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const parts: THREE.BufferGeometry[] = [];
  node.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const src = g.getAttribute('color');
    const base = ((Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial).color ?? new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) {
      const c = src ? new THREE.Color(src.getX(i), src.getY(i), src.getZ(i)) : base.clone();
      if (src) c.multiply(base);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g.index ? g : mergeVertices(g));
  });
  if (!parts.length) return null;
  const g = mergeGeometries(parts.map((p) => (p.index ? p : p.toNonIndexed())));
  if (!g) return null;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const h = b.max.y - b.min.y || 1;
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.scale(1 / h, 1 / h, 1 / h);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** The shared rest geometry of a squishy (do not change it: clone for squeezing). */
export function squishyGeometry(id: string): THREE.BufferGeometry {
  let g = geos.get(id);
  if (!g) {
    const def = byId(id);
    g = fromGlb(id) ?? buildShape(id, def?.family ?? 'food');
    geos.set(id, g);
  }
  return g;
}

const mats = new Map<Finish, THREE.Material>();
/** The material of a finish (shared; colours come from the vertices). */
export function finishMaterial(f: Finish): THREE.Material {
  let m = mats.get(f);
  if (!m) {
    m = f === 'jelly'
      ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.15, sheen: 0.3 })
      : f === 'gold'
        ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35 })
        : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff) });
    mats.set(f, m);
  }
  return m;
}

export const finishOf = (id: string): Finish => FINISH[id] ?? 'foam';

/** A still squishy of a given height (shared geometry), origin at its base. */
export function makeSquishyMesh(def: SquishyDef | string, height: number): THREE.Mesh {
  const id = typeof def === 'string' ? def : def.id;
  const m = new THREE.Mesh(squishyGeometry(id), finishMaterial(finishOf(id)));
  m.scale.setScalar(height);
  m.castShadow = true;
  m.receiveShadow = true;
  m.name = 'squishy_' + id;
  m.userData.squishyId = id;
  return m;
}
