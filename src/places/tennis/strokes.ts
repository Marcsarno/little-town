// The racket, made in code, and how a person holds it. The strokes themselves are the shared clip
// pack's (tennis_ready, tennis_forehand... in public/models/anim_people.glb); the old hand-coded pose
// tables that lived here are gone. The clip viewer (src/places/clips/props.ts) uses makeRacket too.
import * as THREE from 'three';

const mats = new Map<number, THREE.MeshStandardMaterial>();
const mat = (c: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
  const key = c + (extra.opacity ? 0.5 : 0);
  let m = mats.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...extra }); mats.set(key, m); }
  return m;
};

/** Where the middle of the strings is in the racket's own space (before its scale). */
export const STRINGS = new THREE.Vector3(0, -0.37, 0);

/** A kid's racket (about 0.48 m) from simple shapes: handle down local -Y, the head's face along Z. */
export function makeRacket(frame = 0xff6f91, grip = 0x3d3a66, scale = 1) {
  const g = new THREE.Group();
  g.name = 'racket';
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.17, 10), mat(grip));
  handle.position.y = -0.085;
  const throatL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6), mat(frame));
  throatL.position.set(-0.03, -0.205, 0);
  throatL.rotation.z = -0.4;
  const throatR = throatL.clone();
  throatR.position.x = 0.03;
  throatR.rotation.z = 0.4;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.11, 8, 28), mat(frame));
  rim.scale.set(0.1, 0.13, 0.1);
  rim.position.y = -0.37;
  const strings = new THREE.Mesh(new THREE.CircleGeometry(1, 24), mat(0xfff8ee, { transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  strings.scale.set(0.095, 0.125, 1);
  strings.position.y = -0.37;
  g.add(handle, throatL, throatR, rim, strings);
  for (const m of [handle, throatL, throatR, rim]) m.castShadow = true;
  g.scale.setScalar(scale);
  return g;
}

/** The racket size for a person of this height (the same rule as the clip viewer). */
export const racketScale = (height: number) => Math.max(0.8, Math.min(1.25, height / 1.2));

/**
 * Put a racket in a person's hand socket (`socket_hand_R` or `socket_hand_L`), held the way the clip
 * viewer holds it (the pack's tennis clips are judged with exactly this). A placeholder figure has no
 * socket: the racket goes on its right arm. Returns the racket.
 */
export function holdRacket(model: THREE.Object3D, height: number, side: 'R' | 'L' = 'R', frame = 0xff6f91, grip = 0x3d3a66) {
  const r = makeRacket(frame, grip, racketScale(height));
  r.rotation.x = -0.6;
  const sock = model.getObjectByName('socket_hand_' + side) ?? model.getObjectByName(side === 'R' ? 'handR' : 'handL');
  if (sock) sock.add(r);
  else {
    const arm = model.getObjectByName(side === 'R' ? 'armR' : 'armL');
    if (arm) {
      r.position.set(0, -0.3 * height / 1.2, 0);
      arm.add(r);
    } else model.add(r);
  }
  return r;
}

/** Move a racket to the other hand (the coach feeds with the racket in the left hand). */
export function moveRacket(r: THREE.Object3D, model: THREE.Object3D, side: 'R' | 'L') {
  const sock = model.getObjectByName('socket_hand_' + side);
  if (sock && r.parent !== sock) sock.add(r);
}
