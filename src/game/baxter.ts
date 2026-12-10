// Baxter the Jack Russell follows Arianna around the house: he keeps about a metre away, runs to
// catch up (taking a path through the doors when a wall is in the way), sits when she stands still
// for a while and barks happily now and then.
import { audio } from '../core/audio';
import { damp } from '../core/tween';
import type { Actor } from './actor';
import type { P2, World } from './collision';

const NEAR = 1.0;        // happy distance
const FAR = 1.4;         // start following past this
const RUN_FROM = 2.6;    // run past this
const SIT_AFTER = 3;     // s of Arianna standing still
const REPATH = 0.6;      // s between path searches

export class Baxter {
  private path: P2[] = [];
  private repath = 0;
  private stillFor = 0;
  private barkIn = 6 + Math.random() * 6;
  private speed = 0;
  /** While false he stays where he is (scripted moments). */
  follow = true;

  constructor(readonly actor: Actor, private world: World) {}

  get pos() {
    return this.actor.object.position;
  }

  place(x: number, z: number, yaw = 0) {
    const p = this.world.nearestFree(x, z);
    this.pos.set(p.x, 0, p.z);
    this.actor.yaw = yaw;
    this.path = [];
  }

  /** A happy hop (the elf was found, or someone tapped him). */
  celebrate() {
    audio.bark();
    return this.actor.playOnce('jump');
  }

  update(dt: number, girl: P2, girlSpeed: number) {
    const a = this.actor;
    this.stillFor = girlSpeed < 0.05 ? this.stillFor + dt : 0;
    if (!this.follow || a.moving) {
      a.update(dt);
      return;
    }
    const me = { x: this.pos.x, z: this.pos.z };
    const dist = Math.hypot(girl.x - me.x, girl.z - me.z);

    let want = 0;
    let aim: P2 | null = null;
    if (dist > FAR || (this.speed > 0.05 && dist > NEAR)) {
      // never slower than she walks / runs, so he always catches up (the clips speed up to match)
      want = dist > RUN_FROM ? Math.max(a.clip('run').speed ?? 0, 3.0) : Math.max(a.clip('walk').speed ?? 0, 1.0);
      if (this.world.clearLine(me, girl)) {
        aim = girl;
        this.path = [];
      } else {
        this.repath -= dt;
        if (this.repath <= 0 || !this.path.length) {
          this.path = this.world.path(me, girl);
          this.repath = REPATH;
        }
        while (this.path.length && Math.hypot(this.path[0].x - me.x, this.path[0].z - me.z) < 0.15) this.path.shift();
        aim = this.path[0] ?? girl;
      }
    }
    this.speed += (want - this.speed) * damp(8, dt);
    if (want === 0 && this.speed < 0.05) this.speed = 0;

    if (aim && this.speed > 0) {
      const dx = aim.x - me.x, dz = aim.z - me.z;
      const len = Math.hypot(dx, dz) || 1;
      const step = Math.min(len, this.speed * dt);
      this.world.move(me, (dx / len) * step, (dz / len) * step);
      a.turnTo(Math.atan2(dx, dz), dt, 10);
    } else {
      a.faceToward(girl.x, girl.z, dt, 4);
    }
    // never stand inside her
    const gap = Math.hypot(me.x - girl.x, me.z - girl.z);
    if (gap < 0.5 && gap > 1e-4) this.world.move(me, ((me.x - girl.x) / gap) * (0.5 - gap), ((me.z - girl.z) / gap) * (0.5 - gap));
    this.pos.x = me.x;
    this.pos.z = me.z;

    a.rest = this.stillFor > SIT_AFTER && dist < FAR + 0.5 ? 'sit' : 'idle';
    a.locomote(this.speed);

    if (this.speed < 0.05 && dist < FAR + 0.5) {
      this.barkIn -= dt;
      if (this.barkIn <= 0 && !a.busy) {
        this.barkIn = 7 + Math.random() * 8;
        audio.bark();
        void a.playOnce('bark');
      }
    }
    a.update(dt);
  }
}
