// The town's sidecar (docs/PLACES.md, `models/town.json`): roads, places, spawns, colliders, pickups.
// A built-in copy of the starting layout is used until the real file exists. Every entry of a real
// file is checked on its own: a broken one gives one `[art]` warning and is skipped (or replaced by
// the built-in entry with the same id), never an error.
import type { Collider } from '../../game/house-data';
import type { P2 } from '../../game/collision';

export type XZ = [number, number];

export interface Road { id: string; a: XZ; b: XZ; width: number }
export interface PlaceSpot { id: string; name: string; door: XZ; park: XZ; yaw: number }
export interface Spawn { id: string; pos: XZ; yaw: number }
export interface Pickup { id: string; pos: XZ; kind: 'star' | 'squishy' }
/** Optional named areas: `park` = the green she can walk on ([x0, z0, x1, z1]). */
export interface Area { id: string; rect: [number, number, number, number] }

export interface TownData {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  roads: Road[];
  sidewalk: number;
  places: PlaceSpot[];
  spawns: Spawn[];
  colliders: Collider[];
  pickups: Pickup[];
  areas: Area[];
}

// ------------------------------------------------------------------ the starting layout (PLACES.md)
const ROADS: Road[] = [
  { id: 'main', a: [-55, 0], b: [55, 0], width: 7 },
  { id: 'north', a: [-55, -35], b: [55, -35], width: 7 },
  { id: 'south', a: [-55, 35], b: [55, 35], width: 7 },
  { id: 'west', a: [-55, -35], b: [-55, 35], width: 7 },
  { id: 'east', a: [55, -35], b: [55, 35], width: 7 },
  { id: 'mid', a: [0, -35], b: [0, 35], width: 7 },
];

const PLACES: PlaceSpot[] = [
  { id: 'home', name: 'Home', door: [-29.8, -9.0], park: [-21.3, -6.5], yaw: 0 },
  { id: 'tennis', name: 'Tennis Club', door: [28, -9], park: [28, -1.75], yaw: 0 },
  { id: 'park', name: 'The Park', door: [10, -7], park: [10, -1.75], yaw: 0 },
  { id: 'dojo', name: 'Jiu-Jitsu Gym', door: [-36, 9], park: [-36, 1.75], yaw: 3.1416 },
  { id: 'squishy_shop', name: 'Squishy Shop', door: [-14, 9], park: [-14, 1.75], yaw: 3.1416 },
  { id: 'school', name: 'School', door: [28, 9], park: [28, 1.75], yaw: 3.1416 },
];

export const BUILTIN_PARK_AREA: Area = { id: 'park', rect: [5.2, -29.5, 20.5, -3.6] };

export function builtinTown(): TownData {
  return {
    bounds: { minX: -62, maxX: 62, minZ: -42, maxZ: 42 },
    roads: ROADS.map((r) => ({ ...r, a: [...r.a] as XZ, b: [...r.b] as XZ })),
    sidewalk: 2,
    places: PLACES.map((p) => ({ ...p, door: [...p.door] as XZ, park: [...p.park] as XZ })),
    spawns: [{ id: 'home_driveway', pos: [-21.3, -7.5], yaw: 0 }],
    colliders: [],   // the grey-box builder adds the colliders of what it draws
    pickups: [],     // filled by defaultPickups() once the roads are known
    areas: [{ ...BUILTIN_PARK_AREA, rect: [...BUILTIN_PARK_AREA.rect] as Area['rect'] }],
  };
}

// ------------------------------------------------------------------ validation
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isXZ = (v: unknown): v is XZ => Array.isArray(v) && v.length >= 2 && isNum(v[0]) && isNum(v[1]);
const str = (v: unknown) => (typeof v === 'string' && v.length ? v : null);

function checkCollider(c: unknown): Collider | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  if (o.t === 'circle' && isNum(o.x) && isNum(o.z) && isNum(o.r) && o.r > 0) return { t: 'circle', x: o.x, z: o.z, r: o.r };
  if (o.t === 'box' && isNum(o.x) && isNum(o.z) && isNum(o.w) && isNum(o.d) && o.w > 0 && o.d > 0)
    return { t: 'box', x: o.x, z: o.z, w: o.w, d: o.d, rot: isNum(o.rot) ? o.rot : 0 };
  return null;
}

