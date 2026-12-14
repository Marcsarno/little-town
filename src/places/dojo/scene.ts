// The jiu-jitsu class (docs/places/dojo.md, PLAN.md 4.3). Portrait. One visit = one class of about three
// minutes that always moves forward and can never be failed:
//   1 bow in: the class kneels in a line, Coach Rafa says hello, one big Bow button, everyone bows;
//   2 warm-up: three moves (break-fall, forward roll, shrimp, bridge, technical stand-up, picked by class
//     number); the coach shows each, then the class does it with her: a ring closes on the big beat button
//     and she taps; a wide window counts (Perfect / Good); no tap = the coach counts again slower, and after
//     two misses the move plays anyway;
//   3 move of the day with Maya (grip-and-pull, sweep, escape, cycling): the coach shows it with Leo, then
//     the girls do it three times taking turns; her input is one swipe the way of the big arrow;
//   4 friendly roll: the same three swipes, arrows one at a time, each right swipe plays a move and fills the
//     teamwork meter they share; full, they bow to each other; no winner, no loser;
//   5 bow out: line up, bow, the coach ties a stripe on her belt (belt_tie + belt_receive), the stripe card.
// After four stripes the next class is a graduation: the family sits on the bench, a short show (one warm-up
// move, two drill reps), the coach ties the next belt on (its colour changes at the knot), confetti, cheers
// and a hug; then the class bows out.
// Test hook window.__dojo: state(), boxes(), tap(), swipe(dir), skipStep(), fastForward(s), setProgress(p).
import * as THREE from 'three';
import type { Capture } from '../../core/input';
import { Daylight } from '../../core/lights';
import { save } from '../../core/save';
import { TOP_BAND } from '../../core/stage';
import { packEvent, packFit, packInfo } from '../../game/clip-pack';
import { Fx } from '../../game/fx';
import type { GameScene } from '../../game/scene-manager';
import type { PlaceContext } from '../registry';
import { Glide, fit, placeBox, type View } from './camera';
import {
  BELTS, COACH, DEMO_KID, DRILLS, DRILL_ORDER, DRILL_REPS, FAMILY, KIDS, LINES, PARTNER, REPS, ROLL_MOVES, STRIPES_PER_BELT, WARMUPS,
  belt as beltInfo, beltColor, drillFor, nextBelt, warmupsFor, type Drill, type DrillId, type SwipeDir, type WarmMove,
} from './data';
import { Person, loadArianna, loadFamilyMember, loadPerson } from './people';
import { finishClass, graduate, graduationDue, loadProgress, setProgress, type DojoSave } from './progress';
import { loadRoom, type Room } from './room';
import { played, sfx } from './sfx';
import { DojoUi, type Box } from './ui';

type Co = Generator<void, void, number>;
type StepId = 'bow_in' | 'warmup' | 'drill' | 'roll' | 'bow_out' | 'show' | 'belt';
const CLASS_STEPS: StepId[] = ['bow_in', 'warmup', 'drill', 'roll', 'bow_out'];
const GRAD_STEPS: StepId[] = ['bow_in', 'show', 'belt', 'bow_out'];
const STEP_INFO: Record<StepId, { title: string; icon: string; line: string }> = {
  bow_in: { title: 'Bow in', icon: '🙇', line: 'Say hello to Coach Rafa!' },
  warmup: { title: 'Warm-up', icon: '🤸', line: 'Tap when the ring closes!' },
  drill: { title: 'Move of the day', icon: '🤝', line: 'Swipe the way of the arrow!' },
  roll: { title: 'Friendly roll', icon: '💞', line: 'Fill the teamwork meter!' },
  bow_out: { title: 'Bow out', icon: '🙇', line: 'Thank you, Coach!' },
  show: { title: 'Show time', icon: '🌟', line: 'Show your family!' },
  belt: { title: 'New belt', icon: '🎉', line: 'Your big day!' },
};

const IDLE_HINT = 6;        // seconds without progress before the hand shows
const AUTO_BOW = 10;        // the Bow button presses itself after this (never stuck)
const AUTO_SWIPE = 9;       // a drill move plays by itself after this
const UP = new THREE.Vector3(0, 1, 0);
const WEST = -Math.PI / 2, EAST = Math.PI / 2;

