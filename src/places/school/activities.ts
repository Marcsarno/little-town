// The four recess toys (docs/places/school.md 2): each is 20-30 s, one simple input, big feedback, no
// score that can be bad, and always a "Done". Swings (tap as she passes the bottom to go higher), the
// slide (one swipe down sends her whooshing), hopscotch (tap the squares in order; later visits count
// by 2s), kick at the goal (swipe to aim, five kicks, Jo is a kind keeper who dives late).
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { tween } from '../../core/tween';
import type { Fx } from '../../game/fx';
import { packEvent } from '../../game/clip-pack';
import type { Shot } from './camera';
import type { Person } from './people';
import { seatOf, standUp } from './people';
import type { RecessUi } from './recess-ui';
import type { Room } from './room';

export type ActId = 'swings' | 'slide' | 'hopscotch' | 'kick';
export const ACT_IDS: ActId[] = ['swings', 'slide', 'hopscotch', 'kick'];

export interface Box { x: number; y: number; w: number; h: number }

/** What an activity can use. */
export interface ActCtx {
  scene: THREE.Scene;
  room: Room;
  fx: Fx;
  ui: RecessUi;
  girl: Person;
  maya: Person;
  jo: Person;
  /** World -> column px (null if behind the camera). */
  project(p: THREE.Vector3): { x: number; y: number };
  /** The play rect (column px). */
  play(): Box;
  /** Recess visits before this one (hopscotch counts by 2s from the second). */
  visits: number;
  /** Send a friend somewhere (walks, then faces `face`); `then` when there. */
  friendTo(p: Person, x: number, z: number, face: THREE.Vector3 | null, then?: () => void): void;
  /** Let a friend go back to playing tag. */
  friendFree(p: Person): void;
}

export interface Activity {
  readonly id: ActId;
  t: number;
  /** Finished by playing (not by "Done"). */
  complete: boolean;
  /** Ready to be ended (complete, or waiting for "Done"). */
  over: boolean;
  /** She really played it (a slide down, a kick, a hop): counts for the end card even if she was done quickly. */
  played?(): boolean;
  /** 0..1 how far along (for the test hook). */
  progress: number;
  start(): void;
  update(dt: number): void;
  tap(x: number, y: number): void;
  swipe(dx: number, dy: number): void;
  again(): void;
  /** Can "Again!" show now? */
  canAgain(): boolean;
  /** Put everything back; she stands at the activity's stand spot. */
  stop(): void;
  shot(): Shot;
  /** Active targets (column px) for the tests. */
  cues(): Record<string, Box>;
  /** Where a hint hand should point if she does nothing (column px), or null. */
  hint(): { at: { x: number; y: number }; kind: 'tap' | 'swipe'; dir: { x: number; y: number } } | null;
  /** Wrap up soon (the bell): end after the current move. */
  wrapUp(): void;
  info(): Record<string, unknown>;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const girlPos = (g: Person) => g.actor.object.getWorldPosition(new THREE.Vector3());
/** Her head and feet (and a little around) for a camera shot. */
export function girlPoints(g: Person) {
  const p = girlPos(g);
  const h = g.height;
  return [V(p.x - 0.3, 0, p.z), V(p.x + 0.3, 0, p.z), V(p.x, h + 0.1, p.z)];
}

function boxOf(ctx: ActCtx, pts: THREE.Vector3[], min = 0): Box {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of pts) {
    const s = ctx.project(q);
    x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
  }
  let w = x1 - x0, h = y1 - y0;
  if (w < min) { x0 -= (min - w) / 2; w = min; }
  if (h < min) { y0 -= (min - h) / 2; h = min; }
  return { x: x0, y: y0, w, h };
}

/** A person walks a list of points (no colliders: scripted), then resolves. */
async function walk(p: Person, pts: [number, number][], speed = 2.2) {
  for (const [x, z] of pts) await p.actor.moveTo(x, z, speed, null);
}

/** Stand her on the ground at (x, z) facing yaw, back in the scene's root (not on a swing). */
function ground(ctx: ActCtx, p: Person, x: number, z: number, yaw: number) {
  ctx.scene.add(p.actor.object);
  p.actor.object.rotation.set(0, yaw, 0);
  p.actor.object.position.set(x, 0, z);
  p.actor.yaw = yaw;
  standUp(p);
}

// ======================================================================= swings
const G = 9.8;

export class Swings implements Activity {
  readonly id = 'swings' as const;
  t = 0;
  complete = false;
  over = false;
  progress = 0;
  private seated = false;
  private maySeated = false;
  private amp = 0.12;
  private phase = 0;
  private phase2 = 1.2;
  private w: number;
  private L: number;
  private lastCos = 1;
  wheees = 0;
  maxAmp = 0;
  pushes = 0;
  goodPushes = 0;
  private ending = false;
  constructor(private ctx: ActCtx) {
    const s = ctx.room.layout.swings[0];
    this.L = Math.max(0.6, s.pivot[1] - s.seat);
    this.w = Math.sqrt(G / this.L);
  }

