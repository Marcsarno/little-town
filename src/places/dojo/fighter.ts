// A person in the gym: an Actor (real GLB or the placeholder) plus a procedural pose layer for the
// jiu-jitsu moves (poses.ts) and the belt round the waist. When a move plays, the layer blends in
// over the Actor's own clip; `off()` hands the body back to the Actor's clips (idle, walk, cheer).
//
// Placeholder: the parts root/body/head/armL/armR/legL/legR (the part at +X, "armR", is her left).
// Elbows and knees do not exist there, so a bent limb points along the average of its two halves
// and gets a little shorter. Real skeleton (blender/people/README.md, dots stripped by three.js):
// spine/chest share the spine bend, neck/head the nod, upper_arm/forearm, thigh/shin take the limbs.
import * as THREE from 'three';
import type { Actor } from '../../game/actor';
import { CH, CHANNELS, MOVES, sampleMove, type MoveDef } from './poses';
import { belt as beltInfo, beltColor } from './data';

const N = CHANNELS.length;
const ROT = [CH.pitch, CH.roll, CH.turn, CH.lean];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ARM_REST = 0.3;   // the real rig's arms rest in an A-pose; this much of it is taken back

const e = new THREE.Euler();
const q = new THREE.Quaternion();
const qi = new THREE.Quaternion();
const v = new THREE.Vector3();
const pivot = new THREE.Vector3();

export interface PhBase { o: THREE.Object3D }

export interface PlayOpts { speed?: number; fade?: number; from?: number }

export class Fighter {
  readonly scale: number;
  readonly skeleton: boolean;
  private parts: Record<string, THREE.Object3D> = {};
  private bones: Record<string, THREE.Bone> = {};
  private rest = new Map<THREE.Object3D, THREE.Quaternion>();
  private moveDef: MoveDef | null = null;
  moveName = '';
  private t = 0;
  private speed = 1;
  private scrubbing = false;
  private committed = false;
  private cur = new Float32Array(N);
  private from = new Float32Array(N);
  private next = new Float32Array(N);
  private fadeT = 1;
  private fadeDur = 0.25;
  /** Weight of the pose layer over the Actor's clips (0..1). */
  private w = 0;
  private wTarget = 0;
  private wRate = 4;
  readonly belt = new THREE.Group();
  private beltParts!: { band: THREE.Mesh; knot: THREE.Group; bar: THREE.Mesh; stripes: THREE.Mesh[] };
  beltId = 'white';
  stripes = 0;

