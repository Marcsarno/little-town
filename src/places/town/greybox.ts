// The grey-box town: built from the town data (roads, places) with simple toy shapes, so the town is
// fully playable before town.glb exists. Everything static is merged into a few meshes per 32 m tile
// and material (few draw calls on the phone); the colliders match what is drawn.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Collider } from '../../game/house-data';
import { seeded } from '../../core/rng';
import { crossing, roadLen, projectOnRoad, type Area, type PlaceSpot, type TownData } from './data';
import { lookOf, signTexture } from './look';

type Kind = 'solid' | 'glow' | 'shiny';
interface Piece { geo: THREE.BufferGeometry; kind: Kind; cx: number; cz: number }

const TILE = 32;
const Y_ROAD = 0.02, Y_WALK = 0.04, Y_KERB = 0.07, Y_PAINT = 0.026;

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const roundBox = new RoundedBoxGeometry(1, 1, 1, 3, 0.12);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 18);
const cone = new THREE.ConeGeometry(1, 1, 18);
const ball = new THREE.SphereGeometry(1, 18, 12);
const lightBall = new THREE.SphereGeometry(1, 6, 4);

/** A gable roof: a triangular prism 1 wide (X), 1 high, 1 deep (Z), ridge along X. */
const prism = (() => {
  const g = new THREE.BufferGeometry();
  const v = [
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,        // front slope
    0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,     // back slope
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0,     // gable ends
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
})();

export class Builder {
  pieces: Piece[] = [];
  colliders: Collider[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  add(src: THREE.BufferGeometry, color: number, pos: [number, number, number], scale: [number, number, number], yaw = 0, kind: Kind = 'solid', pitch = 0, roll = 0) {
    const g = (src.index ? src.toNonIndexed() : src.clone());
    g.deleteAttribute('uv');
    this.e.set(pitch, yaw, roll, 'YXZ');
    this.m.compose(new THREE.Vector3(...pos), this.q.setFromEuler(this.e), new THREE.Vector3(...scale));
    g.applyMatrix4(this.m);
    const c = new THREE.Color(color);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.pieces.push({ geo: g, kind, cx: pos[0], cz: pos[2] });
  }

  box(color: number, x: number, y0: number, z: number, w: number, h: number, d: number, yaw = 0, kind: Kind = 'solid', round = false) {
    this.add(round ? roundBox : unitBox, color, [x, y0 + h / 2, z], [w, h, d], yaw, kind);
  }

  /** A flat strip from (ax, az) to (bx, bz), `w` wide, top at y. */
  strip(color: number, ax: number, az: number, bx: number, bz: number, w: number, y: number, h = 0.04) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) return;
    this.add(unitBox, color, [(ax + bx) / 2, y - h / 2, (az + bz) / 2], [w, h, L], Math.atan2(bx - ax, bz - az));
  }

  collideBox(x: number, z: number, w: number, d: number, rot = 0) {
    this.colliders.push({ t: 'box', x, z, w, d, rot });
  }
  collideCircle(x: number, z: number, r: number) {
    this.colliders.push({ t: 'circle', x, z, r });
  }

  /** Merge into one mesh per tile and material. */
  build(): THREE.Group {
    const root = new THREE.Group();
    root.name = 'greybox_town';
    const mats: Record<Kind, THREE.Material> = {
      solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
      shiny: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.05 }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    };
    const groups = new Map<string, THREE.BufferGeometry[]>();
    for (const p of this.pieces) {
      const key = `${p.kind}|${Math.floor(p.cx / TILE)}|${Math.floor(p.cz / TILE)}`;
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push(p.geo);
    }
    for (const [key, list] of groups) {
      const kind = key.split('|')[0] as Kind;
      const geo = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mats[kind]);
      mesh.name = 'gb_' + key.replace(/\|/g, '_');
      mesh.castShadow = kind !== 'glow';
      mesh.receiveShadow = kind !== 'glow';
      root.add(mesh);
    }
    this.pieces = [];
    return root;
  }
}

