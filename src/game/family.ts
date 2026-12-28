// The family lives in the house: Mom stirs at the counter, Dad reads in the armchair, Lilah plays in the
// playroom, and on visit days Djadju and Babcia chat in the living room. They say hello when Arianna comes
// near (one wave and one short line, then a rest), and each has one warm thing to do together through the
// home's action button: Mom, Djadju and Babcia a hug, Dad a high five, Lilah a game of clapping.
//
// Rules this file keeps (the brief, Dec 14, 2026):
//  - never in her way: nobody has a collider; they stand off her paths (family-data.ts SPOTS);
//  - never block the first frame: HomeScene starts as before and calls start(); people pop in with a soft
//    scale-in when their model and clips are ready (the grandparents only load on a visit day);
//  - a person whose model is missing is simply not there (no placeholder stand-in, no button);
//  - her control comes back when the together-action ends, and always within a few seconds (failsafe).
import * as THREE from 'three';
import { heartTexture } from './hearts';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { audio } from '../core/audio';
import { save } from '../core/save';
import type { Stage } from '../core/stage';
import { angleDelta, damp } from '../core/tween';
import type { Actor } from './actor';
import { makeFamily } from './cast';
import { addPackClips, loadClipPack, packEvent, packFit } from './clip-pack';
import type { World } from './collision';
import { ACTIONS, CLOSEUP_AWAY, CLOSEUP_LINE, DAD_BACK, DAD_BEND, DAD_STEP_TO, DAD_STEP_VIA, FAMILY_HEIGHT, FAMILY_IDS, FAMILY_NAME, GREET_COOLDOWN, LINES, NOTICE, REACH, SEAT_UNDER, SPOTS, visitDay, type FamilyId, type Spot } from './family-data';
import { roomAt, type HouseData } from './house-data';
import type { Player } from './player';

type Seq = Generator<void, void, void>;

/** What each person's own clips are, besides the ten contract ones in their model. */
const PACK: Record<FamilyId, string[]> = {
  mom: ['stir', 'hug', 'hug_low'],
  dad: ['read_sit', 'hand_up', 'high_five', 'high_five_low'],
  lilah: ['clap', 'jump', 'hand_up'],
  djadju: ['talk', 'nod', 'hug', 'hug_low'],
  babcia: ['talk', 'nod', 'hug', 'hug_low'],
};
/**
 * The grown-ups' own versions for a child (docs/CLIPS_HANDOFF.md 7): `hug_low` with her `hug` (they start together,
 * the squeeze at 1.05 s) and `high_five_low` with her `high_five` (the slap at 0.58 s at her hand's height, no bow).
 * The distance between their feet (m) for each.
 */
const HUG_LOW_GAP: Partial<Record<FamilyId, number>> = { dad: 0.5, mom: 0.55, djadju: 0.55, babcia: 0.55 };
const HIGH_FIVE_LOW_GAP: Partial<Record<FamilyId, number>> = { dad: 0.68, mom: 0.68, djadju: 0.68, babcia: 0.6 };
/** The clips Arianna needs for the things to do together. */
const HER_PACK = ['hug', 'high_five', 'clap'];

/** A failsafe: no together-action takes her control for longer than this (seconds). */
const MAX_RUN = 9;
const LILAH_SPEED = 0.33;   // m/s (her short legs' walk clip runs at 1.6x at this speed)

interface Bubble { el: HTMLDivElement; t: number; text: string; w: number; h: number }

interface Member {
  id: FamilyId;
  actor: Actor | null;
  /** Where the person lives (Lilah: the first of her stops). */
  home: Spot;
  appear: number;
  /** 1 in the house, 0 while a station close-up has them step out of the picture (eased). */
  shown: number;
  state: 'base' | 'greet' | 'act';
  /** The clip the routine wants while she is not doing a one-shot. */
  want: string;
  timer: number;
  cooldown: number;
  line: number;
  /** Greeting: seconds into it. */
  g: number;
  greeted: boolean;
  /** Target of the floor height (a seat), eased. */
  y: number;
  /** Mom's and Dad's things in their hands. */
  props: THREE.Object3D[];
  bubble: Bubble | null;
  /** Dad's waist bones, when he has them (for bending to meet a smaller person's hand). */
  waist: { h: THREE.Object3D; l: THREE.Object3D; r: THREE.Object3D } | null;
  /** Lilah's stops: where she is going and what she does there. */
  stop: number;
  phase: 'walk' | 'do' | 'rise';
  /** The grandparents' nod timer. */
  nod: number;
  /** The together-action's clip, when this model can play it. */
  can: boolean;
  /** Dad stepping back to his chair after the high five. */
  glide: { x: number; z: number; t: number } | null;
  /** Bending forward at the waist (radians now, 0..1 envelope times the solved angle) to meet a smaller person's hand. */
  lean: number;
  /** Bone rotations as the clip left them, to put back before the next frame (see leanBones). */
  leanSaved: { h: THREE.Quaternion; l: THREE.Quaternion; r: THREE.Quaternion } | null;
  /** Walking somewhere for a quest (in from the front door), or standing where a walk ended: no routine, no hello. */
  walk?: boolean;
  /** Bumped by every walkTo, so an older walk stops when a new one starts. */
  walkId?: number;
  /** Quests: on her way to a quest pose on foot (she stands and talks first): seconds since the talk ended. */
  go?: { t: number; x: number; y: number; z: number; yaw: number; clip: string } | null;
}

/** How a tall person's high-five lines up with Arianna's hand (solved once, from the clips themselves). */
export interface HighFive {
  /** Waist bend (radians) that brings his hand to her hand's height at the slap. */
  theta: number;
  /** Distance between their feet (m) and his sideways shift in her frame (m) so the two right hands meet. */
  gap: number;
  shift: number;
}

export interface FamilyView { id: FamilyId; icon: string; label: string }

export interface FamilyDeps {
  scene: THREE.Scene;
  world: World;
  data: HouseData;
  player: Player;
  stage: Stage;
  camera: () => THREE.Camera;
  /** Hug and high-five effects use the home's spark burst. */
  burst: (at: THREE.Vector3, color: number, n: number) => void;
  /** The grandparents come today even if it is not a visit day (a quest needs them: src/game/quests). */
  visit?: boolean;
}

/** A quest keeps a person still somewhere (Djadju asleep in the armchair): spot, clip, seat height, asleep. */
export interface QuestPose {
  x: number; z: number; yaw: number; clip: string; seat?: number; asleep?: boolean;
  /** In a station's close-up on purpose (Babcia cooking beside her): not shrunk away like others near the work. */
  inShot?: boolean;
}

const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 });

/** The things in their hands: a bowl and a spoon for Mom, a book for Dad (sized for the person). */
function makeBowl(k: number) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0xff9ec4));
  (b.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const batter = new THREE.Mesh(new THREE.CircleGeometry(0.08, 18), mat(0xffe6a8));
  batter.rotation.x = -Math.PI / 2;
  batter.position.y = -0.012;
  g.add(b, batter);
  g.position.set(0, -0.02, 0.06);
  g.scale.setScalar(k);
  g.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = true) : 0));
  return g;
}
function makeSpoon(k: number) {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 8), mat(0xf2e6d0));
  s.position.y = -0.045;
  const t = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mat(0xf2e6d0));
  t.position.y = -0.11;
  g.add(s, t);
  g.scale.setScalar(k);
  return g;
}
function makeBook(k: number) {
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.22), mat(0x6fa8dc));
  a.position.set(0.085, 0, 0);
  const b = a.clone();
  b.position.x = -0.085;
  g.add(a, b);
  g.rotation.x = -1.2;
  g.position.set(0.09, 0.02, 0.05);
  g.scale.setScalar(k);
  return g;
}

