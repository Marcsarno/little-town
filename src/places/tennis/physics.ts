// Ball physics, ported line by line from the tennis game (Godot, branch
// claude/kids-tennis-phase-1-dlmh5q): kids-tennis/project/core/court_spec.gd, ball_sim.gd and
// shot_solver.gd. Same constants, same fixed 1/120 s step, same exact-contact bounce and net test,
// so the tuning the user's daughter played carries over. No three.js here: it runs the same in the
// game, the solver and the tests.
//
// Axes as in the Godot game and in Little Town's tennis scene: Y up, the net along X at z = 0,
// side 0 (Arianna, near the camera) owns z > 0 and hits toward -z; side 1 (the coach) owns z < 0.

export interface V3 { x: number; y: number; z: number }
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
const copy = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });

// ------------------------------------------------------------------ court_spec.gd
export class CourtSpec {
  halfLen = 6.0;   // court.ts LAYOUT (docs/places/tennis.md)
  halfW = 3.0;
  netH = 0.72;

  static sideSign(side: number) {
    return side === 0 ? 1 : -1;
  }

  /** True if a bounce at p is inside the half owned by `side`. Lines count as in. */
  isIn(p: V3, side: number) {
    const s = CourtSpec.sideSign(side);
    return Math.abs(p.x) <= this.halfW + 0.06 && p.z * s >= 0 && Math.abs(p.z) <= this.halfLen + 0.06;
  }

  /** The service box a serve from `server` must land in, as [x0, z0, x1, z1]. */
  serveBox(server: number, fromRight: boolean): [number, number, number, number] {
    const s = CourtSpec.sideSign(server);
    const standX = s * (fromRight ? 1 : -1);
    const bx = -standX * this.halfW;
    const bz = -s * this.halfLen * 0.5;
    return [Math.min(0, bx), Math.min(0, bz), Math.max(0, bx), Math.max(0, bz)];
  }

  serveX(server: number, fromRight: boolean) {
    return CourtSpec.sideSign(server) * (fromRight ? 1 : -1) * 0.9;
  }

  static inBox(p: V3, box: [number, number, number, number]) {
    const LINE = 0.06;
    return p.x >= box[0] - LINE && p.x <= box[2] + LINE && p.z >= box[1] - LINE && p.z <= box[3] + LINE;
  }
}

// ------------------------------------------------------------------ ball_sim.gd
export const GRAVITY = 12.0;
export const RADIUS = 0.09;
export const DRAG = 0.012;
export const MAGNUS = 0.004;
export const RESTITUTION = 0.75;
export const SPIN_KICK = 0.03;
export const DT = 1 / 120;
export const EV_NONE = 0, EV_BOUNCE = 1, EV_NET = 2;

export class BallSim {
  friction = 0.8;
  pos = v3();
  vel = v3();
  spin = v3();
  bounces = 0;
  netHit = false;
  time = 0;
  /** Ball height when it last crossed the net plane, -1 if it has not. */
  netCrossY = -1;
  /** Exact time of the last bounce (inside the step). */
  contactTime = 0;

  constructor(readonly court: CourtSpec) {}

  launch(p: V3, v: V3, w: V3) {
    this.pos = copy(p);
    this.vel = copy(v);
    this.spin = copy(w);
    this.bounces = 0;
    this.netHit = false;
    this.time = 0;
    this.netCrossY = -1;
  }

  clone() {
    const s = new BallSim(this.court);
    s.friction = this.friction;
    s.pos = copy(this.pos);
    s.vel = copy(this.vel);
    s.spin = copy(this.spin);
    s.bounces = this.bounces;
    s.netHit = this.netHit;
    s.time = this.time;
    s.netCrossY = this.netCrossY;
    s.contactTime = this.contactTime;
    return s;
  }

