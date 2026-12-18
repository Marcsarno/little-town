// The things that change shape while Arianna and Babcia cook (docs/PIEROGI.md 4), drawn in code: the flour heap with
// its well, the dough from shaggy to smooth, the round rolled with the pin, the long sheet through the rollers (with
// the holes the glass cuts), a round folding over its filling, the pinches along its edge, the bowl of filling, the
// water in the pot. Everything is in metres, y up; each piece's origin sits on the surface it rests on.
import * as THREE from 'three';

export const DOUGH_COL = 0xf4e4c4;
export const FLOUR_COL = 0xf1ebdd;

const doughMat = () => new THREE.MeshStandardMaterial({ color: DOUGH_COL, roughness: 0.9, vertexColors: true });
const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth 3-D value noise, -1..1. */
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}

// ------------------------------------------------------------------ the flour heap (with its well)
/** A heap of flour on the board: `amount` 0..1 grows it as it pours, `well` 0..1 digs the hole in its top. */
export class FlourHeap {
  readonly mesh: THREE.Mesh;
  amount = 0;
  well = 0;
  /** The egg and the water in the well (0..1): a yolk-yellow pool, then paler, then gone into the dough. */
  wet = 0;
  private R = 0.115;
  private H = 0.1;
  private pool: THREE.Mesh;
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide, vertexColors: true }));
    this.mesh.name = 'pg_flour_heap';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffc53a, roughness: 0.25 }));
    this.pool.visible = false;
    this.mesh.add(this.pool);
    this.build();
  }

  /** The height of the heap's surface r m from its middle. */
  height(r: number) {
    const a = this.amount;
    const R = this.R * (0.35 + 0.65 * a), H = this.H * a;
    const x = Math.min(1, r / R);
    // a cone with a soft top and a soft foot (flour piles at its own slope)
    let h = H * (1 - x) * (1 - x * 0.35) * Math.min(1, (1 - x) * 6) * Math.min(1, 0.55 + x * 2.2);
    // the well: a soft crater of a third of the radius, its rim pushed up
    const wr = R * 0.42, wx = r / wr;
    if (this.well > 0 && wx < 1.6) {
      const dig = this.well * H * 0.85 * Math.max(0, 1 - wx * wx);
      const rim = this.well * H * 0.15 * Math.exp(-((wx - 1.1) ** 2) * 8);
      h = Math.max(0.002, h - dig + rim);
    }
    return h;
  }

  build() {
    const pts: THREE.Vector2[] = [];
    const R = this.R * (0.35 + 0.65 * this.amount) * 1.02;
    for (let i = 0; i <= 18; i++) {
      const r = (R * (18 - i)) / 18;
      pts.push(new THREE.Vector2(Math.max(r, 0.0001), this.height(r)));
    }
    // (LatheGeometry runs the profile from the rim to the middle: its faces look out and up)
    const g = new THREE.LatheGeometry(pts, 32);
    // a little lumpiness so it reads as a heap of powder, not a cone
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3), base = new THREE.Color(FLOUR_COL);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      pos.setY(i, Math.max(0, y + noise3(x * 60, z * 60, 3) * 0.005 * this.amount));
      // powder: a little grain in the shade, a touch darker low down and in the well
      const sh = 0.9 + 0.07 * noise3(x * 140, y * 140, z * 140) + 0.05 * Math.min(1, y / 0.04);
      col[i * 3] = base.r * sh; col[i * 3 + 1] = base.g * sh; col[i * 3 + 2] = base.b * sh * 0.98;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    // the pool in the well
    const pr = this.R * (0.35 + 0.65 * this.amount) * 0.3 * Math.min(1, this.wet * 3);
    this.pool.visible = this.wet > 0.01 && this.wet < 0.999;
    this.pool.scale.setScalar(Math.max(0.001, pr));
    this.pool.position.y = this.height(0) + 0.004;
    (this.pool.material as THREE.MeshStandardMaterial).color.setHex(this.wet < 0.45 ? 0xffc53a : 0xffe7a0);
  }
}

// ------------------------------------------------------------------ the dough
/**
 * The dough: shaggy crumbs held together (`smooth` 0) to a soft, silky ball (1). `squash` pushes it flat and long
 * away from her (the heel of a hand kneading it), `fold` folds it back over. Its origin is on the board.
 */
