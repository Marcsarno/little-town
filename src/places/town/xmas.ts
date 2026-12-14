// Christmas in the driving town (docs/places/town.md, "Christmas"): deliver presents. Once a game day a
// sleigh-red sack with three presents can be picked up at a small present stand on Main Street (a button shows
// when her kid car is near it). Three places then get a soft glowing ring and a bobbing present at the kerb;
// driving into a ring stops the car gently, a present hops out to the doorstep with sparkles and a "Thank you,
// Arianna!" bubble. After the third a finish card gives +2 stars. A "🎁 1/3" chip in the top band counts them.
// Gentle: no timers, nothing to fail, the town's own "where to?" and the road arrows still work.
// Everything is simple three.js shapes (like park-toys.ts); the day's state is in the town's save slice.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { audio } from '../../core/audio';
import { seeded } from '../../core/rng';
import type { Rect } from '../../core/stage';
import type { World } from '../../game/collision';
import { starTexture, type Fx } from '../../game/fx';
import type { CarRig } from './cars';
import { roadLen, type RoadGraph, type TownData, type XZ } from './data';
import type { CarDriver } from './drive';
import { glowTexture } from './look';
import type { XmasUi } from './xmas-ui';

export interface XmasSave {
  /** The game day this is for (everything but `treeDay` starts again on a new day). */
  day: number;
  state: 'idle' | 'carrying' | 'done';
  /** The three places that get a present today, and the ones already delivered. */
  stops: string[];
  delivered: string[];
  /** The game day the town tree was lit (the Lights game, xmas-tree.ts). */
  treeDay: number;
}

export function readXmas(raw: unknown, day: number): XmasSave {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
  const treeDay = typeof o.treeDay === 'number' && Number.isFinite(o.treeDay) ? o.treeDay : 0;
  if (o.day !== day) return { day, state: 'idle', stops: [], delivered: [], treeDay };
  const stops = strs(o.stops).slice(0, 3), delivered = strs(o.delivered).filter((s) => stops.includes(s));
  const state = o.state === 'carrying' && stops.length === 3 && delivered.length < 3 ? 'carrying' : o.state === 'done' || (o.state === 'carrying' && delivered.length >= 3) ? 'done' : 'idle';
  return { day, state, stops: state === 'idle' ? [] : stops, delivered: state === 'idle' ? [] : delivered, treeDay };
}

/** A place that can get a present: its ring on the kerb and where the present lands. */
export interface Stop { id: string; name: string; ring: XZ; land: XZ }

/** Where the present stand is: on the sidewalk of Main Street, a few metres from the driveway (the first free one). */
const STAND_AT: XZ[] = [[-16, -4.6], [-18, -4.6], [-14, -4.0], [-20, -4.2]];
const PICK_R = 3.4;
const RING_R = 1.6;
const DELIVER_R = 1.35;
const RED = 0xe8505b;
const GOLD = 0xffd34d;

