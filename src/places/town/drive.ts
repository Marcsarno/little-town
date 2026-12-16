// Arcade driving for an 8-year-old, after the city game's "stick = where you want to go" mode
// (city-clone/viewer/index.html, stickDrive 1), simplified: the stick points where she wants to go on
// the screen; the car turns that way at a gentle rate and rolls at a speed set by how far she
// pushes, easing off for sharp turns. No throttle, no brake, no reverse to learn. The car is a
// circle for collisions, so it always slides along walls and can always turn; bumps are soft
// "boings"; near the edge of the world it is steered back in.
import type { Stick } from '../../core/input';
import { angleDelta, clamp, damp, Spring } from '../../core/tween';
import type { World } from '../../game/collision';

export const TUNE = {
  top: 5.5,        // m/s at a full push
  accel: 2.4,      // m/s² speeding up (0 -> top in about 2.3 s)
  ease: 4.0,       // m/s² slowing down to a lower wanted speed
  coast: 3.2,      // m/s² rolling to a stop with the stick let go
  dead: 0.15,      // stick dead zone
  minPush: 0.35,   // share of top speed at the smallest push past the dead zone
  turnRate: 2.6,   // 1/s: how fast the heading closes in on the stick direction
  radius: 1.6,     // m: tightest turning circle radius
  maxYaw: 1.7,     // rad/s at any speed
  creep: 0.5,      // m/s of "virtual speed" that still lets the car turn when nearly stopped
  edge: 6,         // m from the edge of the world where the car is turned back in
  bump: 1.2,       // m/s: hitting something faster than this goes boing
};

export interface DriveEvents {
  boing(strength: number): void;
}

export class CarDriver {
  x = 0;
  z = 0;
  /** heading, 0 = +Z (south), like every yaw in the game */
  yaw = 0;
  /** forward speed, m/s */
  v = 0;
  /** turning rate, rad/s (for the wheels, steering wheel and body roll) */
  yawRate = 0;
  /** real ground speed after collisions */
  real = 0;
  /** distance rolled this step (signed), for the wheel spin */
  rolled = 0;
  steerVis = 0;
  roll = new Spring(0, 1.6, 0.45);
  pitch = new Spring(0, 1.8, 0.4);
  contact = false;
  private boingCool = 0;
  /** last wanted heading (the test hooks read it) */
  aim = 0;
  /** while held the stick is ignored and the car is slowed to a stop (arriving, people getting in/out) */
  hold = false;
  /** a point the car is pulled to while held (parking in a ring), or null */
  pull: { x: number; z: number; yaw: number | null } | null = null;
  /**
   * Auto-drive (nav.ts): the heading and speed the car wants this frame instead of the stick, or null. The car
   * still turns and speeds up exactly as with the stick (same turning circle, same easing), so it looks the same.
   */
  auto: { yaw: number; speed: number } | null = null;

  constructor(private world: World, private bounds: [number, number, number, number], private ev: DriveEvents) {}

  get radius() {
    return this.world.radius;
  }

  place(x: number, z: number, yaw: number) {
    const p = this.world.nearestFree(x, z);
    this.x = p.x;
    this.z = p.z;
    this.yaw = yaw;
    this.v = 0;
    this.yawRate = 0;
  }

