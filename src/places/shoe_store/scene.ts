// The Shoe Store (docs/places/shoe_store.md; quest 1 "The Shoe Situation", docs/QUESTS.md 3): a small pastel
// shop seen from the south. On the low table in front: three silly pairs (clown shoes, flippers, roller skates)
// and a closed shoe box that wiggles now and then. A tap on a pair: Arianna hops onto the stage and into it, it shows
// big on the little stage, a short gag (a honk and a wobble / a flap-flap walk / a slide with windmill arms),
// the clerk laughs, the pair hops back. Any order, again and again, nothing to fail. The box opens only for
// Babcia's quest (quest.ts): the new shoes, "Perfect for Babcia!", the box goes on the counter, she takes it.
// Portrait (docs/PORTRAIT.md): the top band has the HUD and "Bye!"; one camera from the south frames the table
// and the stage (it pans to the counter for the box); everything she taps is in the play rect, 64 px or more.
import './style.css';
import * as THREE from 'three';
import { audio } from '../../core/audio';
import type { Capture } from '../../core/input';
import { Daylight } from '../../core/lights';
import { cloneModel, loadJson, loadModel, modelStatus } from '../../core/models';
import { save } from '../../core/save';
import { damp } from '../../core/tween';
import { Actor } from '../../game/actor';
import { makeArianna } from '../../game/cast';
import { addPackClips } from '../../game/clip-pack';
import { World } from '../../game/collision';
import { Fx } from '../../game/fx';
import type { Collider } from '../../game/house-data';
import { LOOKS, makePerson } from '../../game/placeholder';
import { loadQuestProps, makeProp } from '../../game/quests/props';
import { TEXT } from '../../game/quests/text';
import type { GameScene } from '../../game/scene-manager';
import { Wobbler } from '../../game/wobble';
import { Shimmer } from '../../game/shimmer';
import { Cine } from '../tennis/cine';
import { PlaceHint } from '../tennis/place-hint';
import type { PlaceContext } from '../registry';
import './quest';
import type { IpadHost } from '../../game/ipad/host';
import { awayBusy } from '../../game/ipad/data';

type V3 = [number, number, number];
interface Sidecar { colliders?: Collider[]; spawns?: Record<string, number[]> }

/** The spots of docs/places/shoe_store.md (the model's empties win when they are there). */
const SPOT: Record<string, V3> = {
  spawn: [0, 0, 2.2], door: [0, 0, 3.0], pick_spot: [0, 0, 1.95], try_spot: [-1.3, 0, -2.0], show_spot: [0.1, 0.12, -1.8],
  counter_top: [2.1, 0.9, -2.3], counter_spot: [2.4, 0, -1.4], clerk_spot: [2.4, 0, -2.85],
  pick_slot_0: [-0.66, 0.58, 1.35], pick_slot_1: [-0.22, 0.58, 1.35], pick_slot_2: [0.22, 0.58, 1.35], pick_slot_3: [0.66, 0.58, 1.35],
};
export const SILLY = ['shoes_clown', 'shoes_flippers', 'shoes_skates'] as const;
export type Silly = (typeof SILLY)[number];
const PAIR_LONG = 0.42;       // a pair on the table, longest side (the spec says 0.30; bigger, so they read on a phone)
const SHOW_LONG = 0.95;       // the pair on the stage, big
const HER_H = 1.2;
const CLERK_H = 1.52;
const WALK = 1.9;             // m/s, a brisk little walk
const POKE = ['pick_table', 'bench', 'mirror', 'till', 'foot_measure', 'rack_round', 'tree', 'stocking_0', 'stocking_1', 'stocking_2', 'pouf_0', 'pouf_1'];
const CLERK_PACK = ['talk', 'clap', 'nod', 'hand_up'];

/** How each pair sits on her feet: its scale (wide, high, long; her feet are big and round) and how far it lifts her. */
const WORN: Record<Silly, { scale: V3; lift: number }> = {
  shoes_clown: { scale: [1.4, 1.25, 1.35], lift: 0.02 },
  shoes_flippers: { scale: [1.45, 1.6, 1.5], lift: 0.02 },
  shoes_skates: { scale: [2.0, 0.95, 1.25], lift: 0.085 },
};

/** The left (side 1: x > 0) or right (-1) shoe of a pair's mesh: the triangles on that side of the middle. */
function half(g: THREE.BufferGeometry, side: number): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g, x = src.getAttribute('position'), keep: number[] = [];
  for (let i = 0; i < x.count; i += 3) if ((x.getX(i) + x.getX(i + 1) + x.getX(i + 2)) * side > 0) keep.push(i, i + 1, i + 2);
  const out = new THREE.BufferGeometry();
  for (const [name, at] of Object.entries(src.attributes)) {
    const n = at.itemSize, arr = new Float32Array(keep.length * n);
    keep.forEach((v, q) => { for (let c = 0; c < n; c++) arr[q * n + c] = at.getComponent(v, c); });
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  return out;
}

type Mode = 'in' | 'shop' | 'walk' | 'gag' | 'box' | 'counter' | 'left';
interface Pair { name: string; o: THREE.Object3D; slot: THREE.Vector3; small: number; big: number; out: boolean; shown: number }