  private sw(i: number) {
    return this.ctx.room.layout.swings[i];
  }

  start() {
    const c = this.ctx, s0 = this.sw(0), s1 = this.sw(1);
    const g = c.girl;
    void walk(g, [[s0.pivot[0], s0.pivot[2] + 0.4]], 2.0).then(() => {
      if (this.ending) return;
      this.sitOn(g, 0, 'swing_sit');
      this.seated = true;
      c.ui.say('Tap when you swing low!', c.project(V(s0.pivot[0], 2.0, s0.pivot[2])).x, c.project(V(s0.pivot[0], 2.0, s0.pivot[2])).y, 2.6);
    });
    c.friendTo(c.maya, s1.pivot[0], s1.pivot[2] + 0.4, null, () => {
      if (this.ending) return;
      this.sitOn(c.maya, 1, 'swing_sit');
      this.maySeated = true;
    });
    c.friendTo(c.jo, s0.pivot[0] - 1.6, s0.pivot[2] + 1.1, V(s0.pivot[0], 0, s0.pivot[2]));
  }

  private sitOn(p: Person, i: number, clip: string) {
    const node = this.ctx.room.swings[i];
    const s = this.sw(i);
    node.add(p.actor.object);
    p.seatTop = s.seat;
    const c = p.actor.has(clip) ? clip : 'sit';
    p.actor.object.position.set(0, s.seat - s.pivot[1] - seatOf(p, c), 0);
    p.actor.object.rotation.set(0, 0, 0);
    p.actor.yaw = 0;
    p.actor.rest = c;
    p.actor.play(c, 1, 0.2);
  }

  update(dt: number) {
    const c = this.ctx;
    if (this.seated) this.t += dt;
    const [n0, n1] = c.room.swings;
    if (this.seated) {
      this.phase += this.w * dt;
      this.amp = Math.max(0.1, this.amp * Math.exp(-0.035 * dt));
      this.maxAmp = Math.max(this.maxAmp, this.amp);
      n0.rotation.x = this.amp * Math.sin(this.phase);
      const cs = Math.cos(this.phase);
      if (Math.sign(cs) !== Math.sign(this.lastCos)) {
        // the top of an arc
        if (this.amp > 0.5) {
          this.wheees++;
          audio.whee();
          const p = girlPos(c.girl).add(V(0, c.girl.height * 0.8, 0));
          c.fx.burst(p, 0xfff59d, 14);
          const s = c.project(p);
          c.ui.popWord(this.wheees % 3 === 1 ? 'Wheee!' : this.wheees % 3 === 2 ? 'So high!' : 'Wheee!', s.x, s.y - 30, 'good');
        }
      }
      this.lastCos = cs;
      // the ring closes on the next pass through the bottom (sin = 0)
      const half = Math.PI;
      const into = ((this.phase % half) + half) % half;
      c.ui.setBeat(into / half);
    }
    if (this.maySeated) {
      this.phase2 += this.w * dt;
      n1.rotation.x = 0.42 * Math.sin(this.phase2);
    }
    this.progress = Math.min(1, this.t / 25);
    if (this.t > 25 && !this.ending) this.wrapUp();
  }

  tap() {
    if (!this.seated || this.ending) return;
    const half = Math.PI;
    const into = ((this.phase % half) + half) % half;
    const off = Math.min(into, half - into) / this.w;   // seconds from the bottom
    const good = off < 0.3;
    this.pushes++;
    if (good) this.goodPushes++;
    this.amp = Math.min(1.0, this.amp + (good ? 0.14 : 0.05));
    this.ctx.ui.beatHit(good);
    audio.whoosh(good ? 1.2 : 0.8);
    if (good && this.goodPushes % 2 === 1) {
      const s = this.ctx.project(girlPos(this.ctx.girl).add(V(0, 1.4, 0)));
      this.ctx.ui.popWord('Higher!', s.x, s.y);
    }
  }

  swipe() { this.tap(); }
  again() {}
  canAgain() { return false; }

  wrapUp() {
    if (this.ending) return;
    this.ending = true;
    this.complete = this.t > 20;
    this.ctx.ui.setBeat(null);
    // slow down, then hop off
    const a0 = this.amp;
    void tween(1.2, (k) => { this.amp = a0 * (1 - k) + 0.02 * k; }).then(() => { this.over = true; });
  }

