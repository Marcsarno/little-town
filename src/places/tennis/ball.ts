// The one tennis ball: the ported physics (physics.ts, fixed 1/120 s steps), a bright mesh a little
// bigger than life so it reads on a phone, a soft shadow on the court (so she can see where it is
// even high up), a fading trail, and a squash on every bounce and hit.
import * as THREE from 'three';
import { BallSim, CourtSpec, DT, EV_BOUNCE, EV_NET, RADIUS, type V3, v3 } from './physics';

export const BALL_COLOR = 0xd8f23a;
const VIS_R = 0.12;     // drawn radius (the physics radius is 0.09)
const TRAIL = 14;

export type BallMode = 'hidden' | 'held' | 'flying';

export interface Sample { t: number; p: V3; bounces: number }

export class Ball {
  readonly sim: BallSim;
  readonly object = new THREE.Group();
  mode: BallMode = 'hidden';
  /** Where it is drawn (the sim's position, or a hand, or pulled to the racket). */
  readonly at = new THREE.Vector3();
  private mesh: THREE.Mesh;
  private halo: THREE.Sprite;
  private shadow: THREE.Mesh;
  private trail: THREE.InstancedMesh;
  private trailPts: THREE.Vector3[] = [];
  private acc = 0;
  private squash = 0;
  private squashAxis = new THREE.Vector3(0, 1, 0);
  /** Seconds since it last stopped mattering (two bounces); it fades out. */
  deadT = -1;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  /** Called for every bounce (with the position) and for the net. */
  onBounce: (p: THREE.Vector3, n: number) => void = () => {};
  onNet: () => void = () => {};

