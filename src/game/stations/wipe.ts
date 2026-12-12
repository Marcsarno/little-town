// A mess you wipe away with a finger (the mop and the dishes, docs/PORTRAIT.md 5): a flat picture
// of dirt on a canvas, laid on a surface. Wherever the finger goes the dirt is rubbed out and a
// soft wet gloss is left along the stroke (soft-edged, fading out toward the layer's edges, so no
// box or brush dabs show); a coarse grid keeps count of how much dirt is left.
import * as THREE from 'three';
import type { Rng } from '../../core/rng';

const GRID = 40;
/** How strong the wet gloss is (additive). */
const SHINE = 0.2;

export class WipeLayer {
  readonly mesh: THREE.Mesh;
  private dirt: HTMLCanvasElement;
  private dc: CanvasRenderingContext2D;
  private shine: HTMLCanvasElement;
  private sc: CanvasRenderingContext2D;
  private dirtTex: THREE.CanvasTexture;
  private shineTex: THREE.CanvasTexture;
  private shineMesh: THREE.Mesh;
  private edgeTex: THREE.CanvasTexture;
  /** Dirt per grid cell at the start and now (0..1 coverage). */
  private start = new Float32Array(GRID * GRID);
  private left = new Float32Array(GRID * GRID);
  private total = 0;

  /**
   * A w x h (metres) picture lying in its local xz plane (y up), `px` canvas pixels on the long side.
   * draw(ctx, W, H) paints the dirt (anything opaque counts as dirt).
   */
  constructor(readonly w: number, readonly h: number, draw: (ctx: CanvasRenderingContext2D, W: number, H: number) => void, px = 512, round = false) {
    const W = w >= h ? px : Math.round((px * w) / h), H = w >= h ? Math.round((px * h) / w) : px;
    this.dirt = Object.assign(document.createElement('canvas'), { width: W, height: H });
    this.shine = Object.assign(document.createElement('canvas'), { width: W, height: H });
    this.dc = this.dirt.getContext('2d', { willReadFrequently: true })!;
    this.sc = this.shine.getContext('2d')!;
    if (round) {
      this.dc.save();
      this.dc.beginPath();
      this.dc.ellipse(W / 2, H / 2, W / 2, H / 2, 0, 0, Math.PI * 2);
      this.dc.clip();
    }
    draw(this.dc, W, H);
    if (round) this.dc.restore();
    this.count();
    this.dirtTex = new THREE.CanvasTexture(this.dirt);
    this.shineTex = new THREE.CanvasTexture(this.shine);
    this.dirtTex.colorSpace = this.shineTex.colorSpace = THREE.SRGBColorSpace;
    // the gloss fades out softly toward the layer's edges (an oval for a plate)
    const edge = Object.assign(document.createElement('canvas'), { width: 128, height: Math.max(8, Math.round((128 * H) / W)) });
    const ec = edge.getContext('2d')!;
    const fw = edge.width * 0.14, fh = edge.height * 0.14;
    ec.fillStyle = '#000';
    ec.fillRect(0, 0, edge.width, edge.height);
    ec.filter = `blur(${Math.min(fw, fh) * 0.6}px)`;
    ec.fillStyle = '#fff';
    ec.beginPath();
    if (round) ec.ellipse(edge.width / 2, edge.height / 2, edge.width / 2 - fw, edge.height / 2 - fh, 0, 0, Math.PI * 2);
    else ec.roundRect(fw, fh, edge.width - fw * 2, edge.height - fh * 2, Math.min(fw, fh) * 2);
    ec.fill();
    this.edgeTex = new THREE.CanvasTexture(edge);
    const geo = new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2);
    const m = (map: THREE.Texture, add = false) => new THREE.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, alphaMap: add ? this.edgeTex : null, opacity: add ? SHINE : 1,
    });
    this.mesh = new THREE.Mesh(geo, m(this.dirtTex));
    this.mesh.renderOrder = 3;
    this.mesh.userData.noOcclude = true;
    this.shineMesh = new THREE.Mesh(geo, m(this.shineTex, true));
    this.shineMesh.userData.noOcclude = true;
    this.shineMesh.renderOrder = 4;
    this.shineMesh.position.y = 0.001;
    this.mesh.add(this.shineMesh);
  }

  private count() {
    const { width: W, height: H } = this.dirt;
    const img = this.dc.getImageData(0, 0, W, H).data;
    this.start.fill(0);
    const n = new Float32Array(GRID * GRID);
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const cell = Math.floor((y / H) * GRID) * GRID + Math.floor((x / W) * GRID);
      n[cell]++;
      if (img[(y * W + x) * 4 + 3] > 60) this.start[cell]++;
    }
    this.total = 0;
    for (let i = 0; i < this.start.length; i++) {
      this.start[i] = n[i] ? this.start[i] / n[i] : 0;
      this.total += this.start[i];
    }
    this.left.set(this.start);
  }

  /** Share of the dirt wiped away (0..1). */
  get clean() {
    let l = 0;
    for (let i = 0; i < this.left.length; i++) l += this.left[i];
    return this.total > 0 ? 1 - l / this.total : 1;
  }

  /** The dirtiest remaining spot (local x, z in metres), or null when clean. */
  dirtiest(): THREE.Vector3 | null {
    let best = -1, bi = -1;
    for (let i = 0; i < this.left.length; i++) if (this.left[i] > best) { best = this.left[i]; bi = i; }
    if (best < 0.05) return null;
    const gx = (bi % GRID + 0.5) / GRID, gy = (Math.floor(bi / GRID) + 0.5) / GRID;
    return new THREE.Vector3((gx - 0.5) * this.w, 0, (gy - 0.5) * this.h);
  }

  /** A local point (metres, in the layer's plane) as canvas uv 0..1, or null off the layer. */
  uvOf(local: THREE.Vector3) {
    const u = local.x / this.w + 0.5, v = local.z / this.h + 0.5;
    return u < -0.1 || u > 1.1 || v < -0.1 || v > 1.1 ? null : { u, v };
  }

  /**
   * Wipe a stroke from local point a to b with a brush of radius r (metres). Returns how much dirt
   * this stroke took away (share of the whole).
   */
  wipe(a: THREE.Vector3, b: THREE.Vector3, r: number) {
    const { width: W, height: H } = this.dirt;
    const ua = this.uvOf(a), ub = this.uvOf(b);
    if (!ua || !ub) return 0;
    const rp = (r / this.w) * W;
    const before = this.clean;
    const stroke = (c: CanvasRenderingContext2D, style: string, width: number, op: GlobalCompositeOperation) => {
      c.globalCompositeOperation = op;
      c.strokeStyle = style;
      c.lineCap = 'round';
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(ua.u * W, ua.v * H);
      c.lineTo(ub.u * W + 0.01, ub.v * H);
      c.stroke();
    };
    stroke(this.dc, 'rgba(0,0,0,1)', rp * 2, 'destination-out');
    // the gloss: fully opaque inside the stroke (overlaps do not add up into dabs), soft at its sides
    this.sc.filter = `blur(${Math.max(1, rp * 0.35)}px)`;
    stroke(this.sc, 'rgb(255,250,240)', rp * 1.5, 'source-over');
    this.sc.filter = 'none';
    this.dirtTex.needsUpdate = this.shineTex.needsUpdate = true;
    // the grid: cells whose middle is under the stroke are clean
    const steps = Math.max(1, Math.ceil(Math.hypot((ub.u - ua.u) * W, (ub.v - ua.v) * H) / (rp * 0.5)));
    for (let s = 0; s <= steps; s++) {
      const u = ua.u + ((ub.u - ua.u) * s) / steps, v = ua.v + ((ub.v - ua.v) * s) / steps;
      const ru = r / this.w, rv = r / this.h;
      for (let gy = Math.max(0, Math.floor((v - rv) * GRID)); gy <= Math.min(GRID - 1, Math.floor((v + rv) * GRID)); gy++)
        for (let gx = Math.max(0, Math.floor((u - ru) * GRID)); gx <= Math.min(GRID - 1, Math.floor((u + ru) * GRID)); gx++) {
          const du = ((gx + 0.5) / GRID - u) / ru, dv = ((gy + 0.5) / GRID - v) / rv;
          if (du * du + dv * dv <= 1) this.left[gy * GRID + gx] = 0;
        }
    }
    return this.clean - before;
  }

  /** Fade what is left of the dirt (1 = as it is, 0 = gone). */
  fade(k: number) {
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = k;
  }

  /** The gloss left behind: 1 = as wiped, 0 = gone (above 1 for a last gleam). */
  glow(k: number) {
    (this.shineMesh.material as THREE.MeshBasicMaterial).opacity = SHINE * k;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    (this.shineMesh.material as THREE.Material).dispose();
    this.dirtTex.dispose();
    this.shineTex.dispose();
    this.edgeTex.dispose();
  }
}

