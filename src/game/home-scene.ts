// Home: Arianna's house in the morning. Find Gumdrop the elf (his spot shimmers after 25 s,
// no trail on the floor; never a fail), pick up the day's squishies, poke things, and once Gumdrop is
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
import { ACTIONS as HUD_ACTIONS, type Hud, type QuestView } from '../ui/hud';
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
import { RoomViews } from './wardrobe-ui';
import { contractNotes, houseBounds, roomAt, validateHouse, type ElfSpot, type HouseData } from './house-data';
import { Occluders } from './occluders';
import { Player } from './player';
import { CHORES, REST_LINE, StationSystem } from './stations/system';
import type { GameScene } from './scene-manager';
import { Squishy } from './squishy';
import { Wobbler } from './wobble';
import { HomeQuests } from './quests/home';
import { quests } from './quests/manager';
import { builtQuests, questById } from './quests/defs';
import { ActionPicker, type ActionCandidate } from './action';
import { Shimmer } from './shimmer';
import { BaxterGuide } from './quests/guide';
import { HelpCard, type HelpNext } from './quests/help';
import { Tutorial } from './tutorial';
import { REACH } from './family-data';
import type { IpadHost } from './ipad/host';

const FIND_RADIUS = 1.3;
const BED_RADIUS = 1.6;
/** Within this (m) of the bed spot Good night beats everything else (tier -1); the bed itself keeps her about 1.1 m off it, and the bed station's own spot is 1.4 m away. */
const BED_CORE = 1.25;
const PICKUP_RADIUS = 0.5;
const DOOR_RADIUS = 1.1;
const HINT_SOFT = 25;
/** The big button is coached (a pop and a hand) the first this-many times a guide brings her to a thing, per save. */
const COACH_TIMES = 2;
/**
 * A quieter world round the quest's thing (docs/INTERACTION.md 0, the owner Dec 19: "Tasks or things around the house
 * shouldn't fall close to quest objectives"): while a quest step is on, anything else within QUIET_R of the step's
 * thing is not offered (no button, no sparkle) unless she stands clearly nearer to it (by QUIET_MARGIN).
 */
