// 2-D (x, z) collision for walkers: a circle against the house's boxes (with rotation) and circles.
// Moves are cut into short sub-steps and pushed out after each, so a walker slides along walls and
// cannot tunnel through a thin one. A coarse walk grid on top gives paths around walls (Baxter,
// the elf's sparkle trail).
import type { Collider } from './house-data';

export interface P2 { x: number; z: number }

const SUB_STEP = 0.08;   // m per sub-step (well under the 0.25 m walker radius)
const ITER = 4;
const PINCH = 0.01;      // overlap left after push-out that counts as wedged (m)
const CELL = 0.2;        // walk grid cell size, m

interface Prepared {
  c: Collider;
  cos: number;
  sin: number;
  minX: number; maxX: number; minZ: number; maxZ: number;
}

/** Signed distance from a point to a collider's shape (negative inside) and the outward normal. */
function probe(p: Prepared, x: number, z: number, out: { d: number; nx: number; nz: number }) {
  const c = p.c;
  const dx = x - c.x, dz = z - c.z;
  if (c.t === 'circle') {
    const len = Math.hypot(dx, dz);
    out.d = len - c.r;
    if (len > 1e-9) { out.nx = dx / len; out.nz = dz / len; } else { out.nx = 1; out.nz = 0; }
    return out;
  }
  // into the box's frame (three.js rotation about Y: world = R(rot) * local)
  const lx = dx * p.cos - dz * p.sin;
  const lz = dx * p.sin + dz * p.cos;
  const hw = c.w / 2, hd = c.d / 2;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qz = Math.max(-hd, Math.min(hd, lz));
  let ex = lx - qx, ez = lz - qz;
  const len = Math.hypot(ex, ez);
  if (len > 1e-9) {
    out.d = len;
    ex /= len; ez /= len;
  } else {
    // inside: leave through the nearest face
    const fx = hw - Math.abs(lx), fz = hd - Math.abs(lz);
    if (fx < fz) { out.d = -fx; ex = Math.sign(lx) || 1; ez = 0; } else { out.d = -fz; ex = 0; ez = Math.sign(lz) || 1; }
  }
  // normal back to world
  out.nx = ex * p.cos + ez * p.sin;
  out.nz = -ex * p.sin + ez * p.cos;
  return out;
}

export class World {
  private items: Prepared[];
  private tmp = { d: 0, nx: 0, nz: 0 };
  // walk grid
  private gx0: number;
  private gz0: number;
  private cols: number;
  private rows: number;
  private blocked: Uint8Array;

