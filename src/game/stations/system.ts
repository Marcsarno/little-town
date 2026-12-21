// The stations of the house: finds each station's spot and parts in the house (or uses the
// provisional spot and placeholder parts, with one [art] warning per station), shows the context
// button and the little sparkle markers, runs an activity (walk to the spot, close-up camera,
// gestures, celebration, back) and keeps the day's stars, jobs and saved state.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import type { Capture, Input } from '../../core/input';
import { save, writeSave } from '../../core/save';
import { totalStars } from '../stars';
import type { Stage } from '../../core/stage';
import { clock, damp } from '../../core/tween';
import type { Hud } from '../../ui/hud';
import type { Baxter } from '../baxter';
import type { World } from '../collision';
import type { FollowCamera } from '../follow-camera';
import { starTexture, type Fx } from '../fx';
import type { HouseData } from '../house-data';
import type { CloseUp } from '../occluders';
import type { Player } from '../player';
import { fingerTrail } from '../../ui/trail';
import { FALLBACK } from './fallback';
import { fetch, piano, swing, tree, water } from './fun';
import { jobsForDay } from './jobs';
import { cook, dishes, feed } from './kitchen';
import { fitShot, framePoints, inset } from './frame';
import { setOpacity, worldPos } from './kit';
import { Hint, type HintBox, type HintGesture } from '../hint';
import { bath, bed, mop, teeth, tidy } from './rooms';
import { STATION_IDS, type Activity, type ActivityCtx, type ScreenBox, type StationEntry, type StationId, type Step, type TouchApi } from './types';

export const ACTIVITIES: Record<StationId, Activity> = { cook, dishes, feed, bed, tidy, teeth, bath, mop, tree, piano, water, swing, fetch };

const CLOSE_FOV = 40;
const CLOSE_PITCH = THREE.MathUtils.degToRad(52);
const CLOSE_SIDE = THREE.MathUtils.degToRad(40);   // from behind her shoulder, so she does not hide the work
const EASE = 0.6;          // s, camera in and out
const MARGIN = 24;         // px between the working area and the play rect's edges
const MIN_BOX = 64;        // px: every target's touch box is at least this big (the rule says 56)
const PAD = 14;            // px of forgiveness around a touch box
const SWIPE_MIN = 26;      // game px
const BONUS = 2;           // extra stars for finishing today's three jobs

interface Home { parent: THREE.Object3D | null; pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3; visible: boolean }

export interface Deps {
  scene: THREE.Scene;
  house: THREE.Object3D;
  data: HouseData & { stations?: StationEntry[] };
  world: World;
  fx: Fx;
  player: Player;
  baxter: Baxter;
  follow: FollowCamera;
  hud: Hud;
  input: Input;
  stage: Stage;
  poke(o: THREE.Object3D): void;
}

/** One station as found in this house. */
export class Station {
  readonly entry: StationEntry;
  readonly provisional: boolean;
  readonly missing: string[] = [];
  readonly forward: THREE.Vector3;
  readonly right: THREE.Vector3;
  readonly focus: THREE.Vector3;
  readonly root = new THREE.Group();
  readonly parts = new Map<string, THREE.Object3D>();
  readonly real = new Set<string>();
  private homes = new Map<THREE.Object3D, Home>();
  marker!: THREE.Sprite;

  /** `given`: a quest-only station's own spot (StationSystem.addQuest); otherwise house.json or the fallback table. */
  constructor(readonly activity: Activity, d: Deps, given: StationEntry | null = null) {
    const id = activity.id;
    const fromJson = given ?? d.data.stations?.find((s) => s.id === id);
    const mark = d.house.getObjectByName(`station_${id}`);
    let e: StationEntry;
    if (fromJson) e = { ...fromJson, room: fromJson.room ?? activity.room, radius: fromJson.radius ?? 0.9 };
    else if (mark) {
      // the empty is there but the json entry is not: stand on it, focus as the provisional table says
      const p = worldPos(mark);
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(mark.getWorldQuaternion(new THREE.Quaternion()));
      const yaw = Math.atan2(f.x, f.z);
      const fb = FALLBACK[id];
      const ahead = Math.hypot(fb.focus[0] - fb.pos[0], fb.focus[2] - fb.pos[1]);
      e = { id, room: fb.room, pos: [p.x, p.z], yaw, focus: [p.x + Math.sin(yaw) * ahead, fb.focus[1], p.z + Math.cos(yaw) * ahead], radius: 0.9 };
    } else e = { ...FALLBACK[id] };
    this.provisional = !fromJson || !!given;
    const free = d.world.nearestFree(e.pos[0], e.pos[1]);
    e.pos = [free.x, free.z];
    this.entry = e;
    this.forward = new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    this.right = new THREE.Vector3(-Math.cos(e.yaw), 0, Math.sin(e.yaw));
    this.focus = new THREE.Vector3(...e.focus);

    this.root.name = `ph_${id}`;
    d.scene.add(this.root);
    for (const spec of activity.parts()) {
      const real = d.house.getObjectByName(`st_${id}_${spec.name}`);
      if (real) {
        if (real.userData.hidden === 1 || real.userData.hidden === true) real.visible = false;
        this.parts.set(spec.name, real);
        this.real.add(spec.name);
        continue;
      }
      if (!spec.code) this.missing.push(spec.name);
      const o = spec.make();
      o.name = `ph_${id}_${spec.name}`;
      o.visible = !spec.hidden;
      const parent = spec.parent ? this.parts.get(spec.parent) : null;
      if (parent) {
        o.position.set(...spec.at);
        parent.add(o);
      } else {
        o.position.copy(this.local(...spec.at));
        o.rotation.y = e.yaw + (spec.rotY ?? 0);
        this.root.add(o);
      }
      this.parts.set(spec.name, o);
    }
    for (const o of this.parts.values())
      this.homes.set(o, { parent: o.parent, pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone(), visible: o.visible });

    const notes: string[] = [];
    if (this.provisional && !given) notes.push(mark ? 'no house.json entry (standing on its empty)' : 'no house.json entry or empty (provisional spot)');
    if (this.missing.length && !given) notes.push(`no ${this.missing.map((m) => `st_${id}_${m}`).join(', ')} (placeholders)`);
    if (notes.length) console.warn(`[art] station "${id}": ${notes.join('; ')}`);
  }

  get id() {
    return this.activity.id;
  }

  /** Station-local point: x to her right, y up, z forward from where she stands. */
  local(x: number, y: number, z: number) {
    const [px, pz] = this.entry.pos;
    return new THREE.Vector3(px + this.right.x * x + this.forward.x * z, y, pz + this.right.z * x + this.forward.z * z);
  }

  part(name: string) {
    const o = this.parts.get(name);
    if (!o) throw new Error(`station ${this.id}: unknown part ${name}`);
    return o;
  }

  /** Every part back where the house (or the placeholder layout) put it. */
  restore() {
    for (const [o, h] of this.homes) {
      if (h.parent && o.parent !== h.parent) h.parent.add(o);
      o.position.copy(h.pos);
      o.quaternion.copy(h.quat);
      o.scale.copy(h.scale);
      o.visible = h.visible;
    }
  }
}

type Phase = 'walk' | 'steps' | 'react' | 'celebrate' | 'free' | 'leaving';

interface Run {
  st: Station;
  ctx: ActivityCtx;
  live: { on: boolean };
  steps: Step[];
  index: number;
  phase: Phase;
  every: ((dt: number) => void)[];
  resolveStep: (() => void) | null;
  resolveFree: (() => void) | null;
  lastInput: number;
  t: number;
  // gesture state
  ptr: { id: number; x: number; y: number; sx: number; sy: number; travel: number; turned: boolean } | null;
  holding: number | null;
  held: number;
  wantLook: THREE.Vector3;
  shotDir: THREE.Vector3;
  shotDist: number;
  /** reframe(): the direction and distance the close-up swings to (null: there). */
  dirTo: THREE.Vector3 | null;
  /** Where the work is now: the station's focus, or the middle of a chapter's new picture (reframe). */
  focus: THREE.Vector3;
  distTo: number;
  /** The working area (world points) the close-up frames, its fitted look point, and the screen it was fitted for. */
  points: THREE.Vector3[];
  /** Her figure where she stands (framed into the column, not only the play rect). */
  girl: THREE.Vector3[];
  frameObjs: THREE.Object3D[];
  rest: THREE.Vector3;
  fitKey: string;
  cleanups: (() => void)[];
  fov: number;
  /** Steps finished so far (the default count), the rub / hold progress of this step, the last touch (column px). */
  doneSteps: number;
  k: number;
  touchAt: { x: number; y: number } | null;
  tally: { icon: string; of: number; done(): number } | null;
  tallyShown: number;
  /** The picture the big button shows for a step that names none (a quest's own, else the activity's). */
  icon: string;
}