  /** One fixed step (semi-implicit Euler); returns the event that happened. */
  step(): number {
    const prev = copy(this.pos);
    const v = this.vel, w = this.spin;
    const sp = Math.hypot(v.x, v.y, v.z);
    // acc = (0,-G,0) - DRAG*|v|*v + MAGNUS * (spin x vel)
    const ax = -DRAG * sp * v.x + MAGNUS * (w.y * v.z - w.z * v.y);
    const ay = -GRAVITY - DRAG * sp * v.y + MAGNUS * (w.z * v.x - w.x * v.z);
    const az = -DRAG * sp * v.z + MAGNUS * (w.x * v.y - w.y * v.x);
    v.x += ax * DT; v.y += ay * DT; v.z += az * DT;
    const p = this.pos;
    p.x += v.x * DT; p.y += v.y * DT; p.z += v.z * DT;
    this.time += DT;
    let ev = EV_NONE;

    if (!this.netHit && prev.z !== p.z && (prev.z > 0) !== (p.z > 0)) {
      const k = prev.z / (prev.z - p.z);
      const y = prev.y + (p.y - prev.y) * k;
      const x = prev.x + (p.x - prev.x) * k;
      this.netCrossY = y;
      if (y < this.court.netH + RADIUS * 0.5 && Math.abs(x) < this.court.halfW + 0.5) {
        const back = prev.z > 0 ? 1 : -1;
        this.pos = v3(x, y, back * (RADIUS + 0.02));
        this.vel = v3(v.x * 0.15, Math.min(v.y, 0) * 0.3, -v.z * 0.06);
        this.spin = v3();
        this.netHit = true;
        ev = EV_NET;
      }
    }

    const q = this.pos, u = this.vel;
    if (q.y < RADIUS && u.y < 0) {
      // the exact contact point, so landing spots are not quantised by the step
      let backK = 0;
      if (prev.y > q.y && prev.y >= RADIUS) {
        backK = (RADIUS - q.y) / (prev.y - q.y);
        q.x += (prev.x - q.x) * backK;
        q.y += (prev.y - q.y) * backK;
        q.z += (prev.z - q.z) * backK;
      }
      this.contactTime = this.time - backK * DT;
      q.y = RADIUS;
      let hx = u.x, hz = u.z;
      let top = 0;
      const hl = Math.hypot(hx, hz);
      if (hl * hl > 0.0001) {
        const nx = hx / hl, nz = hz / hl;
        // spin . (UP x hn), UP x (nx,0,nz) = (nz, 0, -nx)
        top = this.spin.x * nz - this.spin.z * nx;
        hx = hx * this.friction + nx * top * SPIN_KICK;
        hz = hz * this.friction + nz * top * SPIN_KICK;
      }
      const k = Math.min(1.12, Math.max(0.8, 1 + top * 0.002));
      this.vel = v3(hx, -u.y * RESTITUTION * k, hz);
      this.spin = v3(this.spin.x * 0.5, this.spin.y * 0.5, this.spin.z * 0.5);
      this.bounces++;
      if (ev === EV_NONE) ev = EV_BOUNCE;
    }
    return ev;
  }
}

// ------------------------------------------------------------------ shot_solver.gd
/** Spin vector for a signed amount in rad/s: positive is topspin, negative is slice. */
export function spinVec(vel: V3, amount: number): V3 {
  const l = Math.hypot(vel.x, vel.z);
  if (l * l < 1e-6) return v3();
  return v3((vel.z / l) * amount, 0, (-vel.x / l) * amount);
}

/** Flies a ball until its first bounce or the net. */
export function fly(court: CourtSpec, from: V3, vel: V3, spinAmount: number, friction = 0.8) {
  const s = new BallSim(court);
  s.friction = friction;
  s.launch(from, vel, spinVec(vel, spinAmount));
  while (s.time < 8) if (s.step() !== EV_NONE) break;
  return { pos: s.pos, time: s.netHit ? s.time : s.contactTime, net: s.netHit, clear: s.netCrossY };
}

export interface Solution { vel: V3; spin: V3; land: V3; time: number; net: boolean }

/**
 * Launch velocity so the first bounce is at `target` after about `flight` seconds: the drag-free
 * answer, then simulate-and-adjust passes; if the arc would not clear the net, the flight time is
 * raised until it does (so a solved shot always goes over).
 */
export function solve(court: CourtSpec, from: V3, target: V3, flight: number, spinAmount: number): Solution {
  const g = GRAVITY;
  const to = v3(target.x, RADIUS, target.z);
  const crosses = (from.z > 0) !== (to.z > 0);
  let t = Math.max(flight, 0.25);
  let out!: Solution;
  for (let attempt = 0; attempt < 10; attempt++) {
    const v = v3((to.x - from.x) / t, (to.y - from.y) / t + 0.5 * g * t, (to.z - from.z) / t);
    let r = fly(court, from, v, spinAmount);
    for (let i = 0; i < 12; i++) {
      r = fly(court, from, v, spinAmount);
      if (r.net) {
        v.x *= 1.05;
        v.z *= 1.05;
        continue;
      }
      const ex = to.x - r.pos.x, ez = to.z - r.pos.z, te = t - r.time;
      if (Math.hypot(ex, ez) < 0.005 && Math.abs(te) < 0.004) break;
      v.x += ex / r.time;
      v.z += ez / r.time;
      v.y += 0.5 * g * te;
    }
    out = { vel: v, spin: spinVec(v, spinAmount), land: r.pos, time: r.time, net: r.net };
    if (!r.net && (!crosses || r.clear >= court.netH + 0.25)) break;
    t *= 1.12;
  }
  return out;
}