  constructor(readonly actor: Actor, readonly H: number, readonly name: string) {
    this.scale = H / 1.2;
    let skinned = false;
    actor.model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned = true; });
    this.skeleton = skinned;
    if (skinned) {
      for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'upper_armL', 'forearmL', 'upper_armR', 'forearmR', 'thighL', 'shinL', 'thighR', 'shinR']) {
        const b = actor.model.getObjectByName(n) ?? actor.model.getObjectByName(n.replace(/([LR])$/, '.$1'));
        if (b) {
          this.bones[n] = b as THREE.Bone;
          this.rest.set(b, b.quaternion.clone());
        }
      }
    } else {
      for (const n of ['body', 'head', 'armL', 'armR', 'legL', 'legR']) {
        const o = actor.model.getObjectByName(n);
        if (o) this.parts[n] = o;
      }
    }
    this.buildBelt();
  }

  get object() {
    return this.actor.object;
  }

  // ------------------------------------------------------------------ moves
  /** Start a move from the pose table (blends from wherever the body is). */
  play(name: string, o: PlayOpts = {}) {
    const m = MOVES[name];
    if (!m) throw new Error(`no move ${name}`);
    if (name === this.moveName && m.loop && !this.scrubbing) {
      this.speed = o.speed ?? 1;
      return;
    }
    this.snapshotFrom();
    this.moveDef = m;
    this.moveName = name;
    this.t = o.from ?? 0;
    this.speed = o.speed ?? 1;
    this.scrubbing = false;
    this.committed = false;
    this.fadeDur = o.fade ?? 0.22;
    this.fadeT = this.fadeDur > 0 ? 0 : 1;
    this.wTarget = 1;
    this.wRate = 1 / Math.max(0.05, this.fadeDur);
    if (this.w < 0.01) {
      // coming from the Actor's clips: no pose to blend from inside the layer
      this.fadeT = 1;
    }
  }

  /** Hold a move at a chosen time (the hold-and-release games drive it). */
  scrub(name: string, t: number) {
    if (this.moveName !== name || !this.scrubbing) {
      this.play(name, { fade: 0.15 });
      this.scrubbing = true;
    }
    this.t = t;
  }

  /** Back to the Actor's own clips (idle, walk...). */
  off(fade = 0.3) {
    this.wTarget = 0;
    this.wRate = 1 / Math.max(0.05, fade);
  }

  get layerOn() {
    return this.wTarget > 0;
  }

  /** A one-shot move has reached its end. */
  get done() {
    const m = this.moveDef;
    return !m || (!m.loop && this.t >= m.dur);
  }

  get time() {
    return this.t;
  }

  /** Did the move pass the named mark (e.g. 'slap') during the last update? */
  passed(mark: string, prevT: number) {
    const at = this.moveDef?.marks?.[mark];
    return at !== undefined && prevT < at && this.t >= at;
  }

  private snapshotFrom() {
    this.from.set(this.cur);
    for (const i of ROT) this.from[i] = wrap(this.from[i]);
    // a travelled move has already been moved into the position
    if (this.committed) { this.from[CH.x] = 0; this.from[CH.z] = 0; }
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    this.actor.update(dt);
    const m = this.moveDef;
    if (m) {
      if (!this.scrubbing) this.t += dt * this.speed;
      sampleMove(m, this.t, this.next);
      if (m.travel && !m.loop && this.t >= m.dur && !this.committed) this.commitTravel();
      if (this.committed) { this.next[CH.x] = 0; this.next[CH.z] = 0; }
      if (this.fadeT < 1) {
        this.fadeT = Math.min(1, this.fadeT + dt / Math.max(0.01, this.fadeDur));
        const k = this.fadeT * this.fadeT * (3 - 2 * this.fadeT);
        for (let i = 0; i < N; i++) this.cur[i] = this.from[i] + (this.next[i] - this.from[i]) * k;
      } else this.cur.set(this.next);
    }
    const dw = dt * this.wRate;
    this.w = this.wTarget > this.w ? Math.min(this.wTarget, this.w + dw) : Math.max(this.wTarget, this.w - dw);
    if (this.w <= 0 && this.wTarget === 0) {
      this.moveDef = null;
      this.moveName = '';
      this.cur.fill(0);
    }
    this.apply();
  }

  private commitTravel() {
    const x = this.next[CH.x] * this.scale, z = this.next[CH.z] * this.scale;
    const yaw = this.actor.yaw;
    const o = this.actor.object.position;
    o.x += Math.cos(yaw) * x + Math.sin(yaw) * z;
    o.z += -Math.sin(yaw) * x + Math.cos(yaw) * z;
    this.committed = true;
    // keep the blend source consistent with the new position
    this.from[CH.x] -= this.next[CH.x];
    this.from[CH.z] -= this.next[CH.z];
  }

  private apply() {
    const w = this.w, c = this.cur, s = this.scale;
    const model = this.actor.model;
    // whole body: on the model inside the Actor's object (which carries position and yaw)
    if (w <= 0) {
      model.position.set(0, 0, 0);
      model.quaternion.identity();
    } else {
      e.set(0, c[CH.turn], 0, 'XYZ');
      q.setFromEuler(e);
      q.multiply(qi.setFromAxisAngle(v.set(1, 0, 0), c[CH.pitch]));
      q.multiply(qi.setFromAxisAngle(v.set(0, 1, 0), c[CH.roll]));
      q.multiply(qi.setFromAxisAngle(v.set(0, 0, 1), c[CH.lean]));
      q.slerpQuaternions(new THREE.Quaternion(), q, w);
      pivot.set(0, c[CH.pv] * s, 0);
      const rp = v.copy(pivot).applyQuaternion(q);
      model.position.set(c[CH.x] * s, c[CH.y] * s, c[CH.z] * s).add(pivot).sub(rp).multiplyScalar(1);
      model.position.multiplyScalar(w);
      model.quaternion.copy(q);
    }
    if (this.skeleton) this.applyBones(w, c);
    else this.applyParts(w, c);
  }

  private applyParts(w: number, c: Float32Array) {
    const p = this.parts;
    const add = (o: THREE.Object3D | undefined, rx: number, ry: number, rz: number, sy = 1) => {
      if (!o) return;
      o.rotation.x += rx * w;
      o.rotation.y += ry * w;
      o.rotation.z += rz * w;
      o.scale.y = 1 + (sy - 1) * w;
    };
    if (w <= 0) {
      for (const o of Object.values(p)) o.scale.y = 1;
      return;
    }
    add(p.body, c[CH.sp], c[CH.spy], -c[CH.spz]);
    add(p.head, c[CH.hd], c[CH.hdy], -c[CH.hdz]);
    // a bent limb points along the average of its two halves and is a little shorter
    add(p.armR, -(c[CH.aLf] + c[CH.eL] / 2), 0, c[CH.aLr], Math.cos(c[CH.eL] / 2) * 0.9 + 0.1);
    add(p.armL, -(c[CH.aRf] + c[CH.eR] / 2), 0, -c[CH.aRr], Math.cos(c[CH.eR] / 2) * 0.9 + 0.1);
    add(p.legR, -(c[CH.lLf] - c[CH.kL] / 2), 0, c[CH.lLo], Math.cos(c[CH.kL] / 2) * 0.85 + 0.15);
    add(p.legL, -(c[CH.lRf] - c[CH.kR] / 2), 0, -c[CH.lRo], Math.cos(c[CH.kR] / 2) * 0.85 + 0.15);
  }

  private applyBones(w: number, c: Float32Array) {
    if (w <= 0) return;
    const b = this.bones;
    const set = (n: string, rx: number, ry: number, rz: number) => {
      const bone = b[n];
      if (!bone) return;
      e.set(rx, ry, rz, 'XYZ');
      q.copy(this.rest.get(bone)!).multiply(qi.setFromEuler(e));
      bone.quaternion.slerp(q, w);
    };
    set('spine', c[CH.sp] * 0.5, c[CH.spy] * 0.5, -c[CH.spz] * 0.5);
    set('chest', c[CH.sp] * 0.5, c[CH.spy] * 0.5, -c[CH.spz] * 0.5);
    set('neck', c[CH.hd] * 0.35, c[CH.hdy] * 0.35, -c[CH.hdz] * 0.35);
    set('head', c[CH.hd] * 0.65, c[CH.hdy] * 0.65, -c[CH.hdz] * 0.65);
    set('upper_armL', -c[CH.aLf], 0, c[CH.aLr] - ARM_REST);
    set('forearmL', -c[CH.eL], 0, 0);
    set('upper_armR', -c[CH.aRf], 0, -(c[CH.aRr] - ARM_REST));
    set('forearmR', -c[CH.eR], 0, 0);
    set('thighL', -c[CH.lLf], 0, c[CH.lLo]);
    set('shinL', c[CH.kL], 0, 0);
    set('thighR', -c[CH.lRf], 0, -c[CH.lRo]);
    set('shinR', c[CH.kR], 0, 0);
  }

  // ------------------------------------------------------------------ belt
  private buildBelt() {
    const H = this.H;
    const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 1), mat(0xffffff));
    band.scale.set(H * 0.142, H * 0.045, H * 0.114);
    band.castShadow = true;
    const knot = new THREE.Group();
    const k = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), band.material);
    k.scale.set(H * 0.035, H * 0.03, H * 0.022);
    const tail = (side: number) => {
      const t = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), band.material);
      t.scale.set(H * 0.035, H * 0.11, H * 0.012);
      t.position.set(side * H * 0.022, -H * 0.06, 0);
      t.rotation.z = side * 0.25;
      return t;
    };
    knot.add(k, tail(-1), tail(1));
    knot.position.set(0, 0, H * 0.116);
    // the black bar where the stripes go, on her left hip
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat(0x2a2328));
    const ang = 0.95;   // from the front toward her left (+X)
    bar.position.set(Math.sin(ang) * H * 0.146, 0, Math.cos(ang) * H * 0.118);
    bar.rotation.y = ang;
    bar.scale.set(H * 0.075, H * 0.05, H * 0.012);
    const stripes: THREE.Mesh[] = [];
    const tape = mat(0xffffff);
    for (let i = 0; i < 4; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), tape);
      st.scale.set(0.11, 1.08, 1.3);   // in the bar's space
      st.position.set(-0.3 + i * 0.2, 0, 0.02);
      bar.add(st);
      stripes.push(st);
    }
    this.belt.add(band, knot, bar);
    this.beltParts = { band, knot, bar, stripes };
    this.belt.name = 'dojo_belt';
    // where the waist is
    if (this.skeleton) {
      const hips = this.bones.hips ?? this.bones.spine;
      if (hips) {
        // the hips bone sits at about 0.36 H; the belt goes a little above it, in model units
        const world = new THREE.Vector3(0, H * 0.42, 0);
        hips.updateWorldMatrix(true, false);
        this.actor.model.updateWorldMatrix(true, true);
        const local = hips.worldToLocal(this.actor.object.localToWorld(world.clone()));
        this.belt.position.copy(local);
        const ws = new THREE.Vector3();
        hips.getWorldScale(ws);
        this.belt.scale.setScalar(1 / (ws.x || 1));
        hips.add(this.belt);
      } else this.actor.model.add(this.belt);
    } else {
      const body = this.parts.body;
      const torso = H - H * 0.27 - (H / 6) * 1.9;
      this.belt.position.set(0, torso * 0.29, 0);
      (body ?? this.actor.model).add(this.belt);
    }
    this.setBelt('white', 0);
  }

  /** Belt colour and stripes (the real model's gi takes the same two values later). */
  setBelt(id: string, stripes: number) {
    this.beltId = id;
    this.stripes = stripes;
    const p = this.beltParts;
    (p.band.material as THREE.MeshStandardMaterial).color.setHex(beltColor(id));
    (p.bar.material as THREE.MeshStandardMaterial).color.setHex(beltInfo(id).bar);
    p.stripes.forEach((s, i) => (s.visible = i < stripes));
  }

  /** The tape of stripe i (for the ceremony's wrap). */
  stripeMesh(i: number) {
    return this.beltParts.stripes[i];
  }
}

/** A little gi collar (crossed lapels) on the placeholder's chest so the white top reads as a gi. */
export function addLapels(f: Fighter, color = 0xe3dccf) {
  if (f.skeleton) return;
  const body = f.actor.model.getObjectByName('body');
  if (!body) return;
  const H = f.H;
  const torso = H - H * 0.27 - (H / 6) * 1.9;
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
    l.scale.set(H * 0.03, torso * 0.55, H * 0.012);
    l.position.set(side * H * 0.035, torso * 0.68, H * 0.098);
    l.rotation.z = side * 0.55;
    l.rotation.x = -0.25;
    body.add(l);
  }
}