/** The three bones that bend a person forward at the waist with the legs left where they are. */
function waistBones(root: THREE.Object3D) {
  const h = root.getObjectByName('hips'), l = root.getObjectByName('thighL'), r = root.getObjectByName('thighR');
  return h && l && r ? { h, l, r } : null;
}

const AX = new THREE.Vector3(1, 0, 0);
/** Bend forward by `a` radians about the hips; the thighs counter-turn so the legs keep their world turn. */
function bendWaist(b: { h: THREE.Object3D; l: THREE.Object3D; r: THREE.Object3D }, a: number) {
  if (Math.abs(a) < 1e-4) return;
  const qh = b.h.quaternion.clone();
  const fwd = new THREE.Quaternion().setFromAxisAngle(AX, a);
  const back = qh.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(AX, -a)).multiply(qh);
  b.h.quaternion.premultiply(fwd);
  b.l.quaternion.premultiply(back);
  b.r.quaternion.premultiply(back);
}

interface Heart { s: THREE.Sprite; v: THREE.Vector3; age: number; life: number }

/** Nobody is hurried: a walk is at most a quarter faster than that person's own (the grandparents used to scurry). */
const pace = (a: Actor, speed: number) => Math.min(speed, (a.clip('walk').speed ?? 1) * 1.25);

export class Family {
  readonly members: Member[] = [];
  private run: { m: Member; gen: Seq; t: number; label: string } | null = null;
  private dt = 1 / 60;
  private disposed = false;
  private hearts: Heart[] = [];
  private heartMat: THREE.SpriteMaterial | null = null;
  private chat = { speaker: 'djadju' as FamilyId, t: 5 };
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  /** A line to say a moment from now (after the hearts have risen). */
  private sayLater: { m: Member; text: string; t: number } | null = null;
  /** True once the grandparents were asked for (visit day, or a quest called them over: arrive()). */
  visiting: boolean;
  /** While true nobody says hello (a quest's speech bubble is up). */
  quiet = false;
  /** A quest's picture: the camera looks at this floor point (set every frame by the quest; null: follow her). */
  look: { x: number; z: number } | null = null;
  /** Column px: hello bubbles stay below this (the quest strip's bottom edge; 0 = no strip). */
  topLimit = 0;
  /** People a quest holds in a pose (no routine, no hello, no together-button), see questPose(). */
  private posed = new Map<FamilyId, QuestPose>();
  /** People who turn to face her while a quest talks to her. */
  private facing = new Set<FamilyId>();
  /** Lets a test shorten or lengthen the hug and high-five distances (metres added to the fitted gap). */
  gapTweak = 0;
  /** Solved at load: how Dad bends and stands so his high five meets hers (null: use the plain fitted gap). */
  hf: HighFive | null = null;
  /** The last together-action's contact: who, how far apart the two right hands were (m), their heights. */
  lastHit: { id: FamilyId; hands: number; hisY: number; herY: number } | null = null;

  constructor(private d: FamilyDeps) {
    this.visiting = visitDay(save.day) || !!d.visit;
    for (const id of FAMILY_IDS) {
      if ((id === 'djadju' || id === 'babcia') && !this.visiting) continue;
      this.members.push(this.member(id));
    }
  }

  private member(id: FamilyId): Member {
    const home: Spot = id === 'lilah' ? SPOTS.lilah[0] : (SPOTS[id] as Spot);
    return {
      id, actor: null, home, appear: 0, shown: 1, state: 'base', want: 'idle', timer: 2 + Math.random() * 6, cooldown: 0, line: 0, g: 0, greeted: false,
      y: 0, props: [], bubble: null, stop: 0, phase: 'do', nod: 2 + Math.random() * 2, can: false, glide: null, lean: 0, leanSaved: null, waist: null,
    };
  }

  /**
   * Quests: people who are not in the house today come over now (the grandparents, mid-day). Each one is
   * loaded, pops in just inside the front door (`door`) and walks to their own place. Resolves when they are
   * there (or could not be loaded). Already here: nothing happens.
   */
  async arrive(ids: FamilyId[], door: { x: number; z: number }) {
    const fresh: Member[] = [];
    for (const id of ids) {
      if (this.members.some((m) => m.id === id)) continue;
      const m = this.member(id);
      m.walk = true;
      this.members.push(m);
      fresh.push(m);
    }
    if (!fresh.length) return;
    if (fresh.some((m) => m.id === 'djadju' || m.id === 'babcia')) this.visiting = true;
    const her = this.d.player.actor;
    await Promise.all(fresh.map(async (m, i) => {
      try {
        await this.load(m);
      } catch (e) {
        console.warn(`[art] family: ${m.id} could not be set up`, e);
      }
      const a = m.actor;
      if (!a || this.disposed) { m.walk = false; return; }
      const w = this.d.world;
      const start = w.nearestFree(door.x + (i - (fresh.length - 1) / 2) * 0.55, door.z);
      a.object.position.set(start.x, 0, start.z);
      a.yaw = Math.PI;   // in from the south door, facing into the house
      const goal = { x: m.home.x, z: m.home.z };
      const route = w.clearLine(a.object.position, goal) ? [goal] : [...w.path(a.object.position, goal), goal];
      for (const leg of route) {
        if (this.disposed) return;
        await a.moveTo(leg.x, leg.z, pace(a, 1.15), w);
      }
      a.stop();
      a.yaw = m.home.yaw;
      m.walk = false;
      this.setBase(m);
    }));
    if (!this.disposed) {
      await addPackClips(her, HER_PACK);
      for (const m of fresh) if (m.actor) m.can = this.canAct(m);
    }
  }

  /**
   * Quests: walk someone to (x, z) along the floor (no routine meanwhile); resolves when there (or when another
   * walkTo or stopWalk takes over). `stay`: they stand there afterwards (no routine, no quest pose) until the next
   * walkTo or stopWalk.
   */
  async walkTo(id: FamilyId, x: number, z: number, speed = 1.2, stay = false) {
    const m = this.members.find((q) => q.id === id), a = m?.actor;
    if (!m || !a) return;
    const my = (m.walkId = (m.walkId ?? 0) + 1);
    m.walk = true;
    speed = pace(a, speed);
    if (m.bubble) m.bubble.el.hidden = true;
    const w = this.d.world, goal = w.nearestFree(x, z);
    // someone standing in furniture (Mom at her counter) first steps out of it, free of the colliders
    const p0 = a.object.position, out = w.nearestFree(p0.x, p0.z);
    if (Math.hypot(out.x - p0.x, out.z - p0.z) > 0.02) {
      await a.moveTo(out.x, out.z, speed, null);
      if (this.disposed || m.walkId !== my) return;
    }
    const route = w.clearLine(a.object.position, goal) ? [goal] : [...w.path(a.object.position, goal), goal];
    for (const leg of this.roundHer(a.object.position, route)) {
      if (this.disposed || m.walkId !== my) return;
      await a.moveTo(leg.x, leg.z, speed, w);
    }
    if (m.walkId === my && !stay) m.walk = false;
  }

  /** The route with a step to the side where it would go right through Arianna (as she stands when they set off). */
  private roundHer(from: { x: number; z: number }, route: { x: number; z: number }[]) {
    const w = this.d.world, h = this.d.player.pos, out: { x: number; z: number }[] = [];
    let at = { x: from.x, z: from.z };
    for (const leg of route) {
      const dx = leg.x - at.x, dz = leg.z - at.z, len = Math.hypot(dx, dz);
      if (len > 0.3) {
        const u = ((h.x - at.x) * dx + (h.z - at.z) * dz) / (len * len);
        const off = ((h.x - at.x) * dz - (h.z - at.z) * dx) / len;   // which side of the line she is on
        if (u > 0 && u < 1 && Math.abs(off) < 0.5) {
          for (const s of [off > 0 ? -1 : 1, off > 0 ? 1 : -1]) {
            const by = { x: h.x + (dz / len) * s * 0.62, z: h.z - (dx / len) * s * 0.62 };
            if (!w.clearLine(at, by) || !w.clearLine(by, leg)) continue;
            out.push(by);
            break;
          }
        }
      }
      out.push(leg);
      at = leg;
    }
    return out;
  }