export interface Prediction {
  net: boolean;
  hasLand: boolean; land: V3; landT: number;
  hasHit: boolean; hit: V3; hitT: number;
  secondT: number;
}

/**
 * Looks ahead from a live ball (times on the ball's own clock). `hit` is where the receiver meets
 * the ball: the top of the arc after the bounce, or where it passes `maxZ` behind the baseline.
 */
export function predict(sim: BallSim, maxZ: number): Prediction {
  const s = sim.clone();
  const d: Prediction = { net: false, hasLand: false, land: v3(), landT: 0, hasHit: false, hit: v3(), hitT: 0, secondT: 0 };
  const limit = s.time + 8;
  while (s.time < limit) {
    const vy = s.vel.y;
    const ev = s.step();
    if (ev === EV_NET) { d.net = true; break; }
    if (ev === EV_BOUNCE) {
      if (!d.hasLand) {
        d.hasLand = true;
        d.land = copy(s.pos);
        d.landT = s.time;
      } else {
        d.secondT = s.time;
        if (!d.hasHit) { d.hasHit = true; d.hit = copy(s.pos); d.hitT = s.time; }
        break;
      }
    } else if (d.hasLand && !d.hasHit) {
      if ((vy > 0 && s.vel.y <= 0) || Math.abs(s.pos.z) >= Math.max(maxZ, Math.abs(d.land.z) + 0.7)) {
        d.hasHit = true;
        d.hit = copy(s.pos);
        d.hitT = s.time;
      }
    }
  }
  return d;
}

// ------------------------------------------------------------------ added for the lesson
/**
 * A volley: where the ball crosses the plane z = `planeZ` before it bounces (new; the Godot game
 * had no volleys). Same Prediction shape, so the swing window code is shared.
 */
export function predictVolley(sim: BallSim, planeZ: number): Prediction {
  const s = sim.clone();
  const d: Prediction = { net: false, hasLand: false, land: v3(), landT: 0, hasHit: false, hit: v3(), hitT: 0, secondT: 0 };
  const sign = Math.sign(planeZ - s.pos.z) || 1;
  const limit = s.time + 6;
  while (s.time < limit) {
    const ev = s.step();
    if (ev === EV_NET) { d.net = true; break; }
    if ((s.pos.z - planeZ) * sign >= 0 && !d.hasHit) {
      d.hasHit = true;
      d.hit = copy(s.pos);
      d.hitT = s.time;
    }
    if (ev === EV_BOUNCE) {
      if (!d.hasLand) { d.hasLand = true; d.land = copy(s.pos); d.landT = s.time; }
      else { d.secondT = s.time; break; }
    }
  }
  return d;
}

/**
 * Launch velocity so the ball passes through `through` about `t` seconds after leaving `from`
 * (before any bounce): used by the coach to feed volleys at her racket height.
 */
export function solveThrough(court: CourtSpec, from: V3, through: V3, t: number): V3 {
  const v = v3((through.x - from.x) / t, (through.y - from.y) / t + 0.5 * GRAVITY * t, (through.z - from.z) / t);
  const sign = Math.sign(through.z - from.z) || 1;
  for (let i = 0; i < 10; i++) {
    const s = new BallSim(court);
    s.launch(from, v, v3());
    while (s.time < 6 && (s.pos.z - through.z) * sign < 0) s.step();
    const ex = through.x - s.pos.x, ey = through.y - s.pos.y, te = t - s.time;
    if (Math.abs(ex) < 0.01 && Math.abs(ey) < 0.01 && Math.abs(te) < 0.01) break;
    v.x += ex / Math.max(s.time, 0.1);
    v.y += ey / Math.max(s.time, 0.1);
    v.z *= s.time / t;
  }
  return v;
}
