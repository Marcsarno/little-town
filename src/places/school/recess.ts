// Recess on the playground (docs/places/school.md 2): about two minutes of free play. She walks with
// the joystick; Maya and Jo play tag around the painted circle and stop to wave when she comes near;
// each toy shows the big action button when she is close; after a toy a friend runs over for a high
// five. The clock (or "Back to class") ends it with the bell. Nothing can be failed or lost.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { damp, tween } from '../../core/tween';
import type { Input } from '../../core/input';
import type { Stage } from '../../core/stage';
import { World } from '../../game/collision';
import type { Fx } from '../../game/fx';
import { packEvent, packFit } from '../../game/clip-pack';
import { Player } from '../../game/player';
import { Shimmer } from '../../game/shimmer';
import { PlaceHint } from '../tennis/place-hint';
import type { Hud } from '../../ui/hud';
import { ACT_IDS, Hopscotch, Kick, Slide, Swings, girlPos, girlPoints, type ActCtx, type ActId, type Activity, type Box } from './activities';
import { PlayCamera, type Shot } from './camera';
import { standUp, type Person } from './people';
import type { RecessUi } from './recess-ui';
import type { Room } from './room';

export const RECESS_SECONDS = 120;
const LOOK: Record<ActId, { icon: string; label: string }> = {
  swings: { icon: '🌈', label: 'Go swing' },
  slide: { icon: '🛝', label: 'Go down slide' },
  hopscotch: { icon: '🔢', label: 'Play hopscotch' },
  kick: { icon: '⚽', label: 'Kick the ball' },
};
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAG_R = 2.3;
/** The establishing shot looks along the playground's long side (from the east) so the wide playground
 *  fills the tall screen instead of a strip in its middle third; the camera then swings round to the south. */
const WIDE_YAW = Math.PI / 2;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
/** The establishing shot at the start of recess (all four toys on screen), seconds. */
export const INTRO_SECONDS = 2.2;

interface Friend {
  p: Person;
  mode: 'tag' | 'goto' | 'stand' | 'greet' | 'five';
  ang: number;
  face: THREE.Vector3 | null;
  waved: boolean;
}

export interface RecessDeps {
  scene: THREE.Scene;
  room: Room;
  fx: Fx;
  ui: RecessUi;
  hud: Hud;
  input: Input;
  stage: Stage;
  girl: Person;
  maya: Person;
  jo: Person;
  visits: number;
  /** The bell rang (time is up or "Back to class"): the scene takes it from here. */
  onBell: () => void;
}

export class Recess {
  left = RECESS_SECONDS;
  played: ActId[] = [];
  act: Activity | null = null;
  phase: 'free' | 'activity' | 'five' | 'bell' = 'free';
  readonly cam = new PlayCamera();
  private world: World;
  private player: Player;
  private friends: Friend[];
  private ctx: ActCtx;
  private near: ActId | null = null;
  private idle = 0;
  private fiveBy = 0;
  private finger: { id: number; x: number; y: number; t: number; fired: boolean } | null = null;
  private hintOn = false;
  /** The toy whose sign the hint hand is on (null: not on a sign). */
  hintAt: ActId | null = null;
  private lastMarks: { id: ActId; x: number; y: number }[] = [];
  private actIdle = 0;
  /** She has touched the toy once (before that the hand shows at once, after that only when she waits). */
  private actProg = false;
  /** The big count at the top of the play rect (slide rides, hopscotch squares, kicks) and the sparkle. */
  private ph: PlaceHint;
  /** A soft sparkle on the toys she has not played yet (free play). */
  private shimmer: Shimmer;
  /** The Go button's hand: seconds she has stood by a toy without pressing it. */
  private nearT = 0;
  private snap = true;
  /** How far the camera is turned about the playground's middle (radians; WIDE_YAW at the start, then 0). */
  private yaw = 0;
  private hub = V(30, 0, 0);
  /** Seconds left of the establishing shot (the whole playground) at the start of recess. */
  intro = 0;
  /** Seconds since the establishing shot ended (the camera eases in gently at first). */
  private easeT = 0;
  /** Free play seconds, and whether she has moved yet (the first hint points at a sign). */
  private freeT = 0;
  private moved = false;
  /** Walking by herself to a toy (a sign was tapped); the joystick cancels it. */
  auto: { id: ActId; x: number; z: number; best: number; stuck: number } | null = null;
  /** Friends near enough that the camera keeps their heads in the play rect (with some hysteresis). */
  private framed = new Set<Person>();

