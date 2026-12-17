// The five things to do in the park (park.ts runs them). Each is a 20-40 s toy with ONE input:
//   fetch  swipe to throw Baxter's ball; he runs, brings it back, hops and barks; as often as she likes
//   catch  Chris tosses the soft ball: tap when it comes (a very wide window; a miss rolls to her feet),
//          swipe to toss it back; the happy number counts the catches in a row
//   tag    Harper runs giggling in little arcs; steer to tag her; then Harper chases her (she always gets
//          her after a few seconds); round and round
//   ducks  tap to toss crumbs on the pond; the ducks paddle over, peck and quack
//   pet    Arianna kneels and pets Baxter: every tap is a pat and a puff of hearts
// Nothing can be failed; every touch does something; the "Done" button, walking away and "Car" end it.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import type { Actor } from '../../game/actor';
import { packEvent, packFit } from '../../game/clip-pack';
import type { P2, World } from '../../game/collision';
import type { Fx } from '../../game/fx';
import type { Player } from '../../game/player';
import { FETCH, HIDDEN, LEAVE, LINES, TAG, type FriendId, type ToyId } from './park-data';
import type { Park } from './park';
import { Lights } from './xmas-tree';

export interface ToyCtx {
  park: Park;
  her: Actor;
  player: Player;
  dog: Actor;
  world: World;
  scene: THREE.Scene;
  fx: Fx;
  spots: Park['spots'];
  items: Park['items'];
  /** A friend's actor once loaded and in (null otherwise). */
  friend(id: FriendId): Actor | null;
  /** The thing to do has this friend (no routine, no greetings). */
  hold(id: FriendId): void;
  /** Back to the routine (walks home first). */
  release(id: FriendId): void;
  say(id: FriendId, text: string, secs?: number): void;
  hearts(at: THREE.Vector3, n?: number): void;
  /** Something happened (resets the hint timer). */
  progress(): void;
  /** The first good moment: a star (at most two different things per visit). */
  success(id: ToyId): boolean;
  streak(n: number | null, icon?: string): void;
  project(p: THREE.Vector3): { x: number; y: number } | null;
  once(a: Actor, clip: string, timeScale?: number): Promise<void>;
  giggle(): void;
  walkRoute(a: Actor, pts: P2[], speed: number): Promise<void>;
}

/** The ghost hand: the gesture and where (column px); a drag goes from (x, y) to (tx, ty). */
export interface Hint { kind: 'tap' | 'swipe' | 'drag'; x: number; y: number; tx?: number; ty?: number }

export interface Toy {
  readonly id: ToyId;
  /** Swipes are the input: the stick is held while a flick is told apart from a drag. */
  readonly swipes: boolean;
  /** Baxter is part of it (he stops following). */
  readonly ownsDog: boolean;
  /** Her stick is scaled down to this (Harper's turn to chase). */
  stickScale?: number;
  /** The camera may zoom out until she is this share of her usual least height (a big thing, the tree). */
  readonly herScale?: number;
  /** Walking farther than this from anchor() ends it. */
  readonly leave: number;
  finished: boolean;
  start(): void;
  update(dt: number): void;
  swipe(dx: number, dy: number, power: number): void;
  tap(x: number, y: number): void;
  end(): void;
  anchor(): P2;
  /** World points to keep in the play rect (her feet and head are added). */
  focus(): THREE.Vector3[];
  hint(): Hint | null;
  state(): Record<string, unknown>;
}

const GROUND = 0.035;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** World position of a socket (or a point on the actor when the model has none). */
function socket(a: Actor, name: string, fallback: [number, number, number]) {
  const s = a.model.getObjectByName(name);
  if (s) return s.getWorldPosition(new THREE.Vector3());
  const o = a.object;
  const c = Math.cos(a.yaw), n = Math.sin(a.yaw);
  return V(o.position.x + fallback[0] * c + fallback[2] * n, o.position.y + fallback[1], o.position.z - fallback[0] * n + fallback[2] * c);
}
const handR = (a: Actor) => socket(a, 'socket_hand_R', [-0.18, 0.62, 0.15]);
const between = (a: Actor) => {
  const r = handR(a), l = socket(a, 'socket_hand_L', [0.18, 0.62, 0.15]);
  return r.add(l).multiplyScalar(0.5);
};
const facing = (a: Actor, d = 1) => V(Math.sin(a.yaw) * d, 0, Math.cos(a.yaw) * d);

/** Put an object into a parent at a local point (or into the scene at a world point). */
function hang(o: THREE.Object3D, parent: THREE.Object3D, local = V(0, 0, 0)) {
  parent.add(o);
  o.position.copy(local);
  o.rotation.set(0, 0, 0);
  // undo the parent's world scale so the prop keeps its size
  parent.updateWorldMatrix(true, false);
  const s = new THREE.Vector3();
  parent.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
  o.scale.set(1 / (s.x || 1), 1 / (s.y || 1), 1 / (s.z || 1));
}
function drop(o: THREE.Object3D, scene: THREE.Scene) {
  const p = o.getWorldPosition(new THREE.Vector3());
  scene.add(o);
  o.position.copy(p);
  o.rotation.set(0, 0, 0);
  o.scale.set(1, 1, 1);
}

/** A ball in flight: from a to b over T seconds, `h` metres above the straight line at the middle. */
class Flight {
  t = 0;
  constructor(readonly a: THREE.Vector3, readonly b: THREE.Vector3, readonly T: number, readonly h: number) {}
  at(t: number, out = new THREE.Vector3()) {
    const k = Math.min(1, t / this.T);
    out.lerpVectors(this.a, this.b, k);
    out.y += 4 * this.h * k * (1 - k);
    return out;
  }
  get done() {
    return this.t >= this.T;
  }
}

/** She walks herself (scripted) to a spot, then faces `yaw`; resolves on arrival (or after a few seconds). */
async function walkHer(c: ToyCtx, x: number, z: number, yaw: number) {
  c.player.scripted = true;
  const her = c.her;
  if (Math.hypot(her.object.position.x - x, her.object.position.z - z) > 0.08) {
    await Promise.race([her.moveTo(x, z, Math.max(1.3, c.player.walkSpeed * 1.2), c.world), new Promise((r) => setTimeout(r, 4000))]);
  }
  her.stop();
  return yaw;
}

