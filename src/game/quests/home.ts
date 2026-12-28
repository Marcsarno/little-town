// The home's quest adapter (docs/QUESTS.md): runs quest steps in the house and the yard. It owns the
// quest's things in the 3D world (the bouncing arrow, props, the crumb trail, socks, the snore) and the
// quest DOM (ui.ts: strip, "!", speech bubbles, the way pointer, the reward card), and the keepsake shelf.
//
// Every thing she has to tap is in the play rect under the strip: the "!" and the people are on screen when
// she can see them, socks are tapped where they are (or she just walks into them), and the speech bubbles
// take a tap anywhere. It adds no button of its own: its thing (questAction) goes to the home's ONE action
// button, where a quest thing in range wins over everything else (docs/INTERACTION.md).
import * as THREE from 'three';
import { audio } from '../../core/audio';
import type { ModelAsset } from '../../core/models';
import { save } from '../../core/save';
import type { Stage } from '../../core/stage';
import type { Hud } from '../../ui/hud';
import type { ActionLook } from '../../ui/hud';
import type { Actor } from '../actor';
import type { Baxter } from '../baxter';
import type { World } from '../collision';
import type { Family } from '../family';
import { REACH, SPOTS, type FamilyId } from '../family-data';
import type { Fx } from '../fx';
import type { HouseData } from '../house-data';
import type { Player } from '../player';
import type { StationSystem } from '../stations/system';
import { addPackClips } from '../clip-pack';
import { totalStars } from '../stars';
import { questById } from './defs';
import { quests, stripFor } from './manager';
import { loadQuestProps, makeProp, propsNeeded, sock, SOCK_COLORS } from './props';
import { FRAME_SPOT, SCRUB_ENTRY, scribbleLayer, scrub } from './scrub';
import { PIEROGI_ENTRY, pierogiStation } from './pierogi/station';
import { wash, washEntry } from './wash';
import { kwash, kwashEntry } from './wash-kitchen';
import { HANG_ENTRY, hangStation, LINE, PEG_TILT, PEG_UP, setDoor, WASHER, WASHER_ENTRY, washerStation, type GiWorld } from './gi';
import { KeepsakeShelf } from './shelf';
import { TALK, TEXT, UI, type Line } from './text';
import type { Place3, QuestDef, QuestScene, Ref, Reward, StepDef, Who } from './types';
import { QuestUi } from './ui';
import type { BaxterGuide } from './guide';
import type { ActionCandidate } from '../action';
import { PLACE_ICON } from '../router';
import type { FollowCamera } from '../follow-camera';
import type { Daylight } from '../../core/lights';
import { QuestCam } from './camkit';
import { HomeQuests2, homeRig } from './home2';

export interface HomeQuestDeps {
  scene: THREE.Scene;
  house: THREE.Object3D;
  data: HouseData;
  world: World;
  fx: Fx;
  player: Player;
  baxter: Baxter;
  elf: Actor;
  family: Family | null;
  stations: StationSystem;
  stage: Stage;
  hud: Hud;
  camera: () => THREE.Camera;
  /** A station, a view, a together-action, bedtime or the title screen is on: quests wait. */
  busy: () => boolean;
  poke: (o: THREE.Object3D) => void;
  elfFound: () => boolean;
  /** Find Gumdrop as a tap on him does (the elf hunt's own find; already found: just the tap). */
  findElf: () => void;
  /** Baxter the guide (src/game/quests/guide.ts), or null. */
  guide?: BaxterGuide | null;
  /** The play camera (the quest camera kit's moves, quests 11 to 20) and the light (their night scenes). */
  follow?: FollowCamera;
  light?: Daylight;
}

const FAMILY: Who[] = ['mom', 'dad', 'lilah', 'djadju', 'babcia'];
const isFamily = (w: Who): w is FamilyId => FAMILY.includes(w);

/** How near (m, floor) she must come to give something to a person (a seated one is farther away). */
const giveReach = (w: Who) => (isFamily(w) ? REACH[w] + 0.15 : 1.1);

/** Where the five socks hide (socks quest): a joke each. `on` a person (head) or a fixed point. */
export const SOCK_SPOTS: { id: keyof typeof TEXT.socks.find; at?: [number, number, number]; rot?: [number, number, number]; on?: FamilyId }[] = [
  { id: 'piano', at: [2.96, 0.585, 3.28], rot: [0, 1.2, 0] },
  { id: 'fridge', at: [3.72, 0.92, -5.16], rot: [1.25, 0, 0.2] },
  { id: 'tree', at: [2.1, 1.0, -4.4], rot: [1.3, 0.3, 0] },
  { id: 'plant', at: [9.95, 0.5, 5.36], rot: [0, 0.6, 0] },
  // on Lilah's head (she is small, so her head is in the play rect from anywhere; a grown-up's is up under the strip)
  { id: 'head', on: 'lilah', at: [-1.5, 3.5, 0.2] },   // fallback (no Lilah model): Baxter's bed
];
const SOCK_REACH = 0.95;
const HEAD_SOCK: FamilyId = 'lilah';

/**
 * The scale that gives a thing its own size in a socket (a hand, a mouth, a head): one over the socket's scale
 * relative to the person or dog it belongs to (the `actor_*` object), not over its world scale, which is tiny while
 * the person pops in (the old `1 / max(0.3, world scale)` made a prop up to 3.3 times too big then).
 */
function ownScale(sock: THREE.Object3D) {
  let root: THREE.Object3D = sock;
  while (root.parent && !root.name.startsWith('actor_')) root = root.parent;
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const rel = sock.getWorldScale(v).x / Math.max(1e-3, root.getWorldScale(new THREE.Vector3()).x);
  return 1 / Math.max(1e-3, rel);
}

/** The cookie quest: Gumdrop sits on the back of the armchair, beside Dad's head (0.15 m east: right behind it he was hidden), for the burp. */
const ELF_BURP_SPOT = { pos: [1.85, 0.84, -2.58] as [number, number, number], yaw: -0.436 };
/** The snore quest: Djadju asleep in the yellow armchair; Dad reads at the kitchen table meanwhile. */
const DJADJU_CHAIR = { x: 1.49, z: -2.17, yaw: -0.436, clip: 'sit', seat: 0.45, asleep: true };
const DAD_KITCHEN = { x: 5.45, z: -3.74, yaw: 0, clip: 'read_sit', seat: 0.47 };
const DJADJU_UP = { x: 1.25, z: -1.75, yaw: -0.5, clip: 'idle' };
/** The art quest: Lilah by her scribbled wall, very proud, a marker in her hand; Mom comes to look at the end. */
const LILAH_ART = { x: 1.75, z: 2.2, yaw: 0.55, clip: 'idle' };
const MOM_ART = { x: 1.6, z: 2.7 };
/** The surprise: Mom out in the garden; the kitchen door she walks to when she gets curious. */
const MOM_YARD = { x: 12.0, z: -4.6, yaw: Math.PI / 2, clip: 'idle' };
const MOM_DOOR = { x: 8.45, z: -3.0 };
/** The balloons: a bunch tied by the playroom doorway, and three spots round the living room to tie them. */
const BALLOON_BUNCH = { x: 0.75, z: -0.35 };
const BALLOON_SPOTS: [number, number][] = [[-2.2, -4.35], [0.45, -4.75], [-1.75, -0.5]];
const BALLOON_REACH = 0.75;
/** The party: Mom in the middle of the living room, everyone pops up in front of the fireplace. */
// the party: everyone close together on the open floor south of the sofa, so the room camera sees them all
const PARTY_MOM = { x: 1.8, z: -0.85, yaw: Math.atan2(0.35 - 1.8, -0.6 + 0.85), clip: 'idle' };
const PARTY_HER = { x: 0.95, z: -0.05 };
const PARTY_SPOTS: Partial<Record<FamilyId, { x: number; z: number }>> = {
  dad: { x: 0.3, z: -1.2 }, lilah: { x: 1.0, z: -1.45 }, djadju: { x: -0.4, z: -0.7 }, babcia: { x: 0.15, z: 0.15 },
};
/** The shoe quest: Babcia stands in the living room holding her shoe out; Baxter sits very still beside her. */
const BABCIA_SHOE = { x: 0.15, z: 0.15, yaw: 0, clip: 'idle' };
/**
 * The shoe quest's give and its end card: the camera looks at a point this many metres north of the northern one of her
 * and Babcia, so both stand low in the picture (Babcia was above the strip and under the speech bubble, off the top;
 * the card covers 150 to 400 px from the top, and with this both stand below it, her feet above the bottom edge).
 */
const GIVE_LOOK_NORTH = 0.85;
const BAXTER_GUILTY = { x: 0.85, z: 0.35, yaw: -0.3 };
const GUILTY_NEAR = 5.5;   // m from his spot: nearer than this he sits there (the living room), else he follows her
/** Outside: past the kitchen door into the yard. */
const YARD_DOOR = { x: 8.0, z: -3.0 };
const YARD_IN = 8.45;
/** The wheelie bin by the yard fence, and where she stands to drop the shoe in. */
const BIN = { x: 9.75, z: -0.8, yaw: 0 };   // the open patch just inside the yard door (the candy-cane posts at x 10.55 cut the far side off)
const BIN_STAND = { x: 9.0, z: -0.8 };
/** The "Throw away" button shows this near where she stands to drop it (m). */
const BIN_REACH = 1.1;
/** At the end Baxter hides under the coffee table, only his tail showing (toward the camera). */
const UNDER_TABLE = { x: -0.2, z: 2.5, yaw: Math.PI };   // the little round table south of Babcia (in view while she gives the shoes): nose under it, tail out the south side
/** Who says what when the stink goes by (once each, when she passes within this many metres). */
const STINK_NEAR = 2.6;
/** Their "Pee-yoo" move when the stink goes by (pack clips; the others look round: Dad sits, Lilah may be on a beanbag, and these clips stand). */
const STINK_CLIP: Partial<Record<string, string>> = { mom: 'hold_nose' };
/**
 * Stinky Gi Day: where Baxter waits with the belt, and where he runs each time she gets close (the open yard round the
 * clothesline; no run crosses the line), the last one is where he flops. TAG: how close counts as caught.
 */
const CHASE: [number, number][] = [[12.35, 1.9], [9.6, 2.35], [9.45, -0.85], [12.35, -0.8]];
const CHASE_SPEED = [3.4, 2.6, 1.8];
const TAG = 1.35;
const COFFEE_TABLE = { present: [-1.2, 0.395, -3.28] as [number, number, number], cake: [-0.45, 0.395, -3.3] as [number, number, number] };

interface Wait { test: () => boolean; res: () => void }

/** A happy little burst in four colours. */
const d_burst = (fx: Fx, at: THREE.Vector3) => { for (const c of [0xff7aa8, 0xffd34d, 0x7cc8ff, 0x8fe08a]) fx.burst(at, c, 8); };
interface Balloon { i: number; o: THREE.Object3D; state: 'bunch' | 'held' | 'tied'; base: THREE.Vector3 }
interface Find { id: string; o: THREE.Object3D; got: boolean; on: FamilyId | null; reach: number; tw: number }
interface Puff { s: THREE.Sprite; v: THREE.Vector3; age: number; life: number; size: number; fx: boolean }
interface Crumb { o: THREE.Object3D; p: THREE.Vector3; eaten: number; passed: number }

