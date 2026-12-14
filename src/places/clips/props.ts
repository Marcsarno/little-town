// Simple props for the clip viewer, held in the sockets the pack's json names (`props`), so a clip can
// be judged with the thing it is made for. Places use their own props; these are only for looking.
import * as THREE from 'three';
import { makeRacket } from '../tennis/strokes';

const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 });

function ball(r = 0.06, c = 0xff7a59) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat(c));
  m.castShadow = true;
  return m;
}

function box() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.22), mat(0xd9a066));
  m.castShadow = true;
  // held between the palms: the box centre sits half a box in from the right hand, toward the left
  m.position.set(0.13, -0.03, 0.02);
  return m;
}

function book() {
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.22), mat(0x6fa8dc));
  a.position.set(0.085, 0, 0);
  const b = a.clone();
  b.position.x = -0.085;
  g.add(a, b);
  g.rotation.x = -1.2;
  g.position.set(0.09, 0.02, 0.05);
  return g;
}

function spoon() {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 8), mat(0xf2e6d0));
  s.position.y = -0.045;
  const bowlOf = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mat(0xf2e6d0));
  bowlOf.position.y = -0.11;
  g.add(s, bowlOf);
  return g;
}

function bowl() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0xff9ec4));
  m.material.side = THREE.DoubleSide;
  m.position.set(0, -0.02, 0.06);
  return m;
}

function mop() {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 8), mat(0x9a7b5a));
  stick.position.y = -0.25;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.08), mat(0x7fc8a9));
  head.position.y = -0.7;
  g.add(stick, head);
  return g;
}

function belt() {
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 16), mat(0xffd34d));
  return m;
}

const MAKERS: Record<string, (scale: number) => THREE.Object3D> = {
  racket: (s) => { const r = makeRacket(0xff6f91, 0x3d3a66, Math.max(0.8, Math.min(1.25, s))); r.rotation.x = -0.6; return r; },
  ball: () => ball(),
  box: () => box(),
  book: () => book(),
  spoon: () => spoon(),
  bowl: () => bowl(),
  mop: () => mop(),
  belt: () => belt(),
};

/** Put the props a clip asks for into the actor's sockets; returns the objects (remove them later). */
export function attachProps(model: THREE.Object3D, props: Record<string, string> | undefined, height: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  if (!props) return out;
  for (const [side, kind] of Object.entries(props)) {
    const make = MAKERS[kind];
    const sock = model.getObjectByName(side === 'R' ? 'socket_hand_R' : side === 'L' ? 'socket_hand_L' : 'socket_' + side);
    if (!make || !sock) continue;
    const o = make(height / 1.2);
    if (kind !== 'racket') o.scale.multiplyScalar(height / 1.2);
    o.name = 'prop_' + kind;
    sock.add(o);
    out.push(o);
  }
  return out;
}
