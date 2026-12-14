// Arianna's look (docs/WARDROBE.md): her outfit colours and the things she wears, applied to any
// Arianna actor. Places get it for free: src/game/cast.ts makeArianna() calls wearSavedLook().
//
// Outfit colours: her model is one skinned mesh whose colours live in the vertex colours (base colour
// x a soft, slightly warm ambient occlusion: blender/people/heroes rigkit.shade). Each clothing
// vertex is matched to the base colour it was painted with (exact up to the AO factor), and recoloured
// as new base x the same AO, on her own copy of the colour attribute (the geometry is otherwise
// shared). Accessories come from models/wardrobe_items.glb, modelled in her model space, and hang
// from her sockets (socket_head, socket_back, socket_hand_R) with the socket's inverse rest matrix.
import * as THREE from 'three';
import { loadJson, loadModel } from '../core/models';
import { save } from '../core/save';
import type { Actor } from './actor';

export interface Look { outfit: string; head: string; extra: string }
export type Part = 'top' | 'denim' | 'cuff' | 'stitch' | 'shoe' | 'cream' | 'gold';
const PARTS: Part[] = ['top', 'denim', 'cuff', 'stitch', 'shoe', 'cream', 'gold'];

/** Her model's painted base colours (sRGB, blender/people/heroes/arianna.py COL). */
const BASE: Record<Part, string> = {
  top: '#FF8666', denim: '#70769C', cuff: '#ACACC9', stitch: '#8E98B0', shoe: '#C75345', cream: '#FFEDC3', gold: '#FFD16B',
};
/** rigkit.shade: AO k darkens each channel as k ** WARM[c]. */
const WARM = [0.88, 1, 1.12];

export interface Outfit { id: string; label: string; stars: number; colours: Record<Part, string> }

/** Eight colour sets; the first is how she was drawn. Light colours stay a little under white (tone mapping). */
export const OUTFITS: Outfit[] = [
  { id: 'original', label: 'Coral and denim', stars: 0, colours: { ...BASE } },
  { id: 'christmas', label: 'Christmas', stars: 0, colours: { top: '#F0453F', denim: '#3E9A57', cuff: '#F4F1EA', stitch: '#F4F1EA', shoe: '#E0443C', cream: '#F7F3EA', gold: '#FFD16B' } },
  { id: 'bubblegum', label: 'Bubblegum', stars: 0, colours: { top: '#FF9CC9', denim: '#A47EE0', cuff: '#F2D9FF', stitch: '#E2C9FF', shoe: '#FF6FA8', cream: '#FFF0F7', gold: '#FFE07A' } },
  { id: 'sunshine', label: 'Sunshine', stars: 4, colours: { top: '#FFDB4D', denim: '#5A9BEA', cuff: '#D3E8FF', stitch: '#BFD8F5', shoe: '#FF8A40', cream: '#FFF4DC', gold: '#FFFFFF' } },
  { id: 'mint', label: 'Mint', stars: 14, colours: { top: '#A6EDCF', denim: '#38ADA0', cuff: '#E2FFF4', stitch: '#C4F2E2', shoe: '#FF9F8C', cream: '#FFFFF4', gold: '#FFD16B' } },
  { id: 'sailor', label: 'Sailor', stars: 26, colours: { top: '#F6F4EE', denim: '#34478F', cuff: '#F6F4EE', stitch: '#E9EEF8', shoe: '#E5484A', cream: '#F6F4EE', gold: '#FFD16B' } },
  { id: 'strawberry', label: 'Strawberry', stars: 38, colours: { top: '#FFF0DC', denim: '#E8475E', cuff: '#FFC9D3', stitch: '#FFD5DD', shoe: '#58BB62', cream: '#FFFFFF', gold: '#FFE07A' } },
  { id: 'galaxy', label: 'Starry night', stars: 50, colours: { top: '#8F6EDC', denim: '#2F2C62', cuff: '#BDA6EC', stitch: '#9E8DE6', shoe: '#5C4CB8', cream: '#F2EEFF', gold: '#FFE36B' } },
];

export interface WardrobeItem { id: string; node: string; tab: 'head' | 'extra'; socket: string; stars: number; label: string; icon: string }
interface ItemsJson { items: WardrobeItem[] }