abstract class Base implements Toy {
  abstract readonly id: ToyId;
  swipes = false;
  ownsDog = false;
  stickScale?: number;
  leave = LEAVE;
  finished = false;
  protected t = 0;
  /** Her facing wish while standing (null: as she is). */
  protected face: number | null = null;
  protected ended = false;
  constructor(protected c: ToyCtx) {}
  abstract start(): void;
  update(dt: number) {
    this.t += dt;
    if (this.face !== null && !this.c.her.moving) this.c.her.turnTo(this.face, dt, 10);
  }
  swipe(_dx: number, _dy: number, _power: number) {}
  tap(_x: number, _y: number) {}
  end() {
    this.ended = true;
  }
  abstract anchor(): P2;
  focus(): THREE.Vector3[] {
    return [];
  }
  hint(): Hint | null {
    return null;
  }
  state(): Record<string, unknown> {
    return {};
  }
  /** Where a swipe should start on the screen (column px): on the ball in her hand (the real thing she throws), kept
   *  in the play rect with room for the hand to slide up; the lower middle of the play rect if she is off screen. */
  protected swipeAt() {
    const st = this.c.park.d.stage, p = st.playRect();
    const h = this.c.project(handR(this.c.her));
    if (!h) return { x: st.width / 2, y: p.y + p.h * 0.78 };
    return { x: Math.max(40, Math.min(st.width - 40, h.x)), y: Math.max(p.y + 140, Math.min(p.y + p.h - 30, h.y)) };
  }
}

// ------------------------------------------------------------------ fetch with Baxter
class Fetch extends Base {
  readonly id = 'fetch' as const;
  swipes = true;
  ownsDog = true;
  phase: 'setup' | 'ready' | 'throwing' | 'flying' | 'bounce' | 'fetch' | 'return' | 'give' = 'setup';
  private ball: THREE.Object3D;
  private fl: Flight | null = null;
  private land = V(0, 0, 0);
  private dir = V(0, 0, -1);
  private bounce = 0;
  private relT = 0.62;
  private wait = 0;
  throws = 0;
  fetched = 0;
  private gift: Flight | null = null;

  constructor(c: ToyCtx) {
    super(c);
    this.ball = c.items.ball!;
  }

  start() {
    const c = this.c, s = c.spots.fetchStand;
    this.relT = packEvent('throw', 'release') ?? 0.62;
    // Baxter trots up beside her and sits, waiting
    void walkHer(c, s.x, s.z, Math.PI).then(() => {
      if (this.ended) return;
      this.face = Math.PI;
      // the ball hops into her hand
      this.give(this.ball.getWorldPosition(new THREE.Vector3()));
      c.player.scripted = false;
    });
    this.dogTo(s.x + 0.65, s.z - 0.15, 1.6).then(() => { if (!this.ended) this.dogSit(Math.PI); });
  }

  private dogTo(x: number, z: number, speed: number) {
    const f = this.c.world.nearestFree(x, z);
    return this.c.dog.moveTo(f.x, f.z, speed, this.c.world);
  }
  private dogSit(yaw: number) {
    const d = this.c.dog;
    d.yaw = yaw;
    d.rest = 'sit';
    d.locomote(0);
  }

  /** The ball arcs into her right hand. */
  private give(from: THREE.Vector3) {
    this.ball.removeFromParent();
    this.c.scene.add(this.ball);
    this.gift = new Flight(from.clone(), handR(this.c.her), 0.35, 0.35);
    this.phase = 'give';
  }

  private inHand() {
    const her = this.c.her;
    const h = her.model.getObjectByName('socket_hand_R');
    if (h) hang(this.ball, h, V(0, -0.05, 0.03));
    else { this.c.scene.add(this.ball); this.ball.position.copy(handR(her)); }
    this.phase = 'ready';
    audio.pop(1.6, 0.2);
  }

  update(dt: number) {
    super.update(dt);
    const c = this.c, her = c.her, dog = c.dog;
    switch (this.phase) {
      case 'give': {
        const g = this.gift!;
        g.t += dt;
        g.b.copy(handR(her));
        this.ball.position.copy(g.at(g.t));
        if (g.done) { this.gift = null; this.inHand(); }
        break;
      }
      case 'throwing':
        this.wait += dt;
        if (this.wait >= this.relT) this.release();
        break;
      case 'flying': {
        const f = this.fl!;
        f.t += dt;
        this.ball.position.copy(f.at(f.t));
        this.ball.rotation.x -= dt * 12;
        if (f.done) { this.phase = 'bounce'; this.bounce = 0; audio.boing(0.25); }
        break;
      }
      case 'bounce': {
        // two little hops forward, then it rolls to a stop
        this.bounce += dt;
        const b = this.bounce;
        const hop = (t0: number, T: number, h: number) => (b > t0 && b < t0 + T ? 4 * h * ((b - t0) / T) * (1 - (b - t0) / T) : 0);
        const fwd = Math.min(1, b / 0.7) * 0.4;
        const p = this.land.clone().addScaledVector(this.dir, fwd);
        const free = c.world.overlap(p.x, p.z, 0.1) === 0;
        if (free) this.ball.position.set(p.x, GROUND + 0.065 + hop(0, 0.3, 0.22) + hop(0.3, 0.2, 0.07), p.z);
        this.ball.rotation.x -= dt * 10 * (1 - Math.min(1, b / 0.7));
        if (b >= 0.7) this.phase = 'fetch';
        break;
      }
      case 'fetch': {
        const bp = this.ball.position;
        if (!dog.moving) {
          if (Math.hypot(dog.object.position.x - bp.x, dog.object.position.z - bp.z) < 0.45) {
            // got it: the ball in his mouth, back he comes
            const m = dog.model.getObjectByName('socket_mouth');
            if (m) hang(this.ball, m, V(0, 0, 0.02));
            else hang(this.ball, dog.object, V(0, 0.28, 0.3));
            audio.pop(0.9, 0.15);
            this.phase = 'return';
            const front = her.object.position.clone().add(facing(her, 0.6));
            void this.dogTo(front.x, front.z, 3.0);
          } else void this.dogTo(bp.x - this.dir.x * 0.25, bp.z - this.dir.z * 0.25, 3.0);
        }
        break;
      }
      case 'return':
        if (!dog.moving) {
          dog.faceToward(her.object.position.x, her.object.position.z, 1, 1);
          this.fetched++;
          c.streak(this.fetched, '\u{1F3BE}');
          c.success('fetch');
          c.progress();
          audio.bark();
          void c.park.once(dog, 'jump');
          c.hearts(dog.object.position.clone().setY(0.7), 5);
          this.give(this.ball.getWorldPosition(new THREE.Vector3()));
          dog.rest = 'sit';
        }
        break;
      default:
        break;
    }
    if (this.phase !== 'fetch' && this.phase !== 'return' && !dog.moving && this.phase !== 'setup') {
      dog.faceToward(her.object.position.x + this.dir.x * 3, her.object.position.z + this.dir.z * 3, dt, 4);
    }
  }

