// Quests 11 to 20 at home (docs/QUESTS.md "The next ten quests"): Baxter's Bath Escape, The Giant Pancake, Lilah's
// Lost Tooth, Midnight Snack Mission and The Family Photo. HomeQuests (home.ts) runs the quest flow and owns the
// strip, the bubbles, the one action button and the guide; this file is the new quests' own bits in the house: their
// props, Baxter and the family's moves, and their one cinematic beat each with the quest camera kit (camkit.ts).
//
// The father's rules hold for every step: one guide (Baxter, or the arrow when Baxter is the one hiding), the one big
// button does the step when she is near the thing (a ring on it), a joke at every tap, no step waits on her for nothing,
// and a camera move never runs while she steers, gives her back the normal view before she has to do anything, and a
// tap skips it.
import { gaze } from '../follow-through';
import * as THREE from 'three';
import type { QuestPose } from '../family';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import type { Actor } from '../actor';
import { addPackClips, packEvent, packInfo } from '../clip-pack';
import type { FamilyId } from '../family-data';
import { bathExtras } from '../stations/rooms';
import type { ActivityCtx } from '../stations/types';
import type { CamPose, CamRig } from './camkit';
import type { HomeQuests } from './home';
import { quests } from './manager';
import { makeProp } from './props';
import { BATTER_ENTRY, batterStation, GRIDDLE_ENTRY, griddleStation, holdOf, inHand, ownBox, TOWEL_ENTRY, towelStation, type StationHooks } from './stations2';
import { TEXT, type Line } from './text';
import { PlaceHint } from '../../places/tennis/place-hint';
import type { Place3, QuestDef, StepDef } from './types';

const T = TEXT;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ the home's camera rig
/** The house's rooms (x0, z0, x1, z1) and how high its walls are: a camera outside a subject's room stays above them. */
const ROOMS: [number, number, number, number][] = [
  [-8, -6, -3, 0.5], [-3, -6, 3, 0.5], [3, -6, 8, 0.5], [-8, 0.5, -4.8, 6], [-4.8, 0.5, -0.8, 6], [-0.8, 0.5, 3.2, 6], [3.2, 0.5, 8, 6], [8, -6, 13, 6],
];
const WALL_TOP = 2.4;
/** The house's south edge (its walls there are cut low). */
const HOUSE_SOUTH = 6;
/** How far the camera keeps from anyone (heads and hair are wide). */
const CLEAR = 0.7;
const roomOf = (x: number, z: number) => ROOMS.find((r) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) ?? null;

/**
 * The quest camera on the home's follow camera: the normal view is the follow camera's own (basePose), a pose is
 * shown through its `cine`; a camera point is kept out of walls (outside the subject's room it stays above the wall
 * tops, and near a wall inside it, high: the higher the nearer), out of furniture and 0.7 m clear of everyone.
 */
export function homeRig(h: HomeQuests): CamRig {
  return {
    base: () => {
      const f = h.d.follow;
      if (f) return f.basePose();
      const c = h.d.camera() as THREE.PerspectiveCamera;
      return { pos: c.position.clone(), look: c.getWorldDirection(new THREE.Vector3()).add(c.position), fov: c.fov ?? 50, shift: 0 };
    },
    show: (p: CamPose | null) => {
      const f = h.d.follow;
      if (f) f.cine = p ? { pos: p.pos.clone(), look: p.look.clone(), fov: p.fov, shift: p.shift ?? 0 } : null;
    },
    safe: (pos, subject) => {
      const r = roomOf(subject.x, subject.z);
      if (!r || h.q2?.freeCam) return;
      // (the house's south walls are cut low for the play camera: south of a room on that side is open, not a wall)
      const inside = Math.min(pos.x - r[0], r[2] - pos.x, pos.z - r[1], r[3] >= HOUSE_SOUTH ? 99 : r[3] - pos.z);
      const minY = WALL_TOP + 0.4 - Math.max(0, inside) * 1.6;
      if (pos.y < minY) pos.y = minY;
      if (inside > 0 && pos.y < 1.3 && pos.z < HOUSE_SOUTH) {
        const w = h.d.world;
        if (w.overlap(pos.x, pos.z, 0.12) > 0) { const f = w.nearestFree(pos.x, pos.z); pos.x = f.x; pos.z = f.z; }
      }
      for (const p of people(h)) {
        const dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz);
        if (d >= CLEAR || pos.y > p.y + 0.25) continue;
        if (d < 1e-3) pos.x += CLEAR;
        else { pos.x = p.x + (dx / d) * CLEAR; pos.z = p.z + (dz / d) * CLEAR; }
      }
    },
    hud: (hidden) => h.d.stage.container.classList.toggle('q-cine', hidden),
  };
}

/** Everyone's floor point and head height (the camera keeps clear of them). */
function people(h: HomeQuests) {
  const out: THREE.Vector3[] = [];
  const p = h.d.player.pos;
  out.push(V(p.x, 1.25, p.z));
  const b = h.d.baxter.pos;
  out.push(V(b.x, b.y + 0.5, b.z));
  for (const m of h.d.family?.members ?? []) {
    const a = m.actor;
    if (a && a.object.visible) out.push(V(a.object.position.x, a.object.position.y + (a.sidecar.height ?? 1.6), a.object.position.z));
  }
  return out;
}

// ------------------------------------------------------------------ places (all measured in the house, see docs/QUESTS_CODE.md)
/** Baxter's three hiding places, in the order he runs to them. `at`: where he is; `peek`: where she stands to peek. */
const HIDES = [
  // on her bed behind the window curtain, his tail out under it
  { id: 'curtain', at: { x: -5.3, y: 0.47, z: -5.68, yaw: Math.PI }, peek: { x: -5.3, z: -3.75 } },
  // in the laundry basket, Dad's underpants on his head
  { id: 'basket', at: { x: -5.3, y: 0.08, z: 1.05, yaw: 0.5 }, peek: { x: -5.6, z: 1.85 } },
  // in the playroom's teepee: two eyes glowing at the door
  { id: 'tent', at: { x: 2.45, y: 0, z: 1.3, yaw: 0 }, peek: { x: 2.45, z: 2.6 } },
];
const CURTAIN = { x: -5.3, z: -5.42, y0: 0.7, y1: 2.08, w: 1.3 };
const TENT_EYES = { x: 2.45, y: 0.34, z: 1.97, gap: 0.075 };
/** He hops out of the tent this far to one side of the line from her to its door (m): clear of her in the picture. */
const TENT_POP_SIDE = 0.6;
/** What each peek's camera looks at (and how far round from her side it comes, so she stays beside it). */
const SHOT = [
  { v: V(-5.3, 0.75, -5.55), x: -5.3, z: -5.55, turn: 0.25 },
  { v: V(-5.3, 0.5, 1.05), x: -5.3, z: 1.05, turn: -0.2 },
  // (the tent: framed from where she stands, see peek(): he hops out to one side of her, the camera a little to that side)
  { v: V(2.45, 0.45, 1.7), x: 2.45, z: 1.7, turn: 0 },
];
const BATH_STAND = { x: -6.75, z: 1.45 };
const MOM_BATH = { x: -5.55, z: 2.55, yaw: -2.3, clip: 'idle' };
const DAD_BATH = { x: -5.35, z: 1.75, yaw: -1.75, clip: 'idle' };
/** Where Baxter shakes: the middle of the bathroom floor, everyone around him. */
const SHAKE_AT = { x: -6.35, z: 2.35 };
const DOG_RUN = 3.6;

// pancake: the kitchen (rooms), its ceiling, the chairs round the breakfast table (measured, docs/QUESTS_CODE.md)
const KITCHEN = [3, -6, 8, 0.5] as const;
const CEIL_Y = 2.385;
/** Where the pancake sticks: over the floor in front of the stove, between her and Djadju. */
const STUCK = { x: 6.95, z: -4.55 };
/** Where she stands to poke it. */
const POKE_AT = { x: 6.6, z: -4.2 };
const SEAT_Y = 0.47;
const TABLE = { x: 5.45, y: 0.62, z: -2.85 };
const PAN = {
  dj: { x: 7.35, z: -4.45, yaw: -2.2 },
  babcia: { x: 5.0, z: -4.35, yaw: 1.85 },
  mom: { x: 4.1, z: -3.2, yaw: 1.2 },
  lilah: { x: 7.4, z: -3.55, yaw: -2.6 },
  // round the table: Dad on the north chair, her west, Djadju east; the rest stand behind Dad (north): the camera
  // comes from the south, so nobody stands between it and the table
  seat1: { x: 5.45, z: -3.63, yaw: 0 },
  seat2: { x: 4.78, z: -2.46, yaw: Math.PI / 2 },
  seat3: { x: 6.12, z: -2.46, yaw: -Math.PI / 2 },
  momT: { x: 4.55, z: -3.85, yaw: 0.5 },
  babT: { x: 6.35, z: -3.85, yaw: -0.5 },
  lilahT: { x: 6.85, z: -3.2, yaw: -1.0 },
};

interface Wear { o: THREE.Object3D }

// ------------------------------------------------------------------ 13. tooth
/** Lilah in the day (the living room, south of the sofa), asleep on her playroom beanbag, and up in the morning. */
const TOOTH = {
  lilah: { x: 0.9, z: -0.75, yaw: -2.5 },
  bean: { x: 0.14, z: 4.99, yaw: 0.35, seat: 0.37 },
  // (north of where Arianna stands: she faces her and the camera both; south of her, all we saw was her back)
  wake: { x: 0.45, z: 3.35, yaw: 0.25 },
};
/** The apple with the tooth in it (the bite toward her, on the near side of the breakfast table) and Baxter's bowl. */
const APPLE = { x: 5.45, y: 0.62, z: -2.42 };
const BOWL = { x: 7.45, z: -1.1 };
/** Her pillow beside the beanbag (code-made: Lilah has no bed), and the top of it. */
const PILLOW = { x: 0.72, z: 4.8, top: 0.16 };
/** Where she puts the box under the pillow and then watches the fairy from. */
const WATCH = { x: PILLOW.x + 0.19, z: PILLOW.z - 0.52 };
/** The fairy shot (from the south-west, low, the open side of the house): its line, and where he lands. */
const FAIRY_DIR = V(-0.35, 0, 0.94).normalize();
const FAIRY_LAND = { x: PILLOW.x + 0.15, z: PILLOW.z + 0.32 };
/** The `point` clip's arm is 49 degrees right of the way she faces: she turns this much left of the thing. */
const POINT_TURN = THREE.MathUtils.degToRad(49);
const SNEAK_SPEED = 0.7;
/**
 * Night in the house (quests 13 and 19 share it): a soft blue over a room that still reads on a phone. The light
 * keeps most of the day's strength (`hi`, `si` are factors on the day's own), only its colour goes moon-blue.
 */
const NIGHT = { hemi: 0x8c9ef0, ground: 0x5e5a96, hi: 0.85, sun: 0x9fb4ff, si: 0.45, bg: 0x3b4a7c };

// ------------------------------------------------------------------ 19. snack
/** Djadju asleep in the armchair; the others out of sight (garage, hall, bathroom) until they tiptoe in. */
const SNACK_AWAY = {
  djadju: { x: 1.54, z: -2.28, yaw: -0.436, clip: 'sit', seat: 0.45, asleep: true },
  dad: { x: 4.65, z: 3.4, yaw: 0, clip: 'idle' },
  mom: { x: -2.2, z: 3.6, yaw: 0, clip: 'idle' },
  babcia: { x: -6.0, z: 4.6, yaw: 0, clip: 'idle' },
  lilah: { x: 0.14, z: 4.99, yaw: 0.35, clip: 'sit', seat: 0.37, asleep: true },
};
/** The fridge (its freezer on top; the model is one piece: the open door and the light are code). */
const FRIDGE = { x: 3.5, z: -5.17, hingeX: 3.87, y0: 1.05, y1: 1.84, w: 0.72 };
/** Everyone on the kitchen floor in a ring in front of the fridge (she sits with her back to it, facing the camera). */
const RING_C = { x: 4.2, z: -3.85 };
const RING: Record<'arianna' | 'dad' | 'mom' | 'babcia' | 'djadju', { x: number; z: number }> = {
  // (round the tub, open to the freezer-side camera (north-east, over the counter): the grandparents across, Dad
  // and Mom at the sides, she at the near corner with her back to it; no two sitting bodies touch from there or
  // from the play camera)
  arianna: { x: 4.5, z: -4.72 }, dad: { x: 3.7, z: -3.95 }, mom: { x: 4.72, z: -3.85 }, babcia: { x: 3.75, z: -3.05 }, djadju: { x: 4.62, z: -3.02 },
};
/** The ring shot: the camera high over the counter by the fridge, looking down the kitchen at their faces. */
// (from the north, a little east: the open freezer door stands west of the line to Dad, not in it)
const RING_CAM = { at: V(4.2, 0.35, -3.75), dir: V(0.25, 0, -1).normalize() };
/** Baxter sits by her in the ring (out of the tub). */
const DOG_RING = { x: 5.1, z: -4.55 };
/** Where each one pops up round her at the freezer (all apart, as the play camera sees them). */
// (she opens it from a step back; they pop up between her and the fridge and beside it, facing her and so the
// play camera: none stands south of her, where the camera saw only backs)
const POP = { dad: { x: FRIDGE.hingeX + 0.4, z: FRIDGE.z + 0.6 }, mom: { x: 4.65, z: -4.25 }, babcia: { x: 3.3, z: -3.85 }, djadju: { x: 4.3, z: -3.45 } };
const FREEZER_SPOT = { x: FRIDGE.x + 0.2, z: FRIDGE.z + 1.4 };
// (they look at the tub, turned a little to the freezer side: the ring shot sees their faces)
const ringYaw = (p: { x: number; z: number }) => Math.atan2(RING_C.x - p.x, RING_C.z - 0.5 - p.z);
const SNORE = { loud: 2.6, quiet: 1.6 };
/** The open freezer's glow (candela). */
const COLD_LIGHT = 3;

// ------------------------------------------------------------------ 20. photo
/** Where each one is busy before the photo (Djadju asleep in the armchair, Dad reading at the table, Babcia at the
 * stove, Baxter chasing his tail in the playroom, Lilah in the tent), in the order she gathers them. */
const BUSY: { id: 'djadju' | 'dad' | 'babcia' | 'baxter' | 'lilah'; x: number; z: number; yaw: number; clip: string; seat?: number; asleep?: boolean; stand: { x: number; z: number } }[] = [
  { id: 'djadju', x: 1.54, z: -2.28, yaw: -0.436, clip: 'sit', seat: 0.45, asleep: true, stand: { x: 1.2, z: -1.5 } },
  { id: 'dad', x: 5.45, z: -3.63, yaw: 0, clip: 'read_sit', seat: 0.47, stand: { x: 5.45, z: -2.0 } },
  { id: 'babcia', x: 6.7, z: -4.85, yaw: Math.PI, clip: 'stir', stand: { x: 6.5, z: -4.0 } },
  { id: 'baxter', x: 0.9, z: 3.3, yaw: 0, clip: 'chase_tail', stand: { x: 0.9, z: 4.0 } },
  { id: 'lilah', x: 2.45, z: 1.25, yaw: 0, clip: 'idle', stand: { x: 2.45, z: 2.45 } },
];
/** The photo on the sofa (it faces north, to the TV): three on it, two standing behind, Lilah and Baxter in front. */
const SOFA = { x: -0.77, z: -2.15 };
const PHOTO = {
  mom: { x: -1.4, z: -2.15, yaw: Math.PI, sit: true },
  dad: { x: -0.14, z: -2.15, yaw: Math.PI, sit: true },
  babcia: { x: -1.2, z: -1.2, yaw: Math.PI, sit: false },
  djadju: { x: -0.34, z: -1.2, yaw: Math.PI, sit: false },
  // (standing in the narrow gap between the sofa and the coffee table: the tripod's picture is narrow)
  lilah: { x: -1.2, z: -2.62, yaw: Math.PI, sit: false },
};
const DOG_PHOTO = { x: -0.38, z: -2.66 };
/** The middle of the coffee table (between the sofa and the TV; its top is about 0.4 m up). */
const COFFEE = { x: -0.82, z: -3.3 };
/** The tripod, off to one side north of the sofa (the camera moves stand in its line of sight), and its lens. */
const TRIPOD = { x: 0.3, z: -4.35, lensY: 1.12 };
/** The family photo on the living room's north wall, above the TV (the wreath over the fireplace hid it there). */
const WALL_PHOTO = { x: -1.33, y: 1.66, z: -5.89 };   // (the wall's face is at z -5.925)
const PHOTO_KEY = 'lt-photo';

