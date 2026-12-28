// Arianna under the player's thumb. The joystick moves her relative to the screen (the home camera
// always looks north, so stick right = east, stick up = north); under half a push she walks, above
// she runs. She collides as a 0.25 m circle with the house.
import type { Stick } from '../core/input';
import { audio } from '../core/audio';
import { clamp, damp, lerp } from '../core/tween';
import type { Actor } from './actor';
import type { World } from './collision';

const DEAD = 0.12;
const ACCEL = 10;          // 1/s: how fast speed follows the stick
const STRIDE_WALK = 0.366; // m between footsteps: her walk's step and her run's (docs/CLIPS_HANDOFF.md)
const STRIDE_RUN = 0.634;
const MIN_WALK = 1.0;      // m/s
const MIN_RUN = 2.4;

export class Player {
  /** While locked (cheering, fading out) the stick is ignored. */
  locked = false;
  /** While scripted (an activity) the actor is driven from outside: only its animation runs here. */
  scripted = false;
  /** A cap on how fast the stick moves her (m/s): a quest's tiptoe. Infinity: none. */
  maxSpeed = Infinity;
  private vx = 0;
  private vz = 0;
  private stride = 0;
  /** Which half of her step she is in (0 the left foot is down, 1 the right, -1 standing). */
  private foot = -1;

  constructor(readonly actor: Actor, private world: World) {}

  get pos() {
    return this.actor.object.position;
  }

  /**
   * How fast she moves. The sidecar speeds only set how fast the clips play (no foot sliding);
   * she never moves slower than a lively 8-year-old (the first real model's clips are slow).
   */
  get walkSpeed() {
    return Math.max(this.actor.clip('walk').speed ?? 0, MIN_WALK);
  }
  get runSpeed() {
    return Math.max(this.actor.clip('run').speed ?? 0, MIN_RUN);
  }

  /** Speed for a stick push: 0..walk across the first half, walk..run across the second. */
  speedFor(push: number) {
    if (push < DEAD) return 0;
    const k = (push - DEAD) / (1 - DEAD);
    return k < 0.5 ? lerp(0.35, this.walkSpeed, k / 0.5) : lerp(this.walkSpeed, this.runSpeed, (k - 0.5) / 0.5);
  }

  place(x: number, z: number, yaw = this.actor.yaw) {
    const p = this.world.nearestFree(x, z);
    this.pos.set(p.x, 0, p.z);
    this.actor.yaw = yaw;
    this.vx = this.vz = 0;
  }

  update(dt: number, stick: Stick) {
    if (this.scripted) {
      this.vx = this.vz = 0;
      this.actor.update(dt);
      return;
    }
    const push = this.locked ? 0 : clamp(Math.hypot(stick.x, stick.y));
    const speed = Math.min(this.maxSpeed, this.speedFor(push));
    const dx = push > 0 ? stick.x / Math.hypot(stick.x, stick.y) : 0;
    const dz = push > 0 ? -stick.y / Math.hypot(stick.x, stick.y) : 0;
    const k = damp(ACCEL, dt);
    this.vx += (dx * speed - this.vx) * k;
    this.vz += (dz * speed - this.vz) * k;
    const v = Math.hypot(this.vx, this.vz);
    if (v < 0.02 && speed === 0) this.vx = this.vz = 0;

    const before = { x: this.pos.x, z: this.pos.z };
    const p = this.world.move({ x: this.pos.x, z: this.pos.z }, this.vx * dt, this.vz * dt);
    this.pos.x = p.x;
    this.pos.z = p.z;
    const real = Math.hypot(p.x - before.x, p.z - before.z) / Math.max(dt, 1e-6);

    if (push > 0) this.actor.turnTo(Math.atan2(dx, dz), dt, 14);
    // animate at the speed she really moves (sliding along a wall slows the feet)
    this.actor.locomote(v > 0.05 ? Math.min(v, Math.max(real, v * 0.5)) : 0);

    const run = v > (this.walkSpeed + this.runSpeed) / 2;
    this.actor.update(dt);
    // a footstep is heard as the foot comes down (twice a cycle, just after it was furthest in front)
    const at = real > 0.2 ? this.actor.footPhase() : -1;
    if (at >= 0) {
      const half = Math.floor(((at - (run ? 0.05 : 0.01) + 1) % 1) * 2);
      if (half !== this.foot && this.foot >= 0) audio.step(run ? 1 : 0);
      this.foot = half;
      this.stride = 0;
    } else {
      this.foot = -1;
      this.stride += real * dt;
      if (this.stride > (run ? STRIDE_RUN : STRIDE_WALK)) {
        this.stride = 0;
        audio.step(run ? 1 : 0);
      }
    }
  }
}