  constructor(private d: RecessDeps) {
    const pr = d.room.layout.rooms.find((r) => r.id === 'playground')?.rect ?? [20, -7, 40, 7];
    const cols = d.room.layout.colliders.filter((c) => c.x > pr[0] - 1 && c.x < pr[2] + 1);
    this.world = new World(cols, [pr[0], pr[1], pr[2], pr[3]]);
    this.hub.set((pr[0] + pr[2]) / 2, 0, (pr[1] + pr[3]) / 2);
    this.player = new Player(d.girl.actor, this.world);
    this.ph = new PlaceHint(d.stage.container);
    this.shimmer = new Shimmer(d.scene);
    this.friends = [
      { p: d.maya, mode: 'tag', ang: 0, face: null, waved: false },
      { p: d.jo, mode: 'tag', ang: Math.PI * 0.85, face: null, waved: false },
    ];
    this.ctx = {
      scene: d.scene, room: d.room, fx: d.fx, ui: d.ui, girl: d.girl, maya: d.maya, jo: d.jo, visits: d.visits,
      project: (p) => this.project(p),
      play: () => d.stage.playRect(),
      friendTo: (p, x, z, face, then) => this.friendTo(p, x, z, face, then),
      friendFree: (p) => this.friendFree(p),
    };
  }

  get circle() {
    const j = this.d.room.spawn('jump_spot');
    return V(j[0], 0, j[2] + 1.2);
  }

  // ------------------------------------------------------------------ start / end
  start() {
    const d = this.d;
    const sp = d.room.spawn('playground_spawn');
    for (const p of [d.girl, d.maya, d.jo]) {
      d.scene.add(p.actor.object);
      p.actor.object.rotation.set(0, 0, 0);
      standUp(p);
    }
    this.player.place(sp[0], sp[2] - 0.3, sp[3]);
    const c = this.circle;
    this.friends.forEach((f, i) => {
      f.mode = 'tag';
      f.ang = i ? Math.PI * 0.85 : 0;
      f.p.actor.object.position.set(c.x + Math.cos(f.ang) * TAG_R, 0, c.z + Math.sin(f.ang) * TAG_R);
    });
    this.left = RECESS_SECONDS;
    this.phase = 'free';
    this.snap = true;
    this.yaw = WIDE_YAW;
    this.intro = INTRO_SECONDS + 0.35;   // + the fade in
    this.easeT = 0;
    this.freeT = 0;
    this.moved = false;
    this.auto = null;
    this.framed.clear();
    d.ui.setTop(this.left);
    d.hud.setCalm(true);
    d.input.capture = null;
    d.input.onTap = () => { this.idle = 0; };
  }

  /** Everything off (the scene goes back to the classroom). */
  stop() {
    const d = this.d;
    if (this.act) this.endAct(false);
    d.ui.setGo(null);
    d.ui.setHand(null);
    d.ui.hideAll();
    this.ph.tally(null);
    this.shimmer.keep('', new Set());
    d.hud.setCalm(false);
    if (d.input.capture === this.capture) d.input.capture = null;
    d.input.onTap = () => {};
    d.input.release();
    for (const f of this.friends) { f.p.actor.stop(); f.p.actor.object.rotation.set(0, 0, 0); }
    d.girl.actor.stop();
  }

  /** "Back to class" or the clock: ring the bell (an activity finishes its move first). */
  bell() {
    if (this.phase === 'bell') return;
    if (this.act && !this.act.over) { this.act.wrapUp(); this.left = Math.min(this.left, 0); return; }
    if (this.act) this.endAct(false);
    this.phase = 'bell';
    this.d.ui.setGo(null);
    this.d.ui.setHand(null);
    this.player.locked = true;
    this.d.girl.actor.locomote(0);
    ring();
    this.d.onBell();
  }

  // ------------------------------------------------------------------ activities
  /** The big button: start the toy she is standing at. */
  go() {
    if (this.phase === 'free' && this.near) this.begin(this.near);
  }

  /** Put her somewhere (default: the playground gate) and cut the camera there (test hook). */
  placeAt(x?: number, z?: number) {
    const sp = this.d.room.spawn('playground_spawn');
    this.player.place(x ?? sp[0], z ?? sp[2] - 0.3, sp[3]);
    this.auto = null;
    this.intro = 0;
    this.yaw = 0;
    this.snap = true;
  }

  /** A sign was tapped: she walks to that toy's start spot by herself (the joystick cancels it). */
  walkToToy(id: ActId) {
    if (this.phase !== 'free' || !ACT_IDS.includes(id)) return false;
    this.intro = 0;
    const t = this.startSpot(id);
    this.auto = { id, x: t.x, z: t.z, best: Infinity, stuck: 0 };
    this.moved = true;
    this.d.ui.setHand(null);
    this.hintOn = false;
    return true;
  }

  /** Where the walk to a toy ends (its button shows there). */
  startSpot(id: ActId) {
    if (id === 'hopscotch') {
      const h = this.d.room.layout.hopscotch;
      const z1 = Math.max(h[0][1], h[9][1]);
      return { x: h[0][0], z: z1 + 0.6 };
    }
    const s = this.spotOf(id);
    return { x: s.x, z: s.z };
  }