  update(dt: number, stick: Stick) {
    const T = TUNE;
    let push = this.hold ? 0 : Math.min(1, Math.hypot(stick.x, stick.y));
    let want = 0;
    let wantYaw = this.yaw;
    if (this.auto && !this.hold) {
      push = 1;
      wantYaw = this.auto.yaw;
      const ang = Math.abs(angleDelta(this.yaw, wantYaw));
      want = Math.min(T.top, this.auto.speed) * (0.38 + 0.62 * Math.cos(Math.min(ang, Math.PI / 2)));
    } else if (push > T.dead) {
      // stick right = east (+X), stick up = north (-Z): the camera always looks north
      let dx = stick.x, dz = -stick.y;
      // the edge of the world: blend the wish toward the inside
      const [x0, z0, x1, z1] = this.bounds;
      const inX = this.x - x0 < T.edge ? 1 - (this.x - x0) / T.edge : this.x > x1 - T.edge ? -(1 - (x1 - this.x) / T.edge) : 0;
      const inZ = this.z - z0 < T.edge ? 1 - (this.z - z0) / T.edge : this.z > z1 - T.edge ? -(1 - (z1 - this.z) / T.edge) : 0;
      const len = Math.hypot(dx, dz);
      dx /= len; dz /= len;
      if ((inX && dx * inX < 0) || (inZ && dz * inZ < 0)) {
        dx += inX * 1.6;
        dz += inZ * 1.6;
        push *= 0.7;
      }
      wantYaw = Math.atan2(dx, dz);
      const k = (push - T.dead) / (1 - T.dead);
      const ang = Math.abs(angleDelta(this.yaw, wantYaw));
      want = T.top * (T.minPush + (1 - T.minPush) * k) * (0.38 + 0.62 * Math.cos(Math.min(ang, Math.PI / 2)));
    }
    this.aim = wantYaw;

    // speed: gentle up, gentle down
    const rate = want > this.v ? T.accel : push > T.dead ? T.ease : T.coast;
    const before = this.v;
    this.v += clamp(want - this.v, -rate * dt, rate * dt);
    if (this.hold && this.pull) {
      // parking: come to a soft stop on the spot
      const dx = this.pull.x - this.x, dz = this.pull.z - this.z;
      const d = Math.hypot(dx, dz);
      this.v = Math.min(this.v, Math.max(0, d * 1.2));
      if (d > 0.02) {
        const k = damp(2.2, dt);
        this.world.move(this as unknown as { x: number; z: number }, dx * k, dz * k);
      }
      if (this.pull.yaw !== null) this.yaw += angleDelta(this.yaw, this.pull.yaw) * damp(2.5, dt);
    }
    const accel = (this.v - before) / Math.max(dt, 1e-4);

    // turning: close in on the wished heading, never faster than the turning circle allows
    let yr = 0;
    if (push > T.dead) {
      const d = angleDelta(this.yaw, wantYaw);
      const cap = Math.min(T.maxYaw, (Math.abs(this.v) + T.creep) / T.radius);
      yr = clamp(d * T.turnRate, -cap, cap);
    }
    this.yawRate += (yr - this.yawRate) * damp(10, dt);
    this.yaw += this.yawRate * dt;
    this.steerVis += (clamp(this.yawRate / 1.2, -1, 1) - this.steerVis) * damp(8, dt);

    // move with sliding
    const step = this.v * dt;
    const sx = Math.sin(this.yaw) * step, sz = Math.cos(this.yaw) * step;
    const p = { x: this.x, z: this.z };
    this.world.move(p, sx, sz);
    const mx = p.x - this.x, mz = p.z - this.z;
    const moved = Math.hypot(mx, mz);
    this.real = moved / Math.max(dt, 1e-4);
    this.rolled = Math.sign(this.v) * moved;
    const blocked = Math.abs(step) > 1e-3 && moved < Math.abs(step) * 0.7;
    this.boingCool -= dt;
    if (blocked && !this.contact && Math.abs(this.v) > T.bump && this.boingCool <= 0) {
      this.ev.boing(Math.min(1, Math.abs(this.v) / T.top));
      this.pitch.kick(0.45 * Math.min(1, Math.abs(this.v) / T.top));
      this.boingCool = 0.6;
    }
    this.contact = blocked;
    if (blocked) {
      // soft: lose speed, and turn a little toward the way the car can slide
      this.v *= Math.exp(-3 * dt);
      if (moved > Math.abs(step) * 0.15) this.yaw += angleDelta(this.yaw, Math.atan2(mx, mz)) * damp(2.5, dt);
    }
    this.x = p.x;
    this.z = p.z;

    // body: lean out of turns, dip when speeding up or slowing down
    this.roll.target = clamp(this.yawRate * this.v * 0.022, -0.08, 0.08);
    this.pitch.target = clamp(-accel * 0.012, -0.04, 0.04);
    this.roll.step(dt);
    this.pitch.step(dt);
  }
}