// ------------------------------------------------------------------ palette
const C = {
  grass: 0xa9d98a, grass2: 0x9dd07f, road: 0x9a98ab, walk: 0xf1e6d6, kerb: 0xfffaf0, paint: 0xfff1b0,
  trunk: 0x9a6a48, leaf: 0x6cc36a, leaf2: 0x89d46b, pine: 0x3f9a62, lamp: 0x6f6a8a, bulb: 0xfff3b8,
  hedge: 0x5fb35f, water: 0x7fc8f0, stone: 0xd8d2c8, door: 0x8a5a44, window: 0xbfe6ff, white: 0xfffdf6,
  red: 0xe8505a, gold: 0xffcc3d, court: 0x6cbf7a, fence: 0xeae6f0, sand: 0xf6deaa,
};
const LIGHTS = [0xff5a6a, 0xffd23d, 0x5ad1ff, 0x7be36a, 0xff9de0];

export interface Greybox {
  root: THREE.Group;
  colliders: Collider[];
  /** sign meshes on the buildings (textured, not merged) */
  signs: THREE.Object3D[];
}

/** Build the grey-box town for this data. `parkArea` = the green she can walk on. */
export function buildGreybox(data: TownData, parkArea: Area | null): Greybox {
  const b = new Builder();
  const rng = seeded(1234);
  const { minX, maxX, minZ, maxZ } = data.bounds;
  const signs: THREE.Object3D[] = [];

  // ground in <= 32 m tiles (big flat quads flicker against the roads on some GPUs), plus a skirt
  const pad = 40;
  for (let x = minX - pad; x < maxX + pad; x += TILE)
    for (let z = minZ - pad; z < maxZ + pad; z += TILE) {
      const w = Math.min(TILE, maxX + pad - x), d = Math.min(TILE, maxZ + pad - z);
      const inside = x + w > minX && x < maxX && z + d > minZ && z < maxZ;
      b.add(unitBox, inside ? C.grass : C.grass2, [x + w / 2, -0.05, z + d / 2], [w, 0.1, d]);
    }

  // roads, sidewalks, kerbs, centre dashes
  const sw = data.sidewalk;
  data.roads.forEach((r) => {
    const L = roadLen(r);
    const dx = (r.b[0] - r.a[0]) / L, dz = (r.b[1] - r.a[1]) / L;
    const nx = -dz, nz = dx;
    const at = (s: number, off: number): [number, number] => [r.a[0] + dx * s + nx * off, r.a[1] + dz * s + nz * off];
    // cut ranges (in metres along the road) where other roads cross
    const cuts: [number, number][] = [];
    for (const s of data.roads) {
      if (s === r) continue;
      const c = crossing(r, s);
      if (c) cuts.push([c.t * L - s.width / 2 - sw, c.t * L + s.width / 2 + sw]);
    }
    const ends = (s0: number, s1: number) => {
      // split [s0, s1] by the cuts
      let parts: [number, number][] = [[s0, s1]];
      for (const [c0, c1] of cuts) parts = parts.flatMap(([p0, p1]) => (c1 <= p0 || c0 >= p1 ? [[p0, p1]] : [[p0, Math.min(p1, c0)], [Math.max(p0, c1), p1]].filter(([u, v]) => v - u > 0.3)) as [number, number][]);
      return parts;
    };
    const ext = r.width / 2;
    const [a0, a1] = at(-ext, 0), [b0, b1] = at(L + ext, 0);
    b.strip(C.road, a0, a1, b0, b1, r.width, Y_ROAD);
    for (const side of [-1, 1]) {
      const off = side * (r.width / 2 + sw / 2);
      for (const [s0, s1] of ends(-ext - sw, L + ext + sw)) {
        const p = at(s0, off), q = at(s1, off);
        b.strip(C.walk, p[0], p[1], q[0], q[1], sw, Y_WALK);
        const k0 = at(s0, side * (r.width / 2 + 0.09)), k1 = at(s1, side * (r.width / 2 + 0.09));
        b.strip(C.kerb, k0[0], k0[1], k1[0], k1[1], 0.18, Y_KERB, 0.07);
      }
    }
    for (const [s0, s1] of ends(3, L - 3)) for (let s = s0 + 1; s + 1.6 < s1; s += 4) {
      const p = at(s, 0), q = at(s + 1.6, 0);
      b.strip(C.paint, p[0], p[1], q[0], q[1], 0.18, Y_PAINT, 0.01);
    }
    // zebra crossings just before each crossing
    for (const [c0, c1] of cuts) for (const s of [c0 - 1.6, c1 + 1.6]) {
      if (s < 2 || s > L - 2) continue;
      for (let o = -r.width / 2 + 0.6; o < r.width / 2 - 0.3; o += 0.9) {
        const p = at(s - 0.9, o), q = at(s + 0.9, o);
        b.strip(C.white, p[0], p[1], q[0], q[1], 0.45, Y_PAINT, 0.01);
      }
    }
  });

  const onAnyRoad = (x: number, z: number, m: number) => data.roads.some((r) => projectOnRoad(r, x, z).d < r.width / 2 + m);
  const blocked: { x: number; z: number; r: number }[] = [];
  const clear = (x: number, z: number, r: number) =>
    !onAnyRoad(x, z, data.sidewalk + r) && x > minX + 1 && x < maxX - 1 && z > minZ + 1 && z < maxZ - 1 &&
    blocked.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r) &&
    data.places.every((p) => Math.hypot(p.door[0] - x, p.door[1] - z) > r + 2.5 && segDist(p.door, p.park, x, z) > r + 1.8);
  const reserve = (x: number, z: number, r: number) => blocked.push({ x, z, r });

  // buildings for the places
  for (const p of data.places) placeBuilding(b, p, signs, reserve, parkArea);

  // neighbours' houses, shops and the playground (only where there is room)
  const extras: [number, number, number, number, number, number][] = [
    // x, z, w, d, yaw, colour   (yaw: way the front faces)
    [-44, -15, 8, 7, 0, 0xcfe8ff], [-11, -15, 8, 7, 0, 0xfff0b8], [-25, 14, 7, 6, Math.PI, 0xffe1c9],
    [-46.2, 14, 5.6, 6, Math.PI, 0xffd6ea], [12, 14, 8, 7, Math.PI, 0xe2f5d4], [44, -15, 8, 7, 0, 0xffe0e0],
    [-44, 24, 8, 6, Math.PI, 0xe8dcff], [-14, 24, 8, 6, Math.PI, 0xd4f1ee],
  ];
  for (const [x, z, w, d, yaw, col] of extras) {
    const r = Math.hypot(w, d) / 2;
    if (!clear(x, z, r - 1.5)) continue;
    house(b, x, z, w, d, yaw, col, rng() < 0.5 ? C.red : 0x8fa3c9, true);
    reserve(x, z, r);
  }
  // playground next to the school
  if (clear(42, 16, 4)) {
    b.box(C.sand, 42, 0, 16, 9, 0.05, 7);
    b.box(0xff8fb1, 39.5, 0, 14, 0.25, 2.2, 0.25); b.box(0xff8fb1, 39.5, 0, 18, 0.25, 2.2, 0.25);
    b.box(0x6fd3ff, 39.5, 2.1, 16, 0.25, 0.25, 4.3);
    b.add(unitBox, 0xffc75f, [44.5, 0.8, 16], [1, 0.12, 3.6], 0, 'solid', 0.45);   // slide
    b.box(0xffc75f, 44.5, 0, 14.2, 1.2, 1.5, 1.2);
    b.collideBox(39.5, 16, 0.6, 4.6);
    b.collideBox(44.5, 15.6, 1.4, 4.4);
    reserve(42, 16, 4.5);
  }

  // the park: pond, the town Christmas tree, benches
  if (parkArea) {
    const [x0, z0, x1, z1] = parkArea.rect;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const pond = { x: cx + 0.5, z: z0 + (z1 - z0) * 0.32, r: 3.3 };
    b.add(cyl, C.stone, [pond.x, 0.03, pond.z], [pond.r + 0.45, 0.12, pond.r + 0.45]);
    b.add(cyl, C.water, [pond.x, 0.06, pond.z], [pond.r, 0.08, pond.r], 0, 'shiny');
    b.add(ball, 0x7cc77a, [pond.x - 1.2, 0.1, pond.z + 0.6], [0.6, 0.08, 0.5]);     // lily pads
    b.add(ball, 0x7cc77a, [pond.x + 1.4, 0.1, pond.z - 0.9], [0.45, 0.08, 0.4]);
    b.collideCircle(pond.x, pond.z, pond.r + 0.3);
    reserve(pond.x, pond.z, pond.r + 1);
    const tree = { x: x1 - 4, z: z1 - 7.5 };
    christmasTree(b, tree.x, tree.z, 1.8, 5.2, rng);
    b.collideCircle(tree.x, tree.z, 1.4);
    reserve(tree.x, tree.z, 2.4);
    for (const [bx, bz, yaw] of [[x0 + 2.5, cz + 2, Math.PI / 2], [x0 + 2.5, cz - 5, Math.PI / 2], [pond.x, pond.z + pond.r + 2.2, Math.PI]] as const) {
      bench(b, bx, bz, yaw);
      b.collideBox(bx, bz, 1.6, 0.6, yaw);
      reserve(bx, bz, 1);
    }
    // a path from the entrance into the green
    const door = data.places.find((p) => p.id === 'park')?.door;
    if (door) b.strip(C.walk, door[0], door[1] + 2, door[0], pond.z + pond.r + 1, 1.8, 0.03, 0.03);
    // trees round the edge of the green
    for (let k = 0; k < 10; k++) {
      const t = k / 10;
      const [x, z] = t < 0.5 ? [x0 + 1.2 + (x1 - x0 - 2.4) * (t * 2), z0 + 1.4] : [x0 + 1.2 + ((x1 - x0 - 2.4) * (t - 0.5) * 2), z0 + 5.5];
      if (clear(x, z, 0.9)) { roundTree(b, x, z, rng); b.collideCircle(x, z, 0.75); reserve(x, z, 1.2); }
    }
  }

  // trees and lamp posts along the sidewalks
  data.roads.forEach((r, ri) => {
    const L = roadLen(r);
    const dx = (r.b[0] - r.a[0]) / L, dz = (r.b[1] - r.a[1]) / L;
    for (const side of [-1, 1]) {
      const lampOff = side * (r.width / 2 + sw - 0.35);
      for (let s = 8 + (ri % 3) * 3; s < L - 4; s += 16) {
        const x = r.a[0] + dx * s - dz * lampOff, z = r.a[1] + dz * s + dx * lampOff;
        if (data.roads.some((q) => q !== r && projectOnRoad(q, x, z).d < q.width / 2 + sw + 1.5)) continue;
        if (data.places.some((p) => Math.hypot(p.park[0] - x, p.park[1] - z) < 4 || segDist(p.door, p.park, x, z) < 2)) continue;
        lamp(b, x, z, Math.atan2(dx, dz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2));
        b.collideCircle(x, z, 0.22);
      }
      const treeOff = side * (r.width / 2 + sw + 1.4);
      for (let s = 3 + (ri % 2) * 4; s < L; s += 9) {
        const x = r.a[0] + dx * s - dz * treeOff, z = r.a[1] + dz * s + dx * treeOff;
        if (!clear(x, z, 0.9)) continue;
        if (rng() < 0.45) pineTree(b, x, z, rng); else roundTree(b, x, z, rng);
        b.collideCircle(x, z, 0.75);
        reserve(x, z, 1.1);
      }
    }
  });

  // a low hedge round the edge of the world
  for (const [ax, az, bx, bz] of [[minX, minZ, maxX, minZ], [maxX, minZ, maxX, maxZ], [maxX, maxZ, minX, maxZ], [minX, maxZ, minX, minZ]]) {
    const L = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < L; s += 3.2) {
      const t = s / L;
      b.add(roundBox, C.hedge, [ax + (bx - ax) * t, 0.45, az + (bz - az) * t], [3.3, 0.9, 1.2], Math.atan2(bx - ax, bz - az) + Math.PI / 2);
    }
  }

  // the mail truck, parked by the kerb of the first long road
  const mr = data.roads.find((r) => r.id === 'south') ?? data.roads[0];
  {
    const L = roadLen(mr), dx = (mr.b[0] - mr.a[0]) / L, dz = (mr.b[1] - mr.a[1]) / L;
    const s = L * 0.28, off = -(mr.width / 2 - 1.0);
    const x = mr.a[0] + dx * s - dz * off, z = mr.a[1] + dz * s + dx * off;
    const yaw = Math.atan2(dx, dz);
    mailTruck(b, x, z, yaw);
    b.collideBox(x, z, 1.9, 4.0, yaw);
  }

  const root = b.build();
  for (const s of signs) root.add(s);
  return { root, colliders: b.colliders, signs };
}