const QUIET_R = 2.5;
const QUIET_MARGIN = 1;
/** "Standing still or nearly" for the action button (m/s): a walking thumb never starts anything. */
const STILL_SPEED = 0.6;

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
  /** Seconds left to wait for the big button to show after the guide brought her somewhere (then it is coached). */
  private coachWait = 0;
  private squishies: Squishy[] = [];
  private ray = new THREE.Raycaster();
  private leaving = false;
  stations!: StationSystem;
  occluders!: Occluders;
  /** Mom, Dad, Lilah (and the grandparents on a visit day): loaded in the background, null on the grey-box house. */
  family: Family | null = null;
  /** The one action button's choice (src/game/action.ts, docs/INTERACTION.md). */
  private picker = new ActionPicker();
  /** The loot sparkle on things to do (src/game/shimmer.ts). */
  shimmer!: Shimmer;
  /** Baxter the guide (src/game/quests/guide.ts). */
  guide!: BaxterGuide;
  /** Tap Baxter for help: his small card (src/game/quests/help.ts). */
  help!: HelpCard;
  /** Baxter's tutorial on the first Play (src/game/tutorial.ts). */
  tutorial!: Tutorial;
  private tutorialTried = false;
  /** Her room's decorations (null on the grey-box house or without the art) and the wardrobe / easel views. */
  decor: RoomDecor | null = null;
  views!: RoomViews;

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
    this.shimmer = new Shimmer(this.scene);
    this.guide = new BaxterGuide({ scene: this.scene, world: this.world, baxter: this.baxter, player: this.player, stage: this.ctx.stage, camera: () => this.camera });
    // she got where the way went: the big button is the next thing she sees (it pops with a hand the first times)
    this.guide.onArrive = () => { if ((save.coached ?? 0) < COACH_TIMES) this.coachWait = 2.5; };
    this.guide.reached = (name) => {
      const c = this.picker.current;
      if (!c || c.depth > 1) return false;
      return name.startsWith('station:') ? c.key === name : c.tier <= 0 || c.key.startsWith('quest:');
    };
    this.help = new HelpCard(this.ctx.stage);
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
    this.quest = this.makeQuest();
    this.tutorial = new Tutorial({
      stage: this.ctx.stage, hud: this.ctx.hud, player: this.player, baxter: this.baxter, guide: this.guide, stations: this.stations,
      world: this.world, fx: this.fx, camera: () => this.camera,
    });
    // the stations' own star markers give way to the shimmer
    this.stations.markers = false;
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

  /** The home's quest adapter (a fresh one also restarts a quest from its first step: questAgain). */
  private makeQuest() {
    return new HomeQuests({
      scene: this.scene, house: this.house, data: this.data, world: this.world, fx: this.fx, player: this.player, baxter: this.baxter,
      elf: this.elf, family: this.family, stations: this.stations, stage: this.ctx.stage, hud: this.ctx.hud,
      camera: () => this.camera,
      busy: () => this.stations.busy || this.views.busy || !!this.family?.busy || this.leaving || this.ctx.hud.titleOpen || this.tutorial.blocking,
      poke: (o) => this.wobbler.poke(o, 0.6),
      guide: this.guide,
      follow: this.follow,
      light: this.light,
      elfFound: () => this.found,
      findElf: () => {
        if (!this.found) this.findElf();
        else { void this.elf.playOnce('caught'); audio.pop(1.4); this.quest?.onElf(); }
      },
    });
  }

  /** The quests on the jobs card: every finished one (Play again) and the one she is on (Start this quest over). */
  private questList(): QuestView[] {
    const q = save.quests;
    const out: QuestView[] = [];
    const a = q.active ? questById(q.active.id) : null;
    if (a) out.push({ id: a.id, icon: a.keepIcon, title: a.title, state: 'active' });
    for (const def of builtQuests()) if (q.done.includes(def.id) && def.id !== a?.id) out.push({ id: def.id, icon: def.keepIcon, title: def.title, state: 'done' });
    return out;
  }

  /**
   * "Play again" (a finished quest, any time: the fun and the small replay reward, never the keepsake twice) or
   * "Start this quest over" (she is stuck): the quest goes back to its first step at once, and a fresh home
   * adapter runs it from there exactly as after a reload; Baxter then leads to it as for any quest.
   */
  questAgain(id: string, what: 'again' | 'restart') {
    if (this.stations.busy || this.views.busy || this.family?.busy || this.leaving || this.tutorial.blocking) return false;
    const def = questById(id);
    if (!def || !def.steps.length) return false;
    const a = save.quests.active;
    quests.restart(id, what === 'again' ? true : a?.id === id ? a.replay : save.quests.done.includes(id));
    if (this.quest) quests.detach(this.quest);
    this.player.locked = false;
    this.quest = this.makeQuest();
    quests.attach(this.quest);
    audio.sparkle(0.1);
    this.fx.burst(this.player.pos.clone().setY(1.1), 0xfff2a8, 16);
    return true;
  }

  enter() {
    this.ctx.input.onTap = (x, y) => this.tap(x, y);
    this.ctx.hud.onQuest = (id, what) => void this.questAgain(id, what);
    this.ctx.hud.beforeCard = () => this.ctx.hud.setQuests(this.questList());
    // the one action button: whatever thing the picker holds now (its id is the button's id, for the tests)
    for (const id of ['found', 'goodnight', 'station', 'family', 'quest', 'out', 'tutorial']) {
      this.ctx.hud.on(id, () => {
        if (this.leaving) return;
        const c = this.picker.current ?? this.pickAction();
        if (c && c.id === id) c.press();
      });
    }
    this.ctx.hud.on('back', () => this.stations.back());
    // in a task the same button does the step she is on (docs/INTERACTION.md "The big button does the step")
    this.ctx.hud.on('step', () => void this.stations.pressStep());
    this.ctx.hud.onHold = (on) => this.stations.holdStep(on);
    this.ctx.hud.still = () => this.player.actor.speed < STILL_SPEED;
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
    // no sparkle line on the floor to Gumdrop, ever (the father: "two lines"): the only line on a floor is Baxter's
    // paw prints after she asked him. The hunt clock only lights a shimmer on the hiding spot (updateShimmer).
    if (this.fx.trailOn) this.fx.trail([], 0);
    if (this.found || this.ctx.hud.titleOpen) return;
    if (this.stations.busy || this.views.busy || this.tutorial.active || this.guide.showing || this.leaving) return;
    this.huntTime += dt;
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
  /**
   * A tap on the 3D view (docs/INTERACTION.md). Taps only do harmless things here (a wobble, Baxter's hop, a
   * squishy's squeak) plus the quest's own taps (a line, the "!", a hidden sock, the shelf) and finding Gumdrop
   * (the hide-and-seek itself). Anything that starts something (a station, going out) is the action button's.
   * A tap in the thumb zone only moves a line on: that is where the action button and her thumb live.
   */
  private tap(x: number, y: number) {
    if (this.leaving || this.family?.busy || this.views.busy) return;
    const st = this.ctx.stage;
    const play = st.playRect();
    if (y > play.y + play.h) { this.quest?.tapLine(); return; }
    if (this.tutorial.tap()) return;
    if (this.quest?.tap(x, y)) return;   // a quest line, the "!", a hidden sock, the keepsake shelf
    if (this.quest?.pointerHit(x, y) && this.openHelp()) return;   // his face pointer at the edge is him too
    this.ray.setFromCamera(new THREE.Vector2((x / st.width) * 2 - 1, -(y / st.height) * 2 + 1), this.camera);
    const targets: THREE.Object3D[] = [this.elf.object, this.baxter.actor.object, this.house, ...this.squishies.map((s) => s.object)];
    const hit = this.ray.intersectObjects(targets, true).find((h) => h.object.visible);
    // a tap on (or near) Baxter is help (petting him is the action button when she stands by him)
    const onElf = !!hit && (() => { for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (o === this.elf.object) return true; return false; })();
    if (!onElf && this.onBaxter(x, y) && this.openHelp()) return;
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
    // (the garage's car bay no longer drives out on a tap: going out is the action button's "Drive out")
    const poke = findProp(hit.object, 'poke');
    if (poke) {
      this.wobbler.poke(poke);
      audio.pop(0.8 + Math.random() * 0.5);
      this.fx.burst(hit.point, 0xfff2a8, 8);
    }
  }

  // ------------------------------------------------------------------ tap Baxter for help
  /** Baxter's touch box on screen: his projected box grown to at least 110 px round his middle (a generous target). */
  baxterBox() {
    const o = this.baxter.actor.object;
    if (!o.visible) return null;
    const bb = new THREE.Box3().setFromObject(o);
    const st = this.ctx.stage;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
      const q = new THREE.Vector3(cx, cy, cz).project(this.camera);
      if (q.z > 1) return null;
      const sx = ((q.x + 1) / 2) * st.width, sy = ((1 - q.y) / 2) * st.height;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    const hw = Math.max(55, (x1 - x0) / 2 + 12), hh = Math.max(55, (y1 - y0) / 2 + 12);
    return { x: (x0 + x1) / 2 - hw, y: (y0 + y1) / 2 - hh, w: hw * 2, h: hh * 2 };
  }

  private onBaxter(x: number, y: number) {
    const b = this.baxterBox();
    return !!b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  /** Nothing else needs the screen: no close-up, no line or reward card, no tutorial, no jobs card, no together-moment. */
  private helpAllowed() {
    return !this.stations.busy && !this.views.busy && !this.leaving && !this.family?.busy && !this.ctx.hud.titleOpen
      && !this.ctx.hud.jobsCardOpen && !(this.quest?.lineBusy() ?? false) && !this.tutorial.blocking;
  }

  /** What is next, for the card: the quest's step, else a sparkling thing not done today (the nearest), else all done. */
  private helpNext(): { next: HelpNext; to: { x: number; z: number; name: string } | null } {
    const q = this.quest?.helpNext();
    if (q) return { next: q, to: null };
    const p = this.player.pos;
    const todo = this.stations.list.filter((s) => !save.stationsToday.includes(s.id))
      .sort((a, b) => Math.hypot(a.entry.pos[0] - p.x, a.entry.pos[1] - p.z) - Math.hypot(b.entry.pos[0] - p.x, b.entry.pos[1] - p.z))[0];
    if (todo) {
      const w = todo.activity.label.split(/\s+/);
      return { next: { icon: todo.activity.icon, text: w.length <= 3 ? `Next: ${todo.activity.label}` : w.slice(0, 5).join(' '), canShow: true }, to: { x: todo.entry.pos[0], z: todo.entry.pos[1], name: `station:${todo.id}` } };
    }
    return { next: { icon: '🌟', text: 'All done! Play anything!', canShow: false }, to: null };
  }

  /** She tapped Baxter: he comes to her and his card opens. */
  openHelp() {
    if (this.help.isOpen || !this.helpAllowed()) return false;
    const { next, to } = this.helpNext();
    this.guide.come();
    audio.bark();
    this.help.open(next, () => { this.guide.show(to); });
    return true;
  }

  // ------------------------------------------------------------------ the action button
  /** Everything she could do where she stands now, for the one action button (src/game/action.ts). */
  private candidates(): ActionCandidate[] {
    const out: ActionCandidate[] = [];
    const busy = this.stations.busy || this.views.busy;
    if (this.leaving || busy || this.family?.busy || this.ctx.hud.titleOpen || this.stations.cooling()) return out;
    // a quest beat that plays by itself (a camera move, a joke), a line or the reward card: no button meanwhile (a tap
    // meant for the line started a High five under it)
    if (this.quest?.quiet || this.quest?.lineUp()) return out;
    const p = this.player.pos;
    const t = this.tutorial.action();
    if (t) out.push(t);
    const q = this.quest?.questAction();
    if (q) out.push(q);
    if (!this.found) {
      out.push({ key: 'found', id: 'found', tier: 1, depth: this.elfDistance() / FIND_RADIUS, look: HUD_ACTIONS.found, press: () => this.findElf() });
    }
    if (this.found || save.outingDoneToday) {
      const [bx, , bz] = this.data.spawns.bed;
      // Right at her bed (within BED_CORE of the bed spot) Good night is tier -1: it ends the day, so the "Make the bed"
      // chore (its own spot is 1.4 m away) or a quest's thing standing beside it must never hide it. Farther out, in the
      // rest of the bed's range, it is an ordinary thing and the nearest wins, so the bed station's own spot still says
      // "Make the bed".
      const bd = Math.hypot(p.x - bx, p.z - bz);
      out.push({ key: 'goodnight', id: 'goodnight', tier: bd < BED_CORE ? -1 : 2, depth: bd / BED_RADIUS, look: HUD_ACTIONS.goodnight, press: () => void this.goodNight() });
    }
    if (this.townOk && this.router) {
      for (const d of this.data.doors ?? []) {
        if (d.to !== 'town') continue;
        const door: HomeDoor = d.id === 'garage_door' || d.id.startsWith('garage') ? 'garage_door' : 'front';
        const drive = door === 'garage_door';
        out.push({ key: `out:${d.id}`, id: 'out', tier: 2, depth: Math.hypot(p.x - d.pos[0], p.z - d.pos[1]) / DOOR_RADIUS, look: { icon: drive ? '🚗' : '🚪', label: drive ? 'Drive out' : 'Go out', kind: 'out' }, press: () => { this.doorNear = door; void this.goOut(door); } });
      }
    }
    const only = this.quest?.onlyStation() ?? null;
    const quiet = this.quietSpots();
    const crowded = (x: number, z: number) => this.crowded(quiet, x, z);
    for (const { st, depth } of this.stations.inReach(p, 1.3)) {
      if (only && st.id !== only) continue;
      const sq = this.quest?.stationQuest(st.id) ?? null;
      if (!sq && (this.waits(st) || crowded(st.entry.pos[0], st.entry.pos[1]))) continue;
      // a quest step that needs the station wins over its rest (the quest is never blocked)
      const resting = !sq && this.stations.resting(st);
      const look = sq ? { icon: sq.icon ?? st.activity.icon, label: sq.label ?? st.activity.label, kind: 'station' } : this.stations.look(st);
      const press = resting ? () => this.notNow(st.id) : () => void this.stations.start(st.id, this.quest?.stationQuest(st.id) ?? {});
      out.push({ key: `station:${st.id}`, id: 'station', tier: sq ? 0 : 2, depth, look, press });
    }
    // (quests 11 to 20: only the quest's own thing; no views or family moves to wander off to meanwhile)
    for (const v of only ? [] : this.views.inReach(p, 1.3)) {
      if (crowded(v.spot.pos[0], v.spot.pos[1])) continue;
      out.push({ key: `view:${v.spot.id}`, id: 'station', tier: 2, depth: v.depth, look: this.views.look(v.spot), press: () => { if (!this.stations.busy) void this.views.open(v.spot.id); } });
    }
    const fv = this.family && !this.family.busy && !only ? this.family.near() : null;
    const fat = fv ? this.family!.posOf(fv.id) : null;
    if (fv && !(fat && crowded(fat.x, fat.z))) {
      const depth = fat ? Math.hypot(fat.x - p.x, fat.z - p.z) / REACH[fv.id] : 1;
      out.push({ key: `family:${fv.id}`, id: 'family', tier: 2, depth, look: { icon: fv.icon, label: fv.label, kind: 'family' }, press: () => { this.family?.act(fv.id); } });
    }
    // someone with the "!" and she is at them: their Talk, not a Hug for whoever stands beside them, unless she is
    // clearly nearer to that other one
    const g = !save.quests.active && q && q.depth <= 1 ? this.quest?.shimmerTargets().find((t) => t.id.startsWith('q:giver:')) : null;
    if (g && q) {
      const mine = Math.hypot(g.at.x - p.x, g.at.z - p.z);
      return out.filter((c) => c === q || c.tier < 2 || c.id === 'out' || (c.id === 'family' && !!fat && Math.hypot(fat.x - p.x, fat.z - p.z) + 0.6 < mine));
    }
    // the tutorial's steps 1-3: the button offers only what Baxter is talking about (the thing he led her to, then
    // "Pet Baxter"), never Gumdrop's Found or a chore she walks past on the way (one invitation at a time)
    if (this.tutorial.blocking) {
      const st = this.tutorial.describe().station;
      return out.filter((c) => c.id === 'tutorial' || (this.tutorial.step === 'sparkle' && c.key === `station:${st}`));
    }
    return out;
  }

  /**
   * Where the quest step's things are now (floor x, z), while a step is on: the step's station (its stand spot), person
   * or spot, and the finds not found yet. Empty with no step on (a "!" offer alone does not quiet the house).
   */
  private quietSpots(): { x: number; z: number }[] {
    if (!save.quests.active || !this.quest) return [];
    const out: { x: number; z: number }[] = [];
    for (const t of this.quest.shimmerTargets()) {
      if (t.id.startsWith('q:giver:')) continue;
      const sid = t.id.startsWith('q:station:') ? t.id.slice('q:station:'.length) : null;
      const st = sid ? this.stations.get(sid) : null;
      out.push(st ? { x: st.entry.pos[0], z: st.entry.pos[1] } : { x: t.at.x, z: t.at.z });
    }
    return out;
  }

  /**
   * A chore that waits while a quest step is on (Dec 21): one in the room the step happens in, or any while Baxter is
   * showing the way. She was sent to cook with Babcia, passed the sink, and the big button said "Wash dishes".
   */
  private waits(st: { id: string; entry: { room: string } }) {
    if (!save.quests.active || !this.quest) return false;
    const targets = this.quest.shimmerTargets();
    // a moment to watch ("Here comes Mom!"): the step has no thing of its own, so nothing else calls her away
    if (!targets.length && this.quest.watching()) return true;
    if (!CHORES.has(st.id)) return false;
    if (this.guide.showing) return true;
    for (const t of targets) {
      if (t.id.startsWith('q:giver:') || t.id.startsWith('q:find:') || t.id.startsWith('q:sock:')) continue;
      const sid = t.id.startsWith('q:station:') ? t.id.slice('q:station:'.length) : null;
      const room = (sid ? this.stations.get(sid)?.entry.room : null) ?? roomAt(this.data, t.at.x, t.at.z)?.id;
      if (room === st.entry.room) return true;
    }
    return false;
  }

  /** Something at (x, z) is too near the quest's thing to be offered, unless she stands clearly nearer to it. */
  private crowded(quiet: { x: number; z: number }[], x: number, z: number) {
    const p = this.player.pos;
    const mine = Math.hypot(p.x - x, p.z - z);
    for (const q of quiet) {
      if (Math.hypot(q.x - x, q.z - z) >= QUIET_R) continue;
      if (mine + QUIET_MARGIN > Math.hypot(p.x - q.x, p.z - q.z)) return true;
    }
    return false;
  }

  /** A chore that is done for now was pressed: a wobble and one short line, nothing starts. */
  private notNow(id: string) {
    this.ctx.hud.wobble();
    audio.pop(0.8, 0.12);
    if (this.ctx.hud.sayText === null) this.ctx.hud.say(REST_LINE[id] ?? 'All done! Later!');
  }

  /** The thing the action button offers now (one or none). */
  /** Seconds to her next wave on the title screen. */
  private titleT = 0.8;

  private pickAction() {
    return this.picker.pick(this.candidates(), this.ctx.hud.actionHeld);
  }

  // ------------------------------------------------------------------ the shimmer
  /** Sparkle on today's stations not done yet, the squishies still lying about, and the quest's things (gold). */
  private updateShimmer(dt: number) {
    const sh = this.shimmer;
    const on = new Set<string>();
    // a close-up is on: no sparkles in it at all (the sink's other station sat in the picture, and the quest's gold
    // sparkles on the sink ringed her face while she washed her hands)
    if (!this.leaving && !this.stations.run) {
      const quiet = this.quietSpots();
      for (const st of this.stations.list) {
        const want = this.quest?.stationQuest(st.id);
        // done today: no sparkle (a chore comes back with it once its rest is over); near the quest's thing: quiet
        if (!want && save.stationsToday.includes(st.id) && (!CHORES.has(st.id) || this.stations.resting(st))) continue;
        if (!want && this.waits(st)) continue;
        if (!want && quiet.some((q) => Math.hypot(q.x - st.entry.pos[0], q.z - st.entry.pos[1]) < QUIET_R)) continue;
        const id = `st:${st.id}`;
        on.add(id);
        const f = st.focus;
        sh.set(id, new THREE.Vector3(f.x, Math.max(0.3, f.y + 0.12), f.z), { kind: want ? 'gold' : 'normal', size: 1 });
      }
      for (const sq of this.squishies) {
        if (sq.collected) continue;
        const id = `sq:${sq.id}`;
        on.add(id);
        sh.set(id, () => sq.object.position.clone().setY(sq.object.position.y + 0.12), { size: 0.6 });
      }
      // Gumdrop's hiding spot shimmers once she has looked about for a while (no trail to it)
      if (!this.found && this.huntTime >= HINT_SOFT) {
        on.add('elf');
        sh.set('elf', () => this.elf.object.position.clone().setY(this.elf.object.position.y + 0.25), { size: 0.8 });
      }
      for (const t of this.quest?.shimmerTargets() ?? []) {
        if (on.has(`st:${t.id.replace(/^q:station:/, '')}`)) continue;   // a quest station is already gold
        on.add(t.id);
        sh.set(t.id, t.at, { kind: 'gold', size: t.size });
      }
    }
    sh.keep('', on);
    // while Baxter's way shows, every ordinary sparkle goes down to about 15% (the way and its beacon are the guide)
    sh.dim(this.guide.showing ? 0.15 : 1);
    // the hall's muddy paw prints (the mop's mess) read as a second line to follow: they show only when the mop is
    // the thing to do now (Baxter leads there, or the mop task runs)
    this.mudPrints(this.guide.goalName !== 'station:mop');
    const cam = this.camera as THREE.PerspectiveCamera;
    const h = this.ctx.stage.height * this.ctx.stage.ratio;
    sh.update(dt, h / (2 * Math.tan(THREE.MathUtils.degToRad((cam.fov ?? 50) / 2))));
  }

  /**
   * The mop station's four house prints shrunk away while `hide` (and back after); left alone during another task, shown in
   * the mop task. By scale, not
   * `visible` (the house's room pass sets that every frame); a task's own `restore()` puts the scale back anyway.
   */
  private mudPrints(hide: boolean) {
    const st = this.stations.get('mop');
    if (!st) return;
    if (this.stations.busy) {
      if (this.stations.run?.st.id !== 'mop') return;
      hide = false;   // her own task: the mess is there to mop
    }
    for (const [name, o] of st.parts) {
      if (!name.startsWith('print_')) continue;
      const s0 = (o.userData.mudScale ??= o.scale.clone()) as THREE.Vector3;
      if (hide) o.scale.setScalar(1e-4);
      else if (o.scale.x < 1e-3) o.scale.copy(s0);
    }
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    // a quest camera move (src/game/quests/camkit.ts) runs on real time; its slowmo slows the whole scene
    const cam = this.quest?.cam;
    cam?.update(dt);
    if (cam) dt *= cam.timeScale;
    // the title's close view of her; it eases out to the room when Play is tapped
    this.follow.titleK = this.ctx.hud.titleOpen ? 1 : Math.max(0, this.follow.titleK - dt / 0.8);
    // on the title she waves hello now and then
    if (this.ctx.hud.titleOpen) {
      this.titleT -= dt;
      if (this.titleT <= 0) { this.titleT = 5; void this.player.actor.playOnce('wave'); }
    }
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
    const work = this.stations.busy ? this.stations.run?.focus ?? null : this.views.focus();
    this.family?.update(dt, busy || this.leaving || this.ctx.hud.titleOpen, work);   // a close-up: family near the work steps out of the picture
    // ... and so does Gumdrop: wherever he hides, he never sits in front of a target (a close-up needs every tap spot in plain view)
    this.elf.object.visible = !(work && this.inCloseUp(this.elf.object.position, work));

    // the one action button (docs/INTERACTION.md): one thing, picked by tier and depth, kept until she walks away
    const hud = this.ctx.hud;
    let c: ActionCandidate | null = null;
    if (this.stations.busy) {
      // a task: the button is the step she is on (its word is the hint's caption), never another thing
      this.picker.clear();
      const s = this.stations.stepAction();
      if (s) hud.setAction('step', s);
      else hud.setAction(null);
    } else {
      c = this.pickAction();
      if (c) hud.setAction(c.id, c.look);
      else hud.setAction(null);
    }
    this.doorNear = c?.id === 'out' ? (c.key.includes('garage') ? 'garage_door' : 'front') : null;

    // the shimmer on things to do; Baxter the guide; the tutorial (first Play only)
    this.updateShimmer(dt);
    const lineBusy = this.quest?.lineBusy() ?? false;
    if (!this.tutorialTried && !hud.titleOpen && !this.leaving) {
      this.tutorialTried = true;
      if (Tutorial.wanted()) this.tutorial.start();
    }
    this.tutorial.update(dt, busy || !!this.family?.busy || this.leaving);
    this.guide.update(dt, busy || !!this.family?.busy || this.leaving || hud.titleOpen || lineBusy || this.help.isOpen);
    if (this.help.isOpen && !this.helpAllowed()) this.help.close();   // never under a close-up, a line or a reward card
    if (this.coachWait > 0) {
      // the way ended at the thing: as soon as the big button offers it, it pops once with a hand on it
      this.coachWait -= dt;
      if (hud.currentAction && !this.stations.busy && hud.coach()) {
        this.coachWait = 0;
        save.coached = (save.coached ?? 0) + 1;
        writeSave();
      }
    }

    this.frameCamera();
    this.views.update(dt);
    this.follow.update(dt, this.family?.focus() ?? this.player.pos);   // a hug or high five: between the two of them
    if (!this.topRect) {
      const p = this.player.pos;
      const targets = [{ p: new THREE.Vector3(p.x, 0.3, p.z), keep: 0.1 }, { p: new THREE.Vector3(p.x, 0.6, p.z), keep: 0.1 }, { p: new THREE.Vector3(p.x, 1.05, p.z), keep: 0.1 }];
      const run = this.stations.run;
      if (run && this.follow.shotBlend > 0.5) targets.push({ p: run.focus.clone(), keep: 0.35 });
      const sub = this.quest?.q2.camSubject();   // a quest camera move: what it looks at stays in plain view
      if (sub) targets.push({ p: sub, keep: 0.35 });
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
    this.ctx.hud.onHold = null;
    this.ctx.hud.still = null;
    this.ctx.hud.onQuest = null;
    this.ctx.hud.beforeCard = null;
    this.tutorial.dispose();
    this.help.close();
    this.guide.dispose();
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
    this.shimmer.dispose();
    this.help.dispose();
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

  // ------------------------------------------------------------------ her iPad (src/game/ipad, docs/IPAD.md)
  private ipadH: IpadHost | null = null;
  /** The home joins the iPad: she lifts it where she stands; the map's trips leave by the garage (her car). */
  ipadHost(): IpadHost {
    return (this.ipadH ??= {
      free: () => {
        const hud = this.ctx.hud, q = this.quest;
        return !hud.titleOpen && !hud.jobsCardOpen && !this.leaving && !this.stations.busy && !this.views.busy && !this.family?.busy
          && !this.tutorial.blocking && !this.help.isOpen && !this.topRect && !this.player.locked && !this.player.scripted
          && !(q && (q.lineBusy() || q.quiet || q.offering?.walking));
      },
      body: () => ({ actor: this.player.actor, stands: true }),
      here: () => 'home',
      go: (to) => {
        if (to === 'home') return 'no';
        if (!this.router || !this.townOk) return 'no';
        if (this.leaving || this.stations.busy || this.views.busy) return 'later';
        // the way out she already has: the garage door, into her car (the town then drives on)
        void this.goOut('garage_door');
        return 'ok';
      },
      again: (id) => this.questAgain(id, 'again'),
      // a reply: the quest strip's whistle, and Baxter leads to whoever sent it (as when she taps the strip)
      guide: () => { this.guide.whistle(); },
    });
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
      action2: this.ctx.hud.secondAction,
      actionKey: this.picker.current?.key ?? null,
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