  swipe(dx: number, dy: number, power: number) {
    const c = this.c;
    c.progress();
    if (this.phase !== 'ready') {
      // every touch does something: Baxter answers
      if (!c.dog.busy) { audio.bark(); void c.park.once(c.dog, 'bark'); }
      return;
    }
    // aim: up the screen is north; keep it within about 30 degrees so the ball stays in view
    const ang = THREE.MathUtils.clamp(Math.atan2(dx, Math.max(0.2, dy)), -0.55, 0.55);
    this.dir.set(Math.sin(ang), 0, -Math.cos(ang));
    const dist = FETCH.minThrow + (FETCH.maxThrow - FETCH.minThrow) * THREE.MathUtils.clamp(power, 0, 1);
    const p = c.her.object.position;
    const [x0, z0, x1, z1] = c.park.d.area;
    let L = p.clone().addScaledVector(this.dir, dist);
    for (let k = 0; k < 20; k++) {
      const inside = L.x > x0 + 0.7 && L.x < x1 - 0.7 && L.z > z0 + 0.7 && L.z < z1 - 0.7;
      if (inside && c.world.overlap(L.x, L.z, 0.35) === 0 && c.world.overlap(L.x + this.dir.x * 0.4, L.z + this.dir.z * 0.4, 0.3) === 0) break;
      L = L.addScaledVector(this.dir, -0.15);
    }
    this.land.set(L.x, GROUND + 0.065, L.z);
    this.face = Math.atan2(this.dir.x, this.dir.z);
    c.her.yaw = this.face;
    this.phase = 'throwing';
    this.wait = 0;
    this.throws++;
    void c.park.once(c.her, 'throw');
    if (!c.her.has('throw')) this.relT = 0.25;
  }

  tap() {
    // a tap is a gentle throw straight ahead
    this.swipe(0, 1, 0.35);
  }

  private release() {
    const c = this.c;
    drop(this.ball, c.scene);
    const from = this.ball.position.clone();
    const d = Math.hypot(this.land.x - from.x, this.land.z - from.z);
    this.fl = new Flight(from, this.land.clone(), 0.42 + d * 0.1, 0.8 + d * 0.15);
    this.phase = 'flying';
    audio.whoosh(1.3);
    // Baxter is off like a shot
    audio.bark();
    void this.dogTo(this.land.x - this.dir.x * 0.3, this.land.z - this.dir.z * 0.3, 3.0);
  }

  end() {
    super.end();
    const c = this.c, s = c.spots.fetch;
    drop(this.ball, c.scene);
    this.ball.position.set(s.x, GROUND + 0.065, s.z);
    this.ball.rotation.set(0, 0, 0);
    if (c.dog.moving) c.dog.stop();
    c.dog.rest = 'idle';
  }

  anchor() {
    return this.c.spots.fetchStand;
  }

  focus() {
    const out = [this.c.dog.object.position.clone().setY(0.45), this.c.dog.object.position.clone(), this.ball.getWorldPosition(new THREE.Vector3())];
    if (this.phase === 'flying' || this.phase === 'throwing' || this.phase === 'bounce' || this.phase === 'fetch') {
      out.push(this.land.clone(), this.land.clone().addScaledVector(this.dir, 0.4));
      if (this.fl) out.push(this.fl.at(this.fl.T / 2));
    }
    return out;
  }

  hint() {
    if (this.phase !== 'ready') return null;
    return { kind: 'swipe' as const, ...this.swipeAt() };
  }

  state() {
    return { phase: this.phase, throws: this.throws, fetched: this.fetched, land: { x: this.land.x, z: this.land.z } };
  }
}

// ------------------------------------------------------------------ catch with Chris
class Catch extends Base {
  readonly id = 'catch' as const;
  swipes = true;
  phase: 'setup' | 'chrisThrow' | 'toHer' | 'miss' | 'herTurn' | 'herThrow' | 'toHim' | 'pause' = 'setup';
  private ball: THREE.Object3D;
  private chris: Actor;
  private fl: Flight | null = null;
  private wait = 0;
  private relT = 0.62;
  private catchT = 0.5;
  /** Her catch: when the clip starts (s into the flight) and whether she tapped. */
  private tapped = false;
  private early = false;
  private catchStarted = false;
  private caughtBall = false;
  private sinceCaught = 0;
  private roll: Flight | null = null;
  streak = 0;
  best = 0;
  caught = 0;
  misses = 0;
  passes = 0;
  private said = false;
  private teach = 2;

  constructor(c: ToyCtx) {
    super(c);
    this.ball = c.items.softBall!;
    this.chris = c.friend('chris')!;
  }

