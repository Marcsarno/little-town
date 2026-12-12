// Things that stand between the camera and Arianna (the end of a wall at a T junction, a wardrobe,
// a palm's leaves) fade out while they are in the way, and come back when she moves on.
// Each house object gets a box once; every frame a few camera-to-target segments are tested.
// In a station close-up (closeUp) everything in front of the work is hidden outright: whatever a
// ray through the play rect meets before it reaches the work (walls, door frames, big furniture),
// except the furniture the work stands on.
import * as THREE from 'three';
import { damp } from '../core/tween';
import { setOpacity } from './stations/kit';

const FADED = 0.22;
const SKIP = /^(station_|ph_|floor_(?!lamp)|ground|house_base|rug|cut_|front_path|patio$|doormat|hall_runner|bath_mat|bath_rug|stepping|parking|car_spot|front_door_arrow)/;

interface Item { o: THREE.Object3D; box: THREE.Box3; alpha: number; want: number }

/** A close-up: the camera, the screen rays to test (unit directions), and the working area. */
export interface CloseUp {
  cam: THREE.Vector3;
  /** Camera forward (unit). */
  forward: THREE.Vector3;
  /** Rays from the camera through the play rect and to every work point (unit directions). */
  rays: THREE.Vector3[];
  /** The working area's points: furniture holding one of them is never hidden. */
  work: THREE.Vector3[];
}

export class Occluders {
  private items: Item[] = [];
  private ray = new THREE.Ray();
  private hitP = new THREE.Vector3();
  /** Names of the objects faded right now (for tests and reports). */
  faded: string[] = [];

  constructor(house: THREE.Object3D) {
    let root = house;
    while (root.children.length === 1 && root.children[0].children.length) root = root.children[0];
    root.updateMatrixWorld(true);
    for (const o of root.children) {
      if (SKIP.test(o.name) || !o.visible) continue;
      if (o.name.startsWith('st_') && !/^st_[a-z]+_tree$/.test(o.name)) continue;   // moving station parts stay solid
      const box = new THREE.Box3().setFromObject(o);
      if (box.isEmpty() || box.max.y < 0.7) continue;                 // low things never hide her
      const size = box.getSize(new THREE.Vector3());
      if (size.x > 20 || size.z > 20) continue;                         // the ground, the whole house
      box.expandByScalar(0.02);
      this.items.push({ o, box, alpha: 1, want: 1 });
    }
  }

  /**
   * Fade whatever crosses the segments from the camera to each target point. The last `keep` metres
   * before a target are ignored (so the furniture she is working at stays solid).
   */
  update(dt: number, cam: THREE.Vector3, targets: { p: THREE.Vector3; keep: number }[], close: CloseUp | null = null) {
    for (const it of this.items) it.want = 1;
    if (close) this.hideInFront(close);
    for (const { p: t, keep } of targets) {
      const dir = t.clone().sub(cam);
      const len = dir.length() - keep;
      if (len <= 0) continue;
      this.ray.set(cam, dir.normalize());
      for (const it of this.items) {
        if (it.want < 1) continue;
        if (keep > 0.2 && it.box.containsPoint(t)) continue;   // the thing she works at
        const p = this.ray.intersectBox(it.box, this.hitP);
        if (p && p.distanceTo(cam) < len) it.want = FADED;
      }
    }
    const k = damp(10, dt);
    this.faded = [];
    for (const it of this.items) {
      if (it.want < 1) this.faded.push(it.o.name);
      if (Math.abs(it.alpha - it.want) < 0.005) continue;
      it.alpha += (it.want - it.alpha) * k;
      if (Math.abs(it.alpha - it.want) < 0.01) it.alpha = it.want;
      setOpacity(it.o, it.alpha);
      // hidden outright (no shadow, no stray edges) once it has faded away
      it.o.visible = it.alpha > 0.02;
    }
  }

  /**
   * Hide (want 0) every item a close-up ray meets nearer the camera than the work, measured along
   * the floor (so the far wall at the top of the picture stays: it is behind the work, not in front).
   */
  private hideInFront(c: CloseUp) {
    let near = Infinity;
    const tmp = new THREE.Vector3();
    const fh = new THREE.Vector3(c.forward.x, 0, c.forward.z);
    if (fh.lengthSq() < 1e-6) return;
    fh.normalize();
    for (const p of c.work) near = Math.min(near, tmp.copy(p).sub(c.cam).dot(fh));
    near -= 0.08;
    if (!(near > 0)) return;
    for (const it of this.items) {
      if (c.work.some((p) => it.box.containsPoint(p))) continue;   // the furniture the work is on
      for (const d of c.rays) {
        this.ray.set(c.cam, d);
        const p = this.ray.intersectBox(it.box, this.hitP);
        if (p && p.sub(c.cam).dot(fh) < near) {
          it.want = 0;
          break;
        }
      }
    }
  }

  /** Names of the items hidden right now (a close-up's foreground). */
  get hidden() {
    return this.items.filter((it) => !it.o.visible).map((it) => it.o.name);
  }
}
