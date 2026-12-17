// The keepsake shelf (docs/QUESTS.md 2): the white cubby shelf in her bedroom (house `squishy_shelf`, its
// 24 cubbies are the empties `squishy_slot_00..23`). Each quest's keepsake has its own cubby
// (defs.ts KEEPSAKE_SLOT); a keepsake wobbles and squeaks when tapped. The shelf is how she sees which
// quests she has done.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import type { ModelAsset } from '../../core/models';
import { KEEPSAKE_SLOT } from './defs';
import { makeProp } from './props';

const MIN_BOX = 64;
/** What fits in a cubby (m): its opening less a little room. */
const CUBBY = { w: 0.16, h: 0.2 };
/** The second shelf: its back against the bedroom's west wall (x), its middle at z (clear of the desk). */
const SHELF2 = { wallX: -7.93, z: -4.72 };   // px: a keepsake's touch box (the cubbies are small from the room camera)

interface Item { id: string; o: THREE.Object3D; base: THREE.Vector3; wob: number; pop: number }

export class KeepsakeShelf {
  readonly group = new THREE.Group();
  readonly items: Item[] = [];
  /** World point of each cubby's floor (front middle), by slot number; empty on the grey-box house. */
  private slots = new Map<number, THREE.Vector3>();

  constructor(house: THREE.Object3D, scene: THREE.Scene) {
    this.group.name = 'keepsakes';
    scene.add(this.group);
    house.updateMatrixWorld(true);
    for (let i = 0; i < 24; i++) {
      const e = house.getObjectByName(`squishy_slot_${String(i).padStart(2, '0')}`);
      if (e) this.slots.set(i, e.getWorldPosition(new THREE.Vector3()));
    }
    // the room camera looks down on the shelf, so a keepsake deep in its cubby hides under the board above:
    // each one sits right at the cubby's open front, leaning out a little (the shelf stands on the north wall)
    const shelf = house.getObjectByName('squishy_shelf');
    if (shelf && this.slots.size) {
      const front = new THREE.Box3().setFromObject(shelf).max.z;
      for (const p of this.slots.values()) p.z = Math.max(p.z, front - 0.035);
      this.second(shelf);
    }
  }

  /**
   * Quests 11 to 20 (docs/QUESTS.md): a second cubby shelf beside the first, the same model placed in code. The
   * north wall has no room left beside it (the bed), so it stands in the corner on the west wall, facing the room
   * (+X); its cubbies are slots 24..47 (slot n of the first shelf + 24).
   */
  private second(shelf: THREE.Object3D) {
    const box1 = new THREE.Box3().setFromObject(shelf);
    const c1 = box1.getCenter(new THREE.Vector3());
    const depth = box1.max.z - box1.min.z;
    // turn a quarter (front +Z to +X) about the first shelf's middle, then move it to the west wall
    const turn = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    const g = new THREE.Matrix4().makeTranslation(SHELF2.wallX + depth / 2, 0, SHELF2.z)
      .multiply(turn).multiply(new THREE.Matrix4().makeTranslation(-c1.x, 0, -c1.z));
    const two = shelf.clone(true);
    two.name = 'squishy_shelf_2';
    two.matrixAutoUpdate = false;
    two.matrix.copy(g).multiply(shelf.matrixWorld);
    two.matrix.decompose(two.position, two.quaternion, two.scale);
    two.matrixAutoUpdate = true;
    this.group.add(two);
    two.updateMatrixWorld(true);
    const front = new THREE.Box3().setFromObject(two).max.x;
    for (const [n, p] of [...this.slots]) {
      if (n >= 24) continue;
      const q = p.clone().applyMatrix4(g);
      q.x = Math.max(q.x, front - 0.035);
      this.slots.set(n + 24, q);
    }
  }

  get ok() {
    return this.slots.size > 0;
  }