  start() {
    const c = this.c, s = c.spots;
    c.hold('chris');
    this.relT = packEvent('throw', 'release') ?? 0.62;
    this.catchT = packEvent('catch', 'catch') ?? 0.5;
    const ch = this.chris;
    ch.rest = 'idle';
    ch.play('idle');
    // Chris goes round the front of the bench to the open grass; she steps over to face him
    let n = 0;
    const both = () => {
      if (++n < 2 || this.ended) return;
      this.face = Math.atan2(s.catchChris.x - c.her.object.position.x, s.catchChris.z - c.her.object.position.z);
      ch.yaw = Math.atan2(c.her.object.position.x - ch.object.position.x, c.her.object.position.z - ch.object.position.z);
      c.player.scripted = false;
      this.ballTo(ch);
      this.phase = 'pause';
      this.wait = 0.4;
    };
    const route = Math.hypot(ch.object.position.x - s.catchChris.x, ch.object.position.z - s.catchChris.z) > 0.2
      ? [{ x: 15.3, z: -17.75 }, s.catchChris].filter((_p, i) => i === 1 || c.park.d.real) : [];
    void Promise.race([c.walkRoute(ch, route, 1.5), new Promise((r) => setTimeout(r, 5000))]).then(() => {
      if (this.ended) return;
      ch.stop();
      ch.object.position.set(s.catchChris.x, 0, s.catchChris.z);
      both();
    });
    void walkHer(c, s.catchHer.x, s.catchHer.z, s.catchHer.yaw).then(both);
  }

  /** The soft ball into someone's right hand. */
  private ballTo(a: Actor) {
    const h = a.model.getObjectByName('socket_hand_R');
    this.ball.visible = true;
    if (h) hang(this.ball, h, V(0, -0.08, 0.05));
    else { drop(this.ball, this.c.scene); this.ball.position.copy(handR(a)); }
  }

  update(dt: number) {
    super.update(dt);
    const c = this.c, her = c.her, ch = this.chris;
    if (this.phase !== 'setup') {
      ch.faceToward(her.object.position.x, her.object.position.z, dt, 6);
      this.face = Math.atan2(ch.object.position.x - her.object.position.x, ch.object.position.z - her.object.position.z);
    }
    switch (this.phase) {
      case 'pause':
        this.wait -= dt;
        if (this.wait <= 0) {
          this.phase = 'chrisThrow';
          this.wait = 0;
          if (!this.said) { this.said = true; c.say('chris', LINES.catch.start, 1.8); }
          void c.park.once(ch, 'throw');
        }
        break;
      case 'chrisThrow':
        this.wait += dt;
        if (this.wait >= (ch.has('throw') ? this.relT : 0.3)) {
          drop(this.ball, c.scene);
          const to = her.object.position.clone().add(facing(her, 0.25)).setY(0.72);
          this.fl = new Flight(this.ball.position.clone(), to, 1.05, 0.75);
          this.phase = 'toHer';
          this.tapped = this.early;   // a tap during his wind-up counts (a very wide window)
          this.early = false;
          this.catchStarted = false;
          this.caughtBall = false;
          audio.whoosh(1.1);
        }
        break;
      case 'toHer': {
        const f = this.fl!;
        f.t += dt;
        // her hands come to meet it: the ball steers into her hands once she is catching
        if (this.caughtBall) {
          this.sinceCaught += dt;
          const target = between(her).add(facing(her, 0.08));
          this.ball.position.lerp(target, Math.min(1, dt * 14));
          if (!her.busy || this.sinceCaught > 1.0) { this.ballTo(her); this.phase = 'herTurn'; c.progress(); }
        } else {
          if (!f.done) this.ball.position.copy(f.at(f.t));
          // the catch clip's "catch" moment lands on the ball's arrival
          if (this.tapped && !this.catchStarted && f.t >= f.T - this.catchT - 0.02) this.startCatch();
          if (this.tapped && f.t >= f.T - 0.04) this.caught_();
          if (!this.tapped && f.t > f.T + 0.45) this.miss();
          if (f.t > f.T && !this.tapped) this.ball.position.y = Math.max(0.12, 0.72 - (f.t - f.T) * 1.4);
        }
        break;
      }
      case 'miss': {
        // it bounces once and rolls to her feet; then it pops into her hand
        const r = this.roll!;
        r.t += dt;
        this.ball.position.copy(r.at(r.t));
        if (r.done) { this.ballTo(her); this.phase = 'herTurn'; audio.pop(1.4, 0.18); }
        break;
      }
      case 'herThrow':
        this.wait += dt;
        if (this.wait >= (her.has('throw') ? this.relT : 0.3)) {
          drop(this.ball, c.scene);
          this.fl = new Flight(this.ball.position.clone(), between(ch).add(facing(ch, 0.1)), 1.0, 0.65);
          this.phase = 'toHim';
          audio.whoosh(1.2);
          this.wait = 0;
        }
        break;
      case 'toHim': {
        const f = this.fl!;
        f.t += dt;
        f.b.copy(between(ch).add(facing(ch, 0.1)));
        this.ball.position.copy(f.at(f.t));
        if (!ch.busy && f.t >= f.T - this.catchT && this.wait === 0) { this.wait = 1; void c.park.once(ch, 'catch'); }
        if (f.done) {
          this.ballTo(ch);
          this.streak++;
          this.passes++;
          this.best = Math.max(this.best, this.streak);
          c.streak(this.streak);
          audio.pop(1.2, 0.2);
          this.cheer();
          this.phase = 'pause';
          this.wait = 0.9;
        }
        break;
      }
      default:
        break;
    }
  }

  private startCatch() {
    this.catchStarted = true;
    void this.c.park.once(this.c.her, 'catch');
  }

  private caught_() {
    const c = this.c;
    if (this.caughtBall) return;
    this.caughtBall = true;
    this.sinceCaught = 0;
    this.streak++;
    this.caught++;
    this.best = Math.max(this.best, this.streak);
    c.streak(this.streak);
    c.success('catch');
    c.progress();
    audio.pop(1.6, 0.25);
    audio.ding(1.2);
    c.fx.burst(between(c.her), 0xfff2a8, 14);
    this.cheer();
    if (this.teach > 0) this.teach--;
  }

  /** Kayla (and Chris) cheer every third catch in a row. */
  private cheer() {
    if (this.streak > 0 && this.streak % 3 === 0) {
      const k = this.c.friend('kayla');
      const line = LINES.catch.cheer[(this.streak / 3 - 1) % LINES.catch.cheer.length];
      this.c.say(k ? 'kayla' : 'chris', line, 1.6);
      if (k && k.has('hand_up')) { k.play('hand_up'); window.setTimeout(() => { if (k.current === 'hand_up') k.play('sit'); }, 1500); }
      audio.sparkle(0.08);
    }
  }

