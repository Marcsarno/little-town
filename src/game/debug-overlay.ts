// ?debug=1: draws what house.json says over the house, to check it against the furniture:
// colliders (filled at floor level, outlined 1 m high), room rectangles, spawns, elf spots and
// squishy spots, with id labels. Not part of the game a child sees.
import * as THREE from 'three';
import type { HouseData } from './house-data';

const COLLIDER = 0xff3b6b;
const ROOM = 0x2b7bff;
const SPAWN = 0x1fbf5f;
const ELF = 0xffb000;
const SQUISHY = 0xd04ad8;

function label(text: string, color: string, size = 0.32) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = 'bold 44px system-ui, sans-serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 20;
  c.height = 60;
  g.font = font;
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = color;
  g.textBaseline = 'middle';
  g.fillText(text, 10, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
  s.scale.set((size * c.width) / c.height, size, 1);
  s.renderOrder = 10;
  return s;
}

export function buildDebugOverlay(data: HouseData): THREE.Group {
  const root = new THREE.Group();
  root.name = 'debug_overlay';
  const fill = new THREE.MeshBasicMaterial({ color: COLLIDER, transparent: true, opacity: 0.3, depthWrite: false, depthTest: false, toneMapped: false, side: THREE.DoubleSide });
  const line = (color: number) => new THREE.LineBasicMaterial({ color, toneMapped: false, depthTest: false });

  for (const c of data.colliders) {
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    if (c.t === 'box') {
      g.rotation.y = c.rot || 0;
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(c.w, c.d).rotateX(-Math.PI / 2), fill);
      floor.position.y = 0.03;
      const cage = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(c.w, 1, c.d)), line(COLLIDER));
      cage.position.y = 0.5;
      g.add(floor, cage);
    } else {
      const floor = new THREE.Mesh(new THREE.CircleGeometry(c.r, 32).rotateX(-Math.PI / 2), fill);
      floor.position.y = 0.03;
      const cage = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(c.r, c.r, 1, 24, 1, true), 1), line(COLLIDER));
      cage.position.y = 0.5;
      g.add(floor, cage);
    }
    root.add(g);
  }

  for (const r of data.rooms) {
    const [x0, z0, x1, z1] = r.rect;
    const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([x, z]) => new THREE.Vector3(x, 0.06, z));
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), line(ROOM)));
    const l = label(r.id, '#2b5bd8', 0.45);
    l.position.set(x0 + 0.2 + l.scale.x / 2, 0.1, z0 + 0.35);
    root.add(l);
  }

  for (const [id, [x, , z, yaw]] of Object.entries(data.spawns)) {
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.4, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: SPAWN, toneMapped: false }));
    arrow.position.set(x, 0.15, z);
    arrow.rotation.y = yaw;
    const l = label('spawn ' + id, '#138a43', 0.26);
    l.position.set(x, 0.5, z + 0.3);
    root.add(arrow, l);
  }

  for (const s of data.elfSpots) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), new THREE.MeshBasicMaterial({ color: ELF, toneMapped: false, depthTest: false }));
    dot.position.set(...s.pos);
    dot.renderOrder = 9;
    const l = label(s.id, '#b86b00', 0.24);
    l.position.set(s.pos[0], s.pos[1] + 0.25, s.pos[2] - 0.15);
    root.add(dot, l);
  }

  for (const s of data.squishySpots) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: SQUISHY, toneMapped: false, depthTest: false }));
    ring.position.set(s.pos[0], s.pos[1] + 0.05, s.pos[2]);
    ring.renderOrder = 9;
    const l = label(s.id, '#9a1fa3', 0.2);
    l.position.set(s.pos[0], s.pos[1] + 0.1, s.pos[2] + 0.22);
    root.add(ring, l);
  }
  root.traverse((o) => { o.raycast = () => {}; });
  return root;
}