  /** Where a keepsake sits (null: no shelf). */
  slotOf(id: string) {
    const n = KEEPSAKE_SLOT[id];
    const p = n === undefined ? null : this.slots.get(n);
    return p ? p.clone() : null;
  }

  /** Put every keepsake in the save on the shelf (the ones not there yet). */
  fill(asset: ModelAsset | null) {
    for (const id of save.quests.keepsakes) if (!this.items.some((i) => i.id === id)) this.add(id, asset, false);
  }

  /** Put one keepsake in its cubby (pop: with a little bounce). */
  add(id: string, asset: ModelAsset | null, pop = true) {
    const at = this.slotOf(id);
    if (!at) return null;
    const o = makeProp(asset, id, true);
    // bigger than life, so it reads from the room camera; facing the room (south, +Z); but never taller or
    // wider than its cubby (0.17 m wide, 0.22 m tall: a tall one like the sock puppet is scaled to fit)
    const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    o.scale.multiplyScalar(Math.min(1.45, CUBBY.h / Math.max(1e-3, size.y), CUBBY.w / Math.max(1e-3, size.x)));
    o.position.copy(at);
    if ((KEEPSAKE_SLOT[id] ?? 0) >= 24) o.rotation.y = Math.PI / 2;   // the second shelf faces the room (+X)
    this.group.add(o);
    const it: Item = { id, o, base: o.scale.clone(), wob: 0, pop: pop ? 1 : 0 };
    this.items.push(it);
    return it;
  }

  /** A keepsake's touch box on screen (column px, at least 64 px). */
  box(it: Item, cam: THREE.Camera, w: number, h: number) {
    const b = new THREE.Box3().setFromObject(it.o);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(cam);
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const bw = Math.max(MIN_BOX, x1 - x0), bh = Math.max(MIN_BOX, y1 - y0);
    return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, name: it.id };
  }

  /** A tap at column px: the nearest keepsake whose box holds it wobbles. True if one did. */
  tap(x: number, y: number, cam: THREE.Camera, w: number, h: number) {
    let best: Item | null = null, bd = Infinity;
    for (const it of this.items) {
      const b = this.box(it, cam, w, h);
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      const d = Math.hypot(x - (b.x + b.w / 2), y - (b.y + b.h / 2));
      if (d < bd) { bd = d; best = it; }
    }
    if (!best) return false;
    this.poke(best);
    return true;
  }

  poke(it: Item) {
    it.wob = 1;
    audio.squeak(1.1 + Math.random() * 0.3);
    audio.pop(1.6, 0.12);
  }

  update(dt: number) {
    for (const it of this.items) {
      if (it.pop > 0) {
        it.pop = Math.max(0, it.pop - dt / 0.6);
        const k = 1 - it.pop;
        it.o.scale.copy(it.base).multiplyScalar(Math.max(0.01, 1 + Math.sin(k * Math.PI) * 0.35 - (1 - k) * 0.6 * (1 - k)));
      }
      if (it.wob > 0) {
        it.wob = Math.max(0, it.wob - dt / 0.7);
        const t = (1 - it.wob) * 14;
        it.o.rotation.z = Math.sin(t) * 0.35 * it.wob;
        it.o.scale.set(it.base.x * (1 + 0.12 * it.wob * Math.sin(t * 1.3)), it.base.y * (1 - 0.1 * it.wob * Math.sin(t * 1.3)), it.base.z);
      } else if (it.pop === 0) it.o.rotation.z = 0;
    }
  }

  /** For the tests: each keepsake, its cubby and whether it is wobbling. */
  describe(cam: THREE.Camera, w: number, h: number) {
    return this.items.map((it) => {
      const sz = new THREE.Box3().setFromObject(it.o).getSize(new THREE.Vector3());
      return { id: it.id, slot: KEEPSAKE_SLOT[it.id], wobbling: it.wob > 0, box: this.box(it, cam, w, h), size: { w: +sz.x.toFixed(3), h: +sz.y.toFixed(3) } };
    });
  }
}