  private miss() {
    const c = this.c, her = c.her;
    this.misses++;
    this.streak = 0;
    c.streak(null);
    audio.boing(0.3);
    const feet = her.object.position.clone().add(facing(her, 0.3)).setY(GROUND + 0.1);
    this.roll = new Flight(this.ball.position.clone(), feet, 0.7, 0.25);
    this.phase = 'miss';
  }

  tap() {
    const c = this.c;
    c.progress();
    if (this.phase === 'toHer' && !this.tapped) {
      this.tapped = true;
      const f = this.fl!;
      // very late (the ball is already at her): catch now, the ball comes to her hands
      if (f.t >= f.T - this.catchT) { this.startCatch(); if (f.t >= f.T - 0.04) this.caught_(); }
      return;
    }
    if (this.phase === 'herTurn') { this.swipe(); return; }
    if (this.phase === 'chrisThrow') { this.early = true; return; }
    if (!c.her.busy && this.phase !== 'toHer') void c.park.once(c.her, 'jump');
  }

  swipe() {
    const c = this.c;
    c.progress();
    if (this.phase === 'toHer') { this.tap(); return; }
    if (this.phase !== 'herTurn') return;
    this.phase = 'herThrow';
    this.wait = 0;
    void c.park.once(c.her, 'throw');
  }

  end() {
    super.end();
    const c = this.c;
    drop(this.ball, c.scene);
    this.ball.visible = false;
    c.release('chris');
  }

  anchor() {
    return this.c.spots.catchHer;
  }

  focus() {
    const p = this.chris.object.position;
    return [p.clone(), p.clone().setY(2.2), this.ball.getWorldPosition(new THREE.Vector3())];   // his head and the bubble over it
  }

  hint() {
    if (this.phase === 'herTurn') return { kind: 'swipe' as const, ...this.swipeAt() };
    if (this.phase === 'toHer') {
      const p = this.c.project(this.c.her.object.position.clone().setY(0.7));
      return p ? { kind: 'tap' as const, x: p.x, y: p.y } : null;
    }
    return null;
  }

  /** While the first balls come, the tap hand shows at once (it is a timing thing). */
  get teaching() {
    return this.teach > 0 && this.phase === 'toHer' && !this.tapped && (this.fl?.t ?? 0) > 0.2;
  }

  state() {
    return { phase: this.phase, streak: this.streak, best: this.best, caught: this.caught, misses: this.misses, passes: this.passes };
  }
}

// ------------------------------------------------------------------ tag with Harper
class Tag extends Base {
  readonly id = 'tag' as const;
  leave = TAG.leave;
  phase: 'flee' | 'tagged' | 'count' | 'chase' | 'got' = 'flee';
  private harper: Actor;
  private wait = 0;
  private arc = 1;
  private arcT = 0;
  private speed = 0;
  tags = 0;
  gots = 0;
  private chaseT = 0;
  /** Which side of Arianna (east +1 / west -1) Harper keeps to: the camera looks north along the chase line, so Harper
   *  runs and waits to the SIDE of her, where the screen shows both of them (never straight behind her). */
  private side = 1;

  constructor(c: ToyCtx) {
    super(c);
    this.harper = c.friend('harper')!;
  }

  start() {
    const c = this.c;
    c.hold('harper');
    c.say('harper', LINES.tag.start, 1.8);
    c.giggle();
    this.phase = 'flee';
    this.harper.stop();
  }

  private runClip(speed: number) {
    const h = this.harper;
    const clip = h.has('tag_run') ? 'tag_run' : 'run';
    const base = (h.has('tag_run') ? packFit(h, 'tag_run')?.speed : h.clip('run').speed) ?? 1.0;
    if (speed < 0.08) {
      if (!h.busy && h.current !== 'idle' && h.current !== 'clap') h.play('idle');
      return;
    }
    if (!h.busy) h.play(clip, THREE.MathUtils.clamp(speed / base, 0.6, 1.7));
  }