/** Rings and landing spots for every place: on its road's lane, 7 m from its own parking ring toward the middle of town. */
export function buildStops(data: TownData, graph: RoadGraph, world: World): Stop[] {
  const out: Stop[] = [];
  for (const p of data.places) {
    const n = graph.nearest(p.park[0], p.park[1]);
    const r = data.roads[n.ri];
    const L = roadLen(r), dx = (r.b[0] - r.a[0]) / L, dz = (r.b[1] - r.a[1]) / L;
    let nx = -dz, nz = dx;
    if ((p.door[0] - n.x) * nx + (p.door[1] - n.z) * nz < 0) { nx = -nx; nz = -nz; }
    let x = n.x + nx * 1.75, z = n.z + nz * 1.75;
    const toward = (-x * dx - z * dz) >= 0 ? 1 : -1;
    x += dx * toward * 7;
    z += dz * toward * 7;
    const ring = world.nearestFree(x, z);
    const land = world.nearestFree(ring.x + nx * 4.4, ring.z + nz * 4.4);
    out.push({ id: p.id, name: p.name, ring: [ring.x, ring.z], land: [land.x, land.z] });
  }
  return out;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface XmasDeps {
  scene: THREE.Scene;
  data: TownData;
  world: World;
  graph: RoadGraph;
  fx: Fx;
  ui: XmasUi;
  driver: CarDriver;
  car(): CarRig;
  /** The save slice `xmas` (changed in place; `write()` stores it). */
  save: XmasSave;
  write(): void;
  /** Stars for the finish card (the town banks them when she goes into a place). */
  addStars(n: number): void;
  playRect(): Rect;
  width(): number;
  project(x: number, y: number, z: number): { x: number; y: number } | null;
}

type Phase = 'stop' | 'hop' | 'thanks' | 'card';

export class Xmas {
  readonly stops: Stop[];
  readonly stand: { x: number; z: number };
  private root = new THREE.Group();
  private standGroup = new THREE.Group();
  private standGoods = new THREE.Group();
  private standRing: THREE.Group;
  private sack = new THREE.Group();
  private sackPresents: THREE.Object3D[] = [];
  private rings = new Map<string, { g: THREE.Group; marker: THREE.Group; glow: THREE.Sprite; wall: THREE.Mesh; k: number }>();
  private landed = new Map<string, THREE.Object3D>();
  private time = 0;
  private bits: { dispose(): void }[] = [];
  private glowTex = starTexture();
  private geo = new Map<string, THREE.BufferGeometry>();
  private mats = new Map<number, THREE.MeshStandardMaterial>();
  /** The delivery going on: the stop, the phase, the present in the air. */
  private gift: { stop: Stop; phase: Phase; t: number; obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; counted: boolean } | null = null;
  /** The present offer (the big button) is showing. */
  offered = false;
  /** Pictures for tests: how many times things happened this visit. */
  log = { picked: 0, delivered: 0, cards: 0 };

  constructor(private d: XmasDeps) {
    this.bits.push(this.glowTex);
    this.stops = buildStops(d.data, d.graph, d.world);
    const at = STAND_AT.find(([x, z]) => d.world.overlap(x, z, 1.4) === 0) ?? STAND_AT[0];
    const free = d.world.nearestFree(at[0], at[1]);
    this.stand = { x: free.x, z: free.z };
    this.buildStand();
    this.standRing = this.makeRing(PICK_R - 0.25, GOLD, 0.8);
    this.standRing.position.set(this.stand.x, 0, this.stand.z);
    this.root.add(this.standRing);
    this.buildSack();
    d.scene.add(this.root);
    this.restore();
  }

  get save() {
    return this.d.save;
  }

  get state() {
    return this.d.save.state;
  }

  get delivered() {
    return this.d.save.delivered.length;
  }

  /** A delivery or the finish card is going on (the town holds the car). */
  get busy() {
    return this.gift !== null;
  }

  // ------------------------------------------------------------------ pieces (simple shapes)
  private mat(c: number) {
    let m = this.mats.get(c);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 });
      this.mats.set(c, m);
      this.bits.push(m);
    }
    return m;
  }

  private box(w: number, h: number, dd: number, r = 0.03) {
    const k = `b${w}|${h}|${dd}|${r}`;
    let g = this.geo.get(k);
    if (!g) {
      g = new RoundedBoxGeometry(w, h, dd, 2, r);
      this.geo.set(k, g);
      this.bits.push(g);
    }
    return g;
  }

  /** A wrapped present: box, ribbon cross, bow (about `s` m wide). */
  present(s: number, body: number, ribbon: number) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(this.box(s, s * 0.8, s, s * 0.1), this.mat(body));
    b.position.y = s * 0.4;
    const r1 = new THREE.Mesh(this.box(s * 0.2, s * 0.82, s * 1.02, 0.01), this.mat(ribbon));
    r1.position.y = s * 0.4;
    const r2 = new THREE.Mesh(this.box(s * 1.02, s * 0.82, s * 0.2, 0.01), this.mat(ribbon));
    r2.position.y = s * 0.4;
    const bowGeo = this.geo.get('bow' + s) ?? new THREE.SphereGeometry(s * 0.17, 10, 8);
    this.geo.set('bow' + s, bowGeo);
    const l = new THREE.Mesh(bowGeo, this.mat(ribbon)), rr = new THREE.Mesh(bowGeo, this.mat(ribbon));
    l.scale.set(1.2, 0.7, 0.7);
    rr.scale.copy(l.scale);
    l.position.set(-s * 0.14, s * 0.86, 0);
    rr.position.set(s * 0.14, s * 0.86, 0);
    l.rotation.z = 0.5;
    rr.rotation.z = -0.5;
    g.add(b, r1, r2, l, rr);
    return g;
  }

  /** A soft glowing ring on the ground with a see-through wall (like the places' own rings). */
  private makeRing(R: number, color: number, wallOpacity: number) {
    const g = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(R - 0.3, R, 40).rotateX(-Math.PI / 2);
    const wallGeo = new THREE.CylinderGeometry(R, R, 1, 40, 1, true);
    const disc = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }));
    disc.position.y = 0.07;
    const wall = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({ color, alphaMap: glowTexture(), transparent: true, opacity: wallOpacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    wall.position.y = 0.5;
    wall.name = 'wall';
    g.add(disc, wall);
    this.bits.push(ringGeo, wallGeo, disc.material as THREE.Material, wall.material as THREE.Material);
    return g;
  }

  /** The stand: a candy-striped booth with a sack and presents on the counter and a sign on top. */
  private buildStand() {
    const g = this.standGroup;
    const counter = new THREE.Mesh(this.box(1.9, 0.9, 0.8, 0.08), this.mat(RED));
    counter.position.set(0, 0.45, 0.5);
    const top = new THREE.Mesh(this.box(2.1, 0.1, 1.0, 0.04), this.mat(0xfff4e0));
    top.position.set(0, 0.93, 0.5);
    for (const [i, x] of [-0.7, -0.23, 0.23, 0.7].entries()) {
      const st = new THREE.Mesh(this.box(0.22, 0.9, 0.02, 0.005), this.mat(i % 2 ? 0xfff4e0 : 0xfff4e0));
      st.position.set(x, 0.45, 0.91);
      g.add(st);
    }
    // a back panel with a candy-cane trim (the goods on the counter stay in view from the high camera)
    const back = new THREE.Mesh(this.box(2.1, 1.5, 0.1, 0.05), this.mat(RED));
    back.position.set(0, 1.65, -0.15);
    const trim = new THREE.Mesh(this.box(2.3, 0.16, 0.2, 0.06), this.mat(0xfff4e0));
    trim.position.set(0, 2.45, -0.15);
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.5, 8);
    this.bits.push(postGeo);
    for (const x of [-1.0, 1.0]) {
      const p = new THREE.Mesh(postGeo, this.mat(0xfff4e0));
      p.position.set(x, 0.75 + 0.9, -0.15);
      g.add(p);
    }
    g.add(counter, top, back, trim);
    // the goods: three presents and a sack on the counter
    const goods = this.standGoods;
    const cols: [number, number][] = [[0x3f9a60, 0xfff4e0], [0x4db8ff, 0xff7ad9], [0xffc83d, RED]];
    cols.forEach(([b, r], i) => {
      const p = this.present(0.34 + i * 0.03, b, r);
      p.position.set(-0.55 + i * 0.4, 0.98, 0.45 + (i % 2) * 0.12);
      p.rotation.y = 0.3 - i * 0.3;
      goods.add(p);
    });
    const sack = this.makeSackMesh(0.8);
    sack.position.set(0.72, 0.98, 0.4);
    goods.add(sack);
    g.add(goods);
    // the sign over the roof (a picture: a present and "Presents")
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.signTexture(), toneMapped: false, depthWrite: false }));
    sign.scale.set(2.4, 1.2, 1);
    sign.position.set(0, 3.5, 0);
    sign.renderOrder = 2;
    sign.name = 'sign';
    g.add(sign);
    g.position.set(this.stand.x, 0, this.stand.z);
    this.root.add(g);
  }

  private signTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fffaf0';
    g.beginPath();
    g.roundRect(8, 8, 496, 240, 56);
    g.fill();
    g.lineWidth = 14;
    g.strokeStyle = '#e8505b';
    g.stroke();
    g.font = '120px "Apple Color Emoji", "Noto Color Emoji", "Segoe UI Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('\u{1F381}', 112, 136);
    g.font = 'bold 66px ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", Nunito, system-ui, sans-serif';
    g.fillStyle = '#d8404f';
    g.fillText('Presents', 320, 130, 290);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.bits.push(t);
    return t;
  }

  /** The sleigh-red sack with a gold tie (about `h` m tall). */
  private makeSackMesh(h: number) {
    const g = new THREE.Group();
    const bodyGeo = this.geo.get('sack') ?? new THREE.SphereGeometry(0.5, 20, 14);
    this.geo.set('sack', bodyGeo);
    const body = new THREE.Mesh(bodyGeo, this.mat(0xd8303f));
    body.scale.set(1, 1.15, 0.95);
    body.position.y = 0.5 * 1.15;
    const neckGeo = this.geo.get('neck') ?? new THREE.CylinderGeometry(0.2, 0.3, 0.3, 14);
    this.geo.set('neck', neckGeo);
    const neck = new THREE.Mesh(neckGeo, this.mat(0xd8303f));
    neck.position.y = 1.1;
    const tieGeo = this.geo.get('tie') ?? new THREE.TorusGeometry(0.23, 0.045, 8, 18);
    this.geo.set('tie', tieGeo);
    const tie = new THREE.Mesh(tieGeo, this.mat(GOLD));
    tie.rotation.x = Math.PI / 2;
    tie.position.y = 1.0;
    const ruffleGeo = this.geo.get('ruffle') ?? new THREE.CylinderGeometry(0.34, 0.2, 0.18, 14, 1, true);
    this.geo.set('ruffle', ruffleGeo);
    const ruffle = new THREE.Mesh(ruffleGeo, new THREE.MeshStandardMaterial({ color: 0xe8505b, side: THREE.DoubleSide, roughness: 0.6 }));
    this.bits.push(ruffle.material as THREE.Material);
    ruffle.position.y = 1.28;
    g.add(body, neck, tie, ruffle);
    g.scale.setScalar(h / 1.35);
    return g;
  }

  /** The sack she carries on the back of the car, with up to three presents peeking out. */
  private buildSack() {
    const s = this.makeSackMesh(0.72);
    this.sack.add(s);
    const cols: [number, number][] = [[0x3f9a60, 0xfff4e0], [0x4db8ff, 0xff7ad9], [0xffc83d, RED]];
    cols.forEach(([b, r], i) => {
      const p = this.present(0.2, b, r);
      p.position.set(-0.16 + i * 0.16, 0.7, 0.02 + (i === 1 ? -0.04 : 0.02));
      p.rotation.set(0.15 * (1 - i), 0.4 * (i - 1), 0.25 * (1 - i));
      this.sack.add(p);
      this.sackPresents.push(p);
    });
    this.sack.visible = false;
  }

  /** Put the sack on the back of a car (called when the car changes). */
  mount(car: CarRig) {
    car.root.add(this.sack);
    this.sack.position.set(0, 0.05, -car.length * 0.5 - 0.1);
  }

  // ------------------------------------------------------------------ the day
  /** Show what the save says (after loading, a new day, the pick-up). */
  restore() {
    const s = this.d.save;
    this.standGoods.visible = s.state === 'idle';
    this.standRing.visible = s.state === 'idle';
    this.sack.visible = s.state === 'carrying';
    this.sackPresents.forEach((p, i) => (p.visible = i < 3 - s.delivered.length));
    for (const [, r] of this.rings) r.g.removeFromParent();
    this.rings.clear();
    for (const o of this.landed.values()) o.removeFromParent();
    this.landed.clear();
    if (s.state === 'carrying') for (const id of s.stops) if (!s.delivered.includes(id)) this.addRing(this.stops.find((q) => q.id === id));
    if (s.state !== 'idle') for (const id of s.delivered) this.addLanded(this.stops.find((q) => q.id === id), false);
    this.d.ui.setChip(s.state === 'carrying' ? s.delivered.length : null);
  }

  private addRing(st?: Stop) {
    if (!st || this.rings.has(st.id)) return;
    const g = this.makeRing(RING_R, RED, 0.6);
    g.position.set(st.ring[0], 0, st.ring[1]);
    const marker = new THREE.Group();
    const pr = this.present(0.8, RED, GOLD);
    pr.position.y = -0.4;
    marker.add(pr);
    marker.position.y = 2.6;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffd34d, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.scale.setScalar(2.6);
    glow.position.y = 0;
    marker.add(glow);
    g.add(marker);
    this.root.add(g);
    this.bits.push(glow.material);
    this.rings.set(st.id, { g, marker, glow, wall: g.getObjectByName('wall') as THREE.Mesh, k: 1 });
  }

  private addLanded(st?: Stop, hop = true) {
    if (!st || this.landed.has(st.id)) return;
    const i = this.stops.indexOf(st);
    const cols: [number, number][] = [[0x3f9a60, 0xfff4e0], [0x4db8ff, 0xff7ad9], [0xffc83d, RED], [0xe8505b, 0xffe27a]];
    const p = this.present(0.8, ...cols[i % cols.length]);
    p.position.set(st.land[0], 0, st.land[1]);
    p.rotation.y = 0.4 + i;
    this.root.add(p);
    this.landed.set(st.id, p);
    void hop;
    return p;
  }

  /** Is she near the stand with a sack still to pick up? (the button shows) */
  canPick(x: number, z: number) {
    return this.d.save.state === 'idle' && Math.hypot(x - this.stand.x, z - this.stand.z) < PICK_R;
  }

  /** Take the sack: three places get a ring and a marker. */
  pick() {
    const s = this.d.save;
    if (s.state !== 'idle') return false;
    const rng = seeded(s.day * 97 + 13);
    const ids = this.stops.map((q) => q.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    s.stops = ids.slice(0, 3);
    s.delivered = [];
    s.state = 'carrying';
    this.d.write();
    this.restore();
    this.log.picked++;
    audio.jingle();
    this.d.fx.burst(V(this.stand.x, 1.2, this.stand.z + 0.6), 0xffd34d, 26);
    return true;
  }

  /** The undelivered stop whose ring the car is in (null when none). */
  stopAt(x: number, z: number): Stop | null {
    const s = this.d.save;
    if (s.state !== 'carrying' || this.gift) return null;
    for (const id of s.stops) {
      if (s.delivered.includes(id)) continue;
      const st = this.stops.find((q) => q.id === id);
      if (st && Math.hypot(x - st.ring[0], z - st.ring[1]) < DELIVER_R) return st;
    }
    return null;
  }

  /** The nearest undelivered stop (for the road arrows), or null. */
  target(x: number, z: number): { x: number; z: number; color: string } | null {
    const s = this.d.save;
    if (s.state !== 'carrying') return null;
    let best: Stop | null = null, bd = Infinity;
    for (const id of s.stops) {
      if (s.delivered.includes(id)) continue;
      const st = this.stops.find((q) => q.id === id);
      if (!st) continue;
      const dd = Math.hypot(x - st.ring[0], z - st.ring[1]);
      if (dd < bd) { bd = dd; best = st; }
    }
    return best ? { x: best.ring[0], z: best.ring[1], color: '#e8505b' } : null;
  }

  /** The car is in a ring: stop gently, then hop the present out. */
  begin(st: Stop) {
    if (this.gift) return false;
    const obj = this.present(0.8, RED, GOLD);
    obj.visible = false;
    this.root.add(obj);
    this.gift = { stop: st, phase: 'stop', t: 0, obj, from: new THREE.Vector3(), to: V(st.land[0], 0.02, st.land[1]), counted: false };
    this.d.driver.pull = { x: st.ring[0], z: st.ring[1], yaw: null };
    return true;
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    this.time += dt;
    const t = this.time;
    this.d.ui.tick(dt);
    // the stand: its ring and sign bob; the markers hover over the kerb
    const sign = this.standGroup.getObjectByName('sign');
    if (sign) sign.position.y = 3.5 + Math.sin(t * 2) * 0.1;
    if (this.standRing.visible) {
      const w = this.standRing.getObjectByName('wall') as THREE.Mesh;
      (w.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.25 * Math.sin(t * 3);
    }
    for (const [id, r] of this.rings) {
      const gone = this.gift?.stop.id === id && this.gift.counted;
      r.k += ((gone ? 0 : 1) - r.k) * Math.min(1, dt * 6);
      r.g.scale.set(r.k, 1, r.k);
      r.marker.position.y = 2.6 + Math.sin(t * 2.6 + r.g.position.x) * 0.25;
      r.marker.rotation.y += dt * 1.6;
      (r.wall.material as THREE.MeshBasicMaterial).opacity = (0.35 + 0.25 * Math.sin(t * 3 + r.g.position.z)) * r.k;
      r.glow.material.opacity = (0.55 + 0.25 * Math.sin(t * 4)) * r.k;
      if (gone && r.k < 0.02) { r.g.removeFromParent(); this.rings.delete(id); }
    }
    if (this.sack.visible) {
      this.sack.rotation.z = Math.sin(t * 3) * 0.02;
    }
    this.updateGift(dt);
    // the thank-you bubble follows the doorstep
    if (this.gift && this.d.ui.saying) {
      const p = this.d.project(this.gift.to.x, 1.5, this.gift.to.z);
      if (p) this.d.ui.moveBubble(p.x, p.y, this.d.playRect(), this.d.width());
    }
  }

  private updateGift(dt: number) {
    const g = this.gift;
    if (!g) return;
    g.t += dt;
    const car = this.d.car(), d = this.d.driver;
    if (g.phase === 'stop') {
      // wait for the car to roll to a soft stop on the ring's middle
      if ((Math.abs(d.v) < 0.12 && Math.hypot(d.x - g.stop.ring[0], d.z - g.stop.ring[1]) < 0.4 && g.t > 0.35) || g.t > 1.8) {
        g.phase = 'hop';
        g.t = 0;
        const fx = Math.sin(d.yaw), fz = Math.cos(d.yaw);
        g.from.set(d.x - fx * (car.length * 0.5 + 0.1), 0.95, d.z - fz * (car.length * 0.5 + 0.1));
        g.obj.position.copy(g.from);
        g.obj.visible = true;
        // the sack gives one up
        const left = this.d.save.delivered.length;
        this.sackPresents.forEach((p, i) => (p.visible = i < 3 - left - 1));
        audio.whoosh(1.5);
      }
    } else if (g.phase === 'hop') {
      const T = 1.1, k = Math.min(1, g.t / T), e = k * k * (3 - 2 * k);
      g.obj.position.lerpVectors(g.from, g.to, e);
      g.obj.position.y = g.from.y * (1 - e) + g.to.y * e + Math.sin(Math.PI * k) * 2.2;
      g.obj.rotation.y = k * Math.PI * 4;
      g.obj.rotation.x = Math.sin(Math.PI * k) * 0.5;
      if (k >= 1) {
        g.phase = 'thanks';
        g.t = 0;
        g.obj.rotation.set(0, 0.4, 0);
        g.obj.position.copy(g.to);
        this.d.fx.burst(V(g.to.x, 0.5, g.to.z), 0xffe27a, 30);
        this.d.fx.burst(V(g.to.x, 0.9, g.to.z), 0xffffff, 14);
        audio.sparkle(0.12);
        audio.ding(1.2);
        this.d.ui.say('Thank you, Arianna!', 2.6);
        this.countIt(g);
      }
    } else if (g.phase === 'thanks') {
      // a little bounce of the landed present
      g.obj.scale.setScalar(1 + Math.max(0, 0.18 * Math.sin(Math.min(1, g.t / 0.5) * Math.PI)));
      if (g.t > 1.3) {
        if (this.d.save.state === 'done') {
          g.phase = 'card';
          g.t = 0;
          this.log.cards++;
          this.d.ui.showCard(() => this.finishCard());
          audio.jingle();
          this.d.fx.confettiAt(V(d.x, 2.5, d.z), 120);
        } else this.endGift();
      }
    }
  }

  /** The present is on the doorstep: count it (and the finish: +2 stars). */
  private countIt(g: NonNullable<Xmas['gift']>) {
    g.counted = true;
    const s = this.d.save;
    if (!s.delivered.includes(g.stop.id)) s.delivered.push(g.stop.id);
    this.log.delivered++;
    this.landed.set(g.stop.id, g.obj);
    this.d.ui.setChip(s.delivered.length);
    if (s.delivered.length >= 3) {
      s.state = 'done';
      this.d.addStars(2);
    }
    this.d.write();
  }

  private finishCard() {
    this.sack.visible = false;
    this.standGoods.visible = false;
    this.d.ui.setChip(null);
    this.endGift();
  }

  private endGift() {
    this.gift = null;
    this.d.driver.pull = null;
  }

  /** Test hook: press the finish card's button. */
  pressCard() {
    return this.d.ui.press();
  }

  describe() {
    const s = this.d.save;
    return {
      state: s.state,
      day: s.day,
      stand: { ...this.stand },
      standRing: this.standRing.visible,
      offered: this.offered,
      stops: s.stops.map((id) => {
        const st = this.stops.find((q) => q.id === id)!;
        return { id, x: st.ring[0], z: st.ring[1], landX: st.land[0], landZ: st.land[1], delivered: s.delivered.includes(id), ring: this.rings.has(id) };
      }),
      allStops: this.stops.map((q) => ({ id: q.id, x: q.ring[0], z: q.ring[1] })),
      delivered: s.delivered.length,
      phase: this.gift?.phase ?? null,
      sack: this.sack.visible,
      landed: [...this.landed.keys()],
      cardShown: this.d.ui.cardShown,
      log: { ...this.log },
    };
  }

  dispose() {
    this.root.removeFromParent();
    this.sack.removeFromParent();
    for (const b of this.bits) b.dispose();
  }
}
