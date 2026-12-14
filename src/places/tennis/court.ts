// The tennis club: the court layout (docs/places/tennis.md, the same numbers as the model spec),
// read from models/tennis_court.json when the real model is there, else the built-in one; and the
// grey-box court in the house's pastel toy look, made from simple shapes.
import * as THREE from 'three';
import { cloneModel, loadJson, loadModel } from '../../core/models';

export type Spot = [number, number, number, number];
export interface Layout {
  court: { halfLen: number; halfW: number; netH: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spots: Record<string, Spot>;
  targets: { id: string; pos: [number, number]; kind: 'hoop' | 'cone' }[];
}

export const LAYOUT: Layout = {
  // a kids' mini-tennis court: 12 x 6 m with a 0.72 m net (between the red-ball and orange-ball courts)
  court: { halfLen: 6.0, halfW: 3.0, netH: 0.72 },
  bounds: { minX: -5.6, maxX: 5.6, minZ: -9.0, maxZ: 9.0 },
  spots: {
    player_spot: [0, 0, 6.3, Math.PI], volley_spot: [0, 0, 1.9, Math.PI],
    serve_spot_r: [0.8, 0, 6.4, Math.PI], serve_spot_l: [-0.8, 0, 6.4, Math.PI],
    coach_spot: [0, 0, -4.6, 0], baxter_spot: [4.4, 0, 2.9, -Math.PI / 2],
    bench: [4.8, 0, 1.7, -Math.PI / 2], basket: [-1.2, 0, -5.3, 0], basket_home: [4.0, 0, 5.5, 0],
    door: [5.6, 0, 7.3, -Math.PI / 2], scoreboard: [0, 2.0, -9.8, 0],
  },
  targets: [
    { id: 'target_0', pos: [-2.5, -4.3], kind: 'hoop' },
    { id: 'target_1', pos: [0, -4.5], kind: 'hoop' },
    { id: 'target_2', pos: [2.5, -4.3], kind: 'hoop' },
    { id: 'target_3', pos: [-1.5, -2.2], kind: 'cone' },
    { id: 'target_4', pos: [1.5, -2.2], kind: 'cone' },
    { id: 'target_5', pos: [0, -3.3], kind: 'cone' },
  ],
};

export interface Club {
  root: THREE.Object3D;
  layout: Layout;
  real: boolean;
  net: THREE.Object3D | null;
  /** target id -> the object that reacts (a hoop or a cone) */
  targets: Map<string, THREE.Object3D>;
  /** the scoreboard face (gets a canvas texture), or null */
  board: THREE.Mesh | null;
}

const C = {
  court: 0x86bfe6, runoff: 0xa8d9a0, line: 0xfffaf2, net: 0x3b3f63, tape: 0xffffff, post: 0x5a5f8a,
  fence: 0x6aa58c, bench: 0xf2b26b, benchLeg: 0x8a6a5a, basket: 0x8fa2c8, cone: 0xff8a3d, hoop: 0xff6f91,
  hoop2: 0x9b7bff, trunk: 0xb98a5e, leaf: 0x5fbf7a, board: 0x4a5a8a, ground: 0xe9d7b8, bush: 0x7bc98a, light: [0xff6f91, 0xffd34d, 0x6fd3ff, 0x9bde7e],
};

const matCache = new Map<string, THREE.Material>();
function mat(c: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const k = c + JSON.stringify(opts, (_, v) => (v instanceof THREE.Texture ? v.uuid : v));
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...opts }); matCache.set(k, m); }
  return m;
}

function box(w: number, h: number, d: number, c: number, x: number, y: number, z: number, opts?: Partial<THREE.MeshStandardMaterialParameters>) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat(c, opts));
  m.position.set(x, y, z);
  m.castShadow = h > 0.05;
  m.receiveShadow = true;
  return m;
}