  update(dt: number) {
    super.update(dt);
    const c = this.c, h = this.harper, hp = h.object.position, p = c.her.object.position;
    const dx = hp.x - p.x, dz = hp.z - p.z, dist = Math.hypot(dx, dz) || 1e-3;
    const centre = c.spots.tag;
    this.face = null;
    // the side only flips when she is clearly on the other side (no jitter)
    if (Math.abs(dx) > 0.35) this.side = dx > 0 ? 1 : -1;
    switch (this.phase) {
      case 'flee': {
        // away from her, in little arcs, kept inside her field (and never far ahead: she waits, giggling)
        this.arcT -= dt;
        if (this.arcT <= 0) { this.arc = -this.arc; this.arcT = 1.1 + Math.random() * 0.6; }
        let ax = dx / dist, az = dz / dist;
        const turn = 0.7 * this.arc, cs = Math.cos(turn), sn = Math.sin(turn);
        [ax, az] = [ax * cs - az * sn, ax * sn + az * cs];
        const ox = hp.x - centre.x, oz = hp.z - centre.z, od = Math.hypot(ox, oz);
        if (od > TAG.r * 0.6) {
          const k = Math.min(1.6, (od - TAG.r * 0.6) / (TAG.r * 0.4));
          ax -= (ox / od) * k;
          az -= (oz / od) * k;
        }
        // and out from under the trees, where the camera cannot see her
        if (c.park.d.real) for (const z of HIDDEN) {
          const hx = hp.x - z.x, hz = hp.z - z.z, hd = Math.hypot(hx, hz) || 1e-3;
          if (hd < z.r + 0.5) { const k = 1.8 * (1 - hd / (z.r + 0.5)) + 0.3; ax += (hx / hd) * k; az += (hz / hd) * k; }
        }
        // mostly sideways across the screen (the camera looks north): north-south runs are halved
        az *= 0.45;
        ax += this.side * 0.35;
        const al = Math.hypot(ax, az) || 1;
        const want = dist < 2.3 ? 0.85 : dist < 3 ? 0.35 : 0;
        this.speed += (want - this.speed) * Math.min(1, dt * 5);
        if (this.speed > 0.05) {
          const q = { x: hp.x, z: hp.z };
          c.world.move(q, (ax / al) * this.speed * dt, (az / al) * this.speed * dt);
          hp.x = q.x; hp.z = q.z;
          h.turnTo(Math.atan2(ax, az), dt, 8);
        } else h.faceToward(p.x, p.z, dt, 6);
        this.runClip(this.speed);
        if (dist < TAG.tagAt) this.tagged();
        break;
      }
      case 'tagged':
      case 'got':
        this.wait -= dt;
        this.stepBeside(dt, 2.6);
        h.faceToward(p.x, p.z, dt, 8);
        c.her.faceToward(hp.x, hp.z, dt, 8);
        if (this.wait <= 0) {
          if (this.phase === 'tagged') {
            this.phase = 'count';
            this.wait = 1.0;
            c.say('harper', LINES.tag.turn, 1.6);
            if (h.has('clap')) h.play('clap');
            this.stickScale = 0.42;
          } else {
            this.phase = 'flee';
            this.stickScale = undefined;
            c.say('harper', LINES.tag.start, 1.4);
            c.giggle();
          }
          c.player.locked = false;
        }
        break;
      case 'count':
        this.wait -= dt;
        this.stepBeside(dt, 2.6);
        h.faceToward(p.x, p.z, dt, 8);
        if (this.wait <= 0) { this.phase = 'chase'; this.chaseT = 0; c.giggle(); }
        break;
      case 'chase': {
        // she runs after Arianna, a little faster than Arianna can go now, and faster still after a few seconds
        this.chaseT += dt;
        const want = this.chaseT < 3.5 ? 1.25 : 2.2;
        this.speed += (want - this.speed) * Math.min(1, dt * 4);
        // she runs at the spot beside Arianna (not at her back): she is always next to her on the screen
        const tx = p.x + this.side * 0.5 - hp.x, tz = p.z - hp.z, td = Math.hypot(tx, tz) || 1e-3;
        const q = { x: hp.x, z: hp.z };
        const step = Math.min(td, this.speed * dt);
        c.world.move(q, (tx / td) * step, (tz / td) * step);
        hp.x = q.x; hp.z = q.z;
        h.turnTo(Math.atan2(tx, tz), dt, 10);
        this.runClip(this.speed);
        if (dist < TAG.tagAt + 0.05) this.got();
        break;
      }
    }
  }

  /** While they stand together (high five, count to three) Harper steps out to Arianna's side, in view. */
  private stepBeside(dt: number, speed: number) {
    const c = this.c, hp = this.harper.object.position, p = c.her.object.position;
    const tx = p.x + this.side * 0.7 - hp.x, tz = p.z + 0.1 - hp.z, td = Math.hypot(tx, tz);
    if (td < 0.04) return;
    const q = { x: hp.x, z: hp.z }, k = Math.min(td, speed * dt) / td;
    c.world.move(q, tx * k, tz * k);
    hp.x = q.x; hp.z = q.z;
  }

  private together() {
    const c = this.c, h = this.harper;
    this.speed = 0;
    h.play('idle', 1, 0.1);
    c.her.stop();
    c.player.locked = true;
    void c.park.once(h, 'jump');
    void c.park.once(c.her, 'jump');
    c.giggle();
    audio.pop(1.5, 0.25);
    c.fx.burst(h.object.position.clone().lerp(c.her.object.position, 0.5).setY(0.9), 0xffe27a, 20);
    this.wait = 1.4;
  }

  private tagged() {
    const c = this.c;
    this.tags++;
    this.phase = 'tagged';
    this.together();
    c.say('harper', LINES.tag.caught, 1.4);
    c.streak(this.tags, '\u{1F3C3}');
    c.success('tag');
    c.progress();
  }

  private got() {
    const c = this.c;
    this.gots++;
    this.phase = 'got';
    this.together();
    c.say('harper', LINES.tag.got, 1.4);
    c.progress();
  }

  end() {
    super.end();
    const c = this.c;
    c.player.locked = false;
    this.stickScale = undefined;
    c.release('harper');
  }

  anchor() {
    return this.c.spots.tag;
  }

  focus() {
    const p = this.harper.object.position;
    return [p.clone(), p.clone().setY(1.45)];   // her head and the bubble over it
  }

  /** Steer to Harper: a thumb on the joystick (lower half) sliding toward her on the screen. */
  hint(): Hint | null {
    if (this.phase !== 'flee') return null;
    const c = this.c, st = c.park.d.stage, tz = st.thumbZone();
    const h = c.project(this.harper.object.position.clone().setY(0.6)), me = c.project(c.her.object.position.clone().setY(0.6));
    if (!h || !me) return null;
    const dx = h.x - me.x, dy = h.y - me.y, L = Math.hypot(dx, dy) || 1;
    const x = st.width / 2, y = tz.y + tz.h * 0.42;
    return { kind: 'drag', x, y, tx: x + (dx / L) * 70, ty: y + (dy / L) * 70 };
  }

  state() {
    return { phase: this.phase, tags: this.tags, gots: this.gots, speed: Math.round(this.speed * 100) / 100, harper: { x: this.harper.object.position.x, z: this.harper.object.position.z } };
  }
}

// ------------------------------------------------------------------ feed the ducks
interface Crumb { m: THREE.Mesh; fl: Flight; afloat: boolean; t: number; duck: number }
class Ducks extends Base {
  readonly id = 'ducks' as const;
  private bag: THREE.Object3D | null;
  private crumbs: Crumb[] = [];
  private ripples: { m: THREE.Mesh; t: number }[] = [];
  private crumbGeo = new THREE.CircleGeometry(0.035, 10).rotateX(-Math.PI / 2);
  private crumbMat = new THREE.MeshBasicMaterial({ color: 0xe8c48a });
  private ringGeo = new THREE.RingGeometry(0.12, 0.17, 28).rotateX(-Math.PI / 2);
  private ready = false;
  tosses = 0;
  eaten = 0;

  constructor(c: ToyCtx) {
    super(c);
    this.bag = c.items.bag;
  }