export class DoughBall {
  readonly mesh: THREE.Mesh;
  smooth = 0;
  squash = 0;
  /** Size 0..1 (the crumbs come together out of the flour). */
  size = 1;
  /** Flour dusting (0..1), whiter patches. */
  dust = 0.3;
  private base: THREE.BufferGeometry;
  private R = 0.055;
  constructor() {
    this.base = new THREE.IcosahedronGeometry(1, 4);
    const g = this.base.clone();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3));
    this.mesh = new THREE.Mesh(g, doughMat());
    this.mesh.name = 'pg_dough';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.update();
  }

  update() {
    const src = this.base.getAttribute('position') as THREE.BufferAttribute;
    const g = this.mesh.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute;
    const rough = 1 - this.smooth;
    const R = this.R * this.size;
    const sq = this.squash;
    const c0 = new THREE.Color(DOUGH_COL), c1 = new THREE.Color(FLOUR_COL), c = new THREE.Color();
    for (let i = 0; i < src.count; i++) {
      const x = src.getX(i), y = src.getY(i), z = src.getZ(i);
      // shaggy: big lumps and cracks; smooth: a soft round with a little give
      const n = noise3(x * 2.2 + 1, y * 2.2, z * 2.2) * 0.22 * rough + noise3(x * 6, y * 6, z * 6) * 0.08 * rough + noise3(x * 3, y * 3, z * 3) * 0.02;
      let px = x * (1 + n), py = y * (1 + n), pz = z * (1 + n);
      // a ball resting on the board is a little flat underneath, and kneading pushes it long and low away from her
      py = py * (0.78 - 0.32 * sq);
      pz = pz * (1 + 0.55 * sq) + sq * 0.35;
      px = px * (1 + 0.18 * sq);
      pos.setXYZ(i, px * R, Math.max(0, (py + 0.78 - 0.32 * sq) * R), pz * R);
      const d = Math.max(0, noise3(x * 4 + 7, y * 4, z * 4) * 0.5 + 0.5 - (1 - this.dust)) * 1.6;
      c.copy(c0).lerp(c1, Math.min(1, d + rough * 0.25 * (noise3(x * 9, y * 9, z * 9) > 0.3 ? 1 : 0)));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    g.computeVertexNormals();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.base.dispose();
  }
}

// ------------------------------------------------------------------ the round, rolled with the pin
/** The dough rolled out on the board: `k` 0 (the ball pressed down) to 1 (a round 0.30 m wide, 3 mm thin). */
export class RolledRound {
  readonly mesh: THREE.Mesh;
  k = 0;
  constructor() {
    const g = new THREE.CylinderGeometry(1, 1, 1, 40, 1);
    g.translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: DOUGH_COL, roughness: 0.9 }));
    this.mesh.name = 'pg_round';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.set(0);
  }

  set(k: number) {
    this.k = k;
    const r = 0.06 + 0.1 * k;
    // the same dough: volume kept (about), so it thins as it spreads; an oval along the pin's way
    const h = Math.max(0.004, 0.045 * (0.06 / r) ** 2);
    this.mesh.scale.set(r * (1 - 0.12 * k), h, r * (1 + 0.15 * k));
  }
}

// ------------------------------------------------------------------ the sheet
/**
 * The long sheet of dough, as a ribbon along a path of points (through the rollers, over Babcia's hands, flat on the
 * board). `len` is how long the sheet is; the ribbon follows the path from its start for that length. Its texture is
 * a canvas: the glass's cut rounds are drawn as holes (cut()).
 */
