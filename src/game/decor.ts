// Her room's decorations (docs/WARDROBE.md, "Room decorations"): five slots (wall, bed cover, rug,
// string lights, a corner friend), each with a few choices that open with her star total (never
// spent). models/room_decor.glb holds every decoration already placed in house coordinates; a choice
// shows its objects, hides the house objects it replaces, tints the duvet or colours the bulbs.
// The choices are saved (save.decor) and put back whenever the home loads. The view is decor-ui.ts.
import * as THREE from 'three';
import { cloneModel, loadJson, loadModel } from '../core/models';
import { save, writeSave } from '../core/save';
import { totalStars } from './stars';
import type { Collider } from './house-data';

export interface DecorChoice {
  id: string;
  label: string;
  icon: string;
  stars: number;
  show: string[];
  hide: string[];
  /** Swatch colour (bed covers). */
  colour?: string;
  /** Tint house meshes: every vertex painted `from` (under its baked shade) becomes `to`. */
  recolour?: { nodes: string[]; from: string; to: string };
  /** Bulb colours for the six glow materials of decor_lights. */
  bulbs?: string[];
}
export interface DecorSlot { id: string; label: string; icon: string; choices: DecorChoice[] }
export interface DecorJson {
  slots: DecorSlot[];
  station: { id: string; pos: [number, number]; yaw: number; radius: number; focus: [number, number, number]; node: string };
  colliders: Collider[];
  always: string[];
  bulb_materials: string[];
}

/** The house's baked shade tints toward plum (blender/places/lib2/palette.py SHADOW_MULT). */
const SHADOW = [0.58, 0.44, 0.56];
const WHITE = [1.0, 0.98, 0.94];

let dataPromise: Promise<{ asset: Awaited<ReturnType<typeof loadModel>>; json: DecorJson | null }> | null = null;
/** The decorations' sidecar (null when the art is missing). */
export async function decorData() {
  dataPromise ??= Promise.all([loadModel('room_decor'), loadJson<DecorJson>('room_decor.json')]).then(([asset, json]) => ({ asset, json }));
  const d = await dataPromise;
  return d.asset && d.json ? { asset: d.asset, json: d.json } : null;
}

export const isOpen = (c: { stars: number }, stars = totalStars()) => stars >= c.stars;
/** The saved choice of a slot (the first choice, "plain", when none or unknown). */
export const chosen = (slot: DecorSlot) => slot.choices.find((c) => c.id === save.decor.choices[slot.id]) ?? slot.choices[0];

export class RoomDecor {
  readonly root: THREE.Object3D;
  private nodes = new Map<string, THREE.Object3D>();
  private hidden = new Set<THREE.Object3D>();
  private pops: { o: THREE.Object3D; base: THREE.Vector3; t: number }[] = [];
  private bulbMats: THREE.MeshStandardMaterial[] = [];
  private tintSrc = new Map<THREE.Mesh, THREE.BufferAttribute | THREE.InterleavedBufferAttribute>();
  private time = 0;
  /** Per source colour attribute: each vertex's share of the cover colour and its baked shade. */
  private solved = new Map<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, { w: Float32Array; a: Float32Array }>();