  /** The stick that walks her toward the auto-walk target (null: arrived, stuck or none). */
  private autoStick(dt: number): { x: number; y: number } | null {
    const a = this.auto;
    if (!a) return null;
    const p = girlPos(this.d.girl);
    const dx = a.x - p.x, dz = a.z - p.z, dd = Math.hypot(dx, dz);
    if (dd < 0.3) {
      // she tapped that toy's sign: it starts by itself when she gets there (no second button to find)
      this.auto = null;
      if (this.nearest() === a.id) queueMicrotask(() => { if (this.phase === 'free') this.begin(a.id); });
      return null;
    }
    if (dd < a.best - 0.05) { a.best = dd; a.stuck = 0; } else if ((a.stuck += dt) > 1.5) { this.auto = null; return null; }
    const push = dd > 1.2 ? 0.85 : Math.max(0.3, (dd / 1.2) * 0.85);
    return { x: (dx / dd) * push, y: (-dz / dd) * push };
  }

  begin(id: ActId) {
    if (this.phase !== 'free') return false;
    const d = this.d;
    this.phase = 'activity';
    this.auto = null;
    d.ui.setGo(null);
    d.ui.setHand(null);
    d.input.release();
    d.input.capture = this.capture;
    this.player.scripted = true;
    d.girl.actor.locomote(0);
    const a = id === 'swings' ? new Swings(this.ctx) : id === 'slide' ? new Slide(this.ctx) : id === 'hopscotch' ? new Hopscotch(this.ctx) : new Kick(this.ctx);
    this.act = a;
    this.actIdle = 0;
    this.actProg = false;
    a.start();
    audio.pop(1.1, 0.2);
    return true;
  }

  /** "Done" (or the activity is over): back to free play; a friend comes for a high five. */
  endAct(celebrate = true) {
    const a = this.act;
    if (!a) return;
    const d = this.d;
    a.stop();
    if (!this.played.includes(a.id) && (a.complete || a.t > 6 || a.played?.())) this.played.push(a.id);
    this.act = null;
    d.ui.setActs([]);
    d.ui.setBeat(null);
    d.ui.setHand(null);
    this.ph.tally(null);
    this.hintOn = false;
    if (d.input.capture === this.capture) d.input.capture = null;
    this.finger = null;
    this.player.scripted = false;
    this.player.locked = false;
    this.phase = 'free';
    this.near = null;
    if (celebrate && this.left > 0) this.highFive(this.played.length % 2 ? this.friends[0] : this.friends[1]);
    else if (this.left <= 0) this.bell();
  }

  private highFive(f: Friend) {
    const g = this.d.girl;
    this.phase = 'five';
    this.player.locked = true;
    this.fiveBy = 4;
    const gp = g.actor.object.position;
    const k = packFit(f.p.actor, 'high_five')?.k ?? 1;
    // she turns toward the camera side; the friend comes to stand in front of her
    const dir = V(gp.x < 30 ? 1 : -1, 0, 0.4).normalize();
    const spot = gp.clone().addScaledVector(dir, 0.76 * Math.max(0.9, k));
    f.mode = 'five';
    f.face = gp.clone();
    void f.p.actor.moveTo(spot.x, spot.z, 2.6, null).then(async () => {
      if (this.phase !== 'five') return;
      f.p.actor.yaw = Math.atan2(gp.x - spot.x, gp.z - spot.z);
      g.actor.yaw = Math.atan2(spot.x - gp.x, spot.z - gp.z);
      const clip = f.p.actor.has('high_five') && g.actor.has('high_five') ? 'high_five' : 'wave';
      void f.p.actor.playOnce(clip);
      void g.actor.playOnce(clip);
      await tween(packEvent('high_five', 'slap') ?? 0.58, () => {});
      if (this.phase !== 'five') return;   // the bell rang during the clap: no word over the end card
      audio.pop(1.4, 0.3);
      this.d.fx.burst(gp.clone().lerp(spot, 0.5).add(V(0, 1.15, 0)), 0xffe066, 22);
      const s = this.project(gp.clone().lerp(spot, 0.5).add(V(0, 1.4, 0)));
      this.d.ui.popWord('High five!', s.x, s.y, 'good');
      await tween(0.8, () => {});
      this.endFive();
    });
  }

  private endFive() {
    if (this.phase !== 'five') return;
    this.phase = 'free';
    this.player.locked = false;
    for (const f of this.friends) if (f.mode === 'five') this.friendFree(f.p);
    if (this.left <= 0) this.bell();
  }

  // ------------------------------------------------------------------ friends
  private friendOf(p: Person) {
    return this.friends.find((f) => f.p === p)!;
  }

