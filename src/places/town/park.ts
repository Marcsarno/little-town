// The park on foot (docs/places/town.md, "The park"): three friends to meet and five small things to do.
// Harper (a little girl) plays on the east lawn, her grown-ups Kayla (on the bench) and Chris (standing,
// chatting) sit by the picnic blanket. They notice Arianna (and Baxter) with a wave and one short line.
// The things to do (park-toys.ts) start from big buttons when she is near: Fetch with Baxter, Catch with
// Chris, Tag with Harper, Feed the ducks, Pet Baxter. Every one is a 20-40 s toy with one input and a
// "Done" button; walking away or "Car" ends it at once. The first two different things in a visit give a
// star each.
//
// Rules this file keeps:
//  - the people (about 2 MB each) load only once she is out of the car at the park, one after the other in
//    the background, and pop in softly; dispose() (she drives away) frees their GPU memory and the props';
//  - nobody has a collider and nothing can trap her: her joystick always works (a quick flick is a throw,
//    a held drag walks), and "Car" works at any moment;
//  - the camera keeps her at least HER_PX_MIN px tall and frames the friend or toy she is using.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import type { Stick } from '../../core/input';
import { loadModel, cloneModel } from '../../core/models';
import type { Stage } from '../../core/stage';
import { Silhouettes } from './park-ghost';
import { angleDelta, damp } from '../../core/tween';
import { Actor } from '../../game/actor';
import type { Baxter } from '../../game/baxter';
import { addPackClips, packFit } from '../../game/clip-pack';
import type { P2, World } from '../../game/collision';
import type { Fx } from '../../game/fx';
import { LOOKS, makePerson } from '../../game/placeholder';
import type { Player } from '../../game/player';
import {
  BASKET_ON_BLANKET, BENCH, BLANKET, CATCH, CHRIS_HOME, DOG_NOTICE, DUCKS, FETCH, FRIEND_HEIGHT, FRIEND_IDS, FRIEND_NAME, FRIEND_PACK,
  GREET_COOLDOWN, HARPER_STOPS, HER_PACK, HER_PX, HER_PX_MIN, HINT_AFTER, KAYLA_SEAT_SIDE, LINES, NOTICE, PET, POND, STARS_PER_VISIT,
  TAG, TOYS, type FriendId, type Spot, type ToyId,
} from './park-data';
import { makeToy, teaching, type Toy, type ToyCtx } from './park-toys';
import { ParkUi, type Bubble } from './park-ui';
import type { TreeLights } from './xmas-tree';

/** The town camera's numbers (camera.ts): pitch, field of view, on-foot framing. */
const PITCH = THREE.MathUtils.degToRad(52);
const FOOT_W = 6.5;
const FOOT_MIN_H = 11;
const SPOT_FOOT = 0.6;
const HER_H = 1.2;

const PERSON_CLIPS = ['idle', 'walk', 'run', 'cheer', 'wave', 'sit', 'look_around', 'pickup', 'sleep', 'drive'];
const TINT: Record<FriendId, Partial<typeof LOOKS.arianna>> = {
  harper: { top: 0x58b368, bottom: 0x58b368, hair: 0x8a5a34 },
  kayla: { top: 0x6fa8dc, bottom: 0x3d4f8a, hair: 0x4a2e1e },
  chris: { top: 0xf2f0e8, bottom: 0x55607a, hair: 0x3b2a20 },
};

export interface ParkDeps {
  scene: THREE.Scene;
  stage: Stage;
  camera: () => THREE.PerspectiveCamera;
  player: Player;
  baxter: Baxter;
  world: World;
  fx: Fx;
  town: THREE.Object3D;
  /** The town's own button layer (`.pl-town`): the park's buttons go inside it. */
  uiRoot: HTMLElement;
  /** True when the real town model is in use (the spots are tuned for it). */
  real: boolean;
  /** The green she may walk on [x0, z0, x1, z1]. */
  area: [number, number, number, number];
  addStar(): void;
  /** The town's Christmas tree (xmas-tree.ts) for the "Lights" game; null: no such game here. */
  tree?: TreeLights | null;
}

interface Friend {
  id: FriendId;
  actor: Actor | null;
  home: Spot;
  appear: number;
  /** base: the routine; greet: saying hello; busy: a thing to do has them. */
  state: 'base' | 'greet' | 'busy';
  cooldown: number;
  dogCool: number;
  line: number;
  dogLine: number;
  g: number;
  greeted: boolean;
  bubble: Bubble | null;
  /** The clip the routine wants. */
  want: string;
  timer: number;
  /** Harper's stop, and whether she is walking to it. */
  stop: number;
  walking: boolean;
  /** Seat floor height (Kayla). */
  y: number;
  /** A one-shot clip in a seated person's greeting ends at this time. */
  seatedWave: number;
  /** Seconds left of cheering (the tree is lit): Kayla raises her hand, the others clap. */
  cheerT: number;
}

/** Fresh hearts texture (the family's look). */
let heartTex: THREE.CanvasTexture | null = null;
function heartTexture() {
  if (heartTex) return heartTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ff5f8f';
  g.beginPath();
  g.moveTo(32, 56);
  g.bezierCurveTo(4, 36, 6, 8, 24, 10);
  g.bezierCurveTo(30, 11, 32, 16, 32, 18);
  g.bezierCurveTo(32, 16, 34, 11, 40, 10);
  g.bezierCurveTo(58, 8, 60, 36, 32, 56);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.ellipse(21, 22, 6, 4, -0.6, 0, Math.PI * 2);
  g.fill();
  heartTex = new THREE.CanvasTexture(c);
  heartTex.colorSpace = THREE.SRGBColorSpace;
  return heartTex;
}
interface Heart { s: THREE.Sprite; v: THREE.Vector3; age: number; life: number }

/** Free a model's GPU memory (geometry, materials, textures). */
export function freeObject(o: THREE.Object3D) {
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    if (!m.isMesh && !(n as THREE.Points).isPoints) return;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
      mat.dispose();
    }
  });
}

/** Finger on the screen (column px): a quick flick is a throw, a held drag walks, a short touch is a tap. */
interface Finger { id: number; x0: number; y0: number; t0: number; x: number; y: number; kind: 'wait' | 'flick' | 'drag' }

export class Park {
  readonly friends: Friend[] = [];
  readonly ui: ParkUi;
  toy: Toy | null = null;
  /** Where the things to do are (nudged to free ground in the grey-box town). */
  readonly spots: { fetch: P2; fetchStand: Spot; catchChris: Spot; catchHer: Spot; tag: P2; duckStand: Spot; bag: P2; bench: Spot; kayla: Spot; chrisHome: Spot; blanket: Spot; harper: Spot[]; pond: typeof POND | null };
  private disposed = false;
  private heartList: Heart[] = [];
  private heartMat: THREE.SpriteMaterial | null = null;
  private props: THREE.Object3D | null = null;
  /** Props in the world (fetch ball, blanket, basket, crumb bag), and the ducks. */
  readonly items: { ball: THREE.Object3D | null; softBall: THREE.Object3D | null; bag: THREE.Object3D | null; blanket: THREE.Object3D | null; basket: THREE.Object3D | null; ducks: THREE.Object3D[] } = { ball: null, softBall: null, bag: null, blanket: null, basket: null, ducks: [] };
  private townDucks: THREE.Object3D[] = [];
  private finger: Finger | null = null;
  private stillFor = 0;
  private lastProgress = 0;
  /** She touched (tapped or flicked) since the thing to do started: until then the ghost hand shows at once. */
  private touched = false;
  time = 0;
  /** Stars given this visit (and for which things). */
  readonly starred: ToyId[] = [];
  /** Things played this visit (started). */
  readonly played: ToyId[] = [];
  /** Freed resources when she drove away (tests). */
  freed = { people: 0, props: 0 };
  /** The last thing to do and how it ended (tests). */
  lastEnd: { id: ToyId; why: string } | null = null;
  ready = { people: false, props: false, clips: false };
  private canvas: HTMLCanvasElement;
  private v = new THREE.Vector3();
  private sil = new Silhouettes();

