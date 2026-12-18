// The quests' props (docs/QUESTS.md section 4): `public/models/quest_props.glb`, one object per prop with
// exactly the contract name, origin at the base centre (hand-held things at the grip), facing +Z, metres.
// Until that file exists every prop is a simple stand-in drawn here with the same name and about the same
// size, so the real file drops in without code changes.
//
// Memory: the file is a home resident only while a quest is on (setResident in core/models.ts). Keepsakes
// on the shelf are deep copies (their own geometry), so the file can be forgotten when no quest needs it.
import * as THREE from 'three';
import { cloneModel, forgetModel, loadModel, setResident, type ModelAsset } from '../../core/models';
import { collect } from '../../core/release';
import { save } from '../../core/save';
import { QUESTS } from './defs';

const FILE = 'quest_props';
/** Quests 11 to 20's props (docs/QUESTS.md "New props"): a second file so the first stays small. */
const FILE2 = 'quest_props_2';
/** Quest 21's props (the match against Gregory): the umpire's chair and the trophy (docs/CLIPS_HANDOFF.md 8.5). */
const FILE3 = 'match_props';

/** Contract sizes (m): the longest side of each prop (the stand-ins are drawn to it). */
export const PROP_SIZE: Record<string, number> = {
  crumb: 0.06, cookie: 0.12, cookie_plate: 0.26, sock: 0.22, sock_pile: 0.3, pierogi_plate: 0.28,
  keep_shoe: 0.14, keep_cookie: 0.12, keep_sock: 0.16, keep_pierogi: 0.13, keep_frame: 0.15, keep_duck: 0.12,
  keep_ball: 0.1, keep_soap: 0.12, keep_hamster: 0.11, keep_hat: 0.14, keep_pillow: 0.13,
  keep_trophy: 0.16, umpire_chair: 2.8,
  marker: 0.18, drawing: 0.3, frame_empty: 0.4, present: 0.28, cake: 0.34, balloon: 0.6, balloon_0: 0.6, balloon_1: 0.6, balloon_2: 0.6, party_hat: 0.24,
};

/** Balloon colours (the stand-ins; the real file has its own). */
export const BALLOON_COLORS = [0xff6f9c, 0x6fc3ff, 0xffd34d];

/** Is the file in this build's list of models (tools/optimize-models.mjs writes it into index.html)? null: no list (dev). */
function listed(file = FILE): boolean | null {
  try {
    const v = JSON.parse(document.getElementById('model-versions')?.textContent || '{}') as Record<string, string>;
    return Object.keys(v).length ? `${file}.glb` in v : null;
  } catch {
    return null;
  }
}

let asset: Promise<ModelAsset | null> | null = null;
let asset2: Promise<ModelAsset | null> | null = null;
/** The second file, once read (makeProp looks there for a name the first file has not got). */
let second: ModelAsset | null = null;
/** Is the second file a resident now (propsNeeded(true) came while it was wanted)? */
let resident = false;
let asset3: Promise<ModelAsset | null> | null = null;
/** The match props, once read (makeProp looks there too). */
let third: ModelAsset | null = null;

/** Quests 11 to 20 and their keepsakes: what needs the second file. */
const LATER = QUESTS.filter((q) => q.n >= 11 && q.n <= 20);
const LATER_IDS = new Set(LATER.map((q) => q.id));
const LATER_KEEPS = new Set(LATER.map((q) => q.keepsake));

/**
 * Does anything need the second file now: a quest 11 to 20 is on, or a keepsake from it is on the shelf? A new game
 * (and quests 1 to 10) never fetch it (about 1 MB less before the first playable frame at home).
 */
export function secondWanted() {
  const a = save.quests.active;
  return (!!a && LATER_IDS.has(a.id)) || save.quests.keepsakes.some((k) => LATER_KEEPS.has(k));
}

/** A quest from 11 to 20? (the manager waits for the second file before such a quest's first step) */
export const usesSecond = (id: string) => LATER_IDS.has(id);

/**
 * Load the props files if this build has them (once each). A build without one never asks for it (no 404). The
 * second file only while secondWanted() (or once something asked for it); calling again later, when a quest 11 to
 * 20 has begun, loads it then. `forQuest`: a place staging a quest 11 to 20 that is only on offer (Coach Theo's
 * robot spraying balls before she says yes) asks with the quest's id, so its props are the real ones from the start.
 */