/** Distance from a point to the segment a-b. */
function segDist(a: [number, number], c: [number, number], x: number, z: number) {
  const dx = c[0] - a[0], dz = c[1] - a[1];
  const L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

// ------------------------------------------------------------------ pieces
function house(b: Builder, x: number, z: number, w: number, d: number, yaw: number, wall: number, roof: number, lights: boolean, wallH = 3) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);       // front direction
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);      // right (seen from the front... +X when yaw = 0)
  b.box(wall, x, 0, z, w, wallH, d, yaw, 'solid', true);
  b.add(prism, roof, [x, wallH - 0.05, z], [w + 0.7, 1.9, d + 0.8], yaw);
  b.add(unitBox, 0xfff6ea, [x, wallH + 0.05, z], [w + 0.8, 0.12, d + 0.9], yaw);
  // door and windows on the front
  const front = (dx: number, y: number, ww: number, hh: number, col: number) =>
    b.add(unitBox, col, [x + fx * (d / 2 + 0.03) + rx * dx, y + hh / 2, z + fz * (d / 2 + 0.03) + rz * dx], [ww, hh, 0.1], yaw);
  front(0, 0, 1.0, 2.0, C.door);
  for (const dx of [-w * 0.3, w * 0.3]) { front(dx, 1.1, 1.3, 1.1, C.white); front(dx, 1.2, 1.05, 0.9, C.window); }
  b.collideBox(x, z, w, d, yaw);
  if (lights) {
    // Christmas lights along the front eave
    const n = Math.floor(w / 0.5);
    for (let k = 0; k <= n; k++) {
      const s = -w / 2 + (w * k) / n;
      b.add(lightBall, LIGHTS[k % LIGHTS.length], [x + fx * (d / 2 + 0.4) + rx * s, wallH - 0.12 - 0.08 * Math.sin((k % 4) / 4 * Math.PI), z + fz * (d / 2 + 0.4) + rz * s], [0.09, 0.09, 0.09], 0, 'glow');
    }
  }
}