export const DEFAULT_LOOK: Look = { outfit: 'original', head: 'none', extra: 'none' };

/** The look saved in the game (ids are checked when worn: unknown ones are left off). */
export const savedLook = (): Look => ({ outfit: save.look.outfit, head: save.look.head, extra: save.look.extra });

// ------------------------------------------------------------------ when things are hidden
/** Head things come off for lying down (they would sink into the pillow or the mat). */
const HIDE_HEAD = new Set(['sleep', 'breakfall_back', 'roll_forward', 'shrimp', 'bridge', 'technical_standup']);
/** Back things come off when her back is against something (a seat, the bed, the floor). */
const HIDE_BACK = new Set(['sleep', 'sit', 'drive', 'hand_up', 'read_sit', 'swing_sit', 'slide_sit', 'seiza', 'breakfall_back',
  'roll_forward', 'shrimp', 'bridge', 'technical_standup', 'belt_receive']);
/** The wand is out only while her hands are free: walking about at home and in the dress-up view. */
const WAND_CLIPS = new Set(['idle', 'walk', 'run', 'look_around', 'cheer', 'wave', 'jump']);
let wandAllowed = false;
/** Whether the star wand may show now (the home sets this every frame; elsewhere it stays off). */
export function setWandAllowed(on: boolean) {
  wandAllowed = on;
}

// ------------------------------------------------------------------ outfit colours
const lin = (hex: string) => {
  const c = new THREE.Color(hex);   // three keeps colours linear (sRGB input converted)
  return [c.r, c.g, c.b];
};
const BASE_LIN = PARTS.map((p) => lin(BASE[p]));

interface Classes { part: Int8Array; k: Float32Array }
const classCache = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, Classes>();

/** Which painted part each vertex is (or -1) and its AO factor; once per source colour attribute. */
function classify(geo: THREE.BufferGeometry, col: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Classes {
  let c = classCache.get(col);
  if (c) return c;
  const n = col.count;
  c = { part: new Int8Array(n).fill(-1), k: new Float32Array(n) };
  const pos = geo.getAttribute('position');
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const low = bb.min.y + (bb.max.y - bb.min.y) * 0.2;   // the shoes (cream soles and straps)
  for (let i = 0; i < n; i++) {
    const r = col.getX(i), g = col.getY(i), b = col.getZ(i);
    let best = -1, bestErr = 0.012;
    for (let p = 0; p < PARTS.length; p++) {
      const B = BASE_LIN[p];
      const k = Math.min(1.6, Math.max(0.3, g / B[1]));
      const err = Math.abs(B[0] * k ** WARM[0] - r) + Math.abs(B[1] * k - g) + Math.abs(B[2] * k ** WARM[2] - b);
      if (err < bestErr) { bestErr = err; best = p; }
    }
    if (best >= 0 && PARTS[best] === 'cream' && pos.getY(i) > low) best = -1;   // cream elsewhere is not clothing
    c.part[i] = best;
    c.k[i] = best >= 0 ? Math.min(1.6, Math.max(0.3, g / BASE_LIN[best][1])) : 1;
  }
  classCache.set(col, c);
  return c;
}

/** Her own copy of the geometry with its own colour attribute (everything else stays shared). */
/** Each recoloured mesh's original colour attribute (kept out of userData: models get cloned and JSON-copied). */
const srcColours = new WeakMap<THREE.Object3D, THREE.BufferAttribute | THREE.InterleavedBufferAttribute>();

function ownColours(mesh: THREE.Mesh): { src: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; dst: THREE.BufferAttribute } | null {
  const geo = mesh.geometry;
  if (!srcColours.has(mesh)) {
    const src = geo.getAttribute('color');
    if (!src) return null;
    const g = new THREE.BufferGeometry();
    g.setIndex(geo.index);
    for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name, name === 'color' ? cloneAttr(a) : a);
    for (const gr of geo.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.morphAttributes = geo.morphAttributes;
    g.morphTargetsRelative = geo.morphTargetsRelative;
    g.setDrawRange(geo.drawRange.start, geo.drawRange.count);
    if (geo.boundingBox) g.boundingBox = geo.boundingBox.clone();
    if (geo.boundingSphere) g.boundingSphere = geo.boundingSphere.clone();
    g.name = geo.name;
    mesh.geometry = g;
    srcColours.set(mesh, src);
  }
  return { src: srcColours.get(mesh)!, dst: mesh.geometry.getAttribute('color') as THREE.BufferAttribute };
}

function cloneAttr(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  const n = a.count, size = a.itemSize;
  const out = new THREE.BufferAttribute(new Float32Array(n * size), size);
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) out.setComponent(i, k, a.getComponent(i, k));
  return out;
}