/**
 * Read a town.json. Returns null (with one warning) if it is not usable as a whole (no roads or
 * no places); otherwise the data with every bad entry dropped or replaced, one warning each.
 */
export function readTown(raw: unknown, warn: (msg: string) => void): TownData | null {
  if (!raw || typeof raw !== 'object') {
    warn('town.json is not an object; using the built-in town');
    return null;
  }
  const j = raw as Record<string, unknown>;
  const base = builtinTown();
  const out = builtinTown();

  const b = j.bounds as Record<string, unknown> | undefined;
  if (b && isNum(b.minX) && isNum(b.maxX) && isNum(b.minZ) && isNum(b.maxZ) && b.maxX - b.minX > 20 && b.maxZ - b.minZ > 20)
    out.bounds = { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ };
  else warn('town.json: "bounds" missing or malformed; using the built-in bounds');

  if (isNum(j.sidewalk) && j.sidewalk >= 0 && j.sidewalk < 8) out.sidewalk = j.sidewalk;
  else if (j.sidewalk !== undefined) warn('town.json: "sidewalk" is not a number of metres; using 2');

  // roads
  out.roads = [];
  const roads = Array.isArray(j.roads) ? j.roads : [];
  roads.forEach((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    if (isXZ(o.a) && isXZ(o.b) && isNum(o.width) && o.width > 1 && Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) > 0.5)
      out.roads.push({ id: str(o.id) ?? `road${i}`, a: [o.a[0], o.a[1]], b: [o.b[0], o.b[1]], width: o.width });
    else warn(`town.json: roads[${i}]${o.id ? ` ("${o.id}")` : ''} is malformed (needs a, b, width); skipped`);
  });
  if (!out.roads.length) {
    warn('town.json has no usable roads; using the built-in town');
    return null;
  }

  // places: every built-in id stays reachable
  out.places = [];
  const places = Array.isArray(j.places) ? j.places : [];
  places.forEach((p, i) => {
    const o = (p ?? {}) as Record<string, unknown>;
    const id = str(o.id);
    if (id && isXZ(o.door) && isXZ(o.park)) {
      if (out.places.some((q) => q.id === id)) { warn(`town.json: places[${i}] repeats id "${id}"; skipped`); return; }
      out.places.push({ id, name: str(o.name) ?? base.places.find((q) => q.id === id)?.name ?? id, door: [o.door[0], o.door[1]], park: [o.park[0], o.park[1]], yaw: isNum(o.yaw) ? o.yaw : 0 });
    } else {
      const fb = id ? base.places.find((q) => q.id === id) : undefined;
      warn(`town.json: places[${i}]${id ? ` ("${id}")` : ''} is malformed (needs id, door, park)${fb ? '; using the built-in one' : '; skipped'}`);
      if (fb) out.places.push(fb);
    }
  });
  for (const p of base.places) if (!out.places.some((q) => q.id === p.id)) {
    warn(`town.json: place "${p.id}" missing; using the built-in one`);
    out.places.push(p);
  }

  // spawns
  out.spawns = [];
  const spawns = Array.isArray(j.spawns) ? j.spawns : [];
  spawns.forEach((s, i) => {
    const o = (s ?? {}) as Record<string, unknown>;
    if (str(o.id) && isXZ(o.pos)) out.spawns.push({ id: o.id as string, pos: [o.pos[0], o.pos[1]], yaw: isNum(o.yaw) ? o.yaw : 0 });
    else warn(`town.json: spawns[${i}] is malformed (needs id, pos); skipped`);
  });
  if (!out.spawns.some((s) => s.id === 'home_driveway')) {
    warn('town.json: spawn "home_driveway" missing; using the built-in one');
    out.spawns.push(base.spawns[0]);
  }

  // colliders
  out.colliders = [];
  const cols = Array.isArray(j.colliders) ? j.colliders : [];
  if (!Array.isArray(j.colliders)) warn('town.json: "colliders" missing; the car will not bump into anything');
  cols.forEach((c, i) => {
    const ok = checkCollider(c);
    if (ok) out.colliders.push(ok);
    else warn(`town.json: colliders[${i}] is malformed; skipped`);
  });

  // pickups
  out.pickups = [];
  const pk = Array.isArray(j.pickups) ? j.pickups : [];
  pk.forEach((p, i) => {
    const o = (p ?? {}) as Record<string, unknown>;
    const pos = isXZ(o.pos) ? o.pos : null;
    if (str(o.id) && pos) {
      const kind = o.kind === 'squishy' || o.kind === 'star' ? o.kind : i % 3 === 2 ? 'squishy' : 'star';
      out.pickups.push({ id: o.id as string, pos: [pos[0], pos[1]], kind });
    } else warn(`town.json: pickups[${i}] is malformed (needs id, pos); skipped`);
  });
  if (!out.pickups.length) out.pickups = defaultPickups(out);

  // areas (optional, an addition asked for in docs/places/town.md)
  out.areas = [];
  if (Array.isArray(j.areas)) (j.areas as unknown[]).forEach((a, i) => {
    const o = (a ?? {}) as Record<string, unknown>;
    const r = o.rect;
    if (str(o.id) && Array.isArray(r) && r.length === 4 && r.every(isNum)) out.areas.push({ id: o.id as string, rect: [r[0], r[1], r[2], r[3]] as Area['rect'] });
    else warn(`town.json: areas[${i}] is malformed (needs id, rect [x0, z0, x1, z1]); skipped`);
  });
  return out;
}