export class Sheet {
  readonly mesh: THREE.Mesh;
  width = 0.11;
  len = 0.12;
  private N = 60;
  private canvas: HTMLCanvasElement;
  private tex: THREE.CanvasTexture;
  /** The flat layout's length (m) the canvas maps onto (cut() takes u in metres along it). */
  readonly texLen = 0.62;
  constructor() {
    const g = new THREE.BufferGeometry();
    const n = (this.N + 1) * 2;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const idx: number[] = [];
    for (let i = 0; i < this.N; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    g.setIndex(idx);
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 96;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.paint();
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.9, side: THREE.DoubleSide, alphaTest: 0.5, transparent: false }));
    this.mesh.name = 'pg_sheet';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** The dough's look: soft colour with flour dust; cut holes stay holes. */
  private paint() {
    const x = this.canvas.getContext('2d')!;
    x.fillStyle = '#f4e4c4';
    x.fillRect(0, 0, this.canvas.width, this.canvas.height);
    for (let i = 0; i < 260; i++) {
      x.fillStyle = `rgba(255,253,246,${0.25 + 0.4 * hash(i, 1, 2)})`;
      const r = 1 + 3 * hash(i, 3, 4);
      x.beginPath();
      x.arc(hash(i, 5, 6) * this.canvas.width, hash(i, 7, 8) * this.canvas.height, r, 0, Math.PI * 2);
      x.fill();
    }
    // a slightly darker rim along the long edges (the dough is a little thicker there)
    const gr = x.createLinearGradient(0, 0, 0, this.canvas.height);
    gr.addColorStop(0, 'rgba(214,184,140,0.5)');
    gr.addColorStop(0.12, 'rgba(214,184,140,0)');
    gr.addColorStop(0.88, 'rgba(214,184,140,0)');
    gr.addColorStop(1, 'rgba(214,184,140,0.5)');
    x.fillStyle = gr;
    x.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.tex.needsUpdate = true;
  }

  /** Cut a round (radius r m) at u m along the sheet's flat layout and v m across from its middle line: a hole. */
  cut(u: number, v: number, r: number) {
    const x = this.canvas.getContext('2d')!;
    const sx = this.canvas.width / this.texLen, sy = this.canvas.height / this.width;
    x.save();
    x.globalCompositeOperation = 'destination-out';
    x.beginPath();
    x.ellipse(u * sx, (v + this.width / 2) * sy, r * sx, r * sy, 0, 0, Math.PI * 2);
    x.fill();
    x.restore();
    // the cut's ring: a thin pressed line round the hole
    x.save();
    x.strokeStyle = 'rgba(200,168,120,0.9)';
    x.lineWidth = 2;
    x.beginPath();
    x.ellipse(u * sx, (v + this.width / 2) * sy, r * sx + 1.5, r * sy + 1.5, 0, 0, Math.PI * 2);
    x.stroke();
    x.restore();
    this.tex.needsUpdate = true;
  }

  /** A pressed ring before the round is lifted (the glass has cut it): drawn on, no hole yet. */
  mark(u: number, v: number, r: number) {
    const x = this.canvas.getContext('2d')!;
    const sx = this.canvas.width / this.texLen, sy = this.canvas.height / this.width;
    x.strokeStyle = 'rgba(190,150,100,0.95)';
    x.lineWidth = 3;
    x.beginPath();
    x.ellipse(u * sx, (v + this.width / 2) * sy, r * sx, r * sy, 0, 0, Math.PI * 2);
    x.stroke();
    this.tex.needsUpdate = true;
  }

  /**
   * Lay the sheet along a path (world points, start first): the ribbon runs `len` m from the path's start; `side`
   * is the direction across it (world, unit). `u0`: where along the canvas the start is (the sheet slides through).
   */
  layout(path: THREE.Vector3[], side: THREE.Vector3, up = new THREE.Vector3(0, 1, 0), u0 = 0) {
    const g = this.mesh.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute, uv = g.getAttribute('uv') as THREE.BufferAttribute;
    // cumulative lengths
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + path[i].distanceTo(path[i - 1]));
    const total = cum[cum.length - 1];
    const L = Math.min(this.len, total);
    const at = (s: number, out: THREE.Vector3) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const k = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
      return out.copy(path[i - 1]).lerp(path[i], THREE.MathUtils.clamp(k, 0, 1));
    };
    const p = new THREE.Vector3(), q = new THREE.Vector3(), t = new THREE.Vector3(), sd = new THREE.Vector3();
    for (let i = 0; i <= this.N; i++) {
      const s = (L * i) / this.N;
      at(s, p);
      at(Math.min(total, s + 0.01), q);
      t.copy(q).sub(p);
      if (t.lengthSq() < 1e-10) t.set(0, -1, 0);
      t.normalize();
      // across: the given side, kept square to the run
      sd.copy(side).addScaledVector(t, -side.dot(t)).normalize();
      if (sd.lengthSq() < 1e-6) sd.copy(up).cross(t).normalize();
      for (const j of [0, 1]) {
        const o = (j - 0.5) * this.width;
        pos.setXYZ(i * 2 + j, p.x + sd.x * o, p.y + sd.y * o + 0.0015, p.z + sd.z * o);
        uv.setXY(i * 2 + j, (u0 + s) / this.texLen, 1 - j);
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.tex.dispose();
  }
}

// ------------------------------------------------------------------ a round folding over its filling
/**
 * One round of dough (r 0.0375) with a spoon of filling: `fold` 0..1 lifts the local +z half over onto the local -z
 * half, where the filling sits (the fold line runs across, along local x), the edges meet. The origin is the round's
 * middle on the board. The station leaves it unturned, so the +z half is the one nearest her and folds away from her.
 */