export function loadQuestProps(forQuest?: string): Promise<ModelAsset | null> {
  if (!asset) asset = listed() === false ? Promise.resolve(null) : loadModel(FILE);
  // the trophy on the shelf, or the match itself: the small third file too
  const three = asset3 || thirdWanted() || forQuest === 'match' ? loadMatchProps() : null;
  if (!asset2 && !secondWanted() && !(forQuest && usesSecond(forQuest))) return three ? Promise.all([asset, three]).then(([a, c]) => a ?? c) : asset;
  const two = loadSecondProps();
  return Promise.all([asset, two, three]).then(([a, b, c]) => a ?? b ?? c);
}

/** Quest 21's trophy is on the shelf, or the match is on. */
export function thirdWanted() {
  return save.quests.active?.id === 'match' || save.quests.keepsakes.includes('keep_trophy');
}

/** The match props (the umpire's chair, the trophy), once; makeProp finds them as soon as they are read. */
export function loadMatchProps(): Promise<ModelAsset | null> {
  if (!asset3) asset3 = (listed(FILE3) === false ? Promise.resolve(null) : loadModel(FILE3)).then((c) => { third = c; return c; });
  return asset3;
}

/** The second file (quests 11 to 20), once; makeProp finds its props as soon as it is read. */
export function loadSecondProps(): Promise<ModelAsset | null> {
  if (!asset2) {
    if (resident) setResident(FILE2, true);
    asset2 = (listed(FILE2) === false ? Promise.resolve(null) : loadModel(FILE2)).then((b) => { second = b; return b; });
  }
  return asset2;
}

/** A quest is on (or not): keep the files in memory while it is. Off: forget them, keeping what `scene` still uses. */
export function propsNeeded(on: boolean, scene: THREE.Object3D | null = null) {
  resident = on;
  setResident(FILE, on);
  setResident(FILE2, on && !!asset2);
  if (!on && (asset || asset2 || asset3)) {
    const keep = scene ? collect(scene) : null;
    forgetModel(FILE, keep);
    forgetModel(FILE2, keep);
    forgetModel(FILE3, keep);
    asset = null;
    asset2 = null;
    second = null;
    asset3 = null;
    third = null;
  }
}

/**
 * A prop by its contract name: a copy of the real one, or the stand-in. `own` (keepsakes): its own
 * geometry and materials, so nothing ties it to the file.
 */
export function makeProp(a: ModelAsset | null, name: string, own = false): THREE.Object3D {
  let real = a?.scene.getObjectByName(name);
  if (!real && second && second !== a) {
    real = second.scene.getObjectByName(name);
    if (real) a = second;
  }
  if (!real && third && third !== a) {
    real = third.scene.getObjectByName(name);
    if (real) a = third;
  }
  let o: THREE.Object3D;
  if (!real && name === 'sock_pile' && a?.scene.getObjectByName('sock_0')) {
    // the file has no pile: five of its own socks heaped up
    o = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const s = makeProp(a, `sock_${i}`, own);
      s.position.set((i - 2) * 0.03, i * 0.035, (i % 2) * 0.03 - 0.03);
      s.rotation.y = i * 1.3;
      o.add(s);
    }
  } else if (real) {
    o = cloneModel({ ...a!, scene: real });
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    if (own) o.traverse((x) => {
      const m = x as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry = m.geometry.clone();
      m.material = Array.isArray(m.material) ? m.material.map((q) => q.clone()) : m.material.clone();
    });
  } else o = standIn(name);
  o.name = name;
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
  });
  return o;
}

// ------------------------------------------------------------------ stand-ins (drawn in code)
const mats = new Map<number, THREE.MeshStandardMaterial>();
const mat = (c: number, rough = 0.7) => {
  let m = mats.get(c);
  if (!m) mats.set(c, (m = new THREE.MeshStandardMaterial({ color: c, roughness: rough })));
  return m;
};
const mesh = (g: THREE.BufferGeometry, c: number, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(g, mat(c));
  m.position.set(x, y, z);
  return m;
};
const grp = (...k: THREE.Object3D[]) => {
  const g = new THREE.Group();
  g.add(...k);
  return g;
};

/** The sock colours (vertex tint in the real file; five objects here). */
export const SOCK_COLORS = [0xff7aa8, 0x7cc8ff, 0xffd34d, 0x8fe08a, 0xc79bff, 0xff9b5e];

