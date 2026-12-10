// Built-in stand-ins made from primitives, used while a character's GLB does not exist yet.
// They have the contract's height and clip names; the "clips" are little procedural motions on
// a handful of parts (blendable like real animation, so the Actor treats both the same).
import * as THREE from 'three';

/** A pose: additive offsets per "part.channel" (channels: y, rx, ry, rz). */
export type Pose = Map<string, number>;

export interface ProcClip {
  dur: number;
  loop: boolean;
  /** Write the pose at time t (seconds) into `out` via set(). */
  fn: (t: number, set: (key: string, v: number) => void) => void;
}

export interface PlaceholderRig {
  root: THREE.Group;
  parts: Record<string, THREE.Object3D>;
  clips: Record<string, ProcClip>;
}

const sphere = new THREE.SphereGeometry(1, 28, 18);
const capsule = new THREE.CapsuleGeometry(1, 1, 6, 16);   // 3 units tall (radius 1 + length 1 + radius 1)
const cone = new THREE.ConeGeometry(1, 1, 24);
const torus = new THREE.TorusGeometry(1, 0.22, 10, 28);
const mats = new Map<number, THREE.MeshStandardMaterial>();
const mat = (c: number) => {
  let m = mats.get(c);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0 });
    mats.set(c, m);
  }
  return m;
};

function mesh(geo: THREE.BufferGeometry, color: number, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat(color));
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function pivot(name: string, x: number, y: number, z: number, ...children: THREE.Object3D[]) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  g.add(...children);
  return g;
}

const TAU = Math.PI * 2;
const loop = (dur: number, fn: ProcClip['fn']): ProcClip => ({ dur, loop: true, fn });
const once = (dur: number, fn: ProcClip['fn']): ProcClip => ({ dur, loop: false, fn });
/** 0 -> 1 -> 0 bump over a clip's length. */
const bump = (t: number, dur: number) => Math.sin(Math.PI * Math.min(1, t / dur));

// ---------------------------------------------------------------------------- people
export interface PersonLook {
  skin: number;
  hair: number;
  top: number;
  bottom: number;
  shoes: number;
  /** A pointed elf hat in this colour instead of a ponytail. */
  hat?: number;
}

export const LOOKS: Record<string, PersonLook> = {
  arianna: { skin: 0xf5cfb4, hair: 0x6b4128, top: 0xf27d6b, bottom: 0x2e3f73, shoes: 0xd9363e },
  gumdrop: { skin: 0xf6d2b8, hair: 0xe8c07a, top: 0xd8283a, bottom: 0xd8283a, shoes: 0x2c8a4a, hat: 0xd8283a },
};

