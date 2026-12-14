// The playground built in code (no school.glb): soft toy-like shapes at the spec's numbers
// (docs/places/school.md 1.2): rubber ground, a low fence, the slide, two swings on pivots, the
// painted hopscotch, a little goal with a ball. Only used when the model is missing.
import * as THREE from 'three';
import type { SchoolLayout } from './layout';

const mat = (color: number, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough });

function box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D, name = '') {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

export function buildPlayground(layout: SchoolLayout): THREE.Group {
  const root = new THREE.Group();
  root.name = 'playground_greybox';
  box(20, 0.1, 14, 30, -0.05, 0, mat(0xf6d9a8, 0.95), root);
  const fenceM = mat(0xf2a9c0);
  box(20.3, 0.9, 0.08, 30, 0.45, -7.1, fenceM, root);
  box(0.08, 0.9, 14.2, 19.9, 0.45, 0, fenceM, root);
  box(0.08, 0.9, 14.2, 40.1, 0.45, 0, fenceM, root);
  box(20.3, 0.2, 0.08, 30, 0.1, 7.1, fenceM, root, 'stub_fence_south');

  // the slide: a ramp along the path, a platform and a ladder at the north end
  const slideM = mat(0xf5c453, 0.6);
  const path = layout.slidePath;
  for (let i = 1; i < path.length; i++) {
    const a = new THREE.Vector3(...path[i - 1]), b = new THREE.Vector3(...path[i]);
    const len = a.distanceTo(b);
    const m = box(0.6, 0.04, len + 0.01, 0, 0, 0, slideM, root);
    m.position.copy(a).add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.03, 0));
    m.rotation.x = Math.atan2(-(b.y - a.y), b.z - a.z);
  }
  const top = layout.spawns.slide_top;
  box(0.7, 0.06, 0.6, top[0], top[1] - 0.03, top[2] - 0.1, mat(0xf27d6b), root);
  for (const dx of [-0.32, 0.32]) box(0.05, top[1] + 0.5, 0.05, top[0] + dx, (top[1] + 0.5) / 2, top[2] - 0.5, mat(0x7aa7e0), root);
  for (let k = 1; k <= 4; k++) box(0.6, 0.04, 0.05, top[0], (k * top[1]) / 4.2, top[2] - 0.55 - k * 0.05, mat(0x7aa7e0), root);

  // swings: the frame and two seats hanging from pivots (the game swings the pivot about X)
  const frameM = mat(0x5a7fc0, 0.5);
  const [s0, s1] = layout.swings;
  const cx = (s0.pivot[0] + s1.pivot[0]) / 2, pz = s0.pivot[2], py = s0.pivot[1];
  box(2.5, 0.08, 0.08, cx, py, pz, mat(0xe0566b, 0.5), root);
  for (const sx of [-1.2, 1.2]) for (const sz of [-0.6, 0.6]) {
    const leg = box(0.07, py * 1.05, 0.07, cx + sx, py / 2, pz + sz / 2, frameM, root);
    leg.rotation.x = sz > 0 ? -0.29 : 0.29;
  }
  for (const s of layout.swings) {
    const pivot = new THREE.Group();
    pivot.name = s.id;
    pivot.position.set(...s.pivot);
    const drop = s.pivot[1] - s.seat;
    for (const dx of [-0.18, 0.18]) box(0.015, drop, 0.015, dx, -drop / 2, 0, mat(0x8a8a9a), pivot);
    box(0.42, 0.04, 0.2, 0, -drop - 0.02, 0, mat(s === s0 ? 0xf27d6b : 0x7fc8a9), pivot);
    root.add(pivot);
  }

  // hopscotch squares with their numbers
  layout.hopscotch.forEach(([x, z], i) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = ['#ffd1dc', '#fff0b3', '#c9f2dc', '#cfe4ff', '#ead6ff'][i % 5];
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 58, 58);
    g.fillStyle = '#5b4a6b';
    g.font = 'bold 34px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(i + 1), 32, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sq = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.43).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
    sq.position.set(x, 0.006, z);
    sq.receiveShadow = true;
    root.add(sq);
  });

  // a little goal on the east side and a ball by the kick spot
  const k = layout.spawns.kick_spot;
  const gx = k[0] + 1.85;
  const goalM = mat(0xffffff, 0.5);
  box(0.06, 1.0, 0.06, gx, 0.5, k[2] - 1.0, goalM, root);
  box(0.06, 1.0, 0.06, gx, 0.5, k[2] + 1.0, goalM, root);
  box(0.06, 0.06, 2.06, gx, 1.0, k[2], goalM, root);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(2, 1).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  net.position.set(gx + 0.5, 0.5, k[2]);
  root.add(net);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12).translate(0, 0.11, 0), mat(0xffffff, 0.5));
  ball.name = 'ball';
  ball.position.set(k[0] + 0.35, 0, k[2]);
  ball.castShadow = true;
  root.add(ball);
  return root;
}