  /** Quests: end a walkTo (or a stay) now: back to their own day, or their quest pose. */
  stopWalk(id: FamilyId) {
    const m = this.members.find((q) => q.id === id);
    if (!m?.actor || !m.walk) return;
    m.walkId = (m.walkId ?? 0) + 1;
    m.walk = false;
    m.actor.stop();
  }

  /** Quests: is someone walking (or standing where a walk ended)? */
  walking(id: FamilyId) {
    return !!this.members.find((q) => q.id === id)?.walk;
  }

  /** Quests: someone's floor position (null: not loaded). */
  posOf(id: FamilyId) {
    const a = this.actorOf(id);
    return a ? { x: a.object.position.x, z: a.object.position.z } : null;
  }

  // ------------------------------------------------------------------ loading (in the background)
  /** Load everyone, one at a time (so no frame is blocked for long); resolves when all are there or failed. */
  async start() {
    const her = this.d.player.actor;
    for (const m of this.members.slice()) {   // a copy: people who arrive meanwhile (arrive()) load themselves
      if (this.disposed) return;
      if (m.actor) continue;
      try {
        await this.load(m);
      } catch (e) {
        console.warn(`[art] family: ${m.id} could not be set up`, e);
      }
      await new Promise((r) => setTimeout(r, 30));
    }
    if (this.disposed) return;
    await addPackClips(her, HER_PACK);
    for (const m of this.members) if (m.actor) m.can = this.canAct(m);
    try {
      await this.solveHighFive();
    } catch (e) {
      console.warn('[family] high-five fit failed, using the plain distance', e);
    }
  }

  /** Where the right hand is (own frame, metres) at `t` s into a pack clip, for each waist bend in `bends`. */
  private async handsAt(actor: Actor, clip: string, t: number, bends: number[]) {
    const pack = await loadClipPack();
    const c = pack?.clipsFor(actor.model, actor.sidecar.height ?? 1.2, actor.name, [clip])?.[0];
    if (!c) return null;
    const holder = new THREE.Group();
    const copy = SkeletonUtils.clone(actor.model);
    holder.add(copy);
    const mixer = new THREE.AnimationMixer(copy);
    const act = mixer.clipAction(c);
    act.play();
    act.time = t;
    mixer.update(0);
    const b = waistBones(copy), sock = copy.getObjectByName('socket_hand_R');
    if (!sock) return null;
    const keep = b ? { h: b.h.quaternion.clone(), l: b.l.quaternion.clone(), r: b.r.quaternion.clone() } : null;
    return bends.map((a) => {
      if (b && keep) { b.h.quaternion.copy(keep.h); b.l.quaternion.copy(keep.l); b.r.quaternion.copy(keep.r); bendWaist(b, a); }
      holder.updateMatrixWorld(true);
      return sock.getWorldPosition(new THREE.Vector3());
    });
  }

  /**
   * Dad is a head and a half taller than she is, so at the slap his hand is far above hers. He bends at the
   * waist (the angle is found here, by measuring both clips) until the two right hands are at one height, and
   * the gap and sideways shift that put the hands together come out of the same measurement.
   */
  private async solveHighFive() {
    const dad = this.members.find((m) => m.id === 'dad')?.actor;
    if (!dad) return;
    const slap = packEvent('high_five', 'slap') ?? 0.58;
    const hers = (await this.handsAt(this.d.player.actor, 'high_five', slap, [0]))?.[0];
    const bends = Array.from({ length: 32 }, (_, i) => i * 0.04);
    const his = await this.handsAt(dad, 'high_five', slap, bends);
    if (!hers || !his) return;
    let best = 0;
    for (let i = 1; i < his.length; i++) if (Math.abs(his[i].y - hers.y) < Math.abs(his[best].y - hers.y)) best = i;
    // he bends DAD_BEND of the way to her hand's height (a full bow looks silly; the sparkle covers the rest)
    const at = Math.min(bends.length - 1, Math.round((bends[best] * DAD_BEND) / 0.04));
    const h = his[at];
    this.hf = { theta: bends[best], gap: hers.z + h.z, shift: hers.x + h.x };
  }

  private async load(m: Member) {
    const actor = await makeFamily(m.id);
    if (!actor || this.disposed) return;
    const names = await addPackClips(actor, PACK[m.id]);
    if (this.disposed) return;
    const k = (actor.sidecar.height ?? FAMILY_HEIGHT[m.id]) / 1.2;
    // things in their hands (the clips are made for them: stir holds a bowl and a spoon, read_sit a book)
    const sock = (s: 'L' | 'R') => actor.model.getObjectByName('socket_hand_' + s);
    if (m.id === 'mom' && names.includes('stir')) {
      const bowl = makeBowl(k), spoon = makeSpoon(k);
      sock('L')?.add(bowl);
      sock('R')?.add(spoon);
      m.props.push(bowl, spoon);
    }
    if (m.id === 'dad' && names.includes('read_sit')) {
      const book = makeBook(k);
      sock('L')?.add(book);
      m.props.push(book);
    }
    m.actor = actor;
    if (m.id === 'dad') m.waist = waistBones(actor.model);
    const h = m.home;
    actor.object.position.set(h.x, 0, h.z);
    actor.yaw = h.yaw;
    actor.object.scale.setScalar(0.01);
    actor.object.visible = true;
    this.d.scene.add(actor.object);
    m.bubble = this.makeBubble();
    this.setBase(m);
    actor.update(0);
    m.can = this.canAct(m);
  }

  private canAct(m: Member) {
    const a = m.actor, her = this.d.player.actor;
    if (!a) return false;
    if (m.id === 'lilah') return a.has('clap') && a.has('jump') && her.has('clap');
    if (m.id === 'dad') return a.has('high_five') && a.has('read_sit') && her.has('high_five');
    return a.has('hug') && her.has('hug');
  }

  // ------------------------------------------------------------------ bubbles and hearts
  private makeBubble(): Bubble {
    const el = document.createElement('div');
    el.className = 'fam-bubble';
    el.hidden = true;
    const c = this.d.stage.container;
    c.insertBefore(el, c.querySelector('.hud'));
    return { el, t: 0, text: '', w: 0, h: 0 };
  }

  /** A quest moment: a person says a short line in their bubble now (not while a quest holds them in a pose). */
  react(id: FamilyId, text: string, secs = 2.2) {
    const m = this.members.find((x) => x.id === id);
    if (!m?.actor || this.posed.has(id) || m.shown < 1 || m.appear < 1) return false;
    this.say(m, text, secs);
    return true;
  }

  /** Hide every hello bubble now (a quest line is starting). */
  hush() {
    for (const m of this.members) if (m.bubble && !m.bubble.el.hidden) { m.bubble.el.hidden = true; m.bubble.t = 0; }
  }

