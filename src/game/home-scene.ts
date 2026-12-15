// Home: Arianna's house in the morning. Find Gumdrop the elf (a sparkle trail helps after 25 s,
// stronger after 45 s; never a fail), pick up the day's squishies, poke things, and once Gumdrop is
// found say good night at the bed to start the next day.
import * as THREE from 'three';
import { audio } from '../core/audio';
import type { Input } from '../core/input';
import { Daylight } from '../core/lights';
import { buildDebugOverlay } from './debug-overlay';
import { cloneModel, findProp, loadJson, loadModel, modelStatus } from '../core/models';
import { params } from '../core/params';
import { seeded } from '../core/rng';
import { nextDay, save, writeSave } from '../core/save';
import { totalStars } from './stars';
import { CLOSEUP_AWAY, CLOSEUP_LINE } from './family-data';
import type { Stage } from '../core/stage';
import type { ActionLook, Hud } from '../ui/hud';
import { PLACE_ICON, type HomeDoor, type Router } from './router';
import { Actor } from './actor';
import { Baxter } from './baxter';
import { makeArianna, makeBaxter, makeGumdrop } from './cast';
import { World } from './collision';
import { elfSpotForDay, squishySpotsForDay } from './day-plan';
import { Family } from './family';
import { FollowCamera } from './follow-camera';
import { Fx } from './fx';
import { buildGreyboxHouse } from './greybox-house';
import { decorData, RoomDecor } from './decor';
import { setWandAllowed } from './look';
import { RoomViews, type Spot } from './wardrobe-ui';
import { contractNotes, houseBounds, roomAt, validateHouse, type ElfSpot, type HouseData } from './house-data';
import { Occluders } from './occluders';
import { Player } from './player';
import { StationSystem } from './stations/system';
import type { GameScene } from './scene-manager';
import { Squishy } from './squishy';
import { Wobbler } from './wobble';
import { HomeQuests } from './quests/home';
import { quests } from './quests/manager';

const FIND_RADIUS = 1.3;
const BED_RADIUS = 1.6;
const PICKUP_RADIUS = 0.5;
const DOOR_RADIUS = 1.1;
const HINT_SOFT = 25;
const HINT_STRONG = 45;

export interface SceneContext {
  stage: Stage;
  input: Input;
  hud: Hud;
  switchTo: (next: GameScene) => Promise<void>;
}

export class HomeScene implements GameScene {
  readonly id = 'home';
  readonly scene = new THREE.Scene();
  /** Straight-down view of a rectangle [x0, z0, x1, z1] (?top=1 and the topView hook), or null. */
  topRect: [number, number, number, number] | null = null;
  private topCam = new THREE.PerspectiveCamera(20, 2, 1, 400);
  data!: HouseData;
  usingGreybox = false;
  private house!: THREE.Object3D;
  world!: World;
  private follow!: FollowCamera;
  private light!: Daylight;
  private fx!: Fx;
  private wobbler = new Wobbler();
  player!: Player;
  baxter!: Baxter;
  elf!: Actor;
  private spot!: ElfSpot;
  private found = false;
  private huntTime = 0;
  private trailTimer = 0;
  private squishies: Squishy[] = [];
  private ray = new THREE.Raycaster();
  private leaving = false;
  stations!: StationSystem;
  occluders!: Occluders;
  /** Mom, Dad, Lilah (and the grandparents on a visit day): loaded in the background, null on the grey-box house. */
  family: Family | null = null;
  /** What the second button (bottom right) is for: a station, or a family member's thing to do. */
  private secondIs: 'station' | 'family' | null = null;
  /** Her room's decorations (null on the grey-box house or without the art) and the wardrobe / easel views. */
  decor: RoomDecor | null = null;
  views!: RoomViews;
  /** The wardrobe or easel spot the station button is offering, if any. */
  private viewSpot: Spot | null = null;

  private router: Router | null;
  private arriveAt: HomeDoor | null;
  /** Whether the town exists (the doors offer "Go out"). */
  private townOk = false;
  private outing: { id: string; icon: string; label: string } | null = null;
  private doorNear: HomeDoor | null = null;
  /** The quests at home (the "!", the strip, the arrow, the keepsake shelf): src/game/quests/home.ts. */
  quest: HomeQuests | null = null;

