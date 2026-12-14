// Giving GPU memory back when a place is left. Everything a three.js scene uploads (geometry buffers,
// textures, bone textures, shadow maps) stays on the graphics card until someone calls dispose(); a
// place that is thrown away without that leaves its whole building behind, visit after visit.
//
// Nothing here can break a scene that still uses a resource: dispose() only releases the GPU copy, and
// three.js uploads it again the next time something draws it. So the rule is simple and safe: release
// what the scene being left used and the scene being entered does not use.
import * as THREE from 'three';

/** Everything in a scene graph that holds a GPU copy. */
export interface Resources {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
  skeletons: Set<THREE.Skeleton>;
  instanced: Set<THREE.InstancedMesh>;
  targets: Set<THREE.WebGLRenderTarget>;
}

const empty = (): Resources => ({
  geometries: new Set(), materials: new Set(), textures: new Set(), skeletons: new Set(), instanced: new Set(), targets: new Set(),
});

function addTexturesOf(mat: THREE.Material, into: Set<THREE.Texture>) {
  const rec = mat as unknown as Record<string, unknown>;
  for (const k of Object.keys(rec)) {
    const v = rec[k];
    if ((v as THREE.Texture | null)?.isTexture) into.add(v as THREE.Texture);
  }
  // shader materials keep theirs in uniforms
  const uniforms = rec.uniforms as Record<string, { value: unknown }> | undefined;
  if (uniforms) for (const u of Object.values(uniforms)) if ((u?.value as THREE.Texture | null)?.isTexture) into.add(u.value as THREE.Texture);
}

/** Collect what a graph (a whole scene, or one model) holds. `into` adds to an existing collection. */
export function collect(root: THREE.Object3D, into: Resources = empty()): Resources {
  const scene = root as THREE.Scene;
  for (const t of [scene.background, scene.environment]) if ((t as THREE.Texture | null)?.isTexture) into.textures.add(t as THREE.Texture);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) into.geometries.add(m.geometry);
    if (m.material) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      into.materials.add(mat);
      addTexturesOf(mat, into.textures);
    }
    const sk = (o as THREE.SkinnedMesh).skeleton;
    if (sk) into.skeletons.add(sk);
    if ((o as THREE.InstancedMesh).isInstancedMesh) into.instanced.add(o as THREE.InstancedMesh);
    const sh = (o as THREE.Light).shadow as THREE.LightShadow | undefined;
    if (sh?.map) into.targets.add(sh.map);
  });
  return into;
}

/** Does the graph hold anything that `other` also holds (a clone of a cached model shares its geometry)? */
export function sharesAny(a: Resources, other: Resources): boolean {
  for (const g of a.geometries) if (other.geometries.has(g)) return true;
  for (const m of a.materials) if (other.materials.has(m)) return true;
  return false;
}

/** Release what `res` holds, except what `keep` holds. Returns how many things were released. */
export function release(res: Resources, keep: Resources | null = null): number {
  let n = 0;
  for (const g of res.geometries) if (!keep?.geometries.has(g)) { g.dispose(); n++; }
  for (const m of res.materials) if (!keep?.materials.has(m)) { m.dispose(); n++; }
  for (const t of res.textures) if (!keep?.textures.has(t)) { t.dispose(); n++; }
  for (const s of res.skeletons) if (!keep?.skeletons.has(s)) { s.dispose(); n++; }
  for (const i of res.instanced) if (!keep?.instanced.has(i)) { i.dispose(); n++; }
  for (const r of res.targets) if (!keep?.targets.has(r)) { r.dispose(); n++; }
  return n;
}

/**
 * A scene has been left (its own dispose() ran): release everything it held (`old`, collected BEFORE its
 * dispose ran, which may take actors out of the graph) that the scene she went to does not use. Returns what
 * the new scene uses (models.forgetUnused needs it to know which cached models are still in use).
 */
export function releaseScene(old: Resources, next: THREE.Object3D | null): Resources {
  const keep = next ? collect(next) : empty();
  release(old, keep);
  return keep;
}