  stop() {
    const c = this.ctx;
    c.ui.setBeat(null);
    const s0 = this.sw(0), s1 = this.sw(1);
    c.room.swings[0].rotation.x = 0;
    c.room.swings[1].rotation.x = 0;
    this.seated = this.maySeated = false;
    c.girl.actor.stop();
    ground(c, c.girl, s0.pivot[0], s0.pivot[2] + 0.55, 0);
    if (c.maya.actor.object.parent === c.room.swings[1]) ground(c, c.maya, s1.pivot[0], s1.pivot[2] + 0.55, 0);
    c.friendFree(c.maya);
    c.friendFree(c.jo);
  }

  shot(): Shot {
    const c = this.ctx, s0 = this.sw(0), s1 = this.sw(1);
    const x0 = Math.min(s0.pivot[0], s1.pivot[0]) - 0.75, x1 = Math.max(s0.pivot[0], s1.pivot[0]) + 0.75, z = s0.pivot[2], top = s0.pivot[1];
    const L = this.L, a = 1.0;
    const pts = [V(x0, 0, z - 0.7), V(x1, 0, z + 0.7), V(x0, top + 0.15, z), V(x1, top + 0.15, z),
      V(s0.pivot[0], top - L * Math.cos(a) + c.girl.height * 0.75, z - L * Math.sin(a)), V(s0.pivot[0], top - L * Math.cos(a), z + L * Math.sin(a) + 0.3)];
    return { points: [...pts, ...girlPoints(c.girl)], pitch: 40, girl: girlPos(c.girl), girlH: c.girl.height };
  }

  cues(): Record<string, Box> {
    const b = this.ctx.ui.boxes();
    return b.beat ? { beat: b.beat, area: this.ctx.play() } : {};
  }

  hint() {
    if (!this.seated || this.ending) return null;
    const b = this.ctx.ui.boxes().beat;
    return b ? { at: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, kind: 'tap' as const, dir: { x: 0, y: -1 } } : null;
  }

  info() {
    const into = ((this.phase % Math.PI) + Math.PI) % Math.PI;
    return { seated: this.seated, ring: +(into / Math.PI).toFixed(3), maxAmp: +this.maxAmp.toFixed(3), amp: +this.amp.toFixed(3), wheees: this.wheees, pushes: this.pushes, good: this.goodPushes, mayaOnSwing: this.maySeated };
  }
}

// ======================================================================= slide
export class Slide implements Activity {
  readonly id = 'slide' as const;
  t = 0;
  complete = false;
  over = false;
  progress = 0;
  state: 'climb' | 'top' | 'slide' | 'bottom' = 'climb';
  rides = 0;
  played() { return this.rides >= 1; }
  private s = 0;
  private v = 0;
  private len: number[] = [];
  private total = 0;
  private ending = false;
  private topT = 0;
  constructor(private ctx: ActCtx) {
    const P = ctx.room.layout.slidePath;
    this.len = [0];
    for (let i = 1; i < P.length; i++) this.len.push(this.len[i - 1] + V(...P[i]).distanceTo(V(...P[i - 1])));
    this.total = this.len[this.len.length - 1];
  }

  private at(s: number) {
    const P = this.ctx.room.layout.slidePath;
    let i = 1;
    while (i < P.length - 1 && this.len[i] < s) i++;
    const a = V(...P[i - 1]), b = V(...P[i]);
    const k = Math.max(0, Math.min(1, (s - this.len[i - 1]) / Math.max(1e-6, this.len[i] - this.len[i - 1])));
    return { p: a.clone().lerp(b, k), slope: Math.atan2(-(b.y - a.y), b.z - a.z) };
  }

  start() {
    const c = this.ctx, bot = c.room.spawn('slide_bottom');
    c.friendTo(c.maya, bot[0] + 1.4, bot[2] + 0.6, V(bot[0], 0, bot[2] - 0.8));
    c.friendTo(c.jo, bot[0] - 1.5, bot[2] + 0.9, V(bot[0], 0, bot[2] - 0.8));
    this.climb();
  }

  private climb() {
    const c = this.ctx, g = c.girl, top = c.room.spawn('slide_top'), bot = c.room.spawn('slide_bottom');
    this.state = 'climb';
    const side = top[0] - 0.75;
    const foot: [number, number] = [top[0], top[2] - 1.15];
    void walk(g, [[side, bot[2] - 0.3], [side, foot[1]], foot], 2.6).then(async () => {
      if (this.ending && this.rides > 0) { this.over = true; return; }
      g.actor.yaw = 0;
      const from = g.actor.object.position.clone();
      const to = V(top[0], top[1], top[2]);
      // up the ladder: her steps at the pace she really moves (her clip's own walk speed), no sliding feet
      const up = 0.8, walkSpeed = g.actor.clip('walk').speed ?? 1;
      g.actor.play('walk', Math.min(2, Math.max(0.6, from.distanceTo(to) / up / walkSpeed)));
      await tween(up, (k) => g.actor.object.position.lerpVectors(from, to, k));
      this.sit();
    });
  }