export class ShoeStoreScene implements GameScene {
  readonly id = 'shoe_store';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 390 / 844, 0.1, 60);
  mode: Mode = 'in';
  private room!: THREE.Object3D;
  private usingModel = false;
  private world!: World;
  private light!: Daylight;
  private fx!: Fx;
  private wob = new Wobbler();
  her!: Actor;
  clerk: Actor | null = null;
  private pairs: Pair[] = [];
  /** The closed box on the last slot (the new shoes are in it). */
  box: THREE.Object3D | null = null;
  private newShoes: THREE.Object3D | null = null;
  private boxShake = 3;
  private boxOpen = false;
  private pokes: THREE.Object3D[] = [];
  private spots = new Map<string, THREE.Vector3>();
  private root = document.createElement('div');
  private byeBtn!: HTMLButtonElement;
  private time = 0;
  private modeT = 0;
  private left = false;
  private view: 'shop' | 'counter' = 'shop';
  private camPos = new THREE.Vector3();
  private camAt = new THREE.Vector3();
  private camSnap = true;
  private arms: THREE.Object3D[] = [];
  private gag: { name: Silly; t: number } | null = null;
  private herBase = new THREE.Vector3();
  private tries: string[] = [];
  private warnings: string[] = [];
  /** Ring + ghost hand on the next thing to tap (a pair she has not tried, or Babcia's box), the count of pairs. */
  private hint!: PlaceHint;
  private hintKey = '';
  /** The quest's step here is done: "Go home" (the hint goes to "Bye!"). */
  goHome = false;
  private shimmer!: Shimmer;
  private readonly cine = new Cine();
  /** The flippers' waddle round a little circle, and the skates' windmill (radians, her own running angle). */
  private spin = 0;

  // ---- the quest adapter's hooks (quest.ts)
  /** The box may open (Babcia's quest, step "Pick shoes"). */
  boxOn = false;
  /** Told when a silly pair's gag is over, and when the box is taken. */
  onTried: ((name: Silly) => void) | null = null;
  onBox: (() => Promise<void>) | null = null;
  /** The adapter's frame step. */
  questTick: ((dt: number) => void) | null = null;
  /** A line from the clerk (the adapter shows it in the quests' bubble). */
  clerkSays: ((text: string) => void) | null = null;

  constructor(private ctx: PlaceContext) {}

  get questStage() {
    return this.ctx.stage;
  }

  // ------------------------------------------------------------------ load
  async load() {
    const [asset, json, her, props] = await Promise.all([loadModel('shoe_store'), loadJson<Sidecar>('shoe_store.json'), makeArianna(), loadQuestProps()]);
    this.scene.background = new THREE.Color(0xf6e7ff);
    if (asset) {
      this.room = cloneModel(asset);
      this.usingModel = true;
      for (const n of ['cut_south', 'cut_south_frame', 'stub_south', 'door_leaf']) {   // the camera looks in from the south: the door would hide her at the table
        const o = this.room.getObjectByName(n); if (o) o.visible = false; }
      this.room.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.receiveShadow = true; o.castShadow = true; } });
    } else {
      modelStatus.shoe_store = 'placeholder';
      this.room = this.greybox();
      this.warn('shoe_store.glb missing: a grey-box shop');
    }
    this.scene.add(this.room);
    // a floor round the shop (the doormat side): under the thumb zone the camera looks past the shop's south edge,
    // and that was an empty lilac band; now it is floor to the bottom of the screen
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0xf6dde6, roughness: 0.9 }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, -0.03, 8);
    apron.receiveShadow = true;
    apron.name = 'floor_apron';
    this.scene.add(apron);
    this.room.updateMatrixWorld(true);
    for (const [k, v] of Object.entries(SPOT)) {
      const e = this.room.getObjectByName(k);
      this.spots.set(k, e ? e.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(...v));
    }
    // she stands BEHIND the table (its north side) facing the camera: the pairs are in front of her and her face
    // shows (from the south side, at a three-quarter view, she hid the middle pairs and showed only her hair)
    const pk = this.spots.get('pick_spot')!, slot = this.spots.get('pick_slot_1')!;
    this.spots.set('pick_spot', new THREE.Vector3(pk.x, 0, slot.z - 0.62));
    for (const n of POKE) { const o = this.room.getObjectByName(n); if (o) this.pokes.push(o); }
    const cols = json?.colliders ?? [];
    this.world = new World(cols, [-4, -3, 4, 3], 0.22);
    this.light = new Daylight(this.scene, 7);
    this.light.follow(new THREE.Vector3(0, 0, 0));
    this.fx = new Fx(this.scene);

    // the pairs on the table, the closed box on the last slot
    SILLY.forEach((name, i) => {
      const o = makeProp(props, name);
      o.name = name;
      const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
      const long = Math.max(size.x, size.z, 0.05);
      const slot = this.spots.get(`pick_slot_${i}`)!.clone();
      const p: Pair = { name, o, slot, small: PAIR_LONG / long, big: SHOW_LONG / long, out: false, shown: SHOW_LONG / long };
      o.scale.setScalar(p.small);
      o.position.copy(slot);
      o.rotation.y = 0.35 - i * 0.35;
      o.traverse((n) => { if ((n as THREE.Mesh).isMesh) n.castShadow = true; });
      this.scene.add(o);
      this.pairs.push(p);
    });
    const box = makeProp(props, 'shoe_box');
    box.name = 'shoe_box';
    box.position.copy(this.spots.get('pick_slot_3')!);
    box.rotation.y = -0.4;
    const bs = new THREE.Box3().setFromObject(box).getSize(new THREE.Vector3());
    box.scale.setScalar(0.4 / Math.max(bs.x, bs.z, 0.05));
    this.scene.add(box);
    this.box = box;
    const ns = makeProp(props, 'shoes_new');
    ns.name = 'shoes_new';
    const nsz = new THREE.Box3().setFromObject(ns).getSize(new THREE.Vector3());
    ns.scale.setScalar(0.42 / Math.max(nsz.x, nsz.z, 0.05));
    ns.visible = false;
    this.scene.add(ns);
    this.newShoes = ns;

    // Arianna at the door; the clerk behind the counter
    this.her = her;
    const sp = this.spots.get('spawn')!;
    her.object.position.set(sp.x, 0, sp.z + 0.5);
    her.yaw = Math.PI;
    this.scene.add(her.object);
    this.arms = ['upper_arm.L', 'upper_armL', 'upper_arm.R', 'upper_armR'].map((n) => her.model.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
    void addPackClips(her, ['jump', 'clap', 'carry', 'pickup']).catch(() => {});
    void this.loadClerk();

    this.buildUi();
    this.hint = new PlaceHint(this.ctx.stage.container);
    this.shimmer = new Shimmer(this.scene);
  }

  private warn(m: string) {
    this.warnings.push(m);
    console.warn('[art] ' + m);
  }

  private async loadClerk() {
    try {
      const defaults: Record<string, { speed?: number }> = {};
      for (const n of ['idle', 'walk', 'run', 'cheer', 'wave', 'look_around']) defaults[n] = n === 'walk' ? { speed: 0.8 } : {};
      const a = await Actor.create('clerk', CLERK_H, () => makePerson({ ...LOOKS.arianna, top: 0x9b7be8, bottom: 0x3a4f7a, hair: 0x2c1d17 }, CLERK_H), defaults);
      if (this.left) return;
      try { await addPackClips(a, CLERK_PACK); } catch { /* the pack is being redone: idle and wave are enough */ }
      if (this.left) return;
      const c = this.spots.get('clerk_spot')!;
      a.object.position.set(c.x, 0, c.z);
      a.yaw = 0;
      this.scene.add(a.object);
      this.clerk = a;
    } catch (e) {
      console.warn('[art] shoe store: the clerk could not be set up', e);
    }
  }

  /** A plain shop when the model is missing (floor, three walls, the table, the stage, the counter). */
  private greybox() {
    const g = new THREE.Group();
    const m = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, name = '') => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m(c));
      b.position.set(x, y, z);
      b.name = name;
      g.add(b);
    };
    add(8, 0.05, 6, 0, -0.025, 0, 0xf3e3c8, 'floor_shoe_store');
    add(8.3, 2.6, 0.15, 0, 1.3, -3.075, 0xd9c6ff, 'wall_north');
    add(0.15, 2.6, 6, -4.075, 1.3, 0, 0xd9c6ff, 'wall_west');
    add(0.15, 2.6, 6, 4.075, 1.3, 0, 0xd9c6ff, 'wall_east');
    add(2, 0.55, 0.5, 0, 0.275, 1.35, 0xffb3d1, 'pick_table');
    add(1.6, 0.42, 0.42, -1.3, 0.21, -1.0, 0xa8e0ff, 'bench');
    add(2, 0.9, 0.6, 2.4, 0.45, -2.3, 0xffe08a, 'counter');
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 32), m(0xfff4c2));
    st.position.set(0.1, 0.06, -1.8);
    st.name = 'show_stage';
    g.add(st);
    return g;
  }

  // ------------------------------------------------------------------ DOM: the top band's "Bye!"
  private buildUi() {
    const r = this.root;
    r.className = 'pl-shoe_store';
    r.innerHTML = `<button class="pl-shoe_store-leave lt-exit" aria-label="Leave"><i class="x">✕</i><span>Leave</span></button>`;
    const c = this.ctx.stage.container;
    c.insertBefore(r, c.querySelector('.hud'));
    this.byeBtn = r.querySelector('.pl-shoe_store-leave')!;
    this.byeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.leave();
    });
    this.layoutUi();
  }

  private layoutUi() {
    // "✕ Leave" is in the button map's way-out slot, bottom left (src/ui/style.css #game .lt-exit): nothing to place
    void this.byeBtn;
  }

  // ------------------------------------------------------------------ enter / exit
  enter() {
    this.ctx.input.capture = this.capture;
    this.ctx.hud.setAction(null);
    this.ctx.hud.showBack(false);
    this.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    this.fitCamera(true);
    // she is at the table already (the camera's arrival is the way in): the pairs can be tapped at once (the walk in
    // round the table took 3.5 s, with nothing to do)
    const ps = this.spots.get('pick_spot')!;
    this.her.object.position.set(ps.x, 0, ps.z);
    this.her.yaw = 0;
    this.her.stop();
    this.setMode('shop');
    this.camSnap = true;
    // the arrival: in through the door at her height, up to the friendly three-quarter view (a tap skips it)
    this.cine.arrive({ pos: new THREE.Vector3(0.2, 1.5, 4.6), look: new THREE.Vector3(0.1, 0.9, 0.2), fov: 50 }, 1.4);
    (window as unknown as { __shoe_store: unknown }).__shoe_store = this.hooks();
  }

  exit() {
    if (this.ctx.input.capture === this.capture) this.ctx.input.capture = null;
    this.ctx.input.release();
  }

  dispose() {
    this.hint.dispose();
    this.shimmer.dispose();
    this.root.remove();
    this.fx.dispose();
    this.light.sun.shadow.map?.dispose();
    for (const a of [this.her, this.clerk]) a?.object.removeFromParent();
    const w = window as unknown as { __shoe_store?: { scene: unknown } };
    if (w.__shoe_store && w.__shoe_store.scene === this) delete w.__shoe_store;
  }

  leave() {
    if (this.left || this.mode === 'box') return;
    this.left = true;
    this.setMode('left');
    audio.pop(1.1);
    this.ctx.input.release();
    this.ctx.leave({ stars: 0, next: 'town' });
  }

  private setMode(m: Mode) {
    this.mode = m;
    this.modeT = 0;
  }

  // ------------------------------------------------------------------ walking
  /** Walk round the furniture to (x, z) (the room's collision grid). */
  private async walkTo(x: number, z: number) {
    const a = this.her, w = this.world;
    const from = { x: a.object.position.x, z: a.object.position.z };
    const legs = w.clearLine(from, { x, z }) ? [{ x, z }] : [...w.path(from, { x, z }), { x, z }];
    for (const l of legs) {
      if (this.left) return;
      await Promise.race([a.moveTo(l.x, l.z, WALK, null), this.waitT(4)]);
    }
    a.stop();
  }

  private waits: { end: number; res: () => void }[] = [];
  private waitT(s: number) {
    return new Promise<void>((res) => this.waits.push({ end: this.time + s, res }));
  }

  private async anim(dur: number, f: (k: number) => void) {
    const t0 = this.time;
    f(0);
    while (!this.left && this.time - t0 < dur) {
      await this.waitT(0);
      f(Math.min(1, (this.time - t0) / dur));
    }
    f(1);
  }

  // ------------------------------------------------------------------ input: taps on things
  private capture: Capture = {
    down: (_id, x, y) => {
      const st = this.ctx.stage, play = st.playRect();
      if (this.cine.arriving) { this.cine.skip(); return; }
      if (y < play.y || y > play.y + play.h || this.left) return;
      // a tap on nothing: never silent, never punished: the ring on the thing to tap wobbles, the hand shows
      if (!this.tap(x, y) && this.mode === 'shop') { this.hint.wrong(); audio.pop(0.7, 0.06); }
    },
    move: () => {},
    up: () => {},
  };

  /** A tap at column px: a pair, the box, or a thing to poke. True when it hit something. */
  tap(x: number, y: number) {
    const hit = (o: THREE.Object3D) => { const b = this.boxOf(o); return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h ? Math.hypot(x - b.x - b.w / 2, y - b.y - b.h / 2) : null; };
    if (this.mode === 'shop') {
      let best: { d: number; f: () => void } | null = null;
      for (const p of this.pairs) {
        const d = hit(p.o);
        if (d !== null && (!best || d < best.d)) best = { d, f: () => void this.tryOn(p) };
      }
      if (this.box && this.box.visible && !this.boxOpen) {
        const d = hit(this.box);
        if (d !== null && (!best || d < best.d)) best = { d, f: () => void this.tapBox() };
      }
      if (best) { this.hint.good(x, y); this.hint.done(); best.f(); return true; }
    }
    // anything flagged poke wobbles
    for (const o of this.pokes) {
      if (hit(o) === null) continue;
      this.wob.poke(o, 0.6);
      audio.pop(0.9, 0.15);
      return true;
    }
    return false;
  }

  /** A pair: it hops to the little stage, she jumps up into it (it is on her feet), the gag, the clerk laughs, it hops back. */
  private async tryOn(p: Pair) {
    if (this.mode !== 'shop') return;
    this.setMode('walk');
    audio.pop(1.3, 0.2);
    p.out = true;
    const stage = this.spots.get('show_spot')!;
    const from = p.o.position.clone(), r0 = p.o.rotation.y;
    const fit = WORN[p.name as Silly];
    p.shown = p.small * 1.25;
    void this.anim(0.7, (k) => {
      p.o.position.lerpVectors(from, stage, k).setY(from.y + (stage.y - from.y) * k + Math.sin(Math.PI * k) * 0.8);
      p.o.scale.setScalar(p.small + (p.shown - p.small) * k);
      p.o.rotation.y = r0 * (1 - k);
    });
    // to the front of the stage, then up: a hop, and she lands in them
    await this.walkTo(stage.x, stage.z + 0.78);
    if (this.left) return;
    const a = this.her;
    this.setMode('gag');
    this.gag = { name: p.name as Silly, t: 0 };
    this.cine.punch(stage.clone().setY(0.62), 0.42, 6);
    const p0 = a.object.position.clone(), yaw0 = a.yaw;
    this.herBase.set(stage.x, stage.y + fit.lift, stage.z);
    void a.playOnce('jump');
    await this.waitT(0.3);
    await this.anim(0.42, (k) => {
      a.object.position.lerpVectors(p0, this.herBase, k).setY(p0.y + (this.herBase.y - p0.y) * k + Math.sin(Math.PI * k) * 0.3);
      a.yaw = yaw0 + (Math.PI * 2 - yaw0) * k;       // round to the front as she goes up
      if (k > 0.72 && p.o.visible) { p.o.visible = false; this.wear(p, true); }
    });
    a.yaw = 0;
    audio.pop(0.8, 0.25);
    this.fx.burst(stage.clone().setY(stage.y + 0.15), 0xffd34d, 10);
    await this.waitT(0.35);
    await this.runGag(p);
    if (this.left) return;
    this.gag = null;
    a.object.rotation.set(0, a.object.rotation.y, 0);
    a.object.position.copy(this.herBase);
    this.tries.push(p.name);
    this.clerkSays?.(TEXT.shoe.store.laugh[p.name] ?? 'Ha ha!');
    void this.clerk?.playOnce('clap');
    this.onTried?.(p.name as Silly);
    // out of them and down; the pair hops back to its pad; she comes back to the table
    void a.playOnce('jump');
    await this.waitT(0.3);
    this.wear(p, false);
    p.o.visible = true;
    p.o.position.copy(stage);
    p.o.rotation.y = 0;
    p.o.scale.setScalar(p.shown);
    const back = stage.clone(), up = a.object.position.clone();
    void this.anim(0.7, (k) => {
      p.o.position.lerpVectors(back, p.slot, k).setY(back.y + (p.slot.y - back.y) * k + Math.sin(Math.PI * k) * 0.9);
      p.o.scale.setScalar(p.shown + (p.small - p.shown) * k);
      p.o.rotation.y = r0 * k;
    }).then(() => { p.out = false; });
    await this.anim(0.4, (k) => a.object.position.lerpVectors(up, p0, k).setY(up.y + (p0.y - up.y) * k + Math.sin(Math.PI * k) * 0.2));
    const ps = this.spots.get('pick_spot')!;
    await this.walkTo(ps.x, ps.z);
    if (this.left) return;
    this.her.yaw = 0;
    this.setMode('shop');
  }

  /**
   * The pair on her feet: its mesh is a left and a right shoe side by side, so it is cut in two down the middle and
   * each half hangs on a foot bone, set round that foot as it stands in the model's own rest pose.
   */
  private wear(p: Pair, on: boolean) {
    let w = this.worn.get(p.name);
    if (!w && on) {
      w = [];
      const fit = WORN[p.name as Silly];
      let skin: THREE.SkinnedMesh | null = null;
      this.her.model.traverse((o) => { if (!skin && (o as THREE.SkinnedMesh).isSkinnedMesh) skin = o as THREE.SkinnedMesh; });
      const sk = (skin as THREE.SkinnedMesh | null)?.skeleton;
      p.o.updateMatrixWorld(true);
      const inv = p.o.matrixWorld.clone().invert();
      for (const side of [1, -1]) {
        const bi = sk?.bones.findIndex((b) => b.name === (side > 0 ? 'footL' : 'footR')) ?? -1;
        if (!sk || bi < 0) continue;
        p.o.traverse((n) => {
          const m = n as THREE.Mesh;
          if (!m.isMesh) return;
          const g = half(m.geometry, side);
          g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
          g.computeBoundingBox();
          const b = g.boundingBox!, [sx, sy, sz] = fit.scale;
          // (her foot in the rest pose: its middle 0.13 m out, its heel 0.104 m behind the ankle's line)
          const place = new THREE.Matrix4().makeTranslation(side * 0.13, -fit.lift, -0.125)
            .multiply(new THREE.Matrix4().makeScale(sx, sy, sz))
            .multiply(new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, 0, -b.min.z));
          const shoe = new THREE.Mesh(g, m.material);
          shoe.castShadow = true;
          shoe.applyMatrix4(sk.boneInverses[bi].clone().multiply(place));
          sk.bones[bi].add(shoe);
          w!.push(shoe);
        });
      }
      this.worn.set(p.name, w);
    }
    for (const m of w ?? []) m.visible = on;
  }
  private worn = new Map<string, THREE.Mesh[]>();

  /** The gag of each pair, on the stage, the shoes on her feet: code motion over her own clips. */
  private async runGag(p: Pair) {
    const a = this.her, at = this.herBase;
    if (p.name === 'shoes_clown') {
      // HONK! HONK!: a jump, and the big shoes honk and squash as she lands; twice
      for (let n = 0; n < 2; n++) {
        void a.playOnce('jump');
        await this.waitT(0.3);
        await this.anim(0.4, (k) => { a.object.position.y = at.y + Math.sin(Math.PI * k) * 0.24; });
        audio.tone({ freq: 330, to: 250, dur: 0.24, vol: 0.18, type: 'square', lp: 1200 });
        audio.tone({ freq: 166, to: 125, dur: 0.24, vol: 0.12, type: 'sawtooth', lp: 800 });
        this.fx.burst(at.clone().setY(at.y + 0.06), 0xffffff, 6);
        await this.anim(0.55, (k) => { a.object.rotation.z = Math.sin(k * Math.PI * 5) * 0.13 * (1 - k); });
      }
    } else if (p.name === 'shoes_flippers') {
      // flap, flap: a waddle round a little circle on the stage (she faces the way she goes, her steps at the pace
      // she moves: no sliding feet), a slap at every step
      const R = 0.24, dur = 2.6, laps = 1;
      a.play('walk', Math.min(2, Math.max(0.5, (2 * Math.PI * R * laps / dur) / (a.clip('walk').speed ?? 1) * 1.5)));
      let foot = 0;
      await this.anim(dur, (k) => {
        const ang = k * Math.PI * 2 * laps, out = Math.min(1, k * 6, (1 - k) * 6);
        a.object.position.set(at.x + Math.sin(ang) * R * out, at.y, at.z + (Math.cos(ang) - 1) * R * out * 0.7);
        a.yaw = ang + (Math.PI / 2) * out;
        const s = Math.sin(k * Math.PI * 10);
        a.object.rotation.z = s * 0.12 * out;
        const f = Math.floor(k * 10);
        if (f !== foot) { foot = f; audio.tone({ freq: 190, to: 110, dur: 0.07, vol: 0.16, type: 'triangle' }); }
      });
      a.object.position.copy(at);
      a.yaw = 0;
      a.play('idle');
    } else {
      // whee: round and round on the wheels, arms going like windmills
      audio.whee();
      a.play('cheer');
      await this.anim(2.3, (k) => {
        const e = k * k * (3 - 2 * k), roll = Math.sin(k * Math.PI);
        a.yaw = e * Math.PI * 6;
        a.object.position.set(at.x + Math.sin(e * Math.PI * 4) * 0.14 * roll, at.y, at.z + (Math.cos(e * Math.PI * 4) - 1) * 0.08 * roll);
        a.object.rotation.z = Math.sin(k * Math.PI * 4) * 0.1 * roll;
      });
      a.yaw = 0;
      a.play('idle');
    }
  }

  /** The box: closed (it just wiggles), or for Babcia's quest it opens on the new shoes. */
  private async tapBox() {
    const b = this.box!;
    if (!this.boxOn) {
      this.wob.poke(b, 0.8);
      audio.pop(0.8, 0.15);
      return;
    }
    if (this.mode !== 'shop') return;
    this.setMode('box');
    this.boxOpen = true;
    // the lid pops: the new shoes jump out of the box, sparkle, and go back in
    const ns = this.newShoes!;
    const top = b.position.clone().setY(b.position.y + 0.1);
    ns.position.copy(top);
    ns.visible = true;
    audio.pop(1.5, 0.25);
    audio.sparkle(0.16);
    for (const c of [0xffd34d, 0xff7aa8, 0x7cc8ff]) this.fx.burst(top.clone().setY(top.y + 0.2), c, 12);
    await this.anim(0.6, (k) => { ns.position.copy(top).setY(top.y + Math.sin(Math.PI * Math.min(1, k * 1.3)) * 0.35 + k * 0.05); ns.rotation.y = k * Math.PI * 2; });
    this.clerkSays?.(TEXT.shoe.store.box);
    void this.clerk?.playOnce('clap');
    await this.waitT(0.9);
    await this.anim(0.35, (k) => ns.position.copy(top).setY(top.y + 0.4 * (1 - k)));
    ns.visible = false;
    // the box goes to the counter; she walks over and takes it
    this.view = 'counter';
    const ct = this.spots.get('counter_top')!;
    const from = b.position.clone();
    await this.anim(0.8, (k) => b.position.lerpVectors(from, ct, k).setY(from.y + (ct.y - from.y) * k + Math.sin(Math.PI * k) * 0.7));
    const cs = this.spots.get('counter_spot')!;
    await this.walkTo(cs.x, cs.z);
    if (this.left) return;
    this.her.yaw = Math.PI;
    await Promise.race([this.her.playOnce('pickup'), this.waitT(1.1)]);
    // in her arms (both arms: the carry clip)
    this.her.object.attach(b);
    b.position.set(0, 0.6, 0.26);
    b.rotation.set(0, 0, 0);
    this.her.carry = 'carry';
    this.her.play('carry');
    audio.ding(1.3);
    this.setMode('counter');
    await this.onBox?.();
    if (this.left) return;
    this.view = 'shop';
    const ps = this.spots.get('pick_spot')!;
    await this.walkTo(ps.x, ps.z);
    this.her.yaw = 0;
    if ((this.mode as Mode) === 'counter') this.setMode('shop');
  }

  // ------------------------------------------------------------------ the camera
  /** Fit the framing's points into the play rect (from the south, 50 degrees down). */
  private fitCamera(snap = false) {
    const st = this.ctx.stage, play = st.playRect();
    const cam = this.camera;
    cam.aspect = st.width / st.height;
    cam.updateProjectionMatrix();
    const pts: THREE.Vector3[] = [];
    const S = (k: string, y = 0) => this.spots.get(k)!.clone().setY(y);
    if (this.view === 'shop') {
      for (const x of [-1.05, 1.05]) for (const z of [1.1, 1.6]) pts.push(new THREE.Vector3(x, 0.75, z), new THREE.Vector3(x, 0, z));
      pts.push(S('pick_spot', 0), S('pick_spot', HER_H + 0.1));
      pts.push(S('show_spot', HER_H + 0.4), S('show_spot', 0).setX(-0.75));   // (she does the gags up on the stage)
      pts.push(S('clerk_spot', CLERK_H + 0.15), S('clerk_spot', 0).setZ(-2.2));   // the clerk behind the counter, in view
    } else {
      pts.push(S('counter_top', 1.1), S('counter_spot', 0).setZ(-1.0), S('counter_spot', HER_H + 0.2), S('clerk_spot', CLERK_H + 0.15), S('counter_top', 0).setX(1.2), new THREE.Vector3(3.3, 0.9, -2.3));
    }
    // the shop: steeper, so the room's depth (the table at the front, the stage, the counter at the back) fills the
    // tall play rect instead of a band across its top two thirds; the counter close-up as before
    // (Dec 16) a friendly high three-quarter view, not the flat look straight down: 44 degrees, so faces, the
    // stage and the clerk read; the content sits on the bottom of the play rect and the room's back wall and
    // shelves fill the rest up to the top (no empty band)
    const pitch = THREE.MathUtils.degToRad(this.view === 'shop' ? 44 : 42);
    const c = new THREE.Vector3();
    for (const p of pts) c.add(p);
    c.divideScalar(pts.length).setY(0.4);
    let D = 8;
    const ndc = (y: number) => 1 - (2 * y) / st.height;
    const px0 = -1 + (2 * 16) / st.width, px1 = 1 - (2 * 16) / st.width;
    const top = this.ctx.stage.topBand().y + this.ctx.stage.topBand().h + 70;   // room for the quests' strip and a bubble
    const py1 = ndc(top), py0 = ndc(play.y + play.h - 10);
    for (let i = 0; i < 40; i++) {
      cam.position.set(c.x, c.y + D * Math.sin(pitch), c.z + D * Math.cos(pitch));
      cam.lookAt(c);
      cam.updateMatrixWorld(true);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) {
        const v = p.clone().project(cam);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      const k = Math.max((x1 - x0) / (px1 - px0), (y1 - y0) / (py1 - py0));
      D *= Math.pow(k, 0.6);
      const hw = D * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect, hh = D * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      c.x += (((x0 + x1) / 2 - (px0 + px1) / 2) * hw) * 0.8;
      // width-bound (the usual case on a tall phone): the content on the bottom of the play rect, room above it
      const wantY = (y1 - y0) < (py1 - py0) * 0.98 ? py0 + (y1 - y0) / 2 : (py0 + py1) / 2;
      c.z -= (((y0 + y1) / 2 - wantY) * hh / Math.sin(pitch)) * 0.8;
    }
    const pos = new THREE.Vector3(c.x, c.y + D * Math.sin(pitch), c.z + D * Math.cos(pitch));
    if (snap) { this.camPos.copy(pos); this.camAt.copy(c); }
    return { pos, at: c };
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    this.time += dt;
    this.modeT += dt;
    for (const w of this.waits.slice()) if (this.time >= w.end) { this.waits.splice(this.waits.indexOf(w), 1); w.res(); }
    this.her.update(dt);
    // windmill arms on the skates: after her clip has posed the arms, every frame, the whole turn from her own
    // running angle (Actor.update puts the bones back to the clip's pose first, so a turn added once lasts one
    // frame): both arms go right round, one half a turn behind the other, faster while she rolls
    if (this.gag?.name === 'shoes_skates') {
      this.gag.t += dt;
      this.spin += dt * (7 + 4 * Math.abs(Math.cos(this.gag.t * Math.PI)));
      this.arms.forEach((b, i) => b.rotateX(-(this.spin + (i % 2) * Math.PI)));
    }
    this.clerk?.update(dt);
    if (this.clerk) this.clerk.faceToward(this.her.object.position.x, this.her.object.position.z, dt, 3);
    // the box wiggles now and then (something is in there)
    if (this.box && !this.boxOpen) {
      this.boxShake -= dt;
      if (this.boxShake <= 0) { this.boxShake = 2.6 + Math.random() * 1.5; this.wob.poke(this.box, 0.5); }
    }
    this.wob.update(dt);
    this.fx.update(dt);
    this.questTick?.(dt);
    // the camera eases to its framing
    const f = this.fitCamera(this.camSnap);
    this.camSnap = false;
    const k = damp(2.2, dt);
    this.camPos.lerp(f.pos, k);
    this.camAt.lerp(f.at, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camAt);
    this.cine.apply(this.camera, this.camAt, dt);
    this.light.follow(this.camAt);
    this.layoutUi();
    this.steerHint(dt);
  }

  /** The next thing to tap: Babcia's box (her quest), else a pair she has not tried yet; the count of pairs;
   *  a soft sparkle on the pairs not tried yet (gold on the box). */
  private steerHint(dt: number) {
    const st = this.ctx.stage;
    const boxReady = !!this.box && this.box.visible && this.boxOn && !this.boxOpen && this.box.parent === this.scene;
    const untried = this.pairs.filter((p) => !this.tries.includes(p.name) && !p.out);
    // the step is done and the strip says "Go home": the ring and the hand are on "Bye!" (top right)
    const bye = this.goHome && !this.left;
    const target: THREE.Object3D | null = bye || this.mode !== 'shop' || this.cine.arriving ? null : boxReady ? this.box : untried[0]?.o ?? null;
    const key = bye ? 'bye' : target ? target.name : '';
    if (key !== this.hintKey) {
      this.hintKey = key;
      if (bye) this.hint.set({ gesture: 'tap', now: true, idle: 3, at: () => { const r = this.byeBtn.getBoundingClientRect(), c = st.container.getBoundingClientRect(); return r.width ? { x: r.left - c.left + r.width / 2, y: r.top - c.top + r.height / 2, r: 46 } : null; } });
      else if (target) this.hint.set({ gesture: 'tap', idle: 3, at: () => { const b = this.boxOf(target); return { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.max(38, Math.min(56, b.w / 2 + 4)) }; } });
      else this.hint.set(null);
    }
    this.hint.update(dt);
    const tried = new Set(this.tries).size;
    // (not with Babcia's quest: its strip is there, and the box is what counts then)
    this.hint.tally(this.left || this.boxOn || this.boxOpen ? null : '👟', Math.min(3, tried), 3);
    const on = new Set<string>();
    for (const p of this.pairs) if (!this.tries.includes(p.name)) { on.add('pair:' + p.name); this.shimmer.set('pair:' + p.name, () => p.o.position.clone().setY(p.o.position.y + 0.08), { size: 1.2 }); }
    if (boxReady) { on.add('box'); this.shimmer.set('box', () => this.box!.position.clone().setY(this.box!.position.y + 0.12), { kind: 'gold', size: 1.4 }); }
    this.shimmer.keep('', on);
    this.shimmer.update(dt, (st.height * st.ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
  }

  // ------------------------------------------------------------------ boxes, hooks, snapshot
  /** A thing's touch box on screen: its projected box grown to at least 64 px round its middle. */
  boxOf(o: THREE.Object3D, min = 64) {
    const st = this.ctx.stage;
    this.camera.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(o);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).project(this.camera);
      const sx = ((v.x + 1) / 2) * st.width, sy = ((1 - v.y) / 2) * st.height;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(min, x1 - x0), h = Math.max(min, y1 - y0);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  /** A world point on screen (column px). */
  screen(p: THREE.Vector3) {
    const st = this.ctx.stage;
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height, behind: v.z > 1 };
  }

  // ------------------------------------------------------------------ her iPad (src/game/ipad, docs/IPAD.md)
  private ipadH: IpadHost | null = null;
  /** The shoe store joins the iPad while she looks around the shelves. */
  ipadHost(): IpadHost {
    return (this.ipadH ??= {
      free: () => this.mode === 'shop' && !this.left && !this.cine.busy && !awayBusy(),
      body: () => ({ actor: this.her, stands: true }),
      here: () => 'shoe_store',
      // (under the counter, not over the shopkeeper)
      buttonTop: () => { const st = this.ctx.stage; return Math.round(st.height * 0.42); },
      go: () => {
        if (this.mode === 'box' || this.left) return 'later';
        this.leave();
        return 'ok';
      },
    });
  }

  snapshot() {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const p = this.her.object.position;
    return {
      scene: this.id, mode: this.mode, view: this.view, model: this.usingModel ? 'shoe_store.glb' : 'greybox',
      her: { x: r2(p.x), z: r2(p.z), clip: this.her.current }, clerk: this.clerk ? { loaded: true, clips: CLERK_PACK.filter((c) => this.clerk!.has(c)) } : null,
      boxOn: this.boxOn, boxOpen: this.boxOpen, tries: [...this.tries], gag: this.gag?.name ?? null, warnings: this.warnings.length,
      hint: this.hint.describe(), cine: { busy: this.cine.busy, arriving: this.cine.arriving, log: [...this.cine.log] },
    };
  }

  private hooks() {
    const self = this;
    return {
      scene: self,
      state: () => self.snapshot(),
      /** Touch boxes in column px: the pairs, the box, the poke things, "Bye!", her, the clerk; the play rect. */
      boxes() {
        const r = self.byeBtn.getBoundingClientRect(), c = self.ctx.stage.container.getBoundingClientRect();
        return {
          pairs: Object.fromEntries(self.pairs.map((p) => [p.name, { ...self.boxOf(p.o), raw: self.boxOf(p.o, 0) }])),
          box: self.box && self.box.parent === self.scene ? self.boxOf(self.box) : null,
          pokes: Object.fromEntries(self.pokes.map((o) => [o.name, self.boxOf(o)])),
          bye: { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height },
          her: self.boxOf(self.her.object, 0), clerk: self.clerk ? self.boxOf(self.clerk.object, 0) : null,
          stage: self.boxOf(self.room.getObjectByName('show_stage') ?? self.her.object, 0),
          playRect: self.ctx.stage.playRect(), thumbZone: self.ctx.stage.thumbZone(),
        };
      },
      /** Run the game for `seconds` of game time (no drawing). */
      fastForward(seconds: number) {
        const lt = (window as unknown as { __lt?: { tick: (dt: number, draw?: boolean) => void } }).__lt;
        for (let t = 0; t < seconds - 1e-9; t += 1 / 60) { if (lt) lt.tick(1 / 60, false); else self.update(1 / 60); }
        return self.snapshot();
      },
      warnings: () => [...self.warnings],
    };
  }
}