  constructor(private ctx: SceneContext, opts: { router?: Router | null; arriveAt?: HomeDoor | null } = {}) {
    this.router = opts.router ?? null;
    this.arriveAt = opts.arriveAt ?? null;
  }

  async load() {
    const [houseAsset, houseJson, girl, elf, dog] = await Promise.all([
      loadModel('house'), loadJson<HouseData>('house.json'), makeArianna(), makeGumdrop(), makeBaxter(), decorData(),
    ]);
    const problems = houseJson ? validateHouse(houseJson) : ['house.json missing'];
    if (houseAsset && !problems.length) {
      this.house = cloneModel(houseAsset);
      this.data = houseJson!;
      for (const note of contractNotes(this.data)) console.warn('[art] house.json: ' + note);
    } else {
      if (houseAsset) console.warn('[art] house.glb found but its sidecar is not usable (' + problems.join(', ') + '); using the grey-box house');
      const g = buildGreyboxHouse();
      this.house = g.root;
      this.data = g.data;
      this.usingGreybox = true;
      modelStatus.house = 'placeholder';
    }
    // walls that would hide a room from the camera: cut_* hidden, stub_* stay
    this.house.traverse((o) => {
      if (o.name.startsWith('cut_')) o.visible = false;
    });
    this.scene.add(this.house);
    this.scene.background = new THREE.Color(0xf3e2d4);

    const bounds = houseBounds(this.data);
    if (!this.usingGreybox) this.decor = await RoomDecor.load(this.scene, this.house);
    this.world = new World(this.decor ? [...this.data.colliders, ...this.decor.json.colliders] : this.data.colliders, bounds);
    this.follow = new FollowCamera(bounds);
    this.light = new Daylight(this.scene);
    this.fx = new Fx(this.scene);

    this.player = new Player(girl, this.world);
    this.baxter = new Baxter(dog, this.world);
    this.elf = elf;
    this.scene.add(girl.object, dog.object, elf.object);

    this.occluders = new Occluders(this.house);
    this.stations = new StationSystem({
      scene: this.scene, house: this.house, data: this.data, world: this.world, fx: this.fx, player: this.player, baxter: this.baxter,
      follow: this.follow, hud: this.ctx.hud, input: this.ctx.input, stage: this.ctx.stage, poke: (o) => this.wobbler.poke(o, 0.6),
    });

    this.views = new RoomViews({
      stage: this.ctx.stage, input: this.ctx.input, hud: this.ctx.hud, follow: this.follow, player: this.player, baxter: this.baxter,
      world: this.world, scene: this.scene, house: this.house, data: this.data, burst: (at, color, n) => this.fx.burst(at, color, n),
      counts: () => this.refreshHud(),
    }, this.decor);

    if (!this.usingGreybox) {
      // the family: the home starts as before; they pop in when their models are ready
      this.family = new Family({
        scene: this.scene, world: this.world, data: this.data, player: this.player, stage: this.ctx.stage,
        camera: () => this.camera, burst: (at, color, n) => this.fx.burst(at, color, n),
        // the grandparents come over on a day their quest is offered or on (docs/QUESTS.md, quest 4)
        visit: quests.castToday().some((w) => w === 'djadju' || w === 'babcia'),
      });
      void this.family.start();
    }
    this.quest = new HomeQuests({
      scene: this.scene, house: this.house, data: this.data, world: this.world, fx: this.fx, player: this.player, baxter: this.baxter,
      elf: this.elf, family: this.family, stations: this.stations, stage: this.ctx.stage, hud: this.ctx.hud,
      camera: () => this.camera,
      busy: () => this.stations.busy || this.views.busy || !!this.family?.busy || this.leaving || this.ctx.hud.titleOpen,
      poke: (o) => this.wobbler.poke(o, 0.6),
      elfFound: () => this.found,
      findElf: () => {
        if (!this.found) this.findElf();
        else { void this.elf.playOnce('caught'); audio.pop(1.4); this.quest?.onElf(); }
      },
    });
    if (params.debug) this.scene.add(buildDebugOverlay(this.data));
    if (params.top) this.topRect = bounds;
    this.setUpDay();
    this.planOuting();
    if (save.outingDoneToday) this.light.evening(this.scene);
  }