function placeBuilding(b: Builder, p: PlaceSpot, signs: THREE.Object3D[], reserve: (x: number, z: number, r: number) => void, parkArea: Area | null) {
  const look = lookOf(p.id, p.name);
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  const sign = (x: number, y: number, z: number, size: number, yaw: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: signTexture(p.id, p.name), transparent: true, toneMapped: false }));
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.name = 'sign_' + p.id;
    signs.push(m);
  };
  if (p.id === 'park') {
    // an arch over the entrance, no building
    const [dx, dz] = p.door;
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    for (const s of [-1.6, 1.6]) {
      b.box(0x8bd17c, dx + rx * s, 0, dz + rz * s, 0.35, 2.8, 0.35, p.yaw, 'solid', true);
      b.collideCircle(dx + rx * s, dz + rz * s, 0.3);
    }
    // (no bar across the top: from the high camera it would hide her as she walks in)
    for (const s of [-1.6, 1.6]) b.add(ball, 0xffc75f, [dx + rx * s, 2.95, dz + rz * s], [0.28, 0.28, 0.28]);
    b.box(0x8a6a50, dx - rx * 2.6, 0, dz - rz * 2.6, 0.12, 1.2, 0.12, p.yaw);
    sign(dx - rx * 2.6 + fx * 0.08, 1.6, dz - rz * 2.6 + fz * 0.08, 1.2, p.yaw);
    b.collideCircle(dx - rx * 2.6, dz - rz * 2.6, 0.2);
    void parkArea;
    return;
  }
  const big = p.id === 'school' ? [14, 9, 4.2] : p.id === 'home' ? [14, 11, 3.2] : [10, 8, 3.4];
  const [w, d, h] = big;
  const cx = p.door[0] - fx * (d / 2 + 1), cz = p.door[1] - fz * (d / 2 + 1);
  if (p.id === 'home') {
    // her house: origin (-27, -15.5) in the starting layout; the garage on the east side faces the driveway
    house(b, cx + 2.8, cz, w, d, p.yaw, look.wall, look.roof, true, h);
    // garage door + driveway to the parking spot
    const gx = p.park[0], rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    void rx; void rz;
    b.add(unitBox, 0xf7f0ff, [gx, 1.05, cz + fz * (d / 2 + 0.04)], [2.6, 2.1, 0.1], p.yaw);
    for (let k = 0; k < 4; k++) b.add(unitBox, 0xd8cfe6, [gx, 0.35 + k * 0.5, cz + fz * (d / 2 + 0.1)], [2.5, 0.05, 0.05], p.yaw);
    b.strip(0xe3dbd0, gx, cz + fz * (d / 2), gx, p.park[1] + fz * 3.2, 3.2, 0.035, 0.035);
    // her mailbox
    b.box(0x8a6a50, gx - 2.4, 0, p.park[1] - fz * 0.5, 0.1, 0.9, 0.1);
    b.box(0xff6f91, gx - 2.4, 0.9, p.park[1] - fz * 0.5, 0.3, 0.3, 0.5, 0, 'solid', true);
    b.collideCircle(gx - 2.4, p.park[1] - fz * 0.5, 0.25);
    reserve(cx + 2.8, cz, Math.hypot(w, d) / 2);
    reserve(gx, (cz + p.park[1]) / 2, 2.2);
    sign(p.door[0] + fx * 0.05 - 0, 2.6, cz + fz * (d / 2 + 0.06), 1.5, p.yaw);
    return;
  }
  house(b, cx, cz, w, d, p.yaw, look.wall, look.roof, true, h);
  reserve(cx, cz, Math.hypot(w, d) / 2);
  // a little awning and the sign over the door
  b.add(unitBox, look.roof, [p.door[0] - fx * 0.4, 2.35, p.door[1] - fz * 0.4], [2.2, 0.12, 1.1], p.yaw, 'solid', 0.25 * (fz >= 0 ? 1 : 1));
  sign(p.door[0] - fx * 0.95, h - 0.5 + 0.1, p.door[1] - fz * 0.95, 1.7, p.yaw);
  if (p.id === 'school') {
    // a bell tower
    b.box(0xfff6c9, cx, h, cz, 2.2, 2.4, 2.2, p.yaw, 'solid', true);
    b.add(cone, 0xd66a4a, [cx, h + 3.1, cz], [1.6, 1.6, 1.6], p.yaw);
    b.add(ball, C.gold, [cx + fx * 1.12, h + 1.4, cz + fz * 1.12], [0.45, 0.45, 0.12], p.yaw);
  }
  if (p.id === 'tennis') {
    // the court behind the club house, with a fence
    const kz = cz - fz * (d / 2 + 6.5), kx = cx - fx * (d / 2 + 6.5);
    b.box(C.court, kx, 0, kz, 11, 0.04, 9, p.yaw);
    b.box(C.white, kx, 0.04, kz, 0.12, 0.01, 8, p.yaw);
    b.box(C.white, kx, 0, kz, 10.6, 0.9, 0.06, p.yaw);
    for (const [ox, oz, ww, dd] of [[0, -4.6, 11.4, 0.12], [-5.6, 0, 0.12, 9.2], [5.6, 0, 0.12, 9.2]] as const) {
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      const px = kx + rx * ox + fx * oz, pz = kz + rz * ox + fz * oz;
      b.box(C.fence, px, 0, pz, ww, 2.2, dd, p.yaw);
      b.collideBox(px, pz, ww, dd, p.yaw);
    }
    reserve(kx, kz, 7.5);
  }
  if (p.id === 'squishy_shop' || p.id === 'dojo') {
    // a striped awning band across the front
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    for (let k = -4; k <= 4; k++)
      b.add(unitBox, k % 2 ? 0xffffff : look.roof, [cx + fx * (d / 2 + 0.25) + rx * k * 1.1, h - 0.45, cz + fz * (d / 2 + 0.25) + rz * k * 1.1], [1.1, 0.5, 0.5], p.yaw);
  }
}