  private friendTo(p: Person, x: number, z: number, face: THREE.Vector3 | null, then?: () => void) {
    const f = this.friendOf(p);
    f.mode = 'goto';
    f.face = face;
    p.actor.object.rotation.set(0, p.actor.yaw, 0);
    void p.actor.moveTo(x, z, 2.4, null).then(() => {
      if (f.mode !== 'goto') return;
      f.mode = 'stand';
      if (face) p.actor.yaw = Math.atan2(face.x - x, face.z - z);
      then?.();
    });
  }

  private friendFree(p: Person) {
    const f = this.friendOf(p);
    if (p.actor.object.parent !== this.d.scene) {
      const w = p.actor.object.getWorldPosition(new THREE.Vector3());
      this.d.scene.add(p.actor.object);
      p.actor.object.position.set(w.x, 0, w.z);
      p.actor.object.rotation.set(0, p.actor.yaw, 0);
      standUp(p);
    }
    if (p.seatTop !== null) standUp(p);
    const c = this.circle, pos = p.actor.object.position;
    f.ang = Math.atan2(pos.z - c.z, pos.x - c.x);
    f.mode = 'goto';
    f.face = null;
    void p.actor.moveTo(c.x + Math.cos(f.ang) * TAG_R, c.z + Math.sin(f.ang) * TAG_R, 2.4, null).then(() => {
      if (f.mode === 'goto') { f.mode = 'tag'; f.waved = false; }
    });
  }

  private updateFriends(dt: number) {
    const gp = girlPos(this.d.girl);
    const c = this.circle;
    for (const f of this.friends) {
      const a = f.p.actor, pos = a.object.position;
      if (f.mode === 'tag') {
        const speed = packFit(a, 'tag_run')?.speed ?? 1.3;
        f.ang += (speed / TAG_R) * dt;
        pos.set(c.x + Math.cos(f.ang) * TAG_R, 0, c.z + Math.sin(f.ang) * TAG_R);
        a.yaw = Math.atan2(-Math.sin(f.ang), Math.cos(f.ang));
        if (a.current !== 'tag_run' && !a.busy) a.play(a.has('tag_run') ? 'tag_run' : 'run', a.has('tag_run') ? 1 : Math.min(2, speed / (a.clip('run').speed ?? speed)));
        if (this.phase === 'free' && Math.hypot(gp.x - pos.x, gp.z - pos.z) < 2.0) {
          f.mode = 'greet';
          a.play('idle');
        }
      } else if (f.mode === 'greet') {
        a.faceToward(gp.x, gp.z, dt, 8);
        if (!f.waved) { f.waved = true; void a.playOnce('wave'); }
        if (Math.hypot(gp.x - pos.x, gp.z - pos.z) > 3.0 || this.phase !== 'free') { f.mode = 'tag'; f.waved = false; }
      } else if (f.mode === 'stand' && f.face) {
        a.faceToward(f.face.x, f.face.z, dt, 8);
      }
      a.update(dt);
    }
  }

  // ------------------------------------------------------------------ input during a toy
  private capture = {
    down: (id: number, x: number, y: number) => {
      if (this.finger) return;
      this.finger = { id, x, y, t: performance.now(), fired: false };
      this.actIdle = 0;
      this.actProg = true;
      this.d.ui.setHand(null);
      this.hintOn = false;
    },
    move: (id: number, x: number, y: number) => {
      const f = this.finger;
      if (!f || f.id !== id || f.fired) return;
      if (Math.hypot(x - f.x, y - f.y) > 50) {
        f.fired = true;
        this.act?.swipe(x - f.x, y - f.y);
      }
    },
    up: (id: number, x: number, y: number) => {
      const f = this.finger;
      if (!f || f.id !== id) return;
      this.finger = null;
      if (f.fired) return;
      const dist = Math.hypot(x - f.x, y - f.y);
      if (dist > 24) this.act?.swipe(x - f.x, y - f.y);
      else this.act?.tap(f.x, f.y);
    },
  };

  /** For the test hooks: a tap on the current cue, a swipe without a finger. */
  tapCue() {
    const a = this.act;
    if (!a) return false;
    const cues = a.cues();
    const b = cues.next ?? cues.beat ?? cues.area;
    if (!b) return false;
    a.tap(b.x + b.w / 2, b.y + b.h / 2);
    this.actIdle = 0;
    this.actProg = true;
    this.d.ui.setHand(null);
    this.hintOn = false;
    return true;
  }

  swipe(dx: number, dy: number) {
    this.actIdle = 0;
    this.actProg = true;
    this.d.ui.setHand(null);
    this.hintOn = false;
    this.act?.swipe(dx, dy);
  }

  /** The beat button was pressed (swings). */
  beat() {
    this.actIdle = 0;
    this.actProg = true;
    this.d.ui.setHand(null);
    this.act?.tap(0, 0);
  }