  /** Today's outing on the day card: school on weekdays, else the places in turn (only places that exist). */
  private planOuting() {
    if (!this.router) return;
    const all = this.router.available();   // ids and names only: no place code is loaded for the first frame
    this.townOk = all.some((d) => d.id === 'town');
    const visits = all.filter((d) => d.id !== 'town' && d.id !== 'home');
    const weekday = (save.day - 1) % 7 < 5;
    const school = visits.find((d) => d.id === 'school');
    const pick = weekday && school ? school : visits.filter((d) => d.id !== 'school' || !weekday)[(save.day - 1) % Math.max(1, visits.length)] ?? null;
    if (pick) this.outing = { id: pick.id, icon: PLACE_ICON[pick.id] ?? '⭐', label: `Go to ${pick.title}` };
    else if (this.townOk) this.outing = { id: 'town', icon: PLACE_ICON.town, label: 'Drive around town' };
    this.stations.outing = this.outing;
    this.stations.refreshJobs();
  }

  get camera() {
    return this.topRect ? this.topCam : this.follow.camera;
  }

  /** Fit the straight-down camera to topRect (north up). */
  placeTopCamera() {
    const [x0, z0, x1, z1] = this.topRect!;
    const cam = this.topCam;
    cam.aspect = this.ctx.stage.width / this.ctx.stage.height;
    const half = Math.max((z1 - z0) / 2, (x1 - x0) / 2 / cam.aspect) * 1.04;
    const dist = half / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    cam.position.set((x0 + x1) / 2, dist, (z0 + z1) / 2);
    cam.up.set(0, 0, -1);
    cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  private setUpDay() {
    const d = this.data;
    const [bx, , bz, byaw] = d.spawns.bed;
    const door = this.arriveAt ? (this.arriveAt === 'garage_door' ? d.spawns.garage : d.spawns.front_door) : null;
    if (door) {
      // home from an outing: in at the door she went out by, Baxter right behind her
      this.player.place(door[0], door[2], door[3]);
      this.baxter.place(door[0] + 0.7, door[2], door[3]);
    } else {
      this.player.place(bx, bz, byaw);
      const dogAt = d.spawns.dog_bed ?? [bx + 1, 0, bz, 0];
      this.baxter.place(dogAt[0], dogAt[2], dogAt[3]);
    }

    this.spot = (params.elf && d.elfSpots.find((s) => s.id === params.elf)) || elfSpotForDay(d.elfSpots, save.day);
    this.elf.object.position.set(...this.spot.pos);
    this.elf.yaw = this.spot.yaw;
    this.found = save.elfFoundToday;
    this.elf.rest = this.found ? 'pose_wave' : this.spot.pose;
    this.elf.play(this.elf.rest);

    const rng = seeded(save.day * 31 + 7);
    for (const s of squishySpotsForDay(d.squishySpots, save.day)) {
      const sq = new Squishy(s.id, s.pos, rng);   // always built, so the colours stay the same all day
      if (save.squishiesToday.includes(s.id)) {
        sq.dispose();
        continue;
      }
      this.squishies.push(sq);
      this.scene.add(sq.object);
    }
  }

  enter() {
    this.ctx.input.onTap = (x, y) => this.tap(x, y);
    this.ctx.hud.on('found', () => this.findElf());
    this.ctx.hud.on('goodnight', () => void this.goodNight());
    this.ctx.hud.on('station', () => {
      if (this.leaving || this.family?.busy) return;
      if (this.secondIs === 'family') { this.family?.act(); return; }
      const st = this.stations.nearStation(this.player.pos);
      if (st) void this.stations.start(st.id, this.quest?.stationQuest(st.id) ?? {});
      else if (this.viewSpot && !this.stations.busy) void this.views.open(this.viewSpot.id);
    });
    this.ctx.hud.on('family', () => { if (!this.leaving && !this.stations.busy && !this.views.busy) this.family?.act(); });
    this.ctx.hud.on('back', () => this.stations.back());
    this.ctx.hud.on('quest', () => { if (!this.leaving) this.quest?.pressButton(); });
    this.ctx.hud.on('out', () => { if (this.doorNear) void this.goOut(this.doorNear); });
    this.frameCamera();
    this.follow.snap(this.player.pos);
    this.light.follow(this.follow.target);
    this.refreshHud();
    if (this.quest) quests.attach(this.quest);
  }

  refreshHud() {
    this.ctx.hud.setCounts({ stars: totalStars(), squishies: save.squishies, day: save.day });
  }

  // ------------------------------------------------------------------ elf
  /** In the picture of a close-up of `work`: near it, or on the line of sight from the camera to it (the family's rule, family-data.ts). */
  private inCloseUp(p: THREE.Vector3, work: THREE.Vector3) {
    if (Math.hypot(p.x - work.x, p.z - work.z) < CLOSEUP_AWAY) return true;
    const c = this.camera.position;
    const dx = work.x - c.x, dz = work.z - c.z, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? Math.min(1, Math.max(0, ((p.x - c.x) * dx + (p.z - c.z) * dz) / l2)) : 0;
    return Math.hypot(p.x - (c.x + dx * t), p.z - (c.z + dz * t)) < CLOSEUP_LINE;
  }

  private elfDistance() {
    const p = this.player.pos, e = this.elf.object.position;
    return Math.hypot(p.x - e.x, p.z - e.z);
  }

  findElf() {
    if (this.found || this.leaving) return;
    this.found = true;
    save.stars++;
    save.elfFoundToday = true;
    writeSave();
    this.refreshHud();
    this.fx.trail([], 0);
    const e = this.elf.object.position;
    this.fx.confettiAt(new THREE.Vector3(e.x, e.y + 0.4, e.z));
    audio.jingle();
    audio.sparkle(0.14);
    this.elf.rest = 'pose_wave';
    void this.elf.playOnce('caught');
    void this.baxter.celebrate();
    this.player.locked = true;
    this.player.actor.yaw = Math.atan2(e.x - this.player.pos.x, e.z - this.player.pos.z);
    void this.player.actor.playOnce('cheer').then(() => (this.player.locked = false));
    this.ctx.hud.showNote(this.spot.hint);
    this.quest?.onElf();
  }

  private updateHint(dt: number) {
    if (this.found || this.ctx.hud.titleOpen) return;
    if (this.stations.busy || this.views.busy) {
      if (this.fx.trailOn) this.fx.trail([], 0);   // no hint trail over an activity
      this.trailTimer = 0;
      return;
    }
    this.huntTime += dt;
    const level = this.huntTime >= HINT_STRONG ? 2 : this.huntTime >= HINT_SOFT ? 1 : 0;
    if (!level) return;
    this.trailTimer -= dt;
    if (this.trailTimer > 0 && this.fx.trailOn === level) return;
    this.trailTimer = 0.5;
    const p = this.player.pos, e = this.elf.object.position;
    const pts = [new THREE.Vector3(p.x, 0.7, p.z)];
    const path = this.world.path({ x: p.x, z: p.z }, { x: e.x, z: e.z });
    for (const q of path) pts.push(new THREE.Vector3(q.x, 0.7, q.z));
    pts.push(new THREE.Vector3(e.x, e.y + 0.25, e.z));
    if (this.fx.trailOn !== level) audio.sparkle(level > 1 ? 0.12 : 0.07);
    this.fx.trail(pts, level);
  }

  // ------------------------------------------------------------------ squishies
  private updateSquishies(dt: number) {
    const p = this.player.pos;
    for (const s of this.squishies) {
      s.update(dt);
      if (s.collected) continue;
      const o = s.object.position;
      if (Math.hypot(o.x - p.x, o.z - p.z) < PICKUP_RADIUS) {
        s.collect();
        save.squishies++;
        save.squishiesToday.push(s.id);
        writeSave();
        this.refreshHud();
        audio.squish();
        this.fx.burst(new THREE.Vector3(o.x, 0.2, o.z), s.color.getHex());
      }
    }
    for (const s of this.squishies.filter((s) => s.gone)) {
      this.scene.remove(s.object);
      s.dispose();
    }
    this.squishies = this.squishies.filter((s) => !s.gone);
  }

  // ------------------------------------------------------------------ bedtime
  private nearBed() {
    const [bx, , bz] = this.data.spawns.bed;
    return Math.hypot(this.player.pos.x - bx, this.player.pos.z - bz) < BED_RADIUS;
  }

  async goodNight() {
    if (!(this.found || save.outingDoneToday) || this.leaving) return;
    this.leaving = true;
    this.player.locked = true;
    this.ctx.hud.setAction(null);
    audio.sparkle(0.1);
    const dogBed = this.data.spawns.dog_bed;
    if (dogBed) void this.baxter.actor.moveTo(dogBed[0], dogBed[2], 1.2, this.world);
    nextDay();
    await this.ctx.switchTo(new HomeScene(this.ctx, { router: this.router }));
  }

  // ------------------------------------------------------------------ going out
  /** The house door (to the town) she is standing at, if any. */
  private nearDoor(): HomeDoor | null {
    if (!this.townOk || !this.router) return null;
    const p = this.player.pos;
    for (const d of this.data.doors ?? []) {
      if (d.to !== 'town') continue;
      if (Math.hypot(p.x - d.pos[0], p.z - d.pos[1]) < DOOR_RADIUS) return d.id === 'garage_door' || d.id.startsWith('garage') ? 'garage_door' : 'front';
    }
    return null;
  }

  /** Out by a door (the garage door drives out; pickCar opens the car picker). */
  async goOut(door: HomeDoor, pickCar = false) {
    if (!this.router || this.leaving || this.stations.busy || this.views.busy || !this.townOk) return false;
    this.leaving = true;
    this.player.locked = true;
    this.ctx.hud.setAction(null);
    audio.sparkle(0.08);
    const ok = await this.router.goOut(door, pickCar ? { pickCar: true } : {});
    if (!ok) { this.leaving = false; this.player.locked = false; }
    return ok;
  }

  // ------------------------------------------------------------------ taps
  private tap(x: number, y: number) {
    if (this.leaving || this.family?.busy || this.views.busy) return;
    if (this.quest?.tap(x, y)) return;   // a quest line, the "!", a hidden sock, the keepsake shelf
    const st = this.ctx.stage;
    this.ray.setFromCamera(new THREE.Vector2((x / st.width) * 2 - 1, -(y / st.height) * 2 + 1), this.camera);
    const targets: THREE.Object3D[] = [this.elf.object, this.baxter.actor.object, this.house, ...this.squishies.map((s) => s.object)];
    const hit = this.ray.intersectObjects(targets, true).find((h) => h.object.visible);
    if (!hit) return;
    const owner = (root: THREE.Object3D) => {
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (o === root) return true;
      return false;
    };
    if (owner(this.elf.object)) {
      if (!this.found) this.findElf();
      else { void this.elf.playOnce('caught'); audio.pop(1.4); this.quest?.onElf(); }
      return;
    }
    if (owner(this.baxter.actor.object)) {
      void this.baxter.celebrate();
      return;
    }
    const sq = this.squishies.find((s) => owner(s.object));
    if (sq) {
      sq.wobble();
      audio.pop(1.6);
      return;
    }
    if (findProp(hit.object, 'car_spot') && this.townOk) {
      // the car bay in the garage: choose a car and drive out
      void this.goOut('garage_door', true);
      return;
    }
    const poke = findProp(hit.object, 'poke');
    if (poke) {
      this.wobbler.poke(poke);
      audio.pop(0.8 + Math.random() * 0.5);
      this.fx.burst(hit.point, 0xfff2a8, 8);
    }
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    this.player.update(dt, this.ctx.input.stick);
    this.baxter.update(dt, this.player.pos, this.player.actor.speed);
    this.elf.update(dt);
    this.updateSquishies(dt);
    this.updateHint(dt);
    this.wobbler.update(dt);
    this.fx.update(dt);

    this.stations.update(dt);
    this.quest?.update(dt);
    const busy = this.stations.busy || this.views.busy;
    const work = this.stations.busy ? this.stations.run?.st.focus ?? null : this.views.focus();
    this.family?.update(dt, busy || this.leaving || this.ctx.hud.titleOpen, work);   // a close-up: family near the work steps out of the picture
    // ... and so does Gumdrop: wherever he hides, he never sits in front of a target (a close-up needs every tap spot in plain view)
    this.elf.object.visible = !(work && this.inCloseUp(this.elf.object.position, work));

    // the context button(s): when a station shares the spot with another action (Gumdrop in the
    // toy box, bedtime by the bed) both show, so neither can block the other. A family member's
    // thing to do (Hug, High five, Play) never takes a button from those: it uses a free one, and
    // when two are already showing it waits (docs/PORTRAIT.md: two buttons at most)
    const hud = this.ctx.hud;
    const station = this.stations.nearStation(this.player.pos);
    const fv = this.family && !this.leaving && !busy ? this.family.near() : null;
    const famLook: ActionLook | null = fv ? { icon: fv.icon, label: fv.label, kind: 'family' } : null;
    // the wardrobe and the easel use the station button too (a station at the same spot wins)
    this.viewSpot = !station && !busy ? this.views.near(this.player.pos) : null;
    // a quest's station step names the button after the quest's job ("Bake cookies", "Scrub the wall")
    const sq = station ? this.quest?.stationQuest(station.id) ?? null : null;
    const stLook = station ? (sq?.label ? { icon: sq.icon, label: sq.label, kind: 'station' } : this.stations.look(station)) : this.viewSpot ? this.views.look(this.viewSpot) : null;
    let second: ActionLook | null = null;
    this.secondIs = null;
    const beside = () => {
      second = stLook ?? famLook;
      this.secondIs = stLook ? 'station' : famLook ? 'family' : null;
    };
    const questLook = this.leaving || busy ? null : this.quest?.questButton() ?? null;
    if (this.leaving || busy || this.family?.busy) hud.setAction(null);
    else if (questLook) { hud.setAction('quest', questLook); beside(); }
    else if (!this.found && this.elfDistance() < FIND_RADIUS) { hud.setAction('found'); beside(); }
    else if ((this.found || save.outingDoneToday) && this.nearBed()) { hud.setAction('goodnight'); beside(); }
    else if ((this.doorNear = this.nearDoor())) {
      const drive = this.doorNear === 'garage_door';
      hud.setAction('out', { icon: drive ? '🚗' : '🚪', label: drive ? 'Drive out' : 'Go out', kind: 'out' });
      beside();
    } else if (stLook) {
      // the station keeps the bottom-right place whether or not someone is next to it
      if (famLook) { hud.setAction('family', famLook); second = stLook; this.secondIs = 'station'; }
      else hud.setAction('station', stLook);
    } else if (famLook) hud.setAction('family', famLook);
    else hud.setAction(null);
    hud.setStation2(second);

    this.frameCamera();
    this.views.update(dt);
    this.follow.update(dt, this.family?.focus() ?? this.player.pos);   // a hug or high five: between the two of them
    if (!this.topRect) {
      const p = this.player.pos;
      const targets = [{ p: new THREE.Vector3(p.x, 0.3, p.z), keep: 0.1 }, { p: new THREE.Vector3(p.x, 0.6, p.z), keep: 0.1 }, { p: new THREE.Vector3(p.x, 1.05, p.z), keep: 0.1 }];
      const run = this.stations.run;
      if (run && this.follow.shotBlend > 0.5) targets.push({ p: run.st.focus.clone(), keep: 0.35 });
      // a close-up: everything of the house in front of the work is hidden while it lasts
      this.occluders.update(dt, this.follow.camera.position, targets, this.stations.closeUp() ?? this.views.closeUp());
    }
    // the wand shows while she walks about at home (not in a chore, a hug or on her way out)
    setWandAllowed(!this.stations.busy && !this.family?.busy && !this.leaving);
    this.decor?.update(dt);   // after the occluders: what a decoration replaces stays hidden
    this.light.follow(this.follow.target);
    if (this.topRect) this.placeTopCamera();
  }

  exit() {
    if (this.quest) quests.detach(this.quest);
    this.quest = null;
    setWandAllowed(false);
    this.views.abort();
    this.ctx.input.onTap = () => {};
    this.ctx.input.release();
    this.ctx.hud.setAction(null);
  }

  dispose() {
    this.family?.dispose();
    this.fx.dispose();
    for (const s of this.squishies) s.dispose();
    for (const st of this.stations.list) st.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // shared placeholder/model geometry is cached for the next scene: only the house is rebuilt
      if (this.usingGreybox && this.isInHouse(m)) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.light.sun.shadow.map?.dispose();
  }

  private isInHouse(o: THREE.Object3D) {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === this.house) return true;
    return false;
  }