function roundTree(b: Builder, x: number, z: number, rng: () => number) {
  const h = 1.6 + rng() * 0.6, r = 1.1 + rng() * 0.35;
  b.add(cyl, C.trunk, [x, h / 2, z], [0.16, h, 0.16]);
  b.add(ball, rng() < 0.5 ? C.leaf : C.leaf2, [x, h + r * 0.55, z], [r, r * 0.95, r]);
}

function pineTree(b: Builder, x: number, z: number, rng: () => number) {
  const s = 0.9 + rng() * 0.35;
  b.add(cyl, C.trunk, [x, 0.5, z], [0.15, 1.0, 0.15]);
  b.add(cone, C.pine, [x, 1.0 + 1.0 * s, z], [1.15 * s, 2.0 * s, 1.15 * s]);
  b.add(cone, C.pine, [x, 1.0 + 2.0 * s, z], [0.8 * s, 1.6 * s, 0.8 * s]);
}

function christmasTree(b: Builder, x: number, z: number, r: number, h: number, rng: () => number) {
  b.add(cyl, C.trunk, [x, 0.4, z], [0.3, 0.8, 0.3]);
  for (let k = 0; k < 3; k++) b.add(cone, C.pine, [x, 0.8 + (h / 3) * (k + 0.75), z], [r * (1 - k * 0.27), h / 2.4, r * (1 - k * 0.27)]);
  b.add(ball, C.gold, [x, h + 0.95, z], [0.32, 0.32, 0.32], 0, 'glow');
  for (let k = 0; k < 28; k++) {
    const t = rng(), a = rng() * Math.PI * 2, y = 1.0 + t * (h - 0.6), rr = r * (1 - t * 0.85) + 0.05;
    b.add(lightBall, LIGHTS[k % LIGHTS.length], [x + Math.cos(a) * rr, y, z + Math.sin(a) * rr], [0.13, 0.13, 0.13], 0, 'glow');
  }
}

