// The three kid cars (docs/PLACES.md): `models/car_<id>.glb` + json when they exist, otherwise toy
// placeholders built from boxes, cylinders and spheres with the same node names (body, wheel_fl,
// wheel_fr, wheel_rl, wheel_rr, steering_wheel, socket_seat, light_l, light_r; plus socket_dog,
// an extra this place asks for). Both kinds are driven the same way through CarRig.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { cloneModel, loadModel } from '../../core/models';

export type CarId = 'jeep' | 'convertible' | 'dumpling';
export const CAR_IDS: CarId[] = ['jeep', 'convertible', 'dumpling'];
export const CAR_NAMES: Record<CarId, string> = { jeep: 'Pink Jeep', convertible: 'Sparkle Car', dumpling: 'Dumpling' };

export interface CarSidecar { length?: number; width?: number; height?: number; wheelRadius?: number; wheelBase?: number; track?: number; seat?: [number, number, number] }

const WHEELS = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'] as const;

/** One car model with handles on its moving parts. Origin on the ground at the centre, facing +Z. */
export class CarRig {
  readonly root = new THREE.Group();
  readonly body: THREE.Object3D | null;
  readonly wheels: { node: THREE.Object3D; base: THREE.Quaternion; front: boolean }[] = [];
  readonly steering: { node: THREE.Object3D; base: THREE.Quaternion } | null;
  readonly seat: THREE.Object3D;
  readonly dogSeat: THREE.Object3D | null;
  readonly lights: THREE.Object3D[] = [];
  readonly bodyBase: THREE.Quaternion;
  length = 1.6;
  width = 0.95;
  wheelRadius = 0.18;
  private spin = 0;
  private qa = new THREE.Quaternion();
  private qb = new THREE.Quaternion();
  private ax = new THREE.Vector3(1, 0, 0);
  private ay = new THREE.Vector3(0, 1, 0);
  private az = new THREE.Vector3(0, 0, 1);

  constructor(readonly id: CarId, readonly model: THREE.Object3D, readonly real: boolean, side: CarSidecar | null, warn: (m: string) => void) {
    this.root.name = 'car_' + id;
    this.root.add(model);
    const find = (n: string) => model.getObjectByName(n) ?? null;
    this.body = find('body');
    if (!this.body) warn(`car_${id}.glb: node "body" missing (no body roll)`);
    this.bodyBase = this.body ? this.body.quaternion.clone() : new THREE.Quaternion();
    for (const n of WHEELS) {
      const w = find(n);
      if (w) this.wheels.push({ node: w, base: w.quaternion.clone(), front: n.endsWith('fl') || n.endsWith('fr') });
      else warn(`car_${id}.glb: node "${n}" missing`);
    }
    const sw = find('steering_wheel');
    this.steering = sw ? { node: sw, base: sw.quaternion.clone() } : null;
    if (!sw) warn(`car_${id}.glb: node "steering_wheel" missing`);
    let seat = find('socket_seat');
    if (!seat) {
      warn(`car_${id}.glb: node "socket_seat" missing; using the json seat or the middle of the car`);
      seat = new THREE.Object3D();
      seat.name = 'socket_seat';
      const s = side?.seat ?? [0, 0.3, -0.1];
      seat.position.set(s[0], s[1], s[2]);
      model.add(seat);
    }
    this.seat = seat;
    this.dogSeat = find('socket_dog');
    for (const n of ['light_l', 'light_r']) {
      const l = find(n);
      if (l) this.lights.push(l);
    }
    // size: the sidecar, else measured
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    this.length = side?.length ?? size.z;
    this.width = side?.width ?? size.x;
    this.wheelRadius = side?.wheelRadius ?? (this.wheels[0] ? Math.max(0.08, this.wheels[0].node.getWorldPosition(new THREE.Vector3()).y - box.min.y) : 0.18);
    if (real && (size.z < 0.9 || size.z > 2.6 || size.x > 1.6)) warn(`car_${id}.glb is ${size.x.toFixed(2)} x ${size.z.toFixed(2)} m (contract: about 0.95 x 1.5-1.7, facing +Z)`);
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
    });
  }

  /**
   * Pose the moving parts: wheel spin from the distance rolled, front wheels and steering wheel
   * turned by `steer` (-1 right .. 1 left), body roll and pitch in radians.
   */
  pose(rolled: number, steer: number, roll: number, pitch: number) {
    this.spin += rolled / this.wheelRadius;
    for (const w of this.wheels) {
      this.qa.setFromAxisAngle(this.ay, w.front ? steer * 0.45 : 0);
      this.qb.setFromAxisAngle(this.ax, this.spin);
      w.node.quaternion.copy(w.base).multiply(this.qa).multiply(this.qb);
    }
    if (this.steering) {
      this.qa.setFromAxisAngle(this.az, -steer * 1.8);
      this.steering.node.quaternion.copy(this.steering.base).multiply(this.qa);
    }
    if (this.body) {
      this.qa.setFromAxisAngle(this.az, roll);
      this.qb.setFromAxisAngle(this.ax, pitch);
      this.body.quaternion.copy(this.bodyBase).multiply(this.qb).multiply(this.qa);
    }
  }
}