  /** Keep the follow camera framed for the column and its play rect (docs/PORTRAIT.md 3). */
  private frameCamera() {
    const st = this.ctx.stage;
    this.follow.frame(st.width, st.height, st.playRect());
  }

  /** Arianna's on-screen box in column px (her bounding box projected; for tests and reports). */
  playerBox() {
    const box = new THREE.Box3().setFromObject(this.player.actor.object);
    const st = this.ctx.stage, cam = this.camera;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
      const x = ((v.x + 1) / 2) * st.width, y = ((1 - v.y) / 2) * st.height;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    // her height on screen: top of the head to the feet (the box's front-bottom to top)
    const top = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2).project(cam);
    const foot = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2).project(cam);
    const r = (n: number) => Math.round(n * 10) / 10;
    return { x: r(x0), y: r(y0), w: r(x1 - x0), h: r(y1 - y0), tall: r(((top.y - foot.y) / 2) * st.height), midY: r(((1 - (top.y + foot.y) / 2) / 2) * st.height) };
  }

  // ------------------------------------------------------------------ test hooks
  /** Put Arianna at (x, z) (moved to the nearest free spot); returns where she ended up. */
  teleport(x: number, z: number) {
    this.player.place(x, z);
    this.frameCamera();
    this.follow.snap(this.player.pos);
    return { x: this.player.pos.x, z: this.player.pos.z };
  }

  /** Share (0..1) of sample points on Arianna the camera can see past the house's shown parts. */
  visibleShare() {
    const p = this.player.pos, cam = this.camera.position;
    const shown = (o: THREE.Object3D) => {
      for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false;
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      return !(m && !Array.isArray(m) && m.opacity < 0.5);   // faded out of the way
    };
    let seen = 0, n = 0;
    for (const y of [0.25, 0.6, 0.95, 1.1]) for (const dx of [-0.12, 0, 0.12]) {
      const target = new THREE.Vector3(p.x + dx, y, p.z);
      const dir = target.clone().sub(cam);
      const len = dir.length();
      this.ray.set(cam, dir.normalize());
      this.ray.far = len - 0.05;
      const blocked = this.ray.intersectObject(this.house, true).some((h) => shown(h.object));
      n++;
      if (!blocked) seen++;
    }
    this.ray.far = Infinity;
    return seen / n;
  }

  snapshot() {
    const p = this.player.pos, b = this.baxter.pos, e = this.elf.object.position, c = this.camera.position;
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    return {
      scene: this.id,
      house: this.usingGreybox ? 'greybox' : 'house.glb',
      player: { x: r3(p.x), z: r3(p.z), yaw: r3(this.player.actor.yaw), clip: this.player.actor.current, speed: r3(this.player.actor.speed) },
      room: roomAt(this.data, p.x, p.z)?.id ?? null,
      day: save.day,
      stars: save.stars,
      squishies: save.squishies,
      squishiesLeft: this.squishies.filter((s) => !s.collected).map((s) => ({ id: s.id, x: r3(s.object.position.x), z: r3(s.object.position.z) })),
      elf: { spot: this.spot.id, found: this.found, x: r3(e.x), y: r3(e.y), z: r3(e.z), clip: this.elf.current },
      hint: this.found ? 0 : this.fx.trailOn,
      baxter: { x: r3(b.x), z: r3(b.z), clip: this.baxter.actor.current },
      camera: { x: r3(c.x), y: r3(c.y), z: r3(c.z) },
      action: this.ctx.hud.currentAction,
      action2: this.secondIs === 'family' ? 'family' : this.ctx.hud.secondAction,
      stations: this.stations.snapshot(),
      outing: this.outing ? { ...this.outing, done: save.visitedToday.includes(this.outing.id) } : null,
      evening: save.outingDoneToday,
      door: this.doorNear,
      faded: this.occluders.faded,
      hidden: this.occluders.hidden,
      note: this.ctx.hud.noteText,
      quest: save.quests.active ? { id: save.quests.active.id, step: save.quests.active.step } : null,
    };
  }
}