function personClips(H: number): Record<string, ProcClip> {
  const leg = H * 0.27;
  return {
    idle: loop(2.4, (t, s) => {
      const p = (t / 2.4) * TAU;
      s('body.y', Math.sin(p) * H * 0.008);
      s('head.rz', Math.sin(p * 0.5) * 0.05);
      s('armL.rz', 0.08 + Math.sin(p) * 0.03);
      s('armR.rz', -0.08 - Math.sin(p) * 0.03);
    }),
    walk: loop(0.9, (t, s) => {
      const p = (t / 0.9) * TAU;
      s('legL.rx', Math.sin(p) * 0.55);
      s('legR.rx', -Math.sin(p) * 0.55);
      s('armL.rx', -Math.sin(p) * 0.5);
      s('armR.rx', Math.sin(p) * 0.5);
      s('body.y', Math.abs(Math.cos(p)) * H * 0.025);
      s('head.rz', Math.sin(p) * 0.04);
    }),
    run: loop(0.6, (t, s) => {
      const p = (t / 0.6) * TAU;
      s('legL.rx', Math.sin(p) * 0.95);
      s('legR.rx', -Math.sin(p) * 0.95);
      s('armL.rx', -Math.sin(p) * 1.0);
      s('armR.rx', Math.sin(p) * 1.0);
      s('armL.rz', 0.25);
      s('armR.rz', -0.25);
      s('body.rx', 0.18);
      s('body.y', Math.abs(Math.cos(p)) * H * 0.05);
    }),
    cheer: once(1.6, (t, s) => {
      const k = bump(t, 1.6);
      s('armL.rz', 2.6 * Math.min(1, t * 4) * (t < 1.4 ? 1 : k));
      s('armR.rz', -2.6 * Math.min(1, t * 4) * (t < 1.4 ? 1 : k));
      s('root.y', Math.abs(Math.sin(t * 7)) * H * 0.12 * k);
      s('head.rx', -0.2 * k);
    }),
    wave: once(1.6, (t, s) => {
      const k = bump(t, 1.6);
      s('armR.rz', -2.5 * Math.min(1, k * 2));
      s('armR.rx', Math.sin(t * 12) * 0.35 * k);
      s('head.rz', 0.12 * k);
    }),
    sit: loop(3, (t, s) => {
      s('root.y', -leg * 0.75 + Math.sin((t / 3) * TAU) * H * 0.004);
      s('legL.rx', -1.45);
      s('legR.rx', -1.45);
      s('armL.rx', -0.4);
      s('armR.rx', -0.4);
    }),
    look_around: loop(3, (t, s) => {
      const p = (t / 3) * TAU;
      s('head.ry', Math.sin(p) * 0.8);
      s('body.ry', Math.sin(p) * 0.2);
      s('armR.rz', -0.6);
      s('armR.rx', -1.6 * Math.max(0, Math.sin(p * 0.5)));
    }),
    pickup: once(1.2, (t, s) => {
      const k = bump(t, 1.2);
      s('body.rx', 0.9 * k);
      s('root.y', -leg * 0.35 * k);
      s('legL.rx', -0.5 * k);
      s('legR.rx', -0.5 * k);
      s('armL.rx', -1.2 * k);
      s('armR.rx', -1.2 * k);
    }),
    sleep: loop(3.5, (t, s) => {
      s('body.rx', -0.15);
      s('head.rz', 0.45 + Math.sin((t / 3.5) * TAU) * 0.03);
      s('body.y', Math.sin((t / 3.5) * TAU) * H * 0.01);
    }),
    drive: loop(1.2, (t, s) => {
      s('root.y', -leg * 0.75);
      s('legL.rx', -1.45);
      s('legR.rx', -1.45);
      s('armL.rx', -1.3 + Math.sin((t / 1.2) * TAU) * 0.08);
      s('armR.rx', -1.3 - Math.sin((t / 1.2) * TAU) * 0.08);
    }),
  };
}

/** Gumdrop's still poses and his surprised hop (1-second clips, like the contract). */
function elfPoseClips(H: number): Record<string, ProcClip> {
  const leg = H * 0.27;
  const breathe = (t: number) => Math.sin(t * TAU * 0.6) * H * 0.006;
  return {
    pose_sit: loop(1, (t, s) => {
      s('root.y', -leg * 0.8);
      s('legL.rx', -1.5); s('legR.rx', -1.5);
      s('armL.rz', 0.5); s('armR.rz', -0.5);
      s('body.y', breathe(t));
    }),
    pose_hang: loop(1, (t, s) => {
      s('armL.rz', 2.9); s('armR.rz', -2.9);
      s('legL.rx', Math.sin(t * TAU) * 0.25); s('legR.rx', -Math.sin(t * TAU) * 0.25);
      s('root.y', -H * 0.95);
    }),
    pose_lie: loop(1, (t, s) => {
      s('root.rx', -Math.PI / 2);
      s('root.y', H * 0.12);
      s('armL.rz', 1.2); s('armR.rz', -1.2);
      s('body.y', breathe(t));
    }),
    pose_peek: loop(1, (t, s) => {
      s('body.rz', 0.55);
      s('head.rz', 0.3 + Math.sin(t * TAU) * 0.05);
      s('armR.rz', -1.2);
    }),
    pose_handstand: loop(1, (t, s) => {
      s('root.rz', Math.PI);
      s('root.y', H * 1.02);
      s('armL.rz', 3.0); s('armR.rz', -3.0);
      s('legL.rz', 0.25 + Math.sin(t * TAU) * 0.08); s('legR.rz', -0.25);
    }),
    pose_wave: loop(1, (t, s) => {
      s('armR.rz', -2.6);
      s('armR.rx', Math.sin(t * TAU * 2) * 0.4);
      s('head.rz', 0.15);
    }),
    caught: once(1, (t, s) => {
      const k = bump(t, 1);
      s('root.y', H * 0.6 * k);
      s('armL.rz', 2.2 * k); s('armR.rz', -2.2 * k);
      s('legL.rx', -0.6 * k); s('legR.rx', 0.4 * k);
      s('head.rx', -0.3 * k);
    }),
  };
}