  private constructor(readonly json: DecorJson, model: THREE.Object3D, private house: THREE.Object3D) {
    this.root = model;
    this.root.name = 'room_decor';
    // only the objects the sidecar names (a multi-material object's parts are named decor_x_1, _2...)
    const named = new Set([...json.always, ...json.slots.flatMap((s) => s.choices.flatMap((c) => c.show))]);
    model.traverse((o) => {
      if (named.has(o.name) && !this.nodes.has(o.name)) this.nodes.set(o.name, o);
    });
    for (const n of this.nodes.values()) n.visible = json.always.includes(n.name);
    // each slot of bulbs gets its own material (they are coloured per choice and twinkle in turn)
    const lights = this.nodes.get('decor_lights');
    const byName = new Map<string, THREE.MeshStandardMaterial>();
    lights?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!json.bulb_materials.includes(mat.name)) return;
      let own = byName.get(mat.name);
      if (!own) {
        own = mat.clone();
        own.vertexColors = false;
        byName.set(mat.name, own);
      }
      m.material = own;
    });
    this.bulbMats = json.bulb_materials.map((n) => byName.get(n)).filter((m): m is THREE.MeshStandardMaterial => !!m);
  }

  /** Load the decorations into the scene and put the saved choices up; null when the art is missing. */
  static async load(scene: THREE.Scene, house: THREE.Object3D): Promise<RoomDecor | null> {
    const d = await decorData();
    if (!d) return null;
    const r = new RoomDecor(d.json, cloneModel(d.asset!), house);
    scene.add(r.root);
    for (const slot of d.json.slots) r.apply(slot, chosen(slot), false);
    return r;
  }

  get slots() {
    return this.json.slots;
  }

  node(name: string) {
    return this.nodes.get(name) ?? null;
  }

  /** Put a choice up in its slot (pop = a little bounce on what changed). */
  apply(slot: DecorSlot, choice: DecorChoice, pop = true) {
    // everything of the slot's other choices away first, the house's own things back
    for (const c of slot.choices) {
      for (const n of c.show) { const o = this.nodes.get(n); if (o && !this.json.always.includes(n)) o.visible = false; }
      for (const n of c.hide) { const o = this.house.getObjectByName(n); if (o) { this.hidden.delete(o); o.visible = true; } }
    }
    for (const n of choice.show) {
      const o = this.nodes.get(n);
      if (!o) continue;
      o.visible = true;
      if (pop) this.pop(o);
    }
    for (const n of choice.hide) {
      const o = this.house.getObjectByName(n);
      if (o) { o.visible = false; this.hidden.add(o); }
    }
    if (choice.bulbs) this.colourBulbs(choice.bulbs);
    // the duvet tint: any recolour of this slot is undone, then this one painted
    const nodes = new Set(slot.choices.flatMap((c) => c.recolour?.nodes ?? []));
    for (const n of nodes) {
      const o = this.house.getObjectByName(n);
      if (!o) continue;
      this.tint(o, choice.recolour && choice.recolour.nodes.includes(n) ? choice.recolour : null);
      if (pop && o.visible) this.pop(o);
    }
  }

  /** Choose and save. */
  choose(slot: DecorSlot, choice: DecorChoice) {
    if (!isOpen(choice)) return false;
    save.decor.choices[slot.id] = choice.id;
    writeSave();
    this.apply(slot, choice);
    return true;
  }

  private colourBulbs(cols: string[]) {
    this.bulbMats.forEach((m, i) => {
      const c = cols[i % cols.length];
      m.color.set(c);
      m.emissive.set(c);
    });
  }

  /** Recolour a house mesh's vertex colours (null puts the painted colours back). */
  private tint(o: THREE.Object3D, rc: { from: string; to: string } | null) {
    const from = rgb(rc?.from ?? '#000000'), to = rgb(rc?.to ?? '#000000');
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      if (!m.isMesh) return;
      const geo = m.geometry;
      let src = this.tintSrc.get(m);
      if (!src) {
        const col = geo.getAttribute('color');
        if (!col) return;
        src = col;
        this.tintSrc.set(m, col);
        // her own geometry copy with its own colour attribute (the house model's is shared)
        const g = geo.clone();
        m.geometry = g;
      }
      const dst = m.geometry.getAttribute('color') as THREE.BufferAttribute;
      let solved = rc ? this.solved.get(src) : undefined;
      if (rc && !solved) {
        solved = { w: new Float32Array(src.count), a: new Float32Array(src.count) };
        for (let i = 0; i < src.count; i++) {
          const r = solveTint([src.getX(i), src.getY(i), src.getZ(i)], from);
          solved.w[i] = r.w;
          solved.a[i] = r.a;
        }
        this.solved.set(src, solved);
      }
      for (let i = 0; i < src.count; i++) {
        if (!rc || !solved) { dst.setXYZ(i, src.getX(i), src.getY(i), src.getZ(i)); continue; }
        const w = solved.w[i], a = solved.a[i];
        const sh = SHADOW.map((s) => 1 + (s - 1) * a);
        dst.setXYZ(i, ...([0, 1, 2].map((k) => sh[k] * (WHITE[k] + (to[k] - WHITE[k]) * w)) as [number, number, number]));
      }
      dst.needsUpdate = true;
    });
  }

  private pop(o: THREE.Object3D) {
    const had = this.pops.find((p) => p.o === o);
    if (had) { had.t = 0; return; }
    this.pops.push({ o, base: o.scale.clone(), t: 0 });
  }

  /** Every frame: pops, twinkling bulbs, and the replaced house things kept hidden. */
  update(dt: number) {
    this.time += dt;
    for (const p of this.pops) {
      p.t += dt;
      const k = Math.min(1, p.t / 0.4);
      const s = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.12 * (1 - k * 0.5) - (k < 0.2 ? 0.1 * (1 - k / 0.2) : 0) : 1;
      p.o.scale.copy(p.base).multiplyScalar(s);
    }
    this.pops = this.pops.filter((p) => p.t < 0.4);
    this.bulbMats.forEach((m, i) => (m.emissiveIntensity = 1.6 + 0.9 * Math.max(0, Math.sin(this.time * 2.2 + i * 1.05))));
    for (const o of this.hidden) o.visible = false;
  }

  /** What is up now, for the tests: slot -> choice, and which of its objects are visible. */
  describe() {
    return this.json.slots.map((s) => {
      const c = chosen(s);
      return {
        slot: s.id, choice: c.id,
        shown: c.show.map((n) => allVisible(this.nodes.get(n))),
        hidden: c.hide.map((n) => this.house.getObjectByName(n)?.visible === false),
        tinted: c.recolour ? c.recolour.nodes.every((n) => hasTint(this.house.getObjectByName(n), this.tintSrc)) : null,
      };
    });
  }
}

/** The object and everything in it shows (and it is in the scene). */
function allVisible(o: THREE.Object3D | undefined) {
  if (!o) return false;
  let ok = true;
  o.traverse((x) => { if (!x.visible) ok = false; });
  for (let p = o.parent; p; p = p.parent) if (!p.visible) ok = false;
  return ok;
}

function hasTint(o: THREE.Object3D | undefined, map: Map<THREE.Mesh, unknown>) {
  let any = false;
  o?.traverse((x) => { if (map.has(x as THREE.Mesh)) any = true; });
  return any;
}

const rgb = (hex: string) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

/**
 * A house vertex colour is shade(a) x mix(white, base, w): `a` its baked shade (0..1), `w` how much
 * of the base colour it has (white dots are 0, the cover 1, folds in between). Found by a small search.
 */
function solveTint(c: number[], base: number[]) {
  let best = { w: 0, a: 0, e: Infinity };
  for (let wi = 0; wi <= 20; wi++) {
    const w = wi / 20;
    const m = [0, 1, 2].map((k) => WHITE[k] + (base[k] - WHITE[k]) * w);
    for (let ai = 0; ai <= 20; ai++) {
      const a = ai / 20;
      let e = 0;
      for (let k = 0; k < 3; k++) e += Math.abs(m[k] * (1 + (SHADOW[k] - 1) * a) - c[k]);
      if (e < best.e) best = { w, a, e };
    }
  }
  return best;
}
