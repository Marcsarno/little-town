// The gym class (docs/places/dojo.md, docs/DOJO_COMBOS.md). Portrait. One visit = one class of about two
// minutes that always moves forward and can never be failed:
//   1 bow in: the class kneels in a line, Coach Rafa says hello, one big Bow button, everyone bows;
//   2 warm-up: two moves (break-fall, forward roll, shrimp, bridge, picked by class number); the coach shows
//     each (Leo shows the roll), then the class does it with her: a ring closes on the big beat button and
//     she taps; a wide window counts (Perfect / Good); no tap = the coach counts again slower, and after two
//     misses the move plays anyway;
//   3 Bag time: she stands in guard at the bag, the coach beside it, the class shadow-boxing behind. For now
//     a stand-in for the real mini-game (pads and called combos, another builder): every tap throws a
//     jab-cross, the bag rocks at each strike's contact, a few rounds, then hands down;
//   4 bow out: line up, bow; the stripe just appears on her belt with a sparkle, the class claps; the card
//     says "Stripe N of 4!". With four stripes the class ends with the next belt instead: her belt changes
//     colour and the card says "Yellow belt!". No ceremony, nobody ties anything.
// Test hook window.__dojo: state(), boxes(), tap(), hit(clips), skipStep(), fastForward(s), setProgress(p).
import * as THREE from 'three';
import type { Capture } from '../../core/input';
import { Daylight } from '../../core/lights';
import { save } from '../../core/save';
import { TOP_BAND } from '../../core/stage';
import { packEvent, packFit, packInfo } from '../../game/clip-pack';
import { Fx } from '../../game/fx';
import type { GameScene } from '../../game/scene-manager';
import type { PlaceContext } from '../registry';
import { Cine, Glide, fit, lookShot, placeBox, type CineKey, type Shot, type View } from './camera';
import { Bag } from './bag';
import {
  BAG_PUSH, BELTS, CHAIN_FADE, CHAIN_OVERLAP, COACH, KIDS, LINES, PARTNER, REPS, ROLL_KID, STRIKES, STRIPES_PER_BELT, WARMUPS,
  belt as beltInfo, beltColor, nextBelt, warmupsFor, type WarmMove,
} from './data';
import { COACH_PACK, Person, attachNoodle, loadArianna, loadPerson } from './people';
import { finishClass, graduate, graduationDue, loadProgress, setProgress, type DojoSave } from './progress';
import { loadRoom, type Room } from './room';
import { played, sfx } from './sfx';
import { DojoUi, type Box } from './ui';
import { dojoQuestHold } from './quest';
import { MOVES, classPlan, knownBefore, padFits, padsOf, type ClassPlan, type MoveId, type PadId } from './combo';
import { Pads } from './pads';
import { Shimmer } from '../../game/shimmer';
import type { IpadHost } from '../../game/ipad/host';
import { awayBusy } from '../../game/ipad/data';

type Co = Generator<void, void, number>;
export type StepId = 'bow_in' | 'warmup' | 'bag' | 'bow_out';
const CLASS_STEPS: StepId[] = ['bow_in', 'warmup', 'bag', 'bow_out'];
const STEP_INFO: Record<StepId, { title: string; icon: string; line: string }> = {
  bow_in: { title: 'Bow in', icon: '🙇', line: 'Say hello to Coach Rafa!' },
  warmup: { title: 'Warm-up', icon: '🤸', line: 'Tap when the ring closes!' },
  bag: { title: 'Bag time', icon: '🥊', line: 'Watch Coach, then tap the pads!' },
  bow_out: { title: 'Bow out', icon: '🙇', line: 'Thank you, Coach!' },
};

const IDLE_HINT = 6;        // seconds without progress before the hand shows
const AUTO_BOW = 10;        // the Bow button presses itself after this (never stuck)
const AUTO_HIT = 7;         // a move she does not tap plays by itself after this (never stuck)
const PAD_HINT = 3;         // seconds without a tap before the ghost hand shows the pad
/** The noodle's swing (noodle_swing events): the wind-up is the cue, `hit` is where it meets her guard. */
const NOODLE_UP = 0.95, NOODLE_HIT = 1.2;
const UP = new THREE.Vector3(0, 1, 0);
const WEST = -Math.PI / 2, EAST = Math.PI / 2;

/**
 * Where everyone is in the warm-up (x, z): the class faces west, to the coach, in two staggered rows laid
 * across the warm-up camera (VIEWS.warm, from the south-west) so every face is seen three-quarter front:
 * Arianna in the middle of the front row, Maya and Sam either side, Leo and Zoe behind the gaps.
 */
const WARM: Record<string, [number, number]> = {
  arianna: [0.6, 0.6], maya: [-0.17, -0.2], sam: [1.37, 1.4], leo: [1.45, -0.72], zoe: [2.05, 0.08],
};
// (spread out so a break-fall's head lands at least 0.8 m from anyone's feet: it falls east, about 0.9 m)
const COACH_WARM: [number, number] = [-1.7, -0.9];
/**
 * Bag time. The bag stands by the back wall, behind everything the other shots look at. She stands west of
 * it facing east (her chest opens to the camera on the south side), the coach on its far side facing her,
 * the class in two rows behind her, in guard, facing the bag.
 */
const BAG_AT: [number, number] = [-2.3, -2.2];
const BAG_ROW: Record<string, [number, number]> = { maya: [-4.0, -1.1], sam: [-3.9, -3.0], leo: [-4.25, -2.1], zoe: [-3.5, -0.4] };
/** Pop words sit in a band this tall above the people (the camera keeps people below it). */
const WORD_BAND = 46;
const VIEWS: Record<string, View> = {
  line: { yaw: 1.0, pitch: 0.5, fov: 34 },
  demo: { yaw: -0.72, pitch: 0.4, fov: 48 },
  warm: { yaw: -0.8, pitch: 0.42, fov: 32 },
  warmLow: { yaw: -0.8, pitch: 0.5, fov: 32 },
  end: { yaw: 0.12, pitch: 0.32, fov: 32 },
  bag: { yaw: 0.3, pitch: 0.3, fov: 32 },
};

/** A view of a person facing `yaw` from her front side, turned `off` radians away from straight on, on the room's open (south) side. */
function viewOf(yaw: number, off: number, pitch: number, fov = 32): View {
  const a = yaw + off, b = yaw - off;
  return { yaw: Math.cos(a) >= Math.cos(b) ? a : b, pitch, fov };
}

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
const rot = (v: THREE.Vector3, yaw: number) => v.clone().applyAxisAngle(UP, yaw);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Slide { p: Person; from: THREE.Vector3; to: THREE.Vector3; y0: number; y1: number; t: number; d: number }
interface Beat { start: number; close: number; d: number }

