// Auto-drive (docs/places/town.md "Auto-drive"): tap a place in "Where to?" (or Baxter's "Let's go!") and the car
// drives itself there along the roads, at a gentle speed, slowing for corners, and rolls into the place's parking
// ring so the usual "Go in" / "Get out" button shows, exactly as when she parks by hand.
//
// How the way is found:
//   1. Off the road (she drove onto the grass, or the car is on the home driveway): a breadth-first search over a
//      0.5 m grid round the car (cells the car's circle fits in, tested with World.overlap) to the nearest cell on a
//      road, then string-pulled to a few straight legs. Never through a building, a fence or the pond.
//   2. On the road: the road graph's shortest way (RoadGraph.route, Dijkstra over crossings), centre lines.
//   3. The last leg from the road to the place's parking spot (the home driveway is 6.5 m off Main).
// Following: pure pursuit (aim at a point 2-4 m further along the way), the speed wish limited by every corner
// ahead (sharper corner, slower) and by the end of the way; the car itself (drive.ts) turns and eases exactly as
// with the stick. The joystick wins at once: the scene stops auto-drive the moment a finger is on it.
// Never stuck: no progress for 4 s re-plans from where the car is; a third time it fades out, puts the car on the
// road facing the way, fades back in and goes on.
import type { P2, World } from '../../game/collision';
import { angleDelta } from '../../core/tween';
import { onRoad, type RoadGraph, type TownData } from './data';

export interface NavGoal { id: string; name: string; icon: string; color: string; x: number; z: number }

/** Gentle top speed (the stick's is 5.5 m/s). */
export const AUTO_CRUISE = 4.2;
const CORNER_V = 2.2;      // m/s through a right-angle corner
const DECEL = 2.0;         // m/s² planned slowing down
const STUCK_S = 4;         // s without 1 m of progress: re-plan (a U-turn at the start takes about 3)
const OFF_PATH = 4.5;      // m from the way: re-plan
const CELL = 0.5;
const SEARCH = 40;         // m: how far the off-road search looks for a road
const FADE_S = 0.35;

export class AutoDrive {
  goal: NavGoal | null = null;
  active = false;
  /** The way: first point = where the car was when it was planned. */
  path: P2[] = [];
  private seg = 0;
  private cum: number[] = [];
  private best = Infinity;
  private stuckT = 0;
  private tries = 0;
  /** The rescue fade: 'out' (to white), then the car is put on the road, then 'in'. */
  private fadeT = -1;
  private rescueAt: { x: number; z: number; yaw: number } | null = null;
  /** For tests and the report: what happened (start, replan, rescue, stop). */
  readonly log: string[] = [];
  /** Seconds since start (tests read the time each trip takes). */
  time = 0;
  replans = 0;
  rescues = 0;
  /** Remaining way (m) as last measured. */
  remain = 0;

  constructor(private world: World, private graph: RoadGraph, private data: TownData, private carR: number, private place: (x: number, z: number, yaw: number) => void) {}

  /** How white the screen is (the rescue fade), 0..1. */
  get fade() {
    if (this.fadeT < 0) return 0;
    return this.fadeT < FADE_S ? this.fadeT / FADE_S : Math.max(0, 1 - (this.fadeT - FADE_S) / FADE_S);
  }

  start(goal: NavGoal, car: P2) {
    this.goal = goal;
    this.active = true;
    this.time = 0;
    this.tries = 0;
    this.replans = 0;
    this.rescues = 0;
    this.fadeT = -1;
    this.plan(car);
    this.log.push(`start ${goal.id}`);
  }

  stop(why: string) {
    if (!this.active) return;
    this.active = false;
    this.fadeT = -1;
    this.log.push(`stop ${why}`);
    if (this.log.length > 40) this.log.splice(0, this.log.length - 40);
  }

