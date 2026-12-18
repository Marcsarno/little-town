// The town: Arianna drives her kid car around one open map and visits places (docs/places/town.md).
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { Daylight } from '../../core/lights';
import { cloneModel, loadJson, loadModel, modelStatus } from '../../core/models';
import { seeded } from '../../core/rng';
import { placeSave, save, writeSave } from '../../core/save';
import { angleDelta, damp, tween } from '../../core/tween';
import type { Actor } from '../../game/actor';
import { Baxter } from '../../game/baxter';
import { makeArianna, makeBaxter } from '../../game/cast';
import { assist } from '../../game/quests/guide';
import { World } from '../../game/collision';
import { Fx } from '../../game/fx';
import { Shimmer } from '../../game/shimmer';
import type { Collider } from '../../game/house-data';
import { Player } from '../../game/player';
import type { GameScene } from '../../game/scene-manager';
import { Squishy } from '../../game/squishy';
import type { PlaceContext } from '../registry';
import { TownCamera } from './camera';
import { CAR_IDS, loadCar, type CarId, type CarRig } from './cars';
import { BUILTIN_PARK_AREA, builtinTown, defaultPickups, readTown, RoadGraph, projectOnRoad, type Area, type Pickup, type PlaceSpot, type TownData } from './data';
import { CarDriver } from './drive';
import { buildGreybox } from './greybox';
import { glowTexture, lookOf, signTexture } from './look';
import { Park } from './park';
import { AutoDrive } from './nav';
import { BAXTER_FACE, TownUi } from './ui';
import { readXmas, Xmas, type XmasSave } from './xmas';
import { XmasUi } from './xmas-ui';
import { greyTree, REAL_TREE, TreeLights } from './xmas-tree';
import './quest';
import type { IpadHost } from '../../game/ipad/host';
import { awayBusy } from '../../game/ipad/data';

type Mode = 'pick' | 'drive' | 'arrive' | 'hop' | 'out' | 'enter' | 'foot' | 'board' | 'gift';

export const CAR_R = 0.8;
const RING_R = 1.9;
/** Driving view is this much closer than the parked view (car about 75 px long on a 390 x 844 phone). */
const DRIVE_ZOOM = 1.5;
const PICK_CAR = 1.35;
const PICK_FOOT = 0.6;
const ARROW_GAP = 2.6;
const ARROWS = 220;

// the shared synth has no horn or boing yet: reach its private voices (request: make tone/noise public)
type Voice = (o: Record<string, unknown>) => void;
const voice = (name: 'tone' | 'noise'): Voice => (o) => (audio as unknown as Record<string, Voice | undefined>)[name]?.call(audio, o);
const tone = voice('tone');
const sfx = {
  horn() {
    for (const w of [0, 0.24]) {
      tone({ freq: 523, dur: 0.17, vol: 0.2, type: 'square', lp: 1600, when: w });
      tone({ freq: 659, dur: 0.17, vol: 0.14, type: 'square', lp: 1600, when: w });
    }
  },
  boing(k: number) {
    tone({ freq: 320, to: 95, dur: 0.32, vol: 0.18 + 0.15 * k, type: 'triangle' });
    tone({ freq: 150, to: 380, dur: 0.22, vol: 0.1, when: 0.1, type: 'sine' });
  },
};

interface Ring { place: PlaceSpot; group: THREE.Group; sign: THREE.Sprite; armed: boolean; glow: THREE.Mesh }
interface PickupView { p: Pickup; obj: THREE.Group; squishy: Squishy | null; got: boolean; t: number }
interface Slice extends Record<string, unknown> {
  car: string; day: number; got: string[]; parked: [number, number, number] | null; pending: number; xmas?: XmasSave;
  /** Places she went into today, and the park's things to do she played today (their shimmer is off until tomorrow). */
  visited?: string[]; toys?: string[];
}

/** Where the hips are, in the actor object's own frame (her current pose). */
function hipOffset(a: Actor) {
  const hip = a.model.getObjectByName('hips') ?? a.model.getObjectByName('body');
  if (!hip) return new THREE.Vector3(0, 0.35, 0);
  a.object.updateMatrixWorld(true);
  return a.object.worldToLocal(hip.getWorldPosition(new THREE.Vector3()));
}

export class TownScene implements GameScene {
  readonly id = 'town';
  readonly scene = new THREE.Scene();
  data!: TownData;
  usingModel = false;
  world!: World;
  private footWorld: World | null = null;
  private footSet: { colliders: Collider[]; bounds: [number, number, number, number] } | null = null;
  private graph!: RoadGraph;
  private cam!: TownCamera;
  private light!: Daylight;
  private fx!: Fx;
  private ui!: TownUi;
  private town!: THREE.Object3D;
  private rigs = {} as Record<CarId, CarRig>;
  car!: CarRig;
  driver!: CarDriver;
  girl!: Actor;
  dog!: Actor;
  private player: Player | null = null;
  private baxter: Baxter | null = null;
  /** The park on foot (friends and things to do); made when she gets out there, freed when she drives off. */
  park: Park | null = null;
  mode: Mode = 'drive';
  private modeTime = 0;
  rings: Ring[] = [];
  private pickups: PickupView[] = [];
  private parkArea: Area | null = null;
  private atRing: Ring | null = null;
  private slice!: Slice;
  private arrows!: THREE.InstancedMesh;
  private route: { x: number; z: number }[] = [];
  private routeTimer = 0;
  private time = 0;
  private left = false;
  private warnings: string[] = [];
  private hipOff = new THREE.Vector3(0, 0.08, 0);
  private stickFree = false;
  /** Christmas: the presents job, its DOM, and the town tree overlay (xmas.ts, xmas-ui.ts, xmas-tree.ts). */
  xmas!: Xmas;
  private xmasUi!: XmasUi;
  tree: TreeLights | null = null;
  /** Auto-drive (nav.ts): a tapped place, or Baxter's "Let's go!". */
  auto!: AutoDrive;
  /** The place the quest's next step is at (TownQuests sets it every frame): Baxter's "Let's go!" goes there. */
  questPlace: string | null = null;
  /** Seconds the car has stood with no finger on the stick ("Let's go!" waits for a calm moment). */
  private stillT = 2;
  private letsGoFor: string | null = null;
  private barkFor: string | null = null;
  private dogLook = 0;
  /** She steered herself this visit (the ghost thumb that shows how to drive stops for this visit). */
  private drivenOnce = false;
  /** The loot sparkle (src/game/shimmer.ts) on places to visit today and the park's things to do. */
  shimmer!: Shimmer;