/** A sock lying on its side, toe to +Z, 0.22 m long; `c` its colour, white heel and toe. */
export function sock(c = SOCK_COLORS[0]) {
  const leg = mesh(new THREE.CapsuleGeometry(0.032, 0.1, 6, 12).rotateX(Math.PI / 2), c, 0, 0.034, -0.03);
  leg.rotation.x = -0.5;
  leg.position.y = 0.06;
  const foot = mesh(new THREE.CapsuleGeometry(0.03, 0.08, 6, 12).rotateX(Math.PI / 2), c, 0, 0.03, 0.05);
  const toe = mesh(new THREE.SphereGeometry(0.031, 12, 8), 0xffffff, 0, 0.03, 0.1);
  const heel = mesh(new THREE.SphereGeometry(0.03, 12, 8), 0xffffff, 0, 0.026, -0.0);
  const cuff = mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 14).rotateX(Math.PI / 2 - 0.5), 0xffffff, 0, 0.11, -0.085);
  return grp(leg, foot, toe, heel, cuff);
}

function cookie(bite = false) {
  const g = grp(mesh(new THREE.CylinderGeometry(0.058, 0.06, 0.018, 22).translate(0, 0.009, 0), 0xdca060));
  for (let k = 0; k < 6; k++) {
    const a = k * 2.1, r = 0.015 + (k % 3) * 0.013;
    g.add(mesh(new THREE.SphereGeometry(0.008, 8, 6), 0x5b3420, Math.cos(a) * r, 0.019, Math.sin(a) * r));
  }
  if (bite) {
    // a bite: a cream-coloured notch in the edge (the shelf's background colour shows through)
    for (const [x, z] of [[0.05, 0.02], [0.056, -0.012], [0.04, 0.042]] as const) g.add(mesh(new THREE.SphereGeometry(0.019, 10, 8), 0xfff8ee, x, 0.01, z));
  }
  return g;
}

function plate(r: number) {
  return grp(
    mesh(new THREE.CylinderGeometry(r, r * 0.82, 0.016, 28).translate(0, 0.008, 0), 0xffffff),
    mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.78, 0.004, 28).translate(0, 0.017, 0), 0xf3e6ff),
  );
}

function pierogi(face = false) {
  const g = grp(mesh(new THREE.SphereGeometry(0.06, 20, 12).scale(1, 0.4, 0.62).translate(0, 0.024, 0), 0xf7e6bd));
  const edge = mesh(new THREE.TorusGeometry(0.058, 0.007, 6, 18, Math.PI), 0xeed49a, 0, 0.03, 0);
  edge.rotation.x = Math.PI / 2;
  edge.scale.set(1, 0.62, 1);
  g.add(edge);
  if (face) {
    for (const x of [-0.016, 0.016]) g.add(mesh(new THREE.SphereGeometry(0.006, 8, 6), 0x3a2630, x, 0.04, 0.03));
    const smile = mesh(new THREE.TorusGeometry(0.012, 0.0025, 4, 10, Math.PI), 0x3a2630, 0, 0.034, 0.036);
    smile.rotation.set(Math.PI, 0, 0);
    g.add(smile, mesh(new THREE.SphereGeometry(0.007, 8, 6), 0xff8fa3, -0.03, 0.032, 0.026), mesh(new THREE.SphereGeometry(0.007, 8, 6), 0xff8fa3, 0.03, 0.032, 0.026));
  }
  return g;
}