  constructor(colliders: Collider[], readonly bounds: [number, number, number, number], readonly radius = 0.25) {
    this.items = colliders.map((c) => {
      const rot = c.t === 'box' ? c.rot || 0 : 0;
      let ex: number, ez: number;
      if (c.t === 'circle') ex = ez = c.r;
      else {
        const cs = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot));
        ex = (c.w / 2) * cs + (c.d / 2) * sn;
        ez = (c.w / 2) * sn + (c.d / 2) * cs;
      }
      return { c, cos: Math.cos(rot), sin: Math.sin(rot), minX: c.x - ex, maxX: c.x + ex, minZ: c.z - ez, maxZ: c.z + ez };
    });
    const [x0, z0, x1, z1] = bounds;
    this.gx0 = x0;
    this.gz0 = z0;
    this.cols = Math.max(1, Math.ceil((x1 - x0) / CELL));
    this.rows = Math.max(1, Math.ceil((z1 - z0) / CELL));
    this.blocked = new Uint8Array(this.cols * this.rows);
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < this.cols; i++)
        this.blocked[j * this.cols + i] = this.overlap(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL, radius + 0.03) > 0 ? 1 : 0;
  }

  /** Deepest overlap of a circle with any collider (0 = free). */
  overlap(x: number, z: number, r = this.radius) {
    let worst = 0;
    for (const p of this.items) {
      if (x + r < p.minX || x - r > p.maxX || z + r < p.minZ || z - r > p.maxZ) continue;
      const d = r - probe(p, x, z, this.tmp).d;
      if (d > worst) worst = d;
    }
    return worst;
  }

  /** Move a walker by (dx, dz) with sliding. Mutates and returns pos. */
  move(pos: P2, dx: number, dz: number, r = this.radius): P2 {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / SUB_STEP));
    const sx = dx / n, sz = dz / n;
    for (let s = 0; s < n; s++) {
      const px = pos.x, pz = pos.z;
      // Try the full step, then each axis alone; in a pinch (wedged between several colliders,
      // where push-out can only trade one overlap for another) stay put instead of sinking in.
      for (const [mx, mz] of [[sx, sz], [sx, 0], [0, sz]]) {
        pos.x = px + mx;
        pos.z = pz + mz;
        this.keepInside(pos, r);
        this.pushOut(pos, r);
        if (this.overlap(pos.x, pos.z, r) <= PINCH) break;
        pos.x = px;
        pos.z = pz;
      }
    }
    return pos;
  }

  /** Stay inside the house's outer rectangle (a safety net if the outer walls have a gap). */
  private keepInside(pos: P2, r: number) {
    const [x0, z0, x1, z1] = this.bounds;
    pos.x = Math.max(x0 + r, Math.min(x1 - r, pos.x));
    pos.z = Math.max(z0 + r, Math.min(z1 - r, pos.z));
  }

  private pushOut(pos: P2, r: number) {
    for (let k = 0; k < ITER; k++) {
      let any = false;
      for (const p of this.items) {
        if (pos.x + r < p.minX || pos.x - r > p.maxX || pos.z + r < p.minZ || pos.z - r > p.maxZ) continue;
        const h = probe(p, pos.x, pos.z, this.tmp);
        const pen = r - h.d;
        if (pen > 1e-5) {
          pos.x += h.nx * pen;
          pos.z += h.nz * pen;
          any = true;
        }
      }
      if (!any) return;
    }
  }

  // ------------------------------------------------------------------ walk grid
  private cellOf(x: number, z: number) {
    const i = Math.floor((x - this.gx0) / CELL), j = Math.floor((z - this.gz0) / CELL);
    return { i: Math.max(0, Math.min(this.cols - 1, i)), j: Math.max(0, Math.min(this.rows - 1, j)) };
  }
  private centre(i: number, j: number): P2 {
    return { x: this.gx0 + (i + 0.5) * CELL, z: this.gz0 + (j + 0.5) * CELL };
  }

  /** The nearest walkable point to (x, z) (the point itself if it is free). */
  nearestFree(x: number, z: number): P2 {
    const p = { x, z };
    this.keepInside(p, this.radius);
    if (p.x === x && p.z === z && this.overlap(x, z) === 0) return p;
    const s = this.cellOf(x, z);
    const seen = new Uint8Array(this.blocked.length);
    const queue = [s.j * this.cols + s.i];
    seen[queue[0]] = 1;
    for (let h = 0; h < queue.length; h++) {
      const id = queue[h];
      const i = id % this.cols, j = (id - i) / this.cols;
      if (!this.blocked[id]) return this.centre(i, j);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= this.cols || b >= this.rows) continue;
        const nid = b * this.cols + a;
        if (!seen[nid]) { seen[nid] = 1; queue.push(nid); }
      }
    }
    return p;
  }

  /** True if a walker can go straight from a to b (checked on the walk grid, slightly cautious). */
  clearLine(a: P2, b: P2) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(len / (CELL * 0.5)));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const c = this.cellOf(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
      if (this.blocked[c.j * this.cols + c.i]) return false;
    }
    return true;
  }

  /** A* over the walk grid; returns smoothed waypoints after `from` ending at `to` ([] if no way). */
  path(from: P2, to: P2): P2[] {
    const s = this.cellOf(from.x, from.z);
    const goal = this.nearestFree(to.x, to.z);
    const g = this.cellOf(goal.x, goal.z);
    const N = this.blocked.length;
    const start = s.j * this.cols + s.i, end = g.j * this.cols + g.i;
    const cost = new Float32Array(N).fill(Infinity);
    const prev = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heur = (id: number) => {
      const i = id % this.cols, j = (id - i) / this.cols;
      return Math.hypot(i - g.i, j - g.j);
    };
    const open: { id: number; f: number }[] = [{ id: start, f: heur(start) }];
    cost[start] = 0;
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (open[k].f < open[bi].f) bi = k;
      const { id } = open[bi];
      open[bi] = open[open.length - 1];
      open.pop();
      if (closed[id]) continue;
      closed[id] = 1;
      if (id === end) break;
      const i = id % this.cols, j = (id - i) / this.cols;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= this.cols || b >= this.rows) continue;
          const nid = b * this.cols + a;
          // the start cell may be blocked (standing against a wall); everything else must be free
          if (this.blocked[nid] || closed[nid]) continue;
          if (di && dj && (this.blocked[j * this.cols + a] || this.blocked[b * this.cols + i])) continue;
          const c = cost[id] + (di && dj ? Math.SQRT2 : 1);
          if (c < cost[nid]) {
            cost[nid] = c;
            prev[nid] = id;
            open.push({ id: nid, f: c + heur(nid) });
          }
        }
    }
    if (prev[end] < 0 && end !== start) return [];
    const cells: P2[] = [];
    for (let id = end; id !== start && id >= 0; id = prev[id]) {
      const i = id % this.cols;
      cells.push(this.centre(i, (id - i) / this.cols));
    }
    cells.reverse();
    cells.push(goal);
    // string pulling: go as far along the cells as can be seen in a straight line
    const out: P2[] = [];
    let at = from;
    let k = 0;
    while (k < cells.length) {
      let far = k;
      while (far + 1 < cells.length && this.clearLine(at, cells[far + 1])) far++;
      out.push(cells[far]);
      at = cells[far];
      k = far + 1;
    }
    return out;
  }
}