  start() {
    const c = this.c, s = c.spots.duckStand;
    // the ducks paddle over toward her
    this.gather();
    void walkHer(c, s.x, s.z, s.yaw).then(() => {
      if (this.ended) return;
      this.face = s.yaw;
      c.player.scripted = false;
      const h = c.her.model.getObjectByName('socket_hand_L');
      if (this.bag && h) hang(this.bag, h, V(0, -0.12, 0.04));
      this.ready = true;
      audio.pop(1.2, 0.18);
    });
  }

  /** Waiting places for the ducks: on the water in front of her, spread out. */
  private gather() {
    const c = this.c, pond = c.spots.pond!, s = c.spots.duckStand;
    const shoreZ = pond.z + pond.rz - 0.6;
    c.items.ducks.forEach((_, i) => {
      c.park.duckGoals[i] = { x: s.x + (i - (c.items.ducks.length - 1) / 2) * 0.75, z: shoreZ - 0.35 - (i % 2) * 0.45 };
    });
  }

  /** Where the crumbs of a tap land: under the finger if that is water near her, else just in front of her. */
  private landing(x: number, y: number) {
    const c = this.c, pond = c.spots.pond!, her = c.her.object.position;
    const st = c.park.d.stage, cam = c.park.d.camera();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / st.width) * 2 - 1, -(y / st.height) * 2 + 1), cam);
    const hit = new THREE.Vector3();
    const ok = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -pond.y), hit);
    let px: number, pz: number;
    if (ok) { px = hit.x; pz = hit.z; } else { px = her.x; pz = her.z - 1.5; }
    // near her, on the water, in front of her
    px = THREE.MathUtils.clamp(px, her.x - 1.3, her.x + 1.3) + (Math.random() - 0.5) * 0.2;
    pz = THREE.MathUtils.clamp(pz, her.z - 2.8, pond.z + pond.rz - 0.55);
    const ex = (px - pond.x) / (pond.rx - 0.5), ez = (pz - pond.z) / (pond.rz - 0.45), e = Math.hypot(ex, ez);
    if (e > 1) { px = pond.x + (ex / e) * (pond.rx - 0.5); pz = pond.z + (ez / e) * (pond.rz - 0.45); }
    return V(px, pond.y + 0.01, pz);
  }

  tap(x: number, y: number) {
    const c = this.c;
    c.progress();
    if (!this.ready) return;
    this.tosses++;
    void c.park.once(c.her, 'throw', 1.8);
    const to = this.landing(x, y);
    const rel = (packEvent('throw', 'release') ?? 0.62) / 1.8;
    const from = (this.c.her.has('throw') ? handR(c.her) : c.her.object.position.clone().setY(0.8));
    for (let k = 0; k < 6; k++) {
      const m = new THREE.Mesh(this.crumbGeo, this.crumbMat);
      m.position.copy(from);
      m.visible = false;
      c.scene.add(m);
      const end = to.clone().add(V((Math.random() - 0.5) * 0.35, 0, (Math.random() - 0.5) * 0.3));
      this.crumbs.push({ m, fl: new Flight(from.clone(), end, 0.55 + Math.random() * 0.12, 0.55), afloat: false, t: -rel - k * 0.02, duck: -1 });
    }
    audio.whoosh(1.6);
  }

  swipe() {
    const s = this.c.park.d.stage, p = s.playRect();
    this.tap(s.width / 2, p.y + p.h * 0.35);
  }

  update(dt: number) {
    super.update(dt);
    const c = this.c, ducks = c.items.ducks, pond = c.spots.pond!;
    for (const cr of this.crumbs) {
      cr.t += dt;
      if (cr.t < 0) continue;
      cr.m.visible = true;
      if (!cr.afloat) {
        cr.fl.t = cr.t;
        cr.m.position.copy(cr.fl.at(cr.t));
        if (cr.fl.done) { cr.afloat = true; cr.m.position.y = pond.y + 0.012; this.ripple(cr.m.position); }
      } else cr.m.position.y = pond.y + 0.012 + Math.sin(c.park.time * 3 + cr.fl.b.x * 7) * 0.006;
    }
    // each free duck paddles to the nearest floating crumb nobody is after
    ducks.forEach((dk, i) => {
      const mine = this.crumbs.find((cr) => cr.duck === i);
      if (mine) {
        const d = Math.hypot(dk.position.x - mine.m.position.x, dk.position.z - mine.m.position.z);
        c.park.duckGoals[i] = { x: mine.m.position.x - Math.sin(dk.rotation.y) * 0.22, z: mine.m.position.z - Math.cos(dk.rotation.y) * 0.22 };
        if (d < 0.32) this.eat(i, mine);
        return;
      }
      const free = this.crumbs.filter((cr) => cr.afloat && cr.duck < 0);
      if (!free.length) return;
      free.sort((a, b) => Math.hypot(a.m.position.x - dk.position.x, a.m.position.z - dk.position.z) - Math.hypot(b.m.position.x - dk.position.x, b.m.position.z - dk.position.z));
      free[0].duck = i;
      if (Math.random() < 0.5) this.quack(1.1);
    });
    for (const r of this.ripples) {
      r.t += dt;
      r.m.scale.setScalar(1 + r.t * 3);
      (r.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.7 * (1 - r.t / 0.9));
    }
    for (const r of this.ripples.filter((x) => x.t > 0.9)) { r.m.removeFromParent(); (r.m.material as THREE.Material).dispose(); }
    this.ripples = this.ripples.filter((x) => x.t <= 0.9);
  }

  private eat(i: number, cr: Crumb) {
    const c = this.c, dk = c.items.ducks[i];
    cr.m.removeFromParent();
    this.crumbs = this.crumbs.filter((x) => x !== cr);
    dk.userData.peck = 0.6;
    this.eaten++;
    this.ripple(cr.m.position);
    if (this.eaten % 2 === 1) this.quack(1);
    c.streak(this.eaten, '\u{1F986}');
    if (this.eaten >= 3) c.success('ducks');
    if (this.eaten % 5 === 0) c.hearts(dk.position.clone().setY(0.7), 4);
    // with nothing left to eat, it waits near her again
    if (!this.crumbs.some((x) => x.duck === i)) {
      const pond = c.spots.pond!, s = c.spots.duckStand;
      c.park.duckGoals[i] = { x: s.x + (i - 1.5) * 0.75, z: pond.z + pond.rz - 0.95 - (i % 2) * 0.45 };
    }
  }

  private quack(p: number) {
    audio.tone({ freq: 520 * p, to: 360 * p, dur: 0.16, vol: 0.18, type: 'sawtooth', lp: 1400 });
    audio.tone({ freq: 500 * p, to: 330 * p, dur: 0.14, vol: 0.14, type: 'sawtooth', lp: 1300, when: 0.17 });
  }

  private ripple(at: THREE.Vector3) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
    m.position.set(at.x, this.c.spots.pond!.y + 0.015, at.z);
    this.c.scene.add(m);
    this.ripples.push({ m, t: 0 });
  }

  end() {
    super.end();
    const c = this.c;
    if (this.bag) {
      drop(this.bag, c.scene);
      this.bag.position.set(c.spots.bag.x, GROUND, c.spots.bag.z);
      this.bag.rotation.set(0, 0.4, 0);
    }
    for (const cr of this.crumbs) cr.m.removeFromParent();
    for (const r of this.ripples) { r.m.removeFromParent(); (r.m.material as THREE.Material).dispose(); }
    this.crumbs = [];
    this.ripples = [];
    c.park.duckGoals.length = 0;
    this.crumbGeo.dispose();
    this.crumbMat.dispose();
    this.ringGeo.dispose();
  }

  anchor() {
    return this.c.spots.duckStand;
  }

  focus() {
    const her = this.c.her.object.position, pond = this.c.spots.pond!;
    const out = [V(her.x, pond.y, her.z - 2.0)];
    for (const cr of this.crumbs) out.push(cr.m.position.clone());
    for (const dk of this.c.items.ducks) if (Math.hypot(dk.position.x - her.x, dk.position.z - her.z) < 2.8) out.push(dk.position.clone().setY(0.5));
    return out;
  }

  hint() {
    // the ring sits on the water in front of her from the moment the game starts (while she walks to the shore too)
    const her = this.c.her.object.position;
    const p = this.c.project(V(her.x, this.c.spots.pond!.y, her.z - 1.5));
    return p ? { kind: 'tap' as const, x: p.x, y: p.y } : null;
  }

  state() {
    return { tosses: this.tosses, eaten: this.eaten, crumbs: this.crumbs.length, ready: this.ready };
  }
}

