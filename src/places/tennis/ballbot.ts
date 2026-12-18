// Quest 15, "The Ball Robot Goes Bonkers" (docs/QUESTS.md 15): the club's things for it. The ball robot
// (`ball_machine` of quest_props_2, its face panel ok / dizzy / asleep), the mess of balls it sprayed, the balls it
// shoots at her and she hits back, the bench moved to mid-court with Coach Theo crouched behind it under a bucket.
// Only the pictures and the little physics are here; the steps are in quest.ts (TennisQuests).
import * as THREE from 'three';
import type { ModelAsset } from '../../core/models';
import { makeProp } from '../../game/quests/props';

const smooth = (k: number) => { const x = Math.min(1, Math.max(0, k)); return x * x * (3 - 2 * x); };

/** Where the robot stands (on his side, a little in from the net) and how big it is drawn (the prop is 0.885 m tall). */
export const ROBOT = new THREE.Vector3(0.3, 0, -2.4);
export const ROBOT_SCALE = 2.0;
/** The bench for the quest: across mid-court on her side of the net, its back to the robot (north). */
export const BENCH_Q = { x: 1.45, z: 2.35, yaw: 0 };   // (the club bench is long along its own x, its back at its -z)
/** Coach Theo crouches just south of it (her side), facing her. */
export const THEO_HIDE = new THREE.Vector3(1.45, 0, 2.95);
const BALL_SCALE = 1.6;
const GROUND = 0.033 * BALL_SCALE;

export type Face = 'ok' | 'dizzy' | 'asleep';

/** A ball on a path from a to b in `dur` seconds, `apex` m over the straight line at the middle. */
export interface Flight { o: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3; t: number; dur: number; apex: number; kind: 'in' | 'out' | 'lob'; done: boolean; onEnd: (() => void) | null }
/** A loose ball bouncing and rolling (the bonkers spray, a ball she let go by). */
interface Loose { o: THREE.Object3D; v: THREE.Vector3; life: number }

export class BotWorld {
  readonly root = new THREE.Group();
  readonly robot: THREE.Object3D;
  private body: THREE.Group;
  private faces: Record<Face, THREE.Object3D | null>;
  private button: THREE.Object3D | null;
  private buttonMats: THREE.MeshStandardMaterial[] = [];
  face: Face = 'ok';
  /** Dents so far (0..6): it wobbles more and more, stars go round its head from 3. */
  dents = 0;
  private wob = 0;
  private wobT = 0;
  private sink = 0;
  private sinkTo = 0;
  glow = false;
  private glowT = 0;
  private stars: THREE.Sprite[] = [];
  readonly mess: THREE.Object3D[] = [];
  private loose: Loose[] = [];
  readonly flights: Flight[] = [];
  /** Spraying balls every way (the offer and the intro). */
  bonkers = false;
  private sprayT = 0;
  private bench: { o: THREE.Object3D; pos: THREE.Vector3; rot: THREE.Euler } | null = null;
  bucket: THREE.Object3D | null = null;
  private bucketFly: { v: THREE.Vector3; spin: number } | null = null;
  private rnd = mulberry(7);