export class HomeQuests2 {
  /** The quest moves Baxter itself (the guide is held; he does not follow her). */
  private dogCtl = false;
  /** Baxter in her arms (bathrun). */
  private carrying = false;
  private things: THREE.Object3D[] = [];
  private worn: Wear[] = [];
  private sub: (() => THREE.Vector3) | null = null;
  private puffK = 0;
  private puffNow = 0;
  private dogScale: THREE.Vector3 | null = null;
  private drips = false;
  private dripT = 0;
  private saluted = new Set<string>();
  private salute: { id: FamilyId; at: { x: number; z: number } }[] = [];
  private hide: { curtain: THREE.Object3D[]; eyes: THREE.Object3D[]; undies: THREE.Object3D | null; basket: THREE.Object3D | null; t: number } = { curtain: [], eyes: [], undies: null, basket: null, t: 0 };
  readonly log: string[] = [];
  /** A beat that plays by itself is on (no buttons meanwhile; HomeQuests.quiet). */
  beat = false;
  private hooks: StationHooks;
  /** She sits on a chair (pancake, the table): where she gets up to. */
  private seated: { x: number; z: number } | null = null;
  /** The pancake in the air or on the ceiling (pancake). */
  private cake: THREE.Object3D | null = null;
  /** Things of the house or the family the quest hid for a moment (Dad's book at the table). */
  private unhide: THREE.Object3D[] = [];
  /** A twinkle on the thing to find (tooth): a few sparkles now and then. */
  private twinkle: THREE.Vector3 | null = null;
  private twinkleT = 0;
  /** The day's light, kept while a quest makes it night (tooth). */
  private day: { hemi: number; ground: number; hi: number; sun: number; si: number; bg: THREE.Color | null } | null = null;
  /** Gumdrop as the elf hunt left him (the tooth fairy borrows him). */
  /** A shot whose camera places are known clear (the rig skips its wall rule). */
  freeCam = false;
  private elfBack: { pos: THREE.Vector3; yaw: number; rest: string } | null = null;
  private wings: THREE.Object3D | null = null;
  private wingS = 1;

  constructor(private h: HomeQuests) {
    this.hooks = {
      prop: (n) => this.prop(n),
      puff: (k) => { this.puffK = Math.max(this.puffK, k); },
      event: (name, n) => this.stationEvent(name, n),
      launch: (from) => this.launch(from),
    };
    bathExtras.bathrun = (c) => this.bathLook(c);
  }

  private get d() {
    return this.h.d;
  }

  prop(name: string) {
    return makeProp(this.h.asset, name);
  }

  private put(o: THREE.Object3D) {
    this.d.scene.add(o);
    this.things.push(o);
    return o;
  }

  // ------------------------------------------------------------------ host hooks
  static readonly CUSTOMS = new Set([
    'bath_hide', 'bath_carry', 'bath_shake',
    'pan_stuck', 'pan_poke', 'pan_eat',
    'tooth_find', 'tooth_box', 'tooth_sneak', 'tooth_fairy',
    'snack_sneak', 'snack_freezer', 'snack_share',
    'photo_gather', 'photo_sofa', 'photo_cheese',
    'show_pick',
  ]);

  /** The quests built here. */
  static readonly MINE = new Set(['bathrun', 'pancake', 'tooth', 'snack', 'photo', 'showtell']);

  has(name: string) {
    return HomeQuests2.CUSTOMS.has(name);
  }

  /** Run a custom step; it calls done itself. */
  async run(def: QuestDef, step: StepDef, index: number) {
    this.log.push(`${def.id}:${step.id}`);
    switch (step.custom) {
      case 'bath_hide': await this.bathHide(def, index); break;
      case 'bath_carry': await this.bathCarry(def, index); break;
      case 'bath_shake': await this.bathShake(def, index); break;
      case 'pan_stuck': await this.panStuck(def, index); break;
      case 'pan_poke': await this.panPoke(def, index); break;
      case 'pan_eat': await this.panEat(def, index); break;
      case 'tooth_find': await this.toothFind(def, index); break;
      case 'tooth_box': await this.toothBox(def, index); break;
      case 'tooth_sneak': await this.toothSneak(def, index); break;
      case 'tooth_fairy': await this.toothFairy(def, index); break;
      case 'snack_sneak': await this.snackSneak(def, index); break;
      case 'snack_freezer': await this.snackFreezer(def, index); break;
      case 'snack_share': await this.snackShare(def, index); break;
      case 'photo_gather': await this.photoGather(def, index); break;
      case 'photo_sofa': await this.photoSofa(def, index); break;
      case 'photo_cheese': await this.photoCheese(def, index); break;
      case 'show_pick': await this.showPick(def, index); break;
      default: this.h.done(def, index);
    }
  }

  /** The joke after an act / give step of these quests (none use the host's own); false: not ours. */
  async after(_name: string, _after: Line[]) {
    return false;
  }

  /** Quest-only stations (stations2.ts): registered the first time their quest is on (the props file is in then). */
  private station(id: 'towel' | 'batter' | 'griddle') {
    const s = this.d.stations;
    if (!s.get(id)) {
      if (id === 'towel') s.addQuest(towelStation(this.hooks), TOWEL_ENTRY);
      if (id === 'batter') s.addQuest(batterStation(this.hooks), BATTER_ENTRY);
      if (id === 'griddle') s.addQuest(griddleStation(this.hooks), GRIDDLE_ENTRY);
    }
    const root = this.d.scene.getObjectByName(`ph_${id}`);
    if (root) root.visible = true;
  }

  setWorld(def: QuestDef, step: number) {
    if (def.id === 'bathrun') this.bathWorld(step);
    if (def.id === 'pancake') this.panWorld(step);
    if (def.id === 'tooth') this.toothWorld(step);
    if (def.id === 'snack') this.snackWorld(step);
    if (def.id === 'photo') this.photoWorld(step);
  }

  /** Everything of these quests out of the house (the quest is over, or the scene goes). */
  clear() {
    this.pickPanel?.remove();
    this.pickPanel = null;
    this.pickHint?.dispose();
    this.pickHint = null;
    for (const o of this.things) o.removeFromParent();
    this.things = [];
    for (const w of this.worn) w.o.removeFromParent();
    this.worn = [];
    this.hide = { curtain: [], eyes: [], undies: null, basket: null, t: 0 };
    if (this.dogCtl || this.carrying) this.freeDog();
    this.carrying = false;
    this.puffK = this.puffNow = 0;
    if (this.dogScale) { this.d.baxter.actor.object.scale.copy(this.dogScale); this.dogScale = null; }
    this.drips = false;
    this.saluted.clear();
    this.salute = [];
    this.sub = null;
    this.beat = false;
    this.h.cam.release();
    const f = this.d.family;
    for (const id of ['mom', 'dad', 'lilah', 'djadju', 'babcia'] as FamilyId[]) { f?.stopWalk(id); f?.questPose(id, null); }
    for (const id of ['towel', 'batter', 'griddle']) { const r = this.d.scene.getObjectByName(`ph_${id}`); if (r) r.visible = false; }
    const a = this.d.player.actor;
    if (a.carry === 'sneak') { a.carry = null; a.carrySpeed = null; }
    for (const o of this.unhide) o.visible = true;
    this.unhide = [];
    if (this.seated) {
      // up from the chair, beside it
      const p = this.d.player, f = this.d.world.nearestFree(this.seated.x, this.seated.z);
      p.pos.set(f.x, 0, f.z);
      p.locked = false;
      p.scripted = false;
      a.play('idle');
      this.seated = null;
    }
    this.cake = null;
    this.freeCam = false;
    this.d.player.maxSpeed = Infinity;
    this.twinkle = null;
    // the prints' pictures (the one on the wall stays)
    for (const rt of this.prints) if (!this.usesTex(rt.texture)) rt.dispose();
    this.prints = this.prints.filter((rt) => this.usesTex(rt.texture));
    this.nightK(0);
    this.day = null;
    this.wings = null;
    if (this.elfBack) {
      const e = this.d.elf;
      e.object.position.copy(this.elfBack.pos);
      e.yaw = this.elfBack.yaw;
      e.rest = this.elfBack.rest;
      e.play(e.rest);
      this.elfBack = null;
    }
  }

  /** Baxter is the quest's (hiding, carried, shaking): the guide lets go of him. */
  holdsDog() {
    return this.dogCtl || this.carrying;
  }

  /** What a camera move looks at (the occluders keep it in plain view). */
  camSubject() {
    return this.h.cam.active && this.sub ? this.sub() : null;
  }

  tap(_x: number, _y: number) {
    return false;
  }