// ------------------------------------------------------------------ painting helpers
/** A muddy paw print at (x, y) canvas px, pointing at angle a, size s px. */
export function pawPrint(c: CanvasRenderingContext2D, x: number, y: number, a: number, s: number, color = '#6f4a2a') {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(0, s * 0.15, s * 0.36, s * 0.3, 0, 0, Math.PI * 2);
  c.fill();
  for (const [dx, dy] of [[-0.36, -0.22], [-0.13, -0.42], [0.13, -0.42], [0.36, -0.22]]) {
    c.beginPath();
    c.ellipse(dx * s, dy * s, s * 0.11, s * 0.14, dx * 0.6, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** A wobbly blob (a puddle or a smear) round (x, y), radius r px. */
export function blob(c: CanvasRenderingContext2D, rng: Rng, x: number, y: number, r: number, color: string, lumps = 9) {
  c.fillStyle = color;
  c.beginPath();
  const k = Array.from({ length: lumps }, () => 0.7 + rng() * 0.5);
  for (let i = 0; i <= lumps * 4; i++) {
    const t = (i / (lumps * 4)) * Math.PI * 2;
    const j = (i / 4) % lumps, j0 = Math.floor(j), f = j - j0;
    const rr = r * (k[j0 % lumps] * (1 - f) + k[(j0 + 1) % lumps] * f);
    const px = x + Math.cos(t) * rr, py = y + Math.sin(t) * rr * 0.85;
    if (i) c.lineTo(px, py);
    else c.moveTo(px, py);
  }
  c.closePath();
  c.fill();
}