// ------------------------------------------------------------------ geometry helpers
export const roadLen = (r: Road) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);

/** Closest point on a road's centre line: t (0..1), the point and the distance. */
export function projectOnRoad(r: Road, x: number, z: number) {
  const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1];
  const L2 = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, ((x - r.a[0]) * dx + (z - r.a[1]) * dz) / L2));
  const px = r.a[0] + dx * t, pz = r.a[1] + dz * t;
  return { t, x: px, z: pz, d: Math.hypot(x - px, z - pz) };
}

/** Where two road centre lines cross (t on each), allowing ends that touch; null if they do not. */
export function crossing(r: Road, s: Road) {
  const ax = r.a[0], az = r.a[1], bx = r.b[0] - ax, bz = r.b[1] - az;
  const cx = s.a[0], cz = s.a[1], dx = s.b[0] - cx, dz = s.b[1] - cz;
  const den = bx * dz - bz * dx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * dz - (cz - az) * dx) / den;
  const u = ((cx - ax) * bz - (cz - az) * bx) / den;
  const eps1 = 0.5 / roadLen(r), eps2 = 0.5 / roadLen(s);
  if (t < -eps1 || t > 1 + eps1 || u < -eps2 || u > 1 + eps2) return null;
  return { t: Math.max(0, Math.min(1, t)), u: Math.max(0, Math.min(1, u)), x: ax + bx * t, z: az + bz * t };
}

/** Is a point on a road surface (with some margin)? */
export function onRoad(data: TownData, x: number, z: number, margin = 0) {
  return data.roads.some((r) => projectOnRoad(r, x, z).d < r.width / 2 + margin);
}

/** About 30 pickup spots along the roads, on alternating lanes, away from crossings and parking rings. */
export function defaultPickups(data: TownData): Pickup[] {
  const out: Pickup[] = [];
  const cuts = data.roads.map((r) => data.roads.filter((s) => s !== r).map((s) => crossing(r, s)).filter(Boolean).map((c) => c!.t));
  let n = 0;
  data.roads.forEach((r, ri) => {
    const L = roadLen(r);
    const dx = (r.b[0] - r.a[0]) / L, dz = (r.b[1] - r.a[1]) / L;
    const step = 11;
    for (let s = 7; s < L - 6; s += step) {
      const t = s / L;
      if (cuts[ri].some((c) => Math.abs(c - t) * L < 7)) continue;
      const lane = (n % 2 ? 1 : -1) * r.width / 4;
      const x = r.a[0] + dx * s - dz * lane, z = r.a[1] + dz * s + dx * lane;
      if (data.places.some((p) => Math.hypot(p.park[0] - x, p.park[1] - z) < 6)) continue;
      out.push({ id: `p${String(n).padStart(2, '0')}`, pos: [Math.round(x * 100) / 100, Math.round(z * 100) / 100], kind: n % 3 === 2 ? 'squishy' : 'star' });
      n++;
    }
  });
  return out;
}

// ------------------------------------------------------------------ routes along the roads
interface Node { x: number; z: number; edges: { to: number; len: number }[] }