/** Where everyone is in the warm-up (x, z): the class faces west, to the coach. */
const WARM: Record<string, [number, number]> = {
  arianna: [0.45, 1.3], maya: [1.25, 0.2], sam: [0.45, -0.9], leo: [2.05, -0.9], zoe: [1.25, -2.0],
};
const COACH_WARM: [number, number] = [-1.1, -0.1];
/** The move of the day: the girls' spot (middle of the pair), the coach and Leo's spot, where the others sit. */
const DRILL_AT: [number, number] = [0.35, 1.0];
const DEMO_AT: [number, number] = [-0.4, -0.6];
const WATCH: Record<string, [number, number, number]> = {
  zoe: [-1.2, -2.6, 0.2], sam: [-0.2, -2.6, 0.1], leo: [0.8, -2.6, 0], coach: [-1.5, 0.2, 1.2],
  arianna: [1.1, 0.5, -2.2], maya: [1.7, 0.1, -2.1],
};
/** The graduation: her place in front of the family bench (she faces east, the coach kneels east of her). */
const GRAD_AT: [number, number] = [-3.9, 0.5];
/** At a graduation the class lines up this much further west, near the family bench. */
const GRAD_LINE_DX = -2.0;
/** The family members the camera keeps in the picture next to her (the nearest seats). */
const NEAR_FAMILY = ['dad', 'lilah', 'mom'];
const VIEWS: Record<string, View> = {
  line: { yaw: 1.0, pitch: 0.5, fov: 34 },
  warm: { yaw: -0.22, pitch: 0.5, fov: 32 },
  warmLow: { yaw: -0.18, pitch: 0.3, fov: 32 },
  pair: { yaw: 0.12, pitch: 0.32, fov: 32 },
  hug: { yaw: 0.62, pitch: 0.3, fov: 32 },
  grad: { yaw: 0.12, pitch: 0.36, fov: 34 },
  gradLine: { yaw: 1.25, pitch: 0.42, fov: 34 },
};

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
  private family: Person[] = [];
  private familyP: Promise<void> | null = null;
  private familyReady = false;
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
  private framing: () => { boxes: THREE.Box3[]; view: View } = () => ({ boxes: [new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 1.5, 2))], view: VIEWS.line });
  private slides: Slide[] = [];
  private thenSit = new Set<Person>();
  private timers: { at: number; fn: () => void }[] = [];
  private bowT = -1;
  private bowers: Person[] = [];
  private bellSwing = 0;

  // input
  private finger: { id: number; x0: number; y0: number; fired: boolean } | null = null;
  private tapAt: number | null = null;
  private swiped: { dir: SwipeDir | 'left'; t: number } | null = null;
  private pressed: string | null = null;
  private waitKind: 'bow' | 'beat' | 'swipe' | 'end' | null = null;
  private waitSince = 0;
  private everTapped = false;

  // what is going on (for state())
  private beat: Beat | null = null;
  private arrowDir: SwipeDir | null = null;
  private move = '';
  private pairClip = '';
  /** The coach is showing a move right now. */
  private demo = false;
  private teamwork = 0;
  private stars = 0;
  private perfect = 0;
  private good = 0;
  private autoReps = 0;
  private streak = 0;
  private bestStreak = 0;
  private swipesOk = 0;
  private swipesWrong = 0;
  private autoSwipes = 0;
  private stepLog: { id: StepId; at: number }[] = [];
  private knotAt = -1;
  private stripeShown = 0;

  constructor(private ctx: PlaceContext) {}

  // ------------------------------------------------------------------ load
  async load() {
    this.slice = loadProgress();
    this.grad = graduationDue(this.slice);
    this.steps = this.grad ? GRAD_STEPS : CLASS_STEPS;
    this.classNo = this.slice.classes + 1;
    const [room, she, coach, ...kids] = await Promise.all([
      loadRoom(), loadArianna(), loadPerson('coach', COACH.model, COACH.H),
      ...KIDS.map((k) => loadPerson(k.id, k.model, k.H)),
    ]);
    this.room = room;
    this.scene.add(room.root);
    this.scene.background = new THREE.Color(0xf3e4d6);
    this.light = new Daylight(this.scene, 9);
    this.light.follow(new THREE.Vector3(0, 0, 0));
    this.light.hemi.intensity = 1.9;
    this.fx = new Fx(this.scene);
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
    const clips = ['idle', 'jj_stance', 'seiza', 'bow', 'breakfall_back', 'roll_forward', 'shrimp', 'bridge', 'technical_standup',
      'jj_grip_pull_a', 'jj_grip_pull_b', 'jj_sweep_a', 'jj_sweep_b', 'jj_escape_a', 'jj_escape_b', 'high_five', 'belt_tie', 'belt_receive', 'hug'];
    for (const p of this.people()) await p.measure(clips);
    if (this.grad) await this.loadFamily();
    this.ui = new DojoUi(this.ctx.stage.container);
    this.ui.onButton = (id) => this.button(id);
    this.ui.onBeat = () => this.tap();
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
    this.stripeShown = s.stripes;
    this.ui?.setBelt(s.belt, s.stripes);
  }

  private loadFamily() {
    if (!this.familyP) {
      this.familyP = (async () => {
        const fam = await Promise.all(FAMILY.map((f) => loadFamilyMember(f.id, f.H)));
        fam.forEach((p, i) => {
          const seat = this.room.spot('bench_seat_' + FAMILY[i].seat);
          const sh = p.actor.sidecar.seat_height ?? p.height * 0.34;
          p.place(seat.pos.x, seat.pos.z, seat.yaw, Math.max(0, seat.pos.y - sh));
          p.actor.rest = 'sit';
          p.play('sit', 1, 0);
          this.scene.add(p.object);
        });
        this.family = fam;
        this.familyReady = true;
      })();
    }
    return this.familyP;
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
    this.light.sun.shadow.map?.dispose();
    const w = window as unknown as { __dojo?: { scene: unknown } };
    if (w.__dojo && w.__dojo.scene === this) delete w.__dojo;
  }

  // ------------------------------------------------------------------ input
  private capture: Capture = {
    down: (id, x, y) => {
      if (this.finger || this.left) return;
      if (y < this.ctx.stage.safe.top + TOP_BAND) return;
      this.finger = { id, x0: x, y0: y, fired: false };
    },
    move: (id, x, y) => {
      const f = this.finger;
      if (!f || f.id !== id || f.fired) return;
      const dx = x - f.x0, dy = y - f.y0;
      if (Math.hypot(dx, dy) > 42) {
        f.fired = true;
        this.swipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      }
    },
    up: (id, x, y) => {
      const f = this.finger;
      if (!f || f.id !== id) return;
      if (!f.fired) {
        const dx = x - f.x0, dy = y - f.y0;
        if (Math.hypot(dx, dy) > 42) this.swipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
        else this.tap();
      }
      this.finger = null;
    },
  };

  private tap() {
    if (this.left) return;
    this.tapAt = this.time;
    this.everTapped = true;
    this.ui.hint(null);
    if (this.waitKind === 'bow') this.pressed = 'bow';
  }

  private swipe(dir: SwipeDir | 'left') {
    if (this.left) return;
    this.swiped = { dir, t: this.time };
    this.ui.hint(null);
  }

  private takeSwipe() {
    const s = this.swiped;
    this.swiped = null;
    return s;
  }

  private button(id: string) {
    if (id === 'back') { this.back(); return; }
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

  private ev(clip: string, e: string, d: number) {
    return packEvent(clip, e) ?? d;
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
  private *gather(list: [Person, number, number, number][], max = 5): Co {
    for (const [p, x, z, yaw] of list) {
      this.thenSit.delete(p);
      const d = Math.hypot(p.pos.x - x, p.pos.z - z);
      if (d > 0.9) p.go(x, z, yaw);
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
    this.ui.showBanner(info.icon, info.title, info.line, 1.8);
    this.clearInput();
    this.co = this.stepCo(id);
    this.co.next(0);
  }

  private stepCo(id: StepId): Co {
    switch (id) {
      case 'bow_in': return this.bowIn();
      case 'warmup': return this.warmup(warmupsFor(this.classNo - 1), REPS);
      case 'drill': return this.drill(DRILLS[drillFor(this.classNo - 1)], DRILL_REPS, true);
      case 'roll': return this.roll();
      case 'bow_out': return this.bowOut();
      case 'show': return this.show();
      case 'belt': return this.beltCeremony();
    }
  }

  private nextStep() {
    if (this.stepI + 1 < this.steps.length) this.startStep(this.stepI + 1);
    else this.finish();
  }

  private clearInput() {
    this.tapAt = null;
    this.swiped = null;
    this.pressed = null;
    this.waitKind = null;
    this.beat = null;
    this.arrowDir = null;
    this.ui.beatRing(null);
    this.ui.showArrow(null);
    this.ui.button(null);
    this.ui.hint(null);
    this.ui.setMeter(null);
  }

  /** The test hook's skip: end this step now and start the next. */
  private skipStep() {
    if (this.ended) return false;
    this.co = null;
    this.demo = false;
    this.pairClip = '';
    this.bowT = -1;
    this.kneelAll(0);
    this.nextStep();
    return true;
  }

  // ------------------------------------------------------------------ 1 bow in / 5 bow out: the line
  private lineSpots(): [Person, number, number, number][] {
    const order = ['leo', 'zoe', 'sam', 'maya'];
    const dx = this.grad ? GRAD_LINE_DX : 0;
    const out: [Person, number, number, number][] = order.map((id, i) => {
      const s = this.room.spot('line_up_' + (i + 1));
      return [this.kid(id), s.pos.x + dx, s.pos.z, s.yaw];
    });
    const s5 = this.room.spot('line_up_5');
    out.push([this.her, s5.pos.x + dx, s5.pos.z, s5.yaw]);
    const c = this.room.spot('coach_spot');
    out.push([this.coach, c.pos.x + 0.5 + dx, c.pos.z - 0.2, c.yaw]);
    return out;
  }

  /** Everyone kneels in the line (snap: at once). */
  private lineUp(snap: boolean) {
    for (const [p, x, z, yaw] of this.lineSpots()) {
      if (snap) p.place(x, z, yaw);
      p.play('seiza', 1, snap ? 0 : 0.5);
      p.actor.rest = 'seiza';
    }
    this.framing = () => this.frameLine();
  }

  private frameLine() {
    const boxes = this.lineSpots().map(([p]) => this.boxOf(p, 'seiza'));
    if (this.grad && this.familyReady) boxes.push(...this.family.map((p) => this.boxOf(p, 'idle')));
    return { boxes, view: this.grad ? VIEWS.gradLine : VIEWS.line };
  }

  private kneelAll(k: number) {
    for (const p of [...this.people(), ...this.family]) p.kneelBow = k;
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
    this.lineUp(this.time < 0.01);
    if (this.time > 0.01) yield* this.gather(this.lineSpots());
    for (const [p] of this.lineSpots()) { p.play('seiza', 1, 0.5); p.actor.rest = 'seiza'; }
    this.bellSwing = 1;
    sfx.bell();
    if (this.grad) {
      yield* this.until(() => this.familyReady, 25);
      this.familyCheer('clap', 2.5);
    }
    yield* this.wait(0.8);
    this.coach.play('talk', 1, 0.3);
    this.say(this.grad ? LINES.gradHello : pick(LINES.hello), 3);
    yield* this.wait(1.6);
    this.coach.play('seiza', 1, 0.4);
    this.say(LINES.bow, 3);
    yield* this.bowButton();
    yield* this.kneelingBow();
    this.say(this.grad ? LINES.gradShow : 'Let\'s get moving!', 2);
    yield* this.wait(0.4);
  }

  private *bowOut(): Co {
    this.say(LINES.bowOut, 2.4);
    for (const p of this.people()) p.play('idle', 1, 0.4);
    yield* this.gather(this.lineSpots());
    for (const [p] of this.lineSpots()) { p.play('seiza', 1, 0.5); p.actor.rest = 'seiza'; }
    this.framing = () => this.frameLine();
    yield* this.wait(0.8);
    this.say('Bow to say thank you!', 3);
    yield* this.bowButton();
    yield* this.kneelingBow();
    this.bellSwing = 1;
    sfx.bell();
    if (this.grad) {
      this.familyCheer('clap', 3);
      for (const k of this.kids.values()) k.play('clap', 1, 0.4);
      yield* this.wait(1.6);
      return;
    }
    // the stripe: she comes to the front, Coach Rafa kneels and ties it on
    this.say('Arianna, come here!', 2.4);
    this.her.play('idle', 1, 0.4);
    this.coach.play('idle', 1, 0.4);
    yield* this.wait(0.5);
    const at = new THREE.Vector3(1.3, 0.04, -1.2);
    yield* this.tieBelt(at, EAST, null);
    for (const k of this.kids.values()) k.play('clap', 1, 0.4);
    yield* this.wait(1.0);
  }

  /** Coach Rafa kneels and ties (a stripe, or the new belt `to`) on her at `at`, she faces `yaw`. */
  private *tieBelt(at: THREE.Vector3, yaw: number, to: string | null): Co {
    const her = this.her, coach = this.coach;
    const cYaw = yaw + Math.PI;
    const off = packFit(coach.actor, 'belt_tie')?.offset ?? new THREE.Vector3(0, 0, 0.5);
    const cPos = at.clone().sub(rot(off, cYaw));
    yield* this.gather([[her, at.x, at.z, yaw], [coach, cPos.x, cPos.z, cYaw]], 6);
    this.framing = () => this.frameTie(at, cPos, cYaw, yaw);
    yield* this.wait(0.3);
    her.place(at.x, at.z, yaw, her.pos.y);
    coach.place(cPos.x, cPos.z, cYaw, coach.pos.y);
    coach.play('belt_tie', 1, 0.3);
    her.play('belt_receive', 1, 0.3);
    this.pairClip = 'belt_tie';
    this.say(to ? `Your ${beltInfo(to).name.toLowerCase()} belt!` : LINES.stripe, 3);
    const knot = this.ev('belt_tie', 'knot', 2.2);
    yield* this.wait(knot);
    this.knotAt = this.time;
    this.award();
    if (to) {
      sfx.fanfare();
      this.fx.confettiAt(at.clone().add(new THREE.Vector3(0, 1.4, 0)), 160);
      this.familyCheer('cheer', 3);
    } else sfx.stripe();
    this.fx.burst(at.clone().add(new THREE.Vector3(0, 0.75, 0)), 0xfff2a8, 30);
    const s = this.wordAt(at.clone().add(new THREE.Vector3(0, 1.3, 0)));
    this.ui.popWord(to ? `${beltInfo(to).name} belt!` : `Stripe ${this.slice.stripes}!`, s.x, s.y, 'gold');
    yield* this.wait(this.len('belt_tie') - knot);
    this.pairClip = '';
    coach.play('idle', 1, 0.4);
    her.play('idle', 1, 0.4);
  }

  private frameTie(at: THREE.Vector3, cPos: THREE.Vector3, cYaw: number, yaw: number) {
    const boxes = [placeBox(this.her.extents('belt_receive'), at, yaw), placeBox(this.coach.extents('belt_tie'), cPos, cYaw)];
    if (this.grad && this.familyReady) boxes.push(...this.nearFamily().map((p) => this.boxOf(p, 'idle')));
    return { boxes, view: VIEWS.grad };
  }

  private nearFamily() {
    return this.family.filter((p) => NEAR_FAMILY.includes(p.id));
  }

  /** Bank the class (once): a stripe, or the new belt at a graduation. */
  private award() {
    if (this.awarded) return;
    this.awarded = true;
    this.stars = this.grad ? 3 : 2;
    const r = { stars: this.stars, streak: this.bestStreak };
    if (this.grad) graduate(this.slice, r);
    else finishClass(this.slice, r);
    this.her.setBelt(beltColor(this.slice.belt));
    this.her.setStripes(this.slice.stripes);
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
    this.say(LINES.warm + ' Stand up!', 2.4);
    this.framing = () => this.frameWarm(WARMUPS[moves[0] as keyof typeof WARMUPS], true);
    yield* this.toWarmSpots();
    for (let i = 0; i < moves.length; i++) yield* this.warmMove(WARMUPS[moves[i] as keyof typeof WARMUPS], reps, i);
    for (const p of [...this.warmKids(), this.coach]) p.play('jj_stance', 1, 0.5);
    yield* this.wait(0.6);
  }

  private frameWarm(m: WarmMove | null, coach: boolean) {
    const clip = m?.clip ?? 'jj_stance';
    const boxes = [this.her, this.maya].map((p) => this.boxOf(p, clip, m?.turn ? 'idle' : undefined));
    if (coach) boxes.push(this.boxOf(this.coach, clip));
    return { boxes, view: m?.id === 'shrimp' || m?.id === 'bridge' ? VIEWS.warmLow : VIEWS.warm };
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
    this.framing = () => this.frameWarm(m, true);
    this.say(`${index === 0 ? '' : 'Next: '}${m.name}! ${m.show}`, 3.2);
    this.coach.play(m.clip, 0, 0.4);
    for (const k of kids) k.play('jj_stance', 1, 0.3);
    yield* this.wait(1.3);
    this.coach.play(m.clip, 1);
    this.demo = true;
    this.matSounds(m.clip);
    yield* this.wait(this.len(m.clip));
    this.demo = false;
    // back to his spot, the class gets ready
    this.coach.play('jj_stance', 1, 0.5);
    if (m.turn || m.lying) this.slide(this.coach, COACH_WARM[0], COACH_WARM[1], EAST, 0.6);
    this.say(m.lying ? 'Lie on your back!' : 'Your turn!', 2);
    // lying moves start from the slid-forward spot so the travel ends near the spot
    for (const k of kids) {
      const tr = packFit(k.actor, m.clip)?.travel;
      if (m.lying && tr) {
        const back = rot(tr, WEST).multiplyScalar(-reps / 2);
        this.slide(k, WARM[k.id][0] + back.x, WARM[k.id][1] + back.z, WEST, 0.45);
      }
      this.ready(k, m);
    }
    this.framing = () => this.frameWarm(m, false);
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
    if (b) this.ui.hint({ x: b.x + b.w * 0.62, y: b.y + b.h * 0.5 }, 'tap');
  }

  /** Thumps on the mat at the clip's slap / top events. */
  private matSounds(clip: string) {
    for (const e of ['slap', 'top']) {
      const t = packEvent(clip, e);
      if (t !== undefined) this.later(t, () => sfx.mat(e === 'slap' ? 1 : 0.6));
    }
  }

  // ------------------------------------------------------------------ 3 move of the day (pairs)
  /** Where a pair stands for a drill: a then b, centred on `at`, a facing `yaw`. */
  private pairSpots(a: Person, b: Person, d: Drill, at: [number, number], yaw: number) {
    const ca = d.clip + '_a', cb = d.clip + '_b';
    const oa = packFit(a.actor, ca)?.offset ?? new THREE.Vector3(...(packInfo(ca)?.pair?.offset ?? [0, 0, 0.6]));
    const ob = packFit(b.actor, cb)?.offset ?? oa.clone();
    const off = oa.clone().setLength((oa.length() + ob.length()) / 2);
    const w = rot(off, yaw);
    const pa = new THREE.Vector3(at[0], 0.04, at[1]).addScaledVector(w, -0.5);
    const pb = pa.clone().add(w);
    const yb = yaw + (packInfo(ca)?.pair?.yaw ?? Math.PI);
    return { pa, pb, ya: yaw, yb };
  }

  private framePair(a: Person, b: Person, d: Drill, s: { pa: THREE.Vector3; pb: THREE.Vector3; ya: number; yb: number }, extra: THREE.Box3[] = []) {
    const boxes = [placeBox(a.extents(d.clip + '_a'), s.pa, s.ya), placeBox(b.extents(d.clip + '_b'), s.pb, s.yb), ...extra];
    if (d.down) boxes.push(placeBox(b.extents('technical_standup'), s.pb, s.yb));
    return { boxes, view: d.behind ? VIEWS.hug : VIEWS.pair };
  }

  /**
   * One rep of a pair move: they get into place, then (with input) the arrow and her swipe, then both clips
   * start together; the partner gets up after a sweep. Returns how it was started.
   */
  private *pairRep(a: Person, b: Person, d: Drill, at: [number, number], yaw: number, input: boolean, frame = true): Co {
    const s = this.pairSpots(a, b, d, at, yaw);
    const ca = d.clip + '_a', cb = d.clip + '_b';
    if (frame) this.framing = () => this.framePair(a, b, d, s);
    yield* this.gather([[a, s.pa.x, s.pa.z, s.ya], [b, s.pb.x, s.pb.z, s.yb]], 6);
    a.play(ca, 0, 0.35);
    b.play(cb, 0, 0.35);
    yield* this.wait(0.4);
    if (input) yield* this.swipeFor(d);
    a.place(s.pa.x, s.pa.z, s.ya, a.pos.y);
    b.place(s.pb.x, s.pb.z, s.yb, b.pos.y);
    a.play(ca, 1);
    b.play(cb, 1);
    this.pairClip = d.clip;
    sfx.whoosh();
    this.matSounds(cb);
    yield* this.wait(this.len(ca));
    this.pairClip = '';
    const fa = packFit(a.actor, ca);
    if (fa?.travel) a.pos.add(rot(fa.travel, a.actor.yaw));
    if (fa?.endYaw) { a.actor.yaw = wrap(a.actor.yaw + fa.endYaw); a.goalYaw = a.actor.yaw; }
    a.goal.copy(a.pos);
    if (fa?.travel || fa?.endYaw) a.actor.play('jj_stance', 1, 0);
    else a.play('jj_stance', 1, 0.4);
    if (d.down) {
      b.play('technical_standup', 1, 0.45);
      yield* this.wait(this.len('technical_standup'));
      b.play('jj_stance', 1, 0.3);
    } else b.play('jj_stance', 1, 0.4);
  }

  /** Show the arrow and wait for a swipe that way (a wrong one shows it again, bigger); plays by itself after a while. */
  private *swipeFor(d: Drill): Co {
    this.swiped = null;
    this.arrowDir = d.dir;
    this.ui.showArrow(d.dir, d.word, false);
    this.waitKind = 'swipe';
    this.waitSince = this.time;
    const t0 = this.time;
    while (true) {
      yield;
      const sw = this.takeSwipe();
      if (sw) {
        const ok = sw.dir === d.dir;
        if (ok) { this.swipesOk++; sfx.good(); break; }
        this.swipesWrong++;
        sfx.again();
        this.ui.showArrow(d.dir, 'This way!', true);
        this.waitSince = this.time;
      }
      if (this.time - t0 > AUTO_SWIPE) {
        this.autoSwipes++;
        this.say('Let\'s do it together!', 1.8);
        break;
      }
    }
    this.waitKind = null;
    this.arrowDir = null;
    this.ui.showArrow(null);
  }

  /** Both girls (or a and b) face each other and high five. */
  private *highFive(a: Person, b: Person): Co {
    const mid = a.pos.clone().add(b.pos).multiplyScalar(0.5);
    let axis = b.pos.clone().sub(a.pos).setY(0);
    if (axis.length() < 0.2) axis = rot(new THREE.Vector3(0, 0, 1), a.actor.yaw);
    axis.normalize();
    const half = 0.3 * ((a.height + b.height) / 2.4);
    const pa = mid.clone().addScaledVector(axis, -half), pb = mid.clone().addScaledVector(axis, half);
    const ya = Math.atan2(axis.x, axis.z);
    this.slide(a, pa.x, pa.z, ya, 0.4);
    this.slide(b, pb.x, pb.z, ya + Math.PI, 0.4);
    a.play('idle', 1, 0.3);
    b.play('idle', 1, 0.3);
    yield* this.wait(0.45);
    a.play('high_five', 1, 0.2);
    b.play('high_five', 1, 0.2);
    const slap = this.ev('high_five', 'slap', 0.58);
    yield* this.wait(slap);
    sfx.slap();
    const s = this.wordAt(mid.clone().add(new THREE.Vector3(0, 1.15, 0)));
    this.ui.popWord('High five!', s.x, s.y);
    this.fx.burst(mid.clone().add(new THREE.Vector3(0, 0.95, 0)), 0xfff2a8, 14);
    yield* this.wait(this.len('high_five') - slap);
    a.play('jj_stance', 1, 0.4);
    b.play('jj_stance', 1, 0.4);
  }

  /** Send people to their watching spots; the kids kneel in seiza when they get there. */
  private sendWatch(list: Person[]) {
    for (const p of list) {
      const w = WATCH[p.id];
      if (p.actor.current === 'seiza' && Math.hypot(p.pos.x - w[0], p.pos.z - w[1]) < 0.1) continue;
      if (p.actor.current !== 'idle') p.play('idle', 1, 0.3);
      p.actor.rest = 'idle';
      p.go(w[0], w[1], w[2]);
      if (p !== this.coach && p !== this.her && p !== this.maya) this.thenSit.add(p);
    }
  }

  /** The others sit and watch the pairs (the coach too, standing); waits until they are there. */
  private *sitWatch(also: Person[] = []): Co {
    const list = [this.kid('zoe'), this.kid('sam'), this.kid('leo'), ...also];
    this.sendWatch(list);
    yield* this.until(() => list.every((p) => p.settled), 6);
    for (const p of list) {
      const w = WATCH[p.id];
      if (!p.settled) p.place(w[0], w[1], w[2]);
    }
  }

  private *drill(d: Drill, reps: number, demo: boolean): Co {
    this.move = d.id;
    this.ui.setStrip(d.icon, d.name, this.steps.length, this.stepI);
    for (const p of this.people()) if (p.actor.current !== 'seiza') p.play('idle', 1, 0.4);
    if (demo) {
      this.say(`${LINES.drill} ${d.name}!`, 2.4);
      const leo = this.kid(DEMO_KID);
      const s = this.pairSpots(this.coach, leo, d, DEMO_AT, EAST);
      this.framing = () => this.framePair(this.coach, leo, d, s);
      // Arianna and Maya watch from the side, the others sit down at the back
      this.her.go(WATCH.arianna[0], WATCH.arianna[1], WATCH.arianna[2]);
      this.maya.go(WATCH.maya[0], WATCH.maya[1], WATCH.maya[2]);
      this.sendWatch([this.kid('zoe'), this.kid('sam')]);
      this.later(2.6, () => this.say(d.show, 2.6));
      this.say(LINES.watch, 2.4);
      this.demo = true;
      yield* this.pairRep(this.coach, leo, d, DEMO_AT, EAST, false, false);
      this.demo = false;
      yield* this.wait(0.3);
      for (const k of [this.her, this.maya]) k.play('idle', 1, 0.3);
      this.say(LINES.yourTurn, 2.6);
      yield* this.wait(0.3);
      // Leo sits, the coach watches
      yield* this.sitWatch([this.coach]);
      this.coach.play('idle', 1, 0.3);
    } else {
      this.say(`${d.name}! ${d.show}`, 2.6);
      yield* this.sitWatch();
    }
    for (let rep = 0; rep < reps; rep++) {
      const herA = rep % 2 === 0;
      const a = herA ? this.her : this.maya, b = herA ? this.maya : this.her;
      if (rep > 0) this.say(herA ? 'Your turn again, Arianna!' : 'Now Maya does it!', 2);
      yield* this.pairRep(a, b, d, DRILL_AT, d.behind || herA ? EAST : WEST, true);
      this.say(pick(d.praise), 1.6);
      yield* this.highFive(this.her, this.maya);
    }
    this.move = '';
  }

  // ------------------------------------------------------------------ 4 friendly roll
  private *roll(): Co {
    this.teamwork = 0;
    this.ui.setMeter(0, `0 / ${ROLL_MOVES}`);
    this.say(LINES.roll, 2.8);
    yield* this.sitWatch([this.coach]);
    // the step banner sits over the girls: the first arrow waits for it to go
    while (this.ui.bannerShown) yield;
    let last: DrillId | null = null;
    for (let n = 0; n < ROLL_MOVES; n++) {
      const choices = DRILL_ORDER.filter((x) => x !== last);
      const id = n < 3 ? DRILL_ORDER[(n + this.classNo) % 3] : pick(choices);
      last = id;
      const d = DRILLS[id];
      this.move = id;
      const herA = n % 2 === 0;
      const a = herA ? this.her : this.maya, b = herA ? this.maya : this.her;
      yield* this.pairRep(a, b, d, DRILL_AT, d.behind || herA ? EAST : WEST, true);
      this.teamwork = (n + 1) / ROLL_MOVES;
      this.ui.setMeter(this.teamwork, `${n + 1} / ${ROLL_MOVES}`);
      sfx.star(n);
      const mid = a.pos.clone().add(b.pos).multiplyScalar(0.5);
      const s = this.wordAt(mid.add(new THREE.Vector3(0, 1.25, 0)));
      this.ui.popWord(pick(['Teamwork!', 'Nice!', 'Wow!', d.word]), s.x, s.y);
      if (n === 2) this.say('Halfway! Great team!', 1.6);
    }
    this.move = '';
    // full: they bow to each other
    this.say('Teamwork! Bow to your partner!', 2.6);
    const mid = this.her.pos.clone().add(this.maya.pos).multiplyScalar(0.5);
    let axis = this.maya.pos.clone().sub(this.her.pos).setY(0);
    if (axis.length() < 0.2) axis.set(1, 0, 0);
    axis.normalize();
    const pa = mid.clone().addScaledVector(axis, -0.5), pb = mid.clone().addScaledVector(axis, 0.5);
    const ya = Math.atan2(axis.x, axis.z);
    this.slide(this.her, pa.x, pa.z, ya, 0.5);
    this.slide(this.maya, pb.x, pb.z, ya + Math.PI, 0.5);
    this.her.play('idle', 1, 0.3);
    this.maya.play('idle', 1, 0.3);
    yield* this.wait(0.6);
    this.her.play('bow', 1, 0.25);
    this.maya.play('bow', 1, 0.25);
    yield* this.wait(this.ev('bow', 'down', 0.95));
    this.fx.confettiAt(mid.clone().add(new THREE.Vector3(0, 1.3, 0)), 90);
    sfx.fanfare();
    yield* this.wait(this.len('bow') - this.ev('bow', 'down', 0.95));
    this.her.play('cheer', 1, 0.3);
    this.maya.play('cheer', 1, 0.3);
    yield* this.wait(1.2);
    this.ui.setMeter(null);
  }

  // ------------------------------------------------------------------ 6 graduation
  private *show(): Co {
    this.say(LINES.gradShow, 2.4);
    this.framing = () => this.frameWarm(null, false);
    yield* this.toWarmSpots();
    const m = warmupsFor(this.classNo - 1)[0];
    yield* this.warmMove(WARMUPS[m], 3, 0);
    this.familyCheer('clap', 2.4);
    yield* this.drill(DRILLS[drillFor(this.classNo - 1)], 2, false);
    this.familyCheer('clap', 2.4);
  }

  private *beltCeremony(): Co {
    const to = nextBelt(this.slice.belt)?.id ?? this.slice.belt;
    this.say(LINES.gradBelt, 2.4);
    for (const p of this.people()) if (p.actor.current !== 'seiza') p.play('idle', 1, 0.4);
    const at = new THREE.Vector3(GRAD_AT[0], 0.04, GRAD_AT[1]);
    // the class sits along the back to watch
    yield* this.sitWatch();
    this.maya.go(WATCH.maya[0] - 1.2, WATCH.maya[1] - 1.4, WATCH.maya[2] - 0.4);
    yield* this.tieBelt(at, EAST, to);
    this.familyCheer('cheer', 3);
    for (const k of this.kids.values()) k.play('clap', 1, 0.4);
    yield* this.wait(1.0);
    // a hug: Mom comes over
    const mom = this.family.find((p) => p.id === 'mom');
    if (mom) {
      this.say('Big hug!', 2.2);
      const toMom = new THREE.Vector3(at.x - 0.5, 0, at.z + 0.1);
      const hugYaw = Math.atan2(toMom.x - at.x, toMom.z - at.z);
      const gap = 0.32 * ((mom.height + this.her.height) / 2.75);
      const mPos = at.clone().add(rot(new THREE.Vector3(0, 0, gap * 2), hugYaw));
      mom.actor.rest = 'idle';
      mom.play('idle', 1, 0.5);
      yield* this.wait(0.5);
      mom.object.position.y = 0;
      yield* this.gather([[mom, mPos.x, mPos.z, hugYaw + Math.PI], [this.her, at.x, at.z, hugYaw]], 6);
      this.framing = () => ({ boxes: [this.boxOf(this.her, 'hug'), this.boxOf(mom, 'hug'), ...this.nearFamily().filter((p) => p !== mom).map((p) => this.boxOf(p, 'idle'))], view: VIEWS.grad });
      mom.play('hug', 1, 0.3);
      this.her.play('hug', 1, 0.3);
      yield* this.wait(this.len('hug'));
      mom.play('idle', 1, 0.3);
      this.her.play('cheer', 1, 0.3);
      yield* this.wait(1.0);
      const seat = this.room.spot('bench_seat_' + FAMILY.find((f) => f.id === 'mom')!.seat);
      mom.go(seat.pos.x + 0.6, seat.pos.z, seat.yaw);
    }
  }

  /** The family on the bench claps (or cheers) for a while, then sits still again. */
  private familyCheer(kind: 'clap' | 'cheer', seconds: number) {
    if (!this.familyReady) return;
    played.family = (played.family ?? 0) + 1;
    for (const p of this.family) {
      if (p.actor.rest !== 'sit') continue;
      const clip = kind === 'clap' ? 'seated_clap' : 'seated_cheer';
      p.play(p.actor.has(clip) ? clip : 'sit', 1, 0.3);
      this.later(seconds, () => { if (p.actor.rest === 'sit') p.play('sit', 1, 0.4); });
    }
    if (kind === 'clap') for (let i = 0; i < 6; i++) this.later(i * 0.35, () => sfx.clap());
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
    if (this.grad) this.ui.showEnd({ title: `${b.name} belt!`, line: 'You did it! Everyone is so proud!', belt: s.belt, stripes: s.stripes, take: this.stars, graduation: true });
    else this.ui.showEnd({ title: `Stripe ${s.stripes} of ${STRIPES_PER_BELT}!`, line: s.stripes >= STRIPES_PER_BELT && nextBelt(s.belt) ? 'Next class: your new belt!' : 'Great class, Arianna!', belt: s.belt, stripes: s.stripes, take: this.stars, graduation: false });
    this.waitKind = 'end';
    this.waitSince = this.time;
    for (const p of this.people()) if (p.actor.current !== 'seiza') p.play('idle', 1, 0.4);
    this.her.play('cheer', 1, 0.3);
    this.framing = () => ({ boxes: [this.boxOf(this.her, 'idle'), this.boxOf(this.coach, 'idle')], view: VIEWS.pair });
    setTimeout(() => {
      if (this.left) return;
      sfx.star(3);
      this.ctx.hud.setCounts({ stars: save.stars + this.stars, squishies: save.squishies, day: save.day });
    }, 1400);
  }

  private back() {
    if (!this.ended || this.left) return;
    this.left = true;
    this.ctx.leave({ stars: this.stars, next: 'town' });
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number) {
    this.time += dt;
    // timers
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.at <= this.time);
      this.timers = this.timers.filter((t) => t.at > this.time);
      for (const t of due) t.fn();
    }
    // the class script
    if (this.co) {
      const r = this.co.next(dt);
      if (r.done) { this.co = null; this.nextStep(); }
    }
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
    for (const p of [...this.people(), ...this.family]) p.update(dt);
    // the bell, the flags
    if (this.room.bell && this.bellSwing > 0) {
      this.bellSwing = Math.max(0, this.bellSwing - dt * 0.6);
      this.room.bell.rotation.x = Math.sin(this.time * 9) * 0.35 * this.bellSwing;
    }
    this.room.flags.forEach((f, i) => (f.rotation.y = Math.sin(this.time * 1.3 + i) * 0.06));
    this.fx.update(dt);
    this.hints();
    this.updateCamera(dt, false);
    this.ui.update(dt);
  }

  private hints() {
    if (!this.waitKind || this.ui.hintShown || this.time - this.waitSince < IDLE_HINT) return;
    const b = this.ui.boxes();
    if (this.waitKind === 'bow' && b.button) this.ui.hint({ x: b.button.x + b.button.w * 0.7, y: b.button.y + b.button.h * 0.55 }, 'tap');
    else if (this.waitKind === 'end' && b.back) this.ui.hint({ x: b.back.x + b.back.w * 0.7, y: b.back.y + b.back.h * 0.55 }, 'tap');
    else if (this.waitKind === 'swipe' && b.arrow) this.ui.hint({ x: b.arrow.x + b.arrow.w / 2, y: b.arrow.y + b.arrow.h / 2 }, 'swipe', this.arrowDir ?? 'up');
    else if (this.waitKind === 'beat') this.hintBeat();
  }

  /** The play rect less the strip and the coach's bubble at its top. */
  private sceneRect() {
    const pr = this.ctx.stage.playRect();
    const top = this.ended ? 0 : 104;
    return { x: pr.x, y: pr.y + top, w: pr.w, h: pr.h - top };
  }

  private updateCamera(dt: number, snap: boolean) {
    const st = this.ctx.stage;
    const f = this.framing();
    let rect = this.sceneRect();
    if (this.ended) {
      const b = this.ui.boxes();
      if (b.endCard && b.back) rect = { x: 0, y: b.endCard.y + b.endCard.h + 6, w: st.width, h: b.back.y - 12 - (b.endCard.y + b.endCard.h + 6) };
    }
    this.camera.aspect = st.width / st.height;
    const shot = fit(f.boxes, f.view, st.width, st.height, rect, 12);
    this.glide.set(shot, snap);
    if (!snap) this.glide.update(dt, 3.2);
  }

  // ------------------------------------------------------------------ boxes
  /** A person's box in the world for a clip (its measured extents), at where they stand. */
  private boxOf(p: Person, clip: string, also?: string) {
    const b = placeBox(p.extents(clip), p.pos, p.actor.yaw);
    if (also) b.union(placeBox(p.extents(also), p.pos, p.actor.yaw));
    return b;
  }

  /** A screen point for a pop word: kept below the strip and the bubble, inside the column. */
  private wordAt(p: THREE.Vector3) {
    const st = this.ctx.stage, pr = st.playRect();
    const s = this.screen(p);
    return { x: Math.max(90, Math.min(st.width - 90, s.x)), y: Math.max(pr.y + 130, Math.min(pr.y + pr.h - 30, s.y)) };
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

  // ------------------------------------------------------------------ state + hooks
  snapshot() {
    const s = this.slice;
    const step = this.ended ? 'end' : this.steps[this.stepI];
    const models = [this.her, this.coach, ...this.kids.values()];
    return {
      scene: this.id,
      room: this.room.real ? 'dojo.glb' : 'greybox',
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
      family: this.family.map((p) => p.id),
      familyReady: this.familyReady,
      teamwork: this.teamwork,
      move: this.move,
      pairClip: this.pairClip,
      demo: this.demo,
      waiting: this.waitKind,
      beat: this.beat ? { toClose: this.beat.close - this.time, d: this.beat.d } : null,
      arrow: this.arrowDir,
      clips: { her: this.her.actor.current, maya: this.maya.actor.current, coach: this.coach.actor.current },
      perfect: this.perfect, good: this.good, autoReps: this.autoReps, streak: this.streak, bestStreak: this.bestStreak,
      swipesOk: this.swipesOk, swipesWrong: this.swipesWrong, autoSwipes: this.autoSwipes,
      stars: this.stars,
      ended: this.ended,
      left: this.left,
      knotAt: this.knotAt,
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
          family: self.family.map((p) => ({ id: p.id, ...self.poseBox(p) })),
          buttons: self.ui.buttons(), arrow: ui.arrow ?? null, beat: ui.beat ?? null, ui, fonts: self.ui.fonts(),
          playRect: self.ctx.stage.playRect(), thumbZone: self.ctx.stage.thumbZone(), sceneRect: self.sceneRect(),
        };
      },
      /** A tap without a finger (the beat, the Bow button). */
      tap() {
        if (self.waitKind === 'bow') self.button('bow');
        else self.tap();
      },
      swipe: (dir: SwipeDir | 'left') => self.swipe(dir),
      skipStep: () => self.skipStep(),
      /** Run the game for `seconds` of game time (60 steps a second). */
      fastForward(seconds: number) {
        const lt = (window as unknown as { __lt?: { tick: (dt: number, draw?: boolean) => void } }).__lt;
        for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
          if (lt) lt.tick(1 / 60, false); else self.update(1 / 60);
        }
        return self.snapshot();
      },
      /** Set her stripes / belt; four stripes before the class gets going turns this class into the graduation. */
      setProgress(p: { stripes?: number; belt?: string }) {
        setProgress(self.slice, p);
        self.dressHer();
        if (graduationDue(self.slice) && !self.grad && self.stepI === 0 && !self.ended) {
          self.grad = true;
          self.steps = GRAD_STEPS;
          void self.loadFamily();
          self.co = null;
          self.stepLog = [];
          self.startStep(0);
        }
        return self.snapshot();
      },
      /** Where a swipe should start (column px): the middle of the thumb zone. */
      swipeFrom() {
        const z = self.ctx.stage.thumbZone();
        return { x: z.x + z.w / 2, y: z.y + z.h * 0.5 };
      },
      belts: () => BELTS.map((b) => b.id),
    };
  }
}