  constructor(readonly court: CourtSpec, parent: THREE.Object3D) {
    this.sim = new BallSim(court);
    this.sim.friction = 0.8;
    const tex = ballTexture();
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(VIS_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.55, emissive: BALL_COLOR, emissiveIntensity: 0.28 }));
    this.mesh.castShadow = false;
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.85, toneMapped: false }));
    this.halo.scale.setScalar(VIS_R * 4.4);
    this.halo.renderOrder = 2;
    this.object.add(this.halo, this.mesh);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(VIS_R * 1.1, 20), new THREE.MeshBasicMaterial({ color: 0x1f3a2a, transparent: true, opacity: 0.35, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(VIS_R * 0.8, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }), TRAIL);
    this.trail.count = 0;
    this.trail.frustumCulled = false;
    parent.add(this.object, this.shadow, this.trail);
    this.hide();
  }

  hide() {
    this.mode = 'hidden';
    this.object.visible = this.shadow.visible = false;
    this.trailPts = [];
    this.trail.count = 0;
    this.deadT = -1;
  }

  /** Held in a hand (or anywhere): drawn at p, not simulated. */
  hold(p: THREE.Vector3) {
    if (this.mode !== 'held') { this.trailPts = []; this.deadT = -1; }
    this.mode = 'held';
    this.at.copy(p);
    this.object.visible = this.shadow.visible = true;
    (this.mesh.material as THREE.MeshStandardMaterial).opacity = 1;
  }

  launch(p: V3, vel: V3, spin: V3 = v3()) {
    this.sim.launch(p, vel, spin);
    this.mode = 'flying';
    this.acc = 0;
    this.deadT = -1;
    this.at.set(p.x, p.y, p.z);
    this.object.visible = this.shadow.visible = true;
  }

  /** Move the simulated ball to p (the racket pulls it in at contact). */
  snapTo(p: THREE.Vector3) {
    this.sim.pos = v3(p.x, p.y, p.z);
    this.at.copy(p);
  }

  /** A squash along an axis (1 = full), e.g. on the racket. */
  kick(axis: THREE.Vector3, amount = 1) {
    this.squashAxis.copy(axis).normalize();
    this.squash = amount;
  }

  /** Where the simulated ball will be: samples every step for `seconds` (on the ball's own clock). */
  future(seconds: number): Sample[] {
    const s = this.sim.clone();
    const out: Sample[] = [];
    const end = s.time + seconds;
    while (s.time < end) {
      const ev = s.step();
      out.push({ t: s.time - this.sim.time, p: { ...s.pos }, bounces: s.bounces });
      if (ev === EV_NET) break;
      if (s.bounces >= 2) break;
    }
    return out;
  }

  /** One game step. Returns the events of the step. */
  update(dt: number, pullTo: THREE.Vector3 | null = null, pullK = 0) {
    if (this.mode === 'flying') {
      this.acc += dt;
      while (this.acc >= DT) {
        this.acc -= DT;
        const before = this.sim.bounces;
        const ev = this.sim.step();
        if (ev === EV_NET) this.onNet();
        else if (ev === EV_BOUNCE || this.sim.bounces > before) {
          const p = this.sim.pos;
          this.kick(new THREE.Vector3(0, 1, 0), Math.min(1, Math.abs(this.sim.vel.y) / 5));
          this.onBounce(new THREE.Vector3(p.x, RADIUS, p.z), this.sim.bounces);
        }
        // the fences stop it (it then rolls along them)
        const q = this.sim.pos, v = this.sim.vel;
        if (Math.abs(q.x) > 6.4) { q.x = Math.sign(q.x) * 6.4; v.x *= -0.3; }
        if (q.z > 10.4) { q.z = 10.4; v.z *= -0.3; }
        if (q.z < -10.4) { q.z = -10.4; v.z *= -0.3; }
      }
      const p = this.sim.pos;
      this.at.set(p.x, Math.max(p.y, RADIUS), p.z);
      if (this.sim.bounces >= 2 && this.deadT < 0) this.deadT = 0;
    }
    if (pullTo && pullK > 0) this.at.lerp(pullTo, Math.min(1, pullK));
    if (this.deadT >= 0) {
      this.deadT += dt;
      const fade = Math.max(0, 1 - Math.max(0, this.deadT - 0.9) / 0.5);
      this.object.scale.setScalar(Math.max(0.01, fade));
      if (fade <= 0) this.hide();
    } else this.object.scale.setScalar(1);
    if (this.mode === 'hidden') return;

    // draw: position, squash, spin, shadow, trail
    this.object.position.copy(this.at).add(new THREE.Vector3(0, Math.max(0, VIS_R - RADIUS), 0));
    this.squash = Math.max(0, this.squash - dt * 9);
    const s = this.squash * 0.38;
    this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.squashAxis);
    this.mesh.quaternion.copy(this.q);
    this.mesh.scale.set(1 + s * 0.6, 1 - s, 1 + s * 0.6);
    if (this.mode === 'flying') this.mesh.rotateX(dt * 18);
    this.shadow.position.set(this.at.x, 0.022, this.at.z);
    const h = Math.max(0, this.at.y);
    this.shadow.scale.setScalar(1 + h * 0.25);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 0.38 - h * 0.08);
    const moving = this.mode === 'flying' && this.deadT < 0;
    if (moving) {
      this.trailPts.unshift(this.object.position.clone());
      if (this.trailPts.length > TRAIL) this.trailPts.length = TRAIL;
    } else if (this.trailPts.length) this.trailPts.pop();
    this.trail.count = Math.max(0, this.trailPts.length - 1);
    for (let i = 1; i < this.trailPts.length; i++) {
      const k = 1 - i / TRAIL;
      this.m4.compose(this.trailPts[i], this.q.identity(), new THREE.Vector3(k, k, k));
      this.trail.setMatrixAt(i - 1, this.m4);
    }
    this.trail.instanceMatrix.needsUpdate = true;
  }

  get visible() {
    return this.mode !== 'hidden';
  }
}

/** A tennis ball's look: bright yellow-green felt with the white curved seam. */
function ballTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 64;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#' + BALL_COLOR.toString(16).padStart(6, '0');
  g.fillRect(0, 0, 128, 64);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.beginPath();
  for (let x = 0; x <= 128; x += 2) {
    const y = 32 + Math.sin((x / 128) * Math.PI * 2) * 18;
    if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A soft white glow behind the ball so it pops off the blue court and the sky. */
function haloTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 6, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0.95)');
  r.addColorStop(0.45, 'rgba(255,255,230,0.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