  constructor(readonly d: ParkDeps) {
    this.ui = new ParkUi(d.uiRoot, d.stage.container);
    this.ui.handlers.toy = (id) => this.start(id);
    this.ui.handlers.done = () => this.end('done');
    const free = (x: number, z: number): P2 => (d.real ? { x, z } : d.world.nearestFree(x, z));
    const spot = (s: Spot): Spot => ({ ...free(s.x, s.z), yaw: s.yaw });
    // the bench seat (Kayla) and the grown-ups' corner
    const right = { x: -Math.cos(BENCH.yaw), z: Math.sin(BENCH.yaw) };
    const kayla = { x: BENCH.x + right.x * KAYLA_SEAT_SIDE, z: BENCH.z + right.z * KAYLA_SEAT_SIDE, yaw: BENCH.yaw };
    const pond = d.real ? POND : this.greyPond();
    this.spots = {
      fetch: free(FETCH.ball.x, FETCH.ball.z), fetchStand: spot(FETCH.stand), catchChris: spot(CATCH.chris), catchHer: spot(CATCH.her),
      tag: free(TAG.x, TAG.z), bench: { ...BENCH }, kayla: d.real ? kayla : spot(kayla), chrisHome: spot(CHRIS_HOME), blanket: spot(BLANKET),
      harper: HARPER_STOPS.map(spot), pond,
      duckStand: pond ? spot({ x: pond.x, z: pond.z + pond.rz + 0.85, yaw: Math.PI }) : spot(FETCH.stand),
      bag: pond ? free(pond.x + 0.85, pond.z + pond.rz + 1.0) : free(DUCKS.bag.x, DUCKS.bag.z),
    };
    for (const id of FRIEND_IDS) {
      const home = id === 'kayla' ? this.spots.kayla : id === 'chris' ? this.spots.chrisHome : this.spots.harper[0];
      this.friends.push({ id, actor: null, home, appear: 0, state: 'base', cooldown: 0, dogCool: 4, line: 0, dogLine: 0, g: 0, greeted: false, bubble: null, want: 'idle', timer: 1 + Math.random() * 2, stop: 0, walking: false, y: 0, seatedWave: 0, cheerT: 0 });
    }
    // town ducks (the pond's own three): the park's clay ducks take their place while she is here
    d.town.traverse((o) => { if (/^duck_\d+$/.test(o.name)) this.townDucks.push(o); });
    // she and Baxter show through the tree crowns as a soft shape (only while they are on foot in the park)
    this.sil.add(this.her.object);
    this.sil.add(this.dog.object);
    this.canvas = d.stage.renderer.domElement;
    this.canvas.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
  }

  /** The grey-box town's pond (greybox.ts: a round pond a third of the way up the park), or null. */
  private greyPond() {
    const [x0, z0, x1, z1] = this.d.area;
    const cx = (x0 + x1) / 2;
    return { x: cx + 0.5, z: z0 + (z1 - z0) * 0.32, rx: 3.3, rz: 3.3, y: 0.1 };
  }

  get her() {
    return this.d.player.actor;
  }
  get dog() {
    return this.d.baxter.actor;
  }
  friend(id: FriendId) {
    return this.friends.find((f) => f.id === id)!;
  }

  // ------------------------------------------------------------------ loading (in the background)
  /** Load the props, her clips and the friends one after the other; resolves when all are there (or failed). */
  async load() {
    try {
      const asset = await loadModel('park_props');
      if (this.disposed) return;
      if (asset) this.props = cloneModel(asset);
      this.placeProps();
    } catch (e) {
      console.warn('[art] park props could not be set up', e);
    }
    this.ready.props = true;
    try {
      await addPackClips(this.her, HER_PACK);
    } catch (e) {
      console.warn('[park] clips for Arianna failed', e);
    }
    this.ready.clips = true;
    for (const f of this.friends) {
      if (this.disposed) return;
      try {
        await this.loadFriend(f);
      } catch (e) {
        console.warn(`[art] park: ${f.id} could not be set up`, e);
      }
      await new Promise((r) => setTimeout(r, 30));
    }
    this.ready.people = true;
  }

  private async loadFriend(f: Friend) {
    const h = FRIEND_HEIGHT[f.id];
    const defaults: Record<string, { speed?: number }> = {};
    for (const n of PERSON_CLIPS) defaults[n] = n === 'walk' ? { speed: 0.8 } : n === 'run' ? { speed: 2.2 } : {};
    const actor = await Actor.create(f.id, h, () => makePerson({ ...LOOKS.arianna, ...TINT[f.id] }, h), defaults);
    if (this.disposed) { freeObject(actor.object); return; }
    await addPackClips(actor, FRIEND_PACK[f.id]);
    if (this.disposed) { freeObject(actor.object); return; }
    f.actor = actor;
    actor.object.position.set(f.home.x, 0, f.home.z);
    actor.yaw = f.home.yaw;
    actor.object.scale.setScalar(0.01);
    this.d.scene.add(actor.object);
    this.sil.add(actor.object);   // a friend behind a tree crown still shows
    f.bubble = this.ui.makeBubble();
    this.setBase(f);
    actor.update(0);
  }