  private sit() {
    const g = this.ctx.girl;
    const a = this.at(0);
    this.s = 0;
    this.v = 0;
    g.actor.object.rotation.order = 'YXZ';
    g.actor.object.position.copy(a.p);
    g.actor.object.rotation.x = a.slope * 0.6;
    g.actor.yaw = 0;
    g.actor.rest = g.actor.has('slide_sit') ? 'slide_sit' : 'sit';
    g.actor.play(g.actor.rest, 1, 0.15);
    this.state = 'top';
    this.topT = 0;
    const s = this.ctx.project(a.p.clone().add(V(0, 1.2, 0)));
    this.ctx.ui.say(this.rides ? 'Again!' : 'Swipe down!', s.x, s.y, 1.8);
    // "Done" (or the bell) came while she climbed: she still gets her ride, by herself (she was stuck up here
    // waiting for a swipe before)
    if (this.ending) this.go();
  }

  private go() {
    if (this.state !== 'top') return;
    this.state = 'slide';
    this.v = 1.4;
    audio.whoosh(0.9);
  }

  update(dt: number) {
    const c = this.ctx, g = c.girl;
    this.t += dt;
    if (this.state === 'top') {
      this.topT += dt;
    } else if (this.state === 'slide') {
      const a = this.at(this.s);
      this.v = Math.min(4.2, this.v + (G * Math.sin(a.slope) * 0.75 - 0.6) * dt);
      this.v = Math.max(1.0, this.v);
      this.s += this.v * dt;
      const b = this.at(Math.min(this.s, this.total));
      g.actor.object.position.copy(b.p);
      g.actor.object.rotation.x = b.slope * 0.6;
      if (Math.random() < dt * 14) c.fx.burst(b.p.clone().add(V(0, 0.2, 0.1)), 0xbfe9ff, 2);
      if (this.s >= this.total) this.land();
    }
    this.progress = Math.min(1, this.rides / 2);
    if (this.t > 30 && !this.ending) this.wrapUp();
  }

  private land() {
    const c = this.ctx, g = c.girl, bot = c.room.spawn('slide_bottom');
    this.state = 'bottom';
    this.rides++;
    g.actor.object.rotation.x = 0;
    const end = g.actor.object.position.clone();
    standUp(g);
    g.actor.object.position.copy(end);
    void g.actor.playOnce('jump');
    void tween(0.5, (k) => {
      g.actor.object.position.set(end.x + (bot[0] - end.x) * k, end.y * (1 - k) + Math.sin(k * Math.PI) * 0.18, end.z + (bot[2] - end.z) * k);
    });
    audio.whee();
    c.fx.burst(V(bot[0], 0.4, bot[2]), 0xfff2a8, 24);
    const s = c.project(V(bot[0], 1.4, bot[2]));
    c.ui.popWord(this.rides === 1 ? 'Whoosh!' : this.rides === 2 ? 'Zoom!' : 'Whoosh!', s.x, s.y, 'gold');
    if (this.rides >= 2) this.complete = true;
    for (const f of [c.maya, c.jo]) if (f.actor.has('clap')) { f.actor.play('clap'); setTimeoutGame(f, 1.4); }
    if (this.ending) void tween(0.9, () => {}).then(() => { this.over = true; });
  }

  tap() { if (this.state === 'top' && this.topT > 0.25) this.go(); }
  swipe(_dx: number, dy: number) { if (this.state === 'top' && dy >= -10) this.go(); else if (this.state === 'top') this.go(); }
  again() { if (this.state === 'bottom' && !this.ending) this.climb(); }
  canAgain() { return this.state === 'bottom' && !this.ending; }

  wrapUp() {
    if (this.ending) return;
    this.ending = true;
    if (this.state === 'bottom') this.over = true;
    // at the top she still gets her ride
    if (this.state === 'top') this.go();
  }

  stop() {
    const c = this.ctx, bot = c.room.spawn('slide_bottom');
    c.girl.actor.stop();
    c.girl.actor.object.rotation.x = 0;
    ground(c, c.girl, bot[0], bot[2] + 0.2, 0);
    c.friendFree(c.maya);
    c.friendFree(c.jo);
  }

