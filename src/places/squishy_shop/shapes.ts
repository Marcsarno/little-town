// Placeholder squishies built in code until models/squishies.glb exists: soft blobs (spheres pushed
// around by a radius function) with a dot-eyed face, merged into ONE geometry with vertex colours,
// so the squeeze code can bend the whole toy (face included) as one soft object.
// Every shape is made 1.0 tall, origin at the centre of its base, facing +Z.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Family } from './collection';

type V3 = THREE.Vector3;
type ColorFn = (p: V3, i: number) => number | THREE.Color;
type Col = number | ColorFn;

export type Finish = 'foam' | 'jelly' | 'gold';

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), Math.min(1, Math.max(0, t)));
const hsl = (h: number, s: number, l: number) => new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l);

const EYE = 0x2a1d26;
const CHEEK = 0xff9fb0;
const Z = new THREE.Vector3(0, 0, 1);

/** Colour every vertex, weld seams (smooth normals after bending), drop uvs. */
function prep(geo: THREE.BufferGeometry, color: Col): THREE.BufferGeometry {
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-4);
  geo.dispose();
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const v = typeof color === 'number' ? color : color(p, i);
    if (typeof v === 'number') c.setHex(v); else c.copy(v);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

interface BlobOpts {
  sx: number; sy: number; sz: number;
  /** Radius multiplier for a unit direction d (theta = angle around Y, 0 at the front). */
  r?: (d: V3, theta: number) => number;
  /** Flatten the bottom below -flat * sy (a soft base to sit on). */
  flat?: number;
  /** Last change to each point (p is already scaled). */
  warp?: (p: V3, d: V3, theta: number) => void;
  seg?: number;
}

function blob(o: BlobOpts): THREE.BufferGeometry {
  const seg = o.seg ?? 48;
  const geo = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
  const pos = geo.attributes.position;
  const d = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const th = Math.atan2(d.x, d.z);
    const rr = o.r ? o.r(d, th) : 1;
    p.set(d.x * rr * o.sx, d.y * rr * o.sy, d.z * rr * o.sz);
    if (o.flat !== undefined && p.y < -o.flat * o.sy) p.y = -o.flat * o.sy + (p.y + o.flat * o.sy) * 0.15;
    o.warp?.(p, d, th);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  return geo;
}

/** A round box (superellipse), half sizes hx, hy, hz. */
function roundBox(hx: number, hy: number, hz: number, pw = 5, warp?: BlobOpts['warp']) {
  return blob({
    sx: hx, sy: hy, sz: hz,
    r: (d) => 1 / Math.pow(Math.pow(Math.abs(d.x), pw) + Math.pow(Math.abs(d.y), pw) + Math.pow(Math.abs(d.z), pw), 1 / pw),
    warp,
  });
}

class Builder {
  parts: THREE.BufferGeometry[] = [];
  private probe: THREE.Mesh | null = null;
  private ray = new THREE.Raycaster();