  // ---- the quests' hooks (src/places/town/quest.ts sets them; the town calls them)
  /** The quest adapter's frame step. */
  questTick: ((dt: number) => void) | null = null;
  /** Where the arrows lead while no place is picked in "where to?" (a giver, the next ball, the pond). */
  questTarget: { x: number; z: number; color: number } | null = null;
  /** The car stops and the stick is ignored (a quest line is up). */
  questHold = false;
  /** A gentle top speed while ducks follow (m/s), or null. */
  questCap: number | null = null;
  /** No parking ring catches her (the duck parade). */
  questNoRings = false;
  /** The camera looks between the car and this point while held (a giver by the road). */
  questLook: { x: number; z: number } | null = null;
  /** questLook also while not held, as long as the car is slow (a giver waiting by the road). */
  questLookSoft = false;
  /** questLook while driving at any speed (a quest that leads the car: both stay in the picture). */
  questLookDrive = false;
  /** The big button pressed with a quest id ('q:...'). */
  questAction: ((id: string) => void) | null = null;
  /** The horn was honked. */
  questHorn: (() => void) | null = null;
  /** On foot in the park for a quest (Kite Day): the stick does not move her (the quest walks her), the park's
   *  things to do keep quiet, and the on-foot camera looks at `questFocus` when it is set. */
  questFoot = false;
  questFocus: { x: number; z: number; zoom: number } | null = null;
  /** A quest camera pose over the normal view (src/game/quests/camkit.ts), or null. `shift`: the lens shift as a share
   *  of the picture height (the view offset's y). */
  questView: { pos: THREE.Vector3; look: THREE.Vector3; fov: number; shift?: number } | null = null;
  /** The normal view of this frame (before questView), for the quest camera kit's base pose. */
  readonly questBase = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 32, shift: 0 };
  private questViewOn = false;
  private questScripted = false;

  constructor(private ctx: PlaceContext) {}

  get camera() {
    return this.cam.camera;
  }

  /** What the quest adapter needs of the town (its stage, the town's buttons, effects, roads). */
  questKit() {
    return {
      stage: this.ctx.stage, ui: this.ui, fx: this.fx, graph: this.graph, world: this.world,
      project: (x: number, y: number, z: number) => this.projectPoint(x, y, z),
      refreshHud: () => this.refreshHud(),
      mode: () => this.mode,
      input: this.ctx.input,
      foot: () => this.footWorld,
      camera: this.cam.camera,
    };
  }

  private warn = (m: string) => {
    this.warnings.push(m);
    console.warn('[art] ' + m);
  };

  // ------------------------------------------------------------------ load
  async load() {
    const [townAsset, townJson, girl, dog, ...cars] = await Promise.all([
      loadModel('town'), loadJson<unknown>('town.json'), makeArianna(), makeBaxter(),
      ...CAR_IDS.map((id) => loadCar(id, this.warn)),
    ]);
    CAR_IDS.forEach((id, i) => (this.rigs[id] = cars[i]));
    const fromJson = townJson ? readTown(townJson, this.warn) : null;
    if (townAsset && !fromJson) this.warn('town.glb found but town.json is missing or not usable; using the grey-box town');
    this.data = fromJson ?? builtinTown();
    this.parkArea = this.data.areas.find((a) => a.id === 'park') ?? this.guessParkArea();
    let colliders: Collider[];
    if (townAsset && fromJson) {
      this.town = cloneModel(townAsset);
      colliders = this.data.colliders;
      this.usingModel = true;
    } else {
      const g = buildGreybox(this.data, this.parkArea);
      this.town = g.root;
      colliders = g.colliders;
      this.data.colliders = colliders;
      modelStatus.town = 'placeholder';
    }
    if (!this.data.pickups.length) this.data.pickups = defaultPickups(this.data);
    this.scene.add(this.town);
    this.scene.background = new THREE.Color(0xbfe6ff);
    this.scene.fog = new THREE.Fog(0xbfe6ff, 70, 170);

    const { minX, minZ, maxX, maxZ } = this.data.bounds;
    const bounds: [number, number, number, number] = [minX, minZ, maxX, maxZ];
    this.world = new World(colliders, bounds, CAR_R);
    this.graph = new RoadGraph(this.data);
    this.cam = new TownCamera(bounds);
    this.light = new Daylight(this.scene, 18);
    this.light.sun.shadow.camera.far = 60;
    this.light.sun.shadow.camera.updateProjectionMatrix();
    this.fx = new Fx(this.scene);
    this.driver = new CarDriver(this.world, bounds, { boing: (k) => { sfx.boing(k); this.fx.burst(this.carPoint(0.9, 0.4), 0xffffff, 8); } });
    this.auto = new AutoDrive(this.world, this.graph, this.data, CAR_R, (x, z, yaw) => {
      this.driver.place(x, z, yaw);
      this.syncCar();
      this.cam.snap(this.driver.x, this.driver.z);
    });
    this.shimmer = new Shimmer(this.scene);

    this.girl = girl;
    this.dog = dog;
    for (const id of CAR_IDS) {
      this.rigs[id].root.visible = false;
      this.scene.add(this.rigs[id].root);
    }

    this.slice = placeSave<Slice>('town', { car: '', day: save.day, got: [], parked: null, pending: 0 });
    if (!Array.isArray(this.slice.got)) this.slice.got = [];
    if (typeof this.slice.pending !== 'number' || !(this.slice.pending >= 0)) this.slice.pending = 0;
    if (!Array.isArray(this.slice.visited)) this.slice.visited = [];
    if (!Array.isArray(this.slice.toys)) this.slice.toys = [];
    if (this.slice.day !== save.day) { this.slice.day = save.day; this.slice.got = []; this.slice.visited = []; this.slice.toys = []; }

    this.buildRings();
    this.buildPickups();
    this.buildArrows();
    this.ui = new TownUi(this.ctx.stage.container, this.data.places);
    this.ui.on('pick', (id) => this.pickCar(id));
    this.ui.on('horn', () => this.horn());
    this.ui.on('where', (id) => {
      this.routeTimer = 0;
      if (!id) this.route = [];
      // the picked place changed (cleared on arrival, or another place): auto-drive to the old one ends
      if (this.auto.active && this.auto.goal?.id !== id) this.auto.stop(id ? 'other place' : 'cleared');
    });
    this.ui.on('go', (id) => this.goTo(id));
    this.ui.on('adopt', (pid, cx, cy) => { const g = this.ctx.stage.toGame(cx, cy); this.ctx.input.adopt(pid, g.x, g.y); });
    this.buildXmas();

    // where the car starts
    const from = typeof this.ctx.opts.from === 'string' ? this.data.places.find((p) => p.id === this.ctx.opts.from) : undefined;
    const spawn = this.data.spawns.find((s) => s.id === 'home_driveway')!;
    if (from && from.id !== 'home') this.driver.place(from.park[0], from.park[1], this.roadYaw(from.park[0], from.park[1]));
    else if (!from && Array.isArray(this.slice.parked) && this.slice.parked.length === 3 && this.slice.parked.every(Number.isFinite))
      this.driver.place(this.slice.parked[0], this.slice.parked[1], this.slice.parked[2]);
    else this.driver.place(spawn.pos[0], spawn.pos[1], spawn.yaw);
    for (const r of this.rings) r.armed = Math.hypot(r.place.park[0] - this.driver.x, r.place.park[1] - this.driver.z) > RING_R + 1;
    // she just came out of the place whose ring the car stands in (home through the garage too): been there today
    for (const r of this.rings) if (!r.armed && !this.slice.visited!.includes(r.place.id)) this.slice.visited!.push(r.place.id);

    const chosen = CAR_IDS.includes(this.slice.car as CarId) ? (this.slice.car as CarId) : null;
    this.useCar(chosen ?? 'jeep');
    this.mode = chosen && !this.ctx.opts.pickCar ? 'drive' : 'pick';
    this.syncCar();
  }

  /** Christmas: the present stand and job, and the town tree's lights (the "Lights" game is in the park). */
  private buildXmas() {
    const st = this.slice;
    st.xmas = readXmas(st.xmas, save.day);
    this.xmasUi = new XmasUi(this.ui.root, this.ctx.stage.container);
    this.xmas = new Xmas({
      scene: this.scene, data: this.data, world: this.world, graph: this.graph, fx: this.fx, ui: this.xmasUi, driver: this.driver,
      car: () => this.car, save: st.xmas, write: () => writeSave(),
      addStars: (n) => { this.slice.pending += n; writeSave(); this.refreshHud(); },
      playRect: () => this.ctx.stage.playRect(), width: () => this.ctx.stage.width,
      project: (x, y, z) => this.projectPoint(x, y, z),
    });
    const spec = this.usingModel ? REAL_TREE : this.parkArea ? greyTree(this.parkArea.rect) : null;
    if (spec) {
      this.tree = new TreeLights(this.scene, spec, {
        isLit: () => st.xmas!.treeDay === save.day,
        onLit: () => {
          const first = st.xmas!.treeDay !== save.day;
          st.xmas!.treeDay = save.day;
          if (first) { st.pending++; this.refreshHud(); }
          writeSave();
          return first;
        },
      });
    }
  }

  /** A world point on the screen, column px (null when behind the camera). */
  private projectPoint(x: number, y: number, z: number) {
    const st = this.ctx.stage;
    this.cam.camera.updateMatrixWorld();
    const v = new THREE.Vector3(x, y, z).project(this.cam.camera);
    if (v.z > 1) return null;
    return { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height };
  }

  /** The green she may walk on when town.json has no `areas`. */
  private guessParkArea(): Area | null {
    const p = this.data.places.find((q) => q.id === 'park');
    if (!p) return null;
    const b = BUILTIN_PARK_AREA.rect;
    const builtinDoor = builtinTown().places.find((q) => q.id === 'park')!.door;
    if (Math.hypot(p.door[0] - builtinDoor[0], p.door[1] - builtinDoor[1]) < 1) return { id: 'park', rect: [...b] as Area['rect'] };
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const cx = p.door[0] - fx * 10, cz = p.door[1] - fz * 10;
    return { id: 'park', rect: [cx - 8, cz - 10, cx + 8, cz + 10] };
  }

  /** Heading along the road nearest a point, pointing toward the middle of town. */
  private roadYaw(x: number, z: number) {
    const n = this.graph.nearest(x, z);
    const r = this.data.roads[n.ri];
    let yaw = Math.atan2(r.b[0] - r.a[0], r.b[1] - r.a[1]);
    if (Math.sin(yaw) * -x + Math.cos(yaw) * -z < 0) yaw += Math.PI;
    return yaw;
  }

  private buildRings() {
    const ringGeo = new THREE.RingGeometry(RING_R - 0.38, RING_R, 48).rotateX(-Math.PI / 2);
    const wallGeo = new THREE.CylinderGeometry(RING_R, RING_R, 1, 48, 1, true);
    for (const p of this.data.places) {
      const look = lookOf(p.id, p.name);
      const g = new THREE.Group();
      g.position.set(p.park[0], 0, p.park[1]);
      g.name = 'ring_' + p.id;
      const disc = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: look.color, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }));
      disc.position.y = 0.06;
      const glow = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({ color: look.color, alphaMap: glowTexture(), transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      glow.position.y = 0.5;
      const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture(p.id, p.name), toneMapped: false, depthWrite: false }));
      sign.scale.set(2.4, 2.4, 1);
      // over the way in (toward the door), so it never covers the car in the ring
      const tx = p.door[0] - p.park[0], tz = p.door[1] - p.park[1], tl = Math.hypot(tx, tz) || 1;
      const off = Math.min(3, tl);
      sign.position.set((tx / tl) * off, 3.0, (tz / tl) * off - 1.2);
      sign.renderOrder = 2;
      g.add(disc, glow, sign);
      this.scene.add(g);
      this.rings.push({ place: p, group: g, sign, armed: true, glow });
    }
  }

  private buildPickups() {
    const pts: THREE.Vector2[] = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + Math.PI / 2, r = k % 2 ? 0.2 : 0.45;
      pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
    const starGeo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.12, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
    starGeo.center();
    const starMat = new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffa800, emissiveIntensity: 0.45, roughness: 0.3, metalness: 0.2 });
    const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.32, roughness: 0.05, depthWrite: false });
    const bubbleGeo = new THREE.SphereGeometry(0.55, 24, 16);
    const rng = seeded(save.day * 17 + 3);
    for (const p of this.data.pickups) {
      // never inside something solid (the car could not reach it)
      const free = this.world.nearestFree(p.pos[0], p.pos[1]);
      if (Math.hypot(free.x - p.pos[0], free.z - p.pos[1]) > 2) continue;
      const obj = new THREE.Group();
      obj.position.set(free.x, 0, free.z);
      let squishy: Squishy | null = null;
      if (p.kind === 'star') {
        const s = new THREE.Mesh(starGeo, starMat);
        s.position.y = 0.9;
        s.castShadow = true;
        obj.add(s);
      } else {
        squishy = new Squishy(p.id, [0, 0.2, 0], rng);
        const inner = new THREE.Group();
        inner.scale.setScalar(2.4);
        inner.add(squishy.object);
        const bubble = new THREE.Mesh(bubbleGeo, bubbleMat);
        bubble.position.y = 0.75;
        bubble.name = 'bubble';
        obj.add(inner, bubble);
      }
      const got = this.slice.got.includes(p.id);
      obj.visible = !got;
      this.scene.add(obj);
      this.pickups.push({ p, obj, squishy, got, t: rng() * 6 });
    }
  }

  private buildArrows() {
    const geo = new THREE.ConeGeometry(0.5, 0.9, 3).rotateX(Math.PI / 2).scale(1, 0.12, 1);
    this.arrows = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, toneMapped: false }), ARROWS);
    this.arrows.count = 0;
    this.arrows.frustumCulled = false;
    this.scene.add(this.arrows);
  }

  // ------------------------------------------------------------------ cars and seats
  private useCar(id: CarId) {
    for (const c of CAR_IDS) this.rigs[c].root.visible = c === id;
    this.car = this.rigs[id];
    this.xmas?.mount(this.car);
    this.seatPeople();
  }

  private seatPeople() {
    const g = this.girl, d = this.dog;
    this.car.seat.add(g.object);
    g.object.position.set(0, 0, 0);
    g.object.rotation.set(0, 0, 0);
    g.yaw = 0;
    g.rest = 'drive';
    g.play('drive', 1, 0);
    g.update(0);
    this.hipOff.copy(hipOffset(g));
    g.object.position.copy(this.hipOff).negate();
    const dogSeat = this.car.dogSeat ?? this.car.seat;
    dogSeat.add(d.object);
    d.object.position.set(this.car.dogSeat ? 0 : 0, this.car.dogSeat ? 0 : 0.02, this.car.dogSeat ? 0 : -0.45);
    d.object.rotation.set(0, 0, 0);
    d.yaw = 0;
    d.rest = 'sit';
    d.play('sit');
  }

  /** A quest that hopped her out while the car stood puts her back in her seat (bigsquish.ts). */
  questSeat() {
    this.seatPeople();
  }

  pickCar(id: CarId) {
    if (!CAR_IDS.includes(id) || this.left) return false;
    if (this.car.id !== id) this.useCar(id);
    this.slice.car = id;
    writeSave();
    audio.pop(1.2);
    this.ui.showPicker(false);
    if (this.mode === 'pick') this.setMode('drive');
    return true;
  }

  private setMode(m: Mode) {
    this.mode = m;
    this.modeTime = 0;
    this.ui.setDriving(m === 'drive');
    this.driver.hold = m !== 'drive';
    if (m === 'drive') this.driver.pull = null;
    this.ui.setAction(null);
    this.ui.hideHorn(false);
    if (this.xmas) this.xmas.offered = false;
  }

  horn() {
    if (this.mode !== 'drive') return false;
    sfx.horn();
    this.ui.honk();
    this.driver.pitch.kick(0.15);
    this.questHorn?.();
    return true;
  }

  /** A point in world space relative to the car (forward f, up y). */
  private carPoint(f: number, y: number) {
    return new THREE.Vector3(this.driver.x + Math.sin(this.driver.yaw) * f, y, this.driver.z + Math.cos(this.driver.yaw) * f);
  }

  private syncCar() {
    const r = this.car.root;
    r.position.set(this.driver.x, 0.02, this.driver.z);
    r.rotation.y = this.driver.yaw;
  }

  // ------------------------------------------------------------------ enter / exit
  enter() {
    this.renderCarPictures();
    if (this.mode === 'pick') this.ui.showPicker(true, (this.slice.car as CarId) || null);
    else this.setMode('drive');
    this.ui.on('action', (id) => void (id.startsWith('q:') ? this.questAction?.(id) : id === 'goin' ? this.goIn() : id === 'getout' ? this.getOut() : id === 'xmaspick' ? this.pickPresents() : id === 'letsgo' ? this.letsGo() : this.backToCar()));
    this.frameCam();
    this.cam.snap(this.driver.x, this.driver.z);
    this.light.follow(this.cam.target);
    this.refreshHud();
    (window as unknown as { __town: unknown }).__town = this.hooks();
  }

  /** Draw each car once into a picture for the picker (rendered on the game canvas while faded out). */
  private renderCarPictures() {
    const r = this.ctx.stage.renderer;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe9f6ff);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb0a0a0, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(2, 4, 3);
    scene.add(sun);
    // a 4:3 patch at the bottom of the (tall) canvas: the pictures are always 4:3, whatever the column
    const W = r.domElement.width, H = r.domElement.height, pr = r.getPixelRatio();
    const vw = W / pr, vh = (W * 3) / 4 / pr;
    const cam = new THREE.PerspectiveCamera(30, 4 / 3, 0.1, 20);
    const pics: Partial<Record<CarId, string>> = {};
    for (const id of CAR_IDS) {
      const rig = this.rigs[id];
      const parent = rig.root.parent, vis = rig.root.visible;
      const pos = rig.root.position.clone(), rot = rig.root.rotation.y;
      scene.add(rig.root);
      rig.root.position.set(0, 0, 0);
      rig.root.rotation.y = 0.6;
      rig.root.visible = true;
      cam.position.set(1.6, 1.2, 2.75);
      cam.lookAt(0, 0.45, 0);
      try {
        r.setViewport(0, 0, vw, vh);
        r.render(scene, cam);
        const c = document.createElement('canvas');
        c.width = 320; c.height = 240;
        c.getContext('2d')!.drawImage(r.domElement, 0, H - vh * pr, W, vh * pr, 0, 0, 320, 240);
        pics[id] = c.toDataURL('image/png');
      } catch { /* no picture: the card shows its name */ }
      r.setViewport(0, 0, W / pr, H / pr);
      parent?.add(rig.root);
      rig.root.position.copy(pos);
      rig.root.rotation.y = rot;
      rig.root.visible = vis;
    }
    this.ui.setPictures(pics);
  }

  private refreshHud() {
    this.ctx.hud.setCounts({ stars: save.stars + this.slice.pending, squishies: save.squishies, day: save.day });
  }

  exit() {
    this.ctx.input.release();
    this.ctx.hud.setAction(null);
  }

  dispose() {
    this.freePark();
    this.shimmer.dispose();
    this.xmas?.dispose();
    this.xmasUi?.dispose();
    this.tree?.dispose();
    this.ui.dispose();
    this.fx.dispose();
    for (const pk of this.pickups) pk.squishy?.dispose();
    if (!this.usingModel) this.town.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    });
    this.light.sun.shadow.map?.dispose();
    const w = window as unknown as { __town?: unknown };
    if (w.__town && (w.__town as { scene: unknown }).scene === this) delete w.__town;
  }

  // ------------------------------------------------------------------ arriving and going in
  /**
   * The car reaches a place's ring: it rolls softly to the parking spot and the ONE big button shows at once:
   * "Go in" + the place's name (a shop, school, the gym, the tennis club, home), or "Get out" at the park (where
   * she walks around). She stays in the car: Go in is one tap straight into the place (no getting out, no
   * walking to the door); pushing the stick again drives on. Mode 'arrive' while the car settles, then 'out'.
   */
  private arrive(r: Ring) {
    // the car drove itself here: it straightens up along the road as it parks (a hand-parked car stays as she left it)
    let yaw: number | null = null;
    if (this.auto.active) {
      const n = this.graph.nearest(r.place.park[0], r.place.park[1]);
      const road = this.data.roads[n.ri];
      if (n.d < road.width / 2) {
        const a = Math.atan2(road.b[0] - road.a[0], road.b[1] - road.a[1]);
        yaw = Math.abs(angleDelta(this.driver.yaw, a)) < Math.PI / 2 ? a : a + Math.PI;
      }
    }
    this.auto.stop('arrived');
    this.atRing = r;
    r.armed = false;
    if (this.ui.selected === r.place.id) this.ui.toggleWhere(null);
    this.setMode('arrive');
    this.driver.pull = { x: r.place.park[0], z: r.place.park[1], yaw };
    this.showPlaceButton(r.place);
    audio.ding(1.2);
  }

  private showPlaceButton(p: PlaceSpot) {
    const look = lookOf(p.id, p.name);
    if (p.id === 'park') this.ui.setAction('getout', look.icon, 'Get out', p.name);
    else this.ui.setAction('goin', look.icon, 'Go in', p.name);
  }

  /** She pushed the stick again while parked: drive on (the rings here stay off until she is clear of them). */
  private resumeDrive() {
    for (const r of this.rings) if (Math.hypot(r.place.park[0] - this.driver.x, r.place.park[1] - this.driver.z) < RING_R + 1) r.armed = false;
    this.atRing = null;
    this.setMode('drive');
  }

  /**
   * A free spot beside the car, clear of it (the camera looks from the south, so a car's side hides the legs of
   * someone standing close behind it: the spot is a whole stride past the car's side, and `towards` picks the side).
   * `faceCamera` prefers the side toward the camera (south), where nothing stands between her and the picture.
   */
  private besideCar(towards: [number, number], faceCamera = false) {
    const d = this.driver, rx = Math.cos(d.yaw), rz = -Math.sin(d.yaw);
    let side = Math.sign((towards[0] - d.x) * rx + (towards[1] - d.z) * rz) || 1;
    if (faceCamera && Math.abs(rz) > 0.3) side = Math.sign(rz) || 1;
    const off = this.car.width / 2 + 1.15;
    const tries: [number, number][] = [[side * rx * off, side * rz * off], [-side * rx * off, -side * rz * off], [-Math.sin(d.yaw) * 2.2, -Math.cos(d.yaw) * 2.2]];
    for (const [ox, oz] of tries) if (this.world.overlap(d.x + ox, d.z + oz, 0.35) === 0) return { x: d.x + ox, z: d.z + oz };
    return { x: d.x + tries[0][0], z: d.z + tries[0][1] };
  }

  /** The park only: "Get out" hops her and Baxter out beside the car and she is on foot (park.ts). */
  async getOut() {
    const r = this.atRing;
    if ((this.mode !== 'out' && this.mode !== 'arrive') || !r || r.place.id !== 'park' || this.left) return;
    this.setMode('hop');
    this.markVisited(r.place.id);
    const g = this.girl, d = this.dog;
    const spot = this.besideCar(r.place.door, true);
    const from = g.object.getWorldPosition(new THREE.Vector3());
    const dFrom = d.object.getWorldPosition(new THREE.Vector3());
    this.scene.attach(g.object);
    this.scene.attach(d.object);
    for (const a of [g, d]) { a.object.rotation.set(0, 0, 0); a.yaw = this.driver.yaw; }
    g.rest = 'idle';
    d.rest = 'idle';
    g.play('idle');
    void d.playOnce('jump');
    const dogTo = { x: spot.x - Math.sin(this.driver.yaw) * 0.7, z: spot.z - Math.cos(this.driver.yaw) * 0.7 };
    audio.whoosh(1.2);
    await tween(0.55, (k) => {
      const arc = Math.sin(Math.PI * k);
      g.object.position.set(from.x + (spot.x - from.x) * k, from.y * (1 - k) + arc * 0.45, from.z + (spot.z - from.z) * k);
      d.object.position.set(dFrom.x + (dogTo.x - dFrom.x) * k, dFrom.y * (1 - k) + arc * 0.35, dFrom.z + (dogTo.z - dFrom.z) * k);
    });
    audio.pop(0.9);
    g.yaw = Math.atan2(r.place.door[0] - spot.x, r.place.door[1] - spot.z);
    if (this.left) return;
    this.startFoot();
  }

  private async hopIn() {
    this.freePark();
    this.setMode('hop');
    this.player = null;
    this.baxter = null;
    const g = this.girl, d = this.dog;
    g.stop();
    d.stop();
    const gFrom = g.object.position.clone(), dFrom = d.object.position.clone();
    const seatW = this.car.seat.localToWorld(this.hipOff.clone().negate());
    const dogSeat = (this.car.dogSeat ?? this.car.seat).localToWorld(new THREE.Vector3(0, 0, this.car.dogSeat ? 0 : -0.45));
    g.yaw = d.yaw = this.driver.yaw;
    audio.whoosh(1.4);
    await tween(0.5, (k) => {
      const arc = Math.sin(Math.PI * k);
      g.object.position.lerpVectors(gFrom, seatW, k).y += arc * 0.5;
      d.object.position.lerpVectors(dFrom, dogSeat, k).y += arc * 0.4;
    });
    this.seatPeople();
    audio.pop(1.1);
    if (this.left) return;
    for (const r of this.rings) if (Math.hypot(r.place.park[0] - this.driver.x, r.place.park[1] - this.driver.z) < RING_R + 1) r.armed = false;
    this.atRing = null;
    this.setMode('drive');
  }

  /** "Go in": one tap, straight into the place (the scene change fades; no getting out, no walk to the door). */
  async goIn() {
    const r = this.atRing;
    if ((this.mode !== 'out' && this.mode !== 'arrive') || !r || r.place.id === 'park' || this.left) return;
    this.setMode('enter');
    this.markVisited(r.place.id);
    audio.pop(1.2);
    await tween(0.25, () => {});
    this.leave(r.place.id);
  }

  private leave(next: string) {
    if (this.left) return;
    this.left = true;
    const r = this.atRing;
    this.slice.parked = r ? [r.place.park[0], r.place.park[1], this.driver.yaw] : [this.driver.x, this.driver.z, this.driver.yaw];
    const stars = this.slice.pending;
    this.slice.pending = 0;
    writeSave();
    this.ui.setAction(null);
    this.ctx.leave({ stars, next });
  }

  // ------------------------------------------------------------------ on foot in the park
  private startFoot() {
    const a = this.parkArea!.rect;
    const d = this.driver;
    const x0 = Math.min(a[0], d.x - 2.5), z0 = Math.min(a[1], d.z - 2.5), x1 = Math.max(a[2], d.x + 2.5), z1 = Math.max(a[3], d.z + 2.5);
    const near = this.world === null ? [] : this.data.colliders.filter((c) => {
      const r = c.t === 'circle' ? c.r : Math.hypot(c.w, c.d) / 2;
      return c.x + r > x0 && c.x - r < x1 && c.z + r > z0 && c.z - r < z1;
    });
    near.push({ t: 'box', x: d.x, z: d.z, w: this.car.width, d: this.car.length, rot: d.yaw });
    this.footWorld = new World(near, [x0, z0, x1, z1]);
    this.footSet = { colliders: near, bounds: [x0, z0, x1, z1] };
    this.player = new Player(this.girl, this.footWorld);
    this.baxter = new Baxter(this.dog, this.footWorld);
    this.player.place(this.girl.object.position.x, this.girl.object.position.z, this.girl.yaw);
    this.baxter.place(this.dog.object.position.x, this.dog.object.position.z, this.dog.yaw);
    this.setMode('foot');
    this.ui.setAction('backcar', '🚗', 'Get in');
    void this.baxter.celebrate();
    this.park = new Park({
      scene: this.scene, stage: this.ctx.stage, camera: () => this.cam.camera, player: this.player, baxter: this.baxter, world: this.footWorld,
      fx: this.fx, town: this.town, uiRoot: this.ui.root, real: this.usingModel, area: [...a] as [number, number, number, number],
      addStar: () => { this.slice.pending++; writeSave(); this.refreshHud(); },
      tree: this.tree,
    });
    void this.park.load();
  }

  /** What the last park visit freed (tests). */
  parkGone: Record<string, unknown> | null = null;
  private freePark() {
    if (!this.park) return;
    this.park.dispose();
    const d = this.park.describe();
    this.parkGone = { freed: d.freed, loaded: d.loaded, starsThisVisit: d.starsThisVisit };
    this.park = null;
  }

  async backToCar() {
    if (this.mode !== 'foot' || this.left) return;
    this.park?.end('car');
    this.setMode('board');
    const spot = this.besideCar([this.girl.object.position.x, this.girl.object.position.z]);
    // she walks (briskly) the whole way round the walls and the people, then hops in from beside the car: a short
    // time limit used to cut the walk and hop her across the park from wherever she was
    const g = this.girl.object.position;
    let from: { x: number; z: number } = { x: g.x, z: g.z };
    const wp: { x: number; z: number }[] = [];
    // the way is planned on a copy of the park's ground with the people in it as obstacles (a corridor one person
    // fills is then not taken); with no way round, the plain ground and the side-steps below do their best
    const fs = this.footSet;
    const plan = fs && this.park ? new World([...fs.colliders, ...this.park.bodyColliders(0.35)], fs.bounds) : this.footWorld;
    const planned = plan ? plan.path(from, spot) : [];
    for (const q of planned.length ? planned : this.footWorld ? this.footWorld.path(from, spot) : []) wp.push(q);
    if (!wp.length) wp.push(spot);
    for (const q of wp) {
      for (const r of this.park ? this.park.detour(from, q) : [q]) {
        await Promise.race([this.girl.moveTo(r.x, r.z, 3.0, this.footWorld), tween(Math.hypot(r.x - from.x, r.z - from.z) / 2 + 1.5, () => {})]);
        if (this.left) return;
        from = { x: this.girl.object.position.x, z: this.girl.object.position.z };
      }
    }
    await this.hopIn();
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    this.time += dt;
    this.modeTime += dt;
    this.ui.tick(dt);
    const stick = this.ctx.input.stick;
    const d = this.driver;
    const px = d.x, pz = d.z;
    if (this.mode === 'drive') d.hold = this.questHold;
    // the joystick wins at once: a finger on it and auto-drive lets go (no fight for the wheel)
    const touching = this.ctx.input.stickAt !== null || Math.hypot(stick.x, stick.y) > 0.15;
    if (this.auto.active && touching && this.mode === 'drive') this.auto.stop('stick');
    d.auto = this.mode === 'drive' && this.auto.active ? this.auto.steer(dt, d, this.questHold) : null;
    d.update(dt, this.mode === 'drive' ? stick : { x: 0, y: 0 });
    if (this.questCap !== null && d.v > this.questCap) d.v = this.questCap;
    this.syncCar();
    this.car.pose(d.rolled, d.steerVis, d.roll.x, d.pitch.x);
    for (const l of this.car.lights) l.visible = true;

    switch (this.mode) {
      case 'drive': {
        // Christmas: a ring of the present job catches her first (the car stops gently, a present hops out)
        const gift = this.xmas.stopAt(d.x, d.z);
        if (gift) { this.setMode('gift'); this.xmas.begin(gift); break; }
        for (const r of this.rings) {
          const dist = Math.hypot(r.place.park[0] - d.x, r.place.park[1] - d.z);
          if (!r.armed && dist > RING_R + 1) r.armed = true;
          // over the middle of the ring, or slowing down inside it (just passing by along the lane does not stop her)
          // (the place picked in "where to?" catches her anywhere in its ring; with another place picked, a ring only
          // catches her if she slows down in it)
          const target = this.ui.selected === r.place.id, other = this.ui.selected !== null && !target;
          const inRing = dist < RING_R * 0.85, slow = Math.abs(d.v) < 3;
          // while a quest's arrows lead (nothing picked) a ring only catches her if she stops in it: driving past to a ball is not a visit
          const questing = !!this.questTarget && this.ui.selected === null;
          const wants = target || (questing ? Math.abs(d.v) < 0.8 : slow || (!other && dist < 1.0));
          // while the car drives itself only its own place's ring catches it (slowing for a corner is not a stop)
          const passing = this.auto.active && !target;
          if (r.armed && inRing && !this.questNoRings && wants && !passing) { this.arrive(r); break; }
        }
        break;
      }
      case 'gift':
        if (!this.xmas.busy) this.setMode('drive');
        break;
      case 'arrive': {
        const r = this.atRing!;
        const dist = Math.hypot(r.place.park[0] - d.x, r.place.park[1] - d.z);
        if ((Math.abs(d.v) < 0.05 && dist < 0.35) || this.modeTime > 3) {
          // parked: the same button stays (setMode clears it)
          this.setMode('out');
          this.stickFree = false;
          this.showPlaceButton(r.place);
        }
        break;
      }
      case 'out':
        // a new push (her thumb let go first) drives on
        if (Math.hypot(stick.x, stick.y) < 0.2) this.stickFree = true;
        else if (this.stickFree && this.modeTime > 0.6 && Math.hypot(stick.x, stick.y) > 0.4) this.resumeDrive();
        break;
    }
    this.ipadTripStep();

    // people
    if (this.player && this.mode === 'foot') {
      // a quest walks her (Kite Day): her own stick waits
      if (this.questFoot) this.player.scripted = true;
      else if (this.questScripted) this.player.scripted = false;
      this.questScripted = this.questFoot;
      this.player.update(dt, this.park ? this.park.filter(stick) : stick);
    } else {
      this.girl.update(dt);
      if (this.girl.object.parent === this.car.seat) {
        // keep her hips on the seat whatever the clip does
        this.hipOff.lerp(hipOffset(this.girl), 0.2);
        this.girl.object.position.copy(this.hipOff).negate();
      }
    }
    if (this.baxter && (this.mode === 'foot' || this.mode === 'board')) this.baxter.update(dt, this.girl.object.position, this.girl.speed);
    else this.dog.update(dt);
    if (this.park && (this.mode === 'foot' || this.mode === 'board')) this.park.update(dt, this.mode === 'foot' && !this.questFoot, this.questFoot ? { x: 0, y: 0 } : stick);

    this.updatePickups(dt);
    this.questTick?.(dt);
    this.updateRings(dt);
    this.updateXmas(dt);
    this.updateNav(dt, touching);
    this.updateShimmer(dt);
    this.updateGuide(dt);
    this.ui.layoutSheet();
    this.fx.update(dt);

    // camera
    this.frameCam();
    this.cam.zoomWish = this.mode === 'drive' ? DRIVE_ZOOM : 1;
    if (this.mode === 'foot' || this.mode === 'board') {
      this.cam.foot = Math.min(1, this.cam.foot + dt * 1.5);
      const p = this.girl.object.position;
      // in the park the camera comes close (she stays big) and frames what she is doing
      const v = (this.questFoot ? this.questFocus : null) ?? this.park?.view() ?? { x: p.x, z: p.z, zoom: 1 };
      this.cam.zoomWish = 1 + (v.zoom - 1) * this.cam.foot;
      this.cam.update(dt, v.x, v.z, 0, 0);
    } else if (this.questLook && this.mode === 'drive' && (this.questHold || this.questLookDrive || (this.questLookSoft && Math.abs(d.v) < 2.5))) {
      // a quest line by the road: the car and who talks both in the picture (someone south of the car: the car higher up)
      this.cam.foot = Math.max(0, this.cam.foot - dt * 1.5);
      this.cam.spotWish = this.questLook.z > d.z + 1 ? 0.45 : 0.6;
      this.cam.update(dt, (d.x + this.questLook.x) / 2, (d.z + this.questLook.z) / 2, 0, 0);
    } else if (this.atRing && this.mode !== 'drive') {
      // parked at a place: aim between the car and the door so the door (and its sign) stays in the play rect
      this.cam.foot = Math.max(0, this.cam.foot - dt * 1.5);
      const door = this.atRing.place.door;
      // a door behind the car (south of it, as in the grey-box town) needs the car higher on the screen
      this.cam.spotWish = door[1] > d.z + 1 ? 0.45 : 0.74;
      // the car keeps to the middle third of the picture sideways, and the door stays in it too: the camera leans toward
      // the door by 12% of the picture's width and, when the door is far to the side (the garden door of home is 8.5 m
      // away: half-way would push the car to the screen edge), pulls back until both fit
      const dx = door[0] - d.x, viewW = Math.max(11, Math.abs(dx) / 0.56);
      this.cam.zoomWish = 11 / viewW;
      this.cam.update(dt, d.x + Math.sign(dx) * Math.min(Math.abs(dx) / 2, viewW * 0.12), (d.z + door[1]) / 2, 0, 0);
    } else {
      this.cam.foot = Math.max(0, this.cam.foot - dt * 1.5);
      this.cam.spotWish = 0.74;
      this.cam.update(dt, d.x, d.z, (d.x - px) / Math.max(dt, 1e-4), (d.z - pz) / Math.max(dt, 1e-4));
    }
    this.applyQuestView();
    this.light.follow(this.cam.target);
  }

  /** The quest camera over the normal view (the normal one is kept in questBase first). */
  private applyQuestView() {
    const c = this.cam.camera, b = this.questBase;
    if (!this.questViewOn) b.fov = c.fov;
    b.pos.copy(c.position);
    b.look.copy(this.cam.target);
    b.shift = c.view ? c.view.offsetY / Math.max(1, c.view.fullHeight) : 0;
    const v = this.questView;
    if (v) {
      const st = this.ctx.stage;
      c.position.copy(v.pos);
      c.lookAt(v.look);
      c.fov = v.fov;
      c.setViewOffset(st.width, st.height, 0, (v.shift ?? 0) * st.height, st.width, st.height);
      c.updateMatrixWorld();
      this.questViewOn = true;
    } else if (this.questViewOn) {
      c.fov = b.fov;
      c.updateProjectionMatrix();
      this.questViewOn = false;
    }
  }

  /** Give the camera the column size and the play rect (portrait framing). */
  private frameCam() {
    const st = this.ctx.stage;
    this.cam.frame(st.width, st.height, st.playRect());
  }

  // ------------------------------------------------------------------ auto-drive and Baxter the navigator
  /** The place the car is going to: auto-drive's goal, else the quest's place (Baxter's), else the one picked. */
  navPlace(): PlaceSpot | null {
    const id = this.auto.active ? this.auto.goal!.id : this.questPlace ?? this.ui.selected;
    return id ? this.data.places.find((p) => p.id === id) ?? null : null;
  }

  /**
   * Drive there by itself (a place picture in "Where to?", Baxter's "Let's go!", the test hook `go`). From
   * anywhere the car can be; the joystick takes over at once. False if the car cannot go now.
   */
  goTo(id: string) {
    const p = this.data.places.find((q) => q.id === id);
    if (!p || this.mode !== 'drive' || this.left) return false;
    if (this.ui.selected !== id) this.ui.toggleWhere(id);
    // already standing in its ring (back in the car at that place): it catches her at once
    const r = this.rings.find((q) => q.place.id === id);
    if (r && Math.hypot(p.park[0] - this.driver.x, p.park[1] - this.driver.z) < RING_R + 1) r.armed = true;
    const look = lookOf(p.id, p.name);
    this.auto.start({ id, name: p.name, icon: look.icon, color: look.color, x: p.park[0], z: p.park[1] }, { x: this.driver.x, z: this.driver.z });
    this.stillT = 0;
    audio.pop(1.3, 0.16);
    return true;
  }

  /** Baxter's "Let's go!": off to the quest's place (he barks, happy). */
  private letsGo() {
    const p = this.questPlace;
    if (!p || !this.goTo(p)) return false;
    audio.bark();
    void this.dog.playOnce('bark');
    this.ui.setAction(null);
    this.ui.hideHorn(false);
    this.letsGoFor = null;
    return true;
  }

  /**
   * Every frame: the auto-drive badge and fade, Baxter in the passenger seat looking toward the place, his happy
   * bark when they get close, and the ONE "Let's go!" button when the quest's next step is at a place in town and
   * the car stands (on arrival in town, or after she stopped driving herself for a moment).
   */
  private updateNav(dt: number, touching: boolean) {
    const d = this.driver, ui = this.ui;
    const auto = this.auto.active && this.mode === 'drive';
    ui.setAutoBadge(auto ? this.auto.goal : null, d.steerVis);
    ui.setFade(this.auto.fade);
    // Baxter the navigator is part of the guide: off in the hook-driven test suites unless they ask (docs/INTERACTION.md)
    const qp = this.questPlace && assist.on ? this.data.places.find((p) => p.id === this.questPlace) ?? null : null;
    this.stillT = touching || Math.abs(d.v) > 0.6 ? 0 : this.stillT + dt;
    const far = qp ? Math.hypot(qp.park[0] - d.x, qp.park[1] - d.z) > RING_R + 1 : false;
    const free = ui.actionId === null || ui.actionId === 'letsgo';
    const show = !!qp && far && this.mode === 'drive' && !this.auto.active && !this.questHold && this.stillT > 1 && free && !ui.whereOpen && !ui.pickerOpen;
    if (show && (ui.actionId !== 'letsgo' || this.letsGoFor !== qp!.id)) {
      const look = lookOf(qp!.id, qp!.name);
      ui.setAction('letsgo', BAXTER_FACE + look.icon, "Let's go!", qp!.name);
      ui.hideHorn(true);
      this.letsGoFor = qp!.id;
    } else if (!show && ui.actionId === 'letsgo') {
      ui.setAction(null);
      ui.hideHorn(false);
      this.letsGoFor = null;
    }
    // how to drive (once a visit): nothing else to tap, the car stands and she has not driven yet
    if (touching && this.mode === 'drive') this.drivenOnce = true;
    const teach = this.mode === 'drive' && !this.drivenOnce && !this.auto.active && this.stillT > 3.5 && ui.actionId === null && !ui.whereOpen && !ui.pickerOpen && !this.questHold;
    if (teach) {
      const st = this.ctx.stage, tz = st.thumbZone();
      const x = st.width / 2, y = tz.y + tz.h * 0.45;
      // toward the way the arrows go when a place is picked, else up the road
      let ux = 0, uy = -1;
      const p = this.route[Math.min(2, this.route.length - 1)];
      if (this.arrows.count && p) { const dx = p.x - d.x, dz = p.z - d.z, L = Math.hypot(dx, dz); if (L > 0.5) { ux = dx / L; uy = dz / L; } }
      ui.idleHint({ x, y, tx: x + ux * 70, ty: y + uy * 70 });
    } else if (ui.idleHintShown) ui.idleHint(null);
    // Baxter rides along: in his seat he turns toward the place (his nose shows the way)
    const place = this.navPlace();
    const seated = this.dog.object.parent === (this.car.dogSeat ?? this.car.seat);
    let want = 0;
    if (seated && place && assist.on && (this.mode === 'drive' || this.mode === 'arrive')) {
      want = THREE.MathUtils.clamp(angleDelta(d.yaw, Math.atan2(place.park[0] - d.x, place.park[1] - d.z)), -1.25, 1.25);
    }
    if (seated) {
      this.dogLook += (want - this.dogLook) * damp(3, dt);
      this.dog.yaw = this.dogLook;
    } else this.dogLook = 0;
    // close to the place he is taking her to: one happy bark (again only after they were well away)
    const target = this.auto.active ? place : qp;
    if (target && seated && assist.on && this.mode === 'drive') {
      const dist = Math.hypot(target.park[0] - d.x, target.park[1] - d.z);
      if (dist < 13 && this.barkFor !== target.id) {
        this.barkFor = target.id;
        audio.bark();
        void this.dog.playOnce('bark');
      } else if (dist > 24 && this.barkFor === target.id) this.barkFor = null;
    }
  }

  /** Where the Baxter-face edge pointer points (the place she drives herself to), or null (tests and quest.ts). */
  navPointer(): { x: number; z: number; id: string } | null {
    if (this.mode !== 'drive' || this.auto.active || !assist.on) return null;
    const p = this.navPlace();
    return p ? { x: p.park[0], z: p.park[1], id: p.id } : null;
  }

  private markVisited(id: string) {
    if (!this.slice.visited!.includes(id)) { this.slice.visited!.push(id); writeSave(); }
  }

  /**
   * The loot sparkle (docs/INTERACTION.md 1), same rules as at home: on the parking ring of each place not visited
   * today (gold for the quest's place), the present stand while today's presents wait, the town tree while it is
   * not lit today, and in the park on each thing to do not played today. Gone once done, back the next day.
   */
  private updateShimmer(dt: number) {
    const sh = this.shimmer, on = new Set<string>();
    const foot = this.mode === 'foot' || this.mode === 'board';
    if (!this.left && this.mode !== 'pick') {
      for (const r of this.rings) {
        const quest = r.place.id === this.questPlace;
        if (r === this.atRing || foot || (!quest && this.slice.visited!.includes(r.place.id))) continue;
        const id = 'ring:' + r.place.id;
        on.add(id);
        sh.set(id, new THREE.Vector3(r.place.park[0], 0.55, r.place.park[1]), { kind: quest ? 'gold' : 'normal', size: 3.2 });
      }
      if (this.xmas.save.state === 'idle' && !foot) {
        on.add('xmas:stand');
        sh.set('xmas:stand', new THREE.Vector3(this.xmas.stand.x, 0.8, this.xmas.stand.z), { size: 3 });
      }
      if (this.tree && !this.tree.lit && !(this.park?.toy?.id === 'lights')) {
        on.add('tree');
        sh.set('tree', new THREE.Vector3(this.tree.stand.x, 1.0, this.tree.stand.z - 1.0), { size: foot ? 1.6 : 3 });
      }
      if (this.park) {
        for (const id of this.park.played) if (!this.slice.toys!.includes(id)) { this.slice.toys!.push(id); writeSave(); }
        if (!this.park.toy) for (const t of this.park.shimmerSpots()) {
          if (this.slice.toys!.includes(t.id)) continue;
          on.add('toy:' + t.id);
          sh.set('toy:' + t.id, t.at, { size: t.size });
        }
      }
    }
    sh.keep('', on);
    const cam = this.cam.camera, st = this.ctx.stage;
    sh.update(dt, (st.height * st.ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))));
  }

  /** Christmas every frame: the stand, the rings, the sack, the tree; the "Presents" button near the stand. */
  private updateXmas(dt: number) {
    this.xmas.update(dt);
    this.tree?.update(dt);
    const offer = this.mode === 'drive' && this.xmas.canPick(this.driver.x, this.driver.z);
    if (offer !== this.xmas.offered) {
      this.xmas.offered = offer;
      if (offer) { this.ui.setAction('xmaspick', '\u{1F381}', 'Get presents'); this.ui.hideHorn(true); }
      else { if (this.ui.actionId === 'xmaspick') this.ui.setAction(null); this.ui.hideHorn(false); }
    }
  }

  /** The "Presents" button: take the sack. */
  private pickPresents() {
    if (this.mode !== 'drive' || this.left || !this.xmas.canPick(this.driver.x, this.driver.z)) return false;
    this.xmas.pick();
    this.xmas.offered = false;
    this.ui.setAction(null);
    this.ui.hideHorn(false);
    return true;
  }

  private signV = new THREE.Vector3();
  private signW = new THREE.Vector3();
  /**
   * A place's sign floats 3 m up; seen from the south that is near the top of the picture when the place is at the
   * top, and it would sit on the star chips. The sign comes down until its top edge is under the pills (never
   * under 0.4 m high, never lower than it already is); a sign that still reaches the pills then (its place is at
   * the top edge of the picture) fades out until the car comes closer. Returns true while it must be hidden.
   */
  private keepSignBelowPills(r: Ring): boolean {
    const st = this.ctx.stage, cam = this.cam.camera, minTop = st.playRect().y + 4;
    const gy = r.group.position.y, h = r.sign.position.y;
    const at = this.signV.set(r.group.position.x + r.sign.position.x, gy + h, r.group.position.z + r.sign.position.z);
    const a = this.signW.copy(at).project(cam);
    if (a.z > 1) return false;
    const sy = ((1 - a.y) / 2) * st.height;
    const b = this.signV.copy(at).setY(at.y - 1).project(cam);
    const ppm = (((1 - b.y) / 2) * st.height - sy);        // px per metre going down
    if (ppm < 1) return false;
    const half = (r.sign.scale.y / 2) * ppm * 0.9;          // the picture of the sign is not the whole sprite square
    const over = minTop - (sy - half);
    if (over <= 0) return false;
    const y = Math.max(0.4, h - over / ppm);
    r.sign.position.y = y;
    return over - (h - y) * ppm > 2;
  }

  private updateRings(dt: number) {
    for (const r of this.rings) {
      r.sign.position.y = 3.0 + Math.sin(this.time * 2 + r.group.position.x) * 0.12;
      const tuck = this.keepSignBelowPills(r);
      const near = Math.hypot(r.place.park[0] - this.driver.x, r.place.park[1] - this.driver.z) < RING_R + 0.8 || this.atRing === r;
      const sm = r.sign.material as THREE.SpriteMaterial;
      sm.opacity += ((tuck ? 0 : near ? 0.3 : 1) - sm.opacity) * Math.min(1, dt * 5);
      sm.transparent = true;
      const k = 0.4 + 0.25 * Math.sin(this.time * 3);
      (r.glow.material as THREE.MeshBasicMaterial).opacity = r.armed ? k + 0.1 : 0.18;
    }
  }

  private updatePickups(dt: number) {
    const onFoot = this.mode === 'foot' || this.mode === 'board';
    const p = onFoot ? this.girl.object.position : { x: this.driver.x, z: this.driver.z };
    const reach = onFoot ? PICK_FOOT : this.mode === 'drive' || this.mode === 'arrive' ? PICK_CAR : -1;
    for (const pk of this.pickups) {
      pk.t += dt;
      if (!pk.obj.visible) continue;
      if (pk.squishy) {
        pk.squishy.update(dt);
        pk.obj.children[0].position.y = Math.sin(pk.t * 1.6) * 0.08;
        if (pk.got && pk.squishy.gone) pk.obj.visible = false;
      } else {
        const s = pk.obj.children[0];
        s.rotation.y += dt * 2.2;
        s.position.y = 0.9 + Math.sin(pk.t * 2) * 0.12;
        if (pk.got) {
          s.scale.multiplyScalar(Math.exp(-8 * dt));
          s.position.y += dt * 3;
          if (s.scale.x < 0.05) pk.obj.visible = false;
        }
      }
      if (pk.got || reach < 0) continue;
      const o = pk.obj.position;
      if (Math.hypot(o.x - p.x, o.z - p.z) < reach) this.collect(pk);
    }
  }

  private collect(pk: PickupView) {
    pk.got = true;
    pk.t = 0;
    this.slice.got.push(pk.p.id);
    const at = pk.obj.position.clone().setY(0.9);
    if (pk.squishy) {
      pk.squishy.collect();
      pk.obj.getObjectByName('bubble')!.visible = false;
      save.squishies++;
      audio.squish();
      this.fx.burst(at, pk.squishy.color.getHex(), 22);
    } else {
      this.slice.pending++;
      audio.sparkle(0.12);
      this.fx.burst(at, 0xffe27a, 22);
    }
    writeSave();
    this.refreshHud();
  }

  private updateGuide(dt: number) {
    const id = this.ui.selected;
    const place = id ? this.data.places.find((p) => p.id === id) : null;
    // with no place picked, the arrows lead to the next present of the Christmas job
    const gift = !place && !this.questTarget && this.mode === 'drive' ? this.xmas.target(this.driver.x, this.driver.z) : null;
    const quest = !place ? this.questTarget : null;
    const target = place ? { x: place.park[0], z: place.park[1], color: lookOf(place.id, place.name).color } : quest ?? (gift ? { x: gift.x, z: gift.z, color: gift.color } : null);
    if (!target || this.mode !== 'drive') {
      this.arrows.count = 0;
      return;
    }
    this.routeTimer -= dt;
    if (this.routeTimer <= 0 || !this.route.length) {
      this.routeTimer = 0.7;
      this.route = [{ x: this.driver.x, z: this.driver.z }, ...this.graph.route({ x: this.driver.x, z: this.driver.z }, { x: target.x, z: target.z })];
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    const phase = (this.time * 2.2) % ARROW_GAP;
    let walked = 0;
    for (let i = 1; i < this.route.length && n < ARROWS; i++) {
      const a = this.route[i - 1], b = this.route[i];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L < 1e-3) continue;
      q.setFromAxisAngle(up, Math.atan2(b.x - a.x, b.z - a.z));
      for (let t = (((phase - walked) % ARROW_GAP) + ARROW_GAP) % ARROW_GAP; t < L && n < ARROWS; t += ARROW_GAP) {
        if (walked + t < 2.5) continue;
        m.compose(new THREE.Vector3(a.x + ((b.x - a.x) * t) / L, 0.08, a.z + ((b.z - a.z) * t) / L), q, s);
        this.arrows.setMatrixAt(n++, m);
      }
      walked += L;
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
    (this.arrows.material as THREE.MeshBasicMaterial).color.set(target.color);
  }

  // ------------------------------------------------------------------ test hooks + snapshot
  // ------------------------------------------------------------------ her iPad (src/game/ipad, docs/IPAD.md)
  /** A place picked on the iPad's map: the car drives itself there (auto-drive) and goes in when it has parked. */
  private ipadTrip: string | null = null;
  private ipadH: IpadHost | null = null;

  private ipadTripStep() {
    const id = this.ipadTrip;
    if (!id) return;
    if (this.mode === 'out' && this.atRing) {
      this.ipadTrip = null;
      if (this.atRing.place.id === id) void (id === 'park' ? this.getOut() : this.goIn());
    } else if (this.mode === 'drive' && !this.auto.active) {
      this.ipadTrip = null;   // she took the wheel (the stick): the trip is hers now
    }
  }

  /** The town joins the iPad: up in the car while it stands (or parked), or on foot in the park. */
  ipadHost(): IpadHost {
    return (this.ipadH ??= {
      free: () => {
        if (this.left || awayBusy() || this.ui.whereOpen || this.ui.pickerOpen || this.xmas.busy || this.questView || this.questHold) return false;
        if (this.mode === 'drive') return Math.abs(this.driver.v) < 0.3 && !this.auto.active && !this.ipadTrip;
        if (this.mode === 'out') return true;
        if (this.mode === 'foot') return !this.questFoot && !this.park?.toy;
        return false;
      },
      body: () => ({ actor: this.girl, stands: this.mode === 'foot' }),
      keep: () => (this.mode === 'foot' ? null : this.car?.root ?? null),
      here: () => (this.mode === 'foot' || this.mode === 'board' ? 'park' : 'town'),
      spot: () => (this.mode === 'foot' || this.mode === 'board'
        ? { x: this.girl.object.position.x, z: this.girl.object.position.z }
        : { x: this.driver.x, z: this.driver.z }),
      go: (to) => {
        if (this.left) return 'later';
        if (!this.data.places.some((p) => p.id === to)) return 'no';
        switch (this.mode) {
          case 'foot':
            // the park on foot: back to the car the way she always walks (then it drives on)
            if (!this.questFoot && !this.park?.toy) void this.backToCar();
            return 'later';
          case 'out': {
            const r = this.atRing;
            if (r && r.place.id === to) { void (to === 'park' ? this.getOut() : this.goIn()); return 'ok'; }
            this.resumeDrive();
            return 'later';
          }
          case 'drive':
            if (this.questHold) return 'later';
            if (this.goTo(to)) { this.ipadTrip = to; return 'ok'; }
            return 'later';
          default:
            return 'later';   // picking a car, hopping in or out, a present: the next leg starts when that is over
        }
      },
      going: () => !!this.ipadTrip || this.mode === 'arrive' || this.mode === 'enter' || this.mode === 'hop',
      guide: () => {
        // a reply: Baxter's "Let's go!" to the place the quest is at (the strip says who calls)
        if (!assist.on || !this.questPlace) return;
        if (this.mode === 'out' && this.atRing?.place.id !== this.questPlace) this.resumeDrive();
        if (this.mode === 'drive') this.letsGo();
      },
    });
  }

  snapshot() {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const d = this.driver, g = this.girl.object.getWorldPosition(new THREE.Vector3()), b = this.dog.object.getWorldPosition(new THREE.Vector3());
    const ring = this.rings.find((r) => Math.hypot(r.place.park[0] - d.x, r.place.park[1] - d.z) < RING_R);
    return {
      scene: this.id,
      town: this.usingModel ? 'town.glb' : 'greybox',
      mode: this.mode,
      whereOpen: this.ui.whereOpen,
      picker: this.ui.pickerOpen,
      car: { id: this.car.id, real: this.car.real, x: r3(d.x), z: r3(d.z), yaw: r3(d.yaw), speed: r3(d.v), real_speed: r3(d.real), contact: d.contact },
      ring: ring?.place.id ?? null,
      at: this.atRing?.place.id ?? null,
      girl: { x: r3(g.x), y: r3(g.y), z: r3(g.z), clip: this.girl.current, inCar: this.girl.object.parent === this.car.seat },
      baxter: { x: r3(b.x), z: r3(b.z), clip: this.dog.current },
      pickups: { total: this.pickups.length, got: this.pickups.filter((p) => p.got).length },
      pending: this.slice.pending,
      stars: save.stars,
      squishies: save.squishies,
      day: save.day,
      guide: this.ui.selected,
      auto: this.auto.active ? this.auto.goal!.id : null,
      arrows: this.arrows.count,
      driving: this.ui.driving,
      action: this.ui.actionId,
      xmas: this.xmas.describe(),
      tree: this.tree ? { lit: this.tree.lit, bulbs: this.tree.count, shown: this.tree.shown } : null,
      warnings: this.warnings.length,
    };
  }

  private hooks() {
    const self = this;
    return {
      scene: self,
      /** The town data in use (bounds, roads, places, colliders, pickups) and the car's collision radius. */
      data: () => ({ ...self.data, carRadius: CAR_R, parkArea: self.parkArea, pickupsUsed: self.pickups.map((p) => ({ id: p.p.id, kind: p.p.kind, x: p.obj.position.x, z: p.obj.position.z, got: p.got })) }),
      /** Put the car at (x, z) facing yaw (nearest free spot); returns where it is. */
      teleport(x: number, z: number, yaw = self.driver.yaw) {
        self.driver.place(x, z, yaw);
        self.syncCar();
        self.frameCam();
        self.cam.snap(self.driver.x, self.driver.z);
        return { x: self.driver.x, z: self.driver.z };
      },
      pickCar: (id: CarId) => self.pickCar(id),
      carLength: () => self.car.length,
      /** Road way points from the car to a place's parking ring. */
      route(id: string) {
        const p = self.data.places.find((q) => q.id === id);
        return p ? self.graph.route({ x: self.driver.x, z: self.driver.z }, { x: p.park[0], z: p.park[1] }) : null;
      },
      /** Pick a "where to?" place without driving there (null clears): the arrows only. */
      where: (id: string | null) => self.ui.toggleWhere(id),
      /** Drive there by itself, as a tap on its picture in "Where to?" does. */
      go: (id: string) => self.goTo(id),
      /** Auto-drive now (active, goal, way, time, remaining, re-plans, rescues), the badge, "Let's go!", the pointer target. */
      auto: () => ({ ...self.auto.describe(), ghost: self.ui.idleHintShown, badge: self.ui.autoBadgeBox, questPlace: self.questPlace, letsGo: self.ui.actionId === 'letsgo' ? self.ui.actionBox() : null, pointer: self.navPointer(), dogLook: Math.round(self.dogLook * 100) / 100 }),
      /** The town's shimmer (ids, on, fade, where). */
      shimmer: () => self.shimmer.describe(),
      horn: () => self.horn(),
      /** Press the big button ('goin', 'backcar') if it shows; false otherwise. */
      press: (id: string) => self.ui.press(id),
      /** Centre of the big button in column px (use toClient for a real pointer). */
      actionAt: () => self.ui.actionAt(),
      /** Centre / box of a picker card in column px. */
      cardAt: (id: CarId) => self.ui.cardAt(id),
      cardBox: (id: CarId) => self.ui.cardBox(id),
      /** Boxes (column px) of the big button, the horn, the where-to button and the place buttons of its sheet. */
      boxes: () => ({ action: self.ui.actionBox(), horn: self.ui.hornBox(), where: self.ui.whereBox(), places: self.ui.placeBoxes(), whereOpen: self.ui.whereOpen }),
      /** Every visible town button as { name, x, y, w, h } in column px. */
      buttons: () => self.ui.visibleButtons(),
      openWhere: (on: boolean) => self.ui.openWhere(on),
      /** A world point (x, y up, z) on the screen, column px (null when behind the camera). */
      project(x: number, y: number, z: number) {
        const st = self.ctx.stage;
        self.cam.camera.updateMatrixWorld();
        const v = new THREE.Vector3(x, y, z).project(self.cam.camera);
        if (v.z > 1) return null;
        return { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height };
      },
      /** The play rect in column px. */
      playRect: () => self.ctx.stage.playRect(),
      /** Is the point on a road (the nearest road's distance). */
      roadDist(x: number, z: number) {
        return Math.min(...self.data.roads.map((r) => projectOnRoad(r, x, z).d - r.width / 2));
      },
      warnings: () => [...self.warnings],
      // ---- Christmas (xmas.ts, xmas-tree.ts)
      /** The presents job (state, stand, stops, delivered...), its DOM boxes (column px) and the tree. */
      xmas: () => ({ ...self.xmas.describe(), ui: self.xmasUi.boxes(), tree: self.tree ? { lit: self.tree.lit, bulbs: self.tree.count, spec: self.tree.spec, stand: self.tree.stand } : null, pending: self.slice.pending }),
      /** Press the finish card's button. */
      xmasCard: () => self.xmasUi.press(),
      /** Tests: start the next game day's Christmas (the save slice resets like a new morning). */
      xmasNextDay() {
        save.day++;
        self.slice.xmas = readXmas(self.slice.xmas, save.day);
        Object.assign(self.xmas.save, self.slice.xmas);
        self.xmas.restore();
        return self.xmas.describe();
      },
      /** Light bulb i of the tree game directly (tests; the real input is a tap on the bulb). */
      lightBulb: (i: number) => { const t = self.park?.toy as unknown as { lightBulb?(i: number): boolean } | null; return !!t?.lightBulb?.(i); },
      // ---- the park on foot (park.ts): friends and things to do
      /** Loaded people, where they are, the thing going on, streaks, stars this visit, screen boxes (column px), buttons. */
      park: () => (self.park ? { ...self.park.describe(), mode: self.mode, playRect: self.ctx.stage.playRect(), thumbZone: self.ctx.stage.thumbZone() } : null),
      /** Start a thing to do ('fetch', 'catch', 'tag', 'ducks', 'pet'); `force` skips the "is she near" check. */
      parkDo: (id: string, force = false) => !!self.park && self.mode === 'foot' && self.park.start(id as Parameters<Park['start']>[0], force),
      /** A tap at column px (default: the middle of the play rect). */
      parkTap(x?: number, y?: number) {
        const st = self.ctx.stage, p = st.playRect();
        return !!self.park && self.park.tap(x ?? st.width / 2, y ?? p.y + p.h / 2);
      },
      /** A swipe without a finger: dir -1..1 (left..right of straight up), power 0..1. */
      parkSwipe(dir = 0, power = 0.5) {
        const a = THREE.MathUtils.clamp(dir, -1, 1) * 0.8;
        return !!self.park && self.park.swipe(Math.sin(a), Math.cos(a), power);
      },
      /** What driving away from the park freed, and the stars waiting to be counted at home. */
      parkGone: () => ({ ...(self.parkGone ?? {}), pending: self.slice.pending }),
      /** Press "Done". */
      parkDone: () => !!self.park && self.park.end('done'),
      /** Where she is going: walk her (teleport) to a spot on foot (tests). */
      parkPut(x: number, z: number, yaw = Math.PI) {
        if (!self.player || !self.footWorld) return null;
        self.player.place(x, z, yaw);
        self.frameCam();
        const v = self.park?.view() ?? { x, z, zoom: 1 };
        self.cam.zoomWish = v.zoom;
        self.cam.foot = 1;
        self.cam.snap(v.x, v.z);
        return { x: self.player.pos.x, z: self.player.pos.z };
      },
      /** Run the game for `seconds` of game time (60 steps a second, no drawing); returns the park state. */
      fastForward(seconds: number) {
        const lt = (window as unknown as { __lt?: { tick: (dt: number, draw?: boolean) => void } }).__lt;
        for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
          if (lt) lt.tick(1 / 60, false); else self.update(1 / 60);
        }
        return self.park ? self.park.describe() : null;
      },
      /** Tests: back in the car and driving at once (no hop), rings here disarmed. */
      forceDrive() {
        if (self.left) return false;
        self.freePark();
        self.player = null;
        self.baxter = null;
        self.girl.stop();
        self.dog.stop();
        self.seatPeople();
        self.atRing = null;
        self.ui.showPicker(false);
        for (const r of self.rings) if (Math.hypot(r.place.park[0] - self.driver.x, r.place.park[1] - self.driver.z) < RING_R + 1) r.armed = false;
        self.setMode('drive');
        return true;
      },
    };
  }
}