export class DojoScene implements GameScene {
  readonly id = 'dojo';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 390 / 844, 0.2, 80);
  private room!: Room;
  private light!: Daylight;
  private fx!: Fx;
  private ui!: DojoUi;
  private glide!: Glide;
  private slice!: DojoSave;
  private her!: Person;
  private coach!: Person;
  private kids = new Map<string, Person>();
  private bag!: Bag;
  /** The coach's foam noodle (in his right hand at the bag). */
  private noodle: THREE.Object3D | null = null;
  private usingGi = false;

  private time = 0;
  private grad = false;
  private steps: StepId[] = CLASS_STEPS;
  private stepI = 0;
  private co: Co | null = null;
  private ended = false;
  private left = false;
  private awarded = false;
  private classNo = 1;
  /** The name of the current camera shot (for the tests). */
  private shot = 'line';
  /** Extra pitch per shot found by the room clamp (see clampToRoom). */
  private pitchBump = new Map<string, number>();
  /** Extra field of view per shot, when the camera would have to stand behind a wall. */
  private fovBump = new Map<string, number>();
  private probe = new THREE.PerspectiveCamera(34, 390 / 844, 0.2, 80);
  private edgeFrame = 0;
  /** The next camera move is a cut, not a glide. */
  private cutNext = false;
  private framing: () => { boxes: THREE.Box3[]; view: View; margin?: number; noBand?: boolean } = () => ({ boxes: [new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 1.5, 2))], view: VIEWS.line });
  private slides: Slide[] = [];
  private thenSit = new Set<Person>();
  private timers: { at: number; fn: () => void }[] = [];
  private side: Co[] = [];
  private newBelt = false;
  private bowT = -1;
  private bowers: Person[] = [];
  private bellSwing = 0;

  // time and the camera's moves
  /** Game time runs at this rate (slow motion on the last hit of a combo). */
  private timeScale = 1;
  /** Slow motion between these game times. */
  private slowWin: { from: number; to: number } | null = null;
  /** A cinematic camera move playing now (null: the camera follows the framing). */
  private cine: Cine | null = null;
  private cineLog: { name: string; at: number; dur: number; skipped: boolean }[] = [];
  private realTime = 0;

  // Bag time: the combo game (docs/DOJO_COMBOS.md 4 and 5)
  private pads!: Pads;
  private plan: ClassPlan | null = null;
  /** Moves she knows now (their pads show). */
  private known = new Set<MoveId>();
  private comboI = 0;
  private combo: MoveId[] = [];
  /** Moves of this combo tapped right so far. */
  private expect = 0;
  /** Moves of this combo she has started to throw. */
  private thrown = 0;
  /** Right taps waiting for her body to get to them (a fast child's taps are never lost). */
  private queue: MoveId[] = [];
  /** Her turn: the pads take taps. */
  private turn = false;
  /** The combo again, slower: the next pad glows, a wrong pad only wobbles, the noodle waits at the top. */
  private guided = false;
  private missed: 'wrong' | 'late' | null = null;
  private lastInput = 0;
  private busyUntil = 0;
  private strikeEnd = 0;
  private noodleRun: { t: number; speed: number; hit: boolean; blockAt: number | null; at: number } | null = null;
  private kidBusy = new Map<Person, number>();
  /** The loot sparkle (src/game/shimmer.ts): gold on her gi while the gi quest has the gym, the bag until she hits it. */
  private shimmer!: Shimmer;
  private questHeld = false;
  // ---- quest hooks (src/places/dojo/quest.ts, quest 18 "The Stripe"); all null outside that quest: the class as it was
  /** Every frame (real seconds): runs the quest camera; scene time is multiplied by what it returns (slow motion). */
  questPre: ((realDt: number) => number) | null = null;
  /** The quest camera's pose: shown instead of the class camera while set. */
  questView: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  /** A tap: true when the quest took it (it skips its camera move). */
  questTap: (() => boolean) | null = null;
  /** Bag time plays these combos (the quest's "show three combos") instead of the class plan. */
  questCombos: MoveId[][] | null = null;
  /** The class script stops at these points until the promise settles (null: it goes on at once). */
  questAt: ((at: 'combo' | 'bagEnd' | 'award' | 'end') => Promise<void> | null) | null = null;
  /** The gold shimmer on her gi while a quest holds the class (quest 8); quest 18 points at the coach instead. */
  questGlow = true;
  private bagStats = { combos: 0, done: 0, retries: 0, wrongs: 0, bonks: 0, blocks: 0, taps: 0, finishers: 0, perfect: 0, log: [] as string[] };

  // input
  private finger: { id: number } | null = null;
  private tapAt: number | null = null;
  private pressed: string | null = null;
  private waitKind: 'bow' | 'beat' | 'hit' | 'end' | null = null;
  private waitSince = 0;
  private everTapped = false;

  // what is going on (for state())
  private beat: Beat | null = null;
  private move = '';
  /** The coach is showing a move right now. */
  private demo = false;
  private demoBy: Person | null = null;
  /** Bag time: rounds thrown, strikes that landed, the strike in the air (for the tests and the pictures). */
  private bagRound = 0;
  private bagHits = 0;
  private bagAuto = 0;
  private strike = '';
  private awardAt = -1;
  private stars = 0;
  private perfect = 0;
  private good = 0;
  private autoReps = 0;
  private streak = 0;
  private bestStreak = 0;
  private stepLog: { id: StepId; at: number }[] = [];
  private stripeShown = 0;

  constructor(private ctx: PlaceContext) {}

  // ------------------------------------------------------------------ load
  async load() {
    this.slice = loadProgress();
    this.grad = graduationDue(this.slice);
    this.classNo = this.slice.classes + 1;
    const [room, bag, she, coach, ...kids] = await Promise.all([
      loadRoom(), Bag.load(), loadArianna(), loadPerson('coach', COACH.model, COACH.H, COACH_PACK),
      ...KIDS.map((k) => loadPerson(k.id, k.model, k.H)),
    ]);
    this.room = room;
    this.scene.add(room.root);
    this.bag = bag;
    bag.place(BAG_AT[0], BAG_AT[1], room.matTop);
    this.scene.add(bag.object);
    this.scene.background = new THREE.Color(0xf3e4d6);
    this.light = new Daylight(this.scene, 9);
    this.light.follow(new THREE.Vector3(0, 0, 0));
    this.light.hemi.intensity = 1.9;
    this.fx = new Fx(this.scene);
    this.shimmer = new Shimmer(this.scene);
    this.her = she.her;
    this.usingGi = she.usingGi;
    this.coach = coach;
    KIDS.forEach((k, i) => {
      const p = kids[i];
      this.kids.set(k.id, p);
      p.setBelt(beltColor(k.belt));
    });
    for (const p of this.people()) this.scene.add(p.object);
    this.dressHer();
    const clips = ['idle', 'jj_stance', 'seiza', 'bow', 'breakfall_back', 'roll_forward', 'shrimp', 'bridge', 'guard', ...STRIKES, 'block_high', 'oops', 'cheer', 'call_combo', 'noodle_swing', 'high_five'];
    for (const p of this.people()) await p.measure(clips);
    this.noodle = await attachNoodle(coach);
    if (this.noodle) this.noodle.visible = false;
    this.ui = new DojoUi(this.ctx.stage.container);
    this.ui.onButton = (id) => this.button(id);
    this.ui.onBeat = () => this.tap();
    this.pads = new Pads(this.ui.root);
    this.pads.onPad = (id) => this.padTap(id);
    this.glide = new Glide(this.camera);
    this.lineUp(true);
  }

  private people(): Person[] {
    return [this.her, this.coach, ...this.kids.values()];
  }

  private kid(id: string) {
    return this.kids.get(id)!;
  }

  private get maya() {
    return this.kid(PARTNER);
  }

  /** Her belt colour and stripes on the model (when it has them) and in the top band. */
  private dressHer() {
    const s = this.slice;
    this.her.setBelt(beltColor(s.belt));
    this.her.setStripes(s.stripes);
    this.her.setStripeColor(beltInfo(s.belt).bar);
    this.stripeShown = s.stripes;
    this.ui?.setBelt(s.belt, s.stripes);
  }

  // ------------------------------------------------------------------ enter / exit
  enter() {
    this.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    this.ctx.hud.setAction(null);
    this.ctx.input.capture = this.capture;
    this.ui.setBelt(this.slice.belt, this.slice.stripes);
    this.startStep(0);
    this.updateCamera(0, true);
    (window as unknown as { __dojo: unknown }).__dojo = this.hooks();
  }

  exit() {
    if (this.ctx.input.capture === this.capture) this.ctx.input.capture = null;
    this.ctx.input.release();
  }

  dispose() {
    this.ui.dispose();
    this.fx.dispose();
    this.shimmer.dispose();
    this.light.sun.shadow.map?.dispose();
    const w = window as unknown as { __dojo?: { scene: unknown } };
    if (w.__dojo && w.__dojo.scene === this) delete w.__dojo;
  }

  // ------------------------------------------------------------------ input
  private capture: Capture = {
    down: (id, _x, y) => {
      if (this.finger || this.left) return;
      if (y < this.ctx.stage.safe.top + TOP_BAND) return;
      this.finger = { id };
    },
    move: () => {},
    up: (id) => {
      const f = this.finger;
      if (!f || f.id !== id) return;
      this.tap();
      this.finger = null;
    },
  };

  private tap() {
    if (this.left) return;
    if (this.questTap?.()) return;
    // a tap skips a camera move
    if (this.cine && !this.cine.done) { this.cine.skip(); this.slowWin = null; const l = this.cineLog[this.cineLog.length - 1]; if (l) l.skipped = true; }
    this.tapAt = this.time;
    this.everTapped = true;
    this.ui.hint(null);
    if (this.waitKind === 'bow') this.pressed = 'bow';
  }

  private button(id: string) {
    if (id === 'back') { this.back(); return; }
    if (id === 'leave') { this.leaveNow(); return; }
    this.pressed = id;
    this.ui.hint(null);
  }

  // ------------------------------------------------------------------ coroutine helpers
  private *wait(s: number): Co {
    let t = 0;
    while (t < s) t += yield;
  }

  private *until(f: () => boolean, max = 30): Co {
    let t = 0;
    while (!f() && t < max) t += yield;
  }

  private later(s: number, fn: () => void) {
    this.timers.push({ at: this.time + s, fn });
  }

  private len(clip: string) {
    return packInfo(clip)?.length ?? 1.5;
  }

  private say(text: string, seconds = 2.8) {
    this.ui.speak(text, seconds);
  }

  /** Glide a person to a spot (position and yaw) in d seconds, without walking. */
  private slide(p: Person, x: number, z: number, yaw: number, d = 0.45) {
    this.slides = this.slides.filter((s) => s.p !== p);
    p.actor.stop();
    p.goal.set(x, p.pos.y, z);
    p.goalYaw = yaw;
    this.slides.push({ p, from: p.pos.clone(), to: new THREE.Vector3(x, p.pos.y, z), y0: p.actor.yaw, y1: p.actor.yaw + wrap(yaw - p.actor.yaw), t: 0, d });
  }

  /** Run to a spot (far) or glide there (near); the coroutine waits until everyone in `ps` is there. */
  private *gather(list: [Person, number, number, number][], max = 5, speed = 1.3): Co {
    for (const [p, x, z, yaw] of list) {
      this.thenSit.delete(p);
      const d = Math.hypot(p.pos.x - x, p.pos.z - z);
      if (d > 0.9) p.go(x, z, yaw, speed);
      else this.slide(p, x, z, yaw, 0.35 + d * 0.4);
    }
    yield* this.until(() => list.every(([p]) => p.settled && !this.slides.some((s) => s.p === p)), max);
    for (const [p, x, z, yaw] of list) if (!p.settled) { p.place(x, z, yaw, p.pos.y); }
  }

  // ------------------------------------------------------------------ steps
  private startStep(i: number) {
    this.stepI = i;
    const id = this.steps[i];
    this.stepLog.push({ id, at: this.time });
    const info = STEP_INFO[id];
    this.ui.setStrip(info.icon, info.title, this.steps.length, i);
    // the very first card waits for the opening camera move (it would hide the line)
    if (id === 'bow_in' && this.time < 0.01) this.later(1.5, () => { if (this.stepI === 0 && !this.ended) this.ui.showBanner(info.icon, info.title, info.line, 1.8); });
    else this.ui.showBanner(info.icon, info.title, info.line, id === 'bow_out' ? 1.1 : 1.8);   // (the bow-out card is short: the children are walking in behind it)
    this.clearInput();
    this.co = this.stepCo(id);
    this.co.next(0);
  }

  private stepCo(id: StepId): Co {
    switch (id) {
      case 'bow_in': return this.bowIn();
      case 'warmup': return this.warmup(warmupsFor(this.classNo - 1), REPS);
      case 'bag': return this.bagTime();
      case 'bow_out': return this.bowOut();
    }
  }

  private nextStep() {
    if (this.stepI + 1 < this.steps.length) this.startStep(this.stepI + 1);
    else this.finish();
  }

  private clearInput() {
    this.tapAt = null;
    this.pressed = null;
    this.waitKind = null;
    this.beat = null;
    this.ui.beatRing(null);
    this.ui.showArrow(null);
    this.ui.button(null);
    this.ui.hint(null);
    this.ui.setMeter(null);
    this.ui.clearWords();
  }

  /** The test hook's skip: end this step now and start the next. */
  private skipStep() {
    if (this.ended) return false;
    this.co = null;
    this.demo = false;
    this.demoBy = null;
    this.strike = '';
    this.timers = [];
    this.bowT = -1;
    this.kneelAll(0);
    this.turn = false;
    this.pads.hide();
    this.ui.sayLower(false);
    this.cine = null;
    this.slowWin = null;
    this.noodleRun = null;
    this.nextStep();
    return true;
  }

  // ------------------------------------------------------------------ 1 bow in / 5 bow out: the line
  private lineSpots(): [Person, number, number, number][] {
    // she kneels in the middle of the line, facing the coach (in the line shot she is in the middle of the
    // picture, not at its edge): Leo, Zoe, Arianna, Sam, Maya from the west end
    const order = ['leo', 'zoe', 'arianna', 'sam', 'maya'];
    const out: [Person, number, number, number][] = order.map((id, i) => {
      const s = this.room.spot('line_up_' + (i + 1));
      return [id === 'arianna' ? this.her : this.kid(id), s.pos.x, s.pos.z, s.yaw];
    });
    const c = this.room.spot('coach_spot');
    out.push([this.coach, c.pos.x + 0.5, c.pos.z - 0.2, c.yaw]);
    return out;
  }

  /** Everyone kneels in the line (snap: at once). */
  private lineUp(snap: boolean) {
    for (const [p, x, z, yaw] of this.lineSpots()) {
      if (snap) p.place(x, z, yaw);
      p.play('seiza', 1, snap ? 0 : 0.5);
      p.actor.rest = 'seiza';
    }
    this.shoot('line', () => this.frameLine());
  }

  /**
   * The opening: the camera starts close on the coach and Arianna (both whole in the picture) and opens out to the
   * line shot (1.5 s).
   */
  private lineGlide() {
    // The opening move starts close on the coach and Arianna (both whole in the picture, under the bubble) and
    // opens out to the whole line.
    const st = this.ctx.stage;
    const pair = [this.boxOf(this.her, 'seiza'), this.boxOf(this.coach, 'seiza', 'talk')];
    const k0 = fit(pair, VIEWS.line, st.width, st.height, this.sceneRect(), 24);
    this.glide.hold(k0);
    this.startCine('line-glide', [k0, this.playShot], 1.5);
  }

  /** The whole line (kneeling at their spots); `walking`: also wherever she stands now, so she never leaves the picture on the way in. */
  private frameLine(walking = false) {
    const boxes = this.lineSpots().map(([p, x, z, yaw]) => {
      const spot = placeBox(p.extents('seiza'), new THREE.Vector3(x, p.pos.y, z), yaw);
      if (p === this.coach) spot.union(placeBox(p.extents('talk'), new THREE.Vector3(x, p.pos.y, z), yaw));
      return walking && p === this.her ? spot.union(this.boxOf(p, 'idle')) : spot;
    });
    return { boxes, view: VIEWS.line, margin: 20 };
  }

  /**
   * Walk to a spot in the line the long way round: south of the bag, then along one lane in front of the line
   * (whoever left first is ahead, so nobody overtakes or crosses), then up to the spot.
   */
  private *lineWalk(p: Person, x: number, z: number, yaw: number, delay: number, speed = 1.5): Co {
    p.actor.rest = 'idle';
    yield* this.wait(delay);
    const legs: [number, number][] = [];
    if (p.pos.x < -1.9) legs.push([-2.3, -1.5]);
    legs.push([x, -1.8]);
    for (const [lx, lz] of legs) {
      p.go(lx, lz, Math.atan2(lx - p.pos.x, lz - p.pos.z), speed);
      yield* this.until(() => Math.hypot(p.pos.x - lx, p.pos.z - lz) < 0.25, 8);
    }
    p.go(x, z, yaw, speed);
    yield* this.until(() => p.settled, 4);
    if (!p.settled) p.place(x, z, yaw, p.pos.y);
  }

  private shoot(name: string, f: () => { boxes: THREE.Box3[]; view: View; margin?: number; noBand?: boolean }, cut = false) {
    this.shot = name;
    this.framing = f;
    if (cut) this.cutNext = true;
  }

  private kneelAll(k: number) {
    for (const p of this.people()) p.kneelBow = k;
  }

  /** Everyone in seiza bows together (a kneeling bow: the pack has only a standing one). */
  private *kneelingBow(): Co {
    this.bowers = this.lineSpots().map(([p]) => p);
    this.bowT = 0;
    sfx.whoosh();
    yield* this.wait(2.0);
    this.bowT = -1;
    this.kneelAll(0);
  }

  private *bowButton(): Co {
    this.pressed = null;
    this.ui.button('bow', '🙇', 'Bow');
    this.waitKind = 'bow';
    this.waitSince = this.time;
    yield* this.until(() => this.pressed === 'bow', AUTO_BOW);
    this.ui.button(null);
    this.waitKind = null;
    this.pressed = null;
  }

  private *bowIn(): Co {
    const opening = this.time < 0.01;
    this.lineUp(opening);
    if (opening) this.lineGlide();
    if (this.time > 0.01) yield* this.gather(this.lineSpots());
    for (const [p] of this.lineSpots()) { p.play('seiza', 1, 0.5); p.actor.rest = 'seiza'; }
    this.bellSwing = 1;
    sfx.bell();
    yield* this.wait(0.8);
    this.coach.play('talk', 1, 0.3);
    this.say(pick(LINES.hello), 3);
    yield* this.wait(1.6);
    this.coach.play('seiza', 1, 0.4);
    this.say(LINES.bow, 3);
    yield* this.bowButton();
    yield* this.kneelingBow();
    this.say('Let\'s get moving!', 2);
    yield* this.wait(0.4);
  }

  private *bowOut(): Co {
    this.say(LINES.bowOut, 2.4);
    for (const p of this.people()) p.play('idle', 1, 0.4);
    // the camera is on the line (and on whoever is on the way to it) from the first step, not on the bag
    this.shoot('line', () => this.frameLine(true), true);
    const spots = this.lineSpots();
    const kidsIn = spots.filter(([p]) => p !== this.coach).sort((a, b) => b[0].pos.x - a[0].pos.x);   // the nearest to the line first: nobody walks through anyone
    const coachSpot = spots.find(([p]) => p === this.coach)!;
    const done = new Set<Person>();
    kidsIn.forEach(([p, x, z, yaw], i) => this.spawn((function* (self): Co { yield* self.lineWalk(p, x, z, yaw, i * 0.9); done.add(p); })(this)));
    this.coach.go(coachSpot[1], coachSpot[2], coachSpot[3], 2);   // he is there before the children come along the lane
    yield* this.until(() => done.size === kidsIn.length && this.coach.settled, 12);
    if (!this.coach.settled) this.coach.place(coachSpot[1], coachSpot[2], coachSpot[3], this.coach.pos.y);
    for (const [p] of this.lineSpots()) { p.play('seiza', 1, 0.5); p.actor.rest = 'seiza'; }
    this.shoot('line', () => this.frameLine());
    yield* this.wait(0.8);
    this.say('Bow to say thank you!', 3);
    yield* this.bowButton();
    yield* this.kneelingBow();
    this.bellSwing = 1;
    sfx.bell();
    // the stripe (or, with four stripes, the next belt) just appears on her: a sparkle, the class claps
    yield* this.wait(0.5);
    const her = this.her;
    for (const p of this.people()) { p.actor.rest = 'idle'; p.play('idle', 1, 0.4); }
    this.shoot('hero', () => this.frameHero());
    yield* this.wait(0.9);
    yield* this.questWait('award');
    const wasBelt = this.slice.belt;
    this.award();
    this.awardAt = this.time;
    const newBelt = this.slice.belt !== wasBelt;
    const at = her.pos.clone();
    if (newBelt) {
      sfx.fanfare();
      this.fx.confettiAt(at.clone().add(new THREE.Vector3(0, 1.4, 0)), 140);
    } else sfx.stripe();
    this.fx.burst(at.clone().add(new THREE.Vector3(0, her.height * 0.55, 0)), 0xfff2a8, 30);
    this.say(newBelt ? LINES.belt : LINES.stripe, 2.6);
    this.popOver(newBelt ? `${beltInfo(this.slice.belt).name} belt!` : `Stripe ${this.slice.stripes}!`, 'gold');
    her.play('cheer', 1, 0.3);
    for (const k of this.kids.values()) k.play('clap', 1, 0.4);
    this.coach.play('clap', 1, 0.4);
    yield* this.wait(1.5);
    // a close look at the belt (the stripes are small): a cut in, then back out
    her.play('idle', 1, 0.4);
    this.shoot('belt', () => this.frameBelt(her.actor.yaw), true);
    this.say(newBelt ? `Look! A ${beltInfo(this.slice.belt).name.toLowerCase()} belt!` : `Look! Stripe number ${this.slice.stripes}!`, 1.8);
    yield* this.wait(1.6);
    this.shoot('hero', () => this.frameHero(), true);
    yield* this.wait(0.4);
    yield* this.highFive();
    yield* this.questWait('end');
  }

  /**
   * The end of the class: Coach Rafa comes over and gives her a high five while the camera goes round her, from
   * her front to the side where both their faces show (1.4 s, eased); then he steps aside for the end card.
   */
  private *highFive(): Co {
    const her = this.her, coach = this.coach;
    const yaw = her.actor.yaw;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    // She steps out of the line and turns side-on; he comes to her other side. The camera looks from the front
    // (the way the line faces), so it sees them both in profile, her right hand (the high-five hand) on the near
    // side, and the other kids stay behind them.
    // The clip is made for two people of one size 0.6 m apart. He is a grown-up, so he stands further off and
    // leans down to her (the kneeling-bow bend on his spine, about 0.5 rad; more and his head meets hers): his hand
    // comes to 0.24 m above hers (measured: at the slap her right hand is 0.33 m in front of her at 0.84 m; his,
    // upright, 0.56 m in front of him at 1.29 m; leaning, 0.67 m at 1.08 m). A grown-up-to-kid clip would fix it.
    const herYaw = wrap(yaw + Math.PI / 2);
    const dir = new THREE.Vector3(Math.sin(herYaw), 0, Math.cos(herYaw));
    const herAt = her.pos.clone().addScaledVector(fwd, 0.75).addScaledVector(dir, -0.3);
    const spot = herAt.clone().addScaledVector(dir, 1.0);
    const face = wrap(herYaw + Math.PI);
    const camYaw = wrap(yaw + 0.2);
    her.actor.rest = 'idle';
    her.go(herAt.x, herAt.z, herYaw, 0.9);
    coach.actor.rest = 'idle';
    coach.go(spot.x, spot.z, face, 1.2);
    this.shoot('high5', () => {
      const boxes = [placeBox(her.extents('idle'), herAt, herYaw).union(placeBox(her.extents('high_five'), herAt, herYaw)),
        placeBox(coach.extents('idle'), spot, face)];
      return { boxes, view: { yaw: camYaw, pitch: 0.16, fov: 40 }, margin: 14 };
    });
    yield;
    // the camera's way round her: an arc about the middle of the two, from where it is to the side view
    const C = herAt.clone().lerp(spot, 0.5).setY(her.pos.y + 0.75);
    const from = this.camNow(), to = this.glide.target;
    if (to) {
      const a0 = Math.atan2(from.pos.x - C.x, from.pos.z - C.z), a1 = Math.atan2(to.pos.x - C.x, to.pos.z - C.z);
      const r0 = Math.hypot(from.pos.x - C.x, from.pos.z - C.z), r1 = Math.hypot(to.pos.x - C.x, to.pos.z - C.z);
      const da = wrap(a1 - a0);
      const keys: CineKey[] = [from];
      for (let i = 1; i < 6; i++) {
        const f = i / 6, a = a0 + da * f, r = r0 + (r1 - r0) * f;
        const p = new THREE.Vector3(C.x + Math.sin(a) * r, from.pos.y + (to.pos.y - from.pos.y) * f, C.z + Math.cos(a) * r);
        keys.push(lookShot(p, C, from.fov + (to.fov - from.fov) * f));
      }
      keys.push(this.playShot);
      this.startCine('high-five-orbit', keys, 1.4);
    }
    yield* this.until(() => coach.settled && her.settled, 3);
    coach.place(spot.x, spot.z, face, coach.pos.y);
    her.place(herAt.x, herAt.z, herYaw, her.pos.y);
    her.play('high_five', 1, 0.2);
    coach.play('high_five', 1, 0.2);
    const slap = packEvent('high_five', 'slap') ?? 0.58;
    this.later(slap, () => {
      sfx.slap();
      this.fx.burst(herAt.clone().addScaledVector(dir, 0.36).setY(her.pos.y + 0.86), 0xfff2a8, 24);
      this.say('High five! Great job, Arianna!', 2);
    });
    // his bend: down by the slap, held, up again as the clip ends
    const len = this.len('high_five');
    for (let t = 0; t < len + 0.1; t += yield) {
      const k = t < slap ? smooth(t / (slap * 0.8)) : 1 - smooth((t - slap - 0.25) / (len - slap - 0.25));
      coach.kneelBow = 0.65 * k;
    }
    coach.kneelBow = 0;
    yield* this.untilCine(1);
    her.play('cheer', 1, 0.3);
    coach.play('idle', 1, 0.3);
    // she turns to the camera to cheer; he steps back a little and claps along
    her.go(herAt.x, herAt.z, yaw, 0.9);
    const aside = spot.clone().addScaledVector(dir, 0.3);
    coach.go(aside.x, aside.z, wrap(yaw - 0.5), 1.2);
    yield* this.wait(0.5);
  }

  /** Her belt close: the knot, the tails and the stripes on the bar. */
  private frameBelt(yaw: number) {
    // her upper body from a little above, belt to the top of her head, so her face stays in the picture
    const b = this.partWorldBox(this.her, 'belt') ?? placeBox(this.her.extents('idle'), this.her.pos, yaw);
    b.expandByVector(new THREE.Vector3(0.06, 0.04, 0.06));
    b.max.y = Math.max(b.max.y, this.her.pos.y + this.her.height * 1.02);
    return { boxes: [b], view: viewOf(yaw, 0.4, 0.62, 30), margin: 6, noBand: true };
  }

  /** Her alone in the line, front three-quarter, belt and stripes clear. */
  private frameHero() {
    const at = this.her.pos, yaw = this.her.actor.yaw;
    const b = placeBox(this.her.extents('idle'), at, yaw).union(placeBox(this.her.extents('cheer'), at, yaw));
    b.expandByScalar(0.08);   // her toes and her hair reach past the joints the extents are made of
    return { boxes: [b], view: viewOf(yaw, 0.55, 0.16, 44) };
  }

  /** Bank the class (once): a stripe, or the next belt when she has all four. */
  private award() {
    if (this.awarded) return;
    this.awarded = true;
    this.stars = this.grad ? 3 : 2;
    const r = { stars: this.stars, streak: this.bestStreak };
    if (this.grad) { graduate(this.slice, r); this.newBelt = true; }
    else finishClass(this.slice, r);
    this.her.setBelt(beltColor(this.slice.belt));
    this.her.setStripes(this.slice.stripes);
    this.her.setStripeColor(beltInfo(this.slice.belt).bar);
    this.stripeShown = this.slice.stripes;
    this.ui.setBelt(this.slice.belt, this.slice.stripes);
  }

  // ------------------------------------------------------------------ 2 warm-up (rhythm)
  private warmKids(): Person[] {
    return [this.her, this.maya, this.kid('sam'), this.kid('zoe'), this.kid('leo')];
  }

  private *toWarmSpots(): Co {
    const list: [Person, number, number, number][] = this.warmKids().map((p) => [p, WARM[p.id][0], WARM[p.id][1], WEST]);
    list.push([this.coach, COACH_WARM[0], COACH_WARM[1], EAST]);
    for (const [p] of list) { p.actor.rest = 'jj_stance'; if (p.actor.current === 'seiza') p.play('idle', 1, 0.4); }
    yield* this.gather(list, 6);
    for (const [p] of list) p.play('jj_stance', 1, 0.3);
  }

  private *warmup(moves: string[], reps: number): Co {
    this.say(LINES.warm + ' Stand up!', 6);   // stays until the coach's first move takes over
    this.shoot('warm-demo', () => this.frameWarm(WARMUPS[moves[0] as keyof typeof WARMUPS], true));
    yield* this.toWarmSpots();
    for (let i = 0; i < moves.length; i++) yield* this.warmMove(WARMUPS[moves[i] as keyof typeof WARMUPS], reps, i);
    for (const p of [...this.warmKids(), this.coach]) p.play('jj_stance', 1, 0.5);
    yield* this.wait(0.6);
  }

  /**
   * The warm-up: while the coach shows a move, the coach and the front row from the open side (VIEWS.demo); for the
   * reps the whole class from the front-left (VIEWS.warm), each kid at their spot, so the group fills the
   * play rect and the ring sits below them in the thumb zone.
   */
  private frameWarm(m: WarmMove | null, coach: boolean) {
    const clip = m?.clip ?? 'jj_stance';
    if (coach) {
      const by = this.demoBy ?? this.coach;
      // (whoever shows it and Arianna, big: with all six in the picture the coach was a small figure over an empty floor)
      const boxes = this.warmKids().filter((p) => p !== by && p === this.her).map((p) => this.boxOf(p, clip, m?.turn || !m ? 'idle' : undefined));
      if (by === this.coach) boxes.push(this.boxOf(by, clip));
      else {
        // a kid shows it from the class's spot: the whole of the roll, there and back
        const at = new THREE.Vector3(WARM[by.id][0], 0.04, WARM[by.id][1]);
        const b = placeBox(by.extents(clip), at, WEST);
        const tr = packFit(by.actor, clip)?.travel;
        if (tr) b.union(placeBox(by.extents('idle'), at.clone().add(rot(tr, WEST)), WEST));
        boxes.push(b);
      }
      return { boxes, view: VIEWS.demo, margin: 14 };
    }
    const boxes = this.warmKids().map((p) => {
      const at = new THREE.Vector3(WARM[p.id][0], 0.04, WARM[p.id][1]);
      const b = placeBox(p.extents('jj_stance'), at, WEST);
      if (m) b.union(placeBox(p.extents(clip), at, WEST));
      return b;
    });
    return { boxes, view: m?.lying ? VIEWS.warmLow : VIEWS.warm };
  }

  /** Hold the first frame of the move (a ready pose); a lying move that just ended starts again at once. */
  private ready(p: Person, m: WarmMove) {
    if (m.lying && p.actor.current === m.clip) p.restart(m.clip, 0);
    else p.play(m.clip, 0, 0.4);
  }

  /** The move has ended: travel, turn round after a roll, get ready for the next. */
  private afterRep(p: Person, m: WarmMove, last: boolean) {
    const fitv = packFit(p.actor, m.clip);
    const tr = fitv?.travel;
    if (m.lying) {
      if (tr) p.pos.add(rot(tr, p.actor.yaw));
      if (!last) p.restart(m.clip, 0);
      return;
    }
    if (m.turn && tr) {
      p.pos.add(rot(tr, p.actor.yaw));
      p.actor.play('idle', 1, 0);
      p.goalYaw = wrap(p.actor.yaw + Math.PI);
      p.goal.copy(p.pos);
      return;
    }
    p.play('jj_stance', 1, 0.4);
  }

  private *warmMove(m: WarmMove, reps: number, index: number): Co {
    const kids = this.warmKids();
    this.move = m.id;
    this.ui.setStrip(m.icon, m.name, this.steps.length, this.stepI);
    // the coach shows it
    // (the forward roll is a child's roll: Leo shows it from his spot while the coach talks it through)
    const by = m.id === 'roll' ? this.kid(ROLL_KID) : this.coach;
    this.demoBy = by;
    this.shoot('warm-demo', () => this.frameWarm(m, true));
    this.say(`${index === 0 ? '' : 'Next: '}${m.name}! ${by === this.coach ? m.show : `Watch ${KIDS.find((k) => k.id === by.id)?.name ?? 'Leo'}! ${m.show}`}`, 1.3 + this.len(m.clip) + 0.5);   // the line stays through the whole demo
    for (const k of kids) k.play('jj_stance', 1, 0.3);
    if (by !== this.coach) this.coach.play('talk', 1, 0.3);
    by.play(m.clip, 0, 0.4);
    yield* this.wait(1.3);
    by.play(m.clip, 1);
    this.demo = true;
    this.matSounds(m.clip);
    yield* this.wait(this.len(m.clip));
    this.demo = false;
    // back to the spot, the class gets ready
    this.coach.play('jj_stance', 1, 0.5);
    if (by !== this.coach) {
      const tr = packFit(by.actor, m.clip)?.travel;
      if (tr) by.pos.add(rot(tr, by.actor.yaw));
      by.actor.play('jj_stance', 1, 0);
      this.slide(by, WARM[by.id][0], WARM[by.id][1], WEST, 0.6);
    } else if (m.turn || m.lying) this.slide(this.coach, COACH_WARM[0], COACH_WARM[1], EAST, 0.6);
    this.demoBy = null;
    this.say(m.lying ? 'Lie on your back!' : index === 0 ? 'Your turn! Tap as the ring shrinks!' : 'Your turn!', index === 0 ? 3.5 : 2);
    // lying moves start from the slid-forward spot so the travel ends near the spot
    for (const k of kids) {
      const tr = packFit(k.actor, m.clip)?.travel;
      if (m.lying && tr) {
        const back = rot(tr, WEST).multiplyScalar(-reps / 2);
        this.slide(k, WARM[k.id][0] + back.x, WARM[k.id][1] + back.z, WEST, 0.45);
      }
      this.ready(k, m);
    }
    this.shoot('warm', () => this.frameWarm(m, false));
    yield* this.wait(0.6);
    for (let rep = 0; rep < reps; rep++) {
      let misses = 0;
      let judged: 'perfect' | 'good' | 'auto' | null = null;
      while (!judged) {
        const d = misses ? 2.3 : 1.5;
        const b: Beat = { start: this.time, close: this.time + d, d };
        this.beat = b;
        this.tapAt = null;
        this.ui.beatRing(m.icon, d);
        this.waitKind = 'beat';
        this.waitSince = this.time;
        if (!this.everTapped && rep === 0 && index === 0) this.hintBeat();
        while (true) {
          yield;
          if (this.tapAt !== null) {
            const dt = this.tapAt - b.close;
            if (this.tapAt >= b.start + d * 0.3) { judged = Math.abs(dt) <= 0.22 ? 'perfect' : 'good'; break; }
            this.tapAt = null;   // too early: wait for the ring
          }
          if (this.time > b.close + 0.6) break;
        }
        if (judged) break;
        misses++;
        this.streak = 0;
        if (misses >= 2) { judged = 'auto'; break; }
        this.say(pick(LINES.again), 1.8);
      }
      this.waitKind = null;
      this.beat = null;
      this.ui.beatHit();
      const head = this.wordAt(this.her.pos.clone().add(new THREE.Vector3(0, this.her.height * 1.05, 0)));
      if (judged === 'perfect') { this.perfect++; this.streak++; sfx.beat(true); this.ui.popWord('Perfect!', head.x, head.y, 'gold'); }
      else if (judged === 'good') { this.good++; this.streak++; sfx.beat(false); this.ui.popWord('Good!', head.x, head.y, 'good'); }
      else { this.autoReps++; this.say(LINES.go, 1.4); }
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      // the class goes together, a little ragged like real kids
      this.her.play(m.clip, 1);
      for (const k of kids) if (k !== this.her) { const dly = 0.04 + Math.random() * 0.14; this.later(dly, () => k.play(m.clip, 1)); }
      this.matSounds(m.clip);
      yield* this.wait(0.25);
      this.ui.beatRing(null);
      if (judged !== 'auto' && rep === reps - 1) this.say(pick(m.praise), 1.6);
      else if (judged !== 'auto' && Math.random() < 0.5) this.say(pick(m.praise), 1.4);
      yield* this.wait(this.len(m.clip) - 0.25 + 0.18);
      const last = rep === reps - 1;
      for (const k of kids) this.afterRep(k, m, last);
      if (!last) {
        if (m.turn) yield* this.wait(0.5);
        if (!m.lying) {
          for (const k of kids) this.ready(k, m);
          yield* this.wait(0.35);
        }
      }
    }
    // stand up and back to the spots
    for (const k of kids) {
      k.play('jj_stance', 1, 0.5);
      this.slide(k, WARM[k.id][0], WARM[k.id][1], WEST, 0.6);
    }
    this.move = '';
    yield* this.wait(0.7);
  }

  private hintBeat() {
    const b = this.ui.boxes().beat;
    if (b) this.ui.hint({ x: b.x + b.w + 10, y: b.y + b.h * 0.62 }, 'tap');   // beside the label, not on it
  }

  /** Thumps on the mat at the clip's slap / top events. */
  private matSounds(clip: string) {
    for (const e of ['slap', 'top']) {
      const t = packEvent(clip, e);
      if (t !== undefined) this.later(t, () => sfx.mat(e === 'slap' ? 1 : 0.6));
    }
  }

  // ------------------------------------------------------------------ 3 bag time: the combo pad game
  /** Where a person stands to reach the bag with their own arms: the spot, facing east. */
  private bagSpot(p: Person): THREE.Vector3 {
    // the fist lands on the column's near side: stand that far back (the jab and the cross reach the same)
    const r = packFit(p.actor, 'jab')?.reach ?? packFit(p.actor, 'cross')?.reach;
    const d = (r ? r.z : 0.47 * (p.height / 1.2)) + this.bag.radius;
    return new THREE.Vector3(BAG_AT[0] - d, this.room.matTop, BAG_AT[1]);
  }

  /**
   * Where the coach stands at the bag (x, z, yaw): beside it, its far side, facing her, the bag on his left (he
   * points at it in `call_combo`), so that at the `hit` of `noodle_swing` the noodle's end is just in front of
   * her face, where her block puts her forearms. Measured on the coach with his noodle (the noodle's end at `hit`
   * is 1.11 m in front of him, 0.52 m to his left, 1.02 m up): standing 0.9 m east and 1.0 m north of her,
   * turned 60 degrees west of south.
   */
  private coachBagSpot(): [number, number, number] {
    const at = this.bagSpot(this.her);
    const yaw = -Math.PI / 3;
    const F = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), L = new THREE.Vector3(F.z, 0, -F.x);
    const tip = at.clone().add(new THREE.Vector3(0.2, 0, 0));   // in front of her face, toward the bag
    const c = tip.addScaledVector(F, -1.11).addScaledVector(L, -0.52);
    return [c.x, c.z, yaw];
  }

  private frameBag() {
    const at = this.bagSpot(this.her);
    const her = placeBox(this.her.extents('guard'), at, EAST);
    for (const c of STRIKES) her.union(placeBox(this.her.extents(c), at, EAST));
    const [cx, cz, cy] = this.coachBagSpot();
    // the coach's whole body (his head too) is in the picture; the noodle at the top of his swing may leave it
    const coach = placeBox(this.coach.extents('idle'), new THREE.Vector3(cx, this.room.matTop, cz), cy);
    return { boxes: [her, this.bag.box(), coach], view: VIEWS.bag, margin: 10 };
  }

  /**
   * Throw a chain of strikes (the class shadow-boxing behind her, and the test hook): each starts a moment before
   * the last one ends and cross-fades into it, the bag rocks at each contact; ends back in the guard loop.
   */
  private *chain(p: Person, clips: string[], bag = true): Co {
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i];
      if (p.actor.current === c) p.actor.play('guard', 1, 0);
      p.play(c, 1, i === 0 ? 0.08 : CHAIN_FADE);
      if (p === this.her) this.strike = c;
      const hit = packEvent(c, 'contact');
      if (bag && hit !== undefined) this.later(hit, () => this.contact(c, false));
      yield* this.wait(Math.max(0.3, this.len(c) - (i < clips.length - 1 ? CHAIN_OVERLAP : 0.06)));
    }
    p.play('guard', 1, 0.12);
    if (p === this.her) this.strike = '';
  }

  /** Where her strike meets the bag (the clip's fitted reach, on her spot). */
  private contactPoint(clip: string) {
    const r = packFit(this.her.actor, clip)?.reach;
    const local = r ? r.clone() : new THREE.Vector3(0, 0.7, 0.47);
    return this.her.pos.clone().add(rot(local, this.her.actor.yaw));
  }

  /** A strike lands: the bag swings away from her, a dust puff, a thump, a little kick of the camera. */
  private contact(clip: string, finisher: boolean) {
    const yaw = this.her.actor.yaw;
    const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    // a round kick comes from her right: the bag goes a little to her left as well; a hook from her left
    const side = clip === 'kick_round' ? 0.5 : clip === 'hook' ? -0.4 : 0;
    const push = BAG_PUSH[clip] ?? 0.5;
    this.bag.hit(dir.x + dir.z * side, dir.z - dir.x * side, push);
    this.bagHits++;
    sfx.thump(push);
    const at = this.contactPoint(clip);
    at.x = Math.max(at.x, this.bag.object.position.x - this.bag.radius - 0.02);
    this.fx.burst(at, 0xfff3dc, finisher ? 16 : 8);
    this.glide.kick(finisher ? 1 : 0.35 + 0.35 * push);
  }

  /** The class behind her throws the same move a beat later, at the air (never two at once on a kid). */
  private mirror(clip: string) {
    for (const k of this.kids.values()) {
      if ((this.kidBusy.get(k) ?? 0) > this.time) continue;
      const d = 0.1 + Math.random() * 0.16;
      this.kidBusy.set(k, this.time + d + this.len(clip));
      this.later(d, () => { if (this.steps[this.stepI] === 'bag') this.spawn(this.chain(k, [clip], false)); });
    }
  }

  private *bagTime(): Co {
    const her = this.her, coach = this.coach;
    const at = this.bagSpot(her);
    this.say(LINES.bag, 2.4);
    this.shoot('bag', () => this.frameBag());
    const [cx, cz, cyaw] = this.coachBagSpot();
    const list: [Person, number, number, number][] = [[her, at.x, at.z, EAST], [coach, cx, cz, cyaw]];
    for (const k of this.kids.values()) list.push([k, BAG_ROW[k.id][0], BAG_ROW[k.id][1], EAST]);
    for (const [p] of list) { p.actor.rest = 'idle'; p.play('idle', 1, 0.4); }
    yield* this.gather(list, 4, 2.2);
    her.place(at.x, at.z, EAST, her.pos.y);
    coach.place(cx, cz, cyaw, coach.pos.y);
    if (this.noodle) this.noodle.visible = true;
    for (const [p] of list) if (p !== coach) { p.actor.rest = 'guard'; p.play('guard', 1, 0.3); }
    // the camera comes down to her bag
    const near = this.playShot();
    if (near) {
      const back = new THREE.Vector3(Math.sin(VIEWS.bag.yaw), 0, Math.cos(VIEWS.bag.yaw));
      const high = lookShot(near.pos.clone().addScaledVector(back, 1.6).add(new THREE.Vector3(0, 1.5, 0)), this.bag.object.position.clone().add(new THREE.Vector3(-0.3, 0.5, 0)), near.fov + 6);
      this.startCine('to-bag', [this.camNow(), high, this.playShot], 1.4, [0, 0.35, 1.4]);
    }
    yield* this.untilCine();
    // the class plan: which combos, and the pads she has
    const plan = this.questCombos ? { ...classPlan(this.classNo), combos: this.questCombos.map((c) => [...c]), memory: false } : classPlan(this.classNo);
    this.plan = plan;
    this.known = knownBefore(this.classNo);
    this.bagStats.combos = plan.combos.length;
    this.ui.setStripStars('🥊', 'Bag time', plan.combos.length, 0);
    this.ui.sayLower(true);
    this.layoutPads();
    let beat = plan.beat;
    for (this.comboI = 0; this.comboI < plan.combos.length; this.comboI++) {
      const combo = plan.combos[this.comboI];
      this.combo = combo;
      this.bagRound = this.comboI;
      // a move she has not had yet: its pad comes in with "New!"
      const fresh = combo.filter((m) => !this.known.has(m));
      if (fresh.length) {
        for (const m of fresh) this.known.add(m);
        this.layoutPads();
        for (const m of fresh) this.pads.markNew(MOVES[m].pad, true);
        sfx.stripe();
        this.say(`New move: ${MOVES[fresh[0]].name}!`, 1.8);
        yield* this.wait(1.0);
      }
      this.guided = false;
      let tries = 0;
      while (true) {
        yield* this.callCombo(combo, this.guided ? beat * 1.4 : beat);
        yield* this.herTurn(fresh.length > 0 || this.comboI < 2);
        if (!this.missed) break;
        tries++;
        this.bagStats.retries++;
        this.guided = true;
      }
      for (const m of fresh) this.pads.markNew(MOVES[m].pad, false);
      yield* this.celebrate(tries === 0);
      yield* this.questWait('combo');
      beat = Math.max(0.34, beat * 0.97);
    }
    this.pads.hide();
    this.ui.sayLower(false);
    this.say(LINES.bagDone, 2);
    coach.play('nod', 1, 0.3);
    yield* this.wait(1.2);
    if (this.noodle) this.noodle.visible = false;
    for (const [p] of list) { p.actor.rest = 'idle'; p.play('idle', 1, 0.5); }
    yield* this.wait(0.5);
    yield* this.questWait('bagEnd');
  }

  /** A quest stop (questAt): waits until the quest lets the class go on. */
  private *questWait(at: 'combo' | 'bagEnd' | 'award' | 'end'): Co {
    const p = this.questAt?.(at);
    if (!p) return;
    let done = false;
    void p.then(() => (done = true), () => (done = true));
    while (!done) yield;
  }

  /** The quest jumps the class to these steps now (quest 18: straight to Bag time, then the bow-out). */
  questJump(steps: StepId[]) {
    if (this.ended) return;
    this.co = null;
    this.timers = [];
    this.bowT = -1;
    this.kneelAll(0);
    this.cine = null;
    this.slowWin = null;
    this.steps = steps;
    this.startStep(0);
  }

  /** The pads for the moves she knows, in the thumb zone. */
  private layoutPads() {
    const st = this.ctx.stage;
    const all = new Set(this.known);
    for (const c of this.plan?.combos ?? []) for (const m of c) all.add(m);
    this.pads.layout(st.width, st.thumbZone(), padsOf(all), padsOf(this.known));
  }

  /** The coach calls the combo: he points at the bag and counts, its pictures pop up one by one in the bar. */
  private *callCombo(combo: MoveId[], beat: number): Co {
    this.turn = false;
    this.pads.setEnabled(false);
    this.pads.hint(null);
    this.ui.clearWords();
    const pr = this.ctx.stage.playRect();
    this.pads.bar0(combo, pr.y + 54, this.ctx.stage.width);
    const k = combo.find((m) => m === 'kick' || m === 'front');
    if (k === 'kick' || k === 'front') this.pads.setKick(k);
    this.coach.play('call_combo', 1, 0.2);
    const words: string[] = [];
    yield* this.wait(this.guided ? 0.6 : 0.4);
    if (this.guided) this.say('Slower this time!', 1.2);
    for (let i = 0; i < combo.length; i++) {
      if (i) yield* this.wait(beat);
      this.pads.callTile(i);
      sfx.call(i);
      words.push(MOVES[combo[i]].name + '!');
      this.say(words.join(' '), 1.2 + beat * (combo.length - i));
    }
    yield* this.wait(beat * 0.9);
    if (this.plan?.memory && !this.guided) this.pads.hideTiles();
  }

  /** The pad of the move she is to tap next (null when she has tapped them all). */
  private nextPad(): PadId | null {
    return this.expect < this.combo.length ? MOVES[this.combo[this.expect]].pad : null;
  }

  /** The hint on the next pad: the ring (guided, or with the hand after a pause), the ghost hand. */
  private padHint(hand: boolean) {
    const p = this.nextPad();
    if (!p) { this.pads.hint(null); return; }
    const m = this.combo[this.expect];
    if (m === 'kick' || m === 'front') this.pads.setKick(m);
    this.pads.hint(p, hand);
  }

  /** A pad touched (the moment it is touched; buffered: the move waits for her body if it is still busy). */
  private padTap(id: PadId) {
    if (!this.turn || this.ended || this.left) return;
    this.lastInput = this.time;
    this.everTapped = true;
    this.bagStats.taps++;
    if (this.expect >= this.combo.length || this.missed) return;
    const want = this.combo[this.expect];
    if (padFits(id, want)) {
      this.accept(want, false);
      this.pads.flash(id);
      return;
    }
    // the wrong pad: it wobbles; the first time the combo goes again slower, guided it just shows the right one
    this.pads.wobble(id);
    sfx.again();
    this.bagStats.wrongs++;
    if (this.guided) { this.padHint(true); return; }
    this.missed = 'wrong';
    this.bagStats.log.push(`wrong ${id} for ${want}`);
    this.pads.setEnabled(false);
    this.pads.hint(null);
    this.say(`Oops! ${MOVES[want].name} first!`, 2);
  }

  /** A right move: into the queue, its tile lights, the next pad gets ready. */
  private accept(m: MoveId, auto: boolean) {
    this.queue.push(m);
    this.expect++;
    if (auto) this.bagAuto++;
    sfx.pad(this.expect - 1);
    this.pads.tileNow(this.expect);
    if (this.expect >= this.combo.length) this.pads.hint(null);
    else if (this.guided) this.padHint(false);
    else this.pads.hint(null);
  }

  /** Her turn: taps go into the queue, her body throws them one after the other with the real clips. */
  private *herTurn(intro: boolean): Co {
    const her = this.her, coach = this.coach;
    this.expect = 0;
    this.thrown = 0;
    this.queue = [];
    this.missed = null;
    this.noodleRun = null;
    this.busyUntil = this.time;
    this.strikeEnd = this.time;
    this.lastInput = this.time;
    this.turn = true;
    this.pads.setEnabled(true);
    this.pads.tileNow(0);
    this.padHint(intro);
    if (!intro && !this.guided) this.pads.hint(null);
    let handShown = intro;
    let guardOn = true;
    let missAt = -1;
    while (true) {
      const dt: number = yield;
      const now = this.time;
      const n = this.combo.length;
      const nk = this.combo.slice(this.expect).find((m) => m === 'kick' || m === 'front');
      if (nk === 'kick' || nk === 'front') this.pads.setKick(nk);
      // no taps at all for a while: the move plays by itself (she is never stuck)
      if (!this.missed && this.expect < n && this.queue.length === 0 && now - this.lastInput > AUTO_HIT && !(this.noodleRun && !this.guided)) {
        this.lastInput = now;
        this.accept(this.combo[this.expect], true);
      }
      // a pause: the ghost hand shows the pad to tap
      if (!this.missed && this.expect < n && now - this.lastInput > PAD_HINT && !handShown) { this.padHint(true); handShown = true; }
      if (now - this.lastInput < 0.05) handShown = false;
      // the noodle: it comes when the block is the next thing to happen
      const nr = this.noodleRun;
      if (!nr && !this.missed && this.thrown < n && this.combo[this.thrown] === 'block' && now >= this.busyUntil - 0.25) {
        this.noodleRun = { t: 0, speed: this.guided ? 0.8 : 1, hit: false, blockAt: null, at: now };
        coach.play('noodle_swing', this.noodleRun.speed, 0.15);
        if (this.expect <= this.thrown) { this.pads.hint('block', true); handShown = true; this.say('Block!', 1.4); }
      }
      if (nr) {
        const blockIn = this.expect > this.thrown || nr.blockAt !== null;
        // guided: he waits at the top of the swing until she taps Block
        if (this.guided && !blockIn && nr.t >= NOODLE_UP) { nr.t = NOODLE_UP; coach.play('noodle_swing', 0); }
        else { if (coach.actor.current === 'noodle_swing') coach.play('noodle_swing', nr.speed); nr.t += dt * nr.speed; }
        if (!nr.hit && nr.t >= NOODLE_HIT) {
          nr.hit = true;
          if (nr.blockAt !== null) {
            this.bagStats.blocks++;
            sfx.boing();
            const w = her.pos.clone().add(new THREE.Vector3(0.18, 0.85, 0));
            this.fx.burst(w, 0xbff0c8, 14);
            this.glide.kick(0.5);
            this.popOver('Block!', 'good');
          } else if (!this.missed) {
            // too late: a soft bonk, a giggle, and the same combo again, slower
            this.bagStats.bonks++;
            this.missed = 'late';
            this.bagStats.log.push('late block');
            her.play('oops', 1, 0.08);
            sfx.bonk();
            this.glide.kick(0.4);
            this.pads.setEnabled(false);
            this.pads.hint(null);
            this.say('Bonk! Hands up next time!', 2);
            this.strikeEnd = now + this.len('oops') - 0.1;
            this.busyUntil = this.strikeEnd;
          }
        }
        if (nr.t >= this.len('noodle_swing')) this.noodleRun = null;
      }
      // the next move in the queue, once her body is ready for it
      if (!this.missed && this.queue.length && now >= this.busyUntil) {
        const m = this.queue[0];
        if (m === 'block') {
          const run = this.noodleRun;
          const left = run ? (NOODLE_HIT - run.t) / run.speed : Infinity;
          const ev = packEvent('block_high', 'block') ?? 0.16;
          if (run && !run.hit && left <= ev + 0.04) {
            this.queue.shift();
            this.startMove(m);
            run.blockAt = now + ev;
            guardOn = false;
          }
        } else {
          this.queue.shift();
          this.startMove(m);
          guardOn = false;
        }
      }
      // back to the guard when nothing more is coming
      if (!guardOn && now >= this.strikeEnd && !this.queue.length) {
        if ((this.missed as string | null) !== 'late') her.play('guard', 1, 0.12);
        this.strike = '';
        guardOn = true;
      }
      // done: every move thrown, the last one over, the noodle down
      if (!this.missed && this.expect >= n && this.thrown >= n && now >= this.strikeEnd && (!this.noodleRun || this.noodleRun.hit)) break;
      // a miss: let the move in the air finish, then the wobble, then the combo again
      const miss = this.missed as 'wrong' | 'late' | null;
      if (miss) {
        this.queue = [];
        if (missAt < 0 && now >= this.strikeEnd) {
          missAt = now;
          if (miss === 'wrong') { her.play('oops', 1, 0.12); sfx.again(); }
        }
        if (missAt >= 0 && now - missAt >= (miss === 'wrong' ? this.len('oops') - 0.15 : 0)) break;
      }
    }
    this.turn = false;
    this.pads.setEnabled(false);
    this.pads.hint(null);
    her.play('guard', 1, 0.2);
    this.strike = '';
    if (this.noodleRun) { yield* this.until(() => !this.noodleRun || this.noodleRun.t >= this.len('noodle_swing') - 0.05, 2); this.noodleRun = null; }
  }

  /** Throw one move now (the real clip; the bag reacts at its contact). The last of a combo gets the slow-motion shot. */
  private startMove(m: MoveId) {
    const her = this.her;
    const clip = MOVES[m].clip;
    const first = this.thrown === 0;
    if (her.actor.current === clip) her.actor.play('guard', 1, 0);
    her.play(clip, 1, first ? 0.08 : CHAIN_FADE);
    this.strike = clip;
    this.thrown++;
    this.bagStats.log.push(clip);
    const last = this.thrown === this.combo.length && this.expect === this.combo.length;
    const c = packEvent(clip, 'contact');
    const fin = last && c !== undefined && this.combo.length > 1;
    if (c !== undefined) this.later(c, () => this.contact(clip, fin));
    this.mirror(clip);
    const len = this.len(clip);
    this.busyUntil = this.time + Math.max(0.3, len - CHAIN_OVERLAP);
    this.strikeEnd = this.time + len - 0.06;
    if (fin) this.finisher(clip, c!);
  }

  /**
   * The last hit of a combo: the camera swings down low beside her (0.3 s), time slows round the contact, it
   * rests there a moment and glides back up to the play view. Under 1.5 s in all; a tap skips it.
   */
  private finisher(clip: string, contact: number) {
    this.bagStats.finishers++;
    const st = this.ctx.stage, her = this.her;
    const at = this.bagSpot(her);
    // a low camera (looking a little up) from the open south side, a little toward the bag: her whole body, the
    // strike and the bag fill the screen; the pads step aside while it plays (nothing to tap then)
    const boxes = [placeBox(her.extents('guard'), at, EAST).union(placeBox(her.extents(clip), at, EAST)), this.bag.box()];
    const pr = st.playRect(), tz = st.thumbZone();
    const rect = { x: 0, y: pr.y + 140, w: st.width, h: tz.y + tz.h - 16 - (pr.y + 140) };
    const low = fit(boxes, { yaw: 0.42, pitch: -0.1, fov: 40 }, st.width, st.height, rect, 6);
    this.slowWin = { from: this.time + contact - 0.1, to: this.time + contact + 0.08 };
    const tHit = contact - 0.1 + 0.1 / 0.33;
    const rest = tHit + 0.08 / 0.33 + 0.12;
    this.startCine('finisher', [this.camNow(), low, low, this.playShot], rest + 0.42, [0, Math.min(0.3, tHit - 0.05), rest, rest + 0.42]);
  }

  /** A combo done: a star, the bar glows, a word, the coach nods. */
  private *celebrate(clean: boolean): Co {
    yield* this.untilCine(2);
    this.bagStats.done++;
    if (clean) this.bagStats.perfect++;
    this.ui.setStripStars('🥊', 'Bag time', this.bagStats.combos, this.bagStats.done);
    this.pads.barDone(true);
    const last = this.comboI === (this.plan?.combos.length ?? 1) - 1;
    sfx.combo(last);
    const top = this.bag.object.position.clone().add(new THREE.Vector3(0, this.bag.height + 0.1, 0));
    this.fx.burst(top, 0xffe27a, last ? 40 : 22);
    if (last) this.fx.confettiAt(top, 80);
    this.popOver(clean ? (this.combo.length > 1 ? 'Perfect!' : pick(LINES.bagPraise)) : pick(LINES.bagPraise), clean ? 'gold' : 'good');
    this.coach.play('nod', 1, 0.25);
    yield* this.wait(last ? 1.2 : 0.8);
    this.pads.barDone(false);
    this.pads.hideBar();
  }

  /** Run a side script next to the class script (a kid's own combo). */
  private spawn(co: Co) {
    co.next(0);
    this.side.push(co);
  }

  // ------------------------------------------------------------------ the end
  private finish() {
    if (this.ended) return;
    this.award();
    this.ended = true;
    this.co = null;
    this.clearInput();
    const s = this.slice;
    const b = beltInfo(s.belt);
    if (this.newBelt) this.ui.showEnd({ title: `${b.name} belt!`, line: 'You did it! Everyone is so proud!', belt: s.belt, stripes: s.stripes, take: this.stars, graduation: true });
    else this.ui.showEnd({ title: `Stripe ${s.stripes} of ${STRIPES_PER_BELT}!`, line: s.stripes >= STRIPES_PER_BELT && nextBelt(s.belt) ? 'Next class: your new belt!' : 'Great class, Arianna!', belt: s.belt, stripes: s.stripes, take: this.stars, graduation: false });
    this.waitKind = 'end';
    this.waitSince = this.time;
    for (const p of this.people()) if (p.actor.current !== 'seiza') { p.actor.rest = 'idle'; p.play('idle', 1, 0.4); }
    this.her.play('cheer', 1, 0.3);
    this.shoot('end', () => this.frameHero());
    setTimeout(() => {
      if (this.left) return;
      sfx.star(3);
      this.ctx.hud.setCounts({ stars: save.stars + this.stars, squishies: save.squishies, day: save.day });
    }, 1400);
  }

  /** "✕ Leave", any time: the normal end after the class (the stars), else straight out (nothing lost, no stars). */
  leaveNow() {
    if (this.left) return;
    if (this.ended) { this.back(); return; }
    this.left = true;
    this.ctx.leave({ stars: 0, next: 'town' });
  }

  private back() {
    if (!this.ended || this.left) return;
    this.left = true;
    this.ctx.leave({ stars: this.stars, next: 'town' });
  }

  // ------------------------------------------------------------------ per frame
  update(realDt: number) {
    this.realTime += realDt;
    // slow motion: game time runs slower inside the window (eased in and out)
    const want = this.slowWin && this.time >= this.slowWin.from && this.time < this.slowWin.to ? 0.33 : 1;
    if (this.slowWin && this.time >= this.slowWin.to) this.slowWin = null;
    this.timeScale += (want - this.timeScale) * Math.min(1, realDt * 25);
    if (Math.abs(this.timeScale - want) < 0.01) this.timeScale = want;
    const dt = realDt * this.timeScale * (this.questPre ? this.questPre(realDt) : 1);
    this.time += dt;
    // timers
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.at <= this.time);
      this.timers = this.timers.filter((t) => t.at > this.time);
      for (const t of due) t.fn();
    }
    // the class script (it waits while a quest has the gym: quest.ts)
    this.questHeld = this.co ? dojoQuestHold(this, dt) : false;
    if (this.co && !this.questHeld) {
      const r = this.co.next(dt);
      if (r.done) { this.co = null; this.nextStep(); }
    }
    if (this.side.length) this.side = this.side.filter((c) => !c.next(dt).done);
    this.bag.update(dt);
    // slides
    for (const s of this.slides) {
      s.t += dt;
      const k = smooth(s.t / s.d);
      s.p.pos.x = s.from.x + (s.to.x - s.from.x) * k;
      s.p.pos.z = s.from.z + (s.to.z - s.from.z) * k;
      s.p.actor.yaw = s.y0 + (s.y1 - s.y0) * k;
    }
    this.slides = this.slides.filter((s) => s.t < s.d);
    // the kneeling bow
    if (this.bowT >= 0) {
      this.bowT += dt;
      const t = this.bowT;
      const k = t < 0.7 ? smooth(t / 0.7) : t < 1.2 ? 1 : smooth(1 - (t - 1.2) / 0.7);
      for (const p of this.bowers) p.kneelBow = k;
    }
    for (const p of this.thenSit) {
      if (!p.settled) continue;
      p.play('seiza', 1, 0.5);
      p.actor.rest = 'seiza';
      this.thenSit.delete(p);
    }
    for (const p of this.people()) p.update(dt);
    // the bell, the flags
    if (this.room.bell && this.bellSwing > 0) {
      this.bellSwing = Math.max(0, this.bellSwing - dt * 0.6);
      this.room.bell.rotation.x = Math.sin(this.time * 9) * 0.35 * this.bellSwing;
    }
    this.room.flags.forEach((f, i) => (f.rotation.y = Math.sin(this.time * 1.3 + i) * 0.06));
    this.fx.update(dt);
    this.sparkles(realDt);
    this.hints();
    this.updateCamera(realDt, false);
    this.ui.update(realDt);
    this.pads?.root.classList.toggle('cine', this.cine?.name === 'finisher');
  }

  /**
   * The shimmer. Gold on her gi while the gi quest holds the class (Coach Rafa comes to her: there is nothing
   * to walk to or touch in the gym, so no Baxter pointer); the bag sparkles in Bag time until her first strike.
   */
  private sparkles(dt: number) {
    const sh = this.shimmer, her = this.her;
    if (this.questHeld && this.questGlow) sh.set('quest:gi', () => her.pos.clone().setY(her.pos.y + her.height * 0.5), { kind: 'gold', size: 1.2 });
    else sh.off('quest:gi');
    const bagOn = this.steps[this.stepI] === 'bag' && !this.ended && this.plan !== null && this.bagStats.taps === 0;
    if (bagOn) sh.set('do:bag', () => this.bag.object.position.clone().setY(this.room.matTop + 1.05), { kind: 'normal', size: 1.1 });
    else sh.off('do:bag');
    const st = this.ctx.stage;
    sh.update(dt, (st.height * st.ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
  }

  private hints() {
    if (!this.waitKind || this.ui.hintShown || this.time - this.waitSince < IDLE_HINT) return;
    const b = this.ui.boxes();
    if (this.waitKind === 'bow' && b.button) this.ui.hint({ x: b.button.x + b.button.w * 0.7, y: b.button.y + b.button.h * 0.55 }, 'tap');
    else if (this.waitKind === 'end' && b.back) this.ui.hint({ x: b.back.x + b.back.w * 0.7, y: b.back.y + b.back.h * 0.55 }, 'tap');
    else if (this.waitKind === 'hit' && b.button) this.ui.hint({ x: b.button.x + b.button.w * 0.7, y: b.button.y + b.button.h * 0.55 }, 'tap');
    else if (this.waitKind === 'beat') this.hintBeat();
  }

  /** Where the strip, the meter and the coach's bubble end (column px). */
  private uiTop() {
    const pr = this.ctx.stage.playRect();
    const bag = this.steps[this.stepI] === 'bag' && !this.ended;
    return pr.y + (bag ? 134 : 104) + (this.ui?.meterShown ? 48 : 0);
  }

  /** The play rect less the strip, the bubble and the pop-word band at its top. */
  private sceneRect() {
    const pr = this.ctx.stage.playRect();
    if (this.ended) return { ...pr };
    const top = this.uiTop() + WORD_BAND;
    return { x: pr.x, y: top, w: pr.w, h: pr.y + pr.h - top };
  }

  private updateCamera(dt: number, snap: boolean) {
    if (this.cutNext) { snap = true; this.cutNext = false; }
    const st = this.ctx.stage;
    const f = this.framing();
    let rect = this.sceneRect();
    if (f.noBand && !this.ended) rect = { ...rect, y: rect.y - WORD_BAND, h: rect.h + WORD_BAND };
    if (this.ended) {
      const b = this.ui.boxes();
      if (b.endCard && b.back) rect = { x: 0, y: b.endCard.y + b.endCard.h + 6, w: st.width, h: b.back.y - 12 - (b.endCard.y + b.endCard.h + 6) };
    }
    this.camera.aspect = st.width / st.height;
    const bump = this.pitchBump.get(this.shot) ?? 0, wide = this.fovBump.get(this.shot) ?? 0;
    const view = bump || wide ? { ...f.view, pitch: f.view.pitch + bump, fov: f.view.fov + wide } : f.view;
    const shot = fit(f.boxes, view, st.width, st.height, rect, f.margin ?? 12);
    if (snap || ++this.edgeFrame % 8 === 0) this.clampToRoom(shot);
    this.glide.set(shot, snap && !this.cine);
    if (this.cine) {
      const pose = this.cine.step(dt);
      if (pose) this.glide.hold(pose);
      if (this.cine.done) this.cine = null;
    } else if (!snap) this.glide.update(dt, 3.2);
    this.glide.write(dt);
    const qv = this.questView;
    if (qv) {
      this.camera.position.copy(qv.pos);
      this.camera.fov = qv.fov;
      this.camera.lookAt(qv.look);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
    }
    // the pictures' side views (test hook `setCam`)
    const dc = this.debugCam;
    if (dc) {
      this.camera.position.set(dc[0], dc[1], dc[2]);
      this.camera.fov = dc[6];
      this.camera.lookAt(dc[3], dc[4], dc[5]);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
    }
  }
  private debugCam: number[] | null = null;

  /** The play view the framing wants now (the last key of every camera move: it always comes back). */
  private playShot = (): Shot | null => this.glide.target;

  /** The camera's pose now (the first key of a move). */
  private camNow(): Shot {
    const c = this.glide.cur;
    return { pos: c.pos.clone(), quat: c.quat.clone(), fov: c.fov };
  }

  /** Start a cinematic move (real seconds, under 1.5 s; a tap skips it). */
  private startCine(name: string, keys: CineKey[], dur: number, times: number[] | null = null) {
    this.cine = new Cine(name, keys, Math.min(1.5, dur), times);
    this.cineLog.push({ name, at: this.time, dur: this.cine.dur, skipped: false });
  }

  /** Wait (game time) until the camera move is over. */
  private *untilCine(max = 3): Co {
    yield* this.until(() => !this.cine, max);
  }

  /**
   * The clamp that keeps the room's edges out of the picture: if a top corner of the play rect would see past
   * the walls, this shot looks down a little more (a bottom corner past the floor: a little less), a step at a
   * time, remembered for the shot.
   */
  private clampToRoom(shot: { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number }) {
    const cam = this.probe;
    cam.aspect = this.camera.aspect;
    cam.fov = shot.fov;
    cam.position.copy(shot.pos);
    cam.quaternion.copy(shot.quat);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    // the camera must not stand behind a wall (above the walls or south of the cut-away south wall is fine)
    if (this.behindWall(shot.pos)) {
      this.fovBump.set(this.shot, Math.min(26, (this.fovBump.get(this.shot) ?? 0) + 2));
      return;
    }
    const e = this.edges(cam);
    const bump = this.pitchBump.get(this.shot) ?? 0;
    if (!e[0].hit || !e[1].hit) this.pitchBump.set(this.shot, Math.min(0.2, bump + 0.02));
    else if (!e[2].hit || !e[3].hit) this.pitchBump.set(this.shot, Math.max(-0.2, bump - 0.02));
  }

  private behindWall(p: THREE.Vector3) {
    return p.y < 3.0 && (Math.abs(p.x) > 6.85 || p.z < -4.85);
  }

  // ------------------------------------------------------------------ boxes
  /** A person's box in the world for a clip (its measured extents), at where they stand. */
  private boxOf(p: Person, clip: string, also?: string) {
    const b = placeBox(p.extents(clip), p.pos, p.actor.yaw);
    if (also) b.union(placeBox(p.extents(also), p.pos, p.actor.yaw));
    return b;
  }

  /** A screen point for a pop word: in the band above the people (below the bubble), over `p` sideways. */
  private wordAt(p: THREE.Vector3) {
    const s = this.screen(p);
    if (this.steps[this.stepI] === 'bag' && !this.ended) {
      // Bag time: over the bag, under the combo bar and the coach's bubble
      const b = this.screen(this.bag.object.position.clone().add(new THREE.Vector3(0, this.bag.height + 0.3, 0)));
      return { x: (s.x + b.x) / 2, y: Math.max(this.ctx.stage.playRect().y + 206, b.y) };
    }
    return { x: s.x, y: this.uiTop() + WORD_BAND / 2 };
  }

  /** A pop word above her. */
  private popOver(text: string, kind = '') {
    const s = this.wordAt(this.her.pos.clone().add(new THREE.Vector3(0, this.her.height, 0)));
    this.ui.popWord(text, s.x, s.y, kind);
  }

  private screen(p: THREE.Vector3) {
    const st = this.ctx.stage;
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height };
  }

  private projBox(b: THREE.Box3): Box {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      const s = this.screen(new THREE.Vector3(x, y, z));
      x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /** Standing size on screen: the person's idle extents where they are now. */
  private standBox(p: Person): Box {
    return this.projBox(placeBox(p.extents('idle'), p.pos, p.actor.yaw));
  }

  /** The posed body on screen right now (skinned vertices, every 10th). */
  private poseBox(p: Person): Box {
    p.object.updateMatrixWorld(true);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    p.object.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !m.visible) return;
      const pos = m.geometry.getAttribute('position');
      for (let j = 0; j < pos.count; j += 10) {
        v.fromBufferAttribute(pos, j);
        m.applyBoneTransform(j, v);
        v.applyMatrix4(m.matrixWorld);
        const s = this.screen(v);
        x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y);
      }
    });
    if (!Number.isFinite(x0)) return this.standBox(p);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /**
   * The screen box of part of a person: 'head' (vertices skinned mostly to the head bone) or 'belt'
   * (the meshes drawn with the belt or stripe material). Null when there is no such part.
   */
  /** The world box of her belt (and stripe) meshes as posed now. */
  private partWorldBox(p: Person, part: 'belt'): THREE.Box3 | null {
    p.object.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    p.object.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !m.visible) return;
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
      if (!mat.name.startsWith(part)) return;
      const pos = m.geometry.getAttribute('position');
      for (let j = 0; j < pos.count; j += 2) {
        v.fromBufferAttribute(pos, j);
        m.applyBoneTransform(j, v);
        box.expandByPoint(v.applyMatrix4(m.matrixWorld));
      }
    });
    return box.isEmpty() ? null : box;
  }

  private partBox(p: Person, part: 'head' | 'belt' | 'stripe'): Box | null {
    p.object.updateMatrixWorld(true);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    p.object.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !m.visible) return;
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
      let head = -1;
      if (part === 'belt') { if (!/^belt/.test(mat.name)) return; }
      else if (part === 'stripe') { if (mat.name !== 'belt_stripe') return; }
      else {
        head = m.skeleton.bones.findIndex((b) => b.name === 'head');
        if (head < 0) return;
      }
      const pos = m.geometry.getAttribute('position');
      const si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
      const step = part === 'head' ? 3 : 1;
      for (let j = 0; j < pos.count; j += step) {
        if (head >= 0) {
          let w = 0;
          for (let k = 0; k < 4; k++) if (si.getComponent(j, k) === head) w += sw.getComponent(j, k);
          if (w < 0.5) continue;
        }
        v.fromBufferAttribute(pos, j);
        m.applyBoneTransform(j, v);
        v.applyMatrix4(m.matrixWorld);
        const s = this.screen(v);
        x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y);
      }
    });
    return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }

  /**
   * What the camera sees at the play rect's four corners (2 px in): the room (floor, wall, mat...) or
   * nothing (the empty space past the room's edges).
   */
  private edges(camera: THREE.PerspectiveCamera = this.camera) {
    const st = this.ctx.stage, pr = st.playRect();
    camera.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const corners = [[pr.x + 2, pr.y + 2], [pr.x + pr.w - 2, pr.y + 2], [pr.x + 2, pr.y + pr.h - 2], [pr.x + pr.w - 2, pr.y + pr.h - 2]];
    const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
    return corners.map(([x, y]) => {
      ray.setFromCamera(new THREE.Vector2((x / st.width) * 2 - 1, 1 - (y / st.height) * 2), camera);
      const hit = ray.intersectObject(this.room.root, true).find((h) => shown(h.object));
      return { x, y, hit: hit ? hit.object.name || hit.object.parent?.name || 'room' : null };
    }).concat(camera === this.camera && this.behindWall(camera.position) ? [{ x: -1, y: -1, hit: null }] : []);
  }

  // ------------------------------------------------------------------ state + hooks
  // ------------------------------------------------------------------ her iPad (src/game/ipad, docs/IPAD.md)
  private ipadH: IpadHost | null = null;
  /** The gym joins the iPad once the class is over (never in a combo or a roll). */
  ipadHost(): IpadHost {
    return (this.ipadH ??= {
      free: () => this.ended && !this.left && !this.cine && !awayBusy(),
      body: () => ({ actor: this.her.actor, stands: true }),
      here: () => 'dojo',
      canLeave: () => this.ended,
      go: () => {
        if (!this.ended) return 'no';
        this.back();
        return 'ok';
      },
    });
  }

  snapshot() {
    const s = this.slice;
    const step = this.ended ? 'end' : this.steps[this.stepI];
    const models = [this.her, this.coach, ...this.kids.values()];
    return {
      scene: this.id,
      room: this.room.real ? 'dojo.glb' : 'greybox',
      shimmer: this.shimmer.describe(),
      step,
      stepIndex: this.stepI,
      steps: [...this.steps],
      stepLog: this.stepLog.map((x) => x.id),
      graduation: this.grad,
      classNo: this.classNo,
      stripes: s.stripes,
      belt: s.belt,
      stripeShown: this.stripeShown,
      beltShown: this.ui ? this.uiBelt() : null,
      herBeltColor: this.herBelt(),
      usingGi: this.usingGi,
      herModel: this.her.model,
      usingModels: models.every((p) => p.real && p.pack),
      models: Object.fromEntries(models.map((p) => [p.id, p.model + (p.real ? '' : ' (placeholder)')])),
      move: this.move,
      demo: this.demo,
      demoBy: this.demoBy?.id ?? null,
      bag: { model: this.bag.real ? 'dojo_props.glb' : 'greybox', round: this.bagRound, rounds: this.plan?.combos.length ?? 0, hits: this.bagHits, auto: this.bagAuto,
        tilt: this.bag.tilt, strike: this.strike, at: [this.bag.object.position.x, this.bag.object.position.z], radius: this.bag.radius,
        combo: [...this.combo], expect: this.expect, thrown: this.thrown, queue: [...this.queue], turn: this.turn, guided: this.guided, missed: this.missed,
        next: this.turn ? this.nextPad() : null, known: [...this.known], noodle: this.noodleRun ? { t: this.noodleRun.t, hit: this.noodleRun.hit, blocked: this.noodleRun.blockAt !== null } : null,
        padHint: this.pads?.hintAt ?? null, bar: this.pads?.barState() ?? [], ...this.bagStats, log: this.bagStats.log.slice(-12) },
      timeScale: this.timeScale,
      cine: this.cine ? { name: this.cine.name, t: this.cine.t, dur: this.cine.dur } : null,
      cines: this.cineLog.map((c) => ({ ...c })),
      waiting: this.waitKind,
      beat: this.beat ? { toClose: this.beat.close - this.time, d: this.beat.d } : null,
      clips: { her: this.her.actor.current, maya: this.maya.actor.current, coach: this.coach.actor.current, demo: (this.demoBy ?? this.coach).actor.current },
      perfect: this.perfect, good: this.good, autoReps: this.autoReps, streak: this.streak, bestStreak: this.bestStreak,
      stars: this.stars,
      ended: this.ended,
      left: this.left,
      awardAt: this.awardAt,
      newBelt: this.newBelt,
      shot: this.shot,
      hint: this.ui?.hintShown ?? false,
      say: this.ui?.sayText ?? '',
      sounds: { ...played },
      slice: { classes: s.classes, stripes: s.stripes, belt: s.belt, bestStreak: s.bestStreak, graduations: [...s.graduations], stars: s.stars },
      time: this.time,
    };
  }

  private uiBelt() {
    const el = this.ui.root.querySelector('.pl-dojo-belt') as HTMLElement | null;
    return el ? { belt: el.dataset.belt, stripes: Number(el.dataset.stripes) } : null;
  }

  private herBelt() {
    let c: string | null = null;
    this.her.actor.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || c) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const b = mats.find((x) => x.name === 'belt') as THREE.MeshStandardMaterial | undefined;
      if (b) c = '#' + b.color.getHexString();
    });
    return c;
  }

  private hooks() {
    const self = this;
    return {
      scene: self,
      state: () => self.snapshot(),
      /** Screen boxes (column px): the people (standing size and posed body), the buttons, the arrow, the UI. */
      boxes() {
        self.camera.updateMatrixWorld(true);
        const ui = self.ui.boxes();
        return {
          arianna: self.standBox(self.her), ariannaPose: self.poseBox(self.her),
          maya: self.standBox(self.maya), mayaPose: self.poseBox(self.maya),
          coach: self.standBox(self.coach), coachPose: self.poseBox(self.coach),
          bag: self.projBox(self.bag.box()),
          buttons: self.ui.buttons(), beat: ui.beat ?? null, ui, fonts: self.ui.fonts(),
          playRect: self.ctx.stage.playRect(), thumbZone: self.ctx.stage.thumbZone(), sceneRect: self.sceneRect(),
          herHead: self.partBox(self.her, 'head'), coachHead: self.partBox(self.coach, 'head'),
          herBelt: self.partBox(self.her, 'belt'), herStripes: self.partBox(self.her, 'stripe'),
        };
      },
      /** The room at the play rect's corners (null = empty space past the room). */
      edges: () => self.edges(),
      pitchBump: () => Object.fromEntries(self.pitchBump),
      /** A tap without a finger (the beat, the Bow button, a bag round). */
      tap() {
        if (self.waitKind === 'bow') self.button('bow');
        else self.tap();
      },
      /**
       * For the pictures and the tests: stand her in guard at the bag (the class script stops) and throw
       * these strikes as a chain. Returns the seconds from now to each contact, and the chain's length.
       */
      hit(clips: string[]) {
        self.co = null;
        self.side = [];
        self.timers = [];
        self.clearInput();
        const at = self.bagSpot(self.her);
        self.her.place(at.x, at.z, EAST, at.y);
        self.her.actor.rest = 'guard';
        self.her.actor.play('guard', 1, 0);
        self.shoot('bag', () => self.frameBag(), true);
        const out: { clip: string; start: number; contact: number | null; reach: number[] | null }[] = [];
        let t = 0;
        clips.forEach((c, i) => {
          const e = packEvent(c, 'contact');
          const r = packFit(self.her.actor, c)?.reach;
          out.push({ clip: c, start: t, contact: e === undefined ? null : t + e, reach: r ? r.toArray() : null });
          t += Math.max(0.3, self.len(c) - (i < clips.length - 1 ? CHAIN_OVERLAP : 0.06));
        });
        self.spawn(self.chain(self.her, clips));
        return { strikes: out, length: t, spot: at.toArray(), bag: [...BAG_AT], radius: self.bag.radius };
      },
      skipStep: () => self.skipStep(),
      /** Bag time's pads: id, the move shown, box (column px), whether they take taps now. */
      pads: () => self.pads.padBoxes(),
      barBox: () => self.pads.barBox(),
      /** Press a pad without a finger (as a touch would). */
      pad: (id: PadId) => self.padTap(id),
      /** Pictures from another place: [x, y, z, lookX, lookY, lookZ, fov], or null for the game's camera. */
      setCam: (c: number[] | null) => {
        self.debugCam = c;
        self.glide.write(0);
        if (c) {
          self.camera.position.set(c[0], c[1], c[2]);
          self.camera.fov = c[6];
          self.camera.lookAt(c[3], c[4], c[5]);
          self.camera.updateProjectionMatrix();
          self.camera.updateMatrixWorld(true);
        }
      },
      /** Skip the camera move now (as a tap would). */
      skipCine: () => self.tap(),
      /** Run the game for `seconds` of game time (60 steps a second). */
      fastForward(seconds: number) {
        const lt = (window as unknown as { __lt?: { tick: (dt: number, draw?: boolean) => void } }).__lt;
        for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
          if (lt) lt.tick(1 / 60, false); else self.update(1 / 60);
        }
        return self.snapshot();
      },
      /** Set her stripes / belt (with four stripes this class ends with the next belt). */
      setProgress(p: { stripes?: number; belt?: string }) {
        setProgress(self.slice, p);
        self.dressHer();
        if (!self.awarded) self.grad = graduationDue(self.slice);
        return self.snapshot();
      },
      belts: () => BELTS.map((b) => b.id),
    };
  }
}