/** Load a car (the GLB if it is there, otherwise the placeholder). */
export async function loadCar(id: CarId, warn: (m: string) => void): Promise<CarRig> {
  const asset = await loadModel('car_' + id);
  if (asset) {
    const side = asset.sidecar as unknown as CarSidecar | null;
    if (!side) warn(`car_${id}.json missing; sizes measured from the model`);
    return new CarRig(id, cloneModel(asset), true, side, warn);
  }
  return new CarRig(id, buildPlaceholder(id), false, null, () => {});
}

// ------------------------------------------------------------------ placeholders
const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: number, rough = 0.6, metal = 0, emissive = 0) {
  const key = `${color}|${rough}|${metal}|${emissive}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: emissive ? 1.2 : 0 });
    mats.set(key, m);
  }
  return m;
}
const geoCache = new Map<string, THREE.BufferGeometry>();
const rbox = (w: number, h: number, d: number, r: number) => {
  const k = `${w}|${h}|${d}|${r}`;
  let g = geoCache.get(k);
  if (!g) geoCache.set(k, (g = new RoundedBoxGeometry(w, h, d, 3, r)));
  return g;
};
const sphere = new THREE.SphereGeometry(1, 24, 16);
const cylinder = new THREE.CylinderGeometry(1, 1, 1, 22);
const torus = new THREE.TorusGeometry(1, 0.18, 10, 28);

function m(geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(geo, material);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  return o;
}

function group(name: string, x = 0, y = 0, z = 0, ...kids: THREE.Object3D[]) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  if (kids.length) g.add(...kids);
  return g;
}

function wheel(name: string, x: number, y: number, z: number, r: number, w: number, tyre: number, hub: number) {
  const t = m(cylinder, mat(tyre, 0.85), 0, 0, 0, r, w, r);
  t.rotation.z = Math.PI / 2;
  const h = m(cylinder, mat(hub, 0.35, 0.3), Math.sign(x) * w * 0.3, 0, 0, r * 0.55, w * 0.5, r * 0.55);
  h.rotation.z = Math.PI / 2;
  const dot = m(sphere, mat(0xffffff, 0.4), Math.sign(x) * w * 0.55, r * 0.3, 0, r * 0.12, r * 0.12, r * 0.12);   // shows the spin
  return group(name, x, y, z, t, h, dot);
}

/** Steering wheel at its hub, column axis = local Z (tilted back toward the driver). */
function steeringWheel(y: number, z: number, color: number) {
  const ring = m(torus, mat(color, 0.5), 0, 0, 0, 0.11, 0.11, 0.11);
  const spoke = m(rbox(0.2, 0.025, 0.02, 0.008), mat(color, 0.5), 0, 0, 0);
  const g = group('steering_wheel', 0, y, z, ring, spoke);
  g.rotation.x = -0.7;   // its +Z points up and back at her
  return g;
}

function seatSocket(y: number, z: number) {
  const s = group('socket_seat', 0, y, z);
  return s;
}

function lights(y: number, z: number, x: number, color = 0xfff4c4) {
  return [group('light_l', -x, y, z, m(sphere, mat(color, 0.3, 0, color), 0, 0, 0, 0.07, 0.07, 0.04)),
    group('light_r', x, y, z, m(sphere, mat(color, 0.3, 0, color), 0, 0, 0, 0.07, 0.07, 0.04))];
}

function buildPlaceholder(id: CarId): THREE.Group {
  const root = new THREE.Group();
  root.name = 'car_' + id + '_placeholder';
  if (id === 'jeep') {
    const PINK = 0xff7eb6, DARK = 0x3a3346;
    const body = group('body', 0, 0.36, 0,
      m(rbox(0.95, 0.34, 1.6, 0.1), mat(PINK, 0.45), 0, 0, 0),
      m(rbox(0.85, 0.1, 0.55, 0.04), mat(0xffd1e6, 0.6), 0, 0.2, 0.45),                        // bonnet
      m(rbox(0.88, 0.05, 0.05, 0.02), mat(0xffffff, 0.3, 0.2), 0, 0.12, 0.81),                  // bumper
      m(rbox(0.52, 0.12, 0.04, 0.02), mat(DARK, 0.5), 0, 0.02, 0.81),                          // grille
      m(rbox(0.42, 0.12, 0.42, 0.06), mat(0xfff0f6, 0.7), 0, 0.18, -0.18),                      // seat
      m(rbox(0.42, 0.36, 0.08, 0.04), mat(0xfff0f6, 0.7), 0, 0.36, -0.37),                      // seat back
      m(rbox(0.9, 0.05, 0.05, 0.02), mat(0xffffff, 0.3, 0.2), 0, 0.62, 0.15),                    // windscreen top
      m(rbox(0.04, 0.42, 0.04, 0.02), mat(0xffffff, 0.3, 0.2), -0.43, 0.4, 0.15),
      m(rbox(0.04, 0.42, 0.04, 0.02), mat(0xffffff, 0.3, 0.2), 0.43, 0.4, 0.15),
      m(rbox(0.04, 0.55, 0.04, 0.02), mat(DARK, 0.5), -0.43, 0.45, -0.5),                       // roll bar
      m(rbox(0.04, 0.55, 0.04, 0.02), mat(DARK, 0.5), 0.43, 0.45, -0.5),
      m(rbox(0.9, 0.05, 0.05, 0.02), mat(DARK, 0.5), 0, 0.72, -0.5),
      m(cylinder, mat(DARK, 0.8), 0, 0.05, -0.86, 0.17, 0.08, 0.17).rotateX(Math.PI / 2),     // spare wheel
      m(sphere, mat(0xffd34d, 0.4), 0, 0.05, -0.91, 0.07, 0.07, 0.03),                         // star on it
      steeringWheel(0.36, 0.12, DARK),
      seatSocket(0.24, -0.16),
      group('socket_dog', 0.28, 0.24, -0.62),
      ...lights(0.06, 0.8, 0.33));
    root.add(body);
    for (const [n, x, z] of [['wheel_fl', -0.47, 0.52], ['wheel_fr', 0.47, 0.52], ['wheel_rl', -0.47, -0.52], ['wheel_rr', 0.47, -0.52]] as const)
      root.add(wheel(n, x, 0.21, z, 0.21, 0.17, DARK, 0xffffff));
  } else if (id === 'convertible') {
    const LILAC = 0xb69cff, TEAL = 0x5fe0d0, CHROME = 0xf2f2ff;
    const body = group('body', 0, 0.3, 0,
      m(rbox(0.92, 0.28, 1.65, 0.13), mat(LILAC, 0.22, 0.45), 0, 0, 0),
      m(rbox(0.8, 0.12, 0.6, 0.06), mat(LILAC, 0.22, 0.45), 0, 0.16, 0.45),
      m(rbox(0.8, 0.14, 0.4, 0.06), mat(LILAC, 0.22, 0.45), 0, 0.16, -0.62),
      m(rbox(0.94, 0.05, 1.5, 0.02), mat(TEAL, 0.25, 0.4), 0, 0.03, 0),                         // sparkly stripe
      m(rbox(0.72, 0.3, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: 0xcff6ff, roughness: 0.05, transparent: true, opacity: 0.45 }), 0, 0.37, 0.18).rotateX(-0.35),
      m(rbox(0.44, 0.12, 0.42, 0.06), mat(0xffffff, 0.6), 0, 0.17, -0.18),
      m(rbox(0.44, 0.34, 0.08, 0.04), mat(0xffffff, 0.6), 0, 0.33, -0.38),
      m(rbox(0.9, 0.06, 0.06, 0.03), mat(CHROME, 0.15, 0.8), 0, -0.04, 0.84),
      m(rbox(0.9, 0.06, 0.06, 0.03), mat(CHROME, 0.15, 0.8), 0, -0.04, -0.84),
      steeringWheel(0.33, 0.12, 0xffffff),
      seatSocket(0.22, -0.16),
      group('socket_dog', 0, 0.24, -0.62),
      ...lights(0.03, 0.83, 0.32, 0xfffbe0));
    // sparkles: little shiny dots on the paint
    for (let k = 0; k < 14; k++) body.add(m(sphere, mat(0xffffff, 0.1, 0.6, 0x666666), (Math.random() - 0.5) * 0.9, 0.14, (Math.random() - 0.5) * 1.5, 0.018, 0.018, 0.018));
    root.add(body);
    for (const [n, x, z] of [['wheel_fl', -0.45, 0.55], ['wheel_fr', 0.45, 0.55], ['wheel_rl', -0.45, -0.55], ['wheel_rr', 0.45, -0.55]] as const)
      root.add(wheel(n, x, 0.17, z, 0.17, 0.13, 0x3a3346, CHROME));
  } else {
    const DOUGH = 0xfff4e0, PLEAT = 0xf2dcc0;
    const shell = m(sphere, mat(DOUGH, 0.75), 0, 0.12, 0, 0.5, 0.42, 0.78);
    const pleats = [] as THREE.Object3D[];
    for (let k = 0; k < 7; k++) {
      const p = m(sphere, mat(PLEAT, 0.8), 0, 0.42, -0.42 + k * 0.14, 0.06, 0.1, 0.07);
      pleats.push(p);
    }
    const face = [
      m(sphere, mat(0x2a1d24, 0.3), -0.16, 0.22, 0.73, 0.045, 0.055, 0.03),
      m(sphere, mat(0x2a1d24, 0.3), 0.16, 0.22, 0.73, 0.045, 0.055, 0.03),
      m(sphere, mat(0xff9aa8, 0.8), -0.28, 0.12, 0.68, 0.07, 0.04, 0.03),
      m(sphere, mat(0xff9aa8, 0.8), 0.28, 0.12, 0.68, 0.07, 0.04, 0.03),
      m(torus, mat(0x8a3a3a, 0.6), 0, 0.12, 0.75, 0.05, 0.03, 0.03),
    ];
    const cockpit = m(sphere, mat(0xffd6e0, 0.7), 0, 0.33, -0.12, 0.3, 0.12, 0.3);
    const body = group('body', 0, 0.2, 0, shell, ...pleats, ...face, cockpit,
      m(rbox(0.4, 0.3, 0.08, 0.04), mat(0xffd6e0, 0.7), 0, 0.42, -0.36),
      steeringWheel(0.46, 0.12, 0xff8fb1),
      seatSocket(0.36, -0.14),
      group('socket_dog', 0, 0.42, -0.56),
      ...lights(0.05, 0.74, 0.36, 0xfff0b0));
    root.add(body);
    for (const [n, x, z] of [['wheel_fl', -0.42, 0.48], ['wheel_fr', 0.42, 0.48], ['wheel_rl', -0.42, -0.48], ['wheel_rr', 0.42, -0.48]] as const)
      root.add(wheel(n, x, 0.14, z, 0.14, 0.12, 0xff8fb1, 0xffffff));
  }
  root.traverse((o) => {
    const mm = o as THREE.Mesh;
    if (mm.isMesh) { mm.castShadow = true; mm.receiveShadow = true; }
  });
  return root;
}