  /** The big count for the toy: slide rides of 2, hopscotch squares of 10, kicks of 5 (the swings: none). */
  private tallyFor(a: Activity) {
    const i = a.info() as { rides?: number; next?: number; kicks?: number };
    if (a.id === 'slide') this.ph.tally('🛝', Math.min(2, i.rides ?? 0), 2);
    else if (a.id === 'hopscotch') this.ph.tally('🔢', Math.min(10, i.next ?? 0), 10);
    else if (a.id === 'kick') this.ph.tally('⚽', Math.min(5, i.kicks ?? 0), 5);
    else this.ph.tally(null);
  }

  dispose() {
    this.ph.dispose();
    this.shimmer.dispose();
  }

  // ------------------------------------------------------------------ the toys' spots
  /** Where she stands to use a toy, and how near counts. */
  spotOf(id: ActId): { x: number; z: number; r: number } {
    const R = this.d.room;
    if (id === 'swings') {
      const s = R.layout.swings;
      return { x: (s[0].pivot[0] + s[1].pivot[0]) / 2, z: s[0].pivot[2] + 1.0, r: 1.7 };
    }
    if (id === 'slide') { const b = R.spawn('slide_bottom'); return { x: b[0], z: b[2] + 0.2, r: 1.6 }; }
    if (id === 'hopscotch') { const h = R.layout.hopscotch; return { x: h[0][0], z: (h[0][1] + h[9][1]) / 2, r: 2.0 }; }
    const k = R.spawn('kick_spot');
    return { x: k[0] - 0.2, z: k[2], r: 1.5 };
  }

  /** The equipment's box (world points) for the camera when she is near. */
  private gearPoints(id: ActId): THREE.Vector3[] {
    const R = this.d.room;
    if (id === 'swings') {
      const s = R.layout.swings, z = s[0].pivot[2], top = s[0].pivot[1];
      const x0 = Math.min(s[0].pivot[0], s[1].pivot[0]) - 0.75, x1 = Math.max(s[0].pivot[0], s[1].pivot[0]) + 0.75;
      return [V(x0, 0, z - 0.7), V(x1, 0, z + 0.7), V(x0, top + 0.15, z), V(x1, top + 0.15, z)];
    }
    if (id === 'slide') {
      const t = R.spawn('slide_top'), b = R.spawn('slide_bottom');
      return [V(t[0] - 0.5, 0, t[2] - 1.2), V(t[0] + 0.5, t[1] + 0.6, t[2]), V(b[0] - 0.5, 0, b[2] + 0.3), V(b[0] + 0.5, 0, b[2] + 0.3)];
    }
    if (id === 'hopscotch') {
      const h = R.layout.hopscotch;
      return [V(h[0][0] - 0.5, 0, h[0][1] + 0.3), V(h[9][0] + 0.5, 0, h[9][1] - 0.3)];
    }
    const k = R.spawn('kick_spot');
    return [V(k[0] - 0.3, 0, k[2] - 0.9), V(k[0] + 2.7, 1.1, k[2] + 0.9)];
  }