/** The big button's finger (docs/INTERACTION.md "The big button does the step"): a pointer id no real finger has. */
const GHOST = -77;

/** What the big button is doing to the current step: its finger on the thing, moving as a hand would. */
interface Ghost {
  step: Step;
  mode: 'tap' | 'rub' | 'wipe' | 'hold' | 'swipe';
  t: number;
  /** Still held on the button (a tap of a held step still makes a short stroke: `min` s). */
  held: boolean;
  min: number;
  x: number;
  y: number;
  /** Where a wipe's hand is heading (follows the dirtiest spot slowly). */
  cx: number;
  cy: number;
  dir: { x: number; y: number };
}

/** The big button's look for a task step. kind 'step': press to do it; 'hold': hold it down; 'wait': a reaction plays. */
export interface StepLook { icon: string; label: string; kind: 'step' | 'hold' | 'wait' }

/**
 * Done for now (docs/INTERACTION.md 0, the owner Dec 19: "the button should be disabled with a timer symbol on it, so it
 * doesn't happen again"): a chore she has finished rests for REST_S seconds of play, or until she sleeps (a new day
 * clears it), whichever is first. Play things (the piano, the swing, fetch, the tree) can be played again at once.
 * A quest step that needs the station always wins over the rest.
 */
export const REST_S = 360;
/** Seconds without a touch before the action button comes back after a task (StationSystem.cooling). */
const REST_TAP = 0.9;
export const CHORES = new Set<string>(['cook', 'dishes', 'feed', 'bed', 'tidy', 'teeth', 'bath', 'mop', 'water']);
/** What she says when she presses a chore that is done for now (one short line). */
export const REST_LINE: Record<string, string> = {
  cook: 'Yum, all done! Later!', dishes: 'All clean! Later!', feed: 'Baxter is full! Later!', bed: 'Bed is made! Later!',
  tidy: 'All tidy! Later!', teeth: 'Teeth are clean! Later!', bath: 'Baxter is clean! Later!', mop: 'Floor is clean! Later!',
  water: 'Plants are happy! Later!',
};

/** The hint's verb for a gesture when a step names none (at most four words, never the only instruction). */
const CAPTION: Record<string, string> = { tap: 'Tap!', hold: 'Hold!', rub: 'Scrub!', swipe: 'Swipe!' };
/** A swipe's words end with its arrow (the owner Dec 19: "the instructions don't translate well"). */
const ARROW = { up: '⬆', down: '⬇', left: '⬅', right: '➡' };

export class StationSystem {
  readonly list: Station[] = [];
  jobs: string[] = [];
  run: Run | null = null;
  private markerTex = starTexture();
  private near: Station | null = null;
  /** Today's suggested outing (set by the home scene; shown on the day card). */
  outing: { id: string; icon: string; label: string } | null = null;
  /** Set while the jobs bonus is being shown (tests). */
  bonusGiven = false;
  /** Told when an activity is finished (its celebration), first time today or a replay (quests listen). */
  onDone: ((id: string) => void) | null = null;
  /** The task hints (src/game/hint.ts): the ring on the thing, the ghost hand, the count, the answers. */
  readonly hint: Hint;

