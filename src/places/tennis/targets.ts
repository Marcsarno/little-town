// The targets step: two big bullseye hoops on the coach's half (left and right) and a stack of six
// bright cans in the middle. A ball that bounces in a hoop or flies into the stack makes a burst and a
// cheer; the cans tumble and stack themselves up again. Positions come from the court layout
// (target_0 and target_2 hoops; the cans stand a little in front of target_1).
import * as THREE from 'three';
import type { Layout } from './court';

export type TargetId = 'left' | 'cans' | 'right';

interface Can { mesh: THREE.Mesh; home: THREE.Vector3; pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Euler; spin: THREE.Vector3 }

const CAN_R = 0.15, CAN_H = 0.32;
const HOOP_R = 0.85;
const CAN_COLORS = [0xff6f91, 0xffd34d, 0x6fd3ff, 0x9b7bff, 0x7fe08a, 0xff9a3c];

export interface Target { id: TargetId; pos: THREE.Vector3; object: THREE.Object3D; pop: number; hits: number }

export class Targets {
  readonly root = new THREE.Group();
  readonly list: Target[] = [];
  private cans: Can[] = [];
  private canT = -1;
  shown = false;

  constructor(layout: Layout) {
    this.root.name = 'tennis_targets';
    const t0 = layout.targets[0].pos, t1 = layout.targets[1].pos, t2 = layout.targets[2].pos;
    // a little wider and deeper than the layout's hoop spots, so the coach (feeding from near the net)
    // never stands in front of one
    this.add('left', new THREE.Vector3(Math.min(t0[0], -2.45), 0, Math.min(t0[1], -5.6)), hoop(0xff6f91, 0xffe0ea));
    this.add('right', new THREE.Vector3(Math.max(t2[0], 2.45), 0, Math.min(t2[1], -5.6)), hoop(0x9b7bff, 0xece4ff));
    const cansAt = new THREE.Vector3(t1[0], 0, t1[1] + 0.4);
    const stack = new THREE.Group();
    const geo = new THREE.CylinderGeometry(CAN_R, CAN_R, CAN_H, 18);
    const rows = [[-1, 0, 1], [-0.5, 0.5], [0]];
    let n = 0;
    rows.forEach((row, ri) => row.forEach((x) => {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: CAN_COLORS[n % CAN_COLORS.length], roughness: 0.35, metalness: 0.15 }));
      const band = new THREE.Mesh(new THREE.CylinderGeometry(CAN_R * 1.01, CAN_R * 1.01, CAN_H * 0.3, 18), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
      m.add(band);
      m.castShadow = true;
      const home = new THREE.Vector3(x * CAN_R * 2.15, CAN_H / 2 + ri * CAN_H, 0);
      m.position.copy(home);
      stack.add(m);
      this.cans.push({ mesh: m, home, pos: home.clone(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3() });
      n++;
    }));
    // a little table so the stack stands out
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.5), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
    table.position.y = 0.02;
    table.receiveShadow = true;
    stack.add(table);
    this.add('cans', cansAt, stack);
    this.show(false);
  }

  private add(id: TargetId, pos: THREE.Vector3, object: THREE.Object3D) {
    object.position.copy(pos);
    this.root.add(object);
    this.list.push({ id, pos, object, pop: 0, hits: 0 });
  }

  show(on: boolean) {
    this.shown = on;
    this.root.visible = on;
  }

  get(id: TargetId) {
    return this.list.find((t) => t.id === id)!;
  }

  /** Where a clean shot should bounce to hit this target (cans: in front, so it flies into them). */
  aimPoint(id: TargetId) {
    const t = this.get(id);
    return id === 'cans' ? new THREE.Vector3(t.pos.x, 0, t.pos.z + 1.0) : t.pos.clone();
  }

  /** A bounce at p: did it land in a hoop? */
  bounceHit(p: THREE.Vector3): TargetId | null {
    if (!this.shown) return null;
    for (const t of this.list) if (t.id !== 'cans' && Math.hypot(p.x - t.pos.x, p.z - t.pos.z) < HOOP_R + 0.12) return t.id;
    return null;
  }

  /** A ball at p (any moment): did it fly into the cans? */
  cansHit(p: THREE.Vector3): boolean {
    if (!this.shown || this.canT >= 0) return false;
    const c = this.get('cans').pos;
    return Math.abs(p.x - c.x) < 0.55 && Math.abs(p.z - c.z) < 0.3 && p.y < CAN_H * 3 + 0.1;
  }

  /** Make a target react: a hoop pops, the cans tumble away from `from`. */
  hit(id: TargetId, dir = new THREE.Vector3(0, 0, -1)) {
    const t = this.get(id);
    t.pop = 1;
    t.hits++;
    if (id === 'cans') {
      this.canT = 0;
      for (const c of this.cans) {
        c.vel.set(dir.x * 1.5 + (Math.random() - 0.5) * 2.4, 1.5 + Math.random() * 2.2, -2.2 - Math.random() * 1.8);
        c.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 14);
      }
    }
  }

  update(dt: number) {
    for (const t of this.list) {
      if (t.id === 'cans') continue;
      t.pop = Math.max(0, t.pop - dt * 1.6);
      const s = 1 + Math.sin(t.pop * Math.PI) * 0.35;
      t.object.scale.set(s, 1 + t.pop * 2, s);
    }
    if (this.canT >= 0) {
      this.canT += dt;
      for (const c of this.cans) {
        if (this.canT < 1.6) {
          c.vel.y -= 9.8 * dt;
          c.pos.addScaledVector(c.vel, dt);
          if (c.pos.y < CAN_R) { c.pos.y = CAN_R; c.vel.y *= -0.35; c.vel.x *= 0.7; c.vel.z *= 0.7; c.spin.multiplyScalar(0.7); }
          c.rot.x += c.spin.x * dt; c.rot.y += c.spin.y * dt; c.rot.z += c.spin.z * dt;
        } else {
          // they hop back up into the stack
          const k = Math.min(1, (this.canT - 1.6) / 0.6);
          c.pos.lerp(c.home, k);
          c.rot.set(c.rot.x * (1 - k), c.rot.y * (1 - k), c.rot.z * (1 - k));
        }
        c.mesh.position.copy(c.pos);
        c.mesh.rotation.copy(c.rot);
      }
      if (this.canT >= 2.2) {
        this.canT = -1;
        for (const c of this.cans) { c.pos.copy(c.home); c.rot.set(0, 0, 0); c.mesh.position.copy(c.home); c.mesh.rotation.set(0, 0, 0); }
      }
    }
  }

  /** Points that outline a target (world), for screen boxes. */
  outline(id: TargetId): THREE.Vector3[] {
    const t = this.get(id);
    if (id === 'cans') {
      const out: THREE.Vector3[] = [];
      for (const x of [-0.5, 0.5]) for (const y of [0, CAN_H * 3]) for (const z of [-0.2, 0.2]) out.push(t.pos.clone().add(new THREE.Vector3(x, y, z)));
      return out;
    }
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; out.push(t.pos.clone().add(new THREE.Vector3(Math.cos(a) * HOOP_R, 0.05, Math.sin(a) * HOOP_R))); }
    return out;
  }
}

/** A flat bullseye ring on the court with a flag, big enough to see from the far baseline. */
function hoop(color: number, light: number) {
  const g = new THREE.Group();
  const disc = (r: number, c: number, y: number) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    return m;
  };
  g.add(disc(HOOP_R, color, 0.012), disc(HOOP_R * 0.7, light, 0.014), disc(HOOP_R * 0.4, color, 0.016), disc(HOOP_R * 0.15, 0xffffff, 0.018));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(HOOP_R, 0.05, 8, 40), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);
  // a flag on a pole behind it, so it reads from her end
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  pole.position.set(0, 0.6, -HOOP_R - 0.1);
  pole.castShadow = true;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide }));
  flag.position.set(0.25, 1.02, -HOOP_R - 0.1);
  g.add(pole, flag);
  return g;
}
