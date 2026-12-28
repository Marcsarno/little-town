// Little celebrations: confetti, sparkle bursts, and the hint trail that drifts from Arianna
// toward Gumdrop when she needs help finding him.
import * as THREE from 'three';
import { Hearts } from './hearts';

const CONFETTI_MAX = 320;
const SPARK_MAX = 400;
const COLORS = [0xff6f91, 0xffc75f, 0x6fd3ff, 0x9bde7e, 0xc59bff, 0xffffff].map((c) => new THREE.Color(c));

interface Bit { p: THREE.Vector3; v: THREE.Vector3; spin: THREE.Vector3; rot: THREE.Euler; life: number }
interface Spark { p: THREE.Vector3; v: THREE.Vector3; c: THREE.Color; life: number; max: number; s: number; trail: boolean }

export function starTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'white';
  g.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, r = k % 2 ? 6 : 31;
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Fx {
  private bits: Bit[] = [];
  private confetti: THREE.InstancedMesh;
  private sparks: Spark[] = [];
  private points: THREE.Points;
  private pos = new Float32Array(SPARK_MAX * 3);
  /** r, g, b and how solid: the sparks keep their own colour (they used to be added to the picture, and every
   *  colour came out white in a bright room). */
  private col = new Float32Array(SPARK_MAX * 4);
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private one = new THREE.Vector3(1, 1, 1);
  private trailPath: THREE.Vector3[] = [];
  private trailLen = 0;
  private trailStrength = 0;
  private trailAcc = 0;
  private heartsFx: Hearts;

  constructor(scene: THREE.Scene) {
    this.confetti = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.07, 0.04),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }),
      CONFETTI_MAX,
    );
    this.confetti.count = 0;
    this.confetti.frustumCulled = false;
    for (let i = 0; i < CONFETTI_MAX; i++) this.confetti.setColorAt(i, COLORS[i % COLORS.length]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    geo.setDrawRange(0, 0);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.16, map: starTexture(), vertexColors: true, transparent: true, depthWrite: false,
      toneMapped: false,
    }));
    this.points.frustumCulled = false;
    scene.add(this.confetti, this.points);
    this.heartsFx = new Hearts(scene);
  }

  /** Little hearts floating up from a point. */
  hearts(at: THREE.Vector3, n = 6) {
    this.heartsFx.burst(at, n);
  }

  confettiAt(at: THREE.Vector3, n = 140) {
    for (let i = 0; i < n && this.bits.length < CONFETTI_MAX; i++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2.2;
      this.bits.push({
        p: at.clone(),
        v: new THREE.Vector3(Math.cos(a) * s * 0.6, 3 + Math.random() * 2.5, Math.sin(a) * s * 0.6),
        spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        life: 2.6 + Math.random(),
      });
    }
  }

  /** A puff of sparkles (squishy pop, poke). */
  burst(at: THREE.Vector3, color = 0xfff2a8, n = 18) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.4, Math.random() - 0.5).multiplyScalar(2.2);
      this.addSpark(at.clone(), v, c, 0.5 + Math.random() * 0.4, false);
    }
  }

  /** Hint trail along a path (world points from Arianna to the elf); strength 0 = off, 1 = soft, 2 = strong. */
  trail(path: THREE.Vector3[], strength: number) {
    this.trailPath = path;
    this.trailStrength = strength;
    this.trailLen = 0;
    for (let i = 1; i < path.length; i++) this.trailLen += path[i].distanceTo(path[i - 1]);
  }

  get trailOn() {
    return this.trailStrength;
  }

  private addSpark(p: THREE.Vector3, v: THREE.Vector3, c: THREE.Color, life: number, trail: boolean) {
    if (this.sparks.length >= SPARK_MAX) return;
    this.sparks.push({ p, v, c, life, max: life, s: 0, trail });
  }

  private along(s: number, out: THREE.Vector3) {
    const path = this.trailPath;
    for (let i = 1; i < path.length; i++) {
      const seg = path[i].distanceTo(path[i - 1]);
      if (s <= seg) return out.lerpVectors(path[i - 1], path[i], seg > 0 ? s / seg : 0);
      s -= seg;
    }
    return out.copy(path[path.length - 1]);
  }

  update(dt: number) {
    this.heartsFx.update(dt);
    // confetti
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.life -= dt;
      b.v.y -= 6 * dt;
      b.v.multiplyScalar(Math.exp(-1.6 * dt));
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < 0.01) { b.p.y = 0.01; b.v.set(0, 0, 0); b.spin.set(0, 0, 0); }
      b.rot.x += b.spin.x * dt; b.rot.y += b.spin.y * dt; b.rot.z += b.spin.z * dt;
      if (b.life <= 0) this.bits.splice(i, 1);
    }
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      this.m.compose(b.p, this.q.setFromEuler(b.rot), this.one);
      this.confetti.setMatrixAt(i, this.m);
    }
    this.confetti.count = this.bits.length;
    this.confetti.instanceMatrix.needsUpdate = true;

    // hint trail: new sparks leave Arianna and float along the path to the elf
    if (this.trailStrength > 0 && this.trailPath.length > 1) {
      this.trailAcc += dt * (this.trailStrength > 1 ? 30 : 10);
      const gold = new THREE.Color(this.trailStrength > 1 ? 0xffe066 : 0xfff3b0);
      while (this.trailAcc >= 1) {
        this.trailAcc -= 1;
        this.addSpark(this.trailPath[0].clone(), new THREE.Vector3(), gold, this.trailLen / 2.2 + 0.3, true);
      }
    }

    // sparks
    let n = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0 || (s.trail && (this.trailStrength === 0 || s.s > this.trailLen))) {
        this.sparks.splice(i, 1);
        continue;
      }
      if (s.trail) {
        s.s += dt * 2.2;
        this.along(s.s, s.p);
        const w = Math.sin(s.s * 4 + i);
        s.p.x += w * 0.08;
        s.p.y += Math.cos(s.s * 3 + i) * 0.06;
      } else {
        s.v.y -= 2.5 * dt;
        s.p.addScaledVector(s.v, dt);
      }
      const k = Math.min(1, s.life / s.max * 2.5) * (s.trail ? (this.trailStrength > 1 ? 1 : 0.7) : 1);
      this.pos.set([s.p.x, s.p.y, s.p.z], n * 3);
      this.col.set([s.c.r, s.c.g, s.c.b, k], n * 4);
      n++;
    }
    const geo = this.points.geometry;
    geo.setDrawRange(0, n);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    (this.points.material as THREE.PointsMaterial).size = this.trailStrength > 1 ? 0.28 : 0.2;
  }

  dispose() {
    this.heartsFx.dispose();
    this.confetti.geometry.dispose();
    (this.confetti.material as THREE.Material).dispose();
    this.confetti.dispose();
    this.points.geometry.dispose();
    const pm = this.points.material as THREE.PointsMaterial;
    pm.map?.dispose();
    pm.dispose();
  }
}