export function makePerson(look: PersonLook, H: number, withElfPoses = false): PlaceholderRig {
  const headR = H / 6;                 // head = 1/3 of the height
  const leg = H * 0.27;
  const torso = H - leg - headR * 1.9; // hips to the bottom of the head (the head overlaps a little)
  const root = new THREE.Group();

  const legPart = (side: number) => pivot(side < 0 ? 'legL' : 'legR', side * H * 0.055, leg, 0,
    mesh(capsule, look.bottom, H * 0.045, leg * 0.28, H * 0.045, 0, -leg * 0.45, 0),
    mesh(sphere, look.shoes, H * 0.06, H * 0.04, H * 0.085, 0, -leg + H * 0.035, H * 0.02));
  const armPart = (side: number) => pivot(side < 0 ? 'armL' : 'armR', side * H * 0.13, torso * 0.88, 0,
    mesh(capsule, look.top, H * 0.035, torso * 0.2, H * 0.035, side * H * 0.012, -torso * 0.32, 0),
    mesh(sphere, look.skin, H * 0.042, H * 0.042, H * 0.042, side * H * 0.015, -torso * 0.72, 0));

  const face = new THREE.Group();
  for (const side of [-1, 1]) {
    face.add(mesh(sphere, 0x1d1620, headR * 0.09, headR * 0.12, headR * 0.06, side * headR * 0.32, headR * 0.05, headR * 0.95));
    face.add(mesh(sphere, 0xf29a9a, headR * 0.15, headR * 0.09, headR * 0.05, side * headR * 0.55, -headR * 0.22, headR * 0.82));
  }
  face.add(mesh(sphere, 0x8a3a3a, headR * 0.12, headR * 0.04, headR * 0.04, 0, -headR * 0.28, headR * 0.93));
  const headParts: THREE.Object3D[] = [mesh(sphere, look.skin, headR, headR, headR), face];
  if (look.hat !== undefined) {
    headParts.push(mesh(cone, look.hat, headR * 0.85, headR * 1.6, headR * 0.85, 0, headR * 1.3, -headR * 0.1));
    headParts.push(mesh(torus, 0xffffff, headR * 0.85, headR * 0.85, headR * 0.85, 0, headR * 0.55, 0).rotateX(Math.PI / 2));
    headParts.push(mesh(sphere, 0xffffff, headR * 0.22, headR * 0.22, headR * 0.22, 0, headR * 2.1, -headR * 0.1));
  } else {
    headParts.push(mesh(sphere, look.hair, headR * 1.06, headR * 0.95, headR * 1.02, 0, headR * 0.1, -headR * 0.16));
    headParts.push(mesh(sphere, look.hair, headR * 0.34, headR * 0.42, headR * 0.34, headR * 0.15, -headR * 0.5, -headR * 1.0));
  }
  const head = pivot('head', 0, torso + headR * 0.9, 0, ...headParts);

  const body = pivot('body', 0, leg, 0,
    mesh(sphere, look.top, H * 0.13, torso * 0.55, H * 0.1, 0, torso * 0.55, 0),
    mesh(sphere, look.bottom, H * 0.135, torso * 0.32, H * 0.105, 0, torso * 0.22, 0),
    armPart(-1), armPart(1), head);
  const model = pivot('root', 0, 0, 0, body, legPart(-1), legPart(1));
  root.add(model);

  const parts: Record<string, THREE.Object3D> = {};
  model.traverse((o) => { if (o.name) parts[o.name] = o; });
  const clips = personClips(H);
  if (withElfPoses) Object.assign(clips, elfPoseClips(H));
  return { root, parts, clips };
}