function cyl(r: number, h: number, c: number, x: number, y: number, z: number, seg = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(c));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A see-through grid (net, chain-link) as a canvas texture. */
function gridTexture(cells: number, color: string, line = 3) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  g.strokeStyle = color;
  g.lineWidth = line;
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(64, 64);
  g.moveTo(64, 0); g.lineTo(0, 64);
  g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(cells, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function palm(x: number, z: number, h: number, lean: number) {
  const g = new THREE.Group();
  const segs = 7;
  for (let i = 0; i < segs; i++) {
    const k = i / segs;
    const s = cyl(0.16 - k * 0.05, h / segs + 0.04, C.trunk, Math.sin(k * 1.4) * lean, (i + 0.5) * (h / segs), 0, 10);
    g.add(s);
  }
  const top = new THREE.Vector3(Math.sin(1.4) * lean, h, 0);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6), mat(C.leaf));
    leaf.scale.set(1.0, 0.07, 0.28);
    leaf.position.set(top.x + Math.cos(a) * 0.85, top.y - 0.25, top.z + Math.sin(a) * 0.85);
    leaf.rotation.set(0, -a, -0.45);
    leaf.castShadow = true;
    g.add(leaf);
  }
  const nut = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), mat(0x8a5a3a));
  nut.position.copy(top).add(new THREE.Vector3(0, -0.1, 0));
  g.add(nut);
  g.position.set(x, 0, z);
  return g;
}

export function makeCone(c = C.cone) {
  const g = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 18), mat(c));
  cone.position.y = 0.15;
  cone.castShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 6, 18), mat(0xffffff));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.14;
  const foot = box(0.3, 0.025, 0.3, c, 0, 0.012, 0);
  g.add(cone, ring, foot);
  return g;
}

export function makeHoop(c: number) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 36), mat(c));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.03;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), mat(0xffffff, { transparent: true, opacity: 0.7 }));
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.012;
  ring.receiveShadow = dot.receiveShadow = true;
  g.add(ring, dot);
  return g;
}

/** Balls in a basket: a wire basket (cylinder bars) with balls heaped on top. */
export function makeBasket(h: number, r: number, full: boolean, ballColor: number) {
  const g = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    g.add(cyl(0.012, h, C.basket, Math.cos(a) * r, h / 2, Math.sin(a) * r, 6));
  }
  for (const y of [0.04, h * 0.55, h]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 6, 24), mat(C.basket));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }
  if (full) {
    const ball = new THREE.SphereGeometry(0.065, 10, 8);
    const m = mat(ballColor);
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4, rr = (r - 0.07) * Math.sqrt((i % 7) / 7);
      const b = new THREE.Mesh(ball, m);
      b.position.set(Math.cos(a) * rr, h - 0.05 + Math.floor(i / 7) * 0.07, Math.sin(a) * rr);
      g.add(b);
    }
  }
  return g;
}