  add(geo: THREE.BufferGeometry, color: Col, at?: { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; s?: number }) {
    if (at) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(at.x ?? 0, at.y ?? 0, at.z ?? 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0)),
        new THREE.Vector3().setScalar(at.s ?? 1));
      geo.applyMatrix4(m);
    }
    this.parts.push(prep(geo, color));
    this.probe = null;
    return this;
  }

  /** Front surface point and normal at (x, y), found by a ray from the front. */
  surf(x: number, y: number) {
    if (!this.probe) {
      const g = mergeGeometries(this.parts.map((p) => {
        const c = p.clone();
        for (const k of Object.keys(c.attributes)) if (k !== 'position') c.deleteAttribute(k);
        return c;
      }));
      this.probe = new THREE.Mesh(g);
    }
    this.ray.set(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
    const hit = this.ray.intersectObject(this.probe)[0];
    if (!hit) return { p: new THREE.Vector3(x, y, 0.4), n: Z.clone() };
    const n = hit.face!.normal.clone().normalize();
    if (n.z < 0.2) n.z = 0.2;
    return { p: hit.point, n: n.normalize() };
  }

  /** A part placed on the surface at p, its +Z along n, scaled (sx, sy, sz), turned rz about n. */
  stick(geo: THREE.BufferGeometry, color: Col, p: V3, n: V3, sx: number, sy: number, sz: number, rz = 0, lift = 0) {
    const m = new THREE.Matrix4().compose(
      p.clone().addScaledVector(n, lift),
      new THREE.Quaternion().setFromUnitVectors(Z, n).multiply(new THREE.Quaternion().setFromAxisAngle(Z, rz)),
      new THREE.Vector3(sx, sy, sz));
    geo.applyMatrix4(m);
    this.parts.push(prep(geo, color));
  }

  /** Dot eyes (with a shine), rosy cheeks and a little mouth. */
  face(o: { y: number; spread: number; size: number; x?: number; mouth?: 'smile' | 'o' | 'wide' | 'none'; cheeks?: boolean; eyeY?: number }) {
    const s = o.size, x0 = o.x ?? 0;
    const eyes = [-1, 1].map((k) => this.surf(x0 + k * o.spread, o.eyeY ?? o.y));
    const cheeks = o.cheeks === false ? [] : [-1, 1].map((k) => this.surf(x0 + k * o.spread * 1.75, o.y - s * 1.3));
    const mouth = o.mouth === 'none' ? null : this.surf(x0, o.y - s * 1.35);
    for (const e of eyes) {
      this.stick(new THREE.SphereGeometry(1, 14, 10), EYE, e.p, e.n, s * 0.85, s * 1.05, s * 0.45);
      const up = new THREE.Vector3(-s * 0.3, s * 0.4, 0).add(e.p);
      this.stick(new THREE.SphereGeometry(1, 8, 6), 0xffffff, up, e.n, s * 0.28, s * 0.28, s * 0.2, 0, s * 0.42);
    }
    for (const c of cheeks) this.stick(new THREE.SphereGeometry(1, 14, 8), CHEEK, c.p, c.n, s * 1.25, s * 0.7, s * 0.25);
    if (mouth) {
      if (o.mouth === 'o') this.stick(new THREE.SphereGeometry(1, 12, 8), 0x8a3a4a, mouth.p, mouth.n, s * 0.45, s * 0.55, s * 0.25);
      else {
        const w = o.mouth === 'wide' ? 0.75 : 0.45;
        const arc = new THREE.TorusGeometry(s * w, s * 0.13, 6, 16, Math.PI);
        this.stick(arc, EYE, mouth.p, mouth.n, 1, 1, 1, Math.PI, s * 0.05);
      }
    }
  }

  /** One geometry, 1.0 tall, origin at the centre of its base. */
  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts)!;
    for (const p of this.parts) p.dispose();
    g.computeBoundingBox();
    const b = g.boundingBox!;
    const h = b.max.y - b.min.y;
    g.translate(0, -b.min.y, 0);
    g.scale(1 / h, 1 / h, 1 / h);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------------------- the 24
type Maker = (b: Builder) => void;

const knot = (b: Builder, y: number, color: Col, r = 0.09) =>
  b.add(blob({ sx: r, sy: r * 0.9, sz: r, r: (d, th) => 1 + 0.12 * Math.sin(th * 5 + d.y * 4) }), color, { y });

function bao(base: number, groove: number): Maker {
  return (b) => {
    b.add(blob({
      sx: 0.62, sy: 0.5, sz: 0.62, flat: 0.55,
      r: (d, th) => 1 + 0.045 * Math.sin(th * 14 + d.y * 3) * ss(0.35, 0.95, d.y) - 0.1 * ss(0.85, 1, d.y),
    }), (p) => {
      const th = Math.atan2(p.x, p.z);
      return p.y > 0.18 && Math.sin(th * 14 + (p.y / 0.5) * 3) < -0.55 ? groove : base;
    });
    knot(b, 0.47, groove);
    b.face({ y: -0.02, spread: 0.17, size: 0.05 });
  };
}