// ---------------------------------------------------------------------------- Baxter
export function makeDog(H = 0.42): PlaceholderRig {
  const WHITE = 0xf7f3ec, TAN = 0xc98a4b, BROWN = 0x7a4a2a, RED = 0xd23a3a;
  const sh = H * 0.71;           // shoulder height (0.30 for 0.42)
  const legH = sh * 0.45;
  const root = new THREE.Group();
  const leg = (name: string, x: number, z: number) => pivot(name, x, legH, z,
    mesh(capsule, WHITE, 0.028, legH * 0.28, 0.028, 0, -legH * 0.5, 0),
    mesh(sphere, WHITE, 0.034, 0.022, 0.04, 0, -legH + 0.02, 0.01));
  const ear = (side: number) => mesh(sphere, TAN, 0.035, 0.05, 0.018, side * 0.06, 0.06, -0.005).rotateZ(side * 0.5);
  const head = pivot('head', 0, sh * 0.62, 0.16,
    mesh(sphere, WHITE, 0.085, 0.08, 0.085),
    mesh(sphere, WHITE, 0.05, 0.045, 0.06, 0, -0.025, 0.07),
    mesh(sphere, 0x1d1620, 0.018, 0.015, 0.015, 0, -0.015, 0.128),
    mesh(sphere, TAN, 0.045, 0.045, 0.03, 0.035, 0.02, 0.06),
    mesh(sphere, 0x1d1620, 0.012, 0.014, 0.01, -0.035, 0.02, 0.078),
    mesh(sphere, 0x1d1620, 0.012, 0.014, 0.01, 0.035, 0.02, 0.083),
    ear(-1), ear(1));
  const tail = pivot('tail', 0, sh * 0.12, -0.15, mesh(capsule, WHITE, 0.018, 0.05, 0.018, 0, 0.05, 0).rotateX(-0.3));
  const body = pivot('body', 0, legH, 0,
    mesh(sphere, WHITE, 0.1, 0.085, 0.18, 0, sh * 0.12, 0),
    mesh(capsule, WHITE, 0.05, 0.06, 0.05, 0, sh * 0.38, 0.13).rotateX(0.5),
    mesh(sphere, TAN, 0.09, 0.05, 0.1, 0, sh * 0.12 + 0.045, -0.04),
    mesh(torus, RED, 0.068, 0.068, 0.068, 0, sh * 0.2, 0.12).rotateX(Math.PI / 2.4),
    mesh(sphere, 0xe8b830, 0.014, 0.014, 0.006, 0, sh * 0.12, 0.175),
    mesh(sphere, BROWN, 0.02, 0.02, 0.02, 0, sh * 0.12 + 0.07, 0.04),
    head, tail);
  const model = pivot('root', 0, 0, 0, body, leg('legFL', -0.05, 0.11), leg('legFR', 0.05, 0.11), leg('legBL', -0.05, -0.11), leg('legBR', 0.05, -0.11));
  root.add(model);
  const parts: Record<string, THREE.Object3D> = {};
  model.traverse((o) => { if (o.name) parts[o.name] = o; });

  const gait = (dur: number, swing: number, bob: number): ProcClip => loop(dur, (t, s) => {
    const p = (t / dur) * TAU;
    s('legFL.rx', Math.sin(p) * swing); s('legBR.rx', Math.sin(p) * swing);
    s('legFR.rx', -Math.sin(p) * swing); s('legBL.rx', -Math.sin(p) * swing);
    s('body.y', Math.abs(Math.cos(p)) * bob);
    s('tail.rz', Math.sin(p * 2) * 0.5);
    s('head.rx', Math.sin(p * 2) * 0.05);
  });
  const clips: Record<string, ProcClip> = {
    idle: loop(1.2, (t, s) => {
      const p = (t / 1.2) * TAU;
      s('tail.rz', Math.sin(p * 4) * 0.7);
      s('head.rz', Math.sin(p) * 0.08);
      s('body.y', Math.sin(p) * 0.003);
    }),
    walk: gait(0.55, 0.5, 0.01),
    run: gait(0.34, 0.9, 0.03),
    sit: loop(2, (t, s) => {
      s('body.rx', -0.55);
      s('body.y', -legH * 0.35);
      s('legBL.rx', -1.2); s('legBR.rx', -1.2);
      s('legFL.rx', 0.45); s('legFR.rx', 0.45);
      s('head.rx', -0.5);
      s('tail.rz', Math.sin((t / 2) * TAU * 3) * 0.5);
    }),
    bark: once(0.7, (t, s) => {
      const k = Math.abs(Math.sin(t * 18)) * bump(t, 0.7);
      s('head.rx', -0.35 * k);
      s('body.y', 0.015 * k);
      s('tail.rz', Math.sin(t * 30) * 0.6);
    }),
    sniff: loop(1.4, (t, s) => {
      s('head.rx', 0.55 + Math.sin(t * 25) * 0.05);
      s('head.ry', Math.sin((t / 1.4) * TAU) * 0.4);
      s('body.rx', 0.15);
      s('tail.rz', Math.sin(t * 20) * 0.4);
    }),
    jump: once(0.8, (t, s) => {
      const k = bump(t, 0.8);
      s('root.y', 0.22 * k);
      s('body.rx', -0.3 * k);
      s('legFL.rx', -0.8 * k); s('legFR.rx', -0.8 * k);
      s('legBL.rx', 0.7 * k); s('legBR.rx', 0.7 * k);
      s('tail.rz', Math.sin(t * 30) * 0.7);
    }),
    sleep: loop(3, (t, s) => {
      s('body.y', -legH * 0.85);
      s('legFL.rx', 1.4); s('legFR.rx', 1.4);
      s('legBL.rx', -1.4); s('legBR.rx', -1.4);
      s('head.rx', 0.35);
      s('body.rx', Math.sin((t / 3) * TAU) * 0.02);
    }),
  };
  return { root, parts, clips };
}