  shot(): Shot {
    const c = this.ctx, top = c.room.spawn('slide_top'), bot = c.room.spawn('slide_bottom');
    const pts = [V(top[0] - 0.9, 0, top[2] - 1.3), V(top[0] + 0.9, 0, top[2] - 1.3), V(top[0], top[1] + c.girl.height + 0.1, top[2]),
      V(bot[0] - 0.9, 0, bot[2] + 0.5), V(bot[0] + 0.9, 0, bot[2] + 0.5)];
    return { points: [...pts, ...girlPoints(c.girl)], pitch: 46, girl: girlPos(c.girl), girlH: c.girl.height };
  }

  cues(): Record<string, Box> {
    return this.state === 'top' ? { area: this.ctx.play() } : {};
  }

  hint() {
    if (this.state !== 'top') return null;
    const s = this.ctx.project(girlPos(this.ctx.girl));
    return { at: { x: s.x + 60, y: s.y - 30 }, kind: 'swipe' as const, dir: { x: 0, y: 1 } };
  }

  info() {
    return { state: this.state, rides: this.rides };
  }
}

/** After `s` seconds of game time a friend who was clapping goes back to idle. */
function setTimeoutGame(p: Person, s: number) {
  void tween(s, () => {}).then(() => { if (p.actor.current === 'clap') p.actor.play(p.actor.rest); });
}