  /** Way points from the car to the goal (off-road leg, roads, the last leg to the parking spot). */
  plan(car: P2) {
    const g = this.goal!;
    const pts: P2[] = [{ x: car.x, z: car.z }];
    let from: P2 = car;
    if (!onRoad(this.data, car.x, car.z, -0.6)) {
      const leg = this.toRoad(car);
      if (leg.length) { pts.push(...leg); from = leg[leg.length - 1]; }
    }
    // the goal off the road (the home driveway): its last leg is planned too
    for (const p of this.graph.route(from, { x: g.x, z: g.z })) pts.push(p);
    // drop points on top of each other
    this.path = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.3);
    this.cum = [0];
    for (let i = 1; i < this.path.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.path[i].x - this.path[i - 1].x, this.path[i].z - this.path[i - 1].z));
    this.seg = 0;
    this.best = Infinity;
    this.stuckT = 0;
  }

  /** The total length of the way as planned (m). */
  get length() {
    return this.cum[this.cum.length - 1] ?? 0;
  }

  /** Is the car's circle free here (a little margin)? */
  private free(x: number, z: number) {
    const [x0, z0, x1, z1] = this.world.bounds;
    if (x < x0 + this.carR || x > x1 - this.carR || z < z0 + this.carR || z > z1 - this.carR) return false;
    return this.world.overlap(x, z, this.carR + 0.05) === 0;
  }

  /** A straight drive from a to b touches nothing. */
  private clear(a: P2, b: P2) {
    const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 0.25));
    for (let k = 1; k <= n; k++) if (this.world.overlap(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, this.carR) > 0.02) return false;
    return true;
  }

  /** Off the road: the shortest way (grid search) to the nearest road, as a few straight legs. [] when none. */
  toRoad(from: P2): P2[] {
    const N = Math.ceil((2 * SEARCH) / CELL) + 1, H = (N - 1) / 2;
    const seen = new Int32Array(N * N).fill(-2);   // -2 unseen, -1 start, else the cell it came from
    const at = (id: number): P2 => ({ x: from.x + ((id % N) - H) * CELL, z: from.z + (Math.floor(id / N) - H) * CELL });
    const start = H * N + H;
    seen[start] = -1;
    const q = [start];
    let goal = -1;
    for (let h = 0; h < q.length && goal < 0; h++) {
      const id = q[h], i = id % N, j = (id - i) / N;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= N || b >= N) continue;
        const nid = b * N + a;
        if (seen[nid] !== -2) continue;
        const p = at(nid);
        if (!this.free(p.x, p.z)) { seen[nid] = -3; continue; }
        seen[nid] = id;
        if (onRoad(this.data, p.x, p.z, -1.0)) { goal = nid; break; }
        q.push(nid);
      }
    }
    if (goal < 0) return [];
    const cells: P2[] = [];
    for (let id = goal; id >= 0 && id !== start; id = seen[id]) cells.push(at(id));
    cells.reverse();
    // string pulling: as far along as the car can see in a straight line
    const out: P2[] = [];
    let a = from, k = 0;
    while (k < cells.length) {
      let far = k;
      while (far + 1 < cells.length && this.clear(a, cells[far + 1])) far++;
      out.push(cells[far]);
      a = cells[far];
      k = far + 1;
    }
    return out;
  }

  /** The point `s` metres along the way. */
  private along(s: number): P2 {
    const P = this.path, C = this.cum;
    if (s <= 0) return P[0];
    for (let i = 1; i < P.length; i++) {
      if (s <= C[i]) {
        const L = C[i] - C[i - 1] || 1, k = (s - C[i - 1]) / L;
        return { x: P[i - 1].x + (P[i].x - P[i - 1].x) * k, z: P[i - 1].z + (P[i].z - P[i - 1].z) * k };
      }
    }
    return P[P.length - 1];
  }

  /** Where the car is along the way (arc length) and how far it is from it. */
  private project(x: number, z: number) {
    const P = this.path;
    let best = { s: 0, d: Infinity, seg: this.seg };
    // look at the current piece and a few ahead (never back: a way that crosses itself does not confuse it)
    for (let i = this.seg; i < Math.min(P.length - 1, this.seg + 4); i++) {
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
      const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < best.d - 0.05) best = { s: this.cum[i] + Math.sqrt(L2) * t, d, seg: i };
    }
    this.seg = best.seg;
    return best;
  }

  /**
   * The steering wish for this frame (heading and speed), or null. `held`: the car is held (a quest line): no
   * steering and the stuck clock waits.
   */
  steer(dt: number, car: { x: number; z: number; yaw: number; v: number }, held = false): { yaw: number; speed: number } | null {
    if (!this.active || !this.goal || this.path.length < 2) return null;
    this.time += dt;
    // the rescue fade: hold still while white, put the car on the road at the darkest moment
    if (this.fadeT >= 0) {
      const before = this.fadeT;
      this.fadeT += dt;
      if (before < FADE_S && this.fadeT >= FADE_S && this.rescueAt) {
        const r = this.rescueAt;
        this.rescueAt = null;
        this.place(r.x, r.z, r.yaw);
        this.plan(r);
      }
      if (this.fadeT >= 2 * FADE_S) this.fadeT = -1;
      // while white the car waits; it drives on as the picture comes back
      if (this.fadeT >= 0 && this.fadeT < FADE_S) return { yaw: car.yaw, speed: 0 };
    }
    if (held) return null;
    return this.wish(car, dt);
  }

  private wish(car: { x: number; z: number; yaw: number; v: number }, dt = 0) {
    const pr = this.project(car.x, car.z);
    const total = this.length;
    this.remain = Math.max(0, total - pr.s);
    // progress and the never-stuck rules
    if (this.remain < this.best - 1) { if (this.best < Infinity) this.tries = 0; this.best = this.remain; this.stuckT = 0; }
    else this.stuckT += dt;
    if (pr.d > OFF_PATH) { this.replan(car, 'off the way'); return { yaw: car.yaw, speed: 0 }; }
    if (this.stuckT > STUCK_S) {
      this.tries++;
      if (this.tries >= 3) this.rescue(car);
      else this.replan(car, 'no progress');
      return { yaw: car.yaw, speed: 0 };
    }
    // aim a little further along the way (further when faster)
    const look = 2.2 + 0.45 * Math.abs(car.v);
    const aim = this.along(pr.s + look);
    let yaw = Math.atan2(aim.x - car.x, aim.z - car.z);
    if (Math.hypot(aim.x - car.x, aim.z - car.z) < 0.2) yaw = car.yaw;
    // speed: gentle, and slow enough for every corner ahead and for the end of the way
    let v = Math.min(AUTO_CRUISE, 1.2 + Math.sqrt(2 * 1.8 * this.remain));
    const P = this.path, C = this.cum;
    for (let i = Math.max(1, this.seg + 1); i < P.length - 1; i++) {
      const ahead = C[i] - pr.s;
      if (ahead > 16) break;
      if (ahead < -0.5) continue;
      const a1 = Math.atan2(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z), a2 = Math.atan2(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z);
      const turn = Math.abs(angleDelta(a1, a2));
      if (turn < 0.2) continue;
      const vc = AUTO_CRUISE - (AUTO_CRUISE - CORNER_V) * Math.min(1, turn / (Math.PI / 2));
      v = Math.min(v, Math.sqrt(vc * vc + 2 * DECEL * Math.max(0, ahead)));
    }
    return { yaw, speed: v };
  }

  private replan(car: P2, why: string) {
    this.replans++;
    this.log.push(`replan ${why}`);
    this.plan(car);
  }

  /** Last resort: fade out, put the car on the road just ahead along the way facing along it, fade back in. */
  private rescue(car: P2) {
    this.rescues++;
    this.tries = 0;
    this.log.push('rescue');
    // the first point of the way that is on a road and free, a few metres on
    const pr = this.project(car.x, car.z);
    let spot: P2 | null = null, s = pr.s + 3;
    for (; s < this.length; s += 1) {
      const p = this.along(s);
      if (onRoad(this.data, p.x, p.z, -1) && this.free(p.x, p.z)) { spot = p; break; }
    }
    if (!spot) { spot = this.path[this.path.length - 1]; s = this.length; }
    const next = this.along(Math.min(this.length, s + 2));
    const yaw = Math.hypot(next.x - spot.x, next.z - spot.z) > 0.1 ? Math.atan2(next.x - spot.x, next.z - spot.z) : 0;
    this.rescueAt = { x: spot.x, z: spot.z, yaw };
    this.fadeT = 0;
  }

  describe() {
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      active: this.active, goal: this.goal?.id ?? null, time: r2(this.time), remain: r2(this.remain), length: r2(this.length),
      replans: this.replans, rescues: this.rescues, fade: r2(this.fade), path: this.path.map((p) => ({ x: r2(p.x), z: r2(p.z) })), log: this.log.slice(-12),
    };
  }
}
