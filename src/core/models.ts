// Loads `models/<name>.glb` and its `models/<name>.json` sidecar at run time. A missing file is not
// an error: callers get null and use their built-in placeholder, so the game runs before the art exists.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface ClipInfo {
  loop?: boolean;
  speed?: number;   // ground speed in m/s at which the feet do not slide
}

export interface Sidecar {
  height?: number;
  clips?: Record<string, ClipInfo>;
  /** Seat (hips) height above her feet in the `sit` pose, metres. */
  seat_height?: number;
}

export interface ModelAsset {
  name: string;
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  sidecar: Sidecar | null;
}

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<ModelAsset | null>>();
/** What each requested model turned out to be (for the test hooks and reports). */
export const modelStatus: Record<string, 'real' | 'placeholder'> = {};

const url = (file: string) => new URL(`models/${file}`, document.baseURI).href;

/** Fetch bytes, or null if the file is not there (404, or a dev server's HTML fallback). */
async function fetchFile(file: string): Promise<ArrayBuffer | null> {
  try {
    const r = await fetch(url(file));
    if (!r.ok) return null;
    if ((r.headers.get('content-type') ?? '').includes('text/html')) return null;
    return await r.arrayBuffer();
  } catch {
    return null;
  }
}

const jsonCache = new Map<string, Promise<unknown>>();

/** Read (once) a JSON file from models/, or null if it is missing or broken. */
export function loadJson<T>(file: string): Promise<T | null> {
  let p = jsonCache.get(file);
  if (!p) {
    p = readJson(file);
    jsonCache.set(file, p);
  }
  return p as Promise<T | null>;
}

async function readJson(file: string): Promise<unknown> {
  const bytes = await fetchFile(file);
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    console.warn(`[art] models/${file} is not valid JSON`, e);
    return null;
  }
}

function isGlb(bytes: ArrayBuffer) {
  return bytes.byteLength > 12 && new TextDecoder().decode(new Uint8Array(bytes, 0, 4)) === 'glTF';
}

function prepare(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = true;
    // colour and soft AO are baked into COLOR_0: make sure every material shows it
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    if (m.geometry.getAttribute('color')) for (const mat of mats) (mat as THREE.MeshStandardMaterial).vertexColors = true;
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) m.frustumCulled = false;
  });
}

async function load(name: string): Promise<ModelAsset | null> {
  const bytes = await fetchFile(`${name}.glb`);
  if (!bytes || !isGlb(bytes)) {
    modelStatus[name] = 'placeholder';
    return null;
  }
  const gltf = await loader.parseAsync(bytes, url(''));
  prepare(gltf.scene);
  const sidecar = await loadJson<Sidecar>(`${name}.json`);
  modelStatus[name] = 'real';
  return { name, scene: gltf.scene, animations: gltf.animations, sidecar };
}

/** Load (once) a model by name; null means "use the placeholder". */
export function loadModel(name: string): Promise<ModelAsset | null> {
  let p = cache.get(name);
  if (!p) {
    p = load(name).catch((e) => {
      console.warn(`[art] models/${name}.glb could not be read; using the placeholder`, e);
      modelStatus[name] = 'placeholder';
      return null;
    });
    cache.set(name, p);
  }
  return p;
}

/** A fresh copy (skeletons included) that can be animated on its own. */
export function cloneModel(asset: ModelAsset): THREE.Object3D {
  return SkeletonUtils.clone(asset.scene);
}

/** Walk up from a node to find a glTF custom property (Blender custom props land in userData). */
export function findProp(o: THREE.Object3D | null, key: string): THREE.Object3D | null {
  for (let p = o; p; p = p.parent) if (p.userData[key] !== undefined && p.userData[key] !== 0 && p.userData[key] !== false) return p;
  return null;
}