export class FoldRound {
  readonly group = new THREE.Group();
  readonly R = 0.0375;
  private near: THREE.Mesh;
  private far: THREE.Mesh;
  private hinge = new THREE.Group();
  readonly filling: THREE.Mesh;
  fold = 0;
  constructor(fillingColor = 0xf3e6c8) {
    const m = new THREE.MeshStandardMaterial({ color: DOUGH_COL, roughness: 0.9, side: THREE.DoubleSide });
    const half = (sign: number) => {
      // a half disc, thin, its straight side on the fold line (x axis), the round side toward sign*z
      // (after the turn flat, CircleGeometry's upper half (0..pi) lies toward -z, its lower half toward +z)
      const g = new THREE.CircleGeometry(this.R, 24, sign > 0 ? Math.PI : 0, Math.PI);
      g.rotateX(-Math.PI / 2);
      return new THREE.Mesh(g, m);
    };
    this.near = half(-1);
    this.near.position.y = 0.0015;
    this.far = half(1);
    this.far.position.y = 0.0015;
    this.hinge.add(this.far);
    this.group.add(this.near, this.hinge);
    this.filling = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 10).scale(1.25, 0.6, 1), new THREE.MeshStandardMaterial({ color: fillingColor, roughness: 0.8 }));
    this.filling.position.set(0, 0.008, -0.012);
    this.filling.visible = false;
    this.group.add(this.filling);
    this.group.name = 'pg_fold';
    this.group.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } });
    this.set(0);
  }

  set(k: number) {
    this.fold = k;
    // the far half turns about the fold line; at the end it rests on the filling, a little domed
    const a = Math.PI * Math.min(1, k) * 0.97;
    this.hinge.rotation.x = -a;   // the far edge comes up and over toward the near half
    this.hinge.position.y = 0.0015 + Math.sin(a) * 0.004 + (k > 0.9 ? (k - 0.9) * 0.12 : 0);
    this.filling.scale.y = 1 - 0.25 * Math.max(0, k - 0.7) / 0.3;
  }
}

/** Little pinches along a half moon's round edge (0..1 how far along); the real crimped model replaces them. */
export class Pinches {
  readonly group = new THREE.Group();
  private bumps: THREE.Mesh[] = [];
  constructor(R = 0.0375, n = 11) {
    const m = new THREE.MeshStandardMaterial({ color: 0xe9d2a6, roughness: 0.9 });
    const g = new THREE.SphereGeometry(1, 10, 6);
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (i + 0.5) / n;
      const b = new THREE.Mesh(g, m);
      b.scale.set(0.0048, 0.0022, 0.0028);
      // the round edge: local -z (the +z half folded onto the -z half)
      b.position.set(Math.cos(a) * R * 1.01, 0.0045, -Math.sin(a) * R * 0.97);
      b.rotation.y = a - Math.PI / 2;
      b.visible = false;
      this.bumps.push(b);
      this.group.add(b);
    }
  }

  /** Show the pinches up to share k of the edge (from her left end round to her right). */
  set(k: number) {
    const n = Math.floor(k * this.bumps.length + 1e-6);
    this.bumps.forEach((b, i) => { b.visible = i < n; });
    return n;
  }

  /** Where the i-th pinch is (local). */
  at(i: number) {
    return this.bumps[Math.min(i, this.bumps.length - 1)].position.clone();
  }

  get count() {
    return this.bumps.length;
  }
}

// ------------------------------------------------------------------ the filling bowl
/**
 * What is in the mixing bowl: boiled potato chunks (`mash` 0) mashed into a smooth heap (1), with the crumbled cheese,
 * the pepper and the fried onion stirred in (`mix` 0..1). `level` is how full (the bowl's inside, metres up).
 */