/** Recolour her clothes to an outfit (the original set puts the painted colours back exactly). */
function paintOutfit(model: THREE.Object3D, outfit: Outfit) {
  const target = PARTS.map((p) => lin(outfit.colours[p]));
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh || !m.geometry.getAttribute('color')) return;
    const own = ownColours(m);
    if (!own) return;
    const cls = classify(m.geometry, own.src);
    const { src, dst } = own;
    for (let i = 0; i < src.count; i++) {
      const p = cls.part[i];
      if (p < 0 || outfit.id === 'original') {
        dst.setXYZ(i, src.getX(i), src.getY(i), src.getZ(i));
        continue;
      }
      const k = cls.k[i], N = target[p];
      dst.setXYZ(i, N[0] * k ** WARM[0], N[1] * k, N[2] * k ** WARM[2]);
    }
    dst.needsUpdate = true;
  });
}

// ------------------------------------------------------------------ accessories
interface Kit { items: WardrobeItem[]; nodes: Map<string, THREE.Object3D>; sockets: Map<string, THREE.Matrix4> }
let kitPromise: Promise<Kit | null> | null = null;

/** The accessories model, its list, and her sockets' rest matrices (relative to her model root). */
export function wardrobeKit(): Promise<Kit | null> {
  kitPromise ??= (async () => {
    const [asset, json, girl] = await Promise.all([loadModel('wardrobe_items'), loadJson<ItemsJson>('wardrobe_items.json'), loadModel('arianna')]);
    if (!asset || !json || !girl) return null;
    asset.scene.updateMatrixWorld(true);
    girl.scene.updateMatrixWorld(true);
    const nodes = new Map<string, THREE.Object3D>();
    for (const it of json.items) {
      const n = asset.scene.getObjectByName(it.node);
      if (n) nodes.set(it.id, n);
      else console.warn(`[art] wardrobe_items.glb has no ${it.node}`);
    }
    const sockets = new Map<string, THREE.Matrix4>();
    const rootInv = girl.scene.matrixWorld.clone().invert();
    for (const s of ['socket_head', 'socket_back', 'socket_hand_R', 'socket_hand_L']) {
      const o = girl.scene.getObjectByName(s);
      if (o) sockets.set(s, rootInv.clone().multiply(o.matrixWorld));
    }
    return { items: json.items.filter((i) => nodes.has(i.id)), nodes, sockets };
  })();
  return kitPromise;
}

/** The Arianna dressed last (the one on screen), for the tests. */
let lastDressed: Actor | null = null;
export const dressedLast = () => lastDressed;

/** Head items are drawn a little bigger than modelled, so they read from the game camera (the wardrobe close-up
 *  looks the same through it). Small ones (bow, ears, tiara, flowers) grow more than the big hats. */
const HEAD_SCALE: Record<string, number> = {
  head_bow: 1.4, head_cat_ears: 1.35, head_tiara: 1.4, head_flowers: 1.3, head_antlers: 1.2, head_santa: 1.15, head_sun_hat: 1.15, head_cap: 1.15,
};

/** Scale a head item by `k` about the middle of its underside, so it grows up and out and never down over her
 *  forehead or into her hair (scaling about its origin, the socket, pushed the brims down onto her eyes). */
function growHeadItem(o: THREE.Object3D, node: THREE.Object3D, k: number) {
  const inv = node.matrixWorld.clone().invert();
  const box = new THREE.Box3().setFromObject(node).applyMatrix4(inv);
  const pivot = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
  // the item's local frame: world = position + quaternion * (scale * local)
  const shift = pivot.multiplyScalar(1 - k).multiply(o.scale).applyQuaternion(o.quaternion);
  o.position.add(shift);
  o.scale.multiplyScalar(k);
}