/** A canvas sprite texture with a glyph (Zzz letters, the smell's wavy line). */
function glyphTexture(draw: (g: CanvasRenderingContext2D) => void) {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class HomeQuests implements QuestScene {
  readonly where = 'home';
  readonly ui: QuestUi;
  readonly shelf: KeepsakeShelf;
  live = true;
  t = 0;
  asset: ModelAsset | null = null;
  private assetDone = false;
  private assetP: Promise<ModelAsset | null> | null = null;
  private waits: Wait[] = [];
  /** Every line said here, latest last (tests). */
  said: string[] = [];
  stripText: { text: string; icon: string } | null = null;
  count: string | null = null;
  private v = new THREE.Vector3();
  arrow: THREE.Group;
  /** What the guide points at now (null: nothing). */
  guide: (() => Place3 | null) | null = null;
  talking: { res: () => void; t: number; who: Who } | null = null;
  /** The give / card picture (see GIVE_LOOK_NORTH): who is in it with her; null: she is followed as usual. */
  framing: { who: FamilyId } | null = null;
  quip: { who: Who; text: string; t: number } | null = null;
  offering: { def: QuestDef; res: () => void; walking: boolean } | null = null;
  /** A beat that plays by itself (a camera move, a joke): HomeScene shows no other button meanwhile. */
  get quiet() {
    return this.cam.active || this.q2.beat;
  }

  /** The quest's thing for the action button: its look, what pressing does, how deep in range she is (0 at it, 1 at the edge). */
  button: { key: string; look: ActionLook; press: () => void; depth: () => number } | null = null;
  /** The grandparents are on their way in (doorbell, front door) for a quest that needs them. */
  private arriving = false;
  /** Where she was when the last quip began: it goes when she walks on about 1.5 m. */
  private quipFrom: { x: number; z: number } | null = null;
  /** "Quick! Distract Mom!" (the surprise): what the strip says meanwhile. */
  alarm: { text: string; icon: string } | null = null;
  /** The steps Mom has come peeking in (the cake, the balloons: once each). */
  private distracted = new Set<string>();
  private stepT = 0;
  /** Art quest: the scribbles on the wall (until scrubbed), Baxter's crayon stripes (0..1), the framed drawing. */
  private scribble: ReturnType<typeof scribbleLayer> | null = null;
  private rainbow = 0;
  private rainbowMats: { m: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
  private rbUniform = { value: 0 };
  private framed: THREE.Object3D | null = null;
  private marker: THREE.Object3D | null = null;
  /** Surprise: the balloons, the present and cake on the coffee table, party hats. */
  private balloons: Balloon[] = [];
  private rings: THREE.Mesh[] = [];
  private table: THREE.Object3D[] = [];
  private hidden: THREE.Object3D[] = [];
  private hats: THREE.Object3D[] = [];
  private zzz: HTMLDivElement;
  // the shoe quest
  private babciaShoe: THREE.Object3D | null = null;
  private bin: THREE.Object3D | null = null;
  private binLid: THREE.Object3D | null = null;
  private flies: { o: THREE.Object3D; a: number; r: number; h: number; t: number }[] = [];
  private cheer: THREE.Sprite | null = null;
  private stink = false;
  private reacted = new Set<string>();
  private guilty = false;
  private hiding = false;
  private dogKey = '';
  private dogWalk = false;
  private newShoes: THREE.Object3D | null = null;
  // the gi quest: the washer, the line and the gi things (gi.ts moves them in the two stations), Mom's bag, the fly
  private gi: GiWorld | null = null;
  private giHold = true;
  private giBag: THREE.Object3D | null = null;
  /** The quest on offer shows a prop on this giver: the props file is fetched once she is loaded. */
  private propsFor: FamilyId | null = null;
  private giFly: { o: THREE.Object3D; a: number } | null = null;
  private chase: { n: number; running: boolean; flopped: boolean; grabbed: boolean } | null = null;
  private stinkTex = glyphTexture((g) => {
    // a little green cloud
    g.fillStyle = 'rgba(126, 200, 80, 0.85)';
    for (const [x, y, r] of [[22, 36, 14], [36, 30, 16], [46, 40, 12], [30, 44, 12]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(200, 240, 150, 0.7)';
    g.beginPath(); g.arc(30, 30, 6, 0, Math.PI * 2); g.fill();
  });
  private stinkMat = new THREE.SpriteMaterial({ map: this.stinkTex, transparent: true, depthWrite: false, toneMapped: false });
  private stationWant: { id: string; variant?: string; label?: string; icon: string; res: () => void } | null = null;
  private elfWant: (() => void) | null = null;
  carried: THREE.Object3D | null = null;
  finds: Find[] = [];
  private crumbs: Crumb[] = [];
  private crumbEaten = 0;
  private crumbEnd: THREE.Vector3 | null = null;
  /** The quest world now set up for (quest id + step), so it is made once. */
  private worldKey = '';
  private hat: THREE.Object3D | null = null;
  private plate: { quest: THREE.Object3D; house: THREE.Object3D | null } | null = null;
  private belly = 0;
  private tummy: THREE.Mesh | null = null;
  private tummyR = 0.05;
  sleepZ: (() => THREE.Vector3 | null)[] = [];
  snoring = false;
  private snoreT = 0;
  private steam = false;
  private puffs: Puff[] = [];
  private zTex = glyphTexture((g) => {
    g.font = '900 52px ui-rounded, Arial Rounded MT Bold, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#fff';
    g.strokeText('Z', 32, 34);
    g.fillStyle = '#7a8cff';
    g.fillText('Z', 32, 34);
  });
  private smellTex = glyphTexture((g) => {
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    for (let x = 6; x <= 58; x += 2) g.lineTo(x, 32 + Math.sin(x / 6) * 10);
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = '#ffb36b';
    g.stroke();
  });
  zMat = new THREE.SpriteMaterial({ map: this.zTex, transparent: true, depthWrite: false, toneMapped: false });
  private smellMat = new THREE.SpriteMaterial({ map: this.smellTex, transparent: true, depthWrite: false, toneMapped: false });

  /** The quest camera kit (camkit.ts) on the home's follow camera, and quests 11 to 20's home bits (home2.ts). */
  readonly cam: QuestCam;
  readonly q2: HomeQuests2;

  constructor(readonly d: HomeQuestDeps) {
    this.ui = new QuestUi(d.stage);
    this.cam = new QuestCam(homeRig(this));
    this.q2 = new HomeQuests2(this);
    this.shelf = new KeepsakeShelf(d.house, d.scene);
    this.arrow = this.makeArrow();
    d.scene.add(this.arrow);
    d.stations.onDone = (id) => this.stationDone(id);
    d.stations.addQuest(scrub, SCRUB_ENTRY);
    // the shoe quest's hand wash: the teeth station's sink
    d.stations.addQuest(wash, washEntry(d.stations.get('teeth')?.entry ?? null));
    // Babcia's "first, we wash our hands" at the kitchen sink
    d.stations.addQuest(kwash, kwashEntry(d.stations.get('dishes')?.entry ?? null));
    // the gi quest's washer and clothesline on the yard side
    d.stations.addQuest(washerStation(() => this.gi), WASHER_ENTRY);
    d.stations.addQuest(hangStation(() => this.gi), HANG_ENTRY);
    // the snore quest's pierogi with Babcia, from scratch (docs/PIEROGI.md)
    d.stations.addQuest(pierogiStation({ family: () => this.d.family, say: (w, t, secs) => this.say(w, t, secs), prop: (n) => this.prop(n) }), PIEROGI_ENTRY);
    // the Zzz of a sleeper: big letters beside the head, kept inside the play rect (DOM, like the "!")
    this.zzz = document.createElement('div');
    this.zzz.className = 'q-zzz';
    this.zzz.hidden = true;
    this.zzz.innerHTML = '<b>Z</b><b>z</b><b>Z</b>';
    d.stage.container.insertBefore(this.zzz, d.stage.container.querySelector('.hud'));
    // the props file only when a quest is on, or a keepsake is on the shelf (then it is let go at once)
    if (save.quests.active || save.quests.keepsakes.length) void this.ready().then(() => {
      if (!this.live) return;
      this.shelf.fill(this.asset);
      this.showFrame();
      this.q2.atHome(this.asset);   // the family photo on the wall (quest 20)
      if (!save.quests.active) propsNeeded(false, d.scene);
    });
  }

  /** Load the props (or decide on the stand-ins) once. */
  private ready() {
    if (!this.assetP) {
      propsNeeded(true);
      this.assetP = loadQuestProps().then((a) => {
        this.asset = a;
        this.assetDone = true;
        return a;
      });
    }
    return this.assetP;
  }

  prop(name: string) {
    return makeProp(this.asset, name);
  }

  // ------------------------------------------------------------------ waiting on game time
  until(test: () => boolean) {
    return new Promise<void>((res) => this.waits.push({ test, res }));
  }

  wait(s: number) {
    const end = this.t + s;
    return this.until(() => this.t >= end);
  }

  /** f(k) once a frame for `dur` seconds of game time, k 0..1 (ends on exactly 1). */
  async anim(dur: number, f: (k: number) => void) {
    const t0 = this.t;
    f(0);
    while (this.live && this.t - t0 < dur) {
      await this.until(() => true);   // the next frame
      f(Math.min(1, (this.t - t0) / dur));
    }
    f(1);
  }

  idle() {
    return this.until(() => !this.d.busy());
  }

  // ------------------------------------------------------------------ QuestScene
  strip(text: string | null, icon = '') {
    this.stripText = text === null ? null : { text, icon };
    if (text === null) this.count = null;
  }

  wayTo(where: string | null) {
    // a step in the town or a place: the pointer shows the way out (the front door; the garage for a drive)
    if (!where || where === 'home') { this.guide = null; return; }
    // the town and the places out there are a drive away: the garage door ("Drive out")
    const door = this.d.data.doors?.find((x) => x.id.startsWith('garage')) ?? this.d.data.doors?.[0];
    this.guide = door ? () => ({ at: new THREE.Vector3(door.pos[0], 1.6, door.pos[1]), floor: this.d.world.nearestFree(door.pos[0], door.pos[1]), name: `door:${door.id}` }) : null;
  }

  offer(def: QuestDef | null): Promise<void> | null {
    if (!def) { this.offering = null; this.propsFor = null; return null; }
    // Babcia holds her shoe out, Mom's gi bag stinks by her feet: the props file comes once the giver is in (a new
    // game's first frame does not wait for it, and it is not among what loads in the first seconds; update())
    this.propsFor = def.id === 'shoe' ? 'babcia' : def.id === 'gi' ? 'mom' : null;
    return new Promise<void>((res) => (this.offering = { def, res, walking: false }));
  }

  async talk(lines: Line[]) {
    const other = lines.map((l) => l[0]).find(isFamily);
    let stepped = false;
    for (const [who, text] of lines) {
      if (!this.live) return;
      await this.idle();
      if (!stepped && other) { stepped = true; this.stepBeside(other); }
      this.quip = null;
      const p = this.d.player;
      p.locked = true;
      if (this.d.family) {
        this.d.family.quiet = true;
        this.d.family.faceHer(isFamily(who) ? [who] : []);
      }
      this.ui.showSay(who, text);
      this.said.push(text);
      audio.pop(who === 'arianna' ? 1.5 : 1.1, 0.12);
      await new Promise<void>((res) => (this.talking = { res, t: 0, who }));
      this.ui.hideSay();
    }
    this.talking = null;
    this.d.player.locked = false;
    if (this.d.family) {
      this.d.family.quiet = false;
      this.d.family.faceHer([]);
    }
  }

  /**
   * Before a talk: when one of the two would hide the other from the camera (it looks from the south, so one stands
   * right in front of the other), she takes a step to the speaker's side; both faces show while they talk.
   */
  private stepBeside(who: FamilyId) {
    const p = this.d.player, w = this.d.world, at = this.d.family?.posOf(who);
    if (!at || p.scripted || !this.d.family?.shownNow(who)) return;
    const dx = p.pos.x - at.x, dz = p.pos.z - at.z;
    if (Math.abs(dx) > 0.42 || Math.abs(dz) > 1.7) return;
    const first = Math.sign(dx) || 1;
    for (const side of [first, -first]) {
      for (const z of [0.2, 0.45, 0, 0.7, dz]) {
        const to = { x: at.x + side * 0.72, z: at.z + z }, f = w.nearestFree(to.x, to.z);
        if (Math.hypot(f.x - to.x, f.z - to.z) > 0.12 || !w.clearLine(p.pos, f)) continue;
        p.scripted = true;
        // (turned to the speaker, and a little to the camera; never held longer than the step takes)
        void Promise.race([p.actor.moveTo(f.x, f.z, p.walkSpeed, w), this.wait(1.4)]).then(() => {
          if (p.actor.moving) p.actor.stop();
          p.actor.yaw = Math.atan2(at.x - f.x, at.z - f.z + 0.35);
          p.scripted = false;
        });
        return;
      }
    }
  }

  /** A line she says by herself that goes away on its own (no tap needed). */
  say(who: Who, text: string, secs = 2.2) {
    if (this.talking) return;
    this.quip = { who, text, t: secs };
    this.quipFrom = { x: this.d.player.pos.x, z: this.d.player.pos.z };
    this.said.push(text);
    this.ui.showSay(who, text, true);
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'home') return null;
    return this.step(def, step, index);
  }

  /** The step's job is done: saved now (a reload moves on), then its joke. */
  done(def: QuestDef, index: number) {
    quests.stepDone(def.id, index);
    audio.ding(1.2);
    this.guide = null;
  }

  private async step(def: QuestDef, step: StepDef, index: number) {
    await this.ready();
    if (!this.live) return;
    // people the quest needs who are not here yet are on their way in (the doorbell): they come first
    if (this.arriving) await this.until(() => !this.arriving);
    if (!this.live) return;
    this.setWorld(def, index);
    this.setCarry(step.carry ?? null);
    this.count = null;
    this.stepT = this.t;
    if (step.say) await this.talk(step.say);
    switch (step.kind) {
      case 'station': await this.doStation(def, step, index); break;
      case 'give': await this.doGive(def, step, index); break;
      case 'act': await this.doAct(def, step, index); break;
      case 'find': await this.doFind(def, step, index); break;
      case 'goto': {
        this.guide = () => this.place(step.to!);
        await this.until(() => this.near(step.to!, step.radius ?? 1.2));
        this.done(def, index);
        break;
      }
      case 'custom':
        if (this.q2.has(step.custom ?? '')) await this.q2.run(def, step, index);
        else if (step.custom === 'crumbs') await this.doCrumbs(def, index);
        else if (step.custom === 'thief') await this.doThief(def, index);
        else if (step.custom === 'frame') await this.doFrame(def, step, index);
        else if (step.custom === 'mom_art') await this.doMomArt(def, index);
        else if (step.custom === 'balloons') await this.doBalloons(def, step, index);
        else if (step.custom === 'outside') await this.doOutside(def, index);
        else if (step.custom === 'bin') await this.doBin(def, index);
        else if (step.custom === 'catch') await this.doCatch(def, index);
        else this.done(def, index);
        break;
      default:
        this.done(def, index);   // a kind this scene does not know: never stuck
    }
    if (!this.live) return;
    if (step.after && !(step.kind === 'give' || step.kind === 'act' || step.custom === 'frame')) await this.talk(step.after);
  }

  // ------------------------------------------------------------------ step kinds
  private async doStation(def: QuestDef, step: StepDef, index: number) {
    const st = this.d.stations.get(step.station!);
    if (!st) { this.done(def, index); return; }
    this.guide = () => ({ at: st.focus.clone().setY(st.focus.y + 0.5), floor: { x: st.entry.pos[0], z: st.entry.pos[1] }, name: `station:${st.id}` });
    // a quest-only station (the scribbled wall) is there only while its step is on
    if (this.d.stations.isQuest(st)) this.d.stations.questOn.add(st.id);
    // Djadju's Snore cooks the pierogi already made (the stove part); on a save that has not made them from scratch yet
    // (one from before the pierogi quest came first) it is the whole session instead: the short one is never the first
    const variant = step.variant === 'stove' && !save.quests.done.includes('pierogi') ? undefined : step.variant;
    await new Promise<void>((res) => (this.stationWant = { id: st.id, variant, label: step.button, icon: step.icon, res }));
    this.stationWant = null;
    this.d.stations.questOn.delete(st.id);
    this.done(def, index);
    await this.idle();
  }

  private stationDone(id: string) {
    const w = this.stationWant;
    if (w && w.id === id) w.res();
  }

  /** The station button's quest look (HomeScene asks, for the button and to start it with the variant). */
  stationQuest(id: string) {
    const w = this.stationWant;
    return w && w.id === id ? { variant: w.variant, label: w.label, icon: w.icon } : null;
  }

  /** The one station a quest of 11-20 waits for: no other station offers its button meanwhile (one thing to do; '-': none). */
  onlyStation(): string | null {
    const w = this.stationWant, a = save.quests.active;
    if (!a || !HomeQuests2.MINE.has(a.id)) return null;
    return w ? w.id : '-';   // a step that is not a station: none of them
  }

  private async doGive(def: QuestDef, step: StepDef, index: number) {
    const to = step.to!;
    const who = (to as { person: Who }).person;
    this.guide = () => this.place(to);
    await this.until(() => !this.d.busy() && !this.talking && this.near(to, giveReach(who)));
    this.guide = null;
    if (def.id === 'shoe' && isFamily(who)) this.framing = { who };   // Babcia and she both in the picture
    // hand it over: she turns to them, the thing flies into their hands
    const p = this.d.player;
    p.locked = true;
    const tgt = this.place(to);
    if (tgt) p.actor.yaw = Math.atan2(tgt.floor.x - p.pos.x, tgt.floor.z - p.pos.z);
    const thing = this.carried;
    this.setCarry(null);
    if (thing && tgt) {
      this.d.scene.add(thing);
      thing.scale.setScalar(thing.name === 'cookie' ? 1.3 : 1);
      thing.rotation.set(0, 0, 0);
      const from = thing.position.copy(p.pos).setY(0.75).clone();
      const end = tgt.at.clone().setY(Math.max(0.5, tgt.at.y - 0.55));
      await this.anim(0.4, (k) => thing.position.lerpVectors(from, end, k).setY(thing.position.y + Math.sin(Math.PI * k) * 0.3));
      this.d.fx.burst(end, 0xfff2a8, 16);
      this.d.scene.remove(thing);
    }
    audio.pop(1.3, 0.2);
    p.locked = false;
    this.done(def, index);
    await this.custom(step.custom ?? '', step.after ?? []);
  }

  private async doAct(def: QuestDef, step: StepDef, index: number) {
    const to = step.to!;
    this.guide = () => this.place(to);
    await new Promise<void>((res) => {
      this.button = { key: `quest:${def.id}:${step.id}`, look: { icon: step.icon, label: step.button ?? step.strip, kind: 'quest' }, press: res, depth: () => this.depth(to, step.radius ?? 1.6) };
    });
    this.button = null;
    this.guide = null;
    this.done(def, index);
    await this.custom(step.custom ?? '', step.after ?? []);
  }

  /**
   * The quest's thing for the one action button (HomeScene asks every frame; docs/INTERACTION.md): "Quick!
   * Distract Mom!" anywhere, an act step's button near its person, "Throw away" at the bin, "Talk" next to a
   * giver with a "!". Tier 0: it wins over ordinary things in range. Null: nothing of the quest here.
   */
  questAction(): ActionCandidate | null {
    if (this.d.busy() || this.talking || this.ui.cardOpen || this.cam.active) return null;
    if (this.alarmBtn) { const b = this.alarmBtn; return { key: 'quest:alarm', id: 'quest', tier: 0, depth: 0, look: b.look, press: b.press }; }
    const b = this.button;
    if (b) return { key: b.key, id: 'quest', tier: 0, depth: b.depth(), look: b.look, press: b.press };
    // "Talk" to a giver with the "!" is not a step's target: an ordinary thing (tier 2, the nearest wins, its
    // reach a little longer than a hug's), so Gumdrop found goes first and Dad's High five is not taken over by
    // Babcia's "!" two metres away (the "!" itself can always be tapped)
    const o = this.offering;
    if (o && !o.walking && !this.arriving && (!isFamily(o.def.giver) || this.d.family?.shownNow(o.def.giver))) {
      const depth = this.depth({ person: o.def.giver }, giveReach(o.def.giver) + 0.4);
      // her own tummy (the snack quest): the button says what it is
      const look = o.def.giver === 'arianna' ? { icon: '🍦', label: 'Snack time!', kind: 'quest' as const } : { icon: TALK.icon, label: TALK.label, kind: 'quest' as const };
      return { key: `quest:talk:${o.def.id}`, id: 'quest', tier: 2, depth, look, press: () => void this.startOffer(o) };
    }
    return null;
  }

  /** The quest button's look while it shows (tests). */
  questButton(): ActionLook | null {
    const c = this.questAction();
    return c && c.depth <= 1 ? c.look : null;
  }

  pressButton() {
    const c = this.questAction();
    if (!c || c.depth > 1.25) return false;
    c.press();
    return true;
  }

  /** 0 standing at a thing's spot .. 1 at `r` m from it (> 1 farther; Infinity when it is not there). */
  depth(ref: Ref, r: number) {
    const p = this.place(ref);
    if (!p) return Infinity;
    return Math.hypot(this.d.player.pos.x - p.floor.x, this.d.player.pos.z - p.floor.z) / r;
  }

  /**
   * The gold shimmer (src/game/shimmer.ts) on the quest's things: where the step's guide points (a station, the
   * bin, a person) or the giver with the "!", and every hidden thing not found yet.
   */
  shimmerTargets(): { id: string; at: THREE.Vector3; size: number }[] {
    const out: { id: string; at: THREE.Vector3; size: number }[] = [];
    if (this.ui.cardOpen) return out;
    const o = this.offering;
    if (o && !save.quests.active && !this.arriving) {
      const h = this.headOf(o.def.giver);
      if (h && (!isFamily(o.def.giver) || this.d.family?.shownNow(o.def.giver))) out.push({ id: `q:giver:${o.def.giver}`, at: h.setY(h.y - 0.25), size: 1.4 });
    }
    const tgt = this.guide?.();
    if (tgt && !tgt.name.startsWith('door:')) {
      const person = !tgt.name.startsWith('station:') && !tgt.name.startsWith('spot:');
      out.push({ id: `q:${tgt.name}`, at: tgt.at.clone().setY(tgt.at.y - (person ? 0.6 : 0.42)), size: person ? 1.4 : 1.2 });
    }
    for (const f of this.finds) if (!f.got) { const w = this.findPos(f); out.push({ id: `q:find:${f.id}`, at: w.clone().setY(w.y + 0.06), size: 0.7 }); }
    return out;
  }

  /** The step she is on is a short scene at home that plays by itself (Mom walks in to see the art). */
  watching() {
    const a = save.quests.active, s = a ? this.activeDef()?.steps[a.step] : null;
    return s?.custom === 'mom_art';
  }

  /** The one big "distract Mom" button (anywhere in the house while Mom is on her way). */
  private alarmBtn: { look: ActionLook; press: () => void } | null = null;

  private async doFind(def: QuestDef, step: StepDef, index: number) {
    const n = step.count ?? this.finds.length;
    this.count = `${save.quests.active?.got.length ?? 0}/${n}`;
    this.guide = () => {
      const left = this.finds.filter((f) => !f.got);
      if (!left.length) return null;
      const p = this.d.player.pos;
      let best = left[0], bd = Infinity;
      for (const f of left) {
        const w = this.findPos(f);
        const dd = Math.hypot(w.x - p.x, w.z - p.z);
        if (dd < bd) { bd = dd; best = f; }
      }
      const w = this.findPos(best);
      return { at: w.clone().setY(w.y + 0.3), floor: this.d.world.nearestFree(w.x, w.z), name: `sock:${best.id}` };
    };
    await this.until(() => (save.quests.active?.got.length ?? 0) >= n);
    await this.wait(0.6);
    this.done(def, index);
  }

  private findPos(f: Find) {
    return f.o.getWorldPosition(new THREE.Vector3());
  }

  /** A hidden thing is found (a tap on it, or she walked into it): it hops to her, the counter goes up. */
  private async collect(f: Find) {
    if (f.got) return;
    f.got = true;
    quests.found(f.id);
    const got = save.quests.active?.got.length ?? 0;
    this.count = `${got}/${this.finds.length}`;
    audio.squeak(1.3);
    audio.sparkle(0.08);
    const lines = TEXT.socks.find[f.id as keyof typeof TEXT.socks.find];
    if (lines) this.say(lines[0][0] as Who, lines[0][1]);
    const from = this.findPos(f);
    this.d.fx.burst(from, 0xfff2a8, 14);
    this.d.scene.attach(f.o);
    await this.anim(0.5, (k) => {
      const to = this.d.player.pos.clone().setY(0.8);
      f.o.position.lerpVectors(from, to, k).setY(f.o.position.y + Math.sin(Math.PI * k) * 0.5);
      f.o.scale.setScalar(1 - k * 0.7);
    });
    f.o.removeFromParent();
    void this.d.player.actor.playOnce('pickup');
  }

  // ------------------------------------------------------------------ the cookie quest's bits
  private async doCrumbs(def: QuestDef, index: number) {
    if (!this.crumbs.length) this.layCrumbs();
    const end = this.crumbEnd!;
    this.guide = () => {
      const p = this.d.player.pos;
      // the crumb a couple of metres ahead of her along the trail
      let near = 0, nd = Infinity;
      this.crumbs.forEach((c, i) => { const dd = Math.hypot(c.p.x - p.x, c.p.z - p.z); if (dd < nd) { nd = dd; near = i; } });
      const ahead = this.crumbs[Math.min(this.crumbs.length - 1, near + 6)] ?? null;
      const at = ahead ? ahead.p : end;
      return { at: at.clone().setY(0.35), floor: { x: at.x, z: at.z }, name: 'crumbs' };
    };
    await this.until(() => !this.d.busy() && Math.hypot(this.d.player.pos.x - end.x, this.d.player.pos.z - end.z) < 1.6);
    this.done(def, index);
  }

  /** Crumbs from Dad's plate on the coffee table to wherever Gumdrop is hiding today. */
  private layCrumbs() {
    const w = this.d.world;
    const plate = this.d.house.getObjectByName('cookie_plate');
    const startP = plate ? plate.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(-1, 0, -3.3);
    const start = w.nearestFree(startP.x, startP.z + 0.6);
    const e = this.d.elf.object.position;
    const goal = w.nearestFree(e.x, e.z);
    const pts = [start, ...w.path(start, goal)];
    this.crumbEnd = new THREE.Vector3(goal.x, 0, goal.z);
    let k = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = i === 1 ? 0 : 0.28 - (k % 1); s < len; s += 0.28) {
        const t = s / len;
        const side = Math.sin(k * 2.7) * 0.09;
        const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
        const p = new THREE.Vector3(a.x + (b.x - a.x) * t + nx * side, 0.004, a.z + (b.z - a.z) * t + nz * side);
        const o = this.prop('crumb');
        o.position.copy(p);
        o.rotation.y = k * 1.7;
        o.scale.setScalar(1.3 + (k % 3) * 0.25);
        this.d.scene.add(o);
        this.crumbs.push({ o, p, eaten: 0, passed: 0 });
        k++;
      }
    }
  }

  /** Baxter follows her along the trail and eats it up behind her. */
  private updateCrumbs(dt: number) {
    if (!this.crumbs.length) return;
    const b = this.d.baxter.pos, p = this.d.player.pos;
    let herIdx = 0, hd = Infinity;
    this.crumbs.forEach((c, i) => { const dd = Math.hypot(c.p.x - p.x, c.p.z - p.z); if (dd < hd) { hd = dd; herIdx = i; } });
    for (const [i, c] of this.crumbs.entries()) {
      if (c.eaten > 0) {
        c.eaten += dt;
        c.o.scale.setScalar(Math.max(0.01, 1.3 * (1 - c.eaten / 0.25)));
        if (c.eaten > 0.25) c.o.visible = false;
        continue;
      }
      if (i < herIdx - 1) c.passed += dt;
      if (Math.hypot(c.p.x - b.x, c.p.z - b.z) < 0.45 || c.passed > 2.5) {
        c.eaten = 1e-3;
        this.crumbEaten++;
        if (this.crumbEaten % 3 === 1) audio.tone({ freq: 220 + Math.random() * 60, to: 160, dur: 0.07, vol: 0.06, type: 'square', lp: 900 });
        if (this.crumbEaten === 4) this.say(...TEXT.cookies.crumbs.quips[0]);
      }
    }
  }

  private clearCrumbs() {
    for (const c of this.crumbs) c.o.removeFromParent();
    this.crumbs = [];
    this.crumbEnd = null;
  }

  private async doThief(def: QuestDef, index: number) {
    this.clearCrumbs();
    this.guide = () => {
      const e = this.d.elf.object.position;
      return { at: e.clone().setY(e.y + 0.42), floor: this.d.world.nearestFree(e.x, e.z), name: 'gumdrop' };
    };
    await new Promise<void>((res) => {
      this.elfWant = res;
      // found already today: tapping him, or standing right by him, counts
      void this.until(() => this.d.elfFound() && !this.d.busy() && this.near({ person: 'gumdrop' }, 1.0)).then(() => { if (this.elfWant === res) res(); });
    });
    this.elfWant = null;
    this.sleepZ = this.sleepZ.filter((f) => f !== this.elfHead);
    this.done(def, index);
    await this.wait(0.8);
  }

  /** The home's elf was found or tapped (HomeScene tells us). */
  onElf() {
    this.elfWant?.();
  }

  private elfHead = () => {
    const e = this.d.elf.object.position;
    return this.d.elf.object.visible ? new THREE.Vector3(e.x, e.y + 0.3, e.z) : null;
  };

  // ------------------------------------------------------------------ the art quest's bits
  /** Lilah hands over her paper drawing; she carries it to the art wall and hangs it in a frame there. */
  private async doFrame(def: QuestDef, step: StepDef, index: number) {
    const has = () => save.quests.active?.got.includes('drawing') ?? false;
    if (!has()) {
      const lilah: Ref = { person: 'lilah' };
      this.guide = () => this.place(lilah);
      await this.until(() => !this.d.busy() && !this.talking && (this.near(lilah, 1.5) || !this.d.family?.actorOf('lilah')));
      if (!this.live) return;
      void this.d.family?.playOnce('lilah', 'jump');
      const [who, text] = TEXT.art.frame.give[0];
      this.say(who, text, 2.6);
      audio.pop(1.4, 0.15);
      audio.sparkle(0.08);
      quests.found('drawing');
    }
    this.setCarry('drawing');
    const wall: Ref = { spot: 'art_wall' };
    this.guide = () => this.place(wall);
    await new Promise<void>((res) => {
      this.button = { key: `quest:${def.id}:${step.id}`, look: { icon: step.icon, label: step.button ?? step.strip, kind: 'quest' }, press: res, depth: () => this.depth(wall, 1.4) };
    });
    this.button = null;
    this.guide = null;
    // the drawing flies up into its frame on the wall
    const p = this.d.player;
    p.locked = true;
    p.actor.yaw = Math.atan2(FRAME_SPOT.x - p.pos.x, FRAME_SPOT.z - p.pos.z);
    void p.actor.playOnce('pickup');
    const thing = this.carried;
    this.setCarry(null);
    const end = new THREE.Vector3(FRAME_SPOT.x - 0.04, FRAME_SPOT.y + 0.1, FRAME_SPOT.z);
    if (thing) {
      const from = p.pos.clone().setY(0.8);
      this.d.scene.add(thing);
      thing.rotation.set(0, -Math.PI / 2, 0);
      await this.anim(0.55, (k) => thing.position.lerpVectors(from, end, k).setY(thing.position.y + Math.sin(Math.PI * k) * 0.35));
      thing.removeFromParent();
    }
    this.showFrame(true);
    this.d.fx.burst(end.clone().setY(end.y + 0.15), 0xfff2a8, 26);
    audio.sparkle(0.12);
    audio.ding(1.3);
    p.locked = false;
    this.done(def, index);
    await this.talk(step.after ?? []);
  }

  /** The framed drawing on the art wall: there once the art quest has hung it (and for good after). */
  private showFrame(pop = false) {
    const a = save.quests.active;
    const on = save.quests.done.includes('art') || (a?.id === 'art' && a.step >= 3) || pop;
    if (!on || this.framed || !this.assetDone) return;
    const g = new THREE.Group();
    g.name = 'quest_framed_drawing';
    const frame = makeProp(this.asset, 'frame_empty', true);
    const pic = makeProp(this.asset, 'drawing', true);
    pic.position.set(0, 0.05, 0.012);
    g.add(frame, pic);
    g.position.set(FRAME_SPOT.x, FRAME_SPOT.y, FRAME_SPOT.z);
    g.rotation.y = -Math.PI / 2;   // facing into the playroom (-x)
    g.scale.setScalar(pop ? 0.01 : 1.3);
    this.d.scene.add(g);
    this.framed = g;
    if (pop) void this.anim(0.5, (k) => g.scale.setScalar(Math.max(0.01, 1.3 * (1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2)))));
  }

  /** Mom comes into the playroom, sees the drawing on the wall (and the clean wall). */
  private async doMomArt(def: QuestDef, index: number) {
    const f = this.d.family;
    this.guide = null;
    await Promise.race([this.until(() => !!f?.actorOf('mom')), this.wait(8)]);   // after a reload: her model first
    if (f?.actorOf('mom')) {
      await Promise.race([f.walkTo('mom', MOM_ART.x, MOM_ART.z, 1.6, true), this.wait(10)]);
      const mom = f.actorOf('mom');
      if (mom) mom.yaw = Math.atan2(FRAME_SPOT.x - mom.object.position.x, FRAME_SPOT.z - mom.object.position.z);
    }
    if (!this.live) return;
    this.done(def, index);
    await this.talk(TEXT.art.mom.after);
    void f?.playOnce('lilah', 'jump');
    // back to her kitchen
    if (f?.actorOf('mom')) void f.walkTo('mom', SPOTS.mom.x, SPOTS.mom.z, 1.4);
  }

  /** Lilah's marker in her hand (the art quest). */
  private holdMarker(on: boolean) {
    const hand = this.d.family?.actorOf('lilah')?.model.getObjectByName('socket_hand_R');
    if (!on || !hand) { this.marker?.removeFromParent(); this.marker = null; return; }
    if (this.marker?.parent === hand) return;
    this.marker?.removeFromParent();
    const m = makeProp(this.asset, 'marker');
    m.scale.setScalar(1.4 * ownScale(hand));
    hand.add(m);
    this.marker = m;
  }

  /** Baxter's crayon stripes: rainbow bands along his body, `k` 0..1 (0: his own colours back). */
  private setRainbow(k: number) {
    this.rbUniform.value = k;
    const model = this.d.baxter.actor.model;
    if (k > 0 && !this.rainbowMats.length) {
      const meshes: THREE.Mesh[] = [];
      model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material)) meshes.push(m); });
      const size = (m: THREE.Mesh) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.getSize(new THREE.Vector3()); };
      const big = Math.max(...meshes.map((m) => size(m).length()), 1e-6);
      for (const m of meshes) {
        const bb = m.geometry.boundingBox!;
        if (size(m).length() < big * 0.35) continue;   // eyes, nose, collar tag: left alone
        const z0 = bb.min.z, len = Math.max(1e-4, bb.max.z - bb.min.z);
        const q = (m.material as THREE.Material).clone() as THREE.MeshStandardMaterial;
        q.onBeforeCompile = (sh) => {
          sh.uniforms.uRb = this.rbUniform;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRbZ;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRbZ = (position.z - (${z0.toFixed(5)})) / ${len.toFixed(5)};`);
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRbZ;\nuniform float uRb;')
            .replace('#include <color_fragment>', '#include <color_fragment>\n{ float band = floor(vRbZ * 7.0) / 7.0; vec3 rb = 0.5 + 0.5 * cos(6.2832 * (band + vec3(0.0, 0.33, 0.67))); diffuseColor.rgb = mix(diffuseColor.rgb, rb, uRb * 0.75); }');
        };
        q.customProgramCacheKey = () => `quest-rainbow-${z0.toFixed(4)}-${len.toFixed(4)}`;
        this.rainbowMats.push({ m, mat: m.material });
        m.material = q;
      }
    } else if (k <= 0 && this.rainbowMats.length) {
      for (const r of this.rainbowMats) { (r.m.material as THREE.Material).dispose(); r.m.material = r.mat; }
      this.rainbowMats = [];
    }
  }

  // ------------------------------------------------------------------ the surprise's bits
  /** The balloons: pick one from the bunch, carry it to a marked spot (walk into it), three times. */
  private async doBalloons(def: QuestDef, step: StepDef, index: number) {
    const n = step.count ?? 3;
    const tied = () => save.quests.active?.got.length ?? 0;
    this.layBalloons();
    this.count = `${tied()}/${n}`;
    this.guide = () => {
      if (this.carried?.name.startsWith('balloon')) {
        const p = this.d.player.pos;
        let best: number | null = null, bd = Infinity;
        BALLOON_SPOTS.forEach(([x, z], i) => {
          if (save.quests.active?.got.includes(`b${i}`)) return;
          const dd = Math.hypot(x - p.x, z - p.z);
          if (dd < bd) { bd = dd; best = i; }
        });
        if (best === null) return null;
        const [x, z] = BALLOON_SPOTS[best];
        return { at: new THREE.Vector3(x, 0.35, z), floor: this.d.world.nearestFree(x, z), name: `balloon_spot:${best}` };
      }
      const b = BALLOON_BUNCH;
      return { at: new THREE.Vector3(b.x, 1.15, b.z), floor: this.d.world.nearestFree(b.x, b.z), name: 'balloons' };
    };
    await this.until(() => tied() >= n);
    await this.wait(0.6);
    this.done(def, index);
  }

  /** The balloon bunch, the tied balloons and the marks on the floor, as the save says. */
  private layBalloons() {
    const got = save.quests.active?.id === 'surprise' ? save.quests.active.got : [];
    const all = (save.quests.active?.step ?? 0) >= 3;
    if (!this.rings.length && !all) {
      BALLOON_SPOTS.forEach(([x, z], i) => {
        const p = this.d.world.nearestFree(x, z);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6fa0, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
        ring.position.set(p.x, 0.012, p.z);
        ring.renderOrder = 5;
        ring.userData.noOcclude = true;
        ring.name = `balloon_spot_${i}`;
        this.d.scene.add(ring);
        this.rings.push(ring);
      });
    }
    this.rings.forEach((r, i) => (r.visible = !all && !got.includes(`b${i}`)));
    // the ones tied up already (in the order they were tied: the first one is balloon_0)
    const order = all ? [0, 1, 2].map((i) => `b${i}`) : got;
    order.forEach((g, k) => {
      const i = Number(g.slice(1));
      if (this.balloons.some((b) => b.state === 'tied' && b.i === i)) return;
      this.tieAt(i, k, false);
    });
    // the bunch: whatever is not tied (or held)
    const left = all ? 0 : 3 - order.length - (this.carried?.name.startsWith('balloon') ? 1 : 0);
    const bunch = this.balloons.filter((b) => b.state === 'bunch');
    while (bunch.length > left) { const b = bunch.pop()!; b.o.removeFromParent(); this.balloons.splice(this.balloons.indexOf(b), 1); }
    for (let k = bunch.length; k < left; k++) {
      const o = this.prop(`balloon_${2 - k}`);
      const base = new THREE.Vector3(BALLOON_BUNCH.x + (k - 1) * 0.12, 0.05, BALLOON_BUNCH.z + (k % 2) * 0.06);
      o.position.copy(base);
      o.rotation.z = (k - 1) * 0.25;
      this.d.scene.add(o);
      this.balloons.push({ i: 2 - k, o, state: 'bunch', base });
    }
  }

  /** A balloon tied at spot i (k: which of the three, for its colour), floating at head height and bobbing. */
  private tieAt(i: number, k: number, pop: boolean) {
    const [x, z] = BALLOON_SPOTS[i];
    const p = this.d.world.nearestFree(x, z);
    const o = this.prop(`balloon_${k}`);
    const base = new THREE.Vector3(p.x, 1.05, p.z);
    o.position.copy(base);
    this.d.scene.add(o);
    this.balloons.push({ i, o, state: 'tied', base });
    if (pop) {
      this.d.fx.burst(base.clone().setY(1.6), 0xfff2a8, 18);
      void this.anim(0.4, (q) => o.scale.setScalar(Math.max(0.01, 1 + 2.2 * Math.pow(q - 1, 3) + 1.2 * Math.pow(q - 1, 2))));
    }
  }

  /** Per frame on the balloons step: take one from the bunch, tie it on a free spot. */
  private updateBalloons() {
    const a = save.quests.active;
    const step = a?.id === 'surprise' ? questById('surprise')!.steps[a.step] : null;
    for (const b of this.balloons) {
      const bob = Math.sin(this.t * 1.6 + b.i * 1.3) * 0.04;
      b.o.position.y = b.base.y + (b.state === 'tied' ? bob : 0);
      if (b.state === 'tied') b.o.rotation.z = Math.sin(this.t * 1.1 + b.i) * 0.08;
    }
    for (const r of this.rings) (r.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.abs(Math.sin(this.t * 3)) * 0.4;
    if (step?.custom !== 'balloons' || this.d.busy() || this.talking || !a) return;
    const p = this.d.player.pos;
    const holding = !!this.carried?.name.startsWith('balloon');
    if (!holding) {
      const bunch = this.balloons.filter((b) => b.state === 'bunch');
      if (bunch.length && Math.hypot(p.x - BALLOON_BUNCH.x, p.z - BALLOON_BUNCH.z) < BALLOON_REACH + 0.25) {
        const b = bunch[bunch.length - 1];
        b.o.removeFromParent();
        this.balloons.splice(this.balloons.indexOf(b), 1);
        this.setCarry(`balloon_${a.got.length}`);
        audio.squeak(1.6);
        const [who, text] = TEXT.surprise.balloons.pick[0];
        this.say(who, text, 1.8);
      }
      return;
    }
    for (const [i, [x, z]] of BALLOON_SPOTS.entries()) {
      if (a.got.includes(`b${i}`)) continue;
      const f = this.d.world.nearestFree(x, z);
      if (Math.hypot(p.x - f.x, p.z - f.z) > BALLOON_REACH) continue;
      const k = a.got.length;
      this.setCarry(null);
      quests.found(`b${i}`);
      this.tieAt(i, k, true);
      this.rings[i] && (this.rings[i].visible = false);
      this.count = `${a.got.length}/3`;
      audio.ding(1.5);
      audio.pop(1.2, 0.15);
      const [who, text] = TEXT.surprise.balloons.tie[0];
      this.say(who, text, 1.8);
      // Mom gets curious (twice in all, see distract)
      if (!this.distracted.has('balloons') && a.got.length < 3) void this.later(1.2, () => this.distract());
      break;
    }
  }

  later(s: number, f: () => void) {
    return this.wait(s).then(() => { if (this.live) f(); });
  }

  /**
   * "Quick! Distract Mom!": Mom stops gardening and walks toward the kitchen door. One big button: the first time a
   * piano crash, the second time "Baxter, speak!"; pressed, she turns back with a funny line. Not pressed in time:
   * she stops at the door, covers her eyes and says she sees nothing. Nothing can be failed.
   */
  private async distract() {
    const f = this.d.family;
    const mom = f?.actorOf('mom');
    const a = save.quests.active;
    const key = a?.id === 'surprise' ? questById('surprise')?.steps[a.step]?.id ?? '' : '';
    if (!f || !mom || this.alarm || (key !== 'cake' && key !== 'balloons') || this.distracted.has(key)) return;
    this.distracted.add(key);
    const n = key === 'cake' ? 0 : 1;   // the piano crash while the cake bakes, Baxter for the balloons
    const T = TEXT.surprise.distract;
    this.alarm = { text: T.strip, icon: '🙈' };
    this.say(T.coming[0][0], T.coming[0][1], 2.6);
    audio.tone({ freq: 520, to: 700, dur: 0.18, vol: 0.08, type: 'triangle' });
    let pressed = false;
    const walk = f.walkTo('mom', MOM_DOOR.x, MOM_DOOR.z, 0.55, true);
    await Promise.race([walk, new Promise<void>((res) => {
      this.alarmBtn = { look: { icon: T.buttons[n].icon, label: T.buttons[n].label, kind: 'quest' }, press: () => { pressed = true; res(); } };
    })]);
    this.alarmBtn = null;
    this.alarm = null;
    if (!this.live) return;
    this.log.push(`distract:${n}:${pressed ? 'pressed' : 'peek'}`);
    if (pressed) {
      if (n === 0) {
        // a crash on the toy piano: every key at once, and a wobble
        for (let i = 0; i < 7; i++) audio.note(i);
        audio.noise({ dur: 0.4, vol: 0.08, type: 'bandpass', freq: 900, to: 300 });
        const piano = this.d.house.getObjectByName('toy_piano');
        if (piano) this.d.poke(piano);
        this.d.fx.burst(new THREE.Vector3(2.85, 0.8, 3.1), 0xffd34d, 16);
      } else {
        audio.bark();
        void this.later(0.35, () => audio.bark());
        void this.later(0.7, () => audio.bark());
        void this.d.baxter.actor.playOnce('jump');
      }
      void f.walkTo('mom', MOM_YARD.x, MOM_YARD.z, 0.9);
      for (const [who, text] of T.fooled[n]) { this.say(who, text, 2.5); await this.wait(2.5); }
    } else {
      // at the door: she turns her back and covers her eyes
      mom.yaw = Math.PI / 2;
      void f.playOnce('mom', 'look_around');
      const [who, text] = T.peek[0];
      this.say(who, text, 2.8);
      await this.wait(2.4);
      void f.walkTo('mom', MOM_YARD.x, MOM_YARD.z, 0.9);
    }
  }

  /** Lines for the tests (quest events that are not speech). */
  log: string[] = [];

  // ------------------------------------------------------------------ the shoe quest
  /** "Take the shoe outside": she carries it (both arms), a green stink trails, everyone she passes says so. */
  private async doOutside(def: QuestDef, index: number) {
    this.stink = true;
    this.reacted.clear();
    const w = this.d.world;
    this.guide = () => ({ at: new THREE.Vector3(YARD_DOOR.x + 0.6, 1.7, YARD_DOOR.z), floor: w.nearestFree(YARD_DOOR.x + 0.8, YARD_DOOR.z), name: 'spot:yard' });
    await this.until(() => !this.d.busy() && this.d.player.pos.x > YARD_IN);
    this.done(def, index);
  }

  /** "Drop it in the bin": walk up to the bin; the lid flips open, the shoe drops in, the flies cheer. */
  private async doBin(def: QuestDef, index: number) {
    this.stink = true;
    this.showBin();
    this.guide = () => ({ at: new THREE.Vector3(BIN.x, 1.05, BIN.z), floor: BIN_STAND, name: 'spot:bin' });
    // the action button at the bin ("Throw away"): a quest thing, so it wins over the fetch ball next to it
    await new Promise<void>((res) => {
      this.button = {
        key: 'quest:shoe:bin', look: { icon: '🗑️', label: TEXT.shoe.bin.button, kind: 'quest' }, press: res,
        depth: () => Math.hypot(this.d.player.pos.x - BIN_STAND.x, this.d.player.pos.z - BIN_STAND.z) / BIN_REACH,
      };
    });
    this.button = null;
    if (!this.live) return;
    this.guide = null;
    const p = this.d.player, a = p.actor;
    p.locked = true;
    a.yaw = Math.atan2(BIN.x - p.pos.x, BIN.z - p.pos.z);
    // the shoe leaves her arms
    const shoe = this.carried;
    this.carried = null;
    a.carry = null;
    a.play('idle');
    const lid = this.binLid;
    const open = (k: number) => { if (lid) lid.rotation.x = -1.9 * k; };
    audio.tone({ freq: 240, to: 160, dur: 0.18, vol: 0.1, type: 'square', lp: 900 });
    await this.anim(0.3, open);
    if (shoe) {
      this.d.scene.attach(shoe);
      const from = shoe.getWorldPosition(new THREE.Vector3()), to = new THREE.Vector3(BIN.x, 0.55, BIN.z);
      await this.anim(0.45, (k) => {
        shoe.position.lerpVectors(from, to, k).setY(from.y + (to.y - from.y) * k + Math.sin(Math.PI * k) * 0.45);
        shoe.rotation.x = k * 3;
      });
      shoe.removeFromParent();
    }
    this.stink = false;
    audio.tone({ freq: 140, to: 90, dur: 0.2, vol: 0.12, type: 'triangle' });
    await this.anim(0.25, (k) => open(1 - k));
    // the flies cheer: three of them loop over the lid, a "Bzz! Yay!" pops up
    this.makeFlies();
    this.log.push('bin');
    p.locked = false;
    this.done(def, index);
    await this.wait(1.2);
  }

  private showBin() {
    if (this.bin) return;
    const o = this.prop('bin');
    o.position.set(BIN.x, 0, BIN.z);
    o.rotation.y = BIN.yaw;
    o.name = 'quest_bin';
    let lid = o.getObjectByName('bin_lid');
    if (!lid && this.asset?.scene.getObjectByName('bin_lid')) {
      lid = this.prop('bin_lid');
      lid.position.set(0, 0.6, -0.22);
      o.add(lid);
    }
    this.binLid = lid ?? null;
    this.d.scene.add(o);
    this.bin = o;
  }

  private makeFlies() {
    for (const f of this.flies) f.o.removeFromParent();
    this.flies = [];
    const body = new THREE.MeshStandardMaterial({ color: 0x2a2630, roughness: 0.5 });
    const wing = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), body);
      b.scale.set(1, 0.8, 1.3);
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), wing);
        w.position.set(sx * 0.035, 0.03, 0);
        w.rotation.set(-Math.PI / 2, 0, sx * 0.5);
        w.name = 'wing';
        g.add(w);
      }
      g.add(b);
      g.name = `quest_fly_${i}`;
      this.d.scene.add(g);
      this.flies.push({ o: g, a: (i / 3) * Math.PI * 2, r: 0.25 + i * 0.08, h: 0.85 + i * 0.12, t: 0 });
    }
    // "Bzz! Yay!" over the bin
    const tex = glyphTexture((g) => {
      g.font = '900 12px ui-rounded, Arial Rounded MT Bold, sans-serif';   // 15 px ran off the 64 px canvas
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = '#ffffff';
      g.fillStyle = '#4a2f3c';
      g.strokeText(TEXT.shoe.bin.flies, 32, 36);
      g.fillText(TEXT.shoe.bin.flies, 32, 36);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    sp.position.set(BIN.x, 1.45, BIN.z);
    sp.scale.setScalar(0.9);
    sp.renderOrder = 12;
    sp.userData.noOcclude = true;
    this.d.scene.add(sp);
    this.cheer = sp;
    for (let i = 0; i < 5; i++) audio.tone({ freq: 210 + i * 18, to: 260 + i * 20, dur: 0.12, vol: 0.05, type: 'sawtooth', lp: 1400, when: i * 0.13 });
  }

  /** Every frame in the shoe quest: the stink, the reactions, the flies, Baxter's spot. */
  private updateShoe(dt: number) {
    const d = this.d, f = d.family;
    const act = this.activeDef(), a = save.quests.active;
    const offeringShoe = this.offering?.def.id === 'shoe' && !a;
    // while she offers: Babcia in the living room holding her shoe out; Baxter sits very still
    if (offeringShoe && f && this.assetDone && f.actorOf('babcia') && !this.arriving) {
      f.questPose('babcia', { ...BABCIA_SHOE });
      if (!this.babciaShoe) {
        const hand = f.actorOf('babcia')!.model.getObjectByName('socket_hand_R');
        const o = this.prop('shoe_stinky');
        o.name = 'babcia_shoe';
        // its own size (24 cm) in her hand (ownScale: she may still be popping in when this runs)
        if (hand) { o.scale.setScalar(ownScale(hand)); hand.add(o); }
        else { o.position.set(BABCIA_SHOE.x + 0.3, 0.9, BABCIA_SHOE.z + 0.3); d.scene.add(o); }
        this.babciaShoe = o;
      }
      this.guilty = true;
    }
    if (act?.id === 'shoe' && a && a.step >= 0 && this.babciaShoe) { this.babciaShoe.removeFromParent(); this.babciaShoe = null; }
    const shoeOn = act?.id === 'shoe' && !!a;
    if (!shoeOn && !offeringShoe) return;
    this.placeDog();
    // at arm's length: the shoe between her two hands (carry_far)
    const her = d.player.actor;
    if (this.carried?.name === 'shoe_stinky' && her.carry === 'carry_far') {
      const r = her.model.getObjectByName('socket_hand_R'), l = her.model.getObjectByName('socket_hand_L');
      if (r && l) {
        const mid = r.getWorldPosition(new THREE.Vector3()).add(l.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
        this.carried.position.copy(her.object.worldToLocal(mid.setY(mid.y - 0.03)));
      }
    }
    // the green stink trails from the shoe she carries
    if (this.stink && this.carried) this.wisp(this.carried, dt, 4);
    if (this.babciaShoe) this.wisp(this.babciaShoe, dt, 3);
    // everyone she passes with the stinky shoe says so (once each); Djadju's glasses fog up
    if (this.stink && this.carried && f && !d.busy()) {
      const p = d.player.pos;
      for (const m of f.members) {
        if (this.reacted.has(m.id) || m.id === 'babcia') continue;
        const at = f.posOf(m.id);
        if (!at || Math.hypot(at.x - p.x, at.z - p.z) > STINK_NEAR) continue;
        const text = TEXT.shoe.outside.react[m.id];
        if (!text || !f.react(m.id, text)) continue;
        this.reacted.add(m.id);
        this.log.push(`react_${m.id}`);
        audio.pop(0.8, 0.1);
        const h = f.headOf(m.id);
        if (h) d.fx.burst(h.setY(h.y - 0.12), m.id === 'djadju' ? 0xffffff : 0x9fdc6a, m.id === 'djadju' ? 16 : 8);
        // Mom (standing at the counter) holds her nose; the others look round as before
        const clip = STINK_CLIP[m.id];
        const who = f.actorOf(m.id);
        if (clip && who) void addPackClips(who, [clip]).then((n) => void f.playOnce(m.id, n.includes(clip) ? clip : 'look_around'));
        else void f.playOnce(m.id, 'look_around');
      }
    }
    // the flies loop over the bin and the cheer floats up and fades
    for (const fl of this.flies) {
      fl.t += dt;
      fl.a += dt * 5;
      fl.o.position.set(BIN.x + Math.cos(fl.a) * fl.r, fl.h + Math.sin(fl.t * 7) * 0.06, BIN.z + Math.sin(fl.a) * fl.r);
      fl.o.rotation.y = -fl.a;
      for (const w of fl.o.children) if (w.name === 'wing') w.rotation.z = Math.sign(w.position.x) * (0.5 + Math.sin(fl.t * 60) * 0.5);
    }
    if (this.flies.length && this.flies[0].t > 3.2) { for (const fl of this.flies) fl.o.removeFromParent(); this.flies = []; }
    if (this.cheer) {
      const m = this.cheer.material;
      this.cheer.position.y += dt * 0.15;
      m.opacity = Math.max(0, m.opacity - dt * 0.3);
      if (m.opacity <= 0) { this.cheer.removeFromParent(); m.map?.dispose(); m.dispose(); this.cheer = null; }
    }
  }

  /** Baxter: sitting still by Babcia (guilty), or under the coffee table with only his tail out (hiding). */
  private placeDog() {
    const b = this.d.baxter;
    if (!this.hiding && !this.guilty) return;
    if (this.d.busy()) return;
    // the guilty sit is a living-room picture: away from Babcia he is just her dog again (and the fetch, bath and
    // feed stations need him at her side); back near her he trots to his spot and sits, looking up
    const p = this.d.player.pos;
    const near = Math.hypot(p.x - BAXTER_GUILTY.x, p.z - BAXTER_GUILTY.z) < GUILTY_NEAR;
    const key = this.hiding ? 'hide' : near ? 'guilty' : 'free';
    if (key !== this.dogKey) {
      const was = this.dogKey;
      this.dogKey = key;
      if (key === 'free') {
        this.dogWalk = false;
        b.actor.stop();
        b.actor.rest = 'idle';
        b.follow = true;
        return;
      }
      b.follow = false;
      const s = this.hiding ? UNDER_TABLE : BAXTER_GUILTY;
      if (key === 'guilty' && was === 'free' && Math.hypot(b.pos.x - s.x, b.pos.z - s.z) < 4) {
        // she is looking and he is in the room: he walks over (from farther, through doors, he is simply there)
        this.dogWalk = true;
        const w = this.d.world, to = { x: s.x, z: s.z };
        const pts = w.clearLine({ x: b.pos.x, z: b.pos.z }, to) ? [to] : [...w.path({ x: b.pos.x, z: b.pos.z }, to), to];
        void (async () => {
          for (const q of pts) { if (this.dogKey !== 'guilty') return; await b.actor.moveTo(q.x, q.z, 1.6, w); }
          this.dogWalk = false;
          if (this.dogKey !== 'guilty') return;
          // still short of his spot (bumped into something): he is simply there
          if (Math.hypot(b.pos.x - s.x, b.pos.z - s.z) > 0.3) b.actor.object.position.set(s.x, 0, s.z);
          b.actor.yaw = s.yaw;
        })();
      } else {
        b.actor.stop();
        b.actor.object.position.set(s.x, 0, s.z);
        b.actor.yaw = s.yaw;
        this.dogWalk = false;
        if (this.hiding) this.d.fx.burst(new THREE.Vector3(s.x, 0.3, s.z + 0.4), 0xffffff, 8);
      }
    }
    if (key === 'free' || this.dogWalk) return;
    const clip = this.hiding ? 'sleep' : 'sit';
    if (!b.actor.busy && b.actor.current !== clip) { b.actor.rest = clip; b.actor.play(clip); }
  }

  // ------------------------------------------------------------------ Stinky Gi Day
  /** The washer by the yard wall, the clothesline, the gi things (made once per quest, from the props file). */
  private showGi() {
    if (this.gi) return;
    const washer = this.prop('washer');
    washer.position.set(WASHER.x, 0, WASHER.z);
    washer.rotation.y = WASHER.yaw;
    washer.name = 'quest_washer';
    const door = washer.getObjectByName('washer_door') ?? null, drum = washer.getObjectByName('washer_drum') ?? null;
    const soap = this.prop('soap');
    soap.position.set(0.16, 0.66, 0.05);
    washer.add(soap);
    const gi = this.prop('gi_folded');
    gi.position.set(-0.08, 0.66, 0.02);
    gi.visible = false;
    washer.add(gi);
    const line = this.prop('clothesline');
    line.position.set(LINE.x, 0, LINE.z);
    line.rotation.y = LINE.yaw;
    line.name = 'quest_clothesline';
    const pegs = [0, 1, 2].map((i) => {
      const p = line.getObjectByName(`peg_${i}`) ?? (() => { const o = this.prop('crumb'); o.position.set((i - 1) * 0.3, 0.82, 0); line.add(o); return o; })();
      p.userData.y0 = p.position.y;
      return p;
    });
    // the gi hanging from the line: the folded gi turned to hang, its top at the line (a pivot at the line)
    const hung = new THREE.Group();
    hung.name = 'quest_gi_hung';
    const g2 = this.prop('gi_folded');
    g2.rotation.x = Math.PI / 2;
    g2.scale.setScalar(1.5);
    hung.add(g2);
    const bb = new THREE.Box3().setFromObject(g2);
    g2.position.set(-(bb.min.x + bb.max.x) / 2, -bb.max.y, -(bb.min.z + bb.max.z) / 2);
    hung.position.set(0, pegs[1].userData.y0 - 0.02, 0);
    hung.visible = false;
    line.add(hung);
    const belt = this.prop('belt_loose');
    belt.name = 'gi_belt';
    belt.rotation.set(0, 0, Math.PI / 2);
    belt.position.set(0.48, pegs[2].userData.y0 + 0.01, 0.02);
    belt.visible = false;
    line.add(belt);
    this.d.scene.add(washer, line);
    this.gi = { washer, door, drum, soap, gi, line, pegs, hung, belt, carry: (show) => (this.giHold = show) };
    this.syncGi();
  }

  /** The line as the step says: pegs up and nothing on it until the gi is hung; then pegged; the belt is Baxter's. */
  private syncGi() {
    const w = this.gi, a = save.quests.active;
    if (!w || a?.id !== 'gi') return;
    const run = this.d.stations.run?.st.id as string | undefined;
    const hanging = run === 'hang';
    if (hanging) return;
    const up = a.step <= 1;
    w.pegs.forEach((p) => { p.position.y = p.userData.y0 + (up ? PEG_UP : 0); p.rotation.z = up ? PEG_TILT : 0; });
    w.hung.visible = a.step === 2;
    if (w.belt.parent === w.line) w.belt.visible = a.step === 2 && !this.chase?.grabbed;
    if (run !== 'washer') { setDoor(w, 0); w.gi.visible = false; }
  }

  private clearGi() {
    const w = this.gi;
    if (w) {
      w.washer.removeFromParent();
      w.line.removeFromParent();
      w.belt.removeFromParent();
    }
    this.gi = null;
    this.giHold = true;
    this.giBag?.removeFromParent();
    this.giBag = null;
    this.giFly?.o.removeFromParent();
    this.giFly = null;
    if (this.chase) {
      const b = this.d.baxter;
      b.follow = true;
      b.actor.model.rotation.z = 0;
      b.actor.model.position.y = 0;
      b.actor.rest = 'idle';
      b.actor.stop();
      this.chase = null;
    }
  }

  /** A fly that loops round a stinky thing. */
  private makeFly() {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: 0x2a2630, roughness: 0.5 }));
    b.scale.set(1, 0.8, 1.3);
    const wing = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(0.032, 10), wing);
      w.position.set(sx * 0.03, 0.025, 0);
      w.rotation.set(-Math.PI / 2, 0, sx * 0.5);
      w.name = 'wing';
      g.add(w);
    }
    g.add(b);
    g.name = 'quest_gi_fly';
    this.d.scene.add(g);
    return { o: g, a: 0 };
  }

  /** Every frame in the gi quest: Mom's bag while she offers it, the stink and the fly, the carried gi, the line. */
  private updateGi(dt: number) {
    const d = this.d, f = d.family, a = save.quests.active;
    const offering = this.offering?.def.id === 'gi' && !a;
    const on = a?.id === 'gi';
    // Mom's gi bag on the floor by her feet while she offers the quest
    if (offering && f && this.assetDone && !this.arriving) {
      const m = f.actorOf('mom');
      if (m) {
        if (!this.giBag) { this.giBag = this.prop('gi_folded'); this.giBag.name = 'gi_bag'; this.giBag.scale.setScalar(1.3); d.scene.add(this.giBag); }
        const p = m.object.position, y = m.yaw;
        this.giBag.position.set(p.x + Math.sin(y) * 0.45 + Math.cos(y) * 0.3, 0, p.z + Math.cos(y) * 0.45 - Math.sin(y) * 0.3);
        this.giBag.rotation.y = y + 0.4;
      }
    } else if (this.giBag) { this.giBag.removeFromParent(); this.giBag = null; }
    if (!on && !offering) { if (this.giFly) { this.giFly.o.removeFromParent(); this.giFly = null; } return; }
    // the carried gi is on the machine or the line while a gi station has it
    const run = d.stations.run?.st.id as string | undefined;
    if (this.carried?.name === 'gi_folded') this.carried.visible = !(run === 'washer' || run === 'hang') || this.giHold;
    if (run !== 'washer' && run !== 'hang') this.giHold = true;
    // the stinky one: a green cloud and a fly (the bag, then the gi in her arms until it is washed)
    const stinky = offering ? this.giBag : a?.step === 0 && this.carried?.visible ? this.carried : a?.step === 0 && run === 'washer' && this.gi?.gi.visible ? this.gi.gi : null;
    if (stinky) {
      const p = stinky.getWorldPosition(new THREE.Vector3());
      this.wisp(stinky, dt, 4);
      if (!this.giFly) this.giFly = this.makeFly();
      const fl = this.giFly;
      fl.a += dt * 4.5;
      fl.o.position.set(p.x + Math.cos(fl.a) * 0.28, p.y + 0.3 + Math.sin(fl.a * 2.3) * 0.08, p.z + Math.sin(fl.a) * 0.28);
      fl.o.rotation.y = -fl.a;
      for (const w of fl.o.children) if (w.name === 'wing') w.rotation.z = Math.sign(w.position.x) * (0.5 + Math.sin(this.t * 60) * 0.5);
    } else if (this.giFly) { this.giFly.o.removeFromParent(); this.giFly = null; }
    if (on) this.syncGi();
  }

  /**
   * "Catch Baxter!": he jumps up at the line and runs off with the belt. Tag: when she gets close he runs to the next
   * spot round the line, slower each time (three times), then he flops over at the last one and gives it up.
   */
  private async doCatch(def: QuestDef, index: number) {
    const d = this.d, b = d.baxter, w = this.gi;
    const got = () => save.quests.active?.got.length ?? 0;
    this.chase = { n: Math.min(got(), CHASE.length - 1), running: false, flopped: false, grabbed: false };
    b.follow = false;
    // the belt in his mouth
    const mouth = b.actor.model.getObjectByName('socket_mouth') ?? b.actor.model.getObjectByName('head') ?? b.actor.object;
    const belt = w?.belt ?? this.prop('belt_loose');
    const inMouth = () => {
      this.chase!.grabbed = true;
      belt.visible = true;
      belt.name = 'gi_belt';
      belt.rotation.set(0, Math.PI / 2, 0);
      belt.scale.setScalar(ownScale(mouth));
      mouth.add(belt);
      belt.position.set(0, 0, 0);
    };
    const at = CHASE[this.chase.n];
    if (this.chase.n === 0 && w && !d.busy()) {
      // the first time: he trots up to the line, jumps, the belt comes off with him
      if (w.belt.parent !== w.line) w.line.add(w.belt);
      w.belt.visible = true;
      const lp = w.line.position;
      b.actor.object.position.set(lp.x + 1.6, 0, lp.z + 1.4);
      await b.actor.moveTo(lp.x + 0.55, lp.z + 0.45, 3, d.world);
      b.actor.yaw = Math.PI;
      await b.actor.playOnce('jump');
      inMouth();
      audio.pop(1.6, 0.15);
      void b.actor.playOnce('bark');
      await this.talk(TEXT.gi.catch.grab);
      if (!this.live) return;
      await b.actor.moveTo(at[0], at[1], 3, d.world);
    } else {
      inMouth();
      b.actor.stop();
      b.actor.object.position.set(at[0], 0, at[1]);
    }
    b.actor.rest = 'idle';
    this.guide = () => ({ at: b.pos.clone().setY(0.95), floor: { x: b.pos.x, z: b.pos.z }, name: 'baxter' });
    for (;;) {
      if (!this.live) return;
      const c = this.chase!;
      const spot = CHASE[c.n];
      // he waits at his spot, wagging (a bark now and then), facing her
      await this.until(() => !this.live || (!d.busy() && !this.talking && Math.hypot(d.player.pos.x - b.pos.x, d.player.pos.z - b.pos.z) < TAG));
      if (!this.live) return;
      if (c.n >= CHASE.length - 1) break;
      // off he goes to the next spot, slower each time
      c.running = true;
      const n = c.n;
      void b.actor.playOnce('bark');
      this.say('baxter', TEXT.gi.catch.dodge[Math.min(TEXT.gi.catch.dodge.length - 1, n)], 1.8);
      audio.pop(1.5, 0.12);
      quests.found(`dodge_${n + 1}`);
      c.n = n + 1;
      const to = CHASE[c.n];
      await b.actor.moveTo(to[0], to[1], CHASE_SPEED[Math.min(CHASE_SPEED.length - 1, n)], d.world);
      if (Math.hypot(b.pos.x - to[0], b.pos.z - to[1]) > 0.3) b.actor.object.position.set(to[0], 0, to[1]);
      b.actor.yaw = Math.atan2(d.player.pos.x - b.pos.x, d.player.pos.z - b.pos.z);
      c.running = false;
      void spot;
    }
    // caught: he flops over, the belt flies to her
    this.guide = null;
    const p = d.player;
    p.locked = true;
    p.actor.yaw = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    b.actor.rest = 'sleep';
    b.actor.play('sleep');
    await this.anim(0.4, (k) => { b.actor.model.rotation.z = 1.25 * k; b.actor.model.position.y = 0.04 * k; });
    this.chase!.flopped = true;
    d.fx.burst(b.pos.clone().setY(0.3), 0xffffff, 14);
    audio.tone({ freq: 300, to: 120, dur: 0.35, vol: 0.1, type: 'triangle' });
    const from = belt.getWorldPosition(new THREE.Vector3());
    d.scene.add(belt);
    belt.scale.setScalar(1);
    const to = p.pos.clone().setY(0.8);
    await this.anim(0.45, (k) => belt.position.lerpVectors(from, to, k).setY(from.y + (to.y - from.y) * k + Math.sin(Math.PI * k) * 0.4));
    belt.visible = false;
    if (w) { w.line.add(w.belt); }
    d.fx.burst(to, 0xfff2a8, 16);
    audio.sparkle(0.12);
    void p.actor.playOnce('cheer');
    p.locked = false;
    this.done(def, index);
    await this.wait(0.6);
    // he gets up again and is her dog once more (after the joke)
    void this.wait(4).then(() => {
      if (!this.live || !this.chase) return;
      b.actor.model.rotation.z = 0;
      b.actor.model.position.y = 0;
      b.actor.rest = 'idle';
      b.actor.play('idle');
      b.follow = true;
      this.chase = null;
    });
  }

  // ------------------------------------------------------------------ the jokes after a hand-over / a button
  async custom(name: string, after: Line[]) {
    const f = this.d.family;
    if (await this.q2.after(name, after)) return;
    switch (name) {
      case 'cookie_burp': {
        // Dad munches; Gumdrop pops up on the back of his chair and burps glitter; Dad sees no elf at all
        const cookie = this.prop('cookie');
        const hand = f?.actorOf('dad')?.model.getObjectByName('socket_hand_R');
        if (hand) { cookie.scale.setScalar(ownScale(hand)); hand.add(cookie); }
        await this.talk(after.slice(0, 1));
        const elf = this.d.elf;
        elf.object.position.set(...ELF_BURP_SPOT.pos);
        elf.yaw = ELF_BURP_SPOT.yaw;
        elf.rest = 'pose_sit';
        elf.play('pose_sit');
        this.d.fx.burst(elf.object.position.clone().setY(ELF_BURP_SPOT.pos[1] + 0.2), 0xffffff, 10);
        await this.wait(0.5);
        // the burp
        audio.tone({ freq: 140, to: 70, dur: 0.45, vol: 0.12, type: 'sawtooth', lp: 500 });
        audio.sparkle(0.12);
        const at = elf.object.position.clone().setY(ELF_BURP_SPOT.pos[1] + 0.25);
        for (const c of [0xff7aa8, 0xffd34d, 0x7cc8ff, 0x8fe08a, 0xc79bff]) this.d.fx.burst(at, c, 10);
        this.belly = 0;
        await this.talk(after.slice(1));
        cookie.removeFromParent();
        break;
      }
      case 'sock_hat': {
        await this.talk(after.slice(0, 1));
        // Baxter trots up wearing the sixth sock like a hat
        const b = this.d.baxter;
        this.hat = this.asset?.scene.getObjectByName('sock_2') ? makeProp(this.asset, 'sock_2') : sock(SOCK_COLORS[5]);
        const head = b.actor.model.getObjectByName('socket_head');
        if (head) {
          this.hat.scale.setScalar(1.3 * ownScale(head));
          this.hat.rotation.set(-0.3, 0, 0.3);
          this.hat.position.set(0, 0, 0);
          head.add(this.hat);
        }
        void b.celebrate();
        await this.talk(after.slice(1));
        break;
      }
      case 'lick': {
        // Baxter trots to Djadju's hand, sniffs and licks; Djadju giggles in his sleep
        const b = this.d.baxter, dj = f?.actorOf('djadju');
        if (dj) {
          b.follow = false;
          const fw = new THREE.Vector3(Math.sin(dj.yaw), 0, Math.cos(dj.yaw));
          const to = this.d.world.nearestFree(dj.object.position.x + fw.x * 0.5, dj.object.position.z + fw.z * 0.5);
          await Promise.race([b.actor.moveTo(to.x, to.z, 2.4, this.d.world), this.wait(3)]);
          b.actor.stop();
          b.actor.faceToward(dj.object.position.x, dj.object.position.z, 1, 100);
          await Promise.race([b.actor.playOnce('sniff'), this.wait(2)]);
          for (const [i, fq] of [760, 920, 840, 1000].entries()) audio.tone({ freq: fq, to: fq * 1.18, dur: 0.07, vol: 0.09, type: 'triangle', when: i * 0.09 });
          this.d.fx.burst(dj.object.position.clone().setY(1.0), 0xff9ec4, 14);
          void b.actor.playOnce('jump');
          b.follow = true;
        }
        await this.talk(after);
        break;
      }
      case 'wake': {
        // the smell reaches him: Djadju jumps up at once
        this.steam = false;
        this.snoring = false;
        this.sleepZ = [];
        f?.questPose('djadju', { ...DJADJU_UP });
        void f?.playOnce('djadju', 'cheer');
        this.d.fx.confettiAt(new THREE.Vector3(DJADJU_UP.x, 1.4, DJADJU_UP.z), 60);
        audio.boing(0.8);
        await this.talk(after);
        break;
      }
      case 'party': await this.party(after); break;
      case 'shoes_on': {
        // Babcia puts her new shoes on (at her feet) and is very happy; Baxter hides under the coffee table
        const b = f?.actorOf('babcia');
        if (b) {
          const o = this.prop('shoes_new');
          const fw = new THREE.Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
          o.position.set(b.object.position.x + fw.x * 0.12, 0.005, b.object.position.z + fw.z * 0.12);
          o.rotation.y = b.yaw;
          o.name = 'shoes_new';
          this.d.scene.add(o);
          this.newShoes = o;
          d_burst(this.d.fx, o.position.clone().setY(0.15));
          // she laughs (the pack's unused 'laugh' clip; a cheer if it is not there)
          void addPackClips(b, ['laugh']).then((n) => void f?.playOnce('babcia', n.includes('laugh') ? 'laugh' : 'cheer'));
        }
        await this.talk(after.slice(0, 1));
        this.hiding = true;
        this.placeDog();
        await this.talk(after.slice(1));
        break;
      }
      default:
        await this.talk(after);
    }
  }

  /** Mom comes in: a blink, and everyone pops up in the living room with party hats; confetti; Mom jumps for joy. */
  private async party(after: Line[]) {
    const d = this.d, f = d.family;
    await this.talk(TEXT.surprise.party.call);
    if (!this.live) return;
    const p = d.player;
    p.locked = true;
    await this.anim(0.35, (k) => d.hud.setFade(k));
    const ids: FamilyId[] = [];
    if (f) {
      f.stopWalk('mom');
      f.questPose('mom', { ...PARTY_MOM });
      for (const [id, at] of Object.entries(PARTY_SPOTS) as [FamilyId, { x: number; z: number }][]) {
        const a = f.actorOf(id);
        if (!a) continue;
        f.stopWalk(id);
        f.questPose(id, { x: at.x, z: at.z, yaw: Math.atan2(PARTY_MOM.x - at.x, PARTY_MOM.z - at.z), clip: 'idle' });
        ids.push(id);
      }
      // the hats go on at full size (their scale is worked out from the head's), then everyone hides to pop up
      for (const id of ['mom', ...ids] as FamilyId[]) this.hatOn(f.actorOf(id));
      for (const id of ids) f.actorOf(id)!.object.scale.setScalar(0.01);
    }
    this.hatOn(p.actor);
    const her = d.world.nearestFree(PARTY_HER.x, PARTY_HER.z);
    p.place(her.x, her.z, Math.atan2(PARTY_MOM.x - her.x, PARTY_MOM.z - her.z));
    d.baxter.place(her.x + 0.6, her.z + 0.2);
    await this.wait(0.15);
    this.strip(TEXT.surprise.party.during, '🎉');
    await this.anim(0.35, (k) => d.hud.setFade(1 - k));
    // everyone pops up, one after the other
    for (const id of ids) {
      const a = f!.actorOf(id)!;
      audio.pop(1.0 + Math.random() * 0.5, 0.2);
      audio.boing(0.5);
      void this.anim(0.4, (k) => a.object.scale.setScalar(Math.max(0.01, 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2))));
      d.fx.burst(a.object.position.clone().setY(1.2), 0xfff2a8, 14);
      await this.wait(0.18);
    }
    await this.wait(0.3);
    d.fx.confettiAt(new THREE.Vector3(PARTY_MOM.x, 1.6, PARTY_MOM.z - 0.6), 160);
    audio.jingle();
    p.locked = false;
    await this.talk(after.slice(0, 1));
    // Mom's happy jump
    const mom = f?.actorOf('mom');
    if (mom) {
      await addPackClips(mom, ['jump']);
      if (mom.has('jump')) void mom.playOnce('jump');
      d.fx.confettiAt(mom.object.position.clone().setY(1.5), 90);
      audio.whee();
    }
    await this.talk(after.slice(1));
  }

  /** A party hat on someone's head. */
  private hatOn(a: Actor | null) {
    const head = a?.model.getObjectByName('socket_head');
    if (!head) return;
    const h = this.prop('party_hat');
    head.updateWorldMatrix(true, false);
    const k = Math.max(0.01, head.getWorldScale(new THREE.Vector3()).x);
    h.scale.setScalar(0.9 / k);
    h.position.set(0, 0.06 / k, 0);
    h.rotation.z = -0.15;
    head.add(h);
    this.hats.push(h);
  }

  // ------------------------------------------------------------------ the quest's world (made from the save, so a reload looks the same)
  private activeDef() {
    const a = save.quests.active;
    return a ? questById(a.id) : null;
  }

  /** Set up what the quest at this step needs in the house (idempotent; also after a reload). */
  private setWorld(def: QuestDef, step: number) {
    const key = `${def.id}:${step}`;
    if (key === this.worldKey) return;
    this.worldKey = key;
    const f = this.d.family;
    if (def.id === 'cookies') {
      // Dad's plate is empty (crumbs on it) until he has his cookie; Gumdrop is round and asleep until found
      if (step <= 3 && !this.plate) {
        const house = this.d.house.getObjectByName('cookie_plate');
        const q = this.prop('cookie_plate');
        const at = house ? house.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(-1, 0.395, -3.3);
        q.position.copy(at);
        for (let i = 0; i < 4; i++) {
          const c = this.prop('crumb');
          c.position.set(Math.cos(i * 1.9) * 0.05, 0.02, Math.sin(i * 1.9) * 0.05);
          q.add(c);
        }
        if (house) house.visible = false;
        this.d.scene.add(q);
        this.plate = { quest: q, house: house ?? null };
      }
      if (step <= 3) this.belly = 1;   // back to normal at the burp
      if (step <= 1 && !this.sleepZ.includes(this.elfHead)) this.sleepZ.push(this.elfHead);
    }
    if (def.id === 'socks' && step === 0 && !this.finds.length) this.hideSocks();
    if (def.id === 'shoe') {
      // Babcia waits in the living room the whole quest; Baxter sits still until he hides at the end
      f?.questPose('babcia', { ...BABCIA_SHOE });
      this.guilty = step <= 4;
      if (step <= 1) this.showBin();
      this.stink = step <= 1;
    }
    if (def.id === 'gi') this.showGi();
    // the opening pierogi quest: the plate she carries to Djadju steams
    if (def.id === 'pierogi') this.steam = step === 1;
    if (def.id === 'snore') {
      if (step <= 3) {
        f?.questPose('djadju', { ...DJADJU_CHAIR });
        if (step === 0) f?.questGo('dad', { ...DAD_KITCHEN });
        else f?.questPose('dad', { ...DAD_KITCHEN });
        this.snoring = true;
        const head = () => f?.headOf('djadju') ?? null;
        if (!this.sleepZ.length) this.sleepZ.push(head);
      }
      this.steam = step === 3;
    }
    if (def.id === 'art') {
      // Lilah proud by her scribbled wall with a marker; the scribbles until scrubbed; Baxter striped until his bath
      // (at the start she finishes telling, then runs over to show it)
      if (step === 0) f?.questGo('lilah', { ...LILAH_ART });
      else f?.questPose('lilah', { ...LILAH_ART });
      this.holdMarker(true);
      if (step === 0 && !this.scribble) {
        this.scribble = scribbleLayer();
        this.d.scene.add(this.scribble.mesh);
      } else if (step > 0 && this.scribble) {
        this.scribble.mesh.removeFromParent();
        this.scribble.dispose();
        this.scribble = null;
      }
      if (step <= 1) this.rainbow = Math.max(this.rainbow, step === 1 && this.rainbow > 0 ? this.rainbow : 1);
      if (step >= 3) this.showFrame();
    }
    if (def.id === 'surprise') {
      // Mom out in the garden until the party; on the coffee table the present (from the shop), then the cake
      if (step === 0) f?.questGo('mom', { ...MOM_YARD });
      else if (step <= 3) f?.questPose('mom', { ...MOM_YARD });
      const put = (name: string, at: [number, number, number]) => {
        if (this.table.some((o) => o.name === name)) return;
        const o = this.prop(name);
        o.position.set(...at);
        o.rotation.y = 0.3;
        this.d.scene.add(o);
        this.table.push(o);
        for (const n of ['cookie_plate', 'cocoa_mug']) {
          const h = this.d.house.getObjectByName(n);
          if (h?.visible) { h.visible = false; this.hidden.push(h); }
        }
      };
      if (step >= 1) put('present', COFFEE_TABLE.present);
      if (step >= 2) put('cake', COFFEE_TABLE.cake);
      if (step >= 2) this.layBalloons();
    }
    this.q2.setWorld(def, step);
  }

  /** Take every quest thing out of the house (the quest is over, or the scene goes). */
  private clearWorld() {
    this.worldKey = '';
    this.clearCrumbs();
    for (const f of this.finds) f.o.removeFromParent();
    this.finds = [];
    if (this.plate) {
      this.plate.quest.removeFromParent();
      if (this.plate.house) this.plate.house.visible = true;
      this.plate = null;
    }
    this.belly = 0;
    this.sleepZ = [];
    this.snoring = false;
    this.steam = false;
    this.setCarry(null);
    const f = this.d.family;
    f?.questPose('djadju', null);
    f?.questPose('dad', null);
    // the art quest (the framed drawing stays: it is hers now)
    if (this.scribble) { this.scribble.mesh.removeFromParent(); this.scribble.dispose(); this.scribble = null; }
    this.rainbow = 0;
    this.setRainbow(0);
    this.holdMarker(false);
    // the surprise
    for (const b of this.balloons) b.o.removeFromParent();
    this.balloons = [];
    for (const r of this.rings) { r.removeFromParent(); r.geometry.dispose(); (r.material as THREE.Material).dispose(); }
    this.rings = [];
    for (const o of this.table) o.removeFromParent();
    this.table = [];
    for (const h of this.hidden) h.visible = true;
    this.hidden = [];
    for (const h of this.hats) h.removeFromParent();
    this.hats = [];
    this.alarm = null;
    this.alarmBtn = null;
    this.distracted.clear();
    // the shoe quest
    for (const o of [this.babciaShoe, this.bin, this.newShoes, this.cheer]) o?.removeFromParent();
    for (const fl of this.flies) fl.o.removeFromParent();
    this.babciaShoe = this.bin = this.binLid = this.newShoes = this.cheer = null;
    this.flies = [];
    this.stink = false;
    this.reacted.clear();
    if (this.guilty || this.hiding) { this.d.baxter.follow = true; this.d.baxter.actor.rest = 'idle'; this.d.baxter.actor.play('idle'); }
    this.guilty = this.hiding = false;
    this.dogKey = '';
    this.clearGi();
    for (const id of ['mom', 'lilah', 'babcia'] as FamilyId[]) { f?.stopWalk(id); f?.questPose(id, null); }
    this.q2.clear();
  }

  private hideSocks() {
    const got = save.quests.active?.got ?? [];
    const f = this.d.family;
    SOCK_SPOTS.forEach((s, i) => {
      // quest_props.glb's sock_0..4 when the file has them, else the code stand-in
      const o = this.asset?.scene.getObjectByName(`sock_${i}`) ? makeProp(this.asset, `sock_${i}`) : sock(SOCK_COLORS[i]);
      o.name = `sock_${i}`;
      let on: FamilyId | null = null;
      const head = s.on ? f?.actorOf(s.on)?.model.getObjectByName('socket_head') : null;
      if (head) {
        // hanging over one ear
        on = s.on!;
        this.onHead(o, head);
      } else {
        const at = s.on ? (this.d.data.spawns.dog_bed ? [this.d.data.spawns.dog_bed[0], 0.12, this.d.data.spawns.dog_bed[2]] : s.at!) : s.at!;
        o.position.set(at[0], at[1], at[2]);
        if (s.rot) o.rotation.set(...s.rot);
        o.scale.setScalar(1.35);
        this.d.scene.add(o);
      }
      // walking into it counts within reach: a sock up on the tree or the fridge counts from the nearest floor
      const w = o.getWorldPosition(new THREE.Vector3()), fl = this.d.world.nearestFree(w.x, w.z);
      const reach = on ? 1.6 : Math.max(SOCK_REACH, Math.hypot(fl.x - w.x, fl.z - w.z) + 0.45);
      const item: Find = { id: s.id, o, got: got.includes(s.id), on, reach, tw: i * 0.37 };
      if (item.got) o.removeFromParent();
      this.finds.push(item);
    });
    // her model may still be loading: try her head again when she is there
    if (!f?.actorOf(HEAD_SOCK)) void this.until(() => !!f?.actorOf(HEAD_SOCK)).then(() => this.reseatHeadSock());
  }

  private reseatHeadSock() {
    const fi = this.finds.find((x) => x.id === 'head');
    const head = this.d.family?.actorOf(HEAD_SOCK)?.model.getObjectByName('socket_head');
    if (!fi || fi.got || !head) return;
    this.onHead(fi.o, head);
    fi.on = HEAD_SOCK;
  }

  /** A sock draped over one ear (sizes in metres whatever the bone's scale). */
  private onHead(o: THREE.Object3D, head: THREE.Object3D) {
    // across the top of the head (the hat socket), the foot flopping down over one ear: seen from above too
    const k = Math.max(0.01, head.getWorldScale(new THREE.Vector3()).x);
    o.scale.setScalar(1.35 / k);
    o.position.set(-0.07 / k, 0.0, 0);
    o.rotation.set(0.15, 0, -1.35);
    head.add(o);
  }

  /** She holds a prop (null: empty hands). Both-arms things use her `carry` clip. */
  setCarry(name: string | null) {
    const a = this.d.player.actor;
    if (this.carried && this.carried.name === name) return;
    this.carried?.removeFromParent();
    this.carried = null;
    a.carry = null;
    if (!name) return;
    const o = this.prop(name);
    o.name = name;
    if (name === 'cookie') {
      const hand = a.model.getObjectByName('socket_hand_R');
      if (hand) { o.scale.setScalar(1.3 * ownScale(hand)); hand.add(o); }
      else { o.position.set(0.18, 0.62, 0.22); a.object.add(o); }
    } else if (name === 'shoe_stinky') {
      // the stinky shoe at arm's length (`carry_far`: arms straight out, leaning back, face turned away); it sits
      // between her two hands every frame (updateShoe), the usual both-arms carry until the clip is in
      o.position.set(0, 0.6, 0.24);
      a.object.add(o);
      a.carry = 'carry';
      void addPackClips(a, ['carry', 'carry_far']).then((n) => { if (this.carried === o && n.includes('carry_far')) a.carry = 'carry_far'; });
    } else {
      // in both arms in front of her
      o.position.set(0, 0.6, 0.24);
      a.object.add(o);
      a.carry = 'carry';
      void addPackClips(a, ['carry']);
    }
    this.carried = o;
  }

  // ------------------------------------------------------------------ where things are
  place(ref: Ref): Place3 | null {
    const w = this.d.world;
    if ('person' in ref) {
      const who = ref.person;
      if (who === 'gumdrop') {
        const e = this.d.elf.object.position;
        return { at: e.clone().setY(e.y + 0.55), floor: w.nearestFree(e.x, e.z), name: 'gumdrop' };
      }
      if (who === 'baxter') {
        const b = this.d.baxter.pos;
        return { at: b.clone().setY(0.9), floor: { x: b.x, z: b.z }, name: 'baxter' };
      }
      if (who === 'arianna') {
        // her own tummy gives the snack quest: she is always "near" herself
        const p = this.d.player.pos;
        return { at: p.clone().setY(1.6), floor: { x: p.x, z: p.z }, name: 'arianna' };
      }
      if (!isFamily(who)) return null;
      const a = this.d.family?.actorOf(who);
      const head = this.d.family?.headOf(who);
      if (!a || !head) return null;
      return { at: head.setY(head.y + 0.35), floor: { x: a.object.position.x, z: a.object.position.z }, name: who };
    }
    if ('station' in ref) {
      const st = this.d.stations.get(ref.station);
      return st ? { at: st.focus.clone().setY(st.focus.y + 0.5), floor: { x: st.entry.pos[0], z: st.entry.pos[1] }, name: `station:${st.id}` } : null;
    }
    // a spot: the art wall (the art quest), a house door by id, or any named thing of the house (house.json nodes)
    if (ref.spot === 'art_wall') return { at: new THREE.Vector3(FRAME_SPOT.x - 0.05, FRAME_SPOT.y + 0.62, FRAME_SPOT.z), floor: FRAME_SPOT.floor, name: 'spot:art_wall' };
    const door = this.d.data.doors?.find((x) => x.id === ref.spot);
    if (door) return { at: new THREE.Vector3(door.pos[0], 1.6, door.pos[1]), floor: w.nearestFree(door.pos[0], door.pos[1]), name: `spot:${ref.spot}` };
    const o = this.d.house.getObjectByName(ref.spot);
    if (!o) return null;
    const box = new THREE.Box3().setFromObject(o);
    const c = box.getCenter(new THREE.Vector3());
    return { at: c.setY(box.max.y + 0.3), floor: w.nearestFree(c.x, c.z), name: `spot:${ref.spot}` };
  }

  near(ref: Ref, r: number) {
    const p = this.place(ref);
    if (!p) return false;
    return Math.hypot(this.d.player.pos.x - p.floor.x, this.d.player.pos.z - p.floor.z) < r;
  }

  toScreen(v: THREE.Vector3) {
    const q = v.clone().project(this.d.camera());
    return { x: ((q.x + 1) / 2) * this.d.stage.width, y: ((1 - q.y) / 2) * this.d.stage.height, behind: q.z > 1 };
  }

  /** The giver's head point (world) for the "!" and the bubbles. */
  headOf(who: Who): THREE.Vector3 | null {
    if (who === 'gumdrop') { const e = this.d.elf.object.position; return new THREE.Vector3(e.x, e.y + 0.4, e.z); }
    if (who === 'baxter') { const b = this.d.baxter.pos; return new THREE.Vector3(b.x, 0.5, b.z); }
    if (who === 'arianna') { const p = this.d.player.pos; return new THREE.Vector3(p.x, 1.25, p.z); }
    return isFamily(who) ? this.d.family?.headOf(who) ?? null : null;
  }

  // ------------------------------------------------------------------ taps
  /** A tap on the 3D view (column px). True when the quests used it. */
  tap(x: number, y: number): boolean {
    if (this.ui.cardOpen) return true;
    // a camera move: a tap anywhere skips it (back to her view)
    if (this.cam.active) { this.cam.skip(); return true; }
    if (this.talking) {
      if (this.talking.t > 0.3) this.talking.res();
      return true;
    }
    const o = this.offering;
    if (o && !o.walking && !this.d.busy() && !this.arriving) {
      const b = this.ui.bangBox();
      const inBang = b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
      if (inBang || this.onPerson(o.def.giver, x, y)) {
        void this.startOffer(o);
        return true;
      }
    }
    // the quest strip is a whistle: Baxter comes running and leads again (docs/QUESTS.md "Baxter the guide" 5)
    const sb = this.ui.strip.hidden ? null : this.stripBoxNow();
    if (sb && this.d.guide && x >= sb.x - 6 && x <= sb.x + sb.w + 6 && y >= sb.y - 8 && y <= sb.y + sb.h + 8) {
      this.d.guide.whistle();
      this.log.push('whistle');
      // and what it is for, once more (the lines went by fast, or she put the phone down for a while)
      const why = whyLine(this.activeDef(), save.quests.active?.step ?? 0);
      if (why && !this.talking) this.say(why[0], why[1], 3);
      return true;
    }
    const act = this.activeDef();
    const a = save.quests.active;
    // the thief step: Gumdrop is small, so his whole 64 px box counts as a tap on him
    if (this.elfWant && !this.d.busy() && this.d.elf.object.visible) {
      const b = this.box(this.d.elf.object);
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        this.d.findElf();
        return true;
      }
    }
    if (this.q2.tap(x, y)) return true;
    if (act && a && act.steps[a.step]?.kind === 'find' && !this.d.busy()) {
      let best: Find | null = null, bd = Infinity;
      for (const f of this.finds) {
        if (f.got) continue;
        const bx = this.box(f.o);
        if (x < bx.x || x > bx.x + bx.w || y < bx.y || y > bx.y + bx.h) continue;
        const dd = Math.hypot(x - (bx.x + bx.w / 2), y - (bx.y + bx.h / 2));
        if (dd < bd) { bd = dd; best = f; }
      }
      if (best) { void this.collect(best); return true; }
    }
    return this.shelf.tap(x, y, this.d.camera(), this.d.stage.width, this.d.stage.height);
  }

  /** The strip's box in column px (null: hidden). */
  private stripBoxNow() {
    const r = this.ui.strip.getBoundingClientRect(), c = this.d.stage.container.getBoundingClientRect();
    return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: Math.max(56, r.height) };
  }

  /**
   * Baxter's help card (src/game/quests/help.ts): what is next in the quest, in a few words with its picture, or
   * null when no quest is on or offered. `canShow`: there is somewhere he can lead to.
   */
  helpNext(): { icon: string; text: string; canShow: boolean } | null {
    const words = (t: string) => t.split(/\s+/).filter(Boolean);
    const short = (t: string) => { const w = words(t); return w.length <= 3 ? `Next: ${t}` : w.slice(0, 5).join(' '); };
    const o = this.offering;
    if (o && !save.quests.active) {
      const who = String(o.def.giver);
      const name = who.charAt(0).toUpperCase() + who.slice(1);
      return { icon: '❗', text: o.def.giverAt ? `Go see ${name}!` : `Talk to ${name}!`, canShow: true };
    }
    const st = this.alarm ?? this.stripText;
    if (!save.quests.active || !st) return null;
    return { icon: st.icon || '⭐', text: short(st.text.replace(/[.!]+$/, '')), canShow: !!this.guide };
  }

  /** Is (x, y) on Baxter's face pointer at the screen edge (a tap there is a tap on him)? */
  pointerHit(x: number, y: number) {
    const p = this.ui.pointerAt();
    return !!p && Math.hypot(x - p.x, y - p.y) < 44;
  }

  /** Is (x, y) on a person's figure on screen? */
  private onPerson(who: Who, x: number, y: number) {
    const a = isFamily(who) ? this.d.family?.actorOf(who) : null;
    if (!a) return false;
    const b = this.box(a.object);
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  /** A thing's touch box on screen: its projected box grown to at least 64 px round its middle. */
  box(o: THREE.Object3D, name = o.name) {
    const bb = new THREE.Box3().setFromObject(o);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const s = this.toScreen(this.v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z));
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(64, x1 - x0), h = Math.max(64, y1 - y0);
    return { x: cx - w / 2, y: cy - h / 2, w, h, name };
  }

  /** "!" tapped: she walks over to the giver (if she is not there yet), then the quest starts. */
  private async startOffer(o: { def: QuestDef; res: () => void; walking: boolean }) {
    o.walking = true;
    const p = this.d.player, a = p.actor, w = this.d.world;
    const tgt = this.place({ person: o.def.giver });
    if (tgt && Math.hypot(p.pos.x - tgt.floor.x, p.pos.z - tgt.floor.z) > 2.0) {
      p.scripted = true;
      const goal = w.nearestFree(tgt.floor.x + (p.pos.x - tgt.floor.x) * 0.2, tgt.floor.z + 1.2);
      const route = w.clearLine(p.pos, goal) ? [goal] : [...w.path(p.pos, goal), goal];
      for (const leg of route) {
        if (Math.hypot(p.pos.x - tgt.floor.x, p.pos.z - tgt.floor.z) < 1.5) break;
        await Promise.race([a.moveTo(leg.x, leg.z, p.walkSpeed * 1.3, w), this.wait(4)]);
      }
      a.stop();
      p.scripted = false;
    }
    if (!this.live) return;
    if (tgt) a.yaw = Math.atan2(tgt.floor.x - p.pos.x, tgt.floor.z - p.pos.z);
    audio.sparkle(0.1);
    this.offering = null;
    this.ui.placeBang(null);
    o.res();
  }

  // ------------------------------------------------------------------ the reward
  async reward(def: QuestDef, r: Reward) {
    this.guide = null;
    this.button = null;
    const d = this.d;
    await this.idle();
    const p = d.player;
    d.fx.confettiAt(p.pos.clone().setY(1.3), 120);
    audio.jingle();
    setTimeout(() => audio.sparkle(0.14), 400);
    void p.actor.playOnce('cheer');
    const card = this.ui.showCard({ title: def.title, replay: r.replay, stars: r.stars, bubbles: r.bubbles, keepName: r.keepsake ? def.keepName : null, keepIcon: def.keepIcon });
    const W = d.stage.width, play = d.stage.playRect();
    for (let i = 0; i < Math.min(5, r.stars); i++) d.hud.flyStar(W / 2 - 40 + i * 20, play.y + 150, 0.3 + i * 0.2);
    const counts = () => { if (this.live) d.hud.setCounts({ stars: totalStars(), squishies: save.squishies, day: save.day }); };
    setTimeout(counts, 1400);
    await card;
    this.framing = null;
    counts();
    if (r.keepsake && this.shelf.ok) await this.flyKeepsake(r.keepsake);
    this.clearWorld();
    this.showFrame();
    if (!save.quests.active) propsNeeded(false, d.scene);
    // Baxter sniffs out the next one; nothing left today: he flops into his bed (free play)
    const g = d.guide;
    if (g && this.live) {
      await g.sniff();
      if (this.live && !save.quests.active && !quests.offered()) {
        const bed = d.data.spawns.dog_bed;
        this.bedDay = save.day;
        g.rest(bed ? { x: bed[0], z: bed[2], yaw: bed[3] } : null);
      }
    }
  }

  /** The give / card picture: the camera looks between her and the person, a bit north. */
  private updateFraming() {
    const f = this.d.family;
    if (!f) return;
    const fr = this.framing;
    const a = fr ? f.actorOf(fr.who) : null;
    if (!fr || !a) { f.look = null; if (fr) this.framing = null; return; }
    const her = this.d.player.pos, him = a.object.position;
    f.look = { x: (her.x + him.x) / 2, z: Math.min(her.z, him.z) - GIVE_LOOK_NORTH };
  }

  /** The keepsake flies from her to its cubby and pops in. */
  private async flyKeepsake(id: string) {
    const to = this.shelf.slotOf(id);
    if (!to) return;
    const o = makeProp(this.asset, id, true);
    o.scale.setScalar(2);
    const from = this.d.player.pos.clone().setY(1.5);
    this.d.scene.add(o);
    const dur = Math.min(2.2, 0.8 + from.distanceTo(to) / 8);
    await this.anim(dur, (k) => {
      o.position.lerpVectors(from, to, k).setY(o.position.y + Math.sin(Math.PI * k) * 1.2);
      o.rotation.y = k * Math.PI * 4;
      o.scale.setScalar(2 - k * 0.75);
      if (Math.random() < 0.3) this.d.fx.burst(o.position.clone(), 0xfff2a8, 2);
    });
    o.removeFromParent();
    this.shelf.add(id, this.asset, true);
    this.d.fx.burst(to.clone().setY(to.y + 0.1), 0xfff2a8, 20);
    audio.ding(1.4);
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    if (!this.live) return;
    this.t += dt;
    const d = this.d;
    if (this.talking) this.talking.t += dt;
    this.updateFraming();
    for (const w of this.waits.slice()) if (w.test()) { this.waits.splice(this.waits.indexOf(w), 1); w.res(); }

    // walk-into finds
    const act = this.activeDef(), a = save.quests.active;
    const step = act && a ? act.steps[a.step] : null;
    if (step?.kind === 'find' && !d.busy()) {
      const p = d.player.pos;
      for (const f of this.finds) {
        if (f.got) continue;
        const w = this.findPos(f);
        if (Math.hypot(w.x - p.x, w.z - p.z) < f.reach) void this.collect(f);
        // a twinkle now and then, so a sock in a busy spot catches the eye
        f.tw -= dt;
        if (f.tw <= 0) { f.tw = 1.8; d.fx.burst(w.clone().setY(w.y + 0.08), 0xfff2a8, 4); }
      }
    }
    // a loaded save: the quest's world (the active step's) as soon as it is known
    if (act && a && this.assetDone) this.setWorld(act, a.step);
    // people a quest needs who are not in the house: they come over now (no waiting for the next day)
    if (!this.arriving && d.family && !d.hud.titleOpen) {
      const need = quests.castToday().filter((w): w is FamilyId => (w === 'djadju' || w === 'babcia') && !d.family!.members.some((m) => m.id === w));
      if (need.length) void this.arrive(need);
    }
    // the art quest: Baxter's stripes come off in the bath (the water takes the colours)
    if (act?.id === 'art' && a) {
      const bathing = d.stations.run?.st.id === 'bath';
      if (a.step <= 1) this.rainbow = bathing ? Math.max(0.15, this.rainbow - dt / 7) : this.rainbow > 0 ? this.rainbow : 1;
      else this.rainbow = Math.max(0, this.rainbow - dt * 2);
      if (this.scribble) this.scribble.mesh.visible = (d.stations.run?.st.id as string | undefined) !== 'scrub';
      this.holdMarker(true);
    } else if (this.rainbow > 0) this.rainbow = Math.max(0, this.rainbow - dt * 2);
    if (this.rainbow > 0 || this.rainbowMats.length) this.setRainbow(this.rainbow);
    // the surprise: Mom gets curious a few seconds into the cake step (and again when a balloon is up)
    if (act?.id === 'surprise' && step?.id === 'cake' && !this.distracted.has('cake') && !this.alarm && !d.busy() && !this.talking && this.t - this.stepT > 3) void this.distract();
    this.updateBalloons();
    if (this.propsFor && d.family?.actorOf(this.propsFor)) { this.propsFor = null; void this.ready(); }
    this.updateShoe(dt);
    this.updateGi(dt);
    this.q2.update(dt);

    this.updateCrumbs(dt);
    this.updateFx(dt);
    this.stowCarry();
    this.shelf.update(dt);
    this.updateUi(dt);
    this.steerGuide();
  }

  /**
   * Tell Baxter the guide where the way goes now (docs/QUESTS.md "Baxter the guide"): the giver with the "!", the
   * step's target, or the door when the step is out of the house. A quest that uses Baxter himself holds him.
   */
  /** The day Baxter last went to bed on his own (nothing left to do). */
  private bedDay = -1;

  private steerGuide() {
    const g = this.d.guide;
    if (!g) return;
    const d = this.d;
    g.hold(this.hiding || !!this.chase || (this.guilty && this.dogKey === 'guilty') || this.dogWalk || this.q2.holdsDog());
    let target: { x: number; z: number; name: string } | null = null;
    let door: { x: number; z: number; icon: string } | null = null;
    const o = this.offering;
    if (o && !save.quests.active) {
      if (!this.arriving && (!isFamily(o.def.giver) || d.family?.shownNow(o.def.giver))) {
        const p = this.place({ person: o.def.giver });
        if (p) target = { x: p.floor.x, z: p.floor.z, name: o.def.giver };
      }
    } else if (this.guide && !this.ui.cardOpen) {
      const t = this.guide();
      if (t?.name.startsWith('door:')) {
        const a = save.quests.active, def = a ? questById(a.id) : null, step = def && a ? def.steps[a.step] : null;
        const where = step?.where ?? quests.offered()?.def.giverAt ?? 'town';
        door = { x: t.floor.x, z: t.floor.z, icon: where === 'shoe_store' ? '👟' : PLACE_ICON[where] ?? '🚗' };
      } else if (t) target = { x: t.floor.x, z: t.floor.z, name: t.name };
    }
    g.setTarget(target);
    g.setDoor(door);
    // nothing left to do today (no quest on, none offered): he goes to his bed, once a day
    if (!target && !door && !o && !save.quests.active && !quests.offered() && !this.lineBusy() && this.bedDay !== save.day && !g.resting) {
      this.bedDay = save.day;
      const bed = d.data.spawns.dog_bed;
      g.rest(bed ? { x: bed[0], z: bed[2], yaw: bed[3] } : null);
    }
  }

  /** A line waits for a tap, the card is open or the grandparents are coming in (Baxter's guide waits). */
  lineBusy() {
    return !!this.talking || this.ui.cardOpen || this.arriving;
  }

  /** A quest line or the reward card is up right now (the home offers no button meanwhile: a tap meant for the line
   *  must not start a High five under it). The grandparents' walk-in is not counted: Good night and the rest stay. */
  lineUp() {
    return !!this.talking || this.ui.cardOpen;
  }

  /** A tap in the thumb zone: it only moves a line on (or closes nothing else). */
  tapLine() {
    if (this.cam.active) { this.cam.skip(); return true; }
    if (this.talking && this.talking.t > 0.3) { this.talking.res(); return true; }
    return false;
  }

  /**
   * Gumdrop's round tummy (cookie quest): a ball of his red suit on his front, between the spine and the chest
   * bones, so it sits right in any hiding pose. Big enough to read at play size.
   */
  private updateTummy() {
    const d = this.d, e = d.elf.object;
    const spine = d.elf.model.getObjectByName('spine'), chest = d.elf.model.getObjectByName('chest');
    const on = this.belly > 0 && !!spine && !!chest && e.visible;
    if (!on) { if (this.tummy) this.tummy.visible = false; return; }
    if (!this.tummy) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xd8333b, roughness: 0.65 }));
      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.1, 8, 32).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a2a26, roughness: 0.6 }));
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.12), new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.4 }));
      buckle.position.set(0, 0, 0.98);
      m.add(belt, buckle);
      m.name = 'quest_tummy';
      m.castShadow = true;
      this.tummy = m;
      this.d.scene.add(m);
      this.tummyR = Math.max(0.03, d.elf.measureHeight() * 0.13);
    }
    const t = this.tummy;
    const s = spine!.getWorldPosition(this.v), c = chest!.getWorldPosition(new THREE.Vector3());
    const up = c.clone().sub(s);
    const len = up.length() || 1;
    up.divideScalar(len);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(e.getWorldQuaternion(new THREE.Quaternion()));
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    const r = this.tummyR;
    t.position.copy(s).lerp(c, 0.35).addScaledVector(fwd, r * 0.55);
    t.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd));
    // a little breathing in his sleep
    const k = 1 + Math.sin(this.t * 2.2) * 0.04;
    t.scale.set(r * k, r * 0.92, r * k);
    t.visible = true;
  }

  private updateFx(dt: number) {
    this.updateTummy();
    // Zzz from sleepers (and the snore: a sound and the room's things shaking a little)
    if (this.sleepZ.length) {
      this.snoreT -= dt;
      if (this.snoreT <= 0) {
        this.snoreT = 1.3;
        // the Zzz themselves are big DOM letters beside the head (placeZzz); a small one drifts up from a little sleeper
        for (const f of this.sleepZ) {
          const h = f();
          if (h && !this.snoring) this.puff(this.zMat, h.clone().add(new THREE.Vector3(0.08, 0.05, 0)), new THREE.Vector3(0.3, 0.16, 0.12), 0.16);
        }
        if (this.snoring) this.snore();
      }
    }
    // the pierogi smell: wavy lines rising off the plate she carries
    if (this.steam && this.carried && Math.random() < dt * 4) {
      const p = this.carried.getWorldPosition(new THREE.Vector3());
      this.puff(this.smellMat, p.setY(p.y + 0.15), new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.4, 0), 0.24);
    }
    for (const q of this.puffs) {
      q.age += dt;
      q.s.position.addScaledVector(q.v, dt);
      const k = q.age / q.life;
      q.s.scale.setScalar(q.size * Math.min(1, q.age * 5) * (1 + k * 0.5));
      q.s.material.opacity = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
    }
    for (const q of this.puffs.filter((x) => x.age >= x.life)) { q.s.removeFromParent(); q.s.material.dispose(); }
    this.puffs = this.puffs.filter((x) => x.age < x.life);
    // the arrow bounces over the thing to go to (not while Baxter's way shows: then its beacon is the one mark)
    const g = this.arrow;
    // (and not while the Baxter-face pointer at the edge shows the way: one sign at a time)
    const show = this.guideOn() && !this.d.guide?.showing && !this.ui.pointerAt();
    const tgt = show ? this.guide!() : null;
    g.visible = !!tgt;
    if (tgt) {
      g.position.copy(tgt.at).setY(tgt.at.y + 0.12 + Math.abs(Math.sin(this.t * 4)) * 0.18);
      g.rotation.y += dt * 2.5;
    }
  }

  /**
   * The stink belongs to the stinky thing (the director: a face-sized cloud sat on her head): small wisps rise
   * from just above it and drift away from her, each at most about the thing's own size, gone within a second.
   */
  private wisp(from: THREE.Object3D, dt: number, rate: number) {
    if (Math.random() >= dt * rate) return;
    const p = from.getWorldPosition(new THREE.Vector3());
    const her = this.d.player.pos;
    const away = new THREE.Vector3(p.x - her.x, 0, p.z - her.z);
    if (away.lengthSq() > 1e-4) away.normalize().multiplyScalar(0.12);
    this.puff(this.stinkMat, p.setY(p.y + 0.08), new THREE.Vector3(away.x + (Math.random() - 0.5) * 0.06, 0.2, away.z + (Math.random() - 0.5) * 0.06), 0.12, 1.1);
  }

  /** A station task that is not the quest's own is running: the carried thing and its smell are put away. */
  private putAway() {
    const r = this.d.stations.run;
    return !!r && !this.d.stations.questOn.has(r.st.id);
  }

  /** While a task runs (putAway) the carried thing is hidden and her arms are free; back as it was after. */
  private stowCarry() {
    const away = this.putAway();
    const a = this.d.player.actor;
    if (away && this.carried && !this.stowed) {
      this.stowed = { o: this.carried, carry: a.carry, visible: this.carried.visible };
      this.carried.visible = false;
      a.carry = null;
    } else if (this.stowed && (!away || this.carried !== this.stowed.o)) {
      if (this.carried === this.stowed.o) { this.carried.visible = this.stowed.visible; a.carry = this.stowed.carry; }
      this.stowed = null;
    } else if (this.stowed && this.carried) this.carried.visible = false;
    for (const q of this.puffs) if (q.fx) q.s.visible = !away;
  }
  private stowed: { o: THREE.Object3D; carry: Actor['carry']; visible: boolean } | null = null;

  puff(mat: THREE.SpriteMaterial, at: THREE.Vector3, v: THREE.Vector3, size: number, life = 1.8) {
    if (this.puffs.length > 40) return;
    const fx = mat === this.stinkMat || mat === this.smellMat;
    if (fx && this.putAway()) return;
    const s = new THREE.Sprite(mat.clone());
    s.userData.noOcclude = true;
    s.renderOrder = 12;
    s.position.copy(at);
    s.scale.setScalar(0.01);
    this.d.scene.add(s);
    this.puffs.push({ s, v, age: 0, life, size, fx });
  }

  /** One snore: a rumble she hears across the house (softer far away) and the living room's things wobble. */
  private snore() {
    const h = this.d.family?.headOf('djadju');
    if (!h) return;
    const dist = Math.hypot(h.x - this.d.player.pos.x, h.z - this.d.player.pos.z);
    const vol = Math.max(0.015, 0.09 * (1 - dist / 12));
    audio.noise({ dur: 0.7, vol, type: 'lowpass', freq: 420, to: 180 });
    audio.tone({ freq: 78, to: 62, dur: 0.7, vol: vol * 0.6, type: 'sawtooth', lp: 380 });
    // the living room's ornaments shake a little on every snore
    for (const n of ['plant_living', 'cookie_plate', 'xmas_tree', 'floor_lamp', 'bauble_1', 'bauble_2', 'bauble_3', 'bauble_4', 'stocking_1', 'stocking_2', 'stocking_3', 'stocking_4', 'wreath_living', 'candle_1', 'candle_2', 'photo_family']) {
      const o = this.d.house.getObjectByName(n);
      if (o && o.visible) this.d.poke(o);
    }
  }

  private guideOn() {
    return !!this.guide && !this.d.busy() && !this.talking && !this.ui.cardOpen && !this.offering;
  }

  private updateUi(_dt: number) {
    const d = this.d, ui = this.ui;
    if (d.hud.titleOpen) { ui.hideAll(); return; }
    const busy = d.busy();
    // the strip (hidden while a station's close-up is on: the station's own label says the same in the top band)
    const st = this.alarm ?? this.stripText;   // "Quick! Distract Mom!" while she is on her way
    ui.setStrip(busy || !st ? null : st.text, st?.icon ?? '', this.alarm ? null : this.count);
    // the family's hello bubbles: below the strip, and held back while a quest line shows
    if (d.family) {
      d.family.topLimit = ui.strip.hidden ? 0 : ui.stripBottom() + 4;
      const line = !!(this.talking || this.quip);
      if (line && !d.family.quiet) d.family.hush();
      d.family.quiet = line || !!this.alarm;
    }
    // the "!" over the giver
    const o = this.offering;
    let bang: { x: number; y: number } | null = null;
    if (o && !busy && !o.walking && !this.arriving && (!isFamily(o.def.giver) || d.family?.shownNow(o.def.giver))) {
      const h = this.headOf(o.def.giver);
      if (h) {
        const s = this.toScreen(h.setY(h.y + 0.12));
        const play = d.stage.playRect();
        // a head just above the play rect (a tall grown-up near the top) still gets its "!" at the top edge
        if (!s.behind && s.x > 24 && s.x < d.stage.width - 24 && s.y > play.y - 90 && s.y < play.y + play.h) bang = { x: Math.max(40, Math.min(d.stage.width - 40, s.x + 44)), y: Math.max(play.y + 78, Math.min(play.y + play.h - 4, s.y + 34)) };   // (78: the bounce lifts it 12 px) beside the head: a hello bubble above it never covers the "!"
      }
    }
    ui.placeBang(bang);
    // a speech bubble over whoever talks
    if (this.quip) {
      this.quip.t -= _dt;
      // it goes by itself after a moment, or as soon as she walks on (about 1.5 m)
      const q = this.quipFrom, p = d.player.pos;
      const walked = !!q && Math.hypot(p.x - q.x, p.z - q.z) > 1.5;
      if ((this.quip.t <= 0 || walked) && !this.talking) { this.quip = null; this.quipFrom = null; ui.hideSay(); }
    }
    const who = this.talking?.who ?? this.quip?.who ?? null;
    if (who) {
      const h = this.headOf(who);
      const s = h ? this.toScreen(h.setY(h.y + 0.08)) : null;
      const on = s && !s.behind && s.x > 10 && s.x < d.stage.width - 10 && s.y > d.stage.playRect().y && s.y < d.stage.height;
      ui.placeSay(on ? s : null);
    }
    // the way pointer: off the screen or round a corner, a big arrow shows which way
    // (a Baxter-face pointer is only for when he is NOT in the picture: off screen or more than 6 m away)
    // (and never while Baxter's way shows on the floor: one guide, never two)
    ui.placePointer(this.guideOn() && !this.d.guide?.showing && !this.baxterInSight() ? this.pointerFor() : null);
    this.placeZzz(busy);
  }

  /** The big Zzz beside a sleeper's head (inside the play rect, under the strip), while someone sleeps on screen. */
  private placeZzz(busy: boolean) {
    const f = this.sleepZ.length ? this.sleepZ[0] : null;
    const h = f && !busy && !this.ui.cardOpen ? f() : null;
    const z = this.zzz;
    if (!h) { z.hidden = true; return; }
    const s = this.toScreen(h);
    const st = this.d.stage, play = st.playRect();
    const top = this.ui.stripBottom() + 6;
    const w = 104, hh = 92;
    if (s.behind || s.x < -40 || s.x > st.width + 40 || s.y < play.y - 160 || s.y > play.y + play.h) { z.hidden = true; return; }
    // beside the head (to the right, or the left near the right edge), never above the strip or off the column
    let x = s.x + 26;
    if (x + w > st.width - 6) x = s.x - 26 - w;
    x = Math.max(6, Math.min(st.width - 6 - w, x));
    const y = Math.max(top, Math.min(play.y + play.h - hh - 4, s.y - hh * 0.75));
    z.hidden = false;
    z.classList.toggle('loud', this.snoring);
    z.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  /** The grandparents come over now: the doorbell, they walk in from the front door, one line. */
  private async arrive(ids: FamilyId[]) {
    const d = this.d, f = d.family;
    if (!f || this.arriving) return;
    this.arriving = true;
    try {
      await this.until(() => !d.busy() && !this.ui.cardOpen);
      if (!this.live) return;
      // ding-dong
      audio.tone({ freq: 784, to: 780, dur: 0.5, vol: 0.12, type: 'triangle' });
      audio.tone({ freq: 622, to: 620, dur: 0.7, vol: 0.12, type: 'triangle', when: 0.45 });
      this.log.push('doorbell');
      const door = d.data.doors?.find((x) => x.id === 'front');
      const at = door ? { x: door.pos[0], z: door.pos[1] - 0.55 } : { x: -2.8, z: 4.9 };
      const walk = f.arrive(ids, at);
      await Promise.race([this.until(() => ids.some((id) => f.shownNow(id))), this.wait(12)]);
      if (!this.live) return;
      this.say('arianna', UI.arrived, 3);
      await Promise.race([walk, this.wait(14)]);
    } finally {
      this.arriving = false;
    }
  }

  /** Where the way pointer goes: toward the next corner of the path (a door), at the screen edge if that is off screen. */
  /** Is Baxter himself in the picture (on screen, in the play rect) and within 6 m of her? Then no pointer to him. */
  private baxterInSight() {
    const d = this.d, b = d.baxter.pos, p = d.player.pos;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 6) return false;
    const s = this.toScreen(new THREE.Vector3(b.x, 0.4, b.z)), play = d.stage.playRect();
    return !s.behind && s.x > 0 && s.x < d.stage.width && s.y > play.y && s.y < play.y + play.h;
  }

  private pointerFor(): { x: number; y: number; angle: number } | null {
    const tgt = this.guide?.();
    if (!tgt) return null;
    const d = this.d, w = d.world, p = d.player.pos;
    const st = d.stage, play = st.playRect();
    const top = this.ui.stripBottom() + 36, bottom = play.y + play.h - 36, left = 36, right = st.width - 36;
    const aim = this.toScreen(tgt.at);
    const inView = !aim.behind && aim.x > left && aim.x < right && aim.y > top && aim.y < bottom;
    const dist = Math.hypot(tgt.floor.x - p.x, tgt.floor.z - p.z);
    const clear = dist < 1.5 || w.clearLine(p, tgt.floor);
    if (inView && clear) return null;   // the arrow over it is enough
    // the next corner of the way there (through the doorways)
    let way = tgt.floor;
    if (!clear) {
      // the path is worked out a few times a second, not every frame
      const key = `${tgt.floor.x.toFixed(1)},${tgt.floor.z.toFixed(1)}`;
      const c = this.pathCache;
      if (!c || c.key !== key || this.t - c.t > 0.3) {
        const path = w.path(p, tgt.floor);
        this.pathCache = { key, t: this.t, way: path.find((q) => Math.hypot(q.x - p.x, q.z - p.z) > 0.5) ?? tgt.floor };
      }
      way = this.pathCache!.way;
    }
    this.wayPoint = way;
    const her = this.toScreen(new THREE.Vector3(p.x, 0.6, p.z));
    const to = this.toScreen(new THREE.Vector3(way.x, 0.6, way.z));
    let dx = to.x - her.x, dy = to.y - her.y;
    if (to.behind) { dx = -dx; dy = -dy; }
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const onScreen = !to.behind && to.x > left && to.x < right && to.y > top && to.y < bottom;
    let r = onScreen ? Math.min(110, Math.max(70, len - 30)) : Infinity;
    // to the edge of the play rect (under the strip) along that line
    const lim = (lo: number, hi: number, u: number, c: number) => (u > 1e-6 ? (hi - c) / u : u < -1e-6 ? (lo - c) / u : Infinity);
    r = Math.min(r, lim(left, right, ux, her.x), lim(top, bottom, uy, her.y));
    const x = Math.max(left, Math.min(right, her.x + ux * r)), y = Math.max(top, Math.min(bottom, her.y + uy * r));
    return { x, y, angle: Math.atan2(uy, ux) };
  }

  private wayPoint: { x: number; z: number } | null = null;
  private pathCache: { key: string; t: number; way: { x: number; z: number } } | null = null;

  private makeArrow() {
    const g = new THREE.Group();
    g.name = 'quest_arrow';
    const m = new THREE.MeshBasicMaterial({ color: 0xff6fa0, depthTest: false, transparent: true, toneMapped: false });
    const rim = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, toneMapped: false, side: THREE.BackSide });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 20).rotateX(Math.PI).translate(0, 0.11, 0), m);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 14).translate(0, 0.31, 0), m);
    const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.27, 20).rotateX(Math.PI).translate(0, 0.115, 0), rim);
    const shaft2 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 14).translate(0, 0.31, 0), rim);
    for (const x of [cone2, shaft2]) { x.renderOrder = 30; x.userData.noOcclude = true; }
    for (const x of [cone, shaft]) { x.renderOrder = 31; x.userData.noOcclude = true; }
    g.add(cone2, shaft2, cone, shaft);
    g.visible = false;
    return g;
  }

  // ------------------------------------------------------------------ tests
  describe() {
    const d = this.d, cam = d.camera();
    const tgt = this.guideOn() ? this.guide!() : null;
    const arrow = tgt && this.arrow.visible ? this.toScreen(this.arrow.position) : null;
    const act = this.activeDef(), a = save.quests.active;
    const step = act && a ? act.steps[a.step] : null;
    return {
      strip: this.ui.stripText,
      stripBox: this.ui.strip.hidden ? null : (() => { const r = this.ui.strip.getBoundingClientRect(), c = d.stage.container.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; })(),
      bang: this.ui.bangBox(),
      baxterInSight: this.baxterInSight(),
      offering: this.offering ? this.offering.def.id : null,
      say: this.ui.say.hidden ? null : { who: this.ui.sayWho, text: this.ui.sayText, quip: this.ui.sayQuip, box: this.ui.sayBox() },
      talking: !!this.talking,
      said: this.said.slice(-30),
      guide: tgt ? { name: tgt.name, at: { x: tgt.at.x, y: tgt.at.y, z: tgt.at.z }, floor: tgt.floor, screen: this.toScreen(tgt.at) } : null,
      arrow: arrow ? { x: arrow.x, y: arrow.y } : null,
      pointer: this.ui.pointerAt(),
      way: this.ui.pointerAt() ? this.wayPoint : null,
      button: this.questButton(),
      station: step?.kind === 'station' ? step.station : null,
      finds: this.finds.map((f) => ({ id: f.id, got: f.got, on: f.on, box: f.got ? null : this.box(f.o, f.id), at: f.got ? null : (() => { const w = this.findPos(f); return { x: w.x, y: w.y, z: w.z }; })() })),
      crumbs: { total: this.crumbs.length, eaten: this.crumbs.filter((c) => c.eaten > 0).length, end: this.crumbEnd ? { x: this.crumbEnd.x, z: this.crumbEnd.z } : null, pts: this.crumbs.filter((_, i) => i % 4 === 0).map((c) => ({ x: c.p.x, z: c.p.z })) },
      elfBox: this.d.elf.object.visible ? this.box(this.d.elf.object, 'gumdrop') : null,
      card: this.ui.cardOpen ? this.ui.card.textContent?.replace(/\s+/g, ' ').trim() ?? '' : null,
      cardBox: this.ui.cardOpen ? (() => { const r = this.ui.card.getBoundingClientRect(), c = d.stage.container.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; })() : null,
      carry: this.carried?.name ?? null,
      clip: d.player.actor.current,
      belly: this.belly,
      snoring: this.snoring,
      shelf: this.shelf.describe(cam, d.stage.width, d.stage.height),
      props: this.asset ? 'quest_props.glb' : 'stand-ins',
      zzz: this.zzz.hidden ? null : (() => { const r = this.zzz.getBoundingClientRect(), c = d.stage.container.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; })(),
      arriving: this.arriving,
      alarm: this.alarm?.text ?? null,
      events: this.log.slice(-20),
      rainbow: Math.round(this.rainbow * 100) / 100,
      scribble: this.scribble ? { clean: this.scribble.clean, visible: this.scribble.mesh.visible } : null,
      framed: this.framed ? (() => { const w = this.framed.getWorldPosition(new THREE.Vector3()); return { x: w.x, y: w.y, z: w.z, box: this.box(this.framed, 'frame') }; })() : null,
      marker: !!this.marker,
      balloons: this.balloons.map((b) => ({ i: b.i, state: b.state, at: { x: b.base.x, y: b.o.position.y, z: b.base.z } })),
      rings: this.rings.filter((r) => r.visible).map((r) => ({ name: r.name, x: r.position.x, z: r.position.z })),
      table: this.table.map((o) => o.name),
      hats: this.hats.length,
      shoe: {
        babcia: !!this.babciaShoe,
        bin: this.bin ? { x: this.bin.position.x, z: this.bin.position.z, lid: this.binLid ? Math.round(this.binLid.rotation.x * 100) / 100 : null, box: this.box(this.bin, 'bin') } : null,
        flies: this.flies.length,
        stink: this.stink,
        reacted: [...this.reacted],
        guilty: this.guilty,
        hiding: this.hiding,
        newShoes: this.newShoes ? (() => { const w = this.newShoes.getWorldPosition(new THREE.Vector3()); return { x: w.x, y: w.y, z: w.z }; })() : null,
        dog: { x: d.baxter.pos.x, z: d.baxter.pos.z, clip: d.baxter.actor.current },
      },
      gi: {
        bag: this.giBag ? this.box(this.giBag, 'gi_bag') : null,
        fly: !!this.giFly,
        washer: this.gi ? { x: this.gi.washer.position.x, z: this.gi.washer.position.z, door: this.gi.door ? +this.gi.door.rotation.y.toFixed(2) : null, box: this.box(this.gi.washer, 'washer') } : null,
        line: this.gi ? { x: this.gi.line.position.x, z: this.gi.line.position.z, hung: this.gi.hung.visible, belt: this.gi.belt.visible, pegs: this.gi.pegs.map((p) => +p.rotation.z.toFixed(2)), box: this.box(this.gi.line, 'line') } : null,
        chase: this.chase ? { ...this.chase, spot: CHASE[Math.min(CHASE.length - 1, this.chase.n)] } : null,
        dog: { x: +d.baxter.pos.x.toFixed(2), z: +d.baxter.pos.z.toFixed(2), clip: d.baxter.actor.current, follow: d.baxter.follow, belt: !!d.baxter.actor.model.getObjectByName('gi_belt') },
      },
      cam: this.cam.describe(),
      q2: this.q2.describe(),
    };
  }

  /** Finish the line on show (a tap anywhere does the same). */
  next() {
    if (this.talking && this.talking.t > 0.3) { this.talking.res(); return true; }
    return false;
  }

  dispose() {
    this.live = false;
    this.waits = [];
    this.cam.stop();
    this.q2.dispose();
    if (this.d.stations.onDone) this.d.stations.onDone = null;
    this.d.player.locked = false;
    this.d.player.actor.carry = null;
    if (this.d.family) { this.d.family.quiet = false; this.d.family.faceHer([]); this.d.family.look = null; }
    this.clearWorld();
    this.hat?.removeFromParent();
    for (const q of this.puffs) { q.s.removeFromParent(); q.s.material.dispose(); }
    this.puffs = [];
    this.arrow.removeFromParent();
    this.arrow.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    if (this.tummy) {
      this.tummy.removeFromParent();
      this.tummy.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
      this.tummy = null;
    }
    this.zMat.dispose(); this.smellMat.dispose(); this.zTex.dispose(); this.smellTex.dispose();
    this.zzz.remove();
    this.d.stations.questOn.clear();
    if (this.framed) { this.framed.removeFromParent(); this.framed = null; }
    this.shelf.group.removeFromParent();
    this.ui.dispose();
  }
}

/** The line that says what a step is for: the last one said on the way into it. */
export function whyLine(def: QuestDef | null | undefined, step: number): Line | null {
  const last = (l: Line[]) => l[l.length - 1];
  if (!def || !def.steps[step]) return null;
  if (def.steps[step].say?.length) return last(def.steps[step].say!);
  for (let i = step - 1; i >= 0; i--) {
    const after = def.steps[i].after;
    if (after?.length) return last(after);
  }
  return def.intro.length ? last(def.intro) : null;
}

/** The strip for the step she is on, for code outside the adapter (tests). */
export function stripNow() {
  const a = save.quests.active;
  const def = a ? questById(a.id) : null;
  const step = def && a ? def.steps[a.step] : null;
  return step ? stripFor(step, 'home').text : null;
}