/** The grey-box club. */
export function buildGreyboxClub(ballColor: number): Club {
  const L = LAYOUT;
  const root = new THREE.Group();
  root.name = 'tennis_greybox';
  const { halfLen: hl, halfW: hw, netH } = L.court;
  const b = L.bounds;

  // ground, run-off, court, lines
  const ground = box(60, 0.1, 60, C.ground, 0, -0.06, -8);
  ground.castShadow = false;
  root.add(ground);
  root.add(box(b.maxX - b.minX, 0.02, b.maxZ - b.minZ, C.runoff, 0, 0.0, 0));
  root.add(box(hw * 2, 0.02, hl * 2, C.court, 0, 0.005, 0));
  const lw = 0.06, ly = 0.02;
  const line = (w: number, d: number, x: number, z: number) => root.add(box(w, 0.005, d, C.line, x, ly, z));
  line(hw * 2, lw, 0, -hl + lw / 2); line(hw * 2, lw, 0, hl - lw / 2);     // baselines
  line(lw, hl * 2, -hw + lw / 2, 0); line(lw, hl * 2, hw - lw / 2, 0);     // sidelines
  line(hw * 2, lw, 0, -hl * 0.5); line(hw * 2, lw, 0, hl * 0.5);           // service lines
  line(lw, hl, 0, 0);                                                         // centre service line
  line(lw, 0.25, 0, -hl + 0.125 + lw); line(lw, 0.25, 0, hl - 0.125 - lw);  // centre marks

  // net
  const net = new THREE.Group();
  net.name = 'net';
  const postX = hw + 0.5;
  net.add(cyl(0.04, netH + 0.05, C.post, -postX, (netH + 0.05) / 2, 0), cyl(0.04, netH + 0.05, C.post, postX, (netH + 0.05) / 2, 0));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(postX * 2, netH - 0.06),
    new THREE.MeshStandardMaterial({ color: C.net, map: gridTexture(48, '#ffffff', 4), alphaMap: gridTexture(48, '#ffffff', 4), transparent: true, side: THREE.DoubleSide, roughness: 1 }));
  (mesh.material as THREE.MeshStandardMaterial).alphaMap!.repeat.set(48, 3);
  (mesh.material as THREE.MeshStandardMaterial).map!.repeat.set(48, 3);
  mesh.position.y = (netH - 0.06) / 2 + 0.02;
  mesh.castShadow = true;
  net.add(mesh);
  net.add(box(postX * 2, 0.07, 0.03, C.tape, 0, netH - 0.035, 0));
  root.add(net);

  // fences (see-through chain link; low on the camera side)
  const chain = (w: number, h: number) => {
    const t = gridTexture(Math.round(w * 4), '#ffffff', 3);
    t.repeat.set(Math.round(w * 4), Math.round(h * 4));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: C.fence, alphaMap: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    return m;
  };
  const fenceRun = (x0: number, z0: number, x1: number, z1: number, h: number, name: string) => {
    const g = new THREE.Group();
    g.name = name;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const c = chain(len, h);
    c.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2);
    c.rotation.y = Math.atan2(-(z1 - z0), x1 - x0);
    g.add(c);
    const n = Math.max(1, Math.round(len / 2.5));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      g.add(cyl(0.035, h + 0.05, C.fence, x0 + (x1 - x0) * k, (h + 0.05) / 2, z0 + (z1 - z0) * k, 8));
    }
    g.add(box(Math.abs(x1 - x0) || 0.05, 0.05, Math.abs(z1 - z0) || 0.05, C.fence, (x0 + x1) / 2, h, (z0 + z1) / 2));
    root.add(g);
  };
  fenceRun(b.minX, b.minZ, b.maxX, b.minZ, 2.4, 'fence_far');
  fenceRun(b.minX, b.minZ, b.minX, 5.2, 2.4, 'fence_left');
  fenceRun(b.minX, 5.2, b.minX, b.maxZ, 1.0, 'fence_left_low');
  fenceRun(b.maxX, b.minZ, b.maxX, 5.2, 2.4, 'fence_right');
  fenceRun(b.maxX, 5.2, b.maxX, 6.7, 1.0, 'fence_right_low');
  fenceRun(b.maxX, 7.9, b.maxX, b.maxZ, 1.0, 'fence_right_low2');
  fenceRun(b.minX, b.maxZ, b.maxX, b.maxZ, 1.0, 'fence_near');
  // December: a string of little lights along the far fence
  for (let i = 0; i < 26; i++) {
    const x = b.minX + 0.25 + i * ((b.maxX - b.minX - 0.5) / 25);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(C.light[i % 4], { emissive: C.light[i % 4], emissiveIntensity: 0.9 }));
    bulb.position.set(x, 2.3 - Math.sin((i % 5) / 5 * Math.PI) * 0.15, b.minZ + 0.05);
    root.add(bulb);
  }

  // bench
  const [bx, , bz] = L.spots.bench;
  const bench = new THREE.Group();
  bench.name = 'bench';
  bench.add(box(0.42, 0.06, 1.6, C.bench, 0, 0.4, 0), box(0.06, 0.4, 1.6, C.bench, 0.2, 0.68, 0));
  for (const dz of [-0.65, 0.65]) bench.add(box(0.36, 0.4, 0.06, C.benchLeg, 0, 0.2, dz));
  bench.position.set(bx, 0, bz);
  root.add(bench);
  // a water bottle and a towel on it
  const bottle = cyl(0.04, 0.2, 0x6fd3ff, bx, 0.53, bz + 0.4);
  const towel = box(0.3, 0.04, 0.4, 0xffc0d8, bx, 0.45, bz - 0.3);
  root.add(bottle, towel);

  // baskets
  const [kx, , kz] = L.spots.basket;
  const basket = makeBasket(0.9, 0.24, true, ballColor);
  basket.name = 'basket';
  basket.position.set(kx, 0, kz);
  root.add(basket);
  const [hx, , hz] = L.spots.basket_home;
  const home = makeBasket(0.55, 0.3, false, ballColor);
  home.name = 'basket_home';
  home.position.set(hx, 0, hz);
  root.add(home);

  // targets
  const targets = new Map<string, THREE.Object3D>();
  L.targets.forEach((t, i) => {
    const o = t.kind === 'cone' ? makeCone() : makeHoop(i % 2 ? C.hoop2 : C.hoop);
    o.name = t.kind === 'cone' ? `cone_${i - 3}` : `hoop_${i}`;
    o.position.set(t.pos[0], 0, t.pos[1]);
    o.visible = false;   // shown by the targets drill
    root.add(o);
    targets.set(t.id, o);
  });

  // scoreboard with pictures (the face gets a canvas texture from the scene)
  const [sx, sy, sz] = L.spots.scoreboard;
  const sb = new THREE.Group();
  sb.name = 'scoreboard';
  sb.add(box(3.4, 1.8, 0.12, C.board, 0, 0, -0.06));
  sb.add(box(0.12, sy - 0.9, 0.12, C.post, -1.2, -(sy - 0.9) / 2 - 0.9, -0.06), box(0.12, sy - 0.9, 0.12, C.post, 1.2, -(sy - 0.9) / 2 - 0.9, -0.06));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  face.name = 'scoreboard_face';
  face.position.z = 0.01;
  sb.add(face);
  sb.position.set(sx, sy, sz);
  root.add(sb);

  // palms and bushes behind the fences
  const palms: [number, number, number, number][] = [
    [-7.5, -11.0, 6.2, 0.6], [-4.0, -12.0, 5.2, -0.4], [3.8, -11.7, 6.8, 0.5], [7.8, -10.5, 5.6, -0.6],
    [-8.0, -3.5, 5.0, 0.5], [8.2, -4.8, 6.0, -0.4], [-8.4, 4.0, 5.4, -0.5], [8.6, 1.8, 4.8, 0.4], [11, -8, 7, 0.3], [-11.5, -7, 6.5, -0.3],
  ];
  for (const [x, z, h, lean] of palms) root.add(palm(x, z, h, lean));
  for (let i = 0; i < 14; i++) {
    const x = -10 + i * 1.55, z = b.minZ - 0.9 - (i % 3) * 0.35;
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), mat(C.bush));
    bush.scale.set(1, 0.7, 0.8);
    bush.position.set(x, 0.3, z);
    bush.castShadow = true;
    root.add(bush);
  }
  return { root, layout: L, real: false, net, targets, board: face };
}