const MAKERS: Record<string, Maker> = {
  bao: bao(0xfff1dc, 0xf1d6b8),
  golden_bao: bao(0xffd66b, 0xf0b440),
  mantou: (b) => {
    b.add(blob({ sx: 0.6, sy: 0.55, sz: 0.6, flat: 0.5 }), (p) => mix(0xf6e6d0, 0xfffcf5, ss(-0.3, 0.3, p.y)));
    b.face({ y: 0.02, spread: 0.16, size: 0.05 });
  },
  gyoza: (b) => {
    b.add(blob({
      sx: 0.8, sy: 0.42, sz: 0.42, flat: 0.6,
      r: (d) => 1 + 0.38 * Math.exp(-((d.z / 0.28) ** 2)) * Math.max(0, d.y) ** 1.5
        + 0.07 * Math.sin(d.x * 30) * Math.exp(-((d.z / 0.3) ** 2)) * Math.max(0, d.y),
      warp: (p) => { p.z -= 0.3 * (p.x / 0.8) ** 2; },
    }), (p) => (p.y < -0.2 ? mix(0xf0c27a, 0xfff0d2, ss(-0.28, -0.18, p.y)) : 0xfff0d2));
    b.face({ y: -0.04, spread: 0.15, size: 0.045 });
  },
  wonton: (b) => {
    b.add(blob({
      sx: 0.55, sy: 0.44, sz: 0.55, flat: 0.5,
      r: (d, th) => 1 + 0.3 * Math.max(0, Math.cos(th * 4 + 0.4)) ** 2 * ss(-0.1, 0.7, d.y) - 0.15 * ss(0.85, 1, d.y),
    }), (p) => mix(0xffe7a8, 0xfff6d8, ss(-0.2, 0.4, p.y)));
    knot(b, 0.4, 0xffe7a8, 0.1);
    b.face({ y: -0.04, spread: 0.15, size: 0.048 });
  },
  soup_dumpling: (b) => {
    b.add(blob({
      sx: 0.6, sy: 0.55, sz: 0.6, flat: 0.5,
      r: (d, th) => (1 - 0.32 * ss(0.2, 1, d.y)) * (1 + 0.05 * Math.sin(th * 12 + d.y * 6) * ss(0.1, 0.85, d.y)),
    }), (p) => mix(0xfff6ee, 0xffe9dc, ss(0, 0.5, p.y)));
    b.add(blob({ sx: 0.07, sy: 0.12, sz: 0.07, r: (d) => 1 - 0.5 * ss(0, 1, d.y) }), 0xffe4d2, { y: 0.56 });
    b.face({ y: -0.06, spread: 0.16, size: 0.05 });
  },

  jelly_ball: (b) => {
    b.add(blob({ sx: 0.5, sy: 0.5, sz: 0.5, flat: 0.8 }), (p) => mix(0x7fdcc2, 0xcffff0, ss(-0.5, 0.5, p.y)));
    b.face({ y: 0.02, spread: 0.13, size: 0.045 });
  },
  glitter_ball: (b) => {
    b.add(blob({ sx: 0.5, sy: 0.5, sz: 0.5, flat: 0.8, seg: 64 }), (p, i) => {
      const h = hash(i);
      return h > 0.94 ? 0xffffff : h > 0.88 ? 0xffe27a : h > 0.82 ? 0xff9fe0 : mix(0xb592ff, 0xdcc8ff, ss(-0.5, 0.5, p.y));
    });
    b.face({ y: 0.02, spread: 0.13, size: 0.045 });
  },
  squish_cube: (b) => {
    b.add(roundBox(0.46, 0.46, 0.46, 5), (p) => mix(0xff9f7a, 0xffc7a8, ss(-0.4, 0.4, p.y)));
    b.face({ y: 0.02, spread: 0.14, size: 0.05 });
  },
  puffy_star: (b) => {
    b.add(blob({
      sx: 1, sy: 1, sz: 1,
      warp: (p, d) => {
        const phi = Math.atan2(d.x, d.y);
        const s0 = 0.55 + 0.45 * Math.pow((Math.cos(phi * 5) + 1) / 2, 1.4);
        const s = s0 + (0.55 - s0) * Math.abs(d.z) ** 1.5;
        p.set(d.x * s * 0.62, d.y * s * 0.62, d.z * 0.3);
      },
    }), (p) => mix(0xffd84a, 0xfff2a0, ss(-0.3, 0.5, p.y)));
    b.face({ y: 0.0, spread: 0.11, size: 0.045 });
  },
  rainbow_swirl: (b) => {
    b.add(blob({ sx: 0.5, sy: 0.5, sz: 0.5, flat: 0.8 }), (p) => hsl(Math.atan2(p.x, p.z) / (Math.PI * 2) + p.y * 0.9, 0.75, 0.72));
    b.face({ y: 0.02, spread: 0.13, size: 0.045 });
  },
  galaxy_ball: (b) => {
    b.add(blob({ sx: 0.5, sy: 0.5, sz: 0.5, flat: 0.8, seg: 64 }), (p, i) => {
      const h = hash(i);
      return h > 0.95 ? 0xffffff : h > 0.91 ? 0xffb3f0 : h > 0.88 ? 0x9fe8ff : mix(0x26246e, 0x8a4ab8, ss(-0.5, 0.6, p.y + 0.2 * Math.sin(p.x * 8)));
    });
    b.face({ y: 0.02, spread: 0.13, size: 0.045 });
  },

  mochi_cat: (b) => {
    const body = blob({ sx: 0.62, sy: 0.46, sz: 0.56, flat: 0.45 });
    b.add(body, (p) => (p.y > 0.3 && Math.abs(Math.sin(p.x * 22)) > 0.75 && Math.abs(p.x) < 0.2 ? 0xbcb3d6 : 0xe6e0f2));
    for (const k of [-1, 1]) {
      b.add(blob({ sx: 0.13, sy: 0.18, sz: 0.08, r: (d) => 1 - 0.55 * ss(-0.2, 1, d.y) }), 0xe6e0f2, { x: k * 0.3, y: 0.42, rz: -k * 0.35 });
      b.add(blob({ sx: 0.07, sy: 0.1, sz: 0.03, r: (d) => 1 - 0.55 * ss(-0.2, 1, d.y) }), 0xffb6c8, { x: k * 0.3, y: 0.41, z: 0.06, rz: -k * 0.35 });
    }
    b.face({ y: 0.0, spread: 0.17, size: 0.05 });
  },
  mochi_frog: (b) => {
    b.add(blob({ sx: 0.62, sy: 0.44, sz: 0.56, flat: 0.45 }), (p) => (p.z > 0.25 && p.y < -0.02 ? 0xdff2c0 : 0x96d474));
    for (const k of [-1, 1]) b.add(blob({ sx: 0.15, sy: 0.14, sz: 0.14 }), 0x96d474, { x: k * 0.22, y: 0.38, z: 0.08 });
    b.face({ y: 0.0, eyeY: 0.42, spread: 0.22, size: 0.055, mouth: 'wide' });
  },
  mochi_bunny: (b) => {
    b.add(blob({ sx: 0.6, sy: 0.46, sz: 0.55, flat: 0.45 }), 0xfff2f5);
    for (const k of [-1, 1]) {
      b.add(blob({ sx: 0.1, sy: 0.3, sz: 0.07 }), 0xfff2f5, { x: k * 0.17, y: 0.62, z: -0.05, rz: -k * 0.15 });
      b.add(blob({ sx: 0.05, sy: 0.22, sz: 0.03 }), 0xffb6c8, { x: k * 0.17, y: 0.62, z: 0.02, rz: -k * 0.15 });
    }
    b.face({ y: 0.0, spread: 0.16, size: 0.05, mouth: 'o' });
  },
  mochi_cow: (b) => {
    b.add(blob({ sx: 0.62, sy: 0.46, sz: 0.56, flat: 0.45 }),
      (p) => (Math.sin(p.x * 9 + 1) * Math.sin(p.y * 8 + 0.5) * Math.sin(p.z * 7 + 2) > 0.3 && p.y > -0.05 && p.z < 0.3 ? 0x3a3238 : 0xfdfbf6));
    const sn = b.surf(0, -0.16);
    b.stick(new THREE.SphereGeometry(1, 24, 16), 0xffb8c4, sn.p, sn.n, 0.24, 0.13, 0.1, 0, -0.03);
    for (const k of [-1, 1]) {
      b.add(blob({ sx: 0.05, sy: 0.08, sz: 0.05, r: (d) => 1 - 0.4 * ss(0, 1, d.y) }), 0xfff1c9, { x: k * 0.18, y: 0.44 });
      b.add(blob({ sx: 0.13, sy: 0.07, sz: 0.06 }), 0xfdfbf6, { x: k * 0.6, y: 0.22, rz: k * 0.4 });
    }
    b.face({ y: 0.1, spread: 0.19, size: 0.05, mouth: 'none', cheeks: true });
  },
  axolotl: (b) => {
    b.add(blob({ sx: 0.62, sy: 0.44, sz: 0.56, flat: 0.45 }), (p) => mix(0xffa9c2, 0xffd3e0, ss(-0.3, 0.3, p.y)));
    for (const k of [-1, 1]) for (let j = 0; j < 3; j++)
      b.add(new THREE.CapsuleGeometry(0.045, 0.14, 4, 10), 0xff6f9c, { x: k * 0.6, y: 0.12 + j * 0.12, rz: -k * (0.5 + (j - 1) * 0.45) - k * 0.8 });
    b.face({ y: 0.02, spread: 0.2, size: 0.045, mouth: 'wide' });
  },
  baxter_pup: (b) => {
    const tan = 0xc98a4b;
    b.add(blob({ sx: 0.6, sy: 0.46, sz: 0.56, flat: 0.45 }), (p) =>
      (p.x > 0.04 && p.x < 0.36 && p.y > 0.02 && p.y < 0.28 && p.z > 0.2) || (p.z < -0.25 && p.y > 0.15) ? tan : 0xf8f4ec);
    for (const k of [-1, 1]) b.add(blob({ sx: 0.15, sy: 0.22, sz: 0.06 }), tan, { x: k * 0.48, y: 0.3, z: 0.05, rz: k * 0.55 });
    const nose = b.surf(0, 0.02);
    b.stick(new THREE.SphereGeometry(1, 14, 10), 0x3a2a24, nose.p, nose.n, 0.06, 0.045, 0.04, 0, 0.01);
    b.add(new THREE.TorusGeometry(0.585, 0.035, 10, 64), 0xe0393e, { y: -0.17, rx: Math.PI / 2 });
    const tag = b.surf(0, -0.24);
    b.stick(new THREE.SphereGeometry(1, 12, 8), 0xf2c230, tag.p, tag.n, 0.04, 0.04, 0.02, 0, 0.03);
    b.face({ y: 0.15, spread: 0.18, size: 0.05, mouth: 'none' });
  },

  cupcake: (b) => {
    const wrap = new THREE.CylinderGeometry(0.42, 0.33, 0.4, 48, 4);
    const pos = wrap.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
      if (r < 0.2) continue;
      const k = 1 + 0.035 * Math.sin(Math.atan2(x, z) * 24);
      pos.setX(i, x * k); pos.setZ(i, z * k);
    }
    b.add(wrap, 0x9fd3f0, { y: -0.26 });
    b.add(blob({ sx: 0.5, sy: 0.34, sz: 0.5, flat: 0.3, r: (d, th) => 1 + 0.06 * Math.sin(th * 3 + d.y * 10) * ss(-0.2, 0.9, d.y) }), 0xffb3cf, { y: 0.02 });
    b.add(new THREE.SphereGeometry(0.1, 20, 14), 0xff4566, { y: 0.4 });
    b.face({ y: -0.24, spread: 0.13, size: 0.045 });
  },
  strawberry: (b) => {
    b.add(blob({ sx: 0.5, sy: 0.56, sz: 0.48, flat: 0.92, r: (d) => 1 - 0.32 * ss(0, 1, -d.y), seg: 56 }), (p, i) =>
      hash(i) > 0.9 && p.y < 0.4 ? 0xffe680 : mix(0xff5a72, 0xff8a9a, ss(-0.4, 0.5, p.y)));
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      b.add(blob({ sx: 0.16, sy: 0.04, sz: 0.08 }), 0x5fbf5a, { x: Math.sin(a) * 0.14, y: 0.53, z: Math.cos(a) * 0.14, ry: a + Math.PI / 2, rz: 0.25 });
    }
    b.add(new THREE.CylinderGeometry(0.025, 0.03, 0.12, 8), 0x4a9a48, { y: 0.6 });
    b.face({ y: 0.08, spread: 0.15, size: 0.05 });
  },
  toast: (b) => {
    b.add(roundBox(0.5, 0.46, 0.18, 4, (p, d) => { p.x *= 1 + 0.18 * ss(0.2, 1, d.y); p.y += 0.06 * ss(0.5, 1, d.y); }),
      (p) => (Math.abs(p.z) < 0.13 ? 0xd8955a : 0xffdca0));
    b.add(roundBox(0.13, 0.045, 0.11, 4), 0xfff08a, { x: 0.12, y: 0.55, rz: 0.1 });
    b.face({ y: 0.0, spread: 0.15, size: 0.05 });
  },
  donut: (b) => {
    b.add(new THREE.TorusGeometry(0.34, 0.2, 32, 64), (p, i) => {
      if (p.z < 0.07) return 0xe7b47a;
      const h = hash(i);
      return h > 0.93 ? 0x7fd3ff : h > 0.86 ? 0xfff27a : h > 0.8 ? 0x9be88f : 0xff9ec6;
    });
    b.face({ y: -0.36, spread: 0.1, size: 0.04 });
  },
  boba_tea: (b) => {
    b.add(new THREE.CylinderGeometry(0.33, 0.27, 0.72, 48, 8), (p, i) => (p.y < -0.12 && hash(i) > 0.55 ? 0x5a3a2a : 0xead0ad));
    b.add(blob({ sx: 0.35, sy: 0.13, sz: 0.35 }), 0xfffaf2, { y: 0.37 });
    b.add(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 12), 0xff8fb8, { x: 0.1, y: 0.62, rz: -0.25 });
    b.face({ y: 0.08, spread: 0.12, size: 0.045 });
  },
  rainbow_cone: (b) => {
    b.add(new THREE.CylinderGeometry(0.26, 0.03, 0.62, 40, 6), (p) =>
      Math.sin((Math.atan2(p.x, p.z) + p.y * 2) * 8) > 0.85 || Math.sin((Math.atan2(p.x, p.z) - p.y * 2) * 8) > 0.85 ? 0xc98a48 : 0xe9b56e, { y: -0.3 });
    b.add(blob({ sx: 0.36, sy: 0.3, sz: 0.36, flat: 0.55, r: (d, th) => 1 + 0.06 * Math.max(0, Math.sin(th * 7)) * ss(-0.6, -0.3, d.y) }), (p, i) =>
      hash(i) > 0.92 ? 0xffffff : hsl(0.95 - (p.y - 0.05) * 1.6, 0.8, 0.74), { y: 0.13 });
    b.face({ y: 0.12, spread: 0.12, size: 0.045 });
  },
};

const FAMILY_DEFAULT: Record<Family, string> = { dumpling: 'mantou', ball: 'jelly_ball', animal: 'mochi_cat', food: 'cupcake' };

export const FINISH: Record<string, Finish> = {
  golden_bao: 'gold', rainbow_cone: 'foam', jelly_ball: 'jelly', glitter_ball: 'jelly', galaxy_ball: 'jelly', rainbow_swirl: 'jelly',
};

/** Build the placeholder shape of a squishy (unknown ids get their family's default shape). */
export function buildShape(id: string, family: Family): THREE.BufferGeometry {
  const make = MAKERS[id] ?? MAKERS[FAMILY_DEFAULT[family]];
  const b = new Builder();
  make(b);
  return b.build();
}

export const knownShape = (id: string) => id in MAKERS;
