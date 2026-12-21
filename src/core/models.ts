// Loads `models/<name>.glb` and its `models/<name>.json` sidecar at run time. A missing file is not
// an error: callers get null and use their built-in placeholder, so the game runs before the art exists.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loading, type FileTrack } from './loading';
import { collect, release, sharesAny, type Resources } from './release';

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
/** The loaded (not still loading) models in the cache. */
const loaded = new Map<string, ModelAsset>();
/** What each requested model turned out to be (for the test hooks and reports). */
export const modelStatus: Record<string, 'real' | 'placeholder'> = {};

/**
 * Per-file cache keys for a build: tools/optimize-models.mjs writes `{ "house.glb": "ab12cd34", ... }` into
 * <script type="application/json" id="model-versions"> in index.html. A file is then fetched as
 * models/house.glb?v=ab12cd34 and can be cached for a year (vercel.json); a changed model has a new key
 * in the new index.html, so a deploy shows new art without any cache dance. Unbuilt / dev: no key.
 */
const versions: Record<string, string> = (() => {
  try {
    return JSON.parse(document.getElementById('model-versions')?.textContent || '{}');
  } catch {
    return {};
  }
})();

const url = (file: string) => new URL(`models/${file}${versions[file] ? `?v=${versions[file]}` : ''}`, document.baseURI).href;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The body of a response, counting bytes for the loading bar; throws if it is cut short. */
async function readBody(r: Response, t: FileTrack | null, touch: () => void): Promise<ArrayBuffer> {
  // a compressed transfer reports the compressed length: only trust Content-Length when it is plain
  const enc = r.headers.get('content-encoding');
  const len = !enc || enc === 'identity' ? Number(r.headers.get('content-length')) || 0 : 0;
  t?.total(len);
  if (!r.body) {
    const b = await r.arrayBuffer();
    t?.bytes(b.byteLength);
    return b;
  }
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
    t?.bytes(n);
    touch();
  }
  if (len && n !== len) throw new Error(`cut short (${n} of ${len} bytes)`);
  const out = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out.buffer;
}

/**
 * Fetch bytes, or null if the file is not there (404, or a dev server's HTML fallback). A network
 * failure or a 5xx is retried twice; then, while the loading cover is up, it waits for the "Try again"
 * button (and a download that stalls gets the same button). After the first frame it gives up: null.
 */
async function fetchFile(file: string, t: FileTrack | null = null): Promise<ArrayBuffer | null> {
  let failures = 0;
  for (;;) {
    const ctl = new AbortController();
    const flight = loading.flight(file, () => ctl.abort());
    try {
      const r = await fetch(url(file), { signal: ctl.signal });
      if (r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) return null;
      if ((r.headers.get('content-type') ?? '').includes('text/html')) return null;
      const bytes = await readBody(r, t, flight.touch);
      t?.fetched();
      return bytes;
    } catch (e) {
      if (ctl.signal.aborted) continue;            // the "Try again" button on a stalled download
      failures++;
      if (failures <= 2) {
        await sleep(400 * failures * failures);
        continue;
      }
      if (await loading.waitRetry()) {
        failures = 0;
        continue;
      }
      console.warn(`[art] models/${file} could not be fetched`, e);
      return null;
    } finally {
      flight.done();
    }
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
  await loading.later(file);
  const bytes = await fetchFile(file, loading.track(file));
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

/**
 * Test switch for a model under trial: ?arianna=new plays with the user's Tripo-made Arianna
 * (models/arianna_new.glb, blender/people/arianna_tripo) wherever the game asks for 'arianna'.
 */
const FILE_SWAP: Record<string, string> =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('arianna') === 'new' ? { arianna: 'arianna_new' } : {};

/**
 * Test switch for the polish pass (blender/polish/README.md, round 3): ?polish=1 plays with the new versions
 * in models/polish/ (the family from blender/polish/family_polish.py, the house from blender/house/build.py
 * --polish) wherever the game asks for one of these; without it the shipped models load, unchanged.
 * (house.json is not swapped: the polish build writes the same file, byte for byte.)
 */
const POLISHED = ['arianna', 'mom', 'dad', 'lilah', 'djadju', 'babcia', 'baxter', 'house'];
if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('polish') === '1') {
  for (const n of POLISHED) FILE_SWAP[n] ??= `polish/${n}`;
}

async function load(name: string): Promise<ModelAsset | null> {
  const file = FILE_SWAP[name] ?? name;
  await loading.later(`${file}.glb`);
  const track = loading.track(`${file}.glb`);
  const bytes = await fetchFile(`${file}.glb`, track);
  if (!bytes || !isGlb(bytes)) {
    modelStatus[name] = 'placeholder';
    return null;
  }
  const gltf = await loader.parseAsync(bytes, new URL('models/', document.baseURI).href);
  track?.parsed();
  prepare(gltf.scene);
  const sidecar = await loadJson<Sidecar>(`${file}.json`);
  modelStatus[name] = 'real';
  const asset = { name, scene: gltf.scene, animations: gltf.animations, sidecar };
  loaded.set(name, asset);
  return asset;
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

/**
 * Models that stay in the cache when she leaves a place: the home, the cast that is in every scene, the
 * family and the clip pack (the next scene or the next time she is home needs them at once).
 * Every other model belongs to a place and is forgotten when she leaves it (forgetUnused); a model that is
 * missing here is only fetched again next time, never wrong.
 */
export const RESIDENT_MODELS: ReadonlySet<string> = new Set([
  'house', 'room_decor', 'wardrobe_items', 'anim_people',
  'arianna', 'gumdrop', 'baxter', 'mom', 'dad', 'lilah', 'djadju', 'babcia',
]);

/**
 * Models that are resident only while something asks for them: `quest_props` while a quest at home needs
 * its props (src/game/quests/props.ts). setResident(name, false) lets forgetUnused drop it again.
 */
const residentNow = new Set<string>();
export function setResident(name: string, on: boolean) {
  if (on) residentNow.add(name);
  else residentNow.delete(name);
}

/**
 * The town is the hub: every place leads back to it, so its models stay parsed in memory while she is out
 * (town <-> any place) and are forgotten only when she goes home (forgetUnused with toHome).
 */
const TOWN_MODELS: ReadonlySet<string> = new Set(['town', 'car_jeep', 'car_convertible', 'car_dumpling']);

/**
 * Take a model out of the cache and release its GPU copy (geometry, materials, textures; the clones
 * that places made share them and upload again if they are drawn). Whatever `keep` holds is left alone.
 * A model that is still loading is left to finish. Asking for it again loads it afresh.
 */
export function forgetModel(name: string, keep: Resources | null = null): boolean {
  const asset = loaded.get(name);
  if (!asset) return false;
  loaded.delete(name);
  cache.delete(name);
  jsonCache.delete(`${name}.json`);
  release(collect(asset.scene), keep);
  return true;
}

/**
 * Leaving a place: forget every cached model that is not resident and that the scene she is going to does
 * not use (`keep` is what that scene holds, from core/release.ts releaseScene). The town's models stay
 * unless she is going home (`toHome`). Returns the names.
 */
export function forgetUnused(keep: Resources, toHome = false): string[] {
  const out: string[] = [];
  for (const [name, asset] of [...loaded]) {
    if (RESIDENT_MODELS.has(name) || residentNow.has(name)) continue;
    if (!toHome && TOWN_MODELS.has(name)) continue;
    if (sharesAny(collect(asset.scene), keep)) continue;   // the next scene is built from it
    if (forgetModel(name, keep)) out.push(name);
  }
  return out;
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