  private say(m: Member, text: string, secs = 2.6) {
    const b = m.bubble;
    if (!b) return;
    b.text = text;
    b.t = secs;
    b.el.textContent = text;
    b.el.hidden = false;
    b.w = b.el.offsetWidth;
    b.h = b.el.offsetHeight;
    // the tablet's round button floats over the picture on the right: the words keep clear of it
    this.keepOff = null;
    const btn = document.querySelector<HTMLElement>('.ipad-btn'), box = b.el.offsetParent?.getBoundingClientRect();
    if (btn && !btn.hidden && btn.offsetWidth && box) {
      const q = btn.getBoundingClientRect(), k = this.d.stage.width / Math.max(1, box.width);
      this.keepOff = { x: (q.left - box.left) * k, y: (q.top - box.top) * k, b: (q.bottom - box.top) * k };
    }
    b.el.classList.remove('in');
    void b.el.offsetWidth;
    b.el.classList.add('in');
  }

  private keepOff: { x: number; y: number; b: number } | null = null;

  private placeBubbles(dt: number) {
    const st = this.d.stage, cam = this.d.camera(), play = st.playRect();
    for (const m of this.members) {
      const b = m.bubble;
      if (!b || b.el.hidden) continue;
      b.t -= dt;
      if (b.t <= 0 || !m.actor) { b.el.hidden = true; continue; }
      b.el.classList.toggle('out', b.t < 0.25);
      const p = m.actor.object.position, h = (m.actor.sidecar.height ?? FAMILY_HEIGHT[m.id]) * (this.seated(m) ? 0.76 : 1);
      this.v.set(p.x, p.y + h + 0.05, p.z).project(cam);
      if (this.v.z > 1) { b.el.hidden = true; continue; }
      const hx = ((this.v.x + 1) / 2) * st.width, hy = ((1 - this.v.y) / 2) * st.height;
      let side = false;
      let x = hx - b.w / 2, y = hy - b.h - 14;
      const top = Math.max(play.y + 4, this.topLimit);   // never under the quest strip
      if (y < top) {
        // no room above the head (a person far up the screen): beside the head instead, so it never covers the face
        side = true;
        y = Math.max(top, hy - 4);
        x = hx + 34;
        if (x + b.w > st.width - 8) x = hx - 34 - b.w;
      }
      x = Math.max(8, Math.min(st.width - 8 - b.w, x));
      y = Math.min(y, play.y + play.h - b.h - 4);
      const off = this.keepOff;
      if (off && x + b.w > off.x - 6 && y + b.h > off.y - 6 && y < off.b + 6) x = Math.max(8, off.x - 6 - b.w);
      b.el.style.left = `${x.toFixed(1)}px`;
      b.el.style.top = `${y.toFixed(1)}px`;
      b.el.style.setProperty('--tail', `${Math.max(14, Math.min(b.w - 14, hx - x)).toFixed(1)}px`);
      b.el.classList.toggle('side', side);
    }
  }