interface Worn { head: THREE.Object3D | null; back: THREE.Object3D | null; wand: THREE.Object3D | null; look: Look; patched: boolean }
const worn = new WeakMap<THREE.Object3D, Worn>();

/** Dress an Arianna actor in a look. Safe on a placeholder figure (nothing happens) and when called again. */
export async function wearLook(actor: Actor, look: Look) {
  const model = actor.model;
  const kit = await wardrobeKit();
  const isReal = !!model.getObjectByName('socket_head');
  if (!isReal) return;
  const outfit = OUTFITS.find((o) => o.id === look.outfit) ?? OUTFITS[0];
  paintOutfit(model, outfit);
  let w = worn.get(model);
  if (!w) {
    w = { head: null, back: null, wand: null, look, patched: false };
    worn.set(model, w);
  }
  for (const k of ['head', 'back', 'wand'] as const) {
    w[k]?.removeFromParent();
    w[k] = null;
  }
  w.look = { ...look };
  lastDressed = actor;
  if (kit) {
    for (const id of [look.head, look.extra]) {
      const it = kit.items.find((i) => i.id === id);
      const node = it && kit.nodes.get(it.id);
      const socket = it && model.getObjectByName(it.socket);
      const rest = it && kit.sockets.get(it.socket);
      if (!it || !node || !socket || !rest) continue;
      const o = node.clone();
      o.name = 'look_' + it.id;
      // modelled in her model space: undo the socket's rest placement
      node.updateWorldMatrix(true, false);
      o.matrix.copy(rest.clone().invert().multiply(node.matrixWorld));
      o.matrix.decompose(o.position, o.quaternion, o.scale);
      if (it.socket === 'socket_head') growHeadItem(o, node, HEAD_SCALE[it.id] ?? 1.15);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
      });
      socket.add(o);
      if (it.socket === 'socket_head') w.head = o;
      else if (it.socket === 'socket_hand_R' || it.socket === 'socket_hand_L') w.wand = o;
      else w.back = o;
    }
  }
  if (!w.patched) {
    // after each animation step, show or hide what she wears for the clip she is in
    w.patched = true;
    const update = actor.update.bind(actor);
    actor.update = (dt: number) => {
      update(dt);
      refreshShown(actor);
    };
  }
  refreshShown(actor);
}

/** Show or hide her accessories for the clip she is playing now. */
export function refreshShown(actor: Actor) {
  const w = worn.get(actor.model);
  if (!w) return;
  const clip = actor.current;
  if (w.head) w.head.visible = !HIDE_HEAD.has(clip);
  if (w.back) w.back.visible = !HIDE_BACK.has(clip);
  if (w.wand) w.wand.visible = wandAllowed && WAND_CLIPS.has(clip);
}

/** What an actor is wearing (null: never dressed). */
export function lookOf(actor: Actor): Look | null {
  const w = worn.get(actor.model);
  return w ? { ...w.look } : null;
}

/** Which accessories show right now (tests). */
export function shownOf(actor: Actor) {
  const w = worn.get(actor.model);
  const vis = (o: THREE.Object3D | null) => (o ? o.visible && !!o.parent : null);
  return { head: vis(w?.head ?? null), back: vis(w?.back ?? null), wand: vis(w?.wand ?? null) };
}

/** Dress her in the saved look (every place that makes Arianna gets this through cast.ts). */
export async function wearSavedLook(actor: Actor) {
  try {
    await wearLook(actor, savedLook());
  } catch (e) {
    console.warn('[art] could not dress Arianna', e);
  }
  return actor;
}

/** Outfit colours for a swatch picture: shirt, dungarees, shoes, trim. */
export const swatchOf = (id: string) => {
  const o = OUTFITS.find((x) => x.id === id) ?? OUTFITS[0];
  return { top: o.colours.top, denim: o.colours.denim, shoe: o.colours.shoe, cuff: o.colours.cuff, gold: o.colours.gold };
};