// ======================================================================= hopscotch
const BADGE = 0.42, BADGE_Y = 1.38;
export class Hopscotch implements Activity {
  readonly id = 'hopscotch' as const;
  t = 0;
  complete = false;
  over = false;
  progress = 0;
  /** Squares tapped right so far (0..10). */
  next = 0;
  played() { return this.next >= 1; }
  /** Where she stands (0 = before square 1). */
  private on = 0;
  private jumping = false;
  private by2: boolean;
  private marks: THREE.Object3D[] = [];
  private ring: THREE.Mesh;
  private wiggle = 0;
  wrong = 0;
  private ending = false;
  private group = new THREE.Group();
  /** A number badge floating over the next square (above her head, so her body never hides it). */
  private badge: THREE.Sprite;
  private badgeCanvas = document.createElement('canvas');
  private stem: THREE.Mesh;
  constructor(private ctx: ActCtx) {
    this.by2 = ctx.visits > 0;
    this.badgeCanvas.width = this.badgeCanvas.height = 128;
    const bt = new THREE.CanvasTexture(this.badgeCanvas);
    bt.colorSpace = THREE.SRGBColorSpace;
    this.badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: bt, toneMapped: false, depthTest: false }));
    this.badge.scale.setScalar(BADGE);
    this.badge.renderOrder = 10;
    this.group.add(this.badge);
    // a thin stem from the square up to the badge, so it is clear which square it means
    this.stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffd23f, toneMapped: false }));
    this.group.add(this.stem);
    const ringM = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, toneMapped: false });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 32).rotateX(Math.PI / 2), ringM);
    this.group.add(this.ring);
    if (this.by2) {
      ctx.room.layout.hopscotch.forEach(([x, z], i) => {
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const g = c.getContext('2d')!;
        g.fillStyle = '#fffdf6';
        g.beginPath();
        g.arc(64, 64, 60, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 8;
        g.strokeStyle = '#46b3d0';
        g.stroke();
        g.fillStyle = '#2c5f8a';
        g.font = 'bold 66px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String((i + 1) * 2), 64, 70);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }));
        m.position.set(x, 0.012, z);
        this.marks.push(m);
        this.group.add(m);
      });
    }
  }

  private sq(i: number) {
    const [x, z] = this.ctx.room.layout.hopscotch[i];
    return V(x, 0, z);
  }

  label(i: number) {
    return this.by2 ? (i + 1) * 2 : i + 1;
  }

  start() {
    const c = this.ctx, g = c.girl, s1 = this.sq(0);
    c.scene.add(this.group);
    this.placeRing();
    void walk(g, [[s1.x, s1.z + 0.55]], 2.0).then(() => {
      g.actor.yaw = Math.PI;
      const s = c.project(V(s1.x, 1.5, s1.z + 0.55));
      c.ui.say(this.by2 ? 'Count by 2s!' : 'Tap 1 to 10!', s.x, s.y, 2.2);
    });
    c.friendTo(c.maya, s1.x + 1.2, s1.z - 0.6, V(s1.x, 0, s1.z - 1.5));
    c.friendTo(c.jo, s1.x - 1.2, s1.z - 1.8, V(s1.x, 0, s1.z - 1.5));
  }

  private placeRing() {
    if (this.next >= 10) { this.ring.visible = false; this.badge.visible = false; this.stem.visible = false; return; }
    const p = this.sq(this.next);
    this.ring.position.set(p.x, 0.02, p.z);
    this.badge.position.set(p.x, BADGE_Y, p.z);
    this.stem.position.set(p.x, 0, p.z);
    this.stem.scale.y = BADGE_Y - BADGE / 2;
    const g = this.badgeCanvas.getContext('2d')!;
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.arc(64, 64, 58, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.fillStyle = '#5b2a48';
    g.font = `bold ${this.label(this.next) >= 10 ? 62 : 74}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(this.label(this.next)), 64, 70);
    (this.badge.material.map as THREE.Texture).needsUpdate = true;
  }

  /** The badge's on-screen box (min px). */
  private badgeBox(min = 0): Box {
    const p = this.badge.position;
    return boxOf(this.ctx, [V(p.x, p.y - BADGE / 2, p.z), V(p.x, p.y + BADGE / 2, p.z), V(p.x - BADGE / 2, p.y, p.z), V(p.x + BADGE / 2, p.y, p.z)], min);
  }

  /** Projected box of square i (min 64 px: the active target a finger must hit). */
  squareBox(i: number, min = 0): Box {
    const p = this.sq(i), h = 0.225;
    return boxOf(this.ctx, [V(p.x - h, 0, p.z - h), V(p.x + h, 0, p.z - h), V(p.x - h, 0, p.z + h), V(p.x + h, 0, p.z + h)], min);
  }

  update(dt: number) {
    const c = this.ctx, g = c.girl;
    this.t += dt;
    this.wiggle = Math.max(0, this.wiggle - dt);
    const pulse = 1 + 0.12 * Math.sin(this.t * 6) + (this.wiggle > 0 ? 0.25 * Math.sin(this.wiggle * 40) : 0);
    this.ring.scale.setScalar(pulse);
    this.badge.scale.setScalar(BADGE * (1 + (pulse - 1) * 0.6));
    this.badge.position.y = BADGE_Y + 0.04 * Math.sin(this.t * 4);
    if (!this.jumping && this.on < this.next && !g.actor.moving) {
      // jump to the next square she tapped
      this.jumping = true;
      const from = g.actor.object.position.clone();
      const to = this.sq(this.on);
      g.actor.yaw = Math.PI;
      const take = packEvent('jump', 'takeoff') ?? 0.36, land = packEvent('jump', 'land') ?? 0.62;
      void g.actor.playOnce('jump');
      void tween(take, () => {}).then(() => tween(land - take, (k) => {
        g.actor.object.position.set(from.x + (to.x - from.x) * k, g.actor.has('jump') ? 0 : Math.sin(k * Math.PI) * 0.25, from.z + (to.z - from.z) * k);
      })).then(() => {
        this.on++;
        audio.boing(0.4);
        c.fx.burst(to.clone().add(V(0, 0.1, 0)), 0xfff2a8, 6);
        return tween(Math.max(0.05, 0.9 - land), () => {});
      }).then(() => {
        this.jumping = false;
        if (this.on >= 10 && !this.complete) this.finish();
      });
    }
    this.progress = this.next / 10;
    if (this.t > 40 && !this.ending) this.wrapUp();
  }

  private finish() {
    const c = this.ctx, g = c.girl;
    this.complete = true;
    void g.actor.playOnce('cheer');
    audio.jingle();
    c.fx.confettiAt(girlPos(g).add(V(0, 1, 0)), 90);
    const s = c.project(girlPos(g).add(V(0, 1.5, 0)));
    c.ui.popWord(this.by2 ? '2, 4, 6... 20!' : 'You did it!', s.x, s.y, 'gold');
    for (const f of [c.maya, c.jo]) if (f.actor.has('clap')) { f.actor.play('clap'); setTimeoutGame(f, 1.6); }
    void tween(1.8, () => {}).then(() => { this.over = true; });
  }

  tap(x: number, y: number) {
    if (this.next >= 10 || this.ending) return;
    const inside = (b: Box) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    // the badge over the square, or the square itself
    if (inside(this.badgeBox(64)) || inside(this.squareBox(this.next, 56))) return this.right();
    // another square (or the ground): the right square wiggles, nothing is lost
    this.wrong++;
    this.wiggle = 0.45;
    audio.pop(0.7, 0.15);
  }

  private right() {
    const c = this.ctx;
    const i = this.next;
    this.next++;
    audio.note(Math.min(7, Math.floor(i * 0.8)));
    const p = c.project(this.sq(i).add(V(0, 0.3, 0)));
    c.ui.popWord(String(this.label(i)), p.x, p.y - 40, 'good');
    this.placeRing();
  }

  swipe() {}
  again() {}
  canAgain() { return false; }
  wrapUp() {
    if (this.ending) return;
    this.ending = true;
    if (!this.complete) this.over = true;
  }

  stop() {
    const c = this.ctx;
    this.group.removeFromParent();
    for (const m of this.marks) {
      const mm = (m as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mm.map?.dispose();
      mm.dispose();
      (m as THREE.Mesh).geometry.dispose();
    }
    this.ring.geometry.dispose();
    this.badge.material.map?.dispose();
    this.badge.material.dispose();
    this.stem.geometry.dispose();
    (this.stem.material as THREE.Material).dispose();
    (this.ring.material as THREE.Material).dispose();
    c.girl.actor.stop();
    const p = c.girl.actor.object.position;
    ground(c, c.girl, p.x + 0.6, p.z, Math.PI);
    c.friendFree(c.maya);
    c.friendFree(c.jo);
  }

  shot(): Shot {
    const c = this.ctx, H = c.room.layout.hopscotch;
    const pts: THREE.Vector3[] = [];
    // the squares around where she is and the next one, and the next one's badge with room for a
    // finger (the whole course does not fit with her 90 px+ tall, so the camera moves along with her)
    const n = Math.min(9, this.next), lo = Math.max(0, Math.min(n, this.on < 0 ? 0 : this.on) - 2), hi = Math.min(9, Math.max(n + 2, lo + 5));
    for (let i = lo; i <= hi; i++) { const [x, z] = H[i]; pts.push(V(x - 0.3, 0, z - 0.25), V(x + 0.3, 0, z + 0.25)); }
    const s1 = this.sq(0), sn = this.sq(n);
    if (lo === 0) pts.push(V(s1.x, 0, s1.z + 0.75));
    pts.push(V(sn.x, BADGE_Y + BADGE / 2 + 0.3, sn.z), V(sn.x, BADGE_Y - BADGE / 2 - 0.2, sn.z));
    // steeper than the rest of the yard: the squares ahead of her would otherwise stand behind her head and shoulders
    return { points: [...pts, ...girlPoints(c.girl)], pitch: 64, girl: girlPos(c.girl), girlH: c.girl.height, minGirl: 112 };
  }

  cues(): Record<string, Box> {
    if (this.next >= 10) return {};
    return { next: this.badgeBox(64), badge: this.badgeBox(), square: this.squareBox(this.next) };
  }

  hint() {
    if (this.next >= 10) return null;
    const b = this.badgeBox(64);
    return { at: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, kind: 'tap' as const, dir: { x: 0, y: -1 } };
  }

  info() {
    return { next: this.next, on: this.on, by2: this.by2, wrong: this.wrong, label: this.next < 10 ? this.label(this.next) : null };
  }
}

// ======================================================================= kick
export class Kick implements Activity {
  readonly id = 'kick' as const;
  t = 0;
  complete = false;
  over = false;
  progress = 0;
  kicks = 0;
  played() { return this.kicks >= 1; }
  goals = 0;
  private busy = false;
  private ready = false;
  private ending = false;
  private ball: THREE.Object3D;
  private ballHome: THREE.Vector3;
  private ownBall: THREE.Mesh | null = null;
  constructor(private ctx: ActCtx) {
    const k = ctx.room.spawn('kick_spot');
    if (ctx.room.ball) this.ball = ctx.room.ball;
    else {
      this.ownBall = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12).translate(0, 0.11, 0), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      this.ownBall.castShadow = true;
      this.ownBall.position.set(k[0] + 0.35, 0, k[2]);
      ctx.scene.add(this.ownBall);
      this.ball = this.ownBall;
    }
    this.ballHome = this.ball.position.clone();
  }

  private get spot() {
    const k = this.ctx.room.spawn('kick_spot');
    return V(k[0], 0, k[2]);
  }
  /** The goal mouth: x of the line, the half width. */
  private get mouth() {
    return { x: this.spot.x + 1.75, half: 0.7 };
  }

  start() {
    const c = this.ctx, g = c.girl, s = this.spot, m = this.mouth;
    void walk(g, [[s.x - 0.2, s.z]], 2.0).then(() => {
      g.actor.yaw = Math.PI / 2;
      this.ready = true;
      const q = c.project(V(s.x, 1.5, s.z));
      c.ui.say('Swipe to kick!', q.x, q.y, 2.2);
    });
    c.friendTo(c.jo, m.x - 0.25, 0, V(s.x, 0, s.z));
    c.friendTo(c.maya, s.x + 0.5, s.z - 1.35, V(m.x, 0, 0));   // to the side, behind the kick line: never in front of her
  }

  update(dt: number) {
    this.t += dt;
    this.progress = this.kicks / 5;
    if (this.t > 35 && !this.ending) this.wrapUp();
  }

  swipe(dx: number, dy: number) {
    if (!this.ready || this.busy || this.ending || this.kicks >= 5) return;
    const len = Math.max(1, Math.hypot(dx, dy));
    // screen down = south (+z): a swipe up aims at the far corner, down at the near one
    const aim = Math.max(-1, Math.min(1, (dy / len) * 1.3)) * 0.55;
    void this.kick(aim);
  }

  tap() {
    if (!this.ready || this.busy || this.ending || this.kicks >= 5) return;
    void this.kick((Math.random() - 0.5) * 0.6);
  }

  private async kick(aimZ: number) {
    const c = this.ctx, g = c.girl, jo = c.jo, m = this.mouth;
    this.busy = true;
    this.kicks++;
    g.actor.yaw = Math.PI / 2;
    void g.actor.playOnce('kick_ball');
    const contact = g.actor.has('kick_ball') ? packEvent('kick_ball', 'contact') ?? 0.56 : 0.2;
    await tween(contact, () => {});
    audio.boing(0.8);
    const from = this.ball.position.clone();
    const to = V(m.x + 0.35, 0.18 + Math.random() * 0.3, aimZ);
    // Jo dives late, to the side the ball goes, and just misses
    const joFrom = jo.actor.object.position.clone();
    const side = Math.sign(aimZ || 0.01);
    void tween(0.18, () => {}).then(() => {
      if (jo.actor.has('catch')) void jo.actor.playOnce('catch');
      return tween(0.4, (k) => {
        jo.actor.object.position.z = joFrom.z + side * Math.min(0.45, Math.abs(aimZ) * 0.55 + 0.15) * k;
        jo.actor.object.rotation.z = -side * 0.35 * Math.sin(k * Math.PI);
      });
    });
    await tween(0.55, (k) => {
      this.ball.position.set(from.x + (to.x - from.x) * k, Math.sin(k * Math.PI) * 0.35 + to.y * k, from.z + (to.z - from.z) * k);
      this.ball.rotation.z -= 0.35;
    });
    this.goals++;
    audio.jingle();
    c.fx.confettiAt(to.clone().add(V(0, 0.4, 0)), 60);
    const s = c.project(to.clone().add(V(-0.4, 1.2, 0)));
    c.ui.popWord(this.goals === 5 ? 'Five goals!' : 'GOAL!', s.x, s.y, 'gold');
    void tween(0.4, (k) => { this.ball.position.y = to.y * (1 - k); });
    if (jo.actor.has('cheer')) void jo.actor.playOnce('cheer');
    if (c.maya.actor.has('clap')) { c.maya.actor.play('clap'); setTimeoutGame(c.maya, 1.2); }
    await tween(0.9, () => {});
    // the ball rolls back to its spot, Jo steps back to the middle
    const back = this.ball.position.clone();
    const jz = jo.actor.object.position.z;
    await tween(0.6, (k) => {
      this.ball.position.lerpVectors(back, this.ballHome, k);
      this.ball.rotation.z += 0.3;
      jo.actor.object.position.z = jz * (1 - k) + joFrom.z * k;
    });
    jo.actor.object.rotation.z = 0;
    this.busy = false;
    if (this.kicks >= 5) {
      this.complete = true;
      void g.actor.playOnce('cheer');
      await tween(1.2, () => {});
      this.over = true;
    } else if (this.ending) this.over = true;
  }

  again() {}
  canAgain() { return false; }
  wrapUp() {
    if (this.ending) return;
    this.ending = true;
    if (!this.busy) this.over = true;
  }

  stop() {
    const c = this.ctx;
    this.ball.position.copy(this.ballHome);
    c.jo.actor.object.rotation.z = 0;
    this.ownBall?.removeFromParent();
    c.girl.actor.stop();
    const p = c.girl.actor.object.position;
    ground(c, c.girl, p.x - 0.3, p.z, -Math.PI / 2);
    c.friendFree(c.maya);
    c.friendFree(c.jo);
  }

  shot(): Shot {
    const c = this.ctx, s = this.spot, m = this.mouth;
    const pts = [V(s.x - 0.45, 0, s.z - 0.9), V(m.x + 0.55, 0, s.z + 0.9), V(m.x + 0.4, 1.0, -m.half - 0.1), V(m.x + 0.4, 1.0, m.half + 0.1), V(s.x - 0.3, c.girl.height + 0.1, s.z)];
    return { points: [...pts, ...girlPoints(c.girl)], pitch: 36, girl: girlPos(c.girl), girlH: c.girl.height };
  }

  cues(): Record<string, Box> {
    return this.ready && !this.busy && this.kicks < 5 ? { area: this.ctx.play() } : {};
  }

  hint() {
    if (!this.ready || this.busy) return null;
    const s = this.ctx.project(this.ball.position.clone().add(V(0, 0.2, 0)));
    return { at: { x: s.x - 40, y: s.y + 30 }, kind: 'swipe' as const, dir: { x: 1, y: 0 } };
  }

  info() {
    return { kicks: this.kicks, goals: this.goals, busy: this.busy, ready: this.ready };
  }
}