  /** A little burst of hearts rising from a point. */
  private heartsAt(at: THREE.Vector3, n = 9) {
    if (!this.heartMat) this.heartMat = new THREE.SpriteMaterial({ map: heartTexture(), transparent: true, depthWrite: false, toneMapped: false });
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(this.heartMat.clone());
      s.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.7, Math.random() * 0.2, (Math.random() - 0.5) * 0.3));
      s.scale.setScalar(0.01);
      s.renderOrder = 10;
      this.d.scene.add(s);
      this.hearts.push({ s, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3), age: -i * 0.04, life: 1.3 + Math.random() * 0.4 });
    }
  }

  private updateHearts(dt: number) {
    for (const h of this.hearts) {
      h.age += dt;
      if (h.age < 0) continue;
      h.s.position.addScaledVector(h.v, dt);
      const k = h.age / h.life;
      h.s.scale.setScalar(0.22 * Math.min(1, h.age * 7) * (1 + 0.15 * Math.sin(h.age * 9)));
      (h.s.material as THREE.SpriteMaterial).opacity = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
    }
    for (const h of this.hearts.filter((h) => h.age >= h.life)) {
      this.d.scene.remove(h.s);
      (h.s.material as THREE.Material).dispose();
    }
    this.hearts = this.hearts.filter((h) => h.age < h.life);
  }

  // ------------------------------------------------------------------ everyday routines
  private her() {
    return this.d.player.pos;
  }

  /** Sitting down now (in the chair or on a beanbag), not standing up for an action. */
  private seated(m: Member) {
    if (m.state === 'act') return false;
    if (m.id === 'dad') return true;
    return m.id === 'lilah' && m.phase === 'do' && SPOTS.lilah[m.stop].seat !== undefined;
  }

  private dist(m: Member) {
    const a = m.actor!.object.position, p = this.her();
    return Math.hypot(a.x - p.x, a.z - p.z);
  }

  /** The seat height a clip is made for on this person (m above the floor of the sitting surface). */
  private seatOf(m: Member, clip: string) {
    const a = m.actor!;
    const under = SEAT_UNDER[m.id];
    if (under !== undefined && (clip === 'sit' || clip === 'read_sit' || clip === 'hand_up')) return under;   // measured (family-data.ts)
    if (clip === 'sit') return a.sidecar.seat_height ?? 0.2 * (a.sidecar.height ?? 1);
    return packFit(a, clip)?.seat ?? 0.2;
  }

  /** The floor height a person sits at for the clip they play now (0 = standing). */
  private seatY(m: Member, clip: string, seat?: number) {
    if (seat === undefined) return 0;
    return Math.max(-0.12, Math.min(0.32, seat - this.seatOf(m, clip)));
  }

  /** Put a person into the routine's first state (after loading and after an action). */
  private setBase(m: Member) {
    const a = m.actor!;
    switch (m.id) {
      case 'mom': m.want = 'stir'; break;
      case 'dad': m.want = a.has('read_sit') ? 'read_sit' : 'sit'; m.y = this.seatY(m, m.want, m.home.seat); break;
      case 'lilah': this.lilahStop(m, 0); break;
      default: m.want = this.chat.speaker === m.id ? 'talk' : 'idle';
    }
    a.rest = m.want;
    a.play(m.want, 1, 0);
    a.object.position.y = m.id === 'dad' || (m.id === 'lilah' && m.home.seat !== undefined) ? m.y : 0;
  }

  /** Lilah goes (or is) at stop i: sits on a beanbag, claps, or jumps. */
  private lilahStop(m: Member, i: number) {
    const stops = SPOTS.lilah;
    m.stop = i;
    const s = stops[i];
    m.phase = 'do';
    m.timer = s.seat !== undefined ? 6 + Math.random() * 3 : 2.2 + Math.random() * 1.5;
    m.want = s.seat !== undefined ? 'sit' : i % 2 === 1 ? 'clap' : 'idle';
    m.y = this.seatY(m, 'sit', s.seat);
  }

  private routine(m: Member, dt: number) {
    const a = m.actor!;
    switch (m.id) {
      case 'mom': {
        m.timer -= dt;
        if (m.timer <= 0) {
          // now and then she turns to look around the kitchen, then goes back to stirring
          m.want = m.want === 'stir' ? 'look_around' : 'stir';
          m.timer = m.want === 'stir' ? 8 + Math.random() * 7 : 3.4;
        }
        break;
      }
      case 'lilah': this.lilahRoutine(m, dt); break;
      case 'djadju':
      case 'babcia': {
        m.want = this.chat.speaker === m.id ? 'talk' : 'idle';
        if (m.want === 'idle') {
          m.nod -= dt;
          if (m.nod <= 0 && !a.busy) {
            m.nod = 2.4 + Math.random() * 2;
            void a.playOnce('nod');
          }
        }
        break;
      }
      default: break;
    }
  }

  private lilahRoutine(m: Member, dt: number) {
    const a = m.actor!;
    const stops = SPOTS.lilah;
    if (m.phase === 'do') {
      m.timer -= dt;
      if (m.timer <= 0) {
        // on to the next stop along the row and back (0 1 2 3 2 1 0 ...)
        const order = [0, 1, 2, 3, 2, 1];
        const next = order[(order.indexOf(m.stop) + 1) % order.length];
        // from a beanbag she first stands up
        m.stop = next;
        m.y = 0;
        m.want = 'idle';
        m.phase = 'rise';
        m.timer = 0.4;
      }
    } else if (m.phase === 'rise') {
      m.timer -= dt;
      if (m.timer <= 0) {
        const s = stops[m.stop];
        m.phase = 'walk';
        void a.moveTo(s.x, s.z, LILAH_SPEED, null);
      }
    } else if (m.phase === 'walk') {
      const s = stops[m.stop];
      if (!a.moving) {
        if (Math.hypot(a.object.position.x - s.x, a.object.position.z - s.z) > 0.1) void a.moveTo(s.x, s.z, LILAH_SPEED, null);
        else {
          this.lilahStop(m, m.stop);
        }
      }
    }
    // she settles to face the way the stop faces
    if (m.phase === 'do' && !a.busy) a.turnTo(stops[m.stop].yaw, dt, 4);
  }

  // ------------------------------------------------------------------ frame
  /** `calm`: a station or the bedtime is going on (nobody greets her then). */
  update(dt: number, calm: boolean, closeUp: THREE.Vector3 | null = null) {
    this.dt = dt;
    // the grandparents take turns to talk
    this.chat.t -= dt;
    if (this.chat.t <= 0) {
      this.chat.speaker = this.chat.speaker === 'djadju' ? 'babcia' : 'djadju';
      this.chat.t = 5 + Math.random() * 3;
    }
    for (const m of this.members) {
      const a = m.actor;
      if (!a) continue;
      // a station close-up: whoever is near the work shrinks away (and is not there to block it, or to
      // load in front of it) and comes back when it is over
      const gone = !!closeUp && !this.posed.get(m.id)?.inShot && this.inCloseUp(a.object.position, closeUp);
      if (gone && m.appear === 0) m.shown = 0;   // loaded while a close-up is open: never pops in front of the work
      const shown0 = m.shown;
      m.shown = gone ? Math.max(0, m.shown - dt / 0.25) : Math.min(1, m.shown + dt / 0.4);
      if (m.appear < 1 || m.shown !== shown0) {
        m.appear = Math.min(1, m.appear + (gone ? 0 : dt / 0.6));
        // a soft pop-in (ease out with a little overshoot)
        const x = m.appear - 1, k = m.shown * m.shown * (3 - 2 * m.shown);
        a.object.scale.setScalar(Math.max(0.01, (1 + 2.2 * x * x * x + 1.2 * x * x) * k));
        a.object.visible = k > 0.01;
        if (m.shown < 1 && m.bubble) m.bubble.el.hidden = true;
      }
      const pose = this.posed.get(m.id);
      if (m.walk) { if (m.bubble && !m.bubble.el.hidden) m.bubble.el.hidden = true; }
      else if (m.go && pose && this.run?.m !== m) this.updateGo(m, dt);
      else if (pose && this.run?.m !== m) this.holdPose(m, pose, dt);
      else if (this.run?.m !== m) this.everyday(m, dt, calm);
      this.stepActor(m, dt);
      if (m.actor) m.actor.dozing = !!pose?.asleep;
      if (pose?.asleep) this.droop(m);
      // eased height (a seat) and, for a seated person, the seat clip's own height
      const y = a.object.position.y;
      a.object.position.y = y + (this.targetY(m) - y) * damp(12, dt);
    }
    if (this.run) {
      this.run.t += dt;
      let done = false;
      try {
        done = this.run.t > MAX_RUN || !!this.run.gen.next().done;
      } catch (e) {
        console.warn('[family] together-action failed', e);
        done = true;
      }
      if (done) this.finish();
    }
    if (this.sayLater && (this.sayLater.t -= dt) <= 0) {
      this.say(this.sayLater.m, this.sayLater.text, 2.2);
      this.sayLater = null;
    }
    this.updateHearts(dt);
    this.placeBubbles(dt);
  }

  /** In the picture of a close-up of `work`: near it, or on the line of sight from the camera to it (along the floor). */
  private inCloseUp(p: THREE.Vector3, work: THREE.Vector3) {
    if (Math.hypot(p.x - work.x, p.z - work.z) < CLOSEUP_AWAY) return true;
    const c = this.d.camera().position;
    const dx = work.x - c.x, dz = work.z - c.z, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? Math.min(1, Math.max(0, ((p.x - c.x) * dx + (p.z - c.z) * dz) / l2)) : 0;
    return Math.hypot(p.x - (c.x + dx * t), p.z - (c.z + dz * t)) < CLOSEUP_LINE;
  }

  /** Actor.update, with Dad's waist bend (if any) put on after the clip and taken off again before the next frame. */
  private stepActor(m: Member, dt: number) {
    const a = m.actor!, b = m.waist;
    if (b && m.leanSaved) {
      b.h.quaternion.copy(m.leanSaved.h);
      b.l.quaternion.copy(m.leanSaved.l);
      b.r.quaternion.copy(m.leanSaved.r);
      m.leanSaved = null;
    }
    a.update(dt);
    if (b && Math.abs(m.lean) > 1e-3) {
      m.leanSaved = { h: b.h.quaternion.clone(), l: b.l.quaternion.clone(), r: b.r.quaternion.clone() };
      bendWaist(b, m.lean);
    }
  }

  private targetY(m: Member) {
    const a = m.actor!;
    const pose = this.posed.get(m.id);
    if (m.walk) return 0;
    if (m.go) return m.go.y;
    if (pose && m.state !== 'act') return this.seatY(m, pose.clip, pose.seat);
    if (m.state === 'act') return m.y;
    const seatedClip = a.current === 'hand_up' || a.current === 'sit' || a.current === 'read_sit' ? a.current : m.want;
    if (m.id === 'dad') return this.seatY(m, seatedClip, m.home.seat);
    if (m.id === 'lilah') {
      const s = SPOTS.lilah[m.stop];
      return m.phase === 'do' && s.seat !== undefined ? this.seatY(m, seatedClip === 'hand_up' ? 'hand_up' : 'sit', s.seat) : 0;
    }
    return 0;
  }

  /** What a person does when nothing special is going on: the routine, noticing her, resting. */
  private everyday(m: Member, dt: number, calm: boolean) {
    const a = m.actor!;
    m.cooldown = Math.max(0, m.cooldown - dt);
    if (m.state === 'greet') {
      this.greeting(m, dt);
      return;
    }
    if (m.glide) {
      m.glide.t += dt;
      const k = Math.min(1, m.glide.t / 0.45), e = k * k * (3 - 2 * k);
      a.object.position.x = m.glide.x + (m.home.x - m.glide.x) * e;
      a.object.position.z = m.glide.z + (m.home.z - m.glide.z) * e;
      if (k >= 1) m.glide = null;
    }
    this.routine(m, dt);
    if (!a.busy && !a.moving && a.current !== m.want) {
      a.rest = m.want;
      a.play(m.want);
    } else if (!a.busy) a.rest = m.want;
    // turn back to the way they face at home (not Lilah while she toddles)
    if (!a.moving && m.id !== 'lilah' && m.phase !== 'walk') a.turnTo(m.home.yaw, dt, 3);
    // a quest talking to her: the person turns to her (a seated one only as far as the seat lets them)
    if (this.facing.has(m.id) && m.state === 'base') {
      const p = this.her(), want = Math.atan2(p.x - a.object.position.x, p.z - a.object.position.z);
      const lim = this.seated(m) ? 0.95 : Math.PI;
      a.turnTo(m.home.yaw + Math.max(-lim, Math.min(lim, angleDelta(m.home.yaw, want))), dt, 9);
    }
    // one hello at a time: a second person waits until the first one's line is gone
    const talking = this.members.some((o) => o !== m && o.bubble && !o.bubble.el.hidden);
    if (m.appear >= 1 && !calm && !this.quiet && !talking && m.cooldown <= 0 && this.dist(m) < NOTICE && this.run === null && !this.d.player.scripted) this.startGreeting(m);
  }

  private startGreeting(m: Member) {
    const a = m.actor!;
    m.state = 'greet';
    m.g = 0;
    m.greeted = false;
    if (a.moving) a.stop();
    const lines = LINES[m.id].greet;
    this.say(m, lines[m.line++ % lines.length], 2.7);
  }

  private greeting(m: Member, dt: number) {
    const a = m.actor!, p = this.her();
    m.g += dt;
    // turn toward her (a seated person only as far as the seat lets them)
    const want = Math.atan2(p.x - a.object.position.x, p.z - a.object.position.z);
    const seated = this.seated(m);
    const baseYaw = m.id === 'lilah' ? SPOTS.lilah[m.stop].yaw : m.home.yaw;
    const limit = seated ? 0.95 : Math.PI;
    const d = Math.max(-limit, Math.min(limit, angleDelta(baseYaw, want)));
    a.turnTo(baseYaw + d, dt, 9);
    if (!m.greeted && m.g > 0.25) {
      m.greeted = true;
      const clip = seated ? 'hand_up' : 'wave';
      if (a.has(clip)) void a.playOnce(clip);
      if (m.id === 'lilah') this.giggle();
    }
    if (m.g > 2.7 && !a.busy) {
      m.state = 'base';
      m.cooldown = GREET_COOLDOWN;
      // a walker picks her walk up again
      if (m.id === 'lilah' && m.phase === 'walk') void a.moveTo(SPOTS.lilah[m.stop].x, SPOTS.lilah[m.stop].z, LILAH_SPEED, null);
    }
  }

  // ------------------------------------------------------------------ the button
  get busy() {
    return this.run !== null;
  }

  /** While a together-action runs the camera looks between the two of them (null: follow her as usual). */
  focus(): THREE.Vector3 | null {
    // a quest asked for a picture with her and one person in it (HomeQuests: the shoe quest's give and its card)
    if (this.look) return this.v2.set(this.look.x, 0, this.look.z);
    const r = this.run;
    if (!r?.m.actor) return null;
    const a = r.m.actor.object.position, p = this.her();
    return this.v2.set((a.x + p.x) / 2, 0, (a.z + p.z) / 2);
  }

  /** The person whose together-button should show now (null: none close enough, or something is going on). */
  near(): FamilyView | null {
    if (this.run) return null;
    const p = this.her();
    let best: Member | null = null, bd = Infinity;
    for (const m of this.members) {
      if (!m.actor || !m.can || m.appear < 1 || this.posed.has(m.id)) continue;
      const a = m.actor.object.position, d = Math.hypot(a.x - p.x, a.z - p.z);
      if (d < REACH[m.id] && d < bd) { best = m; bd = d; }
    }
    return best ? { id: best.id, ...ACTIONS[best.id] } : null;
  }

  /** Start the together-action with a person (the button, or a test). False if it cannot start now. */
  act(id?: FamilyId, force = false) {
    if (this.run) return false;
    const view = id ? null : this.near();
    const m = this.members.find((x) => x.id === (id ?? view?.id));
    if (!m || !m.actor || !m.can || (!force && m.appear < 1) || this.posed.has(m.id)) return false;
    this.d.player.scripted = true;
    m.state = 'act';
    const a = m.actor;
    if (a.moving) a.stop();
    if (m.bubble) m.bubble.el.hidden = true;
    const seq = m.id === 'lilah' ? this.playGame(m) : m.id === 'dad' ? this.highFive(m) : this.hug(m);
    this.run = { m, gen: seq, t: 0, label: ACTIONS[m.id].label };
    return true;
  }

  private finish() {
    const r = this.run;
    this.run = null;
    this.d.player.scripted = false;
    this.d.player.actor.stop();
    if (!r) return;
    const m = r.m, a = m.actor!;
    m.state = 'base';
    m.cooldown = GREET_COOLDOWN;
    for (const p of m.props) p.visible = true;
    m.lean = 0;
    // back to what they were doing, at their own place
    if (m.id === 'dad') {
      m.glide = { x: a.object.position.x, z: a.object.position.z, t: 0 };   // steps back to the chair
      this.setBase(m);
    } else if (m.id === 'lilah') {
      const s = SPOTS.lilah[m.stop];
      if (Math.hypot(a.object.position.x - s.x, a.object.position.z - s.z) < 0.12) this.lilahStop(m, m.stop);
      else { m.phase = 'walk'; m.want = 'idle'; m.y = 0; void a.moveTo(s.x, s.z, LILAH_SPEED, null); }
    } else this.setBase(m);
    if (!a.moving) {
      a.stop();
      a.rest = m.want;
      a.play(m.want);
    }
  }

  // ------------------------------------------------------------------ together-actions (sequences)
  private *wait(sec: number): Seq {
    for (let t = 0; t < sec; t += this.dt) yield;
  }

  private *until(cond: () => boolean, max: number): Seq {
    for (let t = 0; !cond() && t < max; t += this.dt) yield;
  }

  /** The fitted distance between the two people's feet for a pair clip, plus the test tweak. */
  private gap(m: Member, clip: string, base: number) {
    const k = packFit(m.actor!, clip)?.k ?? 1;
    const kHer = packFit(this.d.player.actor, clip)?.k ?? 1;
    return base * ((k + kHer) / 2) + this.gapTweak;
  }

  /** She walks to the spot `gap` from `at` on her side, while both turn to face each other. */
  private *meet(m: Member, at: THREE.Vector3, gap: number, shift = 0, side = false): Seq {
    const her = this.d.player.actor, a = m.actor!;
    const hp = her.object.position;
    const w = this.d.world;
    // Where she stands: a spot `gap` away, moved sideways by `shift` (her own frame) so the two right hands meet.
    // A high five is side-on to the camera (west or east of them, so the hands show in profile); a hug or a game
    // is from the south when she can get there (so the person's face shows), else the nearest free side.
    const spotAt = (ux: number, uz: number) => {
      const psi = Math.atan2(-ux, -uz);
      const x = at.x + ux * gap - Math.cos(psi) * shift, z = at.z + uz * gap + Math.sin(psi) * shift;
      return { x, z, free: w.overlap(x, z, 0.25) < 0.03, walk: Math.hypot(hp.x - x, hp.z - z) };
    };
    const dirs: [number, number][] = side ? [[-1, 0], [1, 0]] : [[0, 1], [-1, 0], [1, 0], [0, -1]];
    const cands = dirs.map(([ux, uz]) => spotAt(ux, uz));
    const roomy = cands.filter((c) => c.free);
    // the first (south) one if it is not a long way round, else the nearest free one
    const pick = side || !(roomy[0] === cands[0] && cands[0].walk < 2.6) ? roomy.sort((p, q) => p.walk - q.walk)[0] ?? cands[0] : cands[0];
    const free = w.nearestFree(pick.x, pick.z);
    const route = w.clearLine({ x: hp.x, z: hp.z }, free) ? [free] : [...w.path({ x: hp.x, z: hp.z }, free), free];
    let leg = 0;
    if (Math.hypot(hp.x - free.x, hp.z - free.z) > 0.05) void her.moveTo(route[0].x, route[0].z, this.d.player.walkSpeed * 1.25, w);
    yield* this.until(() => {
      if (!a.moving) a.faceToward(hp.x, hp.z, this.dt, 10);   // (Dad may still be stepping out of his chair)
      if (her.moving) return false;
      // next leg of the way round (a beanbag, a chair)
      while (++leg < route.length) {
        if (Math.hypot(hp.x - route[leg].x, hp.z - route[leg].z) > 0.06) { void her.moveTo(route[leg].x, route[leg].z, this.d.player.walkSpeed * 1.25, w); return false; }
      }
      return true;
    }, 5);   // (5 s: she may have to come round the sofa or the chair to Dad's step-off)
    her.stop();
    // both stand facing each other square on
    for (let t = 0; t < 0.22; t += this.dt) {
      her.faceToward(a.object.position.x, a.object.position.z, this.dt, 16);
      if (!a.moving) a.faceToward(hp.x, hp.z, this.dt, 16);
      yield;
    }
  }

  /** Where the two right hands (or the two bodies) meet, for effects. */
  private midpoint(m: Member, hands: boolean) {
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const h = (a: Actor) => {
      const o = hands ? a.model.getObjectByName('socket_hand_R') : null;
      return o ? o.getWorldPosition(new THREE.Vector3()) : a.object.position.clone().setY(a.object.position.y + (a.sidecar.height ?? 1) * 0.65);
    };
    p.copy(h(m.actor!));
    q.copy(h(this.d.player.actor));
    return p.add(q).multiplyScalar(0.5);
  }

  /** A short giggle: three quick rising chirps. */
  private giggle() {
    for (const [i, f] of [760, 920, 840].entries()) audio.tone({ freq: f, to: f * 1.18, dur: 0.07, vol: 0.09, type: 'triangle', when: i * 0.085 });
  }

  private *hug(m: Member): Seq {
    const a = m.actor!, her = this.d.player.actor;
    for (const p of m.props) p.visible = false;
    const low = a.has('hug_low') && HUG_LOW_GAP[m.id] !== undefined;
    yield* this.meet(m, a.object.position, low ? HUG_LOW_GAP[m.id]! + this.gapTweak : this.gap(m, 'hug', 0.34));
    const squeeze = packEvent('hug', 'squeeze') ?? 1.05;
    void her.playOnce('hug');
    void a.playOnce(low ? 'hug_low' : 'hug');
    let t = 0;
    let burst = false;
    while (her.busy || a.busy) {
      t += this.dt;
      if (!burst && t >= squeeze) {
        burst = true;
        const c = this.midpoint(m, false);
        const head = (x: Actor) => x.object.position.y + (x.sidecar.height ?? 1) * 0.97;
        this.lastHit = { id: m.id, hands: Math.round(Math.hypot(a.object.position.x - her.object.position.x, a.object.position.z - her.object.position.z) * 100) / 100, hisY: Math.round(head(a) * 100) / 100, herY: Math.round(head(her) * 100) / 100 };
        this.heartsAt(c.setY(Math.max(head(a), head(her)) + 0.3), 10);
        audio.sparkle(0.12);
        audio.pop(0.8, 0.2);
        this.sayLater = { m, text: LINES[m.id].done, t: 0.3 };
      }
      yield;
    }
  }

  private *highFive(m: Member): Seq {
    const a = m.actor!, her = this.d.player.actor;
    // Dad stands up out of the chair and walks out onto the open floor in front of it
    const out = { x: DAD_STEP_TO.x, z: DAD_STEP_TO.z };
    m.y = 0;
    m.want = 'idle';
    for (const p of m.props) p.visible = false;
    a.rest = 'idle';
    a.play('idle', 1, 0.15);
    // over the front of the seat and out onto the open floor south of the chair (family-data.ts)
    // (a brisk step, and she walks to her spot WHILE he does: she used to wait for him, 5.4 s in all)
    const self = this;
    const walk = (function* (): Seq {
      for (const q of [...DAD_STEP_VIA, out]) {
        void a.moveTo(q.x, q.z, 1.9, null);
        yield* self.until(() => !a.moving, 2.5);
      }
      a.stop();
    })();
    const at = new THREE.Vector3(out.x, 0, out.z);
    // his own high five for a child (no bow, the slap at her hand's height); else the bend fitted by solveHighFive
    const low = a.has('high_five_low');
    const meet = low ? this.meet(m, at, (HIGH_FIVE_LOW_GAP[m.id] ?? 0.68) + this.gapTweak, 0, true)
      : this.meet(m, at, this.hf ? this.hf.gap + DAD_BACK + this.gapTweak : this.gap(m, 'high_five', 0.6), this.hf?.shift ?? 0, true);
    for (let wd = false, md = false; ;) {
      if (!wd) wd = !!walk.next().done;
      if (!md) md = !!meet.next().done;
      if (wd && md) break;
      yield;
    }
    // square on again if he got there last
    for (let t = 0; t < 0.15; t += this.dt) {
      her.faceToward(a.object.position.x, a.object.position.z, this.dt, 16);
      a.faceToward(her.object.position.x, her.object.position.z, this.dt, 16);
      yield;
    }
    const slap = packEvent('high_five', 'slap') ?? 0.58;
    void her.playOnce('high_five');
    void a.playOnce(low ? 'high_five_low' : 'high_five');
    let t = 0;
    let hit = false;
    const ss = (e0: number, e1: number, x: number) => { const k = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return k * k * (3 - 2 * k); };
    while (her.busy || a.busy) {
      t += this.dt;
      // he bends down to her (in at the start, held through the slap, out again)
      m.lean = low ? 0 : (this.hf?.theta ?? 0) * DAD_BEND * ss(0.05, 0.4, t) * (1 - ss(0.85, 1.15, t));
      if (!hit && t >= slap) {
        hit = true;
        const c = this.midpoint(m, true);
        const hh = (x: Actor) => x.model.getObjectByName('socket_hand_R')?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
        const ha = hh(a), hb = hh(her);
        this.lastHit = { id: m.id, hands: Math.round(ha.distanceTo(hb) * 100) / 100, hisY: Math.round(ha.y * 100) / 100, herY: Math.round(hb.y * 100) / 100 };
        this.d.burst(c, 0xffe27a, 22);
        audio.pop(1.5, 0.3);
        audio.ding(1.3);
        this.say(m, LINES.dad.done, 1.9);
      }
      yield;
    }
    // she is free at once; he walks back the way he came (to the front of the seat, not through the chair), then sits down again
    this.d.player.scripted = false;
    for (const q of [...DAD_STEP_VIA].reverse()) {
      void a.moveTo(q.x, q.z, 1.6, null);
      yield* this.until(() => !a.moving, 2.5);
    }
    a.stop();
  }

  private *playGame(m: Member): Seq {
    const a = m.actor!, her = this.d.player.actor;
    // she is standing first (on the beanbag's top if that is where she was: it is soft and fun to bounce on)
    m.y = SPOTS.lilah[m.stop].seat ?? 0;
    if (m.phase !== 'do') m.y = 0;
    a.rest = 'idle';
    a.play('idle', 1, 0.15);
    yield* this.wait(0.2);
    yield* this.meet(m, a.object.position, 0.8);
    // clap together: four claps
    a.rest = 'clap';
    a.play('clap', 1, 0.1);
    her.play('clap', 1, 0.1);
    this.giggle();
    for (let t = 0, n = 0; t < 1.3; t += this.dt) {
      if (t >= n * 0.5 + 0.25) { n++; audio.pop(1.9, 0.12); }
      her.faceToward(a.object.position.x, a.object.position.z, this.dt, 10);
      a.faceToward(her.object.position.x, her.object.position.z, this.dt, 10);
      yield;
    }
    // then a happy jump for Lilah and a cheer for Arianna
    a.rest = 'idle';
    void a.playOnce('jump');
    void her.playOnce('cheer');
    this.heartsAt(this.midpoint(m, false).setY(1.1), 6);
    audio.sparkle(0.1);
    this.giggle();
    this.say(m, LINES.lilah.done, 1.8);
    yield* this.until(() => !a.busy, 2);   // her cheer may run on a moment after she has control again
    a.stop();
  }

  // ------------------------------------------------------------------ quests (src/game/quests)
  /** A person's model, once loaded (null before, or when they are not at home today). */
  actorOf(id: FamilyId): Actor | null {
    return this.members.find((m) => m.id === id)?.actor ?? null;
  }

  /** Shown in the house now (loaded, popped in, not stepped out of a close-up). */
  shownNow(id: FamilyId) {
    const m = this.members.find((x) => x.id === id);
    return !!m?.actor && m.appear >= 1 && m.shown > 0.5 && m.actor.object.visible;
  }

  /** The top of a person's head (world), sitting or standing. */
  headOf(id: FamilyId, out = new THREE.Vector3()): THREE.Vector3 | null {
    const m = this.members.find((x) => x.id === id);
    if (!m?.actor) return null;
    const p = m.actor.object.position, pose = this.posed.get(id);
    const h = (m.actor.sidecar.height ?? FAMILY_HEIGHT[id]) * (this.seated(m) || (pose && pose.seat !== undefined) ? 0.76 : 1);
    return out.set(p.x, p.y + h, p.z);
  }

  /** Hold a person in a pose for a quest (null: back to their own day, at their own place). */
  questPose(id: FamilyId, pose: QuestPose | null) {
    const m = this.members.find((x) => x.id === id);
    if (m?.go) { m.go = null; if (m.walk) this.stopWalk(id); }
    if (pose) this.posed.set(id, pose);
    else if (this.posed.delete(id) && m?.actor) {
      // back home with a soft pop, as if they had walked there
      m.actor.object.position.set(m.home.x, 0, m.home.z);
      m.actor.yaw = m.home.yaw;
      m.appear = 0.5;
      m.state = 'base';
      this.setBase(m);
    }
    if (pose && m?.actor) {
      if (m.bubble) m.bubble.el.hidden = true;
      m.state = 'base';
      m.actor.object.position.set(pose.x, this.seatY(m, pose.clip, pose.seat), pose.z);
      m.actor.yaw = pose.yaw;
    }
  }

  /**
   * The same, on foot when she can see them: they stay for what is said and then walk there (nobody blinks away in
   * front of her while still talking). Someone out of the picture is simply there.
   */
  questGo(id: FamilyId, pose: QuestPose) {
    const m = this.members.find((x) => x.id === id), a = m?.actor;
    const p = a?.object.position;
    const far = p ? Math.hypot(p.x - pose.x, p.z - pose.z) : 0;
    if (!m || !a || !p || pose.seat !== undefined || pose.asleep || this.posed.has(id) || far < 0.6 || !this.shownNow(id) || !this.onScreen(p)) { this.questPose(id, pose); return; }
    this.posed.set(id, pose);
    if (m.bubble) m.bubble.el.hidden = true;
    m.state = 'base';
    // (someone sitting stays sitting for the talk, and gets up to go)
    m.go = { t: 0, x: p.x, y: p.y > 0.03 ? p.y : 0, z: p.z, yaw: a.yaw, clip: p.y > 0.03 ? 'sit' : 'idle' };
  }

  private onScreen(p: THREE.Vector3) {
    const q = p.clone().setY(0.8).project(this.d.camera());
    return q.z < 1 && Math.abs(q.x) < 1.15 && Math.abs(q.y) < 1.1;
  }

  /** Before setting off: standing where they are, turned to her while the quest talks. */
  private updateGo(m: Member, dt: number) {
    const g = m.go!, pose = this.posed.get(m.id);
    if (!pose) { m.go = null; return; }
    this.holdPose(m, { x: g.x, z: g.z, yaw: g.yaw, clip: g.clip }, dt);
    g.t = this.quiet ? 0 : g.t + dt;
    if (g.t < 0.35) return;
    m.walk = true;
    m.actor!.rest = 'idle';
    void this.walkTo(m.id, pose.x, pose.z, 1.5).then(() => { if (m.go === g) m.go = null; });
  }

  /** People who turn to her while a quest talks (an empty list: nobody). */
  faceHer(ids: FamilyId[]) {
    this.facing = new Set(ids);
  }

  /** A quick one-shot clip on a person (wave, cheer, nod...), if their model has it. */
  playOnce(id: FamilyId, clip: string) {
    const a = this.actorOf(id);
    if (a?.has(clip)) return a.playOnce(clip);
    return Promise.resolve();
  }

  private holdPose(m: Member, pose: QuestPose, dt: number) {
    const a = m.actor!;
    if (m.bubble && !m.bubble.el.hidden) m.bubble.el.hidden = true;
    a.object.position.x = pose.x;
    a.object.position.z = pose.z;
    if (this.facing.has(m.id) && !pose.asleep) a.faceToward(this.her().x, this.her().z, dt, 6);
    else a.turnTo(pose.yaw, dt, 6);
    if (!a.busy && !a.moving && a.current !== pose.clip) {
      a.rest = pose.clip;
      a.play(pose.clip);
    } else if (!a.busy) a.rest = pose.clip;
  }

  /** Asleep in a chair: the head drops forward and to one side (put back by Actor.update before the next clip frame). */
  private droop(m: Member) {
    const head = m.actor!.model.getObjectByName('head');
    if (head) {
      head.rotateX(0.5);
      head.rotateZ(0.22);
    }
  }

  // ------------------------------------------------------------------ test hooks
  /** Each person: id, room, place, state, the clip, whether loaded, the screen box (column px) and the bubble. */
  describe(withBox = true) {
    const hit = this.lastHit;
    const st = this.d.stage, cam = this.d.camera();
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const r3 = (n: number) => Math.round(n * 1000) / 1000;
    const near = this.near();
    return this.members.map((m) => {
      const a = m.actor;
      const base = { id: m.id, hf: m.id === 'dad' ? this.hf : null, hit: hit?.id === m.id ? hit : null, name: FAMILY_NAME[m.id], loaded: !!a, visible: !!a && a.object.visible && m.appear >= 1, can: m.can, button: near?.id === m.id };
      if (!a) return { ...base, room: null, x: 0, y: 0, z: 0, yaw: 0, state: 'unloaded', clip: '', box: null, bubble: null };
      const box = new THREE.Box3();
      if (withBox) box.setFromObject(a.object, true);
      else box.set(new THREE.Vector3(), new THREE.Vector3());
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const v = new THREE.Vector3();
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
        const x = ((v.x + 1) / 2) * st.width, y = ((1 - v.y) / 2) * st.height;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const p = a.object.position;
      return {
        ...base,
        room: roomAt(this.d.data, p.x, p.z)?.id ?? null,
        x: r3(p.x), y: r3(p.y), z: r3(p.z), yaw: r3(a.yaw),
        state: this.run?.m === m ? 'action:' + this.run.label : m.state === 'greet' ? 'greeting' : m.id === 'lilah' ? m.phase : 'base',
        clip: a.current,
        box: withBox ? { x: r1(x0), y: r1(y0), w: r1(x1 - x0), h: r1(y1 - y0) } : null,
        bubble: m.bubble && !m.bubble.el.hidden ? m.bubble.text : null,
      };
    });
  }

  dispose() {
    this.disposed = true;
    for (const m of this.members) m.bubble?.el.remove();
    for (const h of this.hearts) (h.s.material as THREE.Material).dispose();
    this.hearts = [];
    this.heartMat?.dispose();
  }
}