  /** Prop object by name (a clone at the origin), or a plain stand-in when the props file is missing. */
  prop(name: string): THREE.Object3D | null {
    const src = this.props?.getObjectByName(name);
    if (src) {
      const o = src.clone(true);
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      o.traverse((n) => { if ((n as THREE.Mesh).isMesh) { n.castShadow = true; n.receiveShadow = true; } });
      return o;
    }
    if (name === 'ball' || name === 'soft_ball') {
      const r = name === 'ball' ? 0.065 : 0.1;
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshStandardMaterial({ color: name === 'ball' ? 0xe8484e : 0xffd66b, roughness: 0.6 }));
      m.castShadow = true;
      return m;
    }
    return null;
  }

  private placeProps() {
    const s = this.spots, sc = this.d.scene;
    const ball = this.prop('ball');
    if (ball) { ball.position.set(s.fetch.x, 0.035 + 0.065, s.fetch.z); sc.add(ball); }
    this.items.ball = ball;
    const soft = this.prop('soft_ball');
    if (soft) { soft.visible = false; sc.add(soft); }
    this.items.softBall = soft;
    const bl = this.prop('blanket');
    if (bl) { bl.position.set(s.blanket.x, 0.035, s.blanket.z); bl.rotation.y = s.blanket.yaw; sc.add(bl); }
    this.items.blanket = bl;
    const bk = this.prop('picnic_basket');
    if (bk) {
      const c = Math.cos(s.blanket.yaw), n = Math.sin(s.blanket.yaw);
      bk.position.set(s.blanket.x + BASKET_ON_BLANKET.x * c + BASKET_ON_BLANKET.z * n, 0.055, s.blanket.z - BASKET_ON_BLANKET.x * n + BASKET_ON_BLANKET.z * c);
      bk.rotation.y = s.blanket.yaw + 0.3;
      sc.add(bk);
    }
    this.items.basket = bk;
    const bag = this.prop('crumb_bag');
    if (bag && s.pond) { bag.position.set(s.bag.x, 0.035, s.bag.z); bag.rotation.y = 0.4; sc.add(bag); }
    this.items.bag = bag;
    // ducks on the pond: the clay duck from the props, in the town ducks' places (and one more)
    const pond = s.pond;
    if (pond) {
      const at: [number, number, number][] = this.townDucks.length
        ? this.townDucks.map((t) => [t.position.x, t.position.z, t.rotation.y] as [number, number, number])
        : [[pond.x - 1.2, pond.z + 0.3, 0.3], [pond.x + 0.6, pond.z - 0.5, 3.5], [pond.x + 1.7, pond.z + 0.6, 2.4]];
      at.push([pond.x - 0.2, pond.z + 0.9, 1.2]);
      for (const [x, z, yaw] of at.slice(0, DUCKS.count)) {
        const dk = this.prop('duck');
        if (!dk) break;
        dk.position.set(x, pond.y - 0.02, z);
        dk.rotation.y = yaw;
        dk.scale.setScalar(0.9);
        sc.add(dk);
        this.items.ducks.push(dk);
      }
      if (this.items.ducks.length) for (const t of this.townDucks) t.visible = false;
      else this.items.ducks = this.townDucks;   // no clay ducks: the town's own paddle about
    }
  }

  // ------------------------------------------------------------------ people's everyday
  private seatOf(a: Actor, clip: string) {
    if (clip === 'sit') return a.sidecar.seat_height ?? 0.2 * (a.sidecar.height ?? 1);
    return packFit(a, clip)?.seat ?? a.sidecar.seat_height ?? 0.3;
  }

  private setBase(f: Friend) {
    const a = f.actor!;
    f.state = 'base';
    if (f.id === 'kayla') {
      f.want = 'sit';
      a.object.position.set(f.home.x, 0, f.home.z);
      f.y = THREE.MathUtils.clamp(BENCH.seatTop - this.seatOf(a, 'sit'), -0.1, 0.36);
    } else if (f.id === 'chris') {
      f.want = a.has('talk') ? 'talk' : 'idle';
      f.timer = 4 + Math.random() * 2;
    } else {
      f.want = 'idle';
      f.timer = 1.5;
    }
    a.rest = f.want;
    a.play(f.want, 1, 0.2);
  }

  /** Back to the routine after a thing to do (a walk home first if they are away). */
  release(id: FriendId) {
    const f = this.friend(id);
    if (!f.actor) return;
    const a = f.actor;
    f.state = 'base';
    f.cooldown = GREET_COOLDOWN;
    a.stop();
    if (id === 'harper') {
      f.walking = false;
      f.want = 'idle';
      f.timer = 1;
    } else {
      const h = f.home;
      if (Math.hypot(a.object.position.x - h.x, a.object.position.z - h.z) > 0.1) {
        f.walking = true;
        void this.walkRoute(a, this.routeHome(f), 1.3).then(() => { f.walking = false; if (f.state === 'base') this.setBase(f); });
        return;
      }
      this.setBase(f);
    }
  }

  /** Chris goes round the front of the bench, never through it. */
  routeHome(f: Friend): P2[] {
    if (f.id !== 'chris') return [f.home];
    return [{ x: 15.3, z: -17.75 }, f.home];
  }

  /** Walk an actor along way points (no collisions: people never block, they pass round by their way points). */
  async walkRoute(a: Actor, pts: P2[], speed: number) {
    for (const p of pts) {
      if (this.disposed) return;
      await a.moveTo(p.x, p.z, speed, null);
    }
  }

  private routine(f: Friend, dt: number) {
    const a = f.actor!;
    if (f.walking) return;
    f.timer -= dt;
    if (f.id === 'chris') {
      if (f.timer <= 0) {
        if (f.want === 'talk') { f.want = 'idle'; f.timer = 2.4; if (a.has('nod')) void this.once(a, 'nod'); }
        else { f.want = a.has('talk') ? 'talk' : 'idle'; f.timer = 4 + Math.random() * 3; }
      }
      a.turnTo(f.home.yaw, dt, 3);
    } else if (f.id === 'harper') {
      // toddles between her play spots: a hop or two and some clapping at each
      if (f.timer <= 0) {
        f.want = 'idle';
        const r = Math.random();
        if (r < 0.35) { f.stop = (f.stop + 1) % this.spots.harper.length; const s = this.spots.harper[f.stop]; f.walking = true; void a.moveTo(s.x, s.z, 0.45, this.d.world).then(() => { f.walking = false; }); f.timer = 2 + Math.random(); }
        else if (r < 0.65 && a.has('jump')) { void this.once(a, 'jump'); f.timer = 1.6; }
        else if (r < 0.85 && a.has('clap')) { f.want = 'clap'; f.timer = 1.8; }
        else { f.want = a.has('look_around') ? 'look_around' : 'idle'; f.timer = 2.5; }
      }
      if (!f.walking) a.turnTo(this.spots.harper[f.stop].yaw, dt, 2);
    }
    if (!a.busy && !a.moving && a.current !== f.want) { a.rest = f.want; a.play(f.want); }
    else if (!a.busy) a.rest = f.want;
  }

  /** A one-shot clip that restarts even when the same clip just ended. */
  once(a: Actor, clip: string, timeScale = 1) {
    if (a.current === clip) a.play('idle', 1, 0);
    const p = a.playOnce(clip);
    if (timeScale !== 1) a.play(clip, timeScale);
    return p;
  }

  private dist(f: Friend, p: P2) {
    const a = f.actor!.object.position;
    return Math.hypot(a.x - p.x, a.z - p.z);
  }

  private everyday(f: Friend, dt: number, calm: boolean) {
    f.cooldown = Math.max(0, f.cooldown - dt);
    f.dogCool = Math.max(0, f.dogCool - dt);
    if (f.cheerT > 0) {
      f.cheerT -= dt;
      const a = f.actor!;
      if (f.cheerT <= 0) this.setBase(f);
      else { a.rest = f.want; if (!a.busy && !a.moving && a.current !== f.want) a.play(f.want); return; }
    }
    if (f.state === 'greet') { this.greeting(f, dt); return; }
    this.routine(f, dt);
    if (calm || f.appear < 1 || this.anyBubble(f)) return;
    const her = this.her.object.position, dog = this.dog.object.position;
    if (f.cooldown <= 0 && this.dist(f, her) < NOTICE) this.startGreeting(f, LINES[f.id].greet[f.line++ % LINES[f.id].greet.length]);
    else if (f.id === 'harper' && f.dogCool <= 0 && this.dist(f, dog) < DOG_NOTICE) {
      f.dogCool = GREET_COOLDOWN;
      this.startGreeting(f, LINES.harper.dog[f.dogLine++ % LINES.harper.dog.length], true);
    }
  }

  private anyBubble(f: Friend) {
    return this.friends.some((o) => o !== f && o.bubble && !o.bubble.el.hidden);
  }

  private startGreeting(f: Friend, text: string, dog = false) {
    const a = f.actor!;
    f.state = 'greet';
    f.g = 0;
    f.greeted = false;
    if (a.moving) { a.stop(); f.walking = false; }
    if (!dog) f.cooldown = GREET_COOLDOWN;
    this.say(f.id, text, 2.6);
    (f as Friend & { dogGreet?: boolean }).dogGreet = dog;
  }

  private greeting(f: Friend, dt: number) {
    const a = f.actor!;
    const dog = (f as Friend & { dogGreet?: boolean }).dogGreet;
    const p = dog ? this.dog.object.position : this.her.object.position;
    f.g += dt;
    const want = Math.atan2(p.x - a.object.position.x, p.z - a.object.position.z);
    const seated = f.id === 'kayla';
    const limit = seated ? 0.9 : Math.PI;
    a.turnTo(f.home.yaw + Math.max(-limit, Math.min(limit, angleDelta(f.home.yaw, want))), dt, 8);
    if (!f.greeted && f.g > 0.25) {
      f.greeted = true;
      if (seated) {
        if (a.has('hand_up')) { a.play('hand_up'); f.seatedWave = 1.6; }
      } else if (f.id === 'harper' && dog) {
        void this.once(a, a.has('clap') ? 'jump' : 'wave');
        this.giggle();
      } else {
        void this.once(a, 'wave');
        if (f.id === 'harper') this.giggle();
      }
    }
    if (f.seatedWave > 0) {
      f.seatedWave -= dt;
      if (f.seatedWave <= 0) a.play('sit');
    }
    if (f.g > 2.6 && !a.busy && f.seatedWave <= 0) {
      f.state = 'base';
      if (f.id === 'harper') f.timer = 0.6;
    }
  }

  /** The tree is lit: the friends cheer (Kayla, sitting, raises her hand; Chris and Harper clap) and one says a line. */
  celebrate(secs = 3.4) {
    let spoke = false;
    for (const f of this.friends) {
      const a = f.actor;
      if (!a) continue;
      if (a.moving) { a.stop(); f.walking = false; }
      const clip = f.id === 'kayla' ? 'hand_up' : 'clap';
      if (!a.has(clip)) continue;
      f.state = 'base';
      f.cheerT = secs;
      f.want = clip;
      f.seatedWave = 0;
      a.rest = clip;
      a.play(clip);
      if (!spoke && f.appear >= 1 && f.id !== 'harper') { spoke = true; this.say(f.id, f.id === 'chris' ? 'So sparkly!' : 'How pretty!', Math.min(2.6, secs)); }
    }
    this.giggle();
  }

  /** "+1 star" over her head (the star itself is banked by the town: once a day for the tree). */
  starPop() {
    const p = this.project(this.her.object.position.clone().setY(1.45));
    if (p) this.ui.star(p.x, p.y);
    audio.sparkle(0.12);
  }

  giggle() {
    for (const [i, fq] of [760, 920, 840].entries()) audio.tone({ freq: fq, to: fq * 1.18, dur: 0.07, vol: 0.09, type: 'triangle', when: i * 0.085 });
  }

  say(id: FriendId, text: string, secs = 2.4) {
    const f = this.friend(id);
    if (f.bubble && f.actor) this.ui.say(f.bubble, text, secs);
  }

  private placeBubbles(dt: number) {
    const st = this.d.stage, cam = this.d.camera(), play = st.playRect();
    for (const f of this.friends) {
      const b = f.bubble;
      if (!b || b.el.hidden) continue;
      b.t -= dt;
      if (b.t <= 0 || !f.actor) { b.el.hidden = true; continue; }
      b.el.classList.toggle('out', b.t < 0.25);
      const a = f.actor, h = (a.sidecar.height ?? FRIEND_HEIGHT[f.id]) * (f.id === 'kayla' ? 0.78 : 1);
      this.v.set(a.object.position.x, a.object.position.y + h + 0.05, a.object.position.z).project(cam);
      if (this.v.z > 1) { b.el.hidden = true; continue; }
      const hx = ((this.v.x + 1) / 2) * st.width, hy = ((1 - this.v.y) / 2) * st.height;
      // a friend off the picture keeps quiet (no bubble stuck to the edge)
      if (hx < 0 || hx > st.width || hy < play.y - 40 || hy > play.y + play.h) { b.el.hidden = true; continue; }
      let side = false;
      let x = hx - b.w / 2, y = hy - b.h - 14;
      if (y < play.y + 4) {
        side = true;
        y = Math.max(play.y + 4, hy - 4);
        x = hx + 30;
        if (x + b.w > st.width - 8) x = hx - 30 - b.w;
      }
      x = Math.max(8, Math.min(st.width - 8 - b.w, x));
      y = Math.min(y, play.y + play.h - b.h - 4);
      b.el.style.left = `${x.toFixed(1)}px`;
      b.el.style.top = `${y.toFixed(1)}px`;
      b.el.style.setProperty('--tail', `${Math.max(14, Math.min(b.w - 14, hx - x)).toFixed(1)}px`);
      b.el.classList.toggle('side', side);
    }
  }

  /** A little burst of hearts rising from a point. */
  hearts(at: THREE.Vector3, n = 8) {
    if (!this.heartMat) this.heartMat = new THREE.SpriteMaterial({ map: heartTexture(), transparent: true, depthWrite: false, toneMapped: false });
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(this.heartMat.clone());
      s.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.2, (Math.random() - 0.5) * 0.3));
      s.scale.setScalar(0.01);
      s.renderOrder = 10;
      this.d.scene.add(s);
      this.heartList.push({ s, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3), age: -i * 0.04, life: 1.2 + Math.random() * 0.4 });
    }
  }

  private updateHearts(dt: number) {
    for (const h of this.heartList) {
      h.age += dt;
      if (h.age < 0) continue;
      h.s.position.addScaledVector(h.v, dt);
      const k = h.age / h.life;
      h.s.scale.setScalar(0.2 * Math.min(1, h.age * 7) * (1 + 0.15 * Math.sin(h.age * 9)));
      (h.s.material as THREE.SpriteMaterial).opacity = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
    }
    for (const h of this.heartList.filter((x) => x.age >= x.life)) {
      this.d.scene.remove(h.s);
      (h.s.material as THREE.Material).dispose();
    }
    this.heartList = this.heartList.filter((x) => x.age < x.life);
  }

  // ------------------------------------------------------------------ input
  private down = (e: PointerEvent) => {
    if (this.disposed) return;
    const g = this.d.stage.toGame(e.clientX, e.clientY), st = this.d.stage;
    if (g.y < st.playRect().y || g.x < 0 || g.x > st.width || this.finger) return;
    this.finger = { id: e.pointerId, x0: g.x, y0: g.y, t0: performance.now(), x: g.x, y: g.y, kind: 'wait' };
  };

  private move = (e: PointerEvent) => {
    const f = this.finger;
    if (!f || f.id !== e.pointerId) return;
    const g = this.d.stage.toGame(e.clientX, e.clientY);
    f.x = g.x;
    f.y = g.y;
    if (f.kind !== 'wait') return;
    const dx = g.x - f.x0, dy = f.y0 - g.y, d = Math.hypot(dx, dy), age = performance.now() - f.t0;
    // a quick push up the screen is a throw; down or sideways (or slow) is walking
    const upward = dy > Math.abs(dx) * 0.5;
    if (upward && dy > 46 && age < 450) {
      f.kind = 'flick';
      if (this.toy) this.ui.touch(f.x0, f.y0);
      this.swipe(dx / (d || 1), dy / (d || 1), Math.min(1, Math.max(0, (d / Math.max(age, 16)) / 2.2)));
    } else if ((!upward && d > 24) || (age > 260 && d > 14)) f.kind = 'drag';
  };

  private up = (e: PointerEvent) => {
    const f = this.finger;
    if (!f || f.id !== e.pointerId) return;
    this.finger = null;
    const g = this.d.stage.toGame(e.clientX, e.clientY);
    const dx = g.x - f.x0, dy = f.y0 - g.y, d = Math.hypot(dx, dy), age = performance.now() - f.t0;
    if (f.kind !== 'wait') return;
    if (d < 16 && age < 450) { if (this.toy) this.ui.touch(f.x0, f.y0); this.tap(f.x0, f.y0); }
    else if (dy > 30 && age < 600) { if (this.toy) this.ui.touch(f.x0, f.y0); this.swipe(dx / (d || 1), dy / (d || 1), 0.4); }
  };

  /** The stick Arianna's legs get: held still while a flick is being told apart from a drag. */
  filter(stick: Stick): Stick {
    const t = this.toy;
    if (t && t.swipes && this.finger && this.finger.kind !== 'drag') return { x: 0, y: 0 };
    if (t?.stickScale !== undefined && t.stickScale < 1) {
      const m = Math.hypot(stick.x, stick.y), k = t.stickScale;
      return m > k ? { x: (stick.x / m) * k, y: (stick.y / m) * k } : stick;
    }
    return stick;
  }

  /** A swipe: dx right, dy up (unit), power 0..1. */
  swipe(dx: number, dy: number, power: number) {
    if (!this.toy) return false;
    this.touched = true;
    this.toy.swipe(dx, dy, power);
    return true;
  }

  tap(x: number, y: number) {
    if (!this.toy) return false;
    this.touched = true;
    this.toy.tap(x, y);
    return true;
  }

  // ------------------------------------------------------------------ things to do
  /** What she could start here (nearest first, at most two). */
  near(): ToyId[] {
    if (this.toy) return [];
    const p = this.her.object.position, out: [ToyId, number][] = [];
    const dd = (q: P2) => Math.hypot(q.x - p.x, q.z - p.z);
    const s = this.spots;
    if (this.items.ball && dd(s.fetch) < FETCH.reach) out.push(['fetch', dd(s.fetch)]);
    const chris = this.friend('chris'), harper = this.friend('harper');
    if (chris.actor && chris.appear >= 1 && chris.state !== 'busy' && !chris.walking && this.dist(chris, p) < CATCH.reach) out.push(['catch', this.dist(chris, p)]);
    if (harper.actor && harper.appear >= 1 && harper.state !== 'busy' && this.dist(harper, p) < TAG.reach) out.push(['tag', this.dist(harper, p)]);
    if (s.pond && this.items.ducks.length && dd(s.duckStand) < DUCKS.reach) out.push(['ducks', dd(s.duckStand)]);
    const dog = this.dog.object.position;
    const dogNear = Math.hypot(dog.x - p.x, dog.z - p.z) < PET.reach;
    // the town tree: the Lights game, when it is not lit for today yet
    const tree = this.d.tree;
    if (tree && !tree.lit && Math.hypot(tree.stand.x - p.x, tree.stand.z - p.z) < tree.reach) out.push(['lights', Math.hypot(tree.stand.x - p.x, tree.stand.z - p.z)]);
    out.sort((a, b) => a[1] - b[1]);
    const ids = out.map((o) => o[0]);
    // Pet Baxter: anywhere he is close and she stands still, but only when no other thing to do is offered
    if (dogNear && ids.length === 0 && this.stillFor > PET.stillFor) ids.push('pet');
    // docs/PORTRAIT.md: two buttons at most in the thumb zone: "Car" and ONE thing to do (the nearest)
    return ids.slice(0, 1);
  }

  /** Where each thing to do sparkles (the town's shimmer, scene.ts updateShimmer): the ball, Chris, Harper, the ducks' shore. */
  shimmerSpots(): { id: ToyId; at: THREE.Vector3 | (() => THREE.Vector3 | null); size: number }[] {
    const out: { id: ToyId; at: THREE.Vector3 | (() => THREE.Vector3 | null); size: number }[] = [];
    const ball = this.items.ball;
    if (ball) out.push({ id: 'fetch', at: () => ball.getWorldPosition(new THREE.Vector3()).setY(0.25), size: 1 });
    for (const [id, who] of [['catch', 'chris'], ['tag', 'harper']] as const) {
      const f = this.friend(who);
      if (f.actor && f.appear >= 1) out.push({ id, at: () => (f.actor ? f.actor.object.position.clone().setY(FRIEND_HEIGHT[who] * 0.55) : null), size: 1.3 });
    }
    const s = this.spots;
    if (s.pond && this.items.ducks.length) out.push({ id: 'ducks', at: new THREE.Vector3(s.duckStand.x, s.pond.y + 0.1, s.duckStand.z - 0.9), size: 1.3 });
    return out;
  }

  /** Start a thing to do (a button, or a test). False if it cannot start now. */
  start(id: ToyId, force = false) {
    if (this.toy || this.disposed) return false;
    if (!force && !this.near().includes(id)) return false;
    const toy = makeToy(id, this.ctx());
    if (!toy) return false;
    this.toy = toy;
    if (!this.played.includes(id)) this.played.push(id);
    this.ui.setToys([]);
    this.ui.setDone(true);
    this.lastProgress = this.time;
    this.touched = false;
    // the count shows from the start (0), so she sees there is something to count
    this.ui.streak(0, TOYS[id].icon);
    this.d.baxter.follow = !toy.ownsDog;
    try {
      toy.start();
    } catch (e) {
      console.warn('[park] could not start ' + id, e);
      this.end('error');
      return false;
    }
    audio.pop(1.3, 0.2);
    return true;
  }

  /** End the thing going on (Done, walking away, the car, a test). */
  end(why = 'done') {
    const t = this.toy;
    if (!t) return false;
    this.toy = null;
    try {
      t.end();
    } catch (e) {
      console.warn('[park] end failed', e);
    }
    this.lastEnd = { id: t.id, why };
    this.d.player.scripted = false;
    this.d.player.locked = false;
    const her = this.her;
    if (her.moving) her.stop();
    her.rest = 'idle';
    if (!her.busy) her.play('idle');
    this.d.baxter.follow = true;
    this.dog.rest = 'idle';
    if (!this.dog.busy && !this.dog.moving) this.dog.play('idle');
    this.ui.setDone(false);
    this.ui.streak(null);
    this.ui.hint(null);
    return true;
  }

  /** What the things to do may use. */
  private ctx(): ToyCtx {
    return {
      park: this,
      her: this.her,
      player: this.d.player,
      dog: this.dog,
      world: this.d.world,
      scene: this.d.scene,
      fx: this.d.fx,
      spots: this.spots,
      items: this.items,
      friend: (id) => { const f = this.friend(id); return f.actor && f.appear >= 1 ? f.actor : null; },
      hold: (id) => { const f = this.friend(id); f.state = 'busy'; f.walking = false; if (f.bubble) f.bubble.el.hidden = true; },
      release: (id) => this.release(id),
      say: (id, text, secs) => this.say(id, text, secs),
      hearts: (at, n) => this.hearts(at, n),
      progress: () => { this.lastProgress = this.time; this.ui.hint(null); },
      success: (id) => this.success(id),
      streak: (n, icon) => this.ui.streak(n, icon),
      project: (p) => this.project(p),
      once: (a, clip, ts) => this.once(a, clip, ts),
      giggle: () => this.giggle(),
      walkRoute: (a, pts, sp) => this.walkRoute(a, pts, sp),
    };
  }

  /** The first good moment of a thing to do: a star (the first two different things per visit). */
  private success(id: ToyId) {
    if (this.starred.includes(id) || this.starred.length >= STARS_PER_VISIT) return false;
    this.starred.push(id);
    this.d.addStar();
    audio.sparkle(0.12);
    const p = this.project(this.her.object.position.clone().setY(1.45));
    if (p) this.ui.star(p.x, p.y);
    this.d.fx.burst(this.her.object.position.clone().setY(1.3), 0xffe27a, 22);
    return true;
  }

  /** World point -> column px (null behind the camera). */
  project(p: THREE.Vector3) {
    const st = this.d.stage, cam = this.d.camera();
    cam.updateMatrixWorld();
    this.v.copy(p).project(cam);
    if (this.v.z > 1) return null;
    return { x: ((this.v.x + 1) / 2) * st.width, y: ((1 - this.v.y) / 2) * st.height };
  }

  // ------------------------------------------------------------------ frame
  /** `walking`: she is on foot and free (not walking back to the car). */
  update(dt: number, walking: boolean, stick: Stick) {
    this.time += dt;
    if (!this.toy) this.softBodies(walking, dt, Math.hypot(stick.x, stick.y) > 0.2);
    const herSpeed = this.her.speed;
    this.stillFor = herSpeed < 0.05 && Math.hypot(stick.x, stick.y) < 0.1 ? this.stillFor + dt : 0;
    for (const f of this.friends) {
      const a = f.actor;
      if (!a) continue;
      if (f.appear < 1) {
        f.appear = Math.min(1, f.appear + dt / 0.6);
        const x = f.appear - 1;
        a.object.scale.setScalar(Math.max(0.01, 1 + 2.2 * x * x * x + 1.2 * x * x));
      }
      if (f.state !== 'busy') this.everyday(f, dt, !walking || this.toy !== null);
      a.update(dt);
      if (f.id === 'kayla') {
        const seated = f.state !== 'busy' && (a.current === 'sit' || a.current === 'hand_up' || a.current === 'idle');
        const y = seated ? THREE.MathUtils.clamp(BENCH.seatTop - this.seatOf(a, a.current === 'idle' ? 'sit' : a.current), -0.1, 0.36) : 0;
        a.object.position.y += (y - a.object.position.y) * damp(14, dt);
      }
    }
    this.updateDucks(dt);
    if (this.toy) {
      const t = this.toy;
      try {
        t.update(dt);
      } catch (e) {
        console.warn('[park] ' + t.id + ' failed', e);
        this.end('error');
      }
      if (this.toy === t) {
        // walking away ends it (tag has its own field)
        const p = this.her.object.position, an = t.anchor();
        if (!this.d.player.scripted && Math.hypot(p.x - an.x, p.z - an.z) > t.leave) this.end('walked away');
        else if (t.finished) this.end('finished');
      }
      if (this.toy) {
        // what to do, shown on the real target: at once until her first touch, then again after 3 s without input
        const idle = !this.touched || this.time - this.lastProgress > HINT_AFTER || teaching(t);
        const h = idle ? t.hint() : null;
        if (h) this.ui.hint(h.kind, h.x, h.y, h.tx, h.ty);
        else if (this.ui.hintShown) this.ui.hint(null);
      }
    }
    this.ui.setToys(walking ? this.near() : []);
    if (!walking && this.toy) this.end('car');
    this.updateHearts(dt);
    this.placeBubbles(dt);
  }

  /** The people as circle colliders `pad` m wider than their bodies (for planning a way round them). */
  bodyColliders(pad: number) {
    return this.bodies().map((b) => ({ t: 'circle' as const, x: b.x, z: b.z, r: b.r + pad }));
  }

  /** The people (not Baxter) as circles on the ground, for walking round them. */
  private bodies(): { x: number; z: number; r: number }[] {
    const out: { x: number; z: number; r: number }[] = [];
    for (const f of this.friends) if (f.actor && f.appear >= 1) out.push({ x: f.actor.object.position.x, z: f.actor.object.position.z, r: f.id === 'harper' ? 0.3 : 0.4 });
    return out;
  }

  /**
   * Waypoints from a to b (b last) that go round the people standing in the way, one side-step each, on the
   * side that is free ground and shorter. Her walk back to the car uses it: a straight line would run into Chris.
   */
  detour(a: P2, b: P2): P2[] {
    const out: P2[] = [];
    let from = a;
    const left = this.bodies();
    for (let guard = 0; guard < 6; guard++) {
      const dx = b.x - from.x, dz = b.z - from.z, L2 = dx * dx + dz * dz || 1e-6;
      let best: { c: { x: number; z: number; r: number }; t: number } | null = null;
      for (const c of left) {
        const t = THREE.MathUtils.clamp(((c.x - from.x) * dx + (c.z - from.z) * dz) / L2, 0, 1);
        const d = Math.hypot(from.x + dx * t - c.x, from.z + dz * t - c.z);
        if (d < c.r + 0.65 && (!best || t < best.t)) best = { c, t };
      }
      if (!best) break;
      left.splice(left.indexOf(best.c), 1);
      const L = Math.sqrt(L2), nx = -dz / L, nz = dx / L, R = best.c.r + 0.9;
      const opts = [1, -1].map((sg) => ({ x: best!.c.x + nx * R * sg, z: best!.c.z + nz * R * sg }));
      const free = opts.filter((o) => this.d.world.overlap(o.x, o.z, 0.3) === 0);
      const pick = (free.length ? free : opts).sort((p, q) => Math.hypot(p.x - from.x, p.z - from.z) + Math.hypot(b.x - p.x, b.z - p.z) - (Math.hypot(q.x - from.x, q.z - from.z) + Math.hypot(b.x - q.x, b.z - q.z)))[0];
      out.push(pick);
      from = pick;
    }
    out.push(b);
    return out;
  }

  /**
   * People and Baxter are soft bodies for her on foot: a plain circle push-out (a few centimetres a frame at most
   * would not be enough when someone steps in front of her, so it is the full overlap), through the walls' own
   * sliding so it never pushes her into a collider. Off while a thing to do runs (those place her themselves:
   * catch, tag and the fetch spot stand close to their friend on purpose).
   */
  private softBodies(walking: boolean, dt: number, pushing: boolean) {
    const her = this.her.object.position;
    const prev = this.softPrev;
    if (!walking || this.d.player.scripted) { this.softTouch.clear(); this.softPrev = { x: her.x, z: her.z }; return; }
    const hx = prev ? her.x - prev.x : 0, hz = prev ? her.z - prev.z : 0, hl = Math.hypot(hx, hz);
    const bodies: [string, THREE.Vector3, number][] = [];
    for (const f of this.friends) if (f.actor && f.appear >= 1) bodies.push([f.id, f.actor.object.position, f.id === 'harper' ? 0.3 : 0.4]);
    bodies.push(['dog', this.dog.object.position, 0.3]);
    for (const [id, c, r] of bodies) {
      const dx = her.x - c.x, dz = her.z - c.z, dd = Math.hypot(dx, dz), min = r + 0.3;
      const st = this.softTouch.get(id);
      if (dd >= min - 0.005) {
        if (st && (st.gone += dt) > 0.3) this.softTouch.delete(id);
        continue;
      }
      const s = st ?? { side: 0, fixed: false, stuck: 0, gone: 0, t: 0, ax: 0, az: 0 };
      this.softTouch.set(id, s);
      s.gone = 0;
      // held for 0.3 s (no way round is free: wall on one side, the dog on the other): she walks through rather than stay
      // held; the body lets go of her until she has been clear of it for a moment
      if (s.stuck > 0.3 || dd < 1e-4) continue;
      const rx = dx / dd, rz = dz / dd, tx = -rz, tz = rx;
      const tryOf = (side: number) => {
        // slide round the body's rim in the direction she is heading, keeping her forward progress
        const ang = side * Math.min(Math.max(hl, 0.05) / dd, 0.6);
        const nx = rx * Math.cos(ang) - rz * Math.sin(ang), nz = rx * Math.sin(ang) + rz * Math.cos(ang);
        const p = this.d.world.move({ x: her.x, z: her.z }, c.x + nx * min - her.x, c.z + nz * min - her.z);
        const free = Math.hypot(p.x - c.x, p.z - c.z) >= min - 0.03;
        return { p, free, gain: Math.hypot(p.x - her.x, p.z - her.z) };
      };
      if (!s.side) {
        const along = tx * hx + tz * hz;
        if (hl > 1e-4 && Math.abs(along) > 0.15 * hl) { s.side = along > 0 ? 1 : -1; s.fixed = true; }
        else {
          const a = tryOf(1), b = tryOf(-1);
          s.side = a.free && (!b.free || a.gain >= b.gain) ? 1 : -1;
        }
      }
      let o = tryOf(s.side);
      if (!o.free && !s.fixed) {
        const o2 = tryOf(-s.side);
        if (o2.free) { s.side = -s.side; o = o2; }
      }
      if (o.free) { her.x = o.p.x; her.z = o.p.z; }
    }
    // held: in touch and pushing on the stick, yet less than 0.2 m further on than 0.4 s ago
    for (const s of this.softTouch.values()) {
      if (s.gone > 0 || !pushing) { s.t = 0; continue; }
      if (s.t === 0) { s.ax = her.x; s.az = her.z; }
      s.t += dt;
      if (s.t >= 0.4) {
        if (Math.hypot(her.x - s.ax, her.z - s.az) < 0.2) s.stuck = 1;
        s.t = 0;
      }
    }
    this.softPrev = { x: her.x, z: her.z };
  }
  private softPrev: P2 | null = null;
  private softTouch = new Map<string, { side: number; fixed: boolean; stuck: number; gone: number; t: number; ax: number; az: number }>();

  /** Ducks paddle in slow loops and bob; a thing to do (feeding) may steer them. */
  duckGoals: (P2 | null)[] = [];
  private duckT: number[] = [];
  private updateDucks(dt: number) {
    const pond = this.spots.pond;
    if (!pond) return;
    this.items.ducks.forEach((dk, i) => {
      this.duckT[i] = (this.duckT[i] ?? i * 1.7) + dt;
      const t = this.duckT[i];
      const goal = this.duckGoals[i] ?? null;
      const p = dk.position;
      let tx: number, tz: number, speed: number;
      if (goal) { tx = goal.x; tz = goal.z; speed = 0.75; }
      else {
        // a lazy loop round its own part of the pond
        const a = t * 0.12 + i * 1.6;
        tx = pond.x + Math.cos(a) * pond.rx * 0.55 + Math.sin(i * 2.1) * 0.6;
        tz = pond.z + Math.sin(a) * pond.rz * 0.5;
        speed = 0.18;
      }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        const step = Math.min(d, speed * dt);
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        const yaw = Math.atan2(dx, dz);
        dk.rotation.y += angleDelta(dk.rotation.y, yaw) * damp(3, dt);
      }
      // keep on the water
      const ex = (p.x - pond.x) / (pond.rx - 0.45), ez = (p.z - pond.z) / (pond.rz - 0.4), e = Math.hypot(ex, ez);
      if (e > 1) { p.x = pond.x + (ex / e) * (pond.rx - 0.45); p.z = pond.z + (ez / e) * (pond.rz - 0.4); }
      p.y = pond.y - 0.02 + Math.sin(t * 2.4 + i) * 0.012;
      dk.rotation.z = Math.sin(t * 1.9 + i) * 0.04;
      const head = dk.getObjectByName('duck_head');
      const peck = (dk.userData.peck as number | undefined) ?? 0;
      if (peck > 0) dk.userData.peck = Math.max(0, peck - dt);
      if (head) head.rotation.x = peck > 0 ? Math.sin((1 - peck / 0.6) * Math.PI) * 0.9 : Math.sin(t * 1.3 + i) * 0.08;
    });
  }

  /** The friend she is next to (talking, or within notice range) stays in the picture, bubble and all. */
  private focusFriend: Friend | null = null;
  private friendFocus(): THREE.Vector3[] {
    const p = this.her.object.position;
    const dist = (f: Friend) => (f.actor ? Math.hypot(f.actor.object.position.x - p.x, f.actor.object.position.z - p.z) : Infinity);
    let f = this.focusFriend;
    if (f && (!f.actor || dist(f) > NOTICE + 1.2)) f = null;
    if (!f) {
      let best = NOTICE + 0.3;
      for (const g of this.friends) if (g.actor && g.appear >= 1 && dist(g) < best) { best = dist(g); f = g; }
    }
    this.focusFriend = f;
    if (!f || !f.actor) return [];
    const o = f.actor.object.position;
    const top = o.y + FRIEND_HEIGHT[f.id] * (f.id === 'kayla' && o.y > 0.05 ? 0.78 : 1) + 0.45;
    return [new THREE.Vector3(o.x, 0, o.z), new THREE.Vector3(o.x, top, o.z)];
  }

  /**
   * Where the camera looks and how close, so she is big enough and what she is doing fits the play rect. A quest
   * (Kite Day) may ask to frame its own points instead, with her kept at least `minPx` tall (default HER_PX_MIN).
   */
  view(quest?: THREE.Vector3[], minPx = HER_PX_MIN): { x: number; z: number; zoom: number } {
    const st = this.d.stage, W = st.width, H = st.height, play = st.playRect();
    const aspect = W / H;
    const viewH = Math.max(FOOT_W / aspect, FOOT_MIN_H);
    const k = H / viewH;                                   // px per metre (across the view) at zoom 1
    const herPerp = HER_H * Math.cos(PITCH);
    const zFree = HER_PX / (k * herPerp), zMin = Math.min(HER_PX_MIN, minPx) / (k * herPerp);
    const p = this.her.object.position;
    const pts = quest ? [...quest] : this.toy?.focus() ?? this.friendFocus();
    if (!pts.length) return { x: p.x, z: p.z, zoom: zFree };
    pts.push(new THREE.Vector3(p.x, 0, p.z), new THREE.Vector3(p.x, HER_H, p.z));
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH);
    let s0 = Infinity, s1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (const q of pts) {
      const s = q.y * cp - (q.z - p.z) * sp;
      s0 = Math.min(s0, s); s1 = Math.max(s1, s);
      x0 = Math.min(x0, q.x - 0.25); x1 = Math.max(x1, q.x + 0.25);
    }
    // a quest's points clear of the strip (and a line said over a head) at the top
    const M = 30, top = quest ? 96 : M;
    const fit = Math.min((play.h - top - M) / (k * Math.max(0.5, s1 - s0)), (W - 2 * M) / (k * Math.max(0.5, x1 - x0))) * 0.94;
    const zoom = THREE.MathUtils.clamp(fit, zMin * (this.toy?.herScale ?? 1), zFree);
    const px = k * zoom;
    const spotY = quest ? play.y + top + (play.h - top - M) / 2 : play.y + play.h * SPOT_FOOT;
    const sc = (s0 + s1) / 2;
    const sT = sc - (spotY - (play.y + play.h / 2)) / px;
    const z = p.z + (0.4 * cp - sT) / sp;
    return { x: (x0 + x1) / 2, z, zoom };
  }

  // ------------------------------------------------------------------ freeing
  /** She drives away: everything the park loaded goes (GPU memory freed). */
  dispose() {
    if (this.disposed) return;
    this.end('car');
    this.disposed = true;
    for (const f of this.friends) {
      f.bubble?.el.remove();
      if (f.actor) {
        f.actor.stop();
        this.d.scene.remove(f.actor.object);
        freeObject(f.actor.object);
        f.actor = null;
        this.freed.people++;
      }
    }
    const own = [this.items.ball, this.items.softBall, this.items.bag, this.items.blanket, this.items.basket, ...(this.items.ducks === this.townDucks ? [] : this.items.ducks)];
    for (const o of own) {
      if (!o) continue;
      o.removeFromParent();
      freeObject(o);
      this.freed.props++;
    }
    if (this.props) freeObject(this.props);
    for (const t of this.townDucks) t.visible = true;
    for (const h of this.heartList) { this.d.scene.remove(h.s); (h.s.material as THREE.Material).dispose(); }
    this.heartList = [];
    this.heartMat?.dispose();
    this.ui.dispose();
    this.sil.dispose();
    this.canvas.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.up);
  }

  // ------------------------------------------------------------------ test hooks
  private screenBox(o: THREE.Object3D | null) {
    if (!o) return null;
    // a skinned body's precise box reads its bind inverse (an "attached" skin's is set in updateMatrixWorld, not in
    // updateWorldMatrix) and the bone matrices, which only a render brings up to date: the hook-driven tests tick
    // without rendering, so bring them up to date here (else the box is offset by where she was at the last drawn
    // frame, e.g. by the car, or thousands of px off)
    o.updateWorldMatrix(true, false);
    o.updateMatrixWorld(true);
    o.traverse((m) => { if ((m as THREE.SkinnedMesh).isSkinnedMesh) (m as THREE.SkinnedMesh).skeleton.update(); });
    const box = new THREE.Box3().setFromObject(o, true);
    if (box.isEmpty()) return null;
    const st = this.d.stage, cam = this.d.camera();
    cam.updateMatrixWorld();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
      const x = ((v.x + 1) / 2) * st.width, y = ((1 - v.y) / 2) * st.height;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const r1 = (n: number) => Math.round(n * 10) / 10;
    return { x: r1(x0), y: r1(y0), w: r1(x1 - x0), h: r1(y1 - y0) };
  }

  /** Her height on screen: feet to the top of her head (column px). */
  private herPx() {
    const p = this.her.object.position;
    const a = this.project(new THREE.Vector3(p.x, p.y, p.z)), b = this.project(new THREE.Vector3(p.x, p.y + HER_H, p.z));
    return a && b ? Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 10) / 10 : 0;
  }

  describe() {
    const r3 = (n: number) => Math.round(n * 1000) / 1000;
    const her = this.her.object.position, dog = this.dog.object.position;
    return {
      ready: { ...this.ready },
      loaded: this.friends.filter((f) => f.actor).map((f) => f.id),
      friends: this.friends.map((f) => {
        const a = f.actor;
        return {
          id: f.id, name: FRIEND_NAME[f.id], loaded: !!a, real: !!a && a.has(FRIEND_PACK[f.id][0]),
          visible: !!a && f.appear >= 1, state: f.state, clip: a?.current ?? '', x: a ? r3(a.object.position.x) : 0, y: a ? r3(a.object.position.y) : 0, z: a ? r3(a.object.position.z) : 0,
          box: a ? this.screenBox(a.object) : null, bubble: f.bubble && !f.bubble.el.hidden ? f.bubble.text : null,
          bubbleBox: f.bubble && !f.bubble.el.hidden ? this.ui.boxOf(f.bubble.el) : null,
        };
      }),
      activity: this.toy ? { id: this.toy.id, ...this.toy.state() } : null,
      lastEnd: this.lastEnd,
      near: this.toy ? [] : this.near(),
      buttons: this.ui.buttons(),
      starred: [...this.starred],
      played: [...this.played],
      starsThisVisit: this.starred.length,
      her: { x: r3(her.x), z: r3(her.z), clip: this.her.current, px: this.herPx(), box: this.screenBox(this.her.object), scripted: this.d.player.scripted },
      baxter: { x: r3(dog.x), z: r3(dog.z), clip: this.dog.current, box: this.screenBox(this.dog.object), follow: this.d.baxter.follow },
      ball: this.items.ball ? { x: r3(this.items.ball.getWorldPosition(new THREE.Vector3()).x), y: r3(this.items.ball.getWorldPosition(new THREE.Vector3()).y), z: r3(this.items.ball.getWorldPosition(new THREE.Vector3()).z), box: this.screenBox(this.items.ball) } : null,
      ducks: this.items.ducks.map((d) => ({ x: r3(d.position.x), z: r3(d.position.z), box: this.screenBox(d) })),
      spots: this.spots,
      hint: this.ui.hintShown,
      hintAt: this.ui.hintAt,
      freed: { ...this.freed },
      toys: TOYS,
    };
  }
}