  update(dt: number) {
    const d = this.d, b = d.baxter;
    // show and tell: the pick card follows the layout, its hint runs on game time
    if (this.pickPanel) { this.pickPlace?.(); this.pickHint?.update(dt); }
    if (this.dogCtl || this.carrying) b.follow = false;
    // Baxter in her arms: across her chest, stiff as a plank (his origin is under him at paw height)
    if (this.carrying) {
      if (d.stations.run) this.dropDog();
      else {
        const p = d.player.pos, yaw = d.player.actor.yaw;
        const fw = V(Math.sin(yaw), 0, Math.cos(yaw));
        b.pos.set(p.x + fw.x * 0.3, 0.36, p.z + fw.z * 0.3);
        b.actor.yaw = yaw + Math.PI / 2;
        if (b.actor.current !== 'stiff_carried') b.actor.play('stiff_carried');
      }
    }
    // the hiding places' giveaways: the tail under the curtain wags, the basket wobbles, the eyes blink
    const hd = this.hide;
    hd.t += dt;
    if (hd.basket) hd.basket.rotation.z = Math.sin(hd.t * 9) * 0.06 * (Math.sin(hd.t * 1.3) > 0 ? 1 : 0);
    for (const e of hd.eyes) e.scale.y = Math.sin(hd.t * 1.7) > 0.93 ? 0.15 : 1;
    // the puffball: rounder as the towel rubs (and back after the quest)
    if (this.puffK > 0 || this.puffNow > 0) {
      const o = b.actor.object;
      if (!this.dogScale) this.dogScale = o.scale.clone();
      this.puffNow += (this.puffK - this.puffNow) * Math.min(1, dt * 6);
      const k = this.puffNow, s = this.dogScale;
      o.scale.set(s.x * (1 + 0.45 * k), s.y * (1 + 0.28 * k), s.z * (1 + 0.12 * k));
    }
    // the thing to find twinkles; the fairy's paper wings flap
    if (this.twinkle) {
      this.twinkleT -= dt;
      if (this.twinkleT <= 0) { this.twinkleT = 0.55; d.fx.burst(this.twinkle.clone().add(V((Math.random() - 0.5) * 0.12, Math.random() * 0.1, (Math.random() - 0.5) * 0.12)), 0xfff2a8, 3); }
    }
    if (this.wings) this.wings.scale.x = this.wingS * (0.75 + 0.25 * Math.abs(Math.sin(hd.t * 14)));
    // Dad drips after the shake
    if (this.drips) {
      this.dripT -= dt;
      const a = d.family?.actorOf('dad');
      if (a && this.dripT <= 0) {
        this.dripT = 0.25;
        d.fx.burst(a.object.position.clone().setY(0.9 + Math.random() * 0.5).add(V((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.3)), 0x8fd8ff, 2);
      }
    }
    // the carry: the people on the way salute him as she passes
    if (this.carrying && this.salute.length) {
      const p = d.player.pos;
      for (const s of this.salute) {
        if (this.saluted.has(s.id) || Math.hypot(p.x - s.at.x, p.z - s.at.z) > 1.7) continue;
        this.saluted.add(s.id);
        void d.family?.playOnce(s.id, 'wave');
        this.h.say(s.id, T.bathrun.carry.salute[s.id] ?? 'Bye!', 2.2);
        this.log.push(`salute:${s.id}`);
      }
    }
  }

  stationEvent(name: string, n?: number) {
    this.log.push(`station:${name}${n !== undefined ? ':' + n : ''}`);
    if (name === 'flip') this.h.say('djadju', T.pancake.flip.count[n ?? 0] ?? '', 1.4);
    if (name === 'mixed') this.h.say('djadju', 'Perfect!', 1.4);
    if (name === 'cap') {
      // the station's cap goes with the station: he keeps one of his own until the quest is over
      const cap = this.prop('shower_cap');
      cap.name = 'q_shower_cap';
      this.wearNow(this.d.baxter.actor, cap, 'socket_head', 0.02, 0.9);
      this.worn.push({ o: cap });
    }
  }

  describe() {
    const b = this.d.baxter;
    return {
      dogCtl: this.dogCtl, carrying: this.carrying, puff: Math.round(this.puffNow * 100) / 100,
      dog: { x: +b.pos.x.toFixed(2), y: +b.pos.y.toFixed(2), z: +b.pos.z.toFixed(2), clip: b.actor.current, visible: b.actor.object.visible },
      things: this.things.map((o) => o.name),
      log: this.log.slice(-20),
      pick: this.pickPanel ? [...this.pickPanel.querySelectorAll<HTMLButtonElement>('button')].map((b) => {
        const r = b.getBoundingClientRect(), c = this.d.stage.container.getBoundingClientRect();
        return { id: b.dataset.pick, box: { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height } };
      }) : null,
    };
  }

  dispose() {
    this.clear();
    this.wallPhoto?.removeFromParent();
    this.wallPhoto = null;
    delete bathExtras.bathrun;
  }

  // ------------------------------------------------------------------ shared helpers
  private async press(key: string, label: string, icon: string, where: () => Place3 | null, radius = 1.5, guide = true) {
    const h = this.h;
    h.guide = guide ? where : null;
    await new Promise<void>((res) => {
      h.button = { key, look: { icon, label, kind: 'quest' }, press: res, depth: () => {
        const p = where(), me = this.d.player.pos;
        if (!p) return Infinity;
        // not through a wall: she is in the room of the spot
        const a = roomOf(me.x, me.z), b = roomOf(p.floor.x, p.floor.z);
        if (a && b && a !== b) return Infinity;
        return Math.hypot(me.x - p.floor.x, me.z - p.floor.z) / radius;
      } };
    });
    h.button = null;
    h.guide = null;
  }

  private spot(x: number, z: number, y = 0.9, name = 'spot'): () => Place3 {
    const f = this.d.world.nearestFree(x, z);
    return () => ({ at: V(x, y, z), floor: f, name: `spot:${name}` });
  }

  /** Wait until she stands still (a beat never starts while she is steering), then hold her. */
  private async still() {
    const h = this.h, p = this.d.player;
    await h.idle();
    let t = 0;
    await h.until(() => { t = p.actor.speed < 0.05 ? t + 1 / 60 : 0; return t > 0.25 || !h.live; });
    p.locked = true;
  }

  private takeDog() {
    const b = this.d.baxter;
    this.dogCtl = true;
    b.follow = false;
  }

  private freeDog() {
    const b = this.d.baxter;
    this.dogCtl = false;
    b.actor.object.visible = true;
    b.actor.stop();
    b.actor.rest = 'idle';
    b.actor.play('idle');
    if (b.pos.y !== 0) b.pos.y = 0;
    b.follow = true;
  }

  /** Baxter runs along the floor to (x, z) (round the walls). */
  private async dash(x: number, z: number, speed = DOG_RUN) {
    const b = this.d.baxter, w = this.d.world;
    b.actor.object.visible = true;
    const goal = w.nearestFree(x, z);
    const route = w.clearLine(b.pos, goal) ? [goal] : [...w.path(b.pos, goal), goal];
    for (const leg of route) {
      if (!this.h.live) break;
      await Promise.race([b.actor.moveTo(leg.x, leg.z, speed, w), this.h.wait(4)]);
    }
    b.actor.stop();
  }

  /** A prop put on a head (socket_head) facing the way the actor faces, then carried by the head. */
  private onHead(a: Actor, o: THREE.Object3D, up = 0, scale = 1) {
    const head = a.model.getObjectByName('socket_head');
    if (!head) return;
    a.object.updateMatrixWorld(true);
    const p = head.getWorldPosition(new THREE.Vector3());
    o.position.set(p.x, p.y + up, p.z);
    o.rotation.set(0, a.yaw, 0);
    o.scale.setScalar(scale);
    this.d.scene.add(o);
    head.attach(o);
    this.worn.push({ o });
  }

  // ================================================================== 11. Baxter's Bath Escape
  private bathWorld(step: number) {
    const d = this.d, f = d.family;
    if (step <= 1 && !this.hide.curtain.length) this.makeHides();
    if (step === 0) {
      this.takeDog();
      const i = save.quests.active?.got.length ?? 0;
      if (i > 0 || this.escaped) this.hideAt(i);
    }
    if (step === 1) this.carry(true);
    if (step === 2) {
      this.carry(!d.stations.run);
      f?.questPose('mom', { ...MOM_BATH });
      f?.questPose('dad', { ...DAD_BATH });
    }
    if (step >= 3) {
      f?.questPose('mom', { ...MOM_BATH });
      f?.questPose('dad', { ...DAD_BATH, clip: step >= 4 ? 'drip_wet' : 'idle' });
      this.drips = step >= 4;
      void addPackClips(f?.actorOf('dad') ?? d.player.actor, ['drip_wet', 'shield_face']);
    }
    if (step === 4) this.station('towel');
  }
  private escaped = false;

  /** The curtain on her bed's window, the underpants, the eyes in the teepee. */
  private makeHides() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xf6a5c0, roughness: 0.85, side: THREE.DoubleSide });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, CURTAIN.w + 0.2, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe0c890 }));
    rod.position.set(CURTAIN.x, CURTAIN.y1 + 0.02, CURTAIN.z);
    rod.name = 'q_curtain_rod';
    this.put(rod);
    for (const side of [-1, 1]) {
      // a wavy panel hanging from the rod (its pivot at the rod's end, so it pulls aside toward it)
      const g = new THREE.PlaneGeometry(CURTAIN.w / 2, CURTAIN.y1 - CURTAIN.y0, 16, 1);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 28) * 0.025);
      g.translate(-side * CURTAIN.w / 4, (CURTAIN.y1 - CURTAIN.y0) / 2, 0);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.position.set(CURTAIN.x + side * CURTAIN.w / 2, CURTAIN.y0, CURTAIN.z);
      m.name = `q_curtain_${side < 0 ? 'l' : 'r'}`;
      m.castShadow = true;
      this.put(m);
      this.hide.curtain.push(m);
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff27a, toneMapped: false });
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8), eyeMat);
      e.position.set(TENT_EYES.x + s * TENT_EYES.gap, TENT_EYES.y, TENT_EYES.z);
      e.name = 'q_tent_eye';
      e.visible = false;
      this.put(e);
      this.hide.eyes.push(e);
    }
    this.hide.basket = this.d.house.getObjectByName('laundry_basket') ?? null;
  }

  /** Baxter sits in hiding place i (2 and past: in the tent, only his eyes). */
  private hideAt(i: number) {
    const b = this.d.baxter, s = HIDES[Math.min(2, i)];
    b.actor.stop();
    b.pos.set(s.at.x, s.at.y, s.at.z);
    b.actor.yaw = s.at.yaw;
    b.actor.rest = i === 0 ? 'idle' : 'sit';
    b.actor.play(b.actor.rest);
    b.actor.object.visible = i < 2;
    for (const e of this.hide.eyes) e.visible = i >= 2;
    if (i >= 1) this.undiesOn();
  }

  private undiesOn() {
    if (this.hide.undies) return;
    const u = this.prop('undies');
    u.name = 'q_undies';
    this.onHead(this.d.baxter.actor, u, -0.02, 0.85);
    this.hide.undies = u;
  }

  private async bathHide(def: QuestDef, index: number) {
    const h = this.h, d = this.d, b = d.baxter;
    this.takeDog();
    const got = () => save.quests.active?.got.length ?? 0;
    // he hears "bath": ears up, a freeze... and he is gone
    if (got() === 0 && !this.escaped) {
      await this.still();
      b.actor.stop();
      b.actor.play('idle');
      audio.tone({ freq: 1200, to: 1500, dur: 0.12, vol: 0.08, type: 'triangle' });
      d.fx.burst(b.pos.clone().setY(0.7), 0xffffff, 12);
      void b.actor.playOnce('jump');
      await h.wait(0.6);
      audio.whee();
      this.escaped = true;
      d.player.locked = false;
      const run = this.dash(HIDES[0].at.x, HIDES[0].at.z + 1.2);
      await h.talk(T.bathrun.escape);
      await run;
      await h.anim(0.4, (k) => b.pos.set(HIDES[0].at.x, HIDES[0].at.y * k + Math.sin(Math.PI * k) * 0.3, HIDES[0].at.z + 1.2 * (1 - k)));
      this.hideAt(0);
    }
    for (let i = got(); i < 3 && h.live; i = got()) {
      h.count = `${i}/3`;
      const s = HIDES[i];
      const where = this.spot(s.peek.x, s.peek.z, i === 0 ? 1.0 : 0.85, `hide_${s.id}`);
      // the giveaway, said once she is close
      let said = false;
      const near = h.until(() => { if (!said && Math.hypot(d.player.pos.x - s.peek.x, d.player.pos.z - s.peek.z) < 2.6) { said = true; h.say('arianna', T.bathrun.find.near[i], 2.5); } return said; });
      void near;
      await this.press(`quest:bathrun:peek${i}`, T.bathrun.find.button, '👀', where, 1.25);
      if (!h.live) return;
      quests.found(s.id);
      h.count = `${i + 1}/3`;
      audio.sparkle(0.1);
      await this.peek(i);
    }
    h.done(def, index);
  }

  /** She peeks: the camera glides in to the hiding place, the joke, and he is off to the next one (the last: caught). */
  private async peek(i: number) {
    const h = this.h, d = this.d, b = d.baxter;
    const p = d.player;
    p.locked = true;
    this.beat = true;
    const s = HIDES[i];
    p.actor.yaw = Math.atan2(s.at.x - p.pos.x, s.at.z - p.pos.z);
    // CAM: a dolly in to the hiding place, from her side and a little round (she stays in the picture, beside it)
    // (over her shoulder: from behind her on the line to the hiding place, a little round; the phone is tall, so she
    // stands in the bottom of the picture and the hiding place above her, never side by side)
    const look = SHOT[i];
    let toHer = V(p.pos.x - look.x, 0, p.pos.z - look.z).normalize().applyAxisAngle(V(0, 1, 0), look.turn * 0.3);   // (a big turn put her out of the tall picture's side)
    let at = look.v.clone();
    // (from behind her all the way: it starts farther out than she stands and stops just behind her back)
    const dh = Math.hypot(p.pos.x - look.v.x, p.pos.z - look.v.z);
    let from = dh + 2.3, to = dh + 1.6, height = 2.0, fov = 56, lookY = look.v.y - 0.15;
    let pop: THREE.Vector3 | null = null;
    if (i === 2) {
      // the tent: he hops out to the freer side of the line from her to the door, 0.6 m off it; the camera stands
      // 1.5 m behind her, a little to his side, looking between them: she on one side of the picture, he on the other
      const door = V(TENT_EYES.x, 0, TENT_EYES.z);
      const f = door.clone().sub(p.pos).setY(0).normalize(), r = V(f.z, 0, -f.x);
      const base = door.clone().addScaledVector(f, -0.15);
      const tries = [1, -1].map((sg) => {
        const want = base.clone().addScaledVector(r, sg * TENT_POP_SIDE), got = d.world.nearestFree(want.x, want.z);
        return { sg, p: V(got.x, 0, got.z), off: Math.hypot(got.x - want.x, got.z - want.z) };
      }).sort((a, b2) => a.off - b2.off);
      const sg = tries[0].sg;
      pop = tries[0].p;
      const cam = p.pos.clone().setY(0).addScaledVector(f, -1.5).addScaledVector(r, sg * 0.2);
      at = p.pos.clone().setY(0.4).addScaledVector(f, 1.2).addScaledVector(r, sg * 0.15);
      toHer = cam.clone().sub(at).setY(0);
      to = toHer.length();
      toHer.normalize();
      from = to + 0.5;
      height = 1.6;
      fov = 60;
      lookY = 0.4;
    }
    const subj = at.clone();
    this.sub = () => subj.clone();
    const shot = h.cam.dolly(subj, { dir: toHer, from, to, height, secs: 1.3, hold: 0.9, fov, lookY });
    await h.wait(0.8);
    if (i === 0) {
      // the curtain flies open: there he is, on her pillow
      audio.tone({ freq: 500, to: 900, dur: 0.25, vol: 0.08, type: 'triangle' });
      const [l, r] = this.hide.curtain;
      await h.anim(0.35, (k) => { l.scale.x = 1 - 0.7 * k; r.scale.x = 1 - 0.7 * k; });
      b.actor.yaw = 0;
      audio.bark();
      void b.actor.playOnce('bark');
      await h.talk(T.bathrun.find.peek[0]);
      await shot;
      // off the bed, and away to the bathroom
      const from = b.pos.clone(), to = d.world.nearestFree(s.at.x + 0.9, s.at.z + 1.4);
      await h.anim(0.45, (k) => b.pos.set(from.x + (to.x - from.x) * k, from.y * (1 - k) + Math.sin(Math.PI * k) * 0.35, from.z + (to.z - from.z) * k));
      b.pos.y = 0;
      void h.anim(0.4, (k) => { l.scale.x = 0.3 + 0.7 * k; r.scale.x = 0.3 + 0.7 * k; });
      p.locked = false;
      await this.dash(HIDES[1].peek.x, HIDES[1].peek.z);
      // into the basket (and Dad's underpants on his head)
      const f2 = b.pos.clone();
      await h.anim(0.4, (k) => b.pos.set(f2.x + (HIDES[1].at.x - f2.x) * k, HIDES[1].at.y * k + Math.sin(Math.PI * k) * 0.45, f2.z + (HIDES[1].at.z - f2.z) * k));
      this.hideAt(1);
      audio.pop(0.8, 0.2);
    } else if (i === 1) {
      // up pops his head, underpants on: the joke; then out of the basket and off to the playroom
      audio.boing(0.8);
      // (a pop up and down, not the jump clip: his back end went through the basket's side)
      const y0 = b.pos.y;
      void h.anim(0.5, (k) => { b.pos.y = y0 + Math.sin(Math.PI * k) * 0.12; });
      await h.talk(T.bathrun.find.peek[1]);
      await shot;
      const from = b.pos.clone(), to = d.world.nearestFree(s.at.x - 0.2, s.at.z + 0.9);
      await h.anim(0.45, (k) => b.pos.set(from.x + (to.x - from.x) * k, from.y * (1 - k) + Math.sin(Math.PI * k) * 0.4, from.z + (to.z - from.z) * k));
      b.pos.y = 0;
      p.locked = false;
      await this.dash(HIDES[2].peek.x, HIDES[2].peek.z);
      this.hideAt(2);
    } else {
      // two eyes in the dark: out he comes, caught
      for (const e of this.hide.eyes) e.visible = false;
      b.pos.set(TENT_EYES.x, 0, TENT_EYES.z + 0.1);
      b.actor.object.visible = true;
      if (pop) b.actor.yaw = Math.atan2(pop.x - b.pos.x, pop.z - b.pos.z);
      void b.actor.playOnce('jump');
      // (a hop out of the door to the side: in the clear beside her, not behind her head)
      const f3 = b.pos.clone(), hop = pop ?? f3;
      await h.anim(0.35, (k) => b.pos.set(f3.x + (hop.x - f3.x) * k, Math.sin(Math.PI * k) * 0.3, f3.z + (hop.z - f3.z) * k));
      b.pos.y = 0;
      b.actor.yaw = Math.atan2(p.pos.x - b.pos.x, p.pos.z - b.pos.z);
      d.fx.burst(b.pos.clone().setY(0.4), 0xfff2a8, 14);
      await h.talk(T.bathrun.find.peek[2]);
      await shot;
      // he comes to her (to be picked up)
      const fw = V(Math.sin(p.actor.yaw), 0, Math.cos(p.actor.yaw));
      await this.dash(p.pos.x + fw.x * 0.55, p.pos.z + fw.z * 0.55, 1.6);
    }
    this.sub = null;
    this.beat = false;
    p.locked = false;
  }

  /** Baxter in her arms (or put down). */
  private carry(on: boolean) {
    const d = this.d, a = d.player.actor;
    if (on === this.carrying) return;
    this.carrying = on;
    if (on) {
      this.takeDog();
      this.undiesOn();
      d.baxter.actor.object.visible = true;
      a.carry = 'carry';
      void addPackClips(a, ['carry']);
    } else {
      a.carry = null;
    }
  }

  /** The station takes him (the bath): out of her arms onto the floor beside her. */
  private dropDog() {
    const d = this.d, b = d.baxter;
    this.carrying = false;
    this.dogCtl = false;
    d.player.actor.carry = null;
    const p = d.player.pos;
    const s = d.world.nearestFree(p.x + 0.4, p.z + 0.4);
    b.pos.set(s.x, 0, s.z);
    b.actor.play('idle');
  }

  private async bathCarry(def: QuestDef, index: number) {
    const h = this.h, d = this.d, f = d.family;
    this.carry(true);
    h.say('arianna', T.bathrun.carry.quip, 2.4);
    // Lilah and Dad stand by the way to the tub (a third and two thirds of the way), to salute him as she passes
    const w = d.world, p = d.player.pos;
    const goal = w.nearestFree(BATH_STAND.x, BATH_STAND.z);
    const path = [{ x: p.x, z: p.z }, ...w.path(p, goal), goal];
    const lens = [0];
    for (let i = 1; i < path.length; i++) lens.push(lens[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
    const at = (u: number) => {
      const L = lens[lens.length - 1] * u;
      let i = 1;
      while (i < lens.length - 1 && lens[i] < L) i++;
      const a = path[i - 1], b = path[i], k = (L - lens[i - 1]) / Math.max(1e-3, lens[i] - lens[i - 1]);
      const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x, z, nx: -(b.z - a.z) / len, nz: (b.x - a.x) / len };
    };
    this.salute = [];
    for (const [id, u] of [['lilah', 0.38], ['dad', 0.7]] as [FamilyId, number][]) {
      if (!f?.actorOf(id)) continue;
      const q = at(u);
      // a side of the way with room to stand
      let spot = { x: q.x + q.nx * 0.85, z: q.z + q.nz * 0.85 };
      if (w.overlap(spot.x, spot.z, 0.3) > 0.02) spot = { x: q.x - q.nx * 0.85, z: q.z - q.nz * 0.85 };
      spot = w.nearestFree(spot.x, spot.z);
      f.questPose(id, { x: spot.x, z: spot.z, yaw: Math.atan2(q.x - spot.x, q.z - spot.z), clip: 'idle' });
      this.salute.push({ id, at: spot });
    }
    h.guide = () => ({ at: V(BATH_STAND.x - 0.6, 1.2, BATH_STAND.z), floor: goal, name: 'station:bath' });
    await h.until(() => !h.live || Math.hypot(d.player.pos.x - goal.x, d.player.pos.z - goal.z) < 1.5);
    h.guide = null;
    f?.questPose('lilah', null);
    h.done(def, index);
  }

  /** The bath: Dad's underpants come off, a bubble beard and a bubble hat while she scrubs, washed off by the rinse. */
  private bathLook(c: ActivityCtx) {
    const dog = c.baxter.actor;
    this.log.push('bath:look');
    const u = this.hide.undies;
    if (u) {
      // they fly off into the basket
      const from = u.getWorldPosition(new THREE.Vector3());
      c.scene.attach(u);
      void c.tween(0.6, (k) => u.position.set(from.x + (-5.3 - from.x) * k, from.y + Math.sin(Math.PI * k) * 0.6 + (0.45 - from.y) * k, from.z + (1.05 - from.z) * k)).then(() => { u.visible = false; });
      this.hide.undies = null;
    }
    const beard = this.prop('bubble_beard'), hat = this.prop('bubble_hat');
    beard.visible = hat.visible = false;
    let scrub = 0, on = 0;
    // (her sponge is out while she scrubs, the sprayer while she rinses: her clip is not a sure sign, the walk
    // controller can hold it a frame)
    const sponge = c.part('sponge'), sprayer = c.part('sprayer');
    c.every((dt) => {
      const clip = c.player.actor.current;
      if (sponge.visible || clip === 'scrub_pet') scrub += dt;
      if (on === 0 && scrub > 0.3) { on = 1; this.log.push('bath:beard'); this.wearNow(dog, beard, 'socket_mouth', 0.02, 1.1); audio.bubbles(3); }
      if (on === 1 && scrub > 0.75) { on = 2; this.log.push('bath:hat'); this.wearNow(dog, hat, 'socket_head', -0.01, 1.2); audio.bubbles(3); }
      if (sprayer.visible || clip === 'rinse_pet') {
        for (const o of [beard, hat]) if (o.visible) o.scale.multiplyScalar(Math.max(0.2, 1 - dt * 0.8));
      }
    });
    c.cleanup(() => { beard.removeFromParent(); hat.removeFromParent(); });
  }

  private wearNow(a: Actor, o: THREE.Object3D, socket: string, up: number, scale: number) {
    const s = a.model.getObjectByName(socket) ?? a.model.getObjectByName('socket_head');
    if (!s) return;
    a.object.updateMatrixWorld(true);
    const p = s.getWorldPosition(new THREE.Vector3());
    o.position.set(p.x, p.y + up, p.z);
    o.rotation.set(0, a.yaw, 0);
    o.scale.setScalar(scale);
    o.visible = true;
    this.d.scene.add(o);
    s.attach(o);
  }

  private async bathShake(def: QuestDef, index: number) {
    const h = this.h, d = this.d, b = d.baxter, f = d.family;
    this.beat = true;
    await this.still();
    this.takeDog();
    // he trots into the middle of the room, everyone round him
    const at = d.world.nearestFree(SHAKE_AT.x, SHAKE_AT.z);
    d.player.locked = false;
    await Promise.race([b.actor.moveTo(at.x, at.z, 1.6, d.world), h.wait(2)]);
    b.actor.stop();
    await this.still();
    const her = d.player.pos;
    b.actor.yaw = Math.atan2(her.x - b.pos.x, her.z - b.pos.z) + 0.9;
    // the shot holds both of them: the middle between her and him
    const both = () => b.pos.clone().add(d.player.pos).multiplyScalar(0.5).setY(0.5);
    this.sub = both;
    for (const id of ['mom', 'dad'] as FamilyId[]) { const a = f?.actorOf(id); if (a) await addPackClips(a, ['shield_face', 'drip_wet']); }
    await addPackClips(d.player.actor, ['shield_face']);
    // CAM: a slow orbit round him; the shake in slow motion
    // (from the open south of the room, Mom and Dad stand east of them: never between)
    const shot = h.cam.orbit(both, { deg: 45, startDeg: -12, dist: 2.5, height: 1.0, lookY: 0.5, secs: 2.4, hold: 0.5, fov: 50 });
    await h.wait(0.5);
    const spray = packEvent('shake_off', 'spray') ?? 0.6;
    void b.actor.playOnce('shake_off');
    audio.splash(0.25, 1.2);
    await h.wait(Math.max(0, spray - 0.25));
    void h.cam.slowmo(0.9, 0.25);
    void d.player.actor.playOnce('shield_face');
    void f?.playOnce('mom', 'shield_face');
    void f?.playOnce('dad', 'shield_face');
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      d.fx.burst(b.pos.clone().add(V(Math.cos(a) * 0.35, 0.3 + Math.random() * 0.15, Math.sin(a) * 0.35)), 0x8fd8ff, 6);
    }
    audio.splash(0.3, 1.6);
    await h.wait(0.6);
    // Dad, dripping
    f?.questPose('dad', { ...DAD_BATH, clip: 'drip_wet' });
    this.drips = true;
    await shot;
    this.sub = null;
    this.beat = false;
    d.player.locked = false;
    this.dogCtl = false;
    b.follow = true;
    h.done(def, index);
  }

  // ================================================================== 12. The Giant Pancake
  private panWorld(step: number) {
    const d = this.d, f = d.family;
    if (step <= 1) this.station(step === 0 ? 'batter' : 'griddle');
    // Djadju by the stove (counting), Babcia beside the counter, Mom out of the cook's way
    const dj = step === 4 ? null : { ...PAN.dj, clip: step === 2 ? 'look_up' : 'idle' };
    if (f) {
      void addPackClips(f.actorOf('djadju') ?? d.player.actor, ['look_up', 'eat_sit']);
      void addPackClips(f.actorOf('babcia') ?? d.player.actor, ['look_up']);
      void addPackClips(f.actorOf('dad') ?? d.player.actor, ['eat_sit']);
    }
    // (the quest starts wherever Djadju told his story: they walk to the kitchen when he has finished it)
    const to = (id: FamilyId, p: QuestPose) => { if (step === 0) f?.questGo(id, p); else f?.questPose(id, p); };
    if (dj) to('djadju', dj);
    if (step < 4) {
      to('babcia', { ...PAN.babcia, clip: step === 2 ? 'look_up' : 'idle' });
      to('mom', { ...PAN.mom, clip: 'idle' });
    }
    if (step === 3) f?.questPose('lilah', { ...PAN.lilah, clip: 'idle' });
    if (step >= 2 && step <= 3) { this.makeCeiling(); if (!this.cake) this.stickCake(); }
    if (step === 4) {
      this.makeCeiling();
      if (!this.worn.some((w) => w.o.name === 'q_beret')) this.beretOn();
      this.setTable();
      f?.questPose('djadju', { ...PAN.seat3, clip: 'sit', seat: SEAT_Y });
      f?.questPose('dad', { ...PAN.seat1, clip: 'sit', seat: SEAT_Y });
      f?.questPose('mom', { ...PAN.momT, clip: 'idle' });
      f?.questPose('babcia', { ...PAN.babT, clip: 'idle' });
      f?.questPose('lilah', { ...PAN.lilahT, clip: 'idle' });
    }
  }

  /** The kitchen's ceiling (the house has none: its walls stop at 2.4 m): seen only from below, by the camera moves. */
  private makeCeiling() {
    if (this.things.some((o) => o.name === 'q_ceiling')) return;
    const [x0, z0, x1, z1] = KITCHEN;
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2);   // facing down: from above it is not drawn
    // (unlit: no light reaches a face that looks down, and a lit one came out brown)
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xf1e6d6, side: THREE.FrontSide }));
    m.position.set((x0 + x1) / 2, CEIL_Y + 0.004, (z0 + z1) / 2);
    m.name = 'q_ceiling';
    this.put(m);
  }

  private stickCake() {
    const c = this.cake ?? this.put(this.prop('pancake'));
    c.name = 'q_ceiling_cake';
    c.position.set(STUCK.x, CEIL_Y, STUCK.z);
    c.rotation.set(Math.PI, 0.4, 0);   // upside down: its base flat on the ceiling
    c.scale.setScalar(1);
    this.cake = c;
  }

  /** The third flip: up it goes, the camera rising with it in slow motion... and it sticks. */
  private launch(from: THREE.Vector3) {
    const h = this.h;
    this.makeCeiling();
    const c = this.put(this.prop('pancake'));
    c.name = 'q_ceiling_cake';
    c.position.copy(from);
    this.cake = c;
    const to = V(STUCK.x, CEIL_Y, STUCK.z);
    const at = () => c.position.clone();
    this.sub = at;
    this.beat = true;
    // CAM: crane up with it (slow motion at the top)
    // (from the kitchen floor south-west of the stove, looking at the stove wall and up to the ceiling)
    const shot = h.cam.crane(at, { dir: V(-0.35, 0, 1), y0: 1.15, y1: 1.75, look0: 1.0, look1: 2.3, dist: 2.4, secs: 1.6, hold: 1.0, fov: 58 });
    void h.cam.slowmo(1.1, 0.3);
    audio.whee();
    void h.anim(1.1, (k) => {
      const e = 1 - (1 - k) * (1 - k);
      c.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e, from.z + (to.z - from.z) * e);
      c.rotation.set(k * Math.PI * 3, 0.4, 0);
      if (k >= 1) {
        c.rotation.set(Math.PI, 0.4, 0);
        c.position.copy(to);
        audio.pop(0.5, 0.3);
        this.d.fx.burst(to.clone().setY(to.y - 0.05), 0xffe1a0, 10);
        c.scale.set(1.15, 1, 1.15);   // a splat
      }
    });
    void shot.then(() => { this.sub = null; this.beat = false; });
  }

  private async panStuck(def: QuestDef, index: number) {
    const h = this.h, d = this.d, f = d.family;
    this.beat = true;
    await this.still();
    if (!this.cake) this.stickCake();
    // everyone looks up
    const names = await addPackClips(d.player.actor, ['look_up']);
    d.player.actor.yaw = Math.atan2(STUCK.x - d.player.pos.x, STUCK.z - d.player.pos.z);
    d.player.scripted = true;   // (her clip is the quest's, not the walk's)
    if (names.includes('look_up')) d.player.actor.play('look_up');
    f?.questPose('djadju', { ...PAN.dj, clip: 'look_up' });
    f?.questPose('babcia', { ...PAN.babcia, clip: 'look_up' });
    f?.questPose('mom', { ...PAN.mom, clip: 'look_up' });
    // CAM: a short crane from her up to it
    this.sub = () => V(STUCK.x, 1.4, STUCK.z);
    await h.cam.crane(() => d.player.pos.clone().lerp(V(STUCK.x, 0, STUCK.z), 0.5).setY(1.2), { y0: 1.0, y1: 1.35, look0: 1.2, look1: 2.2, dist: 2.4, secs: 1.4, hold: 0.8, fov: 58 });
    this.sub = null;
    this.beat = false;
    d.player.scripted = false;
    d.player.locked = false;
    h.done(def, index);
  }

  private async panPoke(def: QuestDef, index: number) {
    const h = this.h, d = this.d, f = d.family, me = d.player;
    if (!this.cake) this.stickCake();
    me.locked = false;
    d.player.actor.play('idle');
    f?.questPose('lilah', { ...PAN.lilah, clip: 'idle' });
    await this.press('quest:pancake:poke', T.pancake.down.button, '🧹', this.spot(POKE_AT.x, POKE_AT.z, 1.6, 'poke'), 1.2);
    if (!h.live) return;
    this.beat = true;
    await this.still();
    // the broom (Babcia's, from the corner) in her right hand, the stick's end in her fist, the straw up
    const a = me.actor;
    const names = await addPackClips(a, ['poke_up']);
    a.yaw = Math.atan2(STUCK.x - me.pos.x, STUCK.z - me.pos.z);
    const broom = this.put(this.prop('broom'));
    broom.name = 'q_broom';
    const hold = holdOf('poke_up');
    const bb = ownBox(broom);
    if (!(hold && names.includes('poke_up') && inHand(a, broom, 'R', hold, V(0, -1, 0), V(0, 0, 1), V(0, bb.max.y - 0.04, 0)))) {
      broom.position.set(me.pos.x, 0.6, me.pos.z);
    }
    d.fx.burst(broom.getWorldPosition(new THREE.Vector3()), 0xffffff, 8);
    audio.pop(1.0);
    me.scripted = true;
    if (names.includes('poke_up')) a.play('poke_up');
    // CAM: one crane from below: up at the pancake as she pokes, then down with it onto Djadju's head (he does not
    // notice); from the south-west, her in front and Djadju behind her
    const cake = this.cake!;
    const from = cake.position.clone();
    this.sub = () => cake.position.clone();
    const shot = h.cam.crane(() => cake.position.clone(), { dir: V(-1, 0, 0.75), y0: 1.5, y1: 2.0, look0: 2.25, look1: 1.55, dist: 2.7, secs: 2.6, hold: 0.8, fov: 56 });
    // she shuffles under it while the camera comes in (the straw's tip under the pancake)
    const tip = () => broom.localToWorld(V(0, bb.min.y, 0));
    await h.until(() => true);
    const t0 = tip(), start = me.pos.clone();
    const want = V(cake.position.x - (t0.x - start.x), 0, cake.position.z - (t0.z - start.z));
    if (want.distanceTo(start) > 0.7) want.sub(start).setLength(0.7).add(start);
    const goal = d.world.nearestFree(want.x, want.z);
    await h.anim(0.35, (k) => me.pos.set(start.x + (goal.x - start.x) * k, 0, start.z + (goal.z - start.z) * k));
    // two pokes: it wobbles... and peels down to the straw (the tip may not reach the ceiling)
    const p1 = packEvent('poke_up', 'poke') ?? 0.27, p2 = packEvent('poke_up', 'poke2') ?? 1.07;
    // (the clip runs on while she shuffles: the first jab we show is its second one, `poke2`; then `poke` again)
    const loop = 1.6, shuffled = 0.4;
    await h.wait(Math.max(0.05, p2 - shuffled));
    const reach = tip(), sag = Math.max(0, cake.position.y - reach.y - 0.02);
    this.log.push(`pan:tip ${reach.y.toFixed(2)}`);
    audio.boing(1.2);
    const c0 = cake.position.clone();
    void h.anim(0.35, (k) => {
      cake.rotation.z = Math.sin(k * Math.PI * 4) * 0.12 * (1 - k) + 0.35 * Math.min(1, sag * 4) * k;
      cake.position.set(c0.x + (reach.x - c0.x) * k, c0.y - sag * k, c0.z + (reach.z - c0.z) * k);
    });
    await h.wait(loop - p2 + p1);
    audio.boing(0.9);
    const r0 = cake.rotation.z;
    await h.anim(0.3, (k) => { cake.rotation.z = r0 + Math.sin(k * Math.PI * 4) * 0.2 * (1 - k); });
    a.play('idle');
    this.log.push('pan:peel');
    const f0 = cake.position.clone();
    void from;
    const head = () => (f?.headOf('djadju') ?? V(PAN.dj.x, 1.7, PAN.dj.z));
    broom.visible = false;
    await h.anim(1.6, (k) => {
      const to = head();
      const e = k * k;
      cake.position.set(f0.x + (to.x - f0.x) * e + Math.sin(k * Math.PI * 3) * 0.12 * (1 - k), f0.y + (to.y - f0.y) * e, f0.z + (to.z - f0.z) * e);
      cake.rotation.set(Math.PI * (1 - k), 0.4 + k, Math.sin(k * Math.PI * 3) * 0.3 * (1 - k));
    });
    cake.visible = false;
    this.beretOn();
    audio.pop(0.7, 0.2);
    me.scripted = false;
    await shot;
    this.sub = null;
    // everyone to the breakfast table under a quick dip to dark (never a cut: nobody is seen jumping there)
    await this.dip(() => this.panWorld(4));
    this.beat = false;
    me.locked = false;
    h.done(def, index);
  }

  /** A quick dip to dark and back over the play area (0.25 s down, `mid` in the dark, 0.35 s up). */
  private async dip(mid: () => void) {
    const el = document.createElement('div');
    Object.assign(el.style, { position: 'absolute', inset: '0', background: '#241c2c', pointerEvents: 'none', opacity: '0', zIndex: '5' });
    this.d.stage.container.appendChild(el);
    await this.h.anim(0.25, (k) => { el.style.opacity = String(k); });
    mid();
    await this.h.wait(0.12);
    await this.h.anim(0.35, (k) => { el.style.opacity = String(1 - k); });
    el.remove();
  }

  private beretOn() {
    const dj = this.d.family?.actorOf('djadju');
    if (!dj) return;
    const b = this.prop('pancake_beret');
    b.name = 'q_beret';
    this.onHead(dj, b, -0.05, 1);
    b.rotation.z += 0.15;   // a jaunty tilt
  }

  /** The breakfast table: a big stack and the syrup. */
  private setTable() {
    if (this.things.some((o) => o.name === 'q_stack')) return;
    const st = this.put(this.prop('pancake_stack'));
    st.name = 'q_stack';
    // (beside the fruit bowl in the middle, on her side)
    st.position.set(TABLE.x - 0.2, TABLE.y, TABLE.z + 0.18);
    const sy = this.put(this.prop('syrup'));
    sy.name = 'q_syrup';
    sy.position.set(TABLE.x + 0.12, TABLE.y, TABLE.z + 0.3);
  }

  private async panEat(def: QuestDef, index: number) {
    const h = this.h, d = this.d, f = d.family, me = d.player;
    this.setTable();
    const seat = PAN.seat2;
    await this.press('quest:pancake:eat', T.pancake.eat.button, '🥞', this.spot(seat.x - 0.55, seat.z + 0.1, 0.9, 'table'), 1.3);
    if (!h.live) return;
    this.beat = true;
    await this.still();
    const names = await addPackClips(me.actor, ['eat_sit']);
    // up onto her chair (a hop and a puff), everyone eating
    const sink = names.includes('eat_sit') ? packInfo('eat_sit')?.seat as number ?? 0.244 : 0;
    this.seated = { x: seat.x - 0.55, z: seat.z };
    d.fx.burst(V(seat.x, 0.8, seat.z), 0xffffff, 8);
    me.scripted = true;
    me.pos.set(seat.x, SEAT_Y - sink, seat.z);
    me.actor.yaw = seat.yaw;
    if (names.includes('eat_sit')) me.actor.play('eat_sit');
    f?.questPose('djadju', { ...PAN.seat3, clip: 'eat_sit', seat: SEAT_Y });
    f?.questPose('dad', { ...PAN.seat1, clip: 'eat_sit', seat: SEAT_Y });
    this.dadPropsAway();
    // one big bite each: the stack goes down
    const stack = this.things.find((o) => o.name === 'q_stack');
    const people = () => [me.pos.clone(), ...(['dad', 'djadju', 'mom', 'babcia'] as FamilyId[]).map((id) => f?.actorOf(id)?.object.position.clone()).filter((v): v is THREE.Vector3 => !!v)];
    this.sub = () => V(TABLE.x, 0.7, TABLE.z);
    // CAM: pull back from the table to the whole family (from the south: nobody on that side)
    const shot = h.cam.pullback(people, { dir: V(0, 0, 1), secs: 2.6, hold: 1.0, near: 2.0, far: 4.2, pitch: 40, fov: 50 });
    for (let i = 0; i < 3; i++) {
      await h.wait(0.5);
      audio.pop(1.2 - i * 0.1, 0.12);
      if (stack) stack.scale.y = Math.max(0.4, stack.scale.y - 0.18);
    }
    await shot;
    this.sub = null;
    this.beat = false;
    h.done(def, index);
  }

  // ================================================================== 13. Lilah's Lost Tooth
  private named(n: string) {
    return this.things.find((o) => o.name === n) ?? null;
  }

  private toothWorld(step: number) {
    const f = this.d.family;
    if (step >= 4) return;   // the morning: as the last step left it (Lilah up with her coin)
    if (step <= 1 || (step === 2 && !this.day)) { if (step === 0) f?.questGo('lilah', { ...TOOTH.lilah, clip: 'idle' }); else f?.questPose('lilah', { ...TOOTH.lilah, clip: 'idle' }); }
    else f?.questPose('lilah', { ...TOOTH.bean, clip: 'sit', seat: TOOTH.bean.seat, asleep: true });
    if (step === 0 && !this.named('q_apple')) this.makeApple();
    if (step === 1 && !this.named('q_tooth')) { const t = this.put(this.prop('tooth')); t.name = 'q_tooth'; this.holdUp(this.d.player.actor, t, V(0, 1, 0), V(0, 0, 1), V(0, 0, 0)); }
    if (step >= 2) this.makePillow();
    if (step === 2 && !this.named('q_tooth_box')) this.holdUp(this.d.player.actor, this.makeBox(), V(0, 1, 0), V(0, 0, 1), V(0, 0, 0));
    if (step === 3 && !this.named('q_tooth_box')) this.underPillow(this.makeBox());
    if (step >= 2 && this.day === null && step === 3) this.nightK(1);
  }

  /** Night (k 1) or day (k 0): the house light eased between the two (the day's own values are kept). */
  private nightK(k: number) {
    const L = this.d.light;
    if (!L) return;
    if (k > 0 && !this.day) {
      const bg = this.d.scene.background;
      this.day = { hemi: L.hemi.color.getHex(), ground: L.hemi.groundColor.getHex(), hi: L.hemi.intensity, sun: L.sun.color.getHex(), si: L.sun.intensity, bg: bg instanceof THREE.Color ? bg.clone() : null };
    }
    const D = this.day;
    if (!D) return;
    const mix = (a: number, b: number) => new THREE.Color(a).lerp(new THREE.Color(b), k);
    L.hemi.color.copy(mix(D.hemi, NIGHT.hemi));
    L.hemi.groundColor.copy(mix(D.ground, NIGHT.ground));
    L.hemi.intensity = D.hi * (1 + (NIGHT.hi - 1) * k);
    L.sun.color.copy(mix(D.sun, NIGHT.sun));
    L.sun.intensity = D.si * (1 + (NIGHT.si - 1) * k);
    if (D.bg) this.d.scene.background = D.bg.clone().lerp(new THREE.Color(NIGHT.bg), k);
  }

  /** The top of whatever stands at (x, z) in the house (a cushion, a bowl), or `fallback`. */
  private topAt(x: number, z: number, fallback: number) {
    const r = new THREE.Raycaster(V(x, 2.2, z), V(0, -1, 0), 0, 2.3);
    const hit = r.intersectObject(this.d.house, true).find((i) => i.point.y < 1.6 && (i.object as THREE.Mesh).isMesh);
    return hit ? hit.point.y : fallback;
  }

  /** The sofa's seat (the sofa faces north, to the TV: its back is to the camera) and where she stands, in front
   * of it (facing the camera as she looks down at the seat). */
  private sofaSeat() {
    const x = -0.77, z = -2.15;
    const y = this.topAt(x, z, 0.45);
    return { at: V(x, y > 0.25 && y < 0.62 ? y : 0.45, z), stand: { x, z: -2.95 } };
  }

  /** A thing into her (or Lilah's) right hand the way `hold_up` holds it (or just into the hand). */
  private holdUp(a: Actor, o: THREE.Object3D, along: THREE.Vector3, look: THREE.Vector3, end: THREE.Vector3) {
    const hold = holdOf('hold_up');
    if (hold && inHand(a, o, 'R', hold, along, look, end)) return;
    const s = a.model.getObjectByName('socket_hand_R');
    if (s) { s.attach(o); o.position.set(0, 0, 0); }
  }

  private makeApple() {
    const apple = this.put(this.prop('apple_bitten'));
    apple.name = 'q_apple';
    apple.position.set(APPLE.x, APPLE.y, APPLE.z);
    apple.scale.setScalar(1.6);
    const tooth = this.prop('tooth');
    tooth.name = 'q_tooth';
    apple.add(tooth);
    tooth.position.set(0.012, 0.056, 0.03);
    tooth.rotation.x = Math.PI / 2;   // sticking out of the bite
    this.things.push(tooth);
    return apple;
  }

  private makeBone() {
    const m = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.7 });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 12).rotateZ(Math.PI / 2), m));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), m);
      b.position.set(sx * 0.085, 0, sz * 0.022);
      g.add(b);
    }
    return g;
  }

  private makeBox() {
    const box = this.put(this.prop('tooth_box'));
    box.name = 'q_tooth_box';
    box.scale.setScalar(2.2);   // (a toy-sized box: at 11 cm it was a speck from the play camera)
    return box;
  }

  private makePillow() {
    if (this.named('q_pillow')) return;
    const p = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xf2eefc, roughness: 0.9 }));
    p.scale.set(0.27, 0.075, 0.18);
    p.position.set(PILLOW.x, 0.075, PILLOW.z);
    p.rotation.y = 0.3;
    p.name = 'q_pillow';
    this.put(p);
  }

  /** The box tucked under the pillow (the pillow sits up on it, a lump). */
  private underPillow(box: THREE.Object3D) {
    this.d.scene.attach(box);
    box.position.set(PILLOW.x + 0.05, 0, PILLOW.z + 0.04);
    box.rotation.set(0, 0.3, 0);
    const p = this.named('q_pillow');
    if (p) { p.position.y = 0.11; p.rotation.z = 0.08; }
  }

  private async toothFind(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player;
    const got = () => save.quests.active?.got.length ?? 0;
    if (!this.named('q_apple') && got() < 3) this.makeApple();
    const sofa = this.sofaSeat();
    const places = [
      { id: 'sofa', at: sofa.at, stand: sofa.stand },
      { id: 'bowl', at: V(BOWL.x, this.topAt(BOWL.x, BOWL.z, 0.06), BOWL.z), stand: { x: BOWL.x - 0.5, z: BOWL.z } },
      { id: 'apple', at: V(APPLE.x, APPLE.y + 0.07, APPLE.z), stand: { x: APPLE.x, z: APPLE.z + 0.65 } },
    ];
    for (let i = got(); i < 3 && h.live; i = got()) {
      h.count = `${i}/3`;
      const p = places[i];
      this.twinkle = p.at.clone().setY(p.at.y + 0.05);
      await this.press(`quest:tooth:look${i}`, T.tooth.find.button, '👀', this.spot(p.stand.x, p.stand.z, p.at.y, `tooth_${p.id}`), i === 0 ? 1.3 : 0.8);
      if (!h.live) return;
      this.twinkle = null;
      quests.found(p.id);
      h.count = `${i + 1}/3`;
      this.beat = true;
      await this.still();
      const toward = Math.atan2(p.at.x - me.pos.x, p.at.z - me.pos.z);
      me.actor.yaw = toward;
      audio.sparkle(0.1);
      if (i < 2) {
        // up it pops (a sock, a coin and an old cookie; his bone), and she points at it
        const thing = this.put(i === 0 ? this.prop('sofa_junk') : this.makeBone());
        thing.name = `q_found_${p.id}`;
        thing.scale.setScalar(i === 0 ? 1.6 : 1.5);
        const y0 = p.at.y + (i === 0 ? 0 : 0.03);
        d.fx.burst(p.at.clone().setY(y0 + 0.1), 0xffffff, 10);
        audio.boing(1.0);
        const names = await addPackClips(me.actor, ['point']);
        if (names.includes('point')) { me.scripted = true; me.actor.yaw = toward + POINT_TURN; me.actor.play('point'); }
        await h.anim(0.5, (k) => { thing.position.set(p.at.x, y0 + Math.sin(Math.PI * k) * 0.45, p.at.z); thing.rotation.y = k * Math.PI; });
        if (i === 1) { audio.bark(); void d.baxter.actor.playOnce('bark'); }
        await h.talk(T.tooth.find.found[i]);
      } else {
        // the tooth, stuck in the apple: out it comes, held up high
        const tooth = this.named('q_tooth');
        const names = await addPackClips(me.actor, ['hold_up']);
        me.scripted = true;
        // (she turns round to the camera to hold it up: from behind, her arm hid it)
        const cam0 = d.camera().position;
        me.actor.yaw = Math.atan2(cam0.x - me.pos.x, cam0.z - me.pos.z);
        if (tooth) { tooth.removeFromParent(); this.d.scene.add(tooth); tooth.scale.setScalar(1.6); this.holdUp(me.actor, tooth, V(0, 1, 0), V(0, 0, 1), V(0, 0, 0)); }
        if (names.includes('hold_up')) me.actor.play('hold_up');
        audio.pop(1.3);
        await h.wait(0.75);
        if (tooth) d.fx.burst(tooth.getWorldPosition(new THREE.Vector3()), 0xfff2a8, 14);
        audio.sparkle(0.25);
        await h.talk(T.tooth.find.found[2]);
      }
      me.scripted = false;
      me.actor.play('idle');
      this.beat = false;
      me.locked = false;
    }
    h.done(def, index);
  }

  private async toothBox(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player;
    const L = V(TOOTH.lilah.x, 0, TOOTH.lilah.z);
    await this.press('quest:tooth:box', T.tooth.box.button, '📦', this.spot(L.x, L.z, 0.9, 'lilah'), 1.4);
    if (!h.live) return;
    this.beat = true;
    await this.still();
    me.actor.yaw = Math.atan2(L.x - me.pos.x, L.z - me.pos.z);
    // the box pops up on the floor between them, the lid opens, in goes the tooth, shut
    const mid = me.pos.clone().lerp(L, 0.45).setY(0);
    const box = this.named('q_tooth_box') ?? this.makeBox();
    box.position.copy(mid);
    box.rotation.set(0, me.actor.yaw, 0);
    d.fx.burst(mid.clone().setY(0.12), 0xffffff, 10);
    audio.pop(1.1);
    const lid = box.getObjectByName('tooth_box_lid');
    const ly = lid?.position.y ?? 0;
    if (lid) await h.anim(0.3, (k) => { lid.position.y = ly + 0.03 * k; lid.rotation.x = -1.1 * k; });
    const tooth = this.named('q_tooth');
    if (tooth) {
      const from = tooth.getWorldPosition(new THREE.Vector3());
      d.scene.attach(tooth);
      const to = mid.clone().setY(0.07);
      await h.anim(0.55, (k) => tooth.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k + Math.sin(Math.PI * k) * 0.35, from.z + (to.z - from.z) * k));
      tooth.visible = false;
    }
    audio.sparkle(0.15);
    if (lid) await h.anim(0.25, (k) => { lid.position.y = ly + 0.03 * (1 - k); lid.rotation.x = -1.1 * (1 - k); });
    d.fx.burst(mid.clone().setY(0.15), 0xfff2a8, 14);
    await h.wait(0.3);
    // into her hand (she takes it to bed)
    this.holdUp(me.actor, box, V(0, 1, 0), V(0, 0, 1), V(0, 0, 0));
    audio.pop(0.9);
    this.beat = false;
    me.locked = false;
    h.done(def, index);
  }

  private async toothSneak(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player, a = me.actor, f = d.family;
    this.makePillow();
    if (!this.day) {
      // good night: the house goes dark, Lilah to her beanbag
      this.beat = true;
      await this.still();
      await h.talk([T.tooth.night[0]]);
      audio.tone({ freq: 700, to: 420, dur: 0.6, vol: 0.06, type: 'sine' });
      await h.anim(1.3, (k) => this.nightK(k));
      f?.questPose('lilah', { ...TOOTH.bean, clip: 'sit', seat: TOOTH.bean.seat, asleep: true });
      await h.talk([T.tooth.night[1]]);
      this.beat = false;
      me.locked = false;
    }
    // tiptoe (slow, the tiptoe walk) to her pillow; she snores as Arianna comes near
    const names = await addPackClips(a, ['sneak', 'yawn']);
    if (names.includes('sneak')) { a.carry = 'sneak'; a.carrySpeed = (packInfo('sneak')?.speed as number | undefined) ?? 0.333; }
    me.maxSpeed = SNEAK_SPEED;
    let zzz = 0, on = true;
    void h.until(() => {
      if (!h.live || !on) return true;
      zzz -= 1 / 60;
      if (zzz <= 0 && Math.hypot(me.pos.x - TOOTH.bean.x, me.pos.z - TOOTH.bean.z) < 2.6) { zzz = 4; h.say('lilah', 'Zzz...', 2); }
      return false;
    });
    // (the spot is just behind the pillow: there she sits to watch, and the fairy shot sees her face over it)
    await this.press('quest:tooth:pillow', T.tooth.sneak.button, '🌙', this.spot(WATCH.x, WATCH.z, 0.3, 'pillow'), 0.7);
    on = false;
    if (!h.live) return;
    this.beat = true;
    await this.still();
    a.carry = null;
    a.carrySpeed = null;
    me.maxSpeed = Infinity;
    me.actor.yaw = Math.atan2(PILLOW.x - me.pos.x, PILLOW.z - me.pos.z);
    // the box under the pillow (the pillow lifts and sits back on it)
    const box = this.named('q_tooth_box') ?? this.makeBox();
    const from = box.getWorldPosition(new THREE.Vector3());
    d.scene.attach(box);
    const pil = this.named('q_pillow');
    await h.anim(0.5, (k) => {
      box.position.set(from.x + (PILLOW.x + 0.05 - from.x) * k, from.y * (1 - k) + Math.sin(Math.PI * k) * 0.15, from.z + (PILLOW.z + 0.04 - from.z) * k);
      if (pil) pil.position.y = 0.075 + Math.sin(Math.PI * k) * 0.12;
    });
    this.underPillow(box);
    audio.pop(0.6, 0.15);
    // and a big yawn
    if (names.includes('yawn')) { me.scripted = true; a.play('yawn'); await h.wait(2.2); me.scripted = false; a.play('idle'); }
    this.beat = false;
    me.locked = false;
    h.done(def, index);
  }

  /** The moonbeam: a pale see-through cone from up high down onto the pillow. */
  private makeBeam(top: THREE.Vector3, foot: THREE.Vector3) {
    const len = top.distanceTo(foot);
    const g = new THREE.CylinderGeometry(0.14, 0.45, len, 32, 1, true);
    // soft: bright down its middle, nothing at its edges (as seen from the camera), fading out at the top and the floor
    const m = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(0xe4ecff) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec2 vUv; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 color; varying vec3 vN; varying vec3 vV; varying vec2 vUv; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.5); float l = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y)); gl_FragColor = vec4(color * f * l * 0.32, 1.0); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(g, m);
    beam.position.copy(top).add(foot).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(V(0, 1, 0), top.clone().sub(foot).normalize());
    beam.name = 'q_moonbeam';
    return beam;
  }

  private async toothFairy(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player, e = d.elf, f = d.family;
    this.makePillow();
    if (!this.day) this.nightK(1);
    this.beat = true;
    await this.still();
    const P = V(PILLOW.x, PILLOW.top, PILLOW.z);
    if (!this.elfBack) this.elfBack = { pos: e.object.position.clone(), yaw: e.yaw, rest: e.rest };
    // she sits down behind the pillow to watch, turned to it: the camera sees her face over the pillow
    me.scripted = true;
    me.locked = true;
    me.pos.set(WATCH.x, 0, WATCH.z);
    me.actor.yaw = Math.atan2(FAIRY_LAND.x - WATCH.x, FAIRY_LAND.z - WATCH.z);
    this.seated = { x: WATCH.x, z: WATCH.z - 0.2 };
    if ((await addPackClips(me.actor, ['sit_floor'])).includes('sit_floor')) me.actor.play('sit_floor');
    // down the moonbeam from up high (behind the pillow, the room's far side) comes Gumdrop, in paper wings
    const top = P.clone().add(V(0.5, 2.3, -0.7));
    // (he lands on the camera's side of the pillow, facing it, in the clear between the sleepers and the watcher)
    const land = V(FAIRY_LAND.x, 0, FAIRY_LAND.z);
    const beam = this.put(this.makeBeam(top, V(PILLOW.x, 0, PILLOW.z + 0.1)));
    e.object.position.copy(top);
    e.yaw = 0;
    e.rest = 'idle';
    e.play('idle');
    const wings = this.prop('fairy_wings');
    wings.name = 'q_wings';
    this.wearNow(e, wings, 'socket_back', 0, 1);
    this.worn.push({ o: wings });
    this.wings = wings;
    this.wingS = wings.scale.x;
    // a soft glow round him (a halo, not a light: a new light recompiles every material in the house, a hitch)
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.set(0, 0.2, 0);
    e.object.add(glow);
    // CAM: from the south, low, in on the pillow (the open side of the house): the fairy big in the middle, Lilah
    // asleep on the left, Arianna watching on the right, the room's far wall behind (no outdoors in the picture)
    // (from a little west: the pillow in the middle, the fairy beside it, she at the right edge; Lilah just out)
    const at = V((land.x + PILLOW.x) / 2, 0.25, (land.z + PILLOW.z) / 2);
    this.sub = () => at.clone();
    this.freeCam = true;   // (low over the open south side: the places are known clear)
    const shot = h.cam.dolly(at, { dir: FAIRY_DIR, from: 2.3, to: 1.35, height: 0.62, secs: 5.2, hold: 0.5, fov: 46, lookY: 0.33 });
    audio.sparkle(0.3);
    await h.anim(1.6, (k) => {
      const s = 1 - (1 - k) * (1 - k);
      e.object.position.lerpVectors(top, land, s);
      e.object.position.y += Math.sin(k * Math.PI * 3) * 0.06 * (1 - k);
    });
    e.object.position.copy(land);
    // the swap, one beat at a time: he lifts the pillow, the box is there; it goes in a twinkle; a coin on the pillow
    e.yaw = -Math.PI / 2 + 0.3;   // (west, to the box at his side, a little to the camera)
    void e.playOnce('pickup');
    const pil = this.named('q_pillow');
    const py = pil?.position.y ?? 0.11;
    const box = this.named('q_tooth_box');
    // (the box at his side, as deep as he stands: he turns side-on to it, never his back to the camera)
    const bAt = V(land.x - 0.26, 0, land.z - 0.04), bUnder = V(PILLOW.x + 0.05, 0, PILLOW.z + 0.04);
    if (box) { box.visible = true; box.position.copy(bUnder); box.rotation.set(0, -0.4, 0); }
    // (the pillow up, the box slides out from under it to his side)
    await h.anim(0.5, (k) => {
      if (pil) { pil.position.y = py + 0.22 * Math.min(1, k * 1.6); pil.position.z = PILLOW.z - 0.16 * Math.min(1, k * 1.6); }
      if (box) box.position.lerpVectors(bUnder, bAt, Math.max(0, k * 1.6 - 0.6));
    });
    await h.wait(0.5);
    if (box) {
      const b0 = box.position.clone();
      const hb = land.clone().setY(0.22);
      await h.anim(0.45, (k) => { box.position.lerpVectors(b0, hb, k); box.position.y += Math.sin(Math.PI * k) * 0.12; box.scale.setScalar(2.2 * (1 - 0.6 * k)); });
      await h.wait(0.25);
      box.visible = false;
      d.fx.burst(hb.clone(), 0xfff2a8, 12);
    }
    audio.sparkle(0.2);
    await h.anim(0.3, (k) => { if (pil) { pil.position.y = py + 0.22 * (1 - k); pil.position.z = PILLOW.z - 0.16 * (1 - k); } });
    const coin = this.put(this.prop('coin'));
    coin.name = 'q_coin';
    coin.scale.setScalar(1.8);
    coin.position.set(P.x, (pil?.position.y ?? 0.075) + 0.075, P.z);
    d.fx.burst(coin.position.clone().setY(coin.position.y + 0.05), 0xfff2a8, 16);
    audio.sparkle(0.3);
    await h.wait(0.5);
    // a wave and a wink at the camera
    const cp = d.camera().position;
    e.yaw = Math.atan2(cp.x - e.object.position.x, cp.z - e.object.position.z);
    void e.playOnce('wave');
    await h.wait(0.5);
    d.fx.burst(e.object.position.clone().setY(0.33), 0xffffff, 6);
    audio.tone({ freq: 1500, to: 2100, dur: 0.15, vol: 0.06, type: 'triangle' });
    await h.wait(0.6);
    // up and away
    const from = e.object.position.clone();
    await h.anim(0.9, (k) => e.object.position.lerpVectors(from, top, k * k));
    wings.removeFromParent();
    glow.removeFromParent();
    this.wings = null;
    beam.visible = false;
    if (this.elfBack) { e.object.position.copy(this.elfBack.pos); e.yaw = this.elfBack.yaw; e.rest = this.elfBack.rest; e.play(e.rest); this.elfBack = null; }
    await shot;
    this.freeCam = false;
    this.sub = null;
    // morning: the light comes back, Lilah up with the coin held high
    audio.tone({ freq: 520, to: 880, dur: 0.5, vol: 0.06, type: 'sine' });
    await h.anim(1.2, (k) => this.nightK(1 - k));
    this.nightK(0);
    this.day = null;
    const la = f?.actorOf('lilah') ?? null;
    const names = la ? await addPackClips(la, ['hold_up']) : [];
    const up = names.includes('hold_up');
    // (beside her, to her left as the camera sees it: behind her, Arianna hid her)
    const w = d.world.nearestFree(me.pos.x - 0.75, me.pos.z - 0.2);
    f?.questPose('lilah', { x: w.x, z: w.z, yaw: TOOTH.wake.yaw, clip: up ? 'hold_up' : 'cheer' });
    if (la && up) { this.holdUp(la, coin, V(0, 0, 1), V(0, 1, 0), V(0, 0.0045, -0.03)); }
    d.fx.burst(V(w.x, 1.2, w.z), 0xfff2a8, 14);
    audio.sparkle(0.2);
    this.beat = false;
    me.locked = false;
    h.done(def, index);
  }

  // ================================================================== 19. Midnight Snack Mission
  /** Dad's book away while a quest has him somewhere else (it floated by his hand, or across the table). */
  private dadPropsAway() {
    const dad = this.d.family?.members.find((m) => m.id === 'dad');
    for (const o of dad?.props ?? []) if (o.visible) { o.visible = false; this.unhide.push(o); }
  }

  private snackWorld(step: number) {
    const f = this.d.family;
    if (step >= 3) return;
    // (night: the sneak fades into it; a step after it, a reload, starts there)
    if (step >= 1 || this.day) this.nightK(1);
    if (step >= 1) this.coldLight();
    if (f) for (const id of ['dad', 'mom', 'babcia', 'djadju', 'lilah'] as FamilyId[]) void addPackClips(f.actorOf(id) ?? this.d.player.actor, ['sit_floor', 'shush', 'eat_spoon_sit']);
    if (step <= 1) for (const [id, pose] of Object.entries(SNACK_AWAY)) f?.questPose(id as FamilyId, pose);
    else f?.questPose('lilah', SNACK_AWAY.lilah);
    this.dadPropsAway();
    if (step >= 1) this.fridgeOpen(step >= 2 ? 1 : 0);
    if (step === 2) { this.seatRing(); this.makeTub(); }
  }

  /** The freezer door (k 0 shut: hidden, the model's own door shows; 1 wide open) and its cold light. */
  private fridgeOpen(k: number) {
    let door = this.named('q_freezer_door');
    if (!door) {
      const g = new THREE.BoxGeometry(FRIDGE.w, FRIDGE.y1 - FRIDGE.y0, 0.06).translate(-FRIDGE.w / 2, 0, 0.03);
      door = this.put(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf1f1ec, roughness: 0.5 })));
      door.name = 'q_freezer_door';
      door.position.set(FRIDGE.hingeX, (FRIDGE.y0 + FRIDGE.y1) / 2, FRIDGE.z);
      const inside = this.put(new THREE.Mesh(new THREE.PlaneGeometry(FRIDGE.w - 0.08, FRIDGE.y1 - FRIDGE.y0 - 0.08), new THREE.MeshBasicMaterial({ map: this.freezerTex() })));
      inside.name = 'q_freezer_inside';
      inside.position.set(FRIDGE.x, (FRIDGE.y0 + FRIDGE.y1) / 2, FRIDGE.z + 0.004);
      const pool = this.put(new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false })));
      pool.name = 'q_freezer_light';
      pool.scale.set(0.9, 1, 1.1);
      pool.position.set(FRIDGE.x + 0.3, 0.012, FRIDGE.z + 1.0);
    }
    const on = k > 0;
    door.visible = on;
    const cold = this.named('q_cold_light') as THREE.PointLight | undefined;
    if (cold) cold.intensity = COLD_LIGHT * k;
    door.rotation.y = 1.45 * k;
    for (const n of ['q_freezer_inside', 'q_freezer_light']) { const o = this.named(n); if (o) { o.visible = on; o.scale.x = n === 'q_freezer_light' ? 0.9 * Math.max(0.05, k) : 1; } }
  }

  /**
   * The freezer's cold glow on their faces: a point light, made with the night (at intensity 0) so the house's
   * materials recompile during the fade, never at the reveal; the door turns it up.
   */
  private coldLight() {
    if (this.named('q_cold_light')) return;
    const l = new THREE.PointLight(0xcfe6ff, 0, 4.5, 1.2);
    l.name = 'q_cold_light';
    l.position.set(FRIDGE.x + 0.1, 1.35, FRIDGE.z + 0.45);
    this.put(l);
  }

  /** Inside the freezer: frosty blue, brighter at the top, two shelves and some tubs (not a flat white card). */
  private freezerTex() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 96;
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, 0, 96);
    gr.addColorStop(0, '#f4fbff'); gr.addColorStop(1, '#9cc8ea');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 96);
    g.fillStyle = '#7fb0d8';
    for (const y of [34, 66]) g.fillRect(0, y, 64, 3);
    const tubs = [[6, 20, '#f6a5c0'], [26, 22, '#ffe08a'], [44, 18, '#b6e3a8'], [10, 52, '#c9b6f2'], [36, 50, '#f6a5c0'], [18, 84, '#ffd0a0']] as const;
    for (const [x, y, col] of tubs) { g.fillStyle = col; g.fillRect(x, y - 12, 15, 12); g.fillStyle = '#ffffff88'; g.fillRect(x, y - 12, 15, 3); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** The family (and she) cross-legged on the floor round the tub. */
  private seatRing() {
    const f = this.d.family, me = this.d.player;
    for (const id of ['dad', 'mom', 'babcia', 'djadju'] as const) {
      const p = RING[id];
      f?.questPose(id, { x: p.x, z: p.z, yaw: ringYaw(p), clip: 'sit_floor', seat: 0 });
    }
    me.scripted = true;
    me.locked = true;
    this.seated = { x: RING.arianna.x, z: RING.arianna.z + 0.5 };
    me.pos.set(RING.arianna.x, 0, RING.arianna.z);
    me.actor.yaw = ringYaw(RING.arianna);
    void addPackClips(me.actor, ['sit_floor', 'eat_spoon_sit']).then((n) => { if (n.includes('sit_floor') && this.seated && me.actor.current !== 'eat_spoon_sit') me.actor.play('sit_floor'); });
  }

  private makeTub() {
    if (this.named('q_tub')) return this.named('q_tub')!;
    const tub = this.put(this.prop('ice_cream_tub'));
    tub.name = 'q_tub';
    tub.position.set(RING_C.x, 0, RING_C.z);
    tub.rotation.y = Math.PI;   // the label to her
    const lid = this.put(this.prop('tub_lid'));
    lid.name = 'q_tub_lid';
    lid.position.set(RING_C.x + 0.18, 0, RING_C.z - 0.12);
    return tub;
  }

  private async snackSneak(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player, a = me.actor;
    if (!this.day) {
      this.beat = true;
      await this.still();
      this.coldLight();
      await h.anim(1.0, (k) => this.nightK(k));
      this.beat = false;
      me.locked = false;
    }
    const names = await addPackClips(a, ['sneak', 'freeze_step']);
    if (names.includes('sneak')) { a.carry = 'sneak'; a.carrySpeed = (packInfo('sneak')?.speed as number | undefined) ?? 0.333; }
    me.maxSpeed = SNEAK_SPEED;
    h.guide = this.spot(3.75, -3.7, 0.9, 'kitchen');
    // Djadju snores (loud: tiptoe on) and stops (quiet: freeze!); if she keeps going he only mumbles "pierogi"
    const inKitchen = () => me.pos.x > 3.25 && me.pos.z < 0.4 && me.pos.x < 8;
    let loud = true, left = SNORE.loud, last = h.t, tick = 0, frozen = false, checked = false;
    await h.until(() => {
      if (!h.live) return true;
      const dt = h.t - last;
      last = h.t;
      left -= dt;
      if (loud) {
        tick -= dt;
        if (tick <= 0) { tick = 1.3; h.say('djadju', 'Zzz...', 1.1); audio.tone({ freq: 120, to: 85, dur: 0.7, vol: 0.05, type: 'sawtooth' }); }
        if (left <= 0) { loud = false; left = SNORE.quiet; checked = false; h.say('arianna', T.snack.sneak.quiet, 1.4); }
      } else {
        if (!checked && left < SNORE.quiet - 0.35) {
          checked = true;
          if (a.speed > 0.08) h.say('djadju', T.snack.sneak.mumble, 1.5);
          else if (names.includes('freeze_step')) { frozen = true; me.scripted = true; a.play('freeze_step'); }
        }
        if (left <= 0) {
          loud = true; left = SNORE.loud; tick = 0;
          if (frozen) { frozen = false; me.scripted = false; a.play('idle'); }
        }
      }
      return inKitchen() && !frozen;
    });
    h.guide = null;
    if (!h.live) return;
    h.done(def, index);
  }

  private async snackFreezer(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player, a = me.actor, f = d.family;
    await this.press('quest:snack:freezer', T.snack.freezer.button, '🧊', this.spot(FREEZER_SPOT.x, FREEZER_SPOT.z, 1.4, 'freezer'), 0.6);
    if (!h.live) return;
    this.beat = true;
    await this.still();
    a.carry = null;
    a.carrySpeed = null;
    me.maxSpeed = Infinity;
    a.yaw = Math.atan2(FRIDGE.x - me.pos.x, FRIDGE.z - me.pos.z);
    // the door swings open: cold light... and Dad behind it, with a spoon
    audio.tone({ freq: 300, to: 520, dur: 0.35, vol: 0.06, type: 'triangle' });
    await h.anim(0.45, (k) => this.fridgeOpen(k));
    d.fx.burst(V(FRIDGE.x, 1.4, FRIDGE.z + 0.2), 0xdff3ff, 14);
    const dadAt = POP.dad;
    f?.questPose('dad', { ...dadAt, yaw: Math.atan2(me.pos.x - dadAt.x, me.pos.z - dadAt.z), clip: 'idle' });
    const spoon = this.put(this.prop('spoon'));
    spoon.name = 'q_dad_spoon';
    const da = f?.actorOf('dad');
    const sh = holdOf('eat_spoon_sit');
    if (da && sh) inHand(da, spoon, 'R', sh, V(0, 0, 1), V(0, 1, 0), V(0, 0, 0.12)); else spoon.visible = false;
    void f?.playOnce('dad', 'shush');
    await h.talk(T.snack.freezer.dad);
    // then Mom tiptoes in, then Babcia, then Djadju: everyone had the same idea
    const come = async (id: 'mom' | 'babcia' | 'djadju', lines: Line[], at: { x: number; z: number }) => {
      f?.questPose(id, { ...at, yaw: Math.atan2(me.pos.x - at.x, me.pos.z - at.z), clip: 'idle' });
      d.fx.burst(V(at.x, 0.9, at.z), 0xffffff, 8);
      audio.pop(0.9, 0.12);
      void f?.playOnce(id, 'shush');
      await h.talk(lines);
    };
    await come('mom', T.snack.freezer.mom, POP.mom);
    await come('babcia', T.snack.freezer.babcia, POP.babcia);
    await come('djadju', T.snack.freezer.djadju, POP.djadju);
    // everyone down on the floor round the tub, in the freezer light
    spoon.visible = false;
    this.seatRing();
    this.makeTub();
    // Baxter sits by her, out of the tub
    this.takeDog();
    d.baxter.pos.set(DOG_RING.x, 0, DOG_RING.z);
    d.baxter.actor.yaw = Math.atan2(RING_C.x - DOG_RING.x, RING_C.z - DOG_RING.z);
    d.baxter.actor.rest = 'sit_idle';
    d.baxter.actor.play('sit_idle');
    d.fx.burst(V(RING_C.x, 0.3, RING_C.z), 0xffffff, 10);
    // CAM: pull back from the tub on the freezer side, low: their faces in the cold light (her back to us)
    this.sub = () => V(RING_C.x, 0.4, RING_C.z);
    this.freeCam = true;   // (by the fridge, over the counter: the wall rule would lift it to the ceiling)
    await h.cam.dolly(RING_CAM.at, { dir: RING_CAM.dir, from: 1.5, to: 2.1, height: 1.94, secs: 2.4, hold: 1.4, fov: 62 });
    this.freeCam = false;
    this.sub = null;
    this.beat = false;
    h.done(def, index);
  }

  private async snackShare(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player, f = d.family;
    if (!this.seated) this.seatRing();
    const tub = this.makeTub();
    const sh = holdOf('eat_spoon_sit');
    const here = () => ({ at: me.pos.clone().setY(0.6), floor: me.pos.clone().setY(0), name: 'spot:ring' });
    const give = (a: Actor | null) => {
      const sp = this.put(this.prop('spoon'));
      sp.name = 'q_spoon';
      if (a && sh) inHand(a, sp, 'R', sh, V(0, 0, 1), V(0, 1, 0), V(0, 0, 0.12)); else sp.visible = false;
      return sp;
    };
    const who: { id: 'dad' | 'mom' | 'babcia' | 'djadju'; name: string }[] = [
      { id: 'dad', name: 'Dad' }, { id: 'mom', name: 'Mom' }, { id: 'babcia', name: 'Babcia' }, { id: 'djadju', name: 'Djadju' },
    ];
    for (const w of who) {
      await this.press(`quest:snack:spoon:${w.id}`, `${T.snack.share.spoon} ${w.name}`, '🥄', here, 1, false);
      if (!h.live) return;
      const p = RING[w.id];
      const from = tub.position.clone().setY(0.2);
      const sp = this.put(this.prop('spoon'));
      await h.anim(0.35, (k) => sp.position.set(from.x + (p.x - from.x) * k, 0.2 + Math.sin(Math.PI * k) * 0.4 + 0.4 * k, from.z + (p.z - from.z) * k));
      sp.removeFromParent();
      f?.questPose(w.id, { x: p.x, z: p.z, yaw: ringYaw(p), clip: 'eat_spoon_sit', seat: 0 });
      give(f?.actorOf(w.id) ?? null);
      audio.pop(1.2, 0.12);
      d.fx.burst(V(p.x, 0.6, p.z), 0xffd6e8, 6);
      h.say(w.id, 'Mmm!', 1.0);
    }
    // the lid for Baxter
    await this.press('quest:snack:lid', T.snack.share.baxter, '🐶', here, 1, false);
    if (!h.live) return;
    const lid = this.named('q_tub_lid');
    const b = d.baxter;
    this.takeDog();
    const spot = V(RING_C.x - 0.4, 0, RING_C.z + 1.3);
    if (lid) { const l0 = lid.position.clone(); await h.anim(0.4, (k) => lid.position.set(l0.x + (spot.x - l0.x) * k, Math.sin(Math.PI * k) * 0.35, l0.z + (spot.z - l0.z) * k)); }
    audio.bark();
    await this.dash(spot.x + 0.3, spot.z + 0.05, 2.2);
    b.actor.yaw = Math.atan2(spot.x - b.pos.x, spot.z - b.pos.z);
    b.actor.rest = 'sniff';
    b.actor.play('sniff');
    // and her own spoon: the tub in her lap
    const names = await addPackClips(me.actor, ['eat_spoon_sit']);
    if (names.includes('eat_spoon_sit')) {
      me.actor.play('eat_spoon_sit');
      give(me.actor);
      const fw = V(Math.sin(me.actor.yaw), 0, Math.cos(me.actor.yaw));
      tub.position.set(me.pos.x + fw.x * 0.17, 0.02, me.pos.z + fw.z * 0.17);
    }
    audio.sparkle(0.2);
    await h.wait(1.6);
    h.done(def, index);
  }

  // ================================================================== 20. The Family Photo
  /** The family photo hung on the wall (kept after the quest: it stays in the house). */
  private wallPhoto: THREE.Object3D | null = null;
  private prints: THREE.WebGLRenderTarget[] = [];

  /** At home with the props file in (the host, after the shelf): the photo on the wall and on its keepsake. */
  atHome(asset: unknown) {
    void asset;
    let url: string | null = null;
    try { url = localStorage.getItem(PHOTO_KEY); } catch { url = null; }
    if (!url || !save.quests.done.includes('photo')) return;
    const tex = new THREE.TextureLoader().load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;   // (the frame and the keepsake are glTF quads: their v runs down)
    this.hangPhoto(tex);
    const keep = this.d.scene.getObjectByName('keep_photo_picture') as THREE.Mesh | undefined;
    if (keep?.isMesh) keep.material = new THREE.MeshBasicMaterial({ map: tex });
  }

  private usesTex(t: THREE.Texture) {
    let yes = false;
    this.wallPhoto?.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m && m.map === t) yes = true; });
    return yes;
  }

  private hangPhoto(tex: THREE.Texture) {
    if (this.wallPhoto) this.wallPhoto.removeFromParent();
    const fr = makeProp(this.h.asset, 'photo_frame', true);
    fr.name = 'q_wall_photo';
    fr.position.set(WALL_PHOTO.x, WALL_PHOTO.y - 0.2, WALL_PHOTO.z);
    fr.scale.setScalar(1.3);
    const pic = fr.getObjectByName('photo_frame_picture') as THREE.Mesh | undefined;
    if (pic?.isMesh) pic.material = new THREE.MeshBasicMaterial({ map: tex });
    else {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshBasicMaterial({ map: tex }));
      q.position.set(0, 0.2, 0.02);
      fr.add(q);
    }
    this.d.scene.add(fr);
    this.wallPhoto = fr;
  }

  private photoWorld(step: number) {
    const d = this.d, f = d.family;
    if (step >= 3) return;
    if (f) {
      void addPackClips(f.actorOf('babcia') ?? d.player.actor, ['stir', 'pose_photo']);
      void addPackClips(f.actorOf('djadju') ?? d.player.actor, ['pose_photo']);
      void addPackClips(f.actorOf('lilah') ?? d.player.actor, ['sit_floor', 'sneeze']);
    }
    const got = save.quests.active?.got ?? [];
    for (const b of BUSY) {
      const come = step >= 1 || got.includes(b.id);
      if (b.id === 'baxter') { if (!come) this.takeDog(); continue; }
      if (come) this.toPhoto(b.id);
      else f?.questPose(b.id, { x: b.x, z: b.z, yaw: b.yaw, clip: b.clip, seat: b.seat, asleep: b.asleep });
    }
    if (step >= 1 || got.length) this.toPhoto('mom');
    if (step >= 1) this.makeTripod();
    if (step === 2) this.sitHer();
  }

  /** One of them to their place in the photo. */
  private toPhoto(id: 'mom' | 'dad' | 'babcia' | 'djadju' | 'lilah') {
    const f = this.d.family, p = PHOTO[id];
    const seat = this.sofaSeat().at.y;
    f?.questPose(id, { x: p.x, z: p.z, yaw: p.yaw, clip: p.sit ? 'sit' : 'idle', seat: p.sit ? seat : undefined });
    if (id === 'dad') this.dadPropsAway();
  }

  private makeTripod() {
    if (this.named('q_tripod')) return this.named('q_tripod')!;
    const t = this.put(this.prop('camera_tripod'));
    t.name = 'q_tripod';
    t.position.set(TRIPOD.x, 0, TRIPOD.z);
    t.rotation.y = Math.atan2(SOFA.x - TRIPOD.x, SOFA.z - TRIPOD.z);
    return t;
  }

  /** She sits in the middle of the sofa. */
  private sitHer() {
    const me = this.d.player, seat = this.sofaSeat().at.y;
    const sink = (me.actor.clip('sit') as { seat?: number }).seat ?? 0.24;
    me.scripted = true;
    me.locked = true;
    this.seated = { x: SOFA.x, z: SOFA.z - 0.85 };
    me.pos.set(SOFA.x, seat - sink, SOFA.z);
    me.actor.yaw = Math.PI;
    me.actor.play('sit');
  }

  private async photoGather(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player, f = d.family, b = d.baxter;
    const got = () => save.quests.active?.got ?? [];
    for (const g of BUSY) {
      if (!h.live) return;
      if (got().includes(g.id)) continue;
      h.count = `${got().length}/5`;
      if (g.id === 'baxter') {
        // Baxter chasing his tail (the guide is the arrow meanwhile: he is the one to find)
        this.takeDog();
        b.pos.set(g.x, 0, g.z);
        b.actor.rest = 'chase_tail';
        b.actor.play('chase_tail');
      }
      const at = g.id === 'baxter' ? 0.4 : g.id === 'lilah' ? 0.6 : 1.1;
      await this.press(`quest:photo:${g.id}`, T.photo.gather.button, '📸', this.spot(g.stand.x, g.stand.z, at, `photo_${g.id}`), 1.1);
      if (!h.live) return;
      quests.found(g.id);
      h.count = `${got().length}/5`;
      this.beat = true;
      await this.still();
      me.actor.yaw = Math.atan2(g.x - me.pos.x, g.z - me.pos.z);
      audio.sparkle(0.1);
      if (g.id === 'baxter') {
        b.actor.rest = 'idle';
        b.actor.play('idle');
        audio.bark();
        void b.actor.playOnce('bark');
        h.say('baxter', T.photo.gather.come.baxter, 1.4);
        await h.wait(0.9);
        b.pos.set(DOG_PHOTO.x, 0, DOG_PHOTO.z);
        b.actor.yaw = Math.PI;
        b.actor.rest = 'sit_idle';
        b.actor.play('sit_idle');
      } else {
        if (g.id === 'lilah') { d.fx.burst(V(g.x, 0.6, g.z + 0.5), 0xfff2a8, 10); f?.questPose('lilah', { x: g.x, z: g.z + 0.7, yaw: 0, clip: 'idle' }); }
        if (g.id === 'djadju') f?.questPose('djadju', { x: g.x, z: g.z, yaw: g.yaw, clip: 'sit', seat: g.seat });
        await h.talk([[g.id, T.photo.gather.come[g.id]]]);
        // off to the sofa (a puff here, a puff there)
        const a = f?.actorOf(g.id);
        if (a) d.fx.burst(a.object.position.clone().setY(0.8), 0xffffff, 8);
        this.toPhoto(g.id);
        if (got().length === 1) this.toPhoto('mom');
        audio.pop(1.0, 0.12);
      }
      this.beat = false;
      me.locked = false;
    }
    h.done(def, index);
  }

  private async photoSofa(def: QuestDef, index: number) {
    const h = this.h, d = this.d;
    this.makeTripod();
    await this.press('quest:photo:sofa', T.photo.sofa.button, '🛋️', this.spot(SOFA.x, SOFA.z - 0.85, 0.6, 'sofa'), 1.0);
    if (!h.live) return;
    this.beat = true;
    await this.still();
    d.fx.burst(V(SOFA.x, 0.7, SOFA.z), 0xffffff, 8);
    audio.boing(0.6);
    this.sitHer();
    // CAM: a dolly in to the tripod's view (from the north, the TV's side: everyone faces it)
    this.sub = () => V(SOFA.x, 0.8, SOFA.z + 0.2);
    await h.cam.dolly(V(SOFA.x, 0.8, SOFA.z + 0.2), { dir: V(0.12, 0, -1), from: 3.4, to: 2.8, height: 1.1, secs: 1.8, hold: 0.8, fov: 54, lookY: 0.8, stay: true });
    // (held: the "Cheese!" step goes on from this picture)
    this.beat = false;
    h.done(def, index);
  }

  /** A picture from the tripod's camera into a render target (the real game, that moment). */
  private snap(w: number, hgt: number) {
    const d = this.d, r = d.stage.renderer;
    const rt = new THREE.WebGLRenderTarget(w, hgt);
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    // (a render is stored bottom row first and the print and frame are glTF quads, v down: turn it the right way up)
    rt.texture.repeat.set(1, -1);
    rt.texture.offset.set(0, 1);
    const cam = new THREE.PerspectiveCamera(46, w / hgt, 0.1, 30);
    cam.position.set(TRIPOD.x, TRIPOD.lensY, TRIPOD.z + 0.3);
    cam.lookAt(SOFA.x, 0.8, SOFA.z + 0.25);
    const prev = r.getRenderTarget();
    const tri = this.named('q_tripod');
    if (tri) tri.visible = false;
    r.setRenderTarget(rt);
    r.render(d.scene, cam);
    r.setRenderTarget(prev);
    if (tri) tri.visible = true;
    this.prints.push(rt);
    return rt;
  }

  /** The picture as a small JPEG (kept: the wall photo and the keepsake after a reload). */
  private keepPicture(rt: THREE.WebGLRenderTarget) {
    try {
      const w = rt.width, hgt = rt.height, buf = new Uint8Array(w * hgt * 4);
      this.d.stage.renderer.readRenderTargetPixels(rt, 0, 0, w, hgt, buf);
      const c = document.createElement('canvas');
      c.width = w; c.height = hgt;
      const g = c.getContext('2d')!;
      const img = g.createImageData(w, hgt);
      for (let y = 0; y < hgt; y++) img.data.set(buf.subarray((hgt - 1 - y) * w * 4, (hgt - y) * w * 4), y * w * 4);
      g.putImageData(img, 0, 0);
      localStorage.setItem(PHOTO_KEY, c.toDataURL('image/jpeg', 0.8));
    } catch { /* no room: the photo is on the wall for today only */ }
  }

  /** A white flash over the play area. */
  private async flash() {
    const el = document.createElement('div');
    Object.assign(el.style, { position: 'absolute', inset: '0', background: '#fff', pointerEvents: 'none', opacity: '0', zIndex: '5' });
    this.d.stage.container.appendChild(el);
    audio.tone({ freq: 1800, to: 900, dur: 0.12, vol: 0.07, type: 'square' });
    await this.h.anim(0.35, (k) => { el.style.opacity = String(k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8); });
    el.remove();
  }

  /** A print slides out of the camera and lands on the floor in front of the sofa. */
  private async print(rt: THREE.WebGLRenderTarget, n: number) {
    const pr = this.put(this.prop('photo_print'));
    pr.name = `q_print_${n}`;
    pr.scale.setScalar(2.4);
    const pic = pr.getObjectByName('photo_print_picture') as THREE.Mesh | undefined;
    if (pic?.isMesh) pic.material = new THREE.MeshBasicMaterial({ map: rt.texture });
    // it pops up big in front of the camera (a good look at what went wrong), then lands on the coffee table, the
    // four of them in a row, the right way up for the tripod's view
    const cam = this.d.camera() as THREE.PerspectiveCamera;
    const eye = cam.getWorldPosition(new THREE.Vector3()), fwd = cam.getWorldDirection(new THREE.Vector3());
    const near = eye.clone().addScaledVector(fwd, 1.25), low = near.clone().add(V(0, -0.7, 0));
    const qNear = cam.getWorldQuaternion(new THREE.Quaternion());
    const qFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI));
    const tz = COFFEE.z - 0.2, tx = COFFEE.x + 0.45 - n * 0.3;
    const to = V(tx, this.topAt(tx, tz, 0.4) + 0.012 + n * 0.001, tz);
    const wob = new THREE.Quaternion(), axis = V(0, 0, 1);
    pr.position.copy(low);
    audio.pop(1.2);
    await this.h.anim(0.35, (k) => {
      const e = 1 - (1 - k) ** 3;
      pr.position.lerpVectors(low, near, e);
      pr.quaternion.copy(qNear).multiply(wob.setFromAxisAngle(axis, (1 - e) * 0.7 - 0.06));
      pr.scale.setScalar(3.6 * (0.4 + 0.6 * e));
    });
    await this.h.wait(n === 3 ? 1.5 : 1.1);
    await this.h.anim(0.5, (k) => {
      pr.position.lerpVectors(near, to, k).y += Math.sin(Math.PI * k) * 0.2;
      pr.quaternion.slerpQuaternions(qNear, qFlat, k);
      pr.scale.setScalar(3.6 + (1.9 - 3.6) * k);
    });
  }

  private async photoCheese(def: QuestDef, index: number) {
    const h = this.h, d = this.d, me = d.player, f = d.family, b = d.baxter, e = d.elf;
    this.makeTripod();
    if (!this.seated) this.sitHer();
    const btn = this.named('q_tripod')?.getObjectByName('camera_tripod_button') as THREE.Mesh | undefined;
    const here = () => ({ at: me.pos.clone().setY(0.6), floor: me.pos.clone().setY(0), name: 'spot:sofa' });
    // CAM: the tripod's view the whole time, from the first "Cheese!" to the picture on the wall: the gags, the faces
    // and what they say about each picture are all seen from the front (it used to go back behind the sofa every time)
    this.sub = () => V(SOFA.x, 0.8, SOFA.z);
    const tripod = (secs: number, hold: number) => h.cam.dolly(V(SOFA.x, 0.8, SOFA.z + 0.2), { dir: V(0.12, 0, -1), from: 3.4, to: 3.2, height: 1.1, secs, hold, fov: 64, lookY: 0.8, stay: true });
    await tripod(0.6, 0);
    if (!h.live) return;
    for (let n = 0; n < 4 && h.live; n++) {
      h.cam.playOn();
      if (btn) btn.scale.setScalar(1.4);
      await this.press(`quest:photo:cheese${n}`, T.photo.cheese.button, '📸', here, 1, false);
      if (!h.live) return;
      if (btn) btn.scale.setScalar(1);
      this.beat = true;
      gaze.on = false;             // (everybody looks into the camera)
      audio.tone({ freq: 700, dur: 0.1, vol: 0.05, type: 'sine' });
      const shot = tripod(0.6, n === 3 ? 2.6 : 2.2);
      await h.wait(0.6);
      // the first three go wrong
      const dog0 = b.pos.clone();
      let elfBack: { pos: THREE.Vector3; yaw: number; rest: string } | null = null;
      if (n === 0) {
        // Baxter leaps at the camera
        void b.actor.playOnce('jump_in');
        // (straight at the camera's picture, from in front of the sofa: he lands ON the coffee table, all four feet
        // on its top, never through it)
        const jt = V(COFFEE.x, 0, COFFEE.z);
        const top = this.topAt(jt.x, jt.z, 0);
        b.actor.yaw = Math.atan2(TRIPOD.x - dog0.x, TRIPOD.z - dog0.z);
        await h.anim(0.45, (k) => b.pos.set(dog0.x + (jt.x - dog0.x) * k, top * k + Math.sin(Math.PI * k) * 0.6, dog0.z + (jt.z - dog0.z) * k));
      } else if (n === 1) {
        void f?.playOnce('lilah', 'sneeze');
        await h.wait(0.85);
        d.fx.burst(V(PHOTO.lilah.x, 0.6, PHOTO.lilah.z - 0.2), 0xe8f6ff, 12);
      } else if (n === 2) {
        // Gumdrop, upside down on the back of the sofa
        elfBack = { pos: e.object.position.clone(), yaw: e.yaw, rest: e.rest };
        const backY = this.topAt(SOFA.x + 0.34, SOFA.z + 0.6, 0.8);
        e.object.position.set(SOFA.x + 0.34, backY, SOFA.z + 0.6);
        e.yaw = Math.PI;
        e.rest = 'pose_handstand';
        e.play('pose_handstand');
        d.fx.burst(e.object.position.clone().setY(backY + 0.2), 0xffffff, 8);
      } else {
        // the fourth: everyone ready, the standing ones in their photo pose
        for (const id of ['babcia', 'djadju'] as FamilyId[]) f?.questPose(id, { ...PHOTO[id as 'babcia'], clip: 'pose_photo' });
        await h.wait(0.7);
      }
      await this.flash();
      const rt = this.snap(n === 3 ? 320 : 192, n === 3 ? 256 : 192);
      if (n === 3) this.keepPicture(rt);
      await shot;
      h.cam.playOn();
      gaze.on = true;
      await this.print(rt, n);
      if (n < 3) {
        await h.talk(T.photo.cheese.oops[n]);
        if (n === 0) {
          const j = b.pos.clone();
          void b.actor.playOnce('jump_in');
          await this.h.anim(0.4, (k) => b.pos.set(j.x + (dog0.x - j.x) * k, j.y * (1 - k) + Math.sin(Math.PI * k) * 0.3, j.z + (dog0.z - j.z) * k));
          b.pos.copy(dog0);
          b.actor.play('sit_idle');
        }
        if (elfBack) { e.object.position.copy(elfBack.pos); e.yaw = elfBack.yaw; e.rest = elfBack.rest; e.play(e.rest); }
      } else {
        // the perfect one: up it goes on the wall (CAM: a short look at the wall, the photo pops up there, then back)
        await h.talk(T.photo.cheese.after);
        if (!h.live) return;
        const wall = V(WALL_PHOTO.x, WALL_PHOTO.y, WALL_PHOTO.z);
        this.beat = true;
        this.sub = () => wall;
        this.freeCam = true;
        const look = h.cam.dolly(wall, { dir: V(0.2, 0, 1), from: 2.6, to: 2.0, height: 0.05, secs: 2.6, hold: 0.6, fov: 50, cut: true });
        await h.wait(0.9);
        this.hangPhoto(rt.texture);
        this.wallPhoto?.scale.setScalar(0.01);
        d.fx.burst(V(WALL_PHOTO.x, WALL_PHOTO.y - 0.2, WALL_PHOTO.z + 0.2), 0xfff2a8, 16);
        audio.sparkle(0.25);
        const fr = this.wallPhoto;
        await h.anim(0.35, (k) => fr?.scale.setScalar(1.3 * Math.max(0.01, k < 0.75 ? k / 0.75 * 1.15 : 1.15 - (k - 0.75) / 0.25 * 0.15)));
        await look;
        this.freeCam = false;
        this.sub = null;
      }
      this.beat = false;
    }
    h.done(def, index);
  }

  // ================================================================== 17. Show and Tell (its home part)
  private pickPanel: HTMLDivElement | null = null;
  private pickHint: PlaceHint | null = null;
  private pickPlace: (() => void) | null = null;

  /**
   * "Pick what to show": three big pictures on a card in the middle of the play rect (Baxter, her squishies, her
   * racket and belt); any one is right. She says what she picked (Baxter jumps for joy if it is him). The pick is kept
   * in the quest's `got` as `pick:<id>` for the school (src/places/school/quest.ts), which keeps it across its steps.
   */
  private async showPick(def: QuestDef, index: number) {
    const h = this.h, d = this.d, P = T.showtell.pick;
    await h.wait(0.5);
    if (!h.live) return;
    h.say('arianna', P.ask, 2.4);
    const ids = ['baxter', 'squish', 'racket'];
    const pics: Record<string, string> = { baxter: '🐶', squish: '🧸', racket: '🎾🥋' };
    const st = d.stage, c = st.container;
    const panel = document.createElement('div');
    panel.className = 'q-pick';
    panel.innerHTML = ids.map((id) => `<button data-pick="${id}"><i class="emo">${pics[id]}</i><span>${P.names[id]}</span></button>`).join('');
    c.insertBefore(panel, c.querySelector('.hud'));
    this.pickPanel = panel;
    const place = () => {
      const play = st.playRect(), w = Math.min(st.width - 24, 366);
      panel.style.width = `${w}px`;
      panel.style.left = `${(st.width - w) / 2}px`;
      panel.style.top = `${Math.round(play.y + play.h * 0.5 - 85)}px`;
    };
    place();
    this.pickPlace = place;
    const hint = new PlaceHint(c);
    hint.root.style.zIndex = '40';
    this.pickHint = hint;
    const mid = panel.querySelectorAll<HTMLButtonElement>('button')[1];
    hint.set({ gesture: 'tap', at: () => {
      if (!mid.isConnected) return null;
      const b = mid.getBoundingClientRect(), r = c.getBoundingClientRect();
      return { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2, r: Math.min(56, b.width / 2 + 6) };
    } });
    let picked: string | null = null;
    await new Promise<void>((res) => {
      for (const b of panel.querySelectorAll<HTMLButtonElement>('button')) {
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (picked) return;
          picked = b.dataset.pick!;
          b.classList.add('chosen');
          panel.classList.add('done');
          audio.pop(1.4, 0.2);
          audio.sparkle(0.12);
          res();
        });
      }
    });
    hint.set(null);
    this.log.push(`show:pick:${picked}`);
    await h.wait(0.6);
    panel.remove();
    this.pickPanel = null;
    hint.dispose();
    this.pickHint = null;
    if (!h.live) return;
    const id = picked ?? 'baxter';
    if (id === 'baxter') void d.baxter.actor.playOnce('jump');
    else void d.player.actor.playOnce('cheer');
    await h.talk([['arianna', P.picked[id]]]);
    if (!h.live) return;
    h.done(def, index);
    // kept for the school (the next steps); stepDone empties `got`, so it goes in after
    quests.found(`pick:${id}`);
  }
}