export class Filling {
  readonly group = new THREE.Group();
  mash = 0;
  mix = 0;
  cheese = 0;
  onion = 0;
  pepper = 0;
  private chunks: THREE.Mesh[] = [];
  private surface: THREE.Mesh;
  private bits: { m: THREE.Mesh; kind: 'cheese' | 'onion' | 'pepper' }[] = [];
  constructor(private inner = 0.105, private base = 0.03) {
    const potato = new THREE.MeshStandardMaterial({ color: 0xf6e3a8, roughness: 0.85 });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.DodecahedronGeometry(0.022 + 0.008 * hash(i, 2, 3), 0);
      const m = new THREE.Mesh(g, potato);
      const a = i * 2.4, r = 0.03 + 0.045 * hash(i, 4, 5);
      m.position.set(Math.cos(a) * r, base + 0.015 + 0.012 * hash(i, 6, 7), Math.sin(a) * r);
      m.rotation.set(hash(i, 1, 1) * 3, hash(i, 2, 2) * 3, hash(i, 3, 3) * 3);
      m.castShadow = true;
      this.chunks.push(m);
      this.group.add(m);
    }
    const sg = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    this.surface = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0xf7e9bd, roughness: 0.8 }));
    this.surface.position.y = base;
    this.surface.visible = false;
    this.group.add(this.surface);
    const add = (kind: 'cheese' | 'onion' | 'pepper', n: number, color: number, size: number) => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(kind === 'pepper' ? new THREE.SphereGeometry(size, 5, 4) : new THREE.BoxGeometry(size, size * 0.6, size * 0.8), mat);
        const a = i * 2.39996 + (kind === 'onion' ? 1 : 0), r = Math.sqrt((i + 0.5) / n) * (this.inner * 0.72);
        m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        m.rotation.y = a;
        m.visible = false;
        this.bits.push({ m, kind });
        this.group.add(m);
      }
    };
    add('cheese', 18, 0xffffff, 0.011);
    add('onion', 14, 0xb4783a, 0.009);
    add('pepper', 26, 0x2e2622, 0.0022);
    this.group.name = 'pg_filling';
    this.update();
  }

  /** The heap's top height r m from the middle (local). */
  top(r: number) {
    const R = this.inner * (0.82 + 0.12 * this.mash);
    const x = Math.min(1, r / R);
    return this.base + (0.035 + 0.012 * (1 - this.mash)) * Math.sqrt(Math.max(0, 1 - x * x));
  }

  update() {
    const m = this.mash;
    this.chunks.forEach((c, i) => {
      // each chunk squashes flatter and wider, then sinks into the smooth mash
      const k = THREE.MathUtils.clamp(m * 1.4 - hash(i, 8, 9) * 0.4, 0, 1);
      c.scale.set(1 + 0.6 * k, Math.max(0.15, 1 - 0.85 * k), 1 + 0.6 * k);
      c.visible = k < 0.98;
    });
    const R = this.inner * (0.82 + 0.12 * m);
    this.surface.visible = m > 0.05;
    this.surface.scale.set(R, (0.035 + 0.012 * (1 - m)) * Math.min(1, m * 1.5), R);
    for (const b of this.bits) {
      const amt = b.kind === 'cheese' ? this.cheese : b.kind === 'onion' ? this.onion : this.pepper;
      b.m.visible = amt > 0.02;
      const r = Math.hypot(b.m.position.x, b.m.position.z);
      // on top until stirred in; stirring turns them under (smaller, sinking)
      const sink = this.mix;
      b.m.position.y = this.top(r) - sink * 0.006;
      b.m.scale.setScalar(Math.max(0.01, 1 - sink * 0.7));
    }
    (this.surface.material as THREE.MeshStandardMaterial).color.setHex(this.mix > 0.5 ? 0xf3e2b0 : 0xf7e9bd);
  }
}

// ------------------------------------------------------------------ steam
/** Soft white puffs rising from a point (the pot, the pan, the plate). */
export class Steam {
  readonly group = new THREE.Group();
  private puffs: { s: THREE.Sprite; t: number; life: number; x: number; z: number }[] = [];
  private mat: THREE.SpriteMaterial;
  rate = 3;
  spread = 0.08;
  private acc = 0;
  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    this.mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.6 });
    this.group.name = 'pg_steam';
  }

  update(dt: number) {
    this.acc += dt * this.rate;
    while (this.acc >= 1) {
      this.acc -= 1;
      const s = new THREE.Sprite(this.mat.clone());
      const a = Math.random() * Math.PI * 2, r = Math.random() * this.spread;
      this.puffs.push({ s, t: 0, life: 1.6 + Math.random(), x: Math.cos(a) * r, z: Math.sin(a) * r });
      this.group.add(s);
    }
    for (const p of this.puffs) {
      p.t += dt;
      const k = p.t / p.life;
      p.s.position.set(p.x + Math.sin(p.t * 2 + p.x * 50) * 0.02, k * 0.35, p.z);
      p.s.scale.setScalar(0.05 + k * 0.12);
      (p.s.material as THREE.SpriteMaterial).opacity = 0.55 * Math.sin(Math.PI * Math.min(1, k));
    }
    this.puffs = this.puffs.filter((p) => {
      if (p.t < p.life) return true;
      p.s.removeFromParent();
      (p.s.material as THREE.SpriteMaterial).dispose();
      return false;
    });
  }
}