/** A little road graph: crossings and road ends are nodes, road pieces between them are edges. */
export class RoadGraph {
  private nodes: Node[] = [];
  /** per road: its nodes sorted by t */
  private onRoad: { t: number; id: number }[][] = [];

  constructor(private data: TownData) {
    const add = (x: number, z: number) => {
      const near = this.nodes.findIndex((n) => Math.hypot(n.x - x, n.z - z) < 0.6);
      if (near >= 0) return near;
      this.nodes.push({ x, z, edges: [] });
      return this.nodes.length - 1;
    };
    data.roads.forEach((r) => {
      const list = [{ t: 0, id: add(r.a[0], r.a[1]) }, { t: 1, id: add(r.b[0], r.b[1]) }];
      for (const s of data.roads) {
        if (s === r) continue;
        const c = crossing(r, s);
        if (c) list.push({ t: c.t, id: add(c.x, c.z) });
      }
      list.sort((p, q) => p.t - q.t);
      this.onRoad.push(list.filter((e, i) => i === 0 || e.id !== list[i - 1].id));
    });
    data.roads.forEach((r, ri) => {
      const L = roadLen(r), list = this.onRoad[ri];
      for (let k = 1; k < list.length; k++) this.link(list[k - 1].id, list[k].id, (list[k].t - list[k - 1].t) * L);
    });
  }

  private link(a: number, b: number, len: number) {
    this.nodes[a].edges.push({ to: b, len });
    this.nodes[b].edges.push({ to: a, len });
  }

  /** The nearest road to a point: index, t, projected point. */
  nearest(x: number, z: number) {
    let best = { ri: 0, t: 0, x, z, d: Infinity };
    this.data.roads.forEach((r, ri) => {
      const p = projectOnRoad(r, x, z);
      if (p.d < best.d) best = { ri, t: p.t, x: p.x, z: p.z, d: p.d };
    });
    return best;
  }

  /** Way points from `from` to `to`, following the roads (first point = on the road near `from`). */
  route(from: P2, to: P2): P2[] {
    const s = this.nearest(from.x, from.z), g = this.nearest(to.x, to.z);
    const direct = [{ x: s.x, z: s.z }, { x: g.x, z: g.z }, { x: to.x, z: to.z }];
    if (s.ri === g.ri) return direct;
    // temporary start and goal nodes joined to the ends of their road pieces
    const N = this.nodes.length, S = N, G = N + 1;
    const edges = (id: number): { to: number; len: number }[] => {
      const extra: { to: number; len: number }[] = [];
      for (const [k, p] of [[S, s], [G, g]] as const) {
        const list = this.onRoad[p.ri], L = roadLen(this.data.roads[p.ri]);
        for (let i = 1; i < list.length; i++) {
          if (list[i - 1].t <= p.t && p.t <= list[i].t) {
            if (id === k) extra.push({ to: list[i - 1].id, len: (p.t - list[i - 1].t) * L }, { to: list[i].id, len: (list[i].t - p.t) * L });
            if (id === list[i - 1].id) extra.push({ to: k, len: (p.t - list[i - 1].t) * L });
            if (id === list[i].id) extra.push({ to: k, len: (list[i].t - p.t) * L });
            break;
          }
        }
      }
      return id < N ? [...this.nodes[id].edges, ...extra] : extra;
    };
    const pos = (id: number): P2 => (id === S ? { x: s.x, z: s.z } : id === G ? { x: g.x, z: g.z } : this.nodes[id]);
    const dist = new Map<number, number>([[S, 0]]);
    const prev = new Map<number, number>();
    const done = new Set<number>();
    for (;;) {
      let u = -1, best = Infinity;
      for (const [id, d] of dist) if (!done.has(id) && d < best) { best = d; u = id; }
      if (u < 0 || u === G) break;
      done.add(u);
      for (const e of edges(u)) {
        const nd = best + e.len;
        if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, u); }
      }
    }
    if (!prev.has(G)) return direct;
    const ids: number[] = [];
    for (let id: number | undefined = G; id !== undefined; id = prev.get(id)) ids.push(id);
    ids.reverse();
    const pts = ids.map(pos);
    pts.push({ x: to.x, z: to.z });
    return pts;
  }
}
