// The gym room: models/dojo.glb when it exists (docs/places/dojo.md has its spec), else a grey-box made
// from the spec's numbers, so the class always plays. The named empties (line_up_0..5, coach_spot,
// bench_seat_0..5, photo_spot, door...) are read from the model; the spec's numbers are the fallback.
import * as THREE from 'three';
import { cloneModel, loadModel } from '../../core/models';

export interface Spot { pos: THREE.Vector3; yaw: number }

export interface Room {
  root: THREE.Object3D;
  real: boolean;
  spot(name: string): Spot;
  bell: THREE.Object3D | null;
  flags: THREE.Object3D[];
  matTop: number;
}

const SPEC: Record<string, [number, number, number, number]> = {
  mat_center: [0, 0.04, 0, 0],
  coach_spot: [0, 0.04, -0.9, Math.PI],
  photo_spot: [0, 0.04, 1.8, 0],
  door: [5.2, 0, 5.0, Math.PI],
  spawn: [5.2, 0, 4.2, Math.PI],
  bench_dog: [-5.6, 0, 3.5, Math.PI / 2],
  belt_rack: [-3, 1.3, -4.88, 0],
};
for (let i = 0; i < 6; i++) {
  SPEC['line_up_' + i] = [-2.5 + i, 0.04, -2.6, 0];
  SPEC['bench_seat_' + i] = [-6.3, 0.42, -2.5 + i, Math.PI / 2];
}

const yawOf = (o: THREE.Object3D) => {
  const q = o.getWorldQuaternion(new THREE.Quaternion());
  const d = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  return Math.atan2(d.x, d.z);
};

export async function loadRoom(): Promise<Room> {
  const asset = await loadModel('dojo');
  const root = asset ? cloneModel(asset) : greybox();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.name.startsWith('cut_')) o.visible = false;
    const m = o as THREE.Mesh;
    if (m.isMesh && o.name === 'mirror') {
      m.material = new THREE.MeshStandardMaterial({ color: 0xc9dbe8, roughness: 0.12, metalness: 0.35, vertexColors: false });
    }
  });
  root.add(upperWalls());
  root.updateMatrixWorld(true);
  const spots = new Map<string, Spot>();
  const spot = (name: string): Spot => {
    let s = spots.get(name);
    if (!s) {
      const o = asset ? root.getObjectByName(name) : null;
      if (o) s = { pos: o.getWorldPosition(new THREE.Vector3()), yaw: yawOf(o) };
      else {
        const v = SPEC[name] ?? [0, 0.04, 0, 0];
        s = { pos: new THREE.Vector3(v[0], v[1], v[2]), yaw: v[3] };
      }
      spots.set(name, s);
    }
    return { pos: s.pos.clone(), yaw: s.yaw };
  };
  return {
    root, real: !!asset, spot, matTop: 0.04,
    bell: root.getObjectByName('bell') ?? null,
    flags: ['flag_0', 'flag_1'].map((n) => root.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o),
  };
}

/**
 * The walls carried on up above the model's 2.8 m (north, west, east), one-sided and facing into the room:
 * a camera inside never sees past the top of a wall, and a camera outside (the dollhouse views from the
 * south-east) looks straight through their backs as before. docs/places/dojo.md asks the model for taller walls.
 */
function upperWalls(): THREE.Object3D {
  const g = new THREE.Group();
  g.name = 'upper_walls';
  const mat = new THREE.MeshStandardMaterial({ color: 0xf1dcc2, roughness: 0.95, side: THREE.FrontSide });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe3c29c, roughness: 0.9, side: THREE.FrontSide });
  const H0 = 2.8, H1 = 9;
  const panel = (name: string, w: number, x: number, z: number, ry: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H1 - H0), mat);
    m.position.set(x, (H0 + H1) / 2, z);
    m.rotation.y = ry;
    m.name = name;
    g.add(m);
    const t = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.12), trim);
    t.position.set(x, H0 + 0.06, z);
    t.rotation.y = ry;
    t.position.addScaledVector(new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)), 0.005);
    t.name = name + '_trim';
    g.add(t);
  };
  panel('wall_up_north', 14.4, 0, -5.0, 0);
  panel('wall_up_west', 10.4, -7.0, 0, Math.PI / 2);
  panel('wall_up_east', 10.4, 7.0, 0, -Math.PI / 2);
  return g;
}

/** The spec's room from boxes: floor, walls, the blue and yellow mat, the bench, the belt rack. */
function greybox(): THREE.Object3D {
  const g = new THREE.Group();
  const box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, name = '') => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
    m.position.set(x, y, z);
    m.name = name;
    m.castShadow = h > 0.1;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  box(14.4, 0.2, 10.4, 0xe7c9a0, 0, -0.1, 0, 'floor');
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) box(0.99, 0.04, 0.99, (i + j) % 2 ? 0xffd66b : 0x6fa8dc, -4 + i, 0.02, -3 + j);
  box(14.4, 2.8, 0.2, 0xf6e7da, 0, 1.4, -5.1, 'wall_north');
  box(0.2, 2.8, 10.4, 0xf3dfd0, -7.1, 1.4, 0, 'wall_west');
  box(0.2, 2.8, 10.4, 0xf3dfd0, 7.1, 1.4, 0, 'wall_east');
  box(14.4, 0.25, 0.2, 0xf3dfd0, 0, 0.125, 5.1, 'stub_south');
  box(0.45, 0.42, 6, 0xc98f5e, -6.3, 0.21, 0, 'bench');
  box(4, 0.8, 0.15, 0xb07a52, -3, 1.3, -4.93, 'rack');
  return g;
}