  private nearest(): ActId | null {
    const p = this.d.girl.actor.object.position;
    let best: ActId | null = null, bd = Infinity;
    for (const id of ACT_IDS) {
      const s = this.spotOf(id);
      let dd: number;
      if (id === 'hopscotch') {
        const h = this.d.room.layout.hopscotch;
        const zc = Math.max(Math.min(h[0][1], h[9][1]), Math.min(Math.max(h[0][1], h[9][1]), p.z));
        dd = Math.hypot(p.x - h[0][0], p.z - zc) - 0.8;
      } else dd = Math.hypot(p.x - s.x, p.z - s.z) - s.r;
      if (dd < 0 && dd < bd) { bd = dd; best = id; }
    }
    return best;
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    const d = this.d;
    // the clock waits while she is on a toy (its first 30 s), so a toy is never cut short
    const onToy = this.phase === 'activity' && !!this.act && this.act.t < 30;
    if (this.phase !== 'bell' && !onToy) {
      this.left -= dt;
      d.ui.setTop(this.left);
      if (this.left <= 0 && (this.phase === 'free')) this.bell();
    }
    if (this.phase === 'five') {
      this.fiveBy -= dt;
      if (this.fiveBy <= 0) this.endFive();
    }
    // her: the joystick, or the walk to a sign's toy (a push on the joystick cancels that walk)
    const pushed = Math.hypot(d.input.stick.x, d.input.stick.y) > 0.1;
    if (pushed) { this.moved = true; this.auto = null; this.intro = 0; }
    if (this.intro > 0) {
      this.intro -= dt;
      if (this.intro <= 0) { this.intro = 0; this.easeT = 0; }
    } else this.easeT += dt;
    let stick = { x: 0, y: 0 };
    if (this.phase === 'free' && this.intro <= 0) stick = this.autoStick(dt) ?? d.input.stick;
    this.player.update(dt, stick);
    // the toy
    const a = this.act;
    if (a) {
      a.update(dt);
      d.ui.setActs(a.canAgain() ? [{ id: 'again', label: 'Again!', icon: '🔁' }, { id: 'done', label: 'Done', icon: '✅' }] : [{ id: 'done', label: 'Done', icon: '✅' }]);
      this.actIdle += dt;
      // the hand on the exact thing: as soon as the toy is ready (until her first touch), then again
      // whenever she waits 3 s; it goes the moment she touches
      const h = a.hint();
      if (h && this.actIdle > (this.actProg ? 3 : 0.4)) {
        d.ui.setHand(h.at, h.kind, h.dir);
        this.hintOn = true;
      } else if (this.hintOn) { d.ui.setHand(null); this.hintOn = false; }
      this.tallyFor(a);
      if (a.over) this.endAct(true);
    }
    // free play: the nearest toy's button, a hint when she stands still
    if (this.phase === 'free') {
      const n = this.nearest();
      if (n !== this.near) {
        this.near = n;
        if (n) d.ui.setGo('pl_' + n, LOOK[n].icon, LOOK[n].label);
        else d.ui.setGo(null);
      }
      const moving = pushed || !!this.auto;
      this.idle = moving ? 0 : this.idle + dt;
      if (this.intro <= 0) this.freeT += dt;
      this.nearT = n && !moving ? this.nearT + dt : 0;
      // the first seconds (she has not moved yet), or standing still a while: a hand on a sign (or a toy)
      const early = !this.moved && this.freeT > 0.4 && this.freeT < 12;
      const go = n ? d.ui.boxes().go : null;
      if (go && this.nearT > 0.6 && this.phase === 'free') {
        // by a toy and not pressing its button: the hand on the button
        d.ui.setHand({ x: go.x + go.w * 0.3, y: go.y + go.h / 2 }, 'tap', { x: 0, y: -1 });
        this.hintOn = true;
        this.hintAt = null;
      } else if ((early || this.idle > 4) && !n && !this.auto && this.intro <= 0) {
        const todo = ACT_IDS.filter((id) => !this.played.includes(id));
        const gp = girlPos(d.girl);
        const pick = (todo.length ? todo : ACT_IDS).map((id) => ({ id, s: this.spotOf(id) }))
          .sort((x, y) => Math.hypot(x.s.x - gp.x, x.s.z - gp.z) - Math.hypot(y.s.x - gp.x, y.s.z - gp.z))[0];
        const sign = this.lastMarks.find((m) => m.id === pick.id);
        const pr = d.stage.playRect();
        const s = sign ?? this.project(V(pick.s.x, 0.6, pick.s.z));
        const at = { x: Math.max(40, Math.min(pr.w - 40, s.x)), y: Math.max(pr.y + 40, Math.min(pr.y + pr.h - 40, s.y + (sign ? 10 : 0))) };
        d.ui.setHand(at, 'tap', { x: 0, y: -1 });
        this.hintOn = true;
        this.hintAt = sign ? pick.id : null;
      } else if (this.hintOn) { d.ui.setHand(null); this.hintOn = false; this.hintAt = null; }
    }
    this.updateFriends(dt);
    // camera
    const st = d.stage;
    // the turn: fit the shot with the world turned the other way, then turn the camera back (same picture, any yaw)
    const want = this.intro > 0 ? WIDE_YAW : 0;
    this.yaw = this.snap ? want : this.yaw + (want - this.yaw) * damp(2.6, dt);
    if (Math.abs(this.yaw) < 0.004) this.yaw = 0;
    this.cam.update(dt, this.turned(this.shot(), -this.yaw), st.width, st.height, st.playRect(), this.snap, this.intro <= 0 && this.easeT < 1.2 ? 2.5 : 4);
    if (this.yaw) this.turnCamera(this.yaw);
    else if (this.intro <= 0) this.keepGirlOffEdges(64);
    this.snap = false;
    const marks = this.phase === 'free' && this.intro <= 0 ? this.marks() : [];
    this.lastMarks = marks;
    const on = new Set<string>();
    if (this.phase === 'free') for (const id of ACT_IDS) {
      if (this.played.includes(id)) continue;
      const sp = this.spotOf(id);
      on.add('toy:' + id);
      this.shimmer.set('toy:' + id, V(sp.x, 0.9, sp.z), { size: 3 });
    }
    this.shimmer.keep('', on);
    this.shimmer.update(dt, (st.height * st.ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(this.cam.camera.fov / 2))));
    d.ui.setMarks(marks);
    d.ui.update(dt);
  }

  private turnPoint(q: THREE.Vector3, a: number) {
    return q.clone().sub(this.hub).applyAxisAngle(Y_AXIS, a).add(this.hub);
  }

  /** A shot with its world points turned about the playground's middle by `a`. */
  private turned(s: Shot, a: number): Shot {
    if (!a) return s;
    return { ...s, points: s.points.map((q) => this.turnPoint(q, a)), girl: this.turnPoint(s.girl, a), keepTop: s.keepTop?.map((q) => this.turnPoint(q, a)) };
  }

  /** The camera's smoothing lags a walking girl (a long walk to the slide): she is never within `m` px of the left or
   *  right edge of the screen, so slide the camera sideways by what is missing. */
  private keepGirlOffEdges(m: number) {
    const cam = this.cam.camera, W = this.d.stage.width;
    for (let i = 0; i < 2; i++) {
      const b = this.girlBox();
      const dx = b.x < m ? m - b.x : b.x + b.w > W - m ? W - m - (b.x + b.w) : 0;
      if (!dx) return;
      const right = V(1, 0, 0).applyQuaternion(cam.quaternion), p = girlPos(this.d.girl);
      const a = this.project(p), c = this.project(p.clone().add(right));
      const ppm = Math.hypot(c.x - a.x, c.y - a.y) || 100;
      cam.position.addScaledVector(right, -dx / ppm);
      cam.updateMatrixWorld(true);
    }
  }

  /** Turn the camera about the playground's middle by `a`. */
  private turnCamera(a: number) {
    const cam = this.cam.camera;
    cam.position.copy(this.turnPoint(cam.position, a));
    cam.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, a));
    cam.updateMatrixWorld(true);
  }

  /** Toys off screen: a sign at the play rect's edge, on the line from the middle toward the toy. */
  private marks() {
    const pr = this.d.stage.playRect();
    const inset = 44;   // a 56 px sign (+ its arrow) stays inside the play rect
    const cx = pr.x + pr.w / 2, cy = pr.y + pr.h / 2;
    const out: { id: ActId; icon: string; x: number; y: number; ang: number; done: boolean }[] = [];
    for (const id of ACT_IDS) {
      const sp = this.spotOf(id);
      const q = this.project(V(sp.x, 0.5, sp.z));
      const v = V(sp.x, 0.5, sp.z).project(this.cam.camera);
      const behind = v.z > 1;
      if (!behind && q.x > pr.x + 10 && q.x < pr.x + pr.w - 10 && q.y > pr.y + 10 && q.y < pr.y + pr.h - 10) continue;
      let dx = q.x - cx, dy = q.y - cy;
      if (behind) { dx = -dx; dy = -dy; }
      const kx = Math.abs(dx) > 1e-3 ? (pr.w / 2 - inset) / Math.abs(dx) : Infinity;
      const ky = Math.abs(dy) > 1e-3 ? (pr.h / 2 - inset) / Math.abs(dy) : Infinity;
      const k = Math.min(kx, ky);
      out.push({ id, icon: LOOK[id].icon, x: cx + dx * k, y: cy + dy * k, ang: Math.atan2(dy, dx), done: this.played.includes(id) });
    }
    // signs never sit on each other (a finger must hit the one it wants): push apart along the edge
    const lo = { x: pr.x + inset, y: pr.y + inset }, hi = { x: pr.x + pr.w - inset, y: pr.y + pr.h - inset };
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
        const a = out[i], b = out[j];
        const gap = 72 - Math.hypot(a.x - b.x, a.y - b.y);
        if (gap <= 0) continue;
        const onSide = Math.abs(a.x - b.x) < Math.abs(a.y - b.y) || a.x <= lo.x + 1 || a.x >= hi.x - 1;
        if (onSide) { const sgn = a.y <= b.y ? 1 : -1; a.y -= (sgn * gap) / 2; b.y += (sgn * gap) / 2; }
        else { const sgn = a.x <= b.x ? 1 : -1; a.x -= (sgn * gap) / 2; b.x += (sgn * gap) / 2; }
      }
      for (const m of out) { m.x = Math.max(lo.x, Math.min(hi.x, m.x)); m.y = Math.max(lo.y, Math.min(hi.y, m.y)); }
    }
    // never on her: a sign over her slides sideways along the edge (to the toy's side), or up/down
    const gb = this.girlBox(), pad = 40;
    for (const m of out) {
      const over = () => m.x + pad > gb.x && m.x - pad < gb.x + gb.w && m.y + pad > gb.y && m.y - pad < gb.y + gb.h;
      if (!over()) continue;
      const left = Math.cos(m.ang) < 0;
      const nx = left ? gb.x - pad - 4 : gb.x + gb.w + pad + 4;
      if (nx >= lo.x && nx <= hi.x) m.x = nx;
      else m.y = Math.sin(m.ang) > 0 ? Math.min(hi.y, gb.y + gb.h + pad + 4) : Math.max(lo.y, gb.y - pad - 4);
    }
    return out;
  }

  private shot(): Shot {
    const g = this.d.girl;
    const st = this.d.stage;
    const f = st.height / (2 * Math.tan(THREE.MathUtils.degToRad(15)));
    const minDist = (g.height * Math.cos(THREE.MathUtils.degToRad(52)) * f) / 104;   // about 104 px tall in free play
    // at the slide she stands at the left end of the toy's box: keep some picture to her left (60 px+ from the edge)
    const slidePad = (sh: Shot): Shot => ({ ...sh, points: [...sh.points, V(girlPos(g).x - 0.85, 0, girlPos(g).z)] });
    if (this.act) return this.act.id === 'slide' ? slidePad(this.act.shot()) : this.act.shot();
    if (this.intro > 0) {
      // the opening shot: Arianna and her two friends, with the toy nearest the gate in the picture, close enough to
      // read the children (about 56 px tall or more); the other toys get their edge signs when the shot ends
      const gp = girlPos(g);
      const near = ACT_IDS.map((id) => ({ s: this.spotOf(id), d: Math.hypot(this.spotOf(id).x - gp.x, this.spotOf(id).z - gp.z) })).sort((a, b) => a.d - b.d)[0].s;
      const folks = this.friends.flatMap((f) => { const w = f.p.actor.object.position; return [V(w.x, f.p.height + 0.1, w.z), V(w.x, 0, w.z)]; });
      return { points: [V(near.x, 0, near.z), V(near.x, 1.0, near.z), ...folks, ...girlPoints(g)], pitch: 50, girl: gp, girlH: g.height, minGirl: 56 };
    }
    const fr = this.friendPoints();
    const keepTop = fr.filter((q) => q.y > 0.5);
    const pts = [...girlPoints(g), ...fr];
    const n = this.nearest();
    if (n) {
      const sh: Shot = { points: [...pts, ...this.gearPoints(n)], pitch: 52, girl: girlPos(g), girlH: g.height, minDist, keepTop, minGirl: 104 };
      return n === 'slide' ? slidePad(sh) : sh;
    }
    const p = girlPos(g);
    // some playground round her (more ahead than behind), so there is something to walk to
    return { points: [...pts, V(p.x - 2.2, 0, p.z - 3.2), V(p.x + 2.2, 0, p.z - 3.2), V(p.x, 0, p.z + 1.2)], pitch: 52, girl: p, girlH: g.height, minDist, spotY: 0.55, keepTop, minGirl: 104 };
  }

  /** Heads and feet of friends within a few metres (in at 5 m, out past 6.5 m): never under the top chips. */
  private friendPoints(): THREE.Vector3[] {
    const gp = girlPos(this.d.girl);
    const out: THREE.Vector3[] = [];
    for (const f of this.friends) {
      const w = f.p.actor.object.position;
      const dd = Math.hypot(w.x - gp.x, w.z - gp.z);
      if (dd < 5) this.framed.add(f.p);
      else if (dd > 6.5) this.framed.delete(f.p);
      if (this.framed.has(f.p)) out.push(V(w.x, f.p.height + 0.1, w.z), V(w.x, 0, w.z));
    }
    return out;
  }

  project(p: THREE.Vector3) {
    const v = p.clone().project(this.cam.camera);
    return { x: ((v.x + 1) / 2) * this.d.stage.width, y: ((1 - v.y) / 2) * this.d.stage.height };
  }

  /** Arianna's on-screen box (column px). */
  girlBox(): Box {
    const p = girlPos(this.d.girl);
    const pts = [V(p.x, 0, p.z), V(p.x, this.d.girl.height, p.z)];
    const s = pts.map((q) => this.project(q));
    const h = Math.abs(s[0].y - s[1].y);
    return { x: s[0].x - h * 0.2, y: Math.min(s[0].y, s[1].y), w: h * 0.4, h };
  }

  boxesOf(p: Person): Box {
    const w = p.actor.object.getWorldPosition(new THREE.Vector3());
    const a = this.project(V(w.x, 0, w.z)), b = this.project(V(w.x, p.height, w.z));
    const h = Math.abs(a.y - b.y);
    return { x: a.x - h * 0.2, y: Math.min(a.y, b.y), w: h * 0.4, h };
  }

  /** Every toy's on-screen box (column px) and its button state. */
  gearBoxes() {
    const out: Record<string, Box> = {};
    for (const id of ACT_IDS) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const q of this.gearPoints(id)) {
        const s = this.project(q);
        x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
      }
      out[id] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    return out;
  }

  get nearToy() {
    return this.near;
  }
}

/** The school bell: a bright double ring. */
export function ring() {
  for (let k = 0; k < 6; k++) {
    audio.tone({ freq: 1320, dur: 0.18, vol: 0.14, type: 'triangle', when: k * 0.16 });
    audio.tone({ freq: 2640, dur: 0.1, vol: 0.05, when: k * 0.16 + 0.02 });
  }
}