// ------------------------------------------------------------------ pet Baxter
class Pet extends Base {
  readonly id = 'pet' as const;
  ownsDog = true;
  leave = 1.0;
  private home: P2;
  pats = 0;
  private auto = 1.2;
  private ready = false;

  constructor(c: ToyCtx) {
    super(c);
    const p = c.her.object.position;
    this.home = { x: p.x, z: p.z };
  }

  start() {
    const c = this.c, her = c.her, dog = c.dog;
    c.player.scripted = true;
    // Baxter trots round to sit beside her (side-on to the camera, so both faces show)
    const side = Math.sign(dog.object.position.x - her.object.position.x) || 1;
    const k = packFit(her, 'kneel_pet')?.k ?? 1;
    const want = c.world.nearestFree(her.object.position.x + side * 0.5 * k, her.object.position.z);
    this.face = Math.atan2(want.x - her.object.position.x, want.z - her.object.position.z);
    void Promise.race([dog.moveTo(want.x, want.z, 1.4, c.world), new Promise((r) => setTimeout(r, 2500))]).then(() => {
      if (this.ended) return;
      dog.stop();
      dog.faceToward(her.object.position.x, her.object.position.z, 1, 1);
      dog.rest = 'sit';
      dog.locomote(0);
      her.rest = her.has('kneel_pet') ? 'kneel_pet' : 'idle';
      her.play(her.rest);
      c.player.scripted = false;
      this.ready = true;
    });
  }

  update(dt: number) {
    super.update(dt);
    const c = this.c;
    if (!this.ready) return;
    c.dog.faceToward(c.her.object.position.x, c.her.object.position.z, dt, 6);
    this.auto -= dt;
    if (this.auto <= 0) { this.auto = 2.4; c.hearts(c.dog.object.position.clone().setY(0.55), 2); }
  }

  tap() {
    const c = this.c;
    c.progress();
    if (!this.ready) return;
    this.pats++;
    c.hearts(c.dog.object.position.clone().setY(0.6), 6);
    audio.sparkle(0.06);
    if (this.pats % 4 === 0) { audio.bark(); void c.park.once(c.dog, 'jump'); }
    else if (this.pats % 2 === 0) { audio.bark(); void c.park.once(c.dog, 'bark'); }
    else audio.pop(1.8, 0.12);
    c.streak(this.pats, '\u{1F496}');
    if (this.pats >= 2) c.success('pet');
  }

  swipe() {
    this.tap();
  }

  end() {
    super.end();
    const c = this.c;
    c.her.rest = 'idle';
    c.dog.rest = 'idle';
  }

  anchor() {
    return this.home;
  }

  focus() {
    const p = this.c.dog.object.position;
    return [p.clone(), p.clone().setY(0.5)];
  }

  hint() {
    if (!this.ready) return null;
    const p = this.c.project(this.c.dog.object.position.clone().setY(0.35));
    return p ? { kind: 'tap' as const, x: p.x, y: p.y } : null;
  }

  state() {
    return { pats: this.pats, ready: this.ready };
  }
}

/** A new thing to do (null when what it needs is not there). */
export function makeToy(id: ToyId, c: ToyCtx): Toy | null {
  switch (id) {
    case 'fetch': return c.items.ball ? new Fetch(c) : null;
    case 'catch': return c.friend('chris') && c.items.softBall ? new Catch(c) : null;
    case 'tag': return c.friend('harper') ? new Tag(c) : null;
    case 'ducks': return c.spots.pond && c.items.ducks.length ? new Ducks(c) : null;
    case 'pet': return new Pet(c);
    case 'lights': return c.park.d.tree ? new Lights(c) : null;
  }
  return null;
}

/** Catch exposes whether its tap hand should show at once (the first balls). */
export function teaching(t: Toy | null) {
  return t instanceof Catch && t.teaching;
}