  constructor(private d: Deps) {
    this.hint = new Hint(d.stage.container, () => d.stage.playRect());
    d.stage.container.addEventListener('pointerdown', () => { if (this.left) this.left.quiet = 0; }, true);
    for (const id of STATION_IDS) {
      try {
        this.list.push(new Station(ACTIVITIES[id], d));
      } catch (e) {
        console.warn(`[art] station "${id}" skipped: ${(e as Error).message}`);
      }
    }
    for (const st of this.list) {
      const ctx = this.makeCtx(st, { on: true });
      st.activity.prepare?.(ctx, save.stationsToday.includes(st.id));
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.markerTex, color: 0xfff3c4, transparent: true, depthWrite: false, toneMapped: false }));
      m.renderOrder = 4;
      st.marker = m;
      d.scene.add(m);
    }
    this.jobs = jobsForDay(this.list.map((s) => ({ id: s.id, room: s.entry.room })), save.day);
    this.refreshJobs();
  }

  get(id: string) {
    return this.list.find((s) => s.id === id) ?? this.quest.find((s) => s.id === id) ?? null;
  }

  /**
   * Quest-only stations (src/game/quests: the art quest's scribbled wall). Not a daily station: no marker,
   * no star, not a job; it is offered only while its quest step is on (`questOn`), and `onDone` is told.
   */
  readonly quest: Station[] = [];
  readonly questOn = new Set<string>();

  addQuest(activity: Activity, entry: StationEntry) {
    const old = this.quest.find((s) => s.id === activity.id);
    if (old) return old;
    const st = new Station(activity, this.d, entry);
    this.quest.push(st);
    st.activity.prepare?.(this.makeCtx(st, { on: true }), false);
    return st;
  }

  isQuest(st: Station) {
    return this.quest.includes(st);
  }

  /**
   * She has just come out of a task (✕ or finished): no action button until her fingers rest for a moment or she walks
   * off. A child who taps and taps to get out used to land on the same button again and start it all over.
   */
  private left: { x: number; z: number; quiet: number } | null = null;

  cooling() {
    const l = this.left, p = this.d.player.pos;
    if (l && (l.quiet > REST_TAP || Math.hypot(p.x - l.x, p.z - l.z) > 0.35)) this.left = null;
    return this.left !== null;
  }

  get busy() {
    return this.run !== null;
  }

  // ------------------------------------------------------------------ context
  private makeCtx(st: Station, live: { on: boolean }): ActivityCtx {
    const d = this.d;
    const sys = this;
    const ctx: ActivityCtx = {
      id: st.id, entry: st.entry,
      part: (n) => st.part(n),
      isReal: (n) => st.real.has(n),
      local: (x, y, z) => st.local(x, y, z),
      forward: st.forward, right: st.right, focus: st.focus,
      scene: d.scene, house: d.house, data: d.data, world: d.world, fx: d.fx, player: d.player, baxter: d.baxter,
      tween: (dur, fn) => new Promise((res) => { void clock.tween(dur, (k) => { if (live.on) fn(k); }).then(() => { if (live.on) res(); }); }),
      wait: (s) => new Promise((res) => { void clock.tween(s, () => {}).then(() => { if (live.on) res(); }); }),
      every: (fn) => { if (sys.run?.live === live) sys.run.every.push(fn); },
      get live() { return live.on; },
      look: (at) => { if (sys.run?.live === live) sys.run.wantLook.copy(at ?? sys.run.rest); },
      toCamera: () => (sys.run?.live === live ? sys.run.shotDir.clone() : new THREE.Vector3(0, 1, 0)),
      reframe: (o) => { if (sys.run?.live === live) sys.reframe(sys.run, o); },
      cleanup: (fn) => { if (sys.run?.live === live) sys.run.cleanups.push(fn); else fn(); },
    };
    return ctx;
  }

  // ------------------------------------------------------------------ per frame (outside activities)
  /** The station she is standing at (within its radius), or null. */
  nearest(p: THREE.Vector3): Station | null {
    let best: Station | null = null, bd = Infinity;
    // a quest station first: on the same spot as an everyday one (the shoe quest's sink) it wins
    for (const st of [...this.quest.filter((q) => this.questOn.has(q.id)), ...this.list]) {
      const dd = Math.hypot(p.x - st.entry.pos[0], p.z - st.entry.pos[1]);
      if (dd < st.entry.radius && dd < bd) { bd = dd; best = st; }
    }
    return best;
  }

  /**
   * Every station she is near, with how deep in its range she is (0 at its spot, 1 at its radius, up to `keep`):
   * the action button's candidates (src/game/action.ts). Quest-only stations only while their step is on.
   */
  inReach(p: THREE.Vector3, keep = 1.3): { st: Station; depth: number }[] {
    if (this.run) return [];
    const out: { st: Station; depth: number }[] = [];
    for (const st of [...this.quest.filter((q) => this.questOn.has(q.id)), ...this.list]) {
      const depth = Math.hypot(p.x - st.entry.pos[0], p.z - st.entry.pos[1]) / st.entry.radius;
      if (depth <= keep) out.push({ st, depth: this.isQuest(st) ? depth * 0.5 : depth });   // a quest station on a shared spot (the sink) wins
    }
    return out;
  }

  /** The old star markers over each station (false: the home's shimmer shows things to do instead). */
  markers = true;

  /** A chore finished a moment ago: its button is grey with a clock and pressing it starts nothing (REST_S). */
  resting(st: Station | string) {
    const id = typeof st === 'string' ? st : st.id;
    if (!CHORES.has(id) || !save.stationsToday.includes(id)) return false;
    const at = save.choreAt[id];
    return at !== undefined && save.playT - at < REST_S;
  }

  /** How far the rest has run (0 just done .. 1 ready again). */
  restLeft(id: string) {
    const at = save.choreAt[id];
    return at === undefined ? 1 : Math.min(1, Math.max(0, (save.playT - at) / REST_S));
  }

  /** The button look for a station: its picture and words, or "Done!" with a clock while a chore rests. */
  look(st: Station) {
    if (this.resting(st)) return { icon: st.activity.icon, label: 'Done!', kind: 'done', pie: this.restLeft(st.id) };
    const done = save.stationsToday.includes(st.id);
    return { icon: st.activity.icon, label: st.activity.label, kind: done ? 'replay' : 'station' };
  }

  nearStation(p: THREE.Vector3) {
    this.near = this.run ? null : this.nearest(p);
    return this.near;
  }

  update(dt: number) {
    if (this.left) this.left.quiet += dt;
    const t = performance.now() / 1000;
    // the finger trail follows her finger on steps that want a swipe, a scrub or a wipe
    {
      const r = this.run;
      const st = r && (r.phase === 'steps' || r.phase === 'free') ? r.steps[r.index] : null;
      fingerTrail().arm(!!st && (!!st.touch || st.gesture.kind === 'rub' || st.gesture.kind === 'swipe'));
    }
    for (const st of this.list) {
      const m = st.marker;
      const job = this.jobs.includes(st.id);
      m.visible = this.markers && !this.run && !save.stationsToday.includes(st.id);
      const s = (job ? 0.34 : 0.22) * (1 + Math.sin(t * 3 + st.entry.pos[0]) * 0.08);
      m.scale.set(s, s, s);
      m.position.set(st.focus.x, Math.max(st.focus.y + 0.5, 0.75) + Math.sin(t * 2 + st.entry.pos[1]) * 0.06, st.focus.z);
      (m.material as THREE.SpriteMaterial).color.setHex(job ? 0xffd75e : 0xfff3e8);
    }
    const r = this.run;
    if (!r) return;
    r.t += dt;
    this.fit(r);
    for (const f of r.every.slice()) f(dt);
    // the close-up follows its look point gently
    const f = this.d.follow;
    if (r.dirTo) {
      // a reframe: the angle and the distance swing over (about a second), the look point follows as always
      const k = damp(2.6, dt);
      r.shotDir.lerp(r.dirTo, k).normalize();
      r.shotDist += (r.distTo - r.shotDist) * k;
      f.shotFov += (r.fov - f.shotFov) * k;
      if (r.shotDir.angleTo(r.dirTo) < 0.004 && Math.abs(r.distTo - r.shotDist) < 0.005) {
        r.shotDir.copy(r.dirTo);
        r.shotDist = r.distTo;
        f.shotFov = r.fov;
        r.dirTo = null;
      }
    }
    f.shotLook.lerp(r.wantLook, damp(r.dirTo ? 2.6 : 3, dt));
    f.shotPos.copy(f.shotLook).addScaledVector(r.shotDir, r.shotDist);
    f.refresh();
    this.fadeGirl(dt, f.camera.position, f.shotLook);
    const step = r.steps[r.index];
    this.driveGhost(dt);
    this.d.hud.setFill(r.phase === 'steps' && step && this.holdKind(step) ? (step.meter ? step.meter() : r.k) : null);
    if (r.phase === 'steps' && step) {
      if (step.gesture.kind === 'hold' && r.holding !== null) {
        r.held += dt;
        r.lastInput = r.t;
        this.hint.touched();
        const k = Math.min(1, r.held / step.gesture.seconds);
        r.k = k;
        step.progress?.(k);
        if (k >= 1) this.complete();
      }
    }
    // the big count (a rising number where she touched when it goes up) and the meter of a rub, hold or wipe
    if (r.phase === 'walk' || r.phase === 'leaving') { this.hint.update(dt); return; }
    if (r.tally) {
      const done = Math.min(r.tally.of, r.tally.done());
      if (done > r.tallyShown) {
        const at = r.touchAt ?? this.ringCentre();
        if (at) { const q = this.offFace(at.x, at.y - 30); this.hint.good(q.x, q.y, String(done)); }
      }
      r.tallyShown = done;
      this.hint.setTally({ icon: r.tally.icon, of: r.tally.of, done });
    }
    const st = r.phase === 'steps' ? step : null;
    this.hint.setMeter(st?.meter ? st.meter() : st && (st.gesture.kind === 'rub' || st.gesture.kind === 'hold') && st.auto === undefined ? r.k : null);
    this.hint.update(dt);
  }

  private ringCentre() {
    const h = this.hint.describe().ring;
    return h ? { x: h.x, y: h.y } : null;
  }

  /** Where the hint ring goes for a step: its own aim point, else its first target's touch box, else the area's middle. */
  private hintBox(step: Step): HintBox | null {
    const own = step.aim?.(this.api);
    if (own) return { x: own.x - 48, y: own.y - 48, w: 96, h: 96 };
    const t = this.targetsOf(step)[0];
    if (t) return this.screenBox(t);
    const a = this.areaOf(step);
    return a ? { x: a.x + a.w / 2 - 48, y: a.y + a.h / 2 - 48, w: 96, h: 96 } : null;
  }

  /** The hint for the step that has just begun (nothing for a step that plays by itself). */
  private showHint(step: Step) {
    if (step.auto !== undefined) { this.hint.clear(); return; }
    const g = step.gesture.kind as HintGesture;
    const dir = this.swipeDir(step);
    if (step.hintOn === 'button') {
      // the ring and the hand on the big button: press and hold it (her face stays clear)
      this.hint.show({
        target: () => (this.run?.steps[this.run.index] === step && this.run.phase === 'steps' ? this.buttonIcon() : null),
        gesture: 'hold',
        // no caption: the button says it (a caption above it sat on the meter)
      });
      return;
    }
    this.hint.show({
      target: () => (this.run?.steps[this.run.index] === step && this.run.phase === 'steps' ? this.hintBox(step) : null),
      gesture: g,
      dir: dir ? { x: dir.x, y: dir.y } : undefined,
      caption: this.words(step),
    });
  }

  /** The step's words, the same on the big button and by the ring: its caption, a swipe's with the arrow of its way. */
  words(step: Step) {
    const w = step.caption ?? CAPTION[step.gesture.kind];
    const d = this.run ? this.swipeDir(step) : null;
    if (!d) return w;
    const a = Math.abs(d.x) > Math.abs(d.y) ? (d.x > 0 ? ARROW.right : ARROW.left) : d.y > 0 ? ARROW.down : ARROW.up;
    return `${w} ${a}`;
  }

  /** The working area of an activity: what it names, or every part plus her hands. */
  private workArea(st: Station, ctx: ActivityCtx, stand: THREE.Vector3, act = st.activity) {
    return act.frame?.(ctx) ?? [...st.parts.values(), stand.clone().setY(0.85).addScaledVector(st.forward, 0.3)];
  }

  /** Where she stands for an activity and the way she faces. */
  private standOf(st: Station, ctx: ActivityCtx, act = st.activity) {
    const s = act.stand?.(ctx);
    if (!s) return { at: st.local(0, 0, 0), yaw: st.entry.yaw };
    const f = s.face;
    return { at: s.at.clone().setY(0), yaw: f ? Math.atan2(f.x - s.at.x, f.z - s.at.z) : st.entry.yaw };
  }

  /**
   * Fit the close-up to the play rect (docs/PORTRAIT.md 3): the whole working area inside the play
   * rect with a 24 px margin, as big as it goes; small things are given room for their 64 px touch
   * boxes too. Done at the start and again if the screen changes.
   */
  private fit(r: Run) {
    const s = this.d.stage;
    const play = s.playRect();
    const key = `${s.width}x${s.height}:${play.y}:${play.h}`;
    if (key === r.fitKey) return;
    const atRest = r.fitKey === '' || r.wantLook.distanceTo(r.rest) < 1e-6;
    r.fitKey = key;
    const want = inset(play, r.st.activity.margin ?? MARGIN);
    const inPlay = inset(play, 4);   // the touch boxes only have to be inside the play rect
    // her figure may reach down into the thumb zone (she is not something to touch): the column
    // below the top band, above the bottom safe area
    const show = { x: 8, y: play.y + 8, w: s.width - 16, h: s.height - s.safe.bottom - play.y - 16 };
    let rect = { ...want };
    const items = () => [...r.points.map((p) => ({ p, rect })), ...r.girl.map((p) => ({ p, rect: show }))];
    const dir = r.dirTo ?? r.shotDir;
    let shot = fitShot(dir, r.fov, s.width, s.height, items());
    // a test camera at the shot: how far do the grown touch boxes stick out of the rect?
    const cam = new THREE.PerspectiveCamera(r.fov, s.width / s.height, 0.1, 100);
    for (let pass = 0; pass < 4; pass++) {
      cam.position.copy(shot.pos);
      cam.lookAt(shot.look);
      cam.updateMatrixWorld();
      let l = 0, t = 0, rr = 0, b = 0;
      for (const o of r.frameObjs) {
        const pts = framePoints([o]);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of pts) {
          const q = p.project(cam);
          const x = ((q.x + 1) / 2) * s.width, y = ((1 - q.y) / 2) * s.height;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        const hw = Math.max(MIN_BOX + 4, x1 - x0) / 2, hh = Math.max(MIN_BOX + 4, y1 - y0) / 2;
        l = Math.max(l, inPlay.x - (cx - hw)); rr = Math.max(rr, cx + hw - (inPlay.x + inPlay.w));
        t = Math.max(t, inPlay.y - (cy - hh)); b = Math.max(b, cy + hh - (inPlay.y + inPlay.h));
      }
      if (l + t + rr + b < 0.5) break;
      rect = { x: rect.x + l, y: rect.y + t, w: rect.w - l - rr, h: rect.h - t - b };
      if (rect.w < 80 || rect.h < 80) break;
      shot = fitShot(dir, r.fov, s.width, s.height, items());
    }
    r.rest.copy(shot.look);
    if (r.dirTo) r.distTo = shot.dist;
    else r.shotDist = shot.dist;
    if (atRest) r.wantLook.copy(shot.look);
  }

  /** ActivityCtx.reframe: a new angle and working area for the close-up, mid-activity. */
  private reframe(r: Run, o: Parameters<ActivityCtx['reframe']>[0]) {
    const fwd = (o.facing ?? r.st.forward).clone().setY(0).normalize();
    const side = THREE.MathUtils.degToRad(o.side), pitch = THREE.MathUtils.degToRad(o.pitch);
    const back = fwd.negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), side);
    const dir = new THREE.Vector3(back.x * Math.cos(pitch), Math.sin(pitch), back.z * Math.cos(pitch)).normalize();
    r.points = framePoints(o.frame);
    if (r.points.length) r.focus = new THREE.Box3().setFromPoints(r.points).getCenter(new THREE.Vector3());
    r.frameObjs = o.frame.filter((x): x is THREE.Object3D => !(x as THREE.Vector3).isVector3);
    r.girl = o.girl ? girlBody(this.d.player.pos.clone()) : [];
    r.fov = o.fov ?? r.fov;
    r.fitKey = '';
    if (o.cut) {
      r.shotDir.copy(dir);
      r.dirTo = null;
      this.fit(r);
      const f = this.d.follow;
      f.shotFov = r.fov;
      f.shotLook.copy(r.wantLook);
      f.shotPos.copy(r.wantLook).addScaledVector(r.shotDir, r.shotDist);
      f.refresh();
    } else {
      r.dirTo = dir;
      this.fit(r);
    }
  }

  private girlAlpha = 1;
  /**
   * While she walks across to her spot she may pass in front of the work: only then does she turn
   * see-through for a moment. At her spot she covers nothing (the activities place her so).
   */
  private fadeGirl(dt: number, cam: THREE.Vector3, look: THREE.Vector3) {
    const r = this.run;
    const p = this.d.player.pos;
    let block = false;
    if (r && r.phase === 'walk' && this.d.follow.shotBlend > 0.3) {
      // she is nearer than the work and her body covers the middle of the picture
      const h = this.d.stage.height;
      const goal = this.toScreen(look);
      const near = cam.distanceTo(p) < cam.distanceTo(look);
      for (const y of [0.5, 0.95]) {
        const s = this.toScreen(new THREE.Vector3(p.x, y, p.z));
        if (near && Math.hypot(s.x - goal.x, s.y - goal.y) < h * 0.32) block = true;
      }
    }
    const want = block ? 0.35 : 1;
    if (Math.abs(this.girlAlpha - want) < 0.005) return;
    this.girlAlpha += (want - this.girlAlpha) * damp(8, dt);
    if (Math.abs(this.girlAlpha - want) < 0.02) this.girlAlpha = want;
    setOpacity(this.d.player.actor.object, this.girlAlpha);
  }

  // ------------------------------------------------------------------ running an activity
  /**
   * Run a station. `opts` (quests): a quest version of the activity (`variant`, see Activity.variant) and the
   * words and picture its label shows while it runs. Done today or not, it runs the same way.
   */
  async start(id: string, opts: { variant?: string; label?: string; icon?: string } = {}): Promise<boolean> {
    const st = this.get(id);
    if (!st || this.run) return false;
    const d = this.d;
    const live = { on: true };
    const ctx = this.makeCtx(st, live);
    const act = st.activity;
    const side = act.side !== undefined ? THREE.MathUtils.degToRad(act.side) : CLOSE_SIDE;
    const pitch = act.pitch !== undefined ? THREE.MathUtils.degToRad(act.pitch) : CLOSE_PITCH;
    const back = st.forward.clone().negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), side);
    const shotDir = new THREE.Vector3(back.x * Math.cos(pitch), Math.sin(pitch), back.z * Math.cos(pitch));
    const fov = act.fov ?? CLOSE_FOV;
    // a fresh start every time (a replay puts the house back first), then frame the working area
    st.restore();
    st.activity.prepare?.(ctx, false);
    const r: Run = {
      st, ctx, live, steps: [], index: 0, phase: 'walk', every: [], resolveStep: null, resolveFree: null, lastInput: 0, t: 0,
      ptr: null, holding: null, held: 0, wantLook: new THREE.Vector3(), shotDir, shotDist: 2, dirTo: null, distTo: 2, focus: st.focus.clone(),
      points: [], girl: [], frameObjs: [], rest: new THREE.Vector3(), fitKey: '', cleanups: [], fov,
      doneSteps: 0, k: 0, touchAt: null, tally: null, tallyShown: 0, icon: opts.icon ?? act.icon,
    };
    this.endGhost();
    this.lastLook = null;
    this.run = r;
    this.hint.end();
    if (opts.variant) act.variant?.(ctx, opts.variant);
    const stand = this.standOf(st, ctx, act);
    const area = this.workArea(st, ctx, stand.at, act);
    r.points = framePoints(area);
    // her whole figure where she will stand, so the edge never cuts her (docs/PORTRAIT.md 3)
    r.girl = act.girlInFrame !== false ? girlBody(stand.at) : [];
    r.frameObjs = area.filter((o): o is THREE.Object3D => !(o as THREE.Vector3).isVector3);
    this.fit(r);
    d.hud.setAction(null);
    d.hud.setCalm(true);
    // the way out shows from the very first frame, also while she walks to the spot (docs/INTERACTION.md 0)
    d.hud.showBack(true, 'Stop');
    d.hud.setTask(opts.label ?? st.activity.label, opts.icon ?? st.activity.icon);
    d.player.scripted = true;
    d.input.release();
    d.input.capture = this.capture;
    d.follow.shotFov = r.fov;
    d.follow.shotLook.copy(r.wantLook);
    d.follow.shotPos.copy(r.wantLook).addScaledVector(shotDir, r.shotDist);
    if (!act.dog) this.parkDog(r);

    // walk to the spot and turn to face the work; the camera eases in meanwhile
    const a = d.player.actor;
    const sx = stand.at.x, sz = stand.at.z;
    if (!act.cut) void clock.tween(EASE, (k) => (d.follow.shotBlend = k));
    if (Math.hypot(a.object.position.x - sx, a.object.position.z - sz) > 0.06) {
      await Promise.race([a.moveTo(sx, sz, d.player.walkSpeed, d.world), new Promise<void>((res) => void clock.tween(2.5, () => {}).then(res))]);
      a.stop();
    }
    if (!live.on) return false;
    a.object.position.set(sx, 0, sz);
    const y0 = a.yaw;
    await ctx.tween(0.25, (k) => a.turnTo(y0 + angleTo(y0, stand.yaw) * k, 1, 1e9));
    a.yaw = stand.yaw;
    if (!live.on) return false;
    if (act.cut) {
      // in her pose first, then one clean cut to the close-up (no frames of the camera inside a wall)
      await act.settle?.(ctx);
      if (!live.on) return false;
      d.follow.shotBlend = 1;
      d.follow.refresh();
    }
    r.steps = st.activity.steps(ctx);
    const free = st.activity.freePlay ? r.steps.pop() ?? null : null;
    {
      const nSteps = r.steps.filter((x) => x.auto === undefined).length;
      r.tally = st.activity.tally?.(ctx) ?? (nSteps > 1 ? { icon: '⭐', of: nSteps, done: () => r.doneSteps } : null);
      r.tallyShown = 0;
    }
    for (r.index = 0; r.index < r.steps.length; r.index++) {
      const step = r.steps[r.index];
      r.phase = 'steps';
      r.lastInput = r.t;
      r.ptr = null;
      r.holding = null;
      r.held = 0;
      r.k = 0;
      step.begin?.();
      this.showHint(step);
      await new Promise<void>((res) => {
        r.resolveStep = res;
        if (step.auto !== undefined) void clock.tween(step.auto, () => {}).then(() => { if (r.resolveStep === res) this.complete(); });
      });
      if (!live.on) return false;
      r.phase = 'react';
      this.hint.clear();
      if (step.react) await step.react();
      if (!live.on) return false;
      if (r.index < r.steps.length - 1) audio.ding(1 + r.index * 0.03);
    }

    // celebration
    r.phase = 'celebrate';
    this.hint.clear();
    this.hint.setMeter(null);
    this.celebrate(st);
    await ctx.wait(1.4);
    if (!live.on) return false;
    if (free) {
      r.steps.push(free);
      r.index = r.steps.length - 1;
      r.phase = 'free';
      d.hud.setTask('Play anything!', st.activity.icon);
      await new Promise<void>((res) => (r.resolveFree = res));
    }
    if (st.activity.finish) await st.activity.finish(ctx);
    await this.leave(true);
    return true;
  }

  // ------------------------------------------------------------------ the big button does the step
  private ghost: Ghost | null = null;
  private lastLook: StepLook | null = null;

  /** A step the big button does by being held down (rub, hold, wipe); every other step is one press. */
  private holdKind(step: Step) {
    const g = step.gesture.kind;
    return step.auto === undefined && (g === 'rub' || g === 'hold');
  }

  /**
   * The big button's picture and word for the step she is on (docs/INTERACTION.md): always the hint's own caption,
   * so the button and the ring never disagree. A reaction between steps rests the button (kind 'wait'); nothing to
   * press while she walks to the spot, in the celebration or in free play (null).
   */
  stepAction(): StepLook | null {
    const r = this.run;
    if (!r) return null;
    const step = r.steps[r.index];
    if (r.phase === 'react' || (r.phase === 'steps' && step?.auto !== undefined)) return this.lastLook ? { ...this.lastLook, kind: 'wait' } : null;
    if (r.phase !== 'steps' || !step) return null;
    const g = step.gesture.kind;
    void g;
    const look: StepLook = { icon: step.icon ?? r.icon, label: this.words(step), kind: this.holdKind(step) ? 'hold' : 'step' };
    this.lastLook = look;
    return look;
  }

  /** The big button was pressed on a one-press step: the hand does it on the thing (a tap, a swipe, a short stroke). */
  pressStep() {
    const r = this.run;
    if (!r || r.phase !== 'steps') return false;
    const step = r.steps[r.index];
    if (!step || step.auto !== undefined || (this.ghost && this.ghost.step === step)) return false;
    if (this.holdKind(step)) {
      // a quick tap on a step meant to be held still scrubs a little
      this.holdStep(true);
      if (this.ghost) { this.ghost.held = false; this.ghost.min = 0.6; }
      return true;
    }
    const aim = this.aimOf(step);
    const dir = this.swipeDir(step) ?? new THREE.Vector2(0, -1);
    this.ghost = { step, mode: step.gesture.kind === 'swipe' ? 'swipe' : 'tap', t: 0, held: false, min: 0, x: aim.x, y: aim.y, cx: aim.x, cy: aim.y, dir: { x: dir.x, y: dir.y } };
    r.lastInput = r.t;
    this.hint.finger({ x: aim.x + 14, y: aim.y + 26 });
    if (this.ghost.mode === 'swipe') this.capture.down(GHOST, aim.x, aim.y);
    return true;
  }

  /** The big button is held down (true) or let go (false) on a step to hold: the hand rubs, holds or wipes meanwhile. */
  holdStep(on: boolean) {
    const r = this.run;
    const gh = this.ghost;
    if (!on) { if (gh) gh.held = false; return; }
    if (!r || r.phase !== 'steps') return;
    const step = r.steps[r.index];
    if (!step || !this.holdKind(step)) return;
    if (gh && gh.step === step) { gh.held = true; return; }
    this.endGhost();
    const aim = this.aimOf(step);
    const mode = step.gesture.kind === 'hold' ? 'hold' : step.touch ? 'wipe' : 'rub';
    this.ghost = { step, mode, t: 0, held: true, min: 0, x: aim.x, y: aim.y, cx: aim.x, cy: aim.y, dir: { x: 0, y: -1 } };
    r.lastInput = r.t;
    r.touchAt = { ...aim };
    if (mode === 'hold') {
      if (step.target === null || this.hit(step.target, aim.x, aim.y) !== null) { r.holding = GHOST; this.hint.touched(); }
    } else this.capture.down(GHOST, aim.x, aim.y);
    this.hint.finger(this.fingerOf(step, aim));
  }

  /** Where the hint's hand sits while the button does a step: on the thing, or pressing the button (hintOn). */
  private fingerOf(step: Step, p: { x: number; y: number }) {
    if (step.hintOn !== 'button') return p;
    const b = this.buttonIcon();
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : p;
  }

  /** The big button's picture end (a hint on the button sits there, so its word stays readable). */
  private buttonIcon() {
    const b = this.d.hud.actionBox();
    return b ? { x: b.x + 4, y: b.y + 12, w: 60, h: b.h - 24 } : null;
  }

  /** The button's finger, every frame: it does the motion on the thing while the button is held. */
  private driveGhost(dt: number) {
    const gh = this.ghost, r = this.run;
    if (!gh) return;
    const step = r?.steps[r.index];
    if (!r || r.phase !== 'steps' || step !== gh.step) { this.endGhost(); return; }
    gh.t += dt;
    r.lastInput = r.t;
    const aim = this.aimOf(step);
    switch (gh.mode) {
      case 'tap': {
        // the hand comes down on the thing, then it is done, exactly as her own tap would be
        const k = Math.min(1, gh.t / 0.22);
        gh.x = aim.x + (1 - k) * 14; gh.y = aim.y + (1 - k) * 26;
        this.hint.finger({ x: gh.x, y: gh.y });
        if (k < 1) return;
        r.touchAt = { ...aim };
        this.ghost = null;
        this.hint.finger(null);
        if (step.touch) { this.capture.down(GHOST, aim.x, aim.y); this.capture.up(GHOST, aim.x, aim.y); }
        else this.complete();
        return;
      }
      case 'swipe': {
        const k = Math.min(1, gh.t / 0.3);
        gh.x = aim.x + gh.dir.x * 130 * k; gh.y = aim.y + gh.dir.y * 130 * k;
        this.hint.finger({ x: gh.x, y: gh.y });
        this.capture.move(GHOST, gh.x, gh.y);
        if (k >= 1 && this.ghost === gh) this.endGhost();
        return;
      }
      case 'hold':
        gh.x = aim.x; gh.y = aim.y;
        if (r.holding === null && (step.target === null || this.hit(step.target, aim.x, aim.y) !== null)) r.holding = GHOST;
        break;
      case 'rub': {
        // back and forth across the thing (the brush on her teeth, the sponge on Baxter)
        const b = step.target ? this.screenBox(step.target) : null;
        const R = Math.max(30, Math.min(46, (b ? b.w : 90) * 0.32));
        gh.x = aim.x + Math.sin(gh.t * Math.PI * 2 * 2.4) * R;
        gh.y = aim.y + Math.sin(gh.t * Math.PI * 2 * 4.8) * R * 0.25;
        this.capture.move(GHOST, gh.x, gh.y);
        break;
      }
      case 'wipe': {
        // the hand drifts to the dirtiest spot and scrubs round it
        const e = Math.min(1, dt * 2.5);
        gh.cx += (aim.x - gh.cx) * e; gh.cy += (aim.y - gh.cy) * e;
        gh.x = gh.cx + Math.sin(gh.t * Math.PI * 2 * 1.8) * 38;
        gh.y = gh.cy + Math.cos(gh.t * Math.PI * 2 * 1.8) * 14;
        this.capture.move(GHOST, gh.x, gh.y);
        break;
      }
    }
    if (this.ghost !== gh) return;   // the step finished on this move
    this.hint.finger(this.fingerOf(step, { x: gh.x, y: gh.y }));
    if (!gh.held && gh.t >= gh.min) this.endGhost();
  }

  /** The button's finger lifts (let go, the step is done, or the task ended). */
  private endGhost() {
    const gh = this.ghost;
    if (!gh) return;
    this.ghost = null;
    const r = this.run;
    if (r) {
      if (r.holding === GHOST) this.capture.up(GHOST, gh.x, gh.y);
      if (r.ptr?.id === GHOST) this.capture.up(GHOST, gh.x, gh.y);
    }
    this.hint.finger(null);
  }

  /** For the tests: what the button's finger is doing. */
  ghostState() {
    const g = this.ghost;
    return g ? { mode: g.mode, held: g.held, t: +g.t.toFixed(2), x: Math.round(g.x), y: Math.round(g.y) } : null;
  }

  /** Complete the current step (the right gesture was made, or the test hook). */
  private feltAt = 0;
  /** Scrubbing that counts, felt: a squeak that climbs with how clean it is (k 0..1) and sparkles off the trail. */
  private feel(k: number) {
    const now = performance.now() / 1000;
    if (now - this.feltAt < 0.11) return;
    this.feltAt = now;
    audio.rubTick(Math.max(0, Math.min(1, k)));
    fingerTrail().sparkle(2);
  }

  complete() {
    const r = this.run;
    if (!r || r.phase !== 'steps') return false;
    const step = r.steps[r.index];
    if (step.gesture.kind === 'rub' || step.gesture.kind === 'hold') { step.progress?.(1); r.k = 1; }
    if (step.touch || step.gesture.kind === 'rub' || step.gesture.kind === 'swipe') fingerTrail().burst();
    if (step.auto === undefined) {
      r.doneSteps++;
      const at = r.touchAt;
      const q = at ? this.offFace(at.x, at.y) : null;
      this.hint.good(q?.x, q?.y);
    }
    const res = r.resolveStep;
    r.resolveStep = null;
    r.ptr = null;
    r.holding = null;
    res?.();
    return true;
  }

  /** The back button: leave now (mid-way nothing is kept; in free play it is the normal end). */
  back() {
    const r = this.run;
    if (!r) return;

    if (r.phase === 'free' && r.resolveFree) {
      r.resolveFree();
      r.resolveFree = null;
      return;
    }
    if (r.phase === 'leaving') return;
    r.live.on = false;
    void this.leave(false);
  }

  private async leave(finished: boolean) {
    const r = this.run!;
    const d = this.d;
    r.phase = 'leaving';
    r.live.on = false;
    r.every = [];
    for (const fn of r.cleanups.splice(0)) fn();
    this.endGhost();
    this.lastLook = null;
    d.hud.setFill(null);
    d.input.capture = null;
    this.hint.end();
    d.hud.showBack(false);
    d.hud.setTask(null);
    const st = r.st;
    const done = save.stationsToday.includes(st.id);
    // her and Baxter back on the floor, the house as it should look today
    const a = d.player.actor;
    a.object.rotation.x = 0;
    a.object.rotation.order = 'XYZ';
    const p = d.world.nearestFree(a.object.position.x, a.object.position.z);
    a.object.position.set(p.x, 0, p.z);
    a.stop();
    a.play('idle');
    if (!finished || !st.activity.after) {
      const b = d.baxter;
      b.pos.y = 0;
      b.actor.rest = 'idle';
      b.actor.stop();
      const bp = d.world.nearestFree(b.pos.x, b.pos.z);
      b.pos.set(bp.x, 0, bp.z);
      b.follow = true;
    } else d.baxter.follow = true;   // after() may send him off again (to his bowl)
    st.restore();
    const ctx = this.makeCtx(st, { on: true });
    st.activity.prepare?.(ctx, done);
    if (finished && st.activity.after) st.activity.after(ctx);
    await clock.tween(EASE, (k) => (d.follow.shotBlend = 1 - k));
    d.follow.shotBlend = 0;
    d.hud.setCalm(false);
    d.player.scripted = false;
    this.run = null;
    this.left = { x: d.player.pos.x, z: d.player.pos.z, quiet: 0 };
    this.girlAlpha = 1;
    setOpacity(d.player.actor.object, 1);
  }

  private celebrate(st: Station) {
    const d = this.d;
    if (this.isQuest(st)) {
      // a quest's own station: the cheer, no daily star or job (the quest pays at its end)
      const at = st.focus.clone().setY(st.focus.y + 0.3);
      d.fx.confettiAt(at, 90);
      d.fx.burst(at, 0xfff2a8, 24);
      audio.jingle();
      void d.player.actor.playOnce('cheer');
      this.onDone?.(st.id);
      return;
    }
    const first = !save.stationsToday.includes(st.id);
    save.choreAt[st.id] = save.playT;   // done for now (a chore rests REST_S; play things ignore it)
    save.stationTotals[st.id] = (save.stationTotals[st.id] ?? 0) + 1;
    const fpos = st.focus.clone().setY(st.focus.y + 0.3);
    d.fx.confettiAt(fpos, 90);
    d.fx.burst(fpos, 0xfff2a8, 24);
    audio.jingle();
    if (!d.player.actor.object.rotation.x) void d.player.actor.playOnce('cheer');
    const scr = this.toScreen(fpos);
    if (first) {
      save.stationsToday.push(st.id);
      save.stars++;
      d.hud.flyStar(scr.x, scr.y);
      setTimeout(() => this.refreshCounts(), 900);
    }
    if (!save.jobsBonusToday && this.jobs.length && this.jobs.every((j) => save.stationsToday.includes(j))) {
      save.jobsBonusToday = true;
      save.stars += BONUS;
      this.bonusGiven = true;
      for (let i = 0; i < BONUS; i++) d.hud.flyStar(scr.x + (i - 0.5) * 60, scr.y, 0.5 + i * 0.25);
      d.fx.confettiAt(d.player.pos.clone().setY(1.2), 160);
      setTimeout(() => audio.sparkle(0.14), 600);
      d.hud.showNote("You did all of today's little jobs! Two bonus stars!", 6);
      setTimeout(() => this.refreshCounts(), 1400);
    }
    writeSave();
    this.refreshJobs();
    this.onDone?.(st.id);
  }

  /** Counters in the HUD (stars are added a moment later, when the flying star lands). */
  refreshCounts = () => this.d.hud.setCounts({ stars: totalStars(), squishies: save.squishies, day: save.day });

  refreshJobs() {
    this.d.hud.setJobs(this.jobs.map((id) => {
      const st = this.get(id)!;
      return { id, icon: st.activity.icon, label: st.activity.label, done: save.stationsToday.includes(id) };
    }), this.outing ? { ...this.outing, done: save.visitedToday.includes(this.outing.id) } : null);
  }

  // ------------------------------------------------------------------ gestures
  private cam() {
    return this.d.follow.camera;
  }

  /** For the tests: a world point on screen (column px). */
  screenAt(x: number, y: number, z: number) {
    return this.toScreen(new THREE.Vector3(x, y, z));
  }

  private toScreen(v: THREE.Vector3) {
    const p = v.clone().project(this.cam());
    return { x: ((p.x + 1) / 2) * this.d.stage.width, y: ((1 - p.y) / 2) * this.d.stage.height, behind: p.z > 1 };
  }

  /**
   * An object's touch box on screen (column px): its world box projected, grown to at least
   * MIN_BOX on each side round its middle. This is exactly where a touch counts (plus PAD).
   */
  screenBox(o: THREE.Object3D, name = o.name): ScreenBox {
    const box = new THREE.Box3().setFromObject(o);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const pts: THREE.Vector3[] = [];
    if (box.isEmpty()) pts.push(worldPos(o));
    else for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    for (const p of pts) {
      const s = this.toScreen(p);
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    // a big thing (the duvet, the bath water) counts where it is on the play rect, as long as a
    // good piece of it is; a small one is grown to a finger-sized box round its middle
    const pr = this.d.stage.playRect();
    const ix0 = Math.max(x0, pr.x), ix1 = Math.min(x1, pr.x + pr.w), iy0 = Math.max(y0, pr.y), iy1 = Math.min(y1, pr.y + pr.h);
    if (ix1 - ix0 >= MIN_BOX * 1.5 && iy1 - iy0 >= MIN_BOX * 1.5) { x0 = ix0; x1 = ix1; y0 = iy0; y1 = iy1; }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const w = Math.max(MIN_BOX, x1 - x0), h = Math.max(MIN_BOX, y1 - y0);
    return { x: cx - w / 2, y: cy - h / 2, w, h, name };
  }

  /** Distance (px) from (x, y) to an object's touch box (0 inside), or null when further than `pad`. */
  hit = (o: THREE.Object3D, x: number, y: number, pad = PAD): number | null => {
    const b = this.screenBox(o);
    const dx = Math.max(b.x - x, 0, x - (b.x + b.w)), dy = Math.max(b.y - y, 0, y - (b.y + b.h));
    const dd = Math.hypot(dx, dy);
    return dd <= pad ? dd : null;
  };

  /** The point of the world surface y = `height` under a screen point, or null. */
  private floorAt(x: number, y: number, height: number) {
    const cam = this.cam();
    const ndc = new THREE.Vector2((x / this.d.stage.width) * 2 - 1, 1 - (y / this.d.stage.height) * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, cam);
    const out = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), out);
  }

  /** The world point on a plane (normal, point) under a screen point, or null. */
  private planeAt(x: number, y: number, normal: THREE.Vector3, point: THREE.Vector3) {
    const cam = this.cam();
    const ndc = new THREE.Vector2((x / this.d.stage.width) * 2 - 1, 1 - (y / this.d.stage.height) * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, cam);
    return ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point), new THREE.Vector3());
  }

  private api: TouchApi = {
    hit: (o, x, y, pad) => this.hit(o, x, y, pad),
    done: () => void this.complete(),
    box: (o) => this.screenBox(o),
    floor: (x, y, h = 0) => this.floorAt(x, y, h),
    plane: (x, y, n, p) => this.planeAt(x, y, n, p),
    screen: (v) => this.toScreen(v),
    progress: () => {
      const r = this.run;
      if (!r) return;
      r.lastInput = r.t;
      this.hint.touched();
      const st = r.steps[r.index];
      this.feel(st?.meter ? st.meter() : 0.5);
    },
    good: (x, y, label) => this.hint.good(x, y, label),
  };

  /** Wanted swipe direction on screen (unit, y down), or null for any. */
  private swipeDir(step: Step): THREE.Vector2 | null {
    if (step.gesture.kind !== 'swipe') return null;
    const dir = step.gesture.dir;
    if (dir === 'any') return null;
    if (dir === 'up') return new THREE.Vector2(0, -1);
    if (dir === 'down') return new THREE.Vector2(0, 1);
    if (dir === 'left') return new THREE.Vector2(-1, 0);
    if (dir === 'right') return new THREE.Vector2(1, 0);
    // measured at the thing swiped (the station's focus can be far from it: the stove is across the kitchen)
    const t = this.targetsOf(step)[0];
    const from = t ? t.getWorldPosition(new THREE.Vector3()) : this.run!.st.focus;
    const a = this.toScreen(from), b = this.toScreen(from.clone().add(dir));
    return new THREE.Vector2(b.x - a.x, b.y - a.y).normalize();
  }

  /** Every thing the current step accepts a touch on. */
  private targetsOf(step: Step) {
    return step.targets?.() ?? (step.target ? [step.target] : []);
  }

  /** The gesture area of a step (a wipe surface, or "anywhere": the play rect), or null. */
  private areaOf(step: Step): ScreenBox | null {
    if (step.area) return step.area(this.api);
    if (!this.targetsOf(step).length) return { ...inset(this.d.stage.playRect(), MARGIN), name: 'anywhere' };
    return null;
  }

  /** Where the hand hint and the test's finger go for a step (column px). */
  private aimOf(step: Step) {
    const own = step.aim?.(this.api);
    if (own) return own;
    const t = this.targetsOf(step)[0];
    if (t) { const b = this.screenBox(t); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; }
    const a = this.areaOf(step)!;
    return { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  }

  /** A gentle "not quite": the thing to touch wobbles and the hand shows where. */
  private nudge(step: Step) {
    const t = this.targetsOf(step)[0];
    if (t) this.d.poke(t);
    audio.pop(0.7, 0.12);
    this.hint.wrong();
  }

  /** Where the current step wants a touch, in column px, with every target's touch box (tests drive real pointer events with it). */
  /**
   * Baxter out of the close-up: he trots to a free spot the close-up camera cannot see (under or
   * behind it) and lies there until it ends, so he never stands among the things she works on.
   */
  private parkDog(r: Run) {
    const d = this.d, b = d.baxter;
    const eye = d.follow.shotPos.clone();
    const cam = new THREE.PerspectiveCamera(r.fov, d.stage.width / Math.max(1, d.stage.height), 0.1, 100);
    cam.position.copy(eye);
    cam.lookAt(r.wantLook);
    cam.updateMatrixWorld();
    const seen = (x: number, z: number) => {
      let worst = Infinity;
      for (const y of [0.05, 0.6]) {
        const v = new THREE.Vector3(x, y, z).project(cam);
        if (v.z > 1 || v.z < -1) continue;   // behind the camera
        worst = Math.min(worst, Math.max(Math.abs(v.x), Math.abs(v.y)));
      }
      return worst;   // > 1.1: out of the picture
    };
    let best: { x: number; z: number } | null = null, bestOut = -1;
    for (const rad of [0, 0.6, 1.2, 1.8, 2.6]) {
      for (let k = 0; k < (rad ? 12 : 1); k++) {
        const a = (k / 12) * Math.PI * 2;
        const p = d.world.nearestFree(eye.x + Math.sin(a) * rad, eye.z + Math.cos(a) * rad);
        const out = seen(p.x, p.z);
        if (out > bestOut) { bestOut = out; best = p; }
      }
      if (bestOut > 1.15) break;
    }
    if (!best) return;
    const run = r;
    b.follow = false;
    void b.actor.moveTo(best.x, best.z, 2.6, d.world).then(() => {
      if (this.run !== run) return;
      b.actor.rest = 'sit';
      b.actor.play('sit');
    });
  }

  targetOnScreen() {
    const r = this.run;
    if (!r || (r.phase !== 'steps' && r.phase !== 'free')) return null;
    const step = r.steps[r.index];
    const c = this.aimOf(step);
    const dir = this.swipeDir(step);
    const boxes = this.targetsOf(step).map((o) => this.screenBox(o));
    const area = this.areaOf(step);
    return {
      x: c.x, y: c.y, kind: step.gesture.kind, dir: dir ? { x: dir.x, y: dir.y } : null, index: r.index, of: r.steps.length, boxes, area, phase: r.phase,
      // a step whose hint is on the big button (the foam on her mouth) is done there: the thing on her face is not a target to see past her
      onButton: step.hintOn === 'button',
      occlusion: r.phase === 'steps' && step.hintOn !== 'button' ? this.occlusion(step) : [], girl: { ...this.girlOnScreen(), framed: r.st.activity.girlInFrame !== false },
    };
  }

  /**
   * Is each target of a step in plain view? Rays from the camera to the middle of its box and to
   * four points half-way to its edges (across and up the screen): the first solid thing each ray
   * meets before the point must be the target itself or one of its own props. Arianna, Baxter, the
   * house and other parts all count as in the way.
   */
  occlusion(step: Step) {
    const r = this.run!;
    const cam = this.cam();
    cam.updateMatrixWorld();
    const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const own = new Set(r.st.activity.props?.(r.ctx) ?? []);
    this.d.scene.updateMatrixWorld();   // things moved since the last frame drawn (tests tick without drawing)
    const ray = new THREE.Raycaster();
    ray.camera = cam;   // sprites need it to be tested at all
    const out: { name: string; ok: boolean; blockers: string[] }[] = [];
    for (const t of this.targetsOf(step)) {
      const box = new THREE.Box3().setFromObject(t);
      const c = box.isEmpty() ? worldPos(t) : box.getCenter(new THREE.Vector3());
      const corners = box.isEmpty() ? [c] : framePoints([t]);
      const pts = [c.clone()];
      for (const d of [right, right.clone().negate(), up, up.clone().negate()]) {
        let reach = 0;
        for (const k of corners) reach = Math.max(reach, k.clone().sub(c).dot(d));
        pts.push(c.clone().addScaledVector(d, reach * 0.5));
      }
      const sprite = (t as THREE.Sprite).isSprite;   // a marker drawn over the surface it sits on
      const blockers = new Set<string>();
      for (const p of pts) {
        const dir = p.clone().sub(eye);
        const len = dir.length();
        ray.set(eye, dir.normalize());
        ray.far = len - 0.005;
        const first = ray.intersectObjects(this.d.scene.children, true).find((h) => solid(h.object));
        if (!first) continue;
        let mine = false;
        for (let q: THREE.Object3D | null = first.object; q && !mine; q = q.parent) mine = q === t || own.has(q);
        if (mine || (sprite && first.point.distanceTo(p) < 0.3)) continue;
        let name = first.object.name || '?';
        for (let q: THREE.Object3D | null = first.object; q; q = q.parent) {
          if (q === this.d.player.actor.object) { name = 'Arianna'; break; }
          if (q === this.d.baxter.actor.object) { name = 'Baxter'; break; }
          if (q.parent === this.d.house || q.parent?.parent === this.d.house) { name = q.name || name; break; }
        }
        blockers.add(name);
      }
      out.push({ name: t.name, ok: blockers.size === 0, blockers: [...blockers] });
    }
    return out;
  }

  /** Her figure on screen (column px) and the share of it inside the column (1 whole, 0 out of the picture). */
  /**
   * A count or a "good!" that would pop on her face (a step done at her mouth, the button's step) goes beside her
   * head instead, on the side with more room.
   */
  offFace(x: number, y: number) {
    const m = this.d.player.actor.model;
    const head = m.getObjectByName('head'), top = m.getObjectByName('socket_head');
    if (!head) return { x, y };
    const h = head.getWorldPosition(new THREE.Vector3());
    const t = top ? top.getWorldPosition(new THREE.Vector3()) : h.clone().setY(h.y + 0.3);
    const a = this.toScreen(h), b = this.toScreen(t);
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const r = Math.max(40, Math.hypot(a.x - b.x, a.y - b.y) * 1.1);
    if (Math.hypot(x - c.x, y - c.y) > r) return { x, y };
    const W = this.d.stage.width;
    const side = c.x < W / 2 ? 1 : -1;
    return { x: Math.max(30, Math.min(W - 30, c.x + side * (r + 30))), y: c.y };
  }

  girlOnScreen() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of framePoints([this.d.player.actor.object])) {
      const s = this.toScreen(p);
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    const W = this.d.stage.width, H = this.d.stage.height;
    const iw = Math.max(0, Math.min(x1, W) - Math.max(x0, 0)), ih = Math.max(0, Math.min(y1, H) - Math.max(y0, 0));
    const area = Math.max(1, (x1 - x0) * (y1 - y0));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, inside: (iw * ih) / area };
  }

  /** The close-up's foreground test for the house (what to hide): rays through the play rect and to the work. */
  closeUp(): CloseUp | null {
    const r = this.run;
    if (!r || this.d.follow.shotBlend < 0.5) return null;
    const cam = this.cam();
    cam.updateMatrixWorld();
    const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const pr = this.d.stage.playRect();
    const W = this.d.stage.width, H = this.d.stage.height;
    const rays: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 9; j++) {
      const x = pr.x + (pr.w * i) / 6, y = pr.y + (pr.h * j) / 9;
      const v = new THREE.Vector3((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5).unproject(cam);
      rays.push(v.sub(eye).normalize());
    }
    const work = [...r.points, ...r.girl];
    for (const p of work) rays.push(p.clone().sub(eye).normalize());
    return { cam: eye, forward, rays, work };
  }

  /** The whole working area's box on screen (column px), for layout checks and pictures. */
  workBox() {
    const r = this.run;
    if (!r) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of r.points) {
      const s = this.toScreen(p);
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  private capture: Capture = {
    down: (id, x, y) => {
      const r = this.run;
      if (!r || (r.phase !== 'steps' && r.phase !== 'free')) return;
      const step = r.steps[r.index];
      r.lastInput = r.t;
      r.touchAt = { x, y };
      if (step.touch) {
        r.ptr = { id, x, y, sx: x, sy: y, travel: 0, turned: false };
        if (!step.touch(x, y, this.api)) this.nudge(step);
        else this.hint.touched();
        return;
      }
      if (r.phase === 'free') return;
      const g = step.gesture;
      const on = step.target === null || this.hit(step.target, x, y) !== null;
      if (g.kind === 'tap') {
        if (on) this.complete();
        else this.nudge(step);
      } else if (g.kind === 'hold') {
        if (on) { r.holding = id; r.held = 0; this.hint.touched(); }
        else this.nudge(step);
      } else {
        r.ptr = { id, x, y, sx: x, sy: y, travel: 0, turned: false };
        // a swipe or a rub that starts on the thing is right so far; far off it, the ring shows where
        if (step.target === null || this.hit(step.target, x, y, PAD + 30) !== null) this.hint.touched();
        else this.nudge(step);
      }
    },
    move: (id, x, y) => {
      const r = this.run;
      if (!r || (r.phase !== 'steps' && r.phase !== 'free') || !r.ptr || r.ptr.id !== id) return;
      const step = r.steps[r.index];
      const g = step.gesture;
      const p = r.ptr;
      if (step.touch) {
        step.move?.(x, y, this.api);
        p.x = x; p.y = y;
        return;
      }
      if (r.phase !== 'steps') return;
      if (g.kind === 'rub') {
        const seg = Math.hypot(x - p.x, y - p.y);
        if (step.target === null || this.hit(step.target, x, y, PAD + 30) !== null) {
          r.lastInput = r.t;
          r.touchAt = { x, y };
          this.hint.touched();
          // progress is kept between strokes: lifting the finger never loses any of it
          p.travel += seg;
          const k = Math.min(1, r.k + seg / g.amount);
          r.k = k;
          step.progress?.(k);
          if (seg > 0.5) this.feel(k);
          if (k >= 1) this.complete();
        }
      } else if (g.kind === 'swipe') {
        const dx = x - p.sx, dy = y - p.sy, len = Math.hypot(dx, dy);
        if (len >= SWIPE_MIN) {
          const want = this.swipeDir(step);
          if (!want || (dx * want.x + dy * want.y) / len > 0.45) {
            step.swiped?.(dx / len, dy / len);
            this.complete();
          } else if (!p.turned) {
            p.turned = true;
            this.nudge(step);
            p.sx = x;
            p.sy = y;
          }
        }
      }
      if (r.ptr) { r.ptr.x = x; r.ptr.y = y; }
    },
    up: (id, x, y) => {
      const r = this.run;
      if (!r) return;
      if (r.ptr?.id === id) {
        r.ptr = null;
        const step = r.steps[r.index];
        if (step?.touch && (r.phase === 'steps' || r.phase === 'free')) step.up?.(x, y, this.api);
      }
      if (r.holding === id) {
        r.holding = null;
        r.held = Math.max(0, r.held * 0.6);   // let go early: a little is kept, nothing is lost
      }
    },
  };

  // ------------------------------------------------------------------ for the test hooks
  snapshot() {
    const r = this.run;
    return {
      active: r ? { id: r.st.id, phase: r.phase, step: r.index, steps: r.steps.length, gesture: r.steps[r.index]?.gesture.kind ?? null } : null,
      near: this.near?.id ?? null,
      jobs: this.jobs.map((id) => ({ id, done: save.stationsToday.includes(id) })),
      jobsBonus: save.jobsBonusToday,
    };
  }

  describe() {
    return this.list.map((s) => ({
      id: s.id, room: s.entry.room, label: s.activity.label, pos: s.entry.pos, yaw: s.entry.yaw, focus: s.entry.focus,
      provisional: s.provisional, missing: s.missing, doneToday: save.stationsToday.includes(s.id),
      job: this.jobs.includes(s.id), total: save.stationTotals[s.id] ?? 0,
    }));
  }
}

/** Corners of the box her figure fills standing at `at` (feet to the top of her hair). */
function girlBody(at: THREE.Vector3) {
  const out: THREE.Vector3[] = [];
  for (const y of [0, 1.25]) for (const dx of [-0.35, 0.35]) for (const dz of [-0.35, 0.35]) out.push(new THREE.Vector3(at.x + dx, y, at.z + dz));
  return out;
}

/** Shown, solid surfaces only (not sprites, particles, faded or see-through things). */
function solid(o: THREE.Object3D) {
  const m = o as THREE.Mesh;
  if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || o.userData.noOcclude) return false;
  for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false;
  const mats = Array.isArray(m.material) ? m.material : [m.material];
  return mats.some((x) => x.visible && x.opacity >= 0.5 && x.blending !== THREE.AdditiveBlending);
}

const angleTo = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