/** The real club when models/tennis_court.glb (+ json) exist, else the grey-box one. */
export async function loadClub(ballColor: number): Promise<Club> {
  const [asset, json] = await Promise.all([loadModel('tennis_court'), loadJson<Partial<Layout>>('tennis_court.json')]);
  if (!asset) return buildGreyboxClub(ballColor);
  const root = cloneModel(asset);
  const layout: Layout = JSON.parse(JSON.stringify(LAYOUT));
  if (json) {
    const c = json.court;
    if (c && (c.halfLen !== LAYOUT.court.halfLen || c.halfW !== LAYOUT.court.halfW || c.netH !== LAYOUT.court.netH))
      console.warn('[art] tennis_court.json: court size differs from docs/places/tennis.md; the physics keeps its own');
    if (json.bounds) layout.bounds = json.bounds;
    if (json.spots) for (const [k, v] of Object.entries(json.spots)) if (Array.isArray(v) && v.length === 4) layout.spots[k] = v as Spot;
    if (Array.isArray(json.targets) && json.targets.length === 6) layout.targets = json.targets;
  } else console.warn('[art] tennis_court.json missing; using the built-in layout');
  const targets = new Map<string, THREE.Object3D>();
  layout.targets.forEach((t, i) => {
    const name = t.kind === 'cone' ? `cone_${i - 3}` : `hoop_${i}`;
    let o = root.getObjectByName(name) ?? null;
    if (!o) {
      o = t.kind === 'cone' ? makeCone() : makeHoop(i % 2 ? C.hoop2 : C.hoop);
      o.position.set(t.pos[0], 0, t.pos[1]);
      root.add(o);
    }
    o.visible = false;
    targets.set(t.id, o);
  });
  const board = (root.getObjectByName('scoreboard_face') as THREE.Mesh) ?? null;
  if (board) board.material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });   // the scene paints it (scoreboard.ts)
  return { root, layout, real: true, net: root.getObjectByName('net') ?? null, targets, board };
}