  constructor(private scene: THREE.Scene, private asset: ModelAsset | null, club: THREE.Object3D) {
    this.root.name = 'quest_ballbot';
    scene.add(this.root);
    // the robot, facing her end (+Z)
    const r = makeProp(asset, 'ball_machine');
    r.scale.setScalar(ROBOT_SCALE);
    this.body = new THREE.Group();
    this.body.add(r);
    const holder = new THREE.Group();
    holder.add(this.body);
    holder.position.copy(ROBOT);
    holder.name = 'quest_robot';
    this.root.add(holder);
    this.robot = holder;
    this.faces = {
      ok: r.getObjectByName('ball_machine_face_ok') ?? null,
      dizzy: r.getObjectByName('ball_machine_face_dizzy') ?? null,
      asleep: r.getObjectByName('ball_machine_face_asleep') ?? null,
    };
    this.button = r.getObjectByName('ball_machine_button') ?? null;
    this.button?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mm = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const c = mm.clone();
      c.emissive = new THREE.Color(0xff2a2a);
      c.emissiveIntensity = 0;
      m.material = c;
      this.buttonMats.push(c);
    });
    this.setFace('ok');
    // the mess it sprayed already: balls all over both halves
    for (let i = 0; i < 26; i++) {
      const o = ball(asset);
      o.position.set(-2.7 + this.rnd() * 5.4, GROUND, -5.6 + this.rnd() * 11.0);
      // (not on her spot, not where Theo crouches)
      if (Math.hypot(o.position.x, o.position.z - 6.3) < 1.2 || Math.hypot(o.position.x - THEO_HIDE.x, o.position.z - THEO_HIDE.z) < 0.9 || Math.abs(o.position.z) < 0.25) continue;
      this.root.add(o);
      this.mess.push(o);
    }
    // the bench: from the side of the court to mid-court, its back to the robot
    const b = club.getObjectByName('bench');
    if (b) {
      this.bench = { o: b, pos: b.position.clone(), rot: b.rotation.clone() };
      b.position.set(BENCH_Q.x, b.position.y, BENCH_Q.z);
      b.rotation.set(0, BENCH_Q.yaw, 0);
    }
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false }));
      s.scale.setScalar(0.26);
      s.visible = false;
      this.root.add(s);
      this.stars.push(s);
    }
  }

  setFace(f: Face) {
    this.face = f;
    for (const k of Object.keys(this.faces) as Face[]) { const o = this.faces[k]; if (o) o.visible = k === f; }
  }

  /** World points on the robot (scaled): the launch tube's mouth, the face screen, the red button. */
  tube() { return this.local(0, 0.74, 0.36); }
  faceAt() { return this.local(0, 0.5, 0.22); }
  buttonAt() { return this.local(0, 0.3, 0.2); }
  private local(x: number, y: number, z: number) {
    this.robot.updateMatrixWorld(true);
    return this.body.localToWorld(new THREE.Vector3(x * ROBOT_SCALE, y * ROBOT_SCALE, z * ROBOT_SCALE));
  }

  /** The robot rocks back after a hit (bigger with every dent). */
  bump(k = 1) {
    this.wob = Math.min(1.4, this.wob + 0.6 * k);
  }

  /** It sits down, done ("pfff"). */
  sleep() {
    this.sinkTo = 1;
    this.setFace('asleep');
    this.glow = false;
  }

  /** Put it straight to sleep (a reload after the button). */
  asleepNow() {
    this.sinkTo = this.sink = 1;
    this.setFace('asleep');
  }

  /** A ball from the tube to `to`. */
  shoot(to: THREE.Vector3, dur: number, apex: number, kind: Flight['kind'] = 'in', onEnd: (() => void) | null = null) {
    const o = ball(this.asset);
    const a = this.tube();
    o.position.copy(a);
    this.root.add(o);
    const f: Flight = { o, a, b: to.clone(), t: 0, dur, apex, kind, done: false, onEnd };
    this.flights.push(f);
    this.bump(0.25);
    return f;
  }

  /** Send a flying ball on from where it is now to `to` in `dur` (the racket, then back at the robot). */
  redirect(f: Flight, to: THREE.Vector3, dur: number, apex: number, kind: Flight['kind'], onEnd: (() => void) | null = null) {
    f.a = f.o.position.clone();
    f.b = to.clone();
    f.t = 0;
    f.dur = dur;
    f.apex = apex;
    f.kind = kind;
    f.done = false;
    f.onEnd = onEnd;
    if (!this.flights.includes(f)) this.flights.push(f);
  }

  /** A ball she let go by: it carries on, bounces and rolls away behind her. */
  letGo(f: Flight) {
    const i = this.flights.indexOf(f);
    if (i >= 0) this.flights.splice(i, 1);
    const k = 0.98;
    const p0 = this.at(f, k - 0.02), p1 = this.at(f, k);
    const v = p1.sub(p0).divideScalar(0.02 * f.dur);
    this.loose.push({ o: f.o, v, life: 3 });
  }

  private at(f: Flight, k: number) {
    const p = f.a.clone().lerp(f.b, k);
    p.y += Math.sin(Math.PI * k) * f.apex;
    return p;
  }

  /** The bucket on Coach Theo's head (rim on his crown, sunk a little). */
  wearBucket(head: THREE.Object3D, crownY: number) {
    const b = makeProp(this.asset, 'bucket');
    b.name = 'quest_bucket';
    head.updateMatrixWorld(true);
    const p = head.getWorldPosition(new THREE.Vector3());
    this.scene.add(b);
    b.position.set(p.x, crownY - 0.1, p.z);
    b.rotation.set(0, 0, 0);
    head.attach(b);
    this.bucket = b;
    return b;
  }

  /** The last ball knocks the bucket off: it flies up and away, spinning, and lands on the court. */
  bonkBucket(away: THREE.Vector3) {
    const b = this.bucket;
    if (!b) return;
    this.scene.attach(b);
    this.root.attach(b);
    this.bucketFly = { v: new THREE.Vector3(away.x * 1.6, 3.2, away.z * 1.6), spin: 9 };
  }

  /** The bucket on the court where it fell (a reload after the bonk). */
  bucketDown(at: THREE.Vector3) {
    const b = makeProp(this.asset, 'bucket');
    b.name = 'quest_bucket';
    b.position.set(at.x, 0.146, at.z);
    b.rotation.set(Math.PI / 2, 0, 0.6);
    this.root.add(b);
    this.bucket = b;
  }

  update(dt: number, t: number) {
    // the robot: a wobble that dies away (more with every dent), sinking when it sleeps
    this.wob = Math.max(0, this.wob - dt * 0.9);
    this.wobT += dt * (7 + this.dents);
    const dizzy = this.face === 'dizzy' ? 0.05 + this.dents * 0.012 : 0;
    const w = this.wob * 0.16 + dizzy;
    this.body.rotation.z = Math.sin(this.wobT) * w;
    this.body.rotation.x = -Math.abs(Math.sin(this.wobT * 0.5)) * this.wob * 0.12;
    this.sink += (this.sinkTo - this.sink) * Math.min(1, dt * 1.8);
    this.body.scale.set(1 + this.sink * 0.06, 1 - this.sink * 0.14, 1 + this.sink * 0.06);
    this.body.rotation.x -= this.sink * 0.12;
    // stars round its head from the third dent
    const on = this.dents >= 3 && this.face === 'dizzy';
    const top = this.local(0, 0.95, 0);
    this.stars.forEach((s, i) => {
      s.visible = on;
      if (!on) return;
      const a = t * 3 + (i * Math.PI * 2) / 3;
      s.position.set(top.x + Math.cos(a) * 0.38, top.y + Math.sin(a * 2) * 0.05, top.z + Math.sin(a) * 0.38);
    });
    // the red button glows when it is the thing to hit
    this.glowT += dt;
    const g = this.glow ? 0.6 + 0.6 * (0.5 + 0.5 * Math.sin(this.glowT * 7)) : 0;
    for (const m of this.buttonMats) m.emissiveIntensity = g;
    if (this.button) this.button.scale.setScalar(this.glow ? 1 + 0.12 * (0.5 + 0.5 * Math.sin(this.glowT * 7)) : 1);
    // bonkers: balls out of the tube every way
    if (this.bonkers) {
      this.sprayT -= dt;
      if (this.sprayT <= 0) {
        this.sprayT = 0.45 + this.rnd() * 0.35;
        const o = ball(this.asset);
        o.position.copy(this.tube());
        const a = (this.rnd() - 0.5) * 2.4;
        const sp = 3 + this.rnd() * 3;
        this.root.add(o);
        this.loose.push({ o, v: new THREE.Vector3(Math.sin(a) * sp, 2.5 + this.rnd() * 2.5, Math.cos(a) * sp), life: 4 });
        this.bump(0.3);
      }
    }
    // flights
    for (const f of this.flights.slice()) {
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.o.position.copy(this.at(f, k));
      f.o.rotation.x += dt * 14;
      if (k >= 1 && !f.done) {
        f.done = true;
        this.flights.splice(this.flights.indexOf(f), 1);
        const cb = f.onEnd;
        f.onEnd = null;
        cb?.();
      }
    }
    // loose balls: gravity, bounce, roll, then they rest with the mess
    for (const l of this.loose.slice()) {
      l.life -= dt;
      l.v.y -= 9.8 * dt;
      l.o.position.addScaledVector(l.v, dt);
      if (l.o.position.y < GROUND) {
        l.o.position.y = GROUND;
        if (l.v.y < -0.6) { l.v.y *= -0.55; l.v.x *= 0.8; l.v.z *= 0.8; } else { l.v.y = 0; l.v.x *= 1 - Math.min(1, dt * 1.6); l.v.z *= 1 - Math.min(1, dt * 1.6); }
      }
      // the fences keep them on the club's floor
      const p = l.o.position;
      if (Math.abs(p.x) > 5.3) { p.x = Math.sign(p.x) * 5.3; l.v.x *= -0.5; }
      if (Math.abs(p.z) > 8.7) { p.z = Math.sign(p.z) * 8.7; l.v.z *= -0.5; }
      l.o.rotation.x += l.v.length() * dt * 6;
      if (l.life <= 0 && l.v.lengthSq() < 0.05) {
        this.loose.splice(this.loose.indexOf(l), 1);
        this.mess.push(l.o);
        if (this.mess.length > 46) this.mess.shift()?.removeFromParent();
      }
    }
    // the bucket in the air
    const bf = this.bucketFly, b = this.bucket;
    if (bf && b) {
      bf.v.y -= 9.8 * dt;
      b.position.addScaledVector(bf.v, dt);
      b.rotation.x += bf.spin * dt;
      b.rotation.z += bf.spin * 0.4 * dt;
      if (b.position.y <= 0.146 && bf.v.y < 0) {
        b.position.y = 0.146;
        if (bf.v.y < -2) { bf.v.y *= -0.35; bf.v.x *= 0.5; bf.v.z *= 0.5; bf.spin *= 0.4; } else { this.bucketFly = null; b.rotation.set(Math.PI / 2, 0, b.rotation.z); }
      }
    }
    void smooth;
  }

  describe() {
    return { face: this.face, dents: this.dents, flights: this.flights.length, loose: this.loose.length, mess: this.mess.length, glow: this.glow, sink: Math.round(this.sink * 100) / 100, bucket: this.bucket ? (this.bucketFly ? 'flying' : this.bucket.parent === this.root ? 'down' : 'on') : null };
  }

  dispose() {
    if (this.bench) { this.bench.o.position.copy(this.bench.pos); this.bench.o.rotation.copy(this.bench.rot); }
    this.bucket?.removeFromParent();
    this.root.removeFromParent();
  }
}

function ball(asset: ModelAsset | null) {
  const o = makeProp(asset, 'tennis_ball');
  o.scale.setScalar(BALL_SCALE);
  return o;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let starTex: THREE.CanvasTexture | null = null;
function starTexture() {
  if (starTex) return starTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffd84a';
  g.strokeStyle = '#b07a10';
  g.lineWidth = 3;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 12 : 28;
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.stroke();
  starTex = new THREE.CanvasTexture(c);
  starTex.colorSpace = THREE.SRGBColorSpace;
  return starTex;
}