function standIn(name: string): THREE.Object3D {
  switch (name) {
    case 'crumb': return mesh(new THREE.DodecahedronGeometry(0.03, 0).scale(1, 0.5, 1).translate(0, 0.012, 0), 0x8a4f22);
    case 'cookie': return cookie();
    case 'cookie_plate': return plate(0.13);
    case 'sock': return sock();
    case 'sock_pile': {
      const g = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const s = sock(SOCK_COLORS[i]);
        s.position.set((i - 2) * 0.03, i * 0.035, (i % 2) * 0.03 - 0.03);
        s.rotation.y = i * 1.3;
        g.add(s);
      }
      return g;
    }
    case 'pierogi_plate': {
      const g = plate(0.14);
      for (let i = 0; i < 4; i++) {
        const p = pierogi();
        p.position.set(Math.cos(i * 1.6) * 0.055, 0.018 + (i === 3 ? 0.02 : 0), Math.sin(i * 1.6) * 0.055);
        p.rotation.y = i * 0.9;
        p.scale.setScalar(0.8);
        g.add(p);
      }
      return g;
    }
    // keepsakes: small, funny, a little oversized for the cubby so they read from the room camera
    case 'keep_cookie': return wrapUp(cookie(true), 1.15);
    case 'keep_sock': {
      // a sock puppet: the sock standing up, two button eyes and a little red mouth
      const s = sock(SOCK_COLORS[4]);
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0.1, 0.035);
      const out = grp(s);
      for (const x of [-0.016, 0.016]) out.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 12).rotateX(Math.PI / 2), 0x3a2630, x, 0.175, 0.07));
      out.add(mesh(new THREE.SphereGeometry(0.012, 10, 8).scale(1.4, 0.6, 1), 0xe0405a, 0, 0.148, 0.07));
      return out;
    }
    case 'keep_pierogi': return wrapUp(pierogi(true), 1.2);
    case 'keep_pillow': return grp(mesh(new THREE.BoxGeometry(0.13, 0.1, 0.05).translate(0, 0.056, 0), 0xbfd8ff), mesh(new THREE.SphereGeometry(0.006, 8, 6), 0x2b1b24, 0, 0.044, 0.026));
    case 'keep_shoe': {
      const gold = 0xffc93c;
      return grp(mesh(new THREE.CapsuleGeometry(0.032, 0.07, 6, 12).rotateX(Math.PI / 2).scale(1, 0.7, 1), gold, 0, 0.025, 0.01), mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.05, 14), gold, 0, 0.05, -0.035));
    }
    case 'keep_frame': return grp(mesh(new THREE.BoxGeometry(0.14, 0.12, 0.015), 0xffc46b, 0, 0.07, 0), mesh(new THREE.BoxGeometry(0.11, 0.09, 0.016), 0xfffdf4, 0, 0.07, 0.002));
    case 'keep_duck': return grp(mesh(new THREE.SphereGeometry(0.05, 14, 10).scale(1.2, 0.85, 1), 0xffd34d, 0, 0.045, 0), mesh(new THREE.SphereGeometry(0.03, 12, 8), 0xffd34d, 0, 0.1, 0.03), mesh(new THREE.ConeGeometry(0.012, 0.03, 8).rotateX(Math.PI / 2), 0xff8a3c, 0, 0.1, 0.065));
    case 'keep_ball': return mesh(new THREE.SphereGeometry(0.045, 16, 12).translate(0, 0.045, 0), 0xd8f05a);
    case 'keep_soap': return mesh(new THREE.BoxGeometry(0.1, 0.04, 0.06).translate(0, 0.02, 0), 0xa8e0ff);
    case 'keep_hamster': return grp(mesh(new THREE.SphereGeometry(0.045, 14, 10).scale(1.2, 0.9, 1), 0xf2b880, 0, 0.04, 0), mesh(new THREE.SphereGeometry(0.012, 8, 6), 0xffc0cb, -0.035, 0.08, 0), mesh(new THREE.SphereGeometry(0.012, 8, 6), 0xffc0cb, 0.035, 0.08, 0));
    case 'keep_trophy': {
      // a gold cup with two handles on a navy base, 0.145 x 0.16 m (the real one is in match_props.glb)
      const gold = 0xffc93c;
      const cup = mesh(new THREE.CylinderGeometry(0.05, 0.025, 0.07, 18).translate(0, 0.115, 0), gold);
      const h1 = mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 12), gold, -0.055, 0.12, 0);
      const h2 = mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 12), gold, 0.055, 0.12, 0);
      return grp(mesh(new THREE.BoxGeometry(0.09, 0.03, 0.07).translate(0, 0.015, 0), 0x2a3a6a), mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.05, 10).translate(0, 0.055, 0), gold), cup, h1, h2);
    }
    case 'umpire_chair': {
      // a tall wooden chair: four legs, the seat at 1.5 m, a foot rest at 1.146 m, a shade on top
      const wood = 0xc8945c;
      const g = grp(mesh(new THREE.BoxGeometry(0.7, 0.08, 0.6).translate(0, 1.46, 0), wood), mesh(new THREE.BoxGeometry(0.7, 0.05, 0.3).translate(0, 1.12, 0.45), wood), mesh(new THREE.BoxGeometry(0.7, 0.5, 0.06).translate(0, 1.75, -0.3), wood));
      for (const x of [-0.45, 0.45]) for (const z of [-0.5, 0.5]) g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 8).translate(x, 0.75, z), wood));
      g.add(mesh(new THREE.ConeGeometry(0.6, 0.25, 4).rotateY(Math.PI / 4).translate(0, 2.75, 0), 0xff8a7a));
      return g;
    }
    case 'keep_hat': return grp(mesh(new THREE.ConeGeometry(0.05, 0.13, 16).translate(0, 0.065, 0), 0xff7aa8), mesh(new THREE.SphereGeometry(0.014, 8, 6), 0xfff2a8, 0, 0.135, 0));
    case 'party_hat': return grp(mesh(new THREE.ConeGeometry(0.08, 0.22, 18).translate(0, 0.11, 0), 0x7cc8ff), mesh(new THREE.SphereGeometry(0.025, 10, 8), 0xffd34d, 0, 0.225, 0));
    case 'marker': return grp(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.15, 12), 0xffffff), mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 12).translate(0, 0.07, 0), 0xe0405a));
    case 'drawing': {
      // a paper drawing: a sun, a house and a rainbow dog in crayon colours
      const c = Object.assign(document.createElement('canvas'), { width: 88, height: 120 });
      const g = c.getContext('2d')!;
      g.fillStyle = '#fffdf4'; g.fillRect(0, 0, 88, 120);
      g.lineWidth = 5; g.lineCap = 'round';
      g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(68, 20, 11, 0, 7); g.fill();
      g.strokeStyle = '#e0405a'; g.strokeRect(16, 52, 36, 30);
      g.beginPath(); g.moveTo(12, 54); g.lineTo(34, 34); g.lineTo(56, 54); g.stroke();
      ['#ff6f9c', '#ffd34d', '#6fd08c', '#6fc3ff'].forEach((col, i) => { g.strokeStyle = col; g.beginPath(); g.arc(44, 120, 34 - i * 6, Math.PI, 0); g.stroke(); });
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3).translate(0, 0.15, 0.006), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
      return grp(m, mesh(new THREE.BoxGeometry(0.22, 0.3, 0.004).translate(0, 0.15, 0), 0xfffdf4));
    }
    case 'frame_empty': {
      const f = 0xffc46b, w = 0.32, h = 0.4, b = 0.04, d = 0.048;
      return grp(
        mesh(new THREE.BoxGeometry(w, b, d).translate(0, b / 2, 0), f), mesh(new THREE.BoxGeometry(w, b, d).translate(0, h - b / 2, 0), f),
        mesh(new THREE.BoxGeometry(b, h, d).translate(-w / 2 + b / 2, h / 2, 0), f), mesh(new THREE.BoxGeometry(b, h, d).translate(w / 2 - b / 2, h / 2, 0), f),
        mesh(new THREE.BoxGeometry(w - b, h - b, 0.004).translate(0, h / 2, -d / 2 + 0.004), 0xfff2e0),
      );
    }
    case 'present': return grp(
      mesh(new THREE.BoxGeometry(0.26, 0.2, 0.2).translate(0, 0.1, 0), 0xff7aa8), mesh(new THREE.BoxGeometry(0.27, 0.205, 0.04).translate(0, 0.1, 0), 0xffd34d),
      mesh(new THREE.BoxGeometry(0.04, 0.205, 0.21).translate(0, 0.1, 0), 0xffd34d), mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 14).translate(-0.03, 0.22, 0), 0xffd34d), mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 14).translate(0.03, 0.22, 0), 0xffd34d),
    );
    case 'cake': {
      const g = grp(mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 28).translate(0, 0.05, 0), 0xffb3d1), mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 26).translate(0, 0.14, 0), 0xfff0f6));
      for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8).translate(Math.cos(i * 1.57) * 0.06, 0.21, Math.sin(i * 1.57) * 0.06), [0x7cc8ff, 0xffd34d, 0x8fe08a, 0xc79bff][i]));
      return g;
    }
    case 'balloon': case 'balloon_0': case 'balloon_1': case 'balloon_2': {
      // the grip (origin) is the end of the string; the balloon is 0.6 m up
      const i = name === 'balloon' ? 0 : Number(name.slice(-1));
      return grp(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.36, 4).translate(0, 0.18, 0), 0xffffff), mesh(new THREE.SphereGeometry(0.12, 18, 14).scale(1, 1.2, 1).translate(0, 0.48, 0), BALLOON_COLORS[i]), mesh(new THREE.ConeGeometry(0.02, 0.03, 8).translate(0, 0.35, 0), BALLOON_COLORS[i]));
    }
    default: {
      const s = PROP_SIZE[name] ?? 0.15;
      return mesh(new THREE.BoxGeometry(s, s, s).translate(0, s / 2, 0), 0xff9ec4);
    }
  }
}
/** A keepsake stood up and turned a little toward the camera, scaled. */
function wrapUp(o: THREE.Object3D, k: number) {
  const g = new THREE.Group();
  o.rotation.x = 0.6;       // its top turned toward the room camera (above and to the south)
  o.position.set(0, 0.06, 0);
  g.add(o);
  g.scale.setScalar(k);
  return g;
}