function lamp(b: Builder, x: number, z: number, yaw: number) {
  b.add(cyl, C.lamp, [x, 1.6, z], [0.07, 3.2, 0.07]);
  b.add(unitBox, C.lamp, [x + Math.sin(yaw) * 0.3, 3.2, z + Math.cos(yaw) * 0.3], [0.08, 0.08, 0.6], yaw);
  b.add(ball, C.bulb, [x + Math.sin(yaw) * 0.6, 3.1, z + Math.cos(yaw) * 0.6], [0.2, 0.16, 0.2], 0, 'glow');
  b.add(unitBox, C.red, [x, 2.3, z], [0.1, 0.5, 0.1], 0, 'solid', 0.3);  // candy-cane stripe
}

function bench(b: Builder, x: number, z: number, yaw: number) {
  b.add(unitBox, 0xc98a5a, [x, 0.45, z], [1.6, 0.08, 0.5], yaw);
  b.add(unitBox, 0xc98a5a, [x - Math.sin(yaw) * 0.22, 0.75, z - Math.cos(yaw) * 0.22], [1.6, 0.35, 0.06], yaw);
  for (const s of [-0.65, 0.65]) b.add(unitBox, 0x6f6a8a, [x + Math.cos(yaw) * s, 0.22, z - Math.sin(yaw) * s], [0.08, 0.44, 0.45], yaw);
}

function mailTruck(b: Builder, x: number, z: number, yaw: number) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  b.add(roundBox, 0xffffff, [x - fx * 0.4, 1.25, z - fz * 0.4], [1.8, 1.9, 2.8], yaw);
  b.add(roundBox, 0x4f7fd9, [x + fx * 1.3, 0.85, z + fz * 1.3], [1.8, 1.2, 1.1], yaw);
  b.add(unitBox, C.window, [x + fx * 1.2, 1.25, z + fz * 1.2], [1.6, 0.45, 0.9], yaw);
  b.add(unitBox, C.red, [x - fx * 0.4, 1.4, z - fz * 0.4], [1.84, 0.18, 2.6], yaw);
  b.add(unitBox, 0x4f7fd9, [x - fx * 0.4, 1.1, z - fz * 0.4], [1.84, 0.12, 2.6], yaw);
  for (const [s, f] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.1], [0.85, -1.1]]) {
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    b.add(cyl, 0x3a3440, [x + rx * s + fx * f, 0.38, z + rz * s + fz * f], [0.38, 0.25, 0.38], yaw, 'solid', 0, Math.PI / 2);
  }
}
