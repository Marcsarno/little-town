// The shared clip pack (docs/CONTRACTS.md, "Clip pack"): `models/anim_people.glb` holds one skeleton
// and every extra clip (tennis, jiu-jitsu, playground, social...), baked once on Arianna's bones by
// blender/people/anim/build_pack.py; `models/anim_people.json` lists each clip's length, loop flag,
// named event times and retarget hints. Any person (all share the 22-bone skeleton) gets the clips
// at run time, fitted to its own proportions:
//   - spine, neck, head, eyes and the root's turn: as baked (every rest rotation is the identity);
//   - root travel: scaled by the person's leg length (hip height for the lying clips);
//   - legs: two-bone IK to the baked foot targets, scaled the same way, knees bent the same way,
//     feet turned the same way (so feet stay planted and on the floor);
//   - arms: the same directions as baked, or (clips whose json has `ik`) two-bone IK to the baked
//     wrist targets measured from the chest or hips; when both arms use the same bone the hands
//     keep their spacing, so they still meet (clap, two-handed backhand, a box in both arms);
//   - hair chain: the same follow-through the Blender pipeline adds, for this person's hair.
// The person GLBs are not touched. Usage:
//   await addPackClips(actor, ['tennis_ready', 'tennis_forehand']);
//   actor.play('tennis_ready');  await actor.playOnce('tennis_forehand');
//   packEvent('tennis_forehand', 'contact')  // seconds into the clip where the racket meets the ball
import * as THREE from 'three';
import { loadModel } from '../core/models';
import { params } from '../core/params';
import { Actor } from './actor';

export interface PackClipInfo {
  loop: boolean;
  /** Seconds. */
  length: number;
  /** Named moments in seconds from the start: contact, release, slap, clap... */
  events: Record<string, number>;
  /**
   * Arms re-solved by IK to the baked wrist place, measured from this bone: 'chest' (scaled by arm
   * length), 'hips' or 'root' (scaled by leg length; 'root' for hands on the mat or on a partner).
   * Arms not listed copy the baked directions.
   * 'head': a hand at the face (a finger on the lips, a spoon at the mouth, hands over the ears). While the
   * baked hand is at the head, the MIDDLE of this person's hand goes to the same place on this person's head
   * (measured from the head joint in the head's frame, scaled by the size of the head); as the baked hand
   * leaves the head the arm goes back to copying the baked directions, so one clip can stretch an arm out
   * and then bring it to the mouth. Bodies are not in proportion (a grown-up's arm is twice a child's and the
   * head no bigger), so measured from the chest a hand made for the child's mouth misses a grown-up's face.
   */
  ik?: { R?: IkAnchor; L?: IkAnchor };
  /**
   * With `ik`: the arms keep the roll along their length that they were baked with (the tennis clips: the
   * racket's face is the hand's roll). Without it an IK arm has the roll of the shortest turn from its
   * rest direction, which flips where the arm points straight up (a serve), at a moment of its own for
   * each body.
   */
  roll?: boolean;
  /** Lies or rolls on the floor (no chin-up tip, no foot-on-floor rule). */
  lying?: boolean;
  /** Kneels or sits on the floor: like `lying`, this body's lowest point is put where the baked body's was. */
  mat?: boolean;
  /** Lying clips: per frame (30 a second), 0..1 how much the body rests on the mat (1) or is carried by feet and hands (0). */
  rest?: number[];
  /** 'hip': root travel scales by hip height (lying clips); default: by leg length. */
  root?: 'L' | 'hip';
  /** false: the head stays as animated (Actor skips its chin-up tip). */
  chinUp?: boolean;
  /** Pair clips: the partner's clip and where the partner stands in this person's frame. */
  pair?: { partner: string; role: 'a' | 'b'; offset: [number, number, number]; yaw: number };
  /** Props a place may put in the sockets: { R: 'racket' } etc. */
  props?: Record<string, string>;
  /** Seated clips: the seat height (m) on Arianna; scale by leg length for others. */
  seat?: number;
  /** Metres (her right, forward, up) the body has moved by the end, on Arianna (add it to the position). */
  travel?: [number, number, number];
  /** Radians the body has turned by the end (add it to the actor's yaw). */
  end_yaw?: number;
  /** Ground speed (m/s, Arianna) a travelling loop is made for (carry, tag_run, tennis_shuffle). */
  speed?: number;
  /** Parts on the floor for the given spans of seconds ('L' / 'R' feet, 'handL' / 'handR'): the audit holds them to it. */
  plant?: Record<string, [number, number][]>;
  /** Planted feet that turn on the spot or rise on their toes in those spans (one point of the foot stays put). */
  pivot?: Record<string, [number, number][]>;
  /**
   * Strikes: the bone that lands and the point on it (metres from the bone's head, glTF axes, Arianna at rest);
   * `at` names the event it lands at (default `contact`).
   */
  strike?: { bone: string; point: [number, number, number]; at?: string };
  /** Where that point is at the event, on Arianna: metres to her right, forward and up from the spot she stands on. */
  reach?: [number, number, number];
  note?: string;
}

type IkAnchor = 'chest' | 'hips' | 'root' | 'head';

/** A pack clip's distances fitted to one person (packFit). */
export interface PackFit {
  /** The person's leg length over Arianna's: multiply any of her distances by this. */
  k: number;
  /** Where the partner stands, in this person's frame (three.js: x left, z forward), metres. */
  offset: THREE.Vector3 | null;
  /** Where the body ends up, in this person's frame (three.js axes), metres. */
  travel: THREE.Vector3 | null;
  endYaw: number;
  seat?: number;
  speed?: number;
  /**
   * Strikes: where the fist or foot is when it lands, in this person's frame (three.js: x left, y up from the
   * floor they stand on, z forward), metres: put the bag's surface there. Measured on this person's own fitted clip.
   */
  reach: THREE.Vector3 | null;
}

interface PackJson {
  version: number;
  fps: number;
  ref: string;
  height: number;
  /** Extremes of the reference person's shoes, metres from each ankle (glTF axes, rest pose). */
  foot?: { L: [number, number, number][]; R: [number, number, number][] };
  /** Extremes of the reference person's body parts, metres from each bone's head (glTF axes, rest pose). */
  body?: Record<string, [number, number, number][]>;
  clips: Record<string, PackClipInfo>;
}

// the shared skeleton, parents first (three.js names: dots removed)
const BONES: [string, string | null][] = [
  ['root', null], ['hips', 'root'], ['spine', 'hips'], ['chest', 'spine'], ['neck', 'chest'], ['head', 'neck'],
  ['hair1', 'head'], ['hair2', 'hair1'], ['eyeL', 'head'], ['eyeR', 'head'],
  ['upper_armL', 'chest'], ['forearmL', 'upper_armL'], ['handL', 'forearmL'],
  ['upper_armR', 'chest'], ['forearmR', 'upper_armR'], ['handR', 'forearmR'],
  ['thighL', 'hips'], ['shinL', 'thighL'], ['footL', 'shinL'],
  ['thighR', 'hips'], ['shinR', 'thighR'], ['footR', 'shinR'],
];
const NB = BONES.length;
/** The skeleton's bone names in the order the guard reads them (Guard.live). */
export const GUARD_BONES: readonly string[] = BONES.map(([b]) => b);
const IDX: Record<string, number> = Object.fromEntries(BONES.map(([b], i) => [b, i]));
const PARENT = BONES.map(([, p]) => (p === null ? -1 : IDX[p]));
const I = (b: string) => IDX[b];

/** Where a clip's strike point is at its event, from the fitted clip's own tracks (the person's frame, three.js axes). */
function strikePoint(clip: THREE.AnimationClip, info: PackClipInfo, rig: Rig, scale: number): THREE.Vector3 | null {
  const st = info.strike;
  const t = st ? info.events[st.at ?? 'contact'] : undefined;
  if (!st || t === undefined || IDX[st.bone] === undefined) return null;
  const at = (name: string) => {
    const tr = clip.tracks.find((x) => x.name === name);
    return tr ? Array.from(tr.createInterpolant().evaluate(Math.min(t, clip.duration)) as ArrayLike<number>) : null;
  };
  const chain: number[] = [];
  for (let b = IDX[st.bone]; b >= 0; b = PARENT[b]) chain.unshift(b);
  const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), q = new THREE.Quaternion();
  for (const b of chain) {
    if (PARENT[b] < 0) { const r = at('root.position'); if (r) pos.fromArray(r); else pos.copy(rig.rest[b]); }
    else pos.add(rig.off[b].clone().applyQuaternion(rot));
    const v = at(BONES[b][0] + '.quaternion');
    if (v) rot.multiply(q.fromArray(v).normalize());
  }
  return pos.add(new THREE.Vector3(...st.point).multiplyScalar(scale).applyQuaternion(rot));
}

/** Rest geometry of one skeleton (positions in the armature's space, metres, Y up, facing +Z). */
interface Rig {
  off: THREE.Vector3[];    // offset of each bone's head from its parent's head
  rest: THREE.Vector3[];   // rest position of each bone's head
  L: number;               // leg length (hip joint to ankle)
  hipY: number;            // hips joint height
  height: number;
  foot: { L: THREE.Vector3[]; R: THREE.Vector3[] } | null;   // shoe extremes from each ankle, rest pose
  body: (THREE.Vector3[] | null)[] | null;                   // the same for every bone's part of the skin
  mat: (THREE.Vector3[] | null)[] | null;                    // the parts that can rest on a mat (a shin without its ankle end)
  guard?: GuardData | null;                                  // the body's collision shapes (people with a skin)
}

/** The parts of a body that can rest on a mat: every part, a shin without its ankle end (it is in the shoe). */
function matOfBody(off: THREE.Vector3[], body: Rig['body']): Rig['mat'] {
  return body && body.map((pts, b) => {
    const name = BONES[b][0];
    if (!pts || !name.startsWith('shin')) return pts;
    const d = off[IDX['foot' + name.slice(-1)]];
    return pts.filter((p) => p.dot(d) < 0.7 * d.lengthSq());
  });
}

function makeRig(rest: THREE.Vector3[], height: number, body: Rig['body'] = null): Rig {
  const off = rest.map((p, i) => (PARENT[i] < 0 ? p.clone() : p.clone().sub(rest[PARENT[i]])));
  const fL = body?.[I('footL')], fR = body?.[I('footR')];
  return { off, rest, L: rest[I('thighL')].y - rest[I('footL')].y, hipY: rest[I('hips')].y, height, foot: fL && fR ? { L: fL, R: fR } : null, body, mat: matOfBody(off, body) };
}

const DIRS: THREE.Vector3[] = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) DIRS.push(new THREE.Vector3(x, y, z).normalize());

/**
 * Each bone's part of the skin (vertices it holds by 0.6 or more): its extreme points in 26 directions
 * from the bone's head, in the bind pose. The shoes are the foot bones' parts.
 */
function bodyOfSkin(model: THREE.Object3D): Rig['body'] {
  const best = BONES.map(() => DIRS.map(() => ({ d: -Infinity, p: null as THREE.Vector3 | null })));
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const sk = m.skeleton;
    const pos = m.geometry.getAttribute('position'), si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
    if (!pos || !si || !sw) return;
    const head = sk.bones.map((_, i) => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()));
    const which = sk.bones.map((b) => IDX[b.name] ?? -1);
    const v = new THREE.Vector3(), r = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      for (let c = 0; c < 4; c++) {
        const bi = si.getComponent(i, c);
        if (which[bi] < 0) continue;
        let w = 0;
        for (let e = 0; e < 4; e++) if (si.getComponent(i, e) === bi) w += sw.getComponent(i, e);
        if (w < 0.6) continue;
        r.copy(v).sub(head[bi]);
        const bb = best[which[bi]];
        for (let j = 0; j < DIRS.length; j++) { const x = r.dot(DIRS[j]); if (x > bb[j].d) bb[j] = { d: x, p: r.clone() }; }
        break;
      }
    }
  });
  const out = best.map((bb) => { const pts = bb.filter((e) => e.p).map((e) => e.p!); return pts.length ? pts : null; });
  return out.some((p) => p) ? out : null;
}

/** Lowest point (y) of a shoe turned by q, relative to its ankle. */
const footLow = (pts: THREE.Vector3[], q: THREE.Quaternion) => {
  let low = Infinity;
  const v = new THREE.Vector3();
  for (const p of pts) low = Math.min(low, v.copy(p).applyQuaternion(q).y);
  return low;
};

/** The ball of a foot from its ankle at rest: on the sole, six tenths of the way to the toe tip. */
function ball(pts: THREE.Vector3[]): THREE.Vector3 {
  let tip = pts[0], low = Infinity;
  for (const p of pts) { if (p.z > tip.z) tip = p; low = Math.min(low, p.y); }
  return new THREE.Vector3(tip.x * 0.6, low, tip.z * 0.6);
}

/** Rest skeleton of a model: from its skin's bind matrices (right whatever pose it is in now). */
function rigOfModel(model: THREE.Object3D, height: number): Rig | null {
  let skel: THREE.Skeleton | null = null;
  model.traverse((o) => { if (!skel && (o as THREE.SkinnedMesh).isSkinnedMesh) skel = (o as THREE.SkinnedMesh).skeleton; });
  const rest: THREE.Vector3[] = new Array(NB);
  const s = skel as THREE.Skeleton | null;
  if (s) {
    const m = new THREE.Matrix4();
    s.bones.forEach((b, i) => {
      const k = IDX[b.name];
      if (k !== undefined) rest[k] = new THREE.Vector3().setFromMatrixPosition(m.copy(s.boneInverses[i]).invert());
    });
  } else {
    // no skin (the pack itself): node positions, which are at rest in a never-animated scene
    const nodes: Record<string, THREE.Object3D> = {};
    model.traverse((o) => { if (IDX[o.name] !== undefined) nodes[o.name] = o; });
    for (const [b, p] of BONES) {
      const n = nodes[b];
      if (!n) return null;
      rest[I(b)] = n.position.clone().add(p ? rest[I(p)] : new THREE.Vector3());
    }
  }
  if (rest.some((v) => !v)) return null;
  const rig = makeRig(rest, height, s ? bodyOfSkin(model) : null);
  if (s) {
    try { rig.guard = guardOfSkin(model, rig); } catch (e) { console.warn('[art] no collision shapes for a model', e); rig.guard = null; }
  }
  return rig;
}

// ------------------------------------------------------------------------------------ the maths
const arc = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());

/** World rotations and positions of every bone for local rotations q and the root's position. */
function fk(rig: Rig, q: THREE.Quaternion[], rootPos: THREE.Vector3, W: THREE.Quaternion[], Pw: THREE.Vector3[]) {
  for (let i = 0; i < NB; i++) {
    const p = PARENT[i];
    if (p < 0) {
      W[i].copy(q[i]);
      Pw[i].copy(rootPos);
    } else {
      W[i].copy(W[p]).multiply(q[i]);
      Pw[i].copy(rig.off[i]).applyQuaternion(W[p]).add(Pw[p]);
    }
  }
}

/** Two-bone IK from S toward T; returns [elbow/knee, reachable end]. */
function twoBone(S: THREE.Vector3, T: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, fallback: THREE.Vector3) {
  const d = T.clone().sub(S);
  const dist = Math.max(1e-5, Math.min(d.length(), (l1 + l2) * 0.9995));
  const n = d.lengthSq() > 1e-12 ? d.normalize() : new THREE.Vector3(0, -1, 0);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let p = pole.clone().addScaledVector(n, -pole.dot(n));
  if (p.lengthSq() < 1e-10) p = fallback.clone().addScaledVector(n, -fallback.dot(n));
  p.normalize();
  const mid = S.clone().addScaledVector(n, a).addScaledVector(p, h);
  return [mid, S.clone().addScaledVector(n, dist)] as const;
}

// the parts that may rest on the mat (shoes have their own rule)
const MAT_PARTS = ['hips', 'spine', 'chest', 'head', 'upper_armL', 'upper_armR', 'thighL', 'shinL', 'thighR', 'shinR'].map(I);
/** Height of the lowest point of the body (not the shoes) in a pose. */
function bodyLow(rig: Rig, W: THREE.Quaternion[], Pw: THREE.Vector3[]) {
  let low = Infinity;
  for (const b of MAT_PARTS) {
    const pts = rig.mat![b];
    // (the round head a centimetre early: its points are few)
    if (pts && pts.length) low = Math.min(low, Pw[b].y + footLow(pts, W[b]) - (b === HEAD ? 0.01 : 0));
  }
  return low;
}
const HEAD = I('head');
const ALL_PARTS = BONES.map(([b], i) => (/^(hair|eye|root)/.test(b) ? -1 : i)).filter((i) => i >= 0);
/** Height of the lowest point of the whole body, shoes and hands too. */
function allLow(rig: Rig, W: THREE.Quaternion[], Pw: THREE.Vector3[]) {
  let low = Infinity;
  for (const b of ALL_PARTS) {
    const pts = rig.body![b];
    if (pts && pts.length) low = Math.min(low, Pw[b].y + footLow(pts, W[b]));
  }
  return low;
}

const UP = new THREE.Vector3(0, 1, 0);
/** The middle of a hand: metres past the wrist along the forearm (where the hand socket is, about half the mitten). */
function handMid(rig: Rig, s: 'L' | 'R') {
  const hd = I('hand' + s), dir = rig.off[hd].clone().normalize();
  let far = 0;
  for (const p of rig.body?.[hd] ?? []) far = Math.max(far, p.dot(dir));
  return far > 0 ? 0.47 * far : 0.3 * rig.off[hd].length();
}
/** The size of a head: how far the eyes are from the head joint. */
const headSize = (rig: Rig) => rig.off[I('eyeL')].length();
/** How far a head's skin reaches from the point c in the direction d (both in the head's frame); 0: not known. */
function headReach(rig: Rig, c: THREE.Vector3, d: THREE.Vector3) {
  let far = 0;
  for (const p of rig.body?.[I('head')] ?? []) far = Math.max(far, (p.x - c.x) * d.x + (p.y - c.y) * d.y + (p.z - c.z) * d.z);
  return far;
}
/**
 * The point of this person's hand (metres past the wrist) that goes where the middle of the reference child's
 * hand is on her face: the middle of the hand, or, for a hand that is bigger for its head than hers (the
 * grown-ups), a point nearer the fingertips, so that the tips end where hers do and the hand does not cover the eyes.
 */
function handAt(dst: Rig, ref: Rig, s: 'L' | 'R') {
  const mid = handMid(dst, s), midR = handMid(ref, s);
  return Math.max(mid, mid / 0.47 - (midR / 0.47 - midR) * (headSize(dst) / headSize(ref)));
}
// The Blender pipeline's ponytail directions while lying (head frame, glTF axes; heroes/arianna.py LYING_HAIR)
const LYING_HAIR = [new THREE.Vector3(0.8, -0.58, 0.12).normalize(), new THREE.Vector3(0.9, -0.35, 0.25).normalize()];
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** One pack clip fitted to another skeleton. */
function retarget(src: THREE.AnimationClip, info: PackClipInfo, ref: Rig, dst: Rig): THREE.AnimationClip {
  const tracks = new Map(src.tracks.map((t) => [t.name, t]));
  const times = (tracks.get('hips.quaternion') ?? src.tracks[0]).times;
  const n = times.length;
  const sample = (name: string, size: number) => {
    const t = tracks.get(name);
    const out = new Float32Array(n * size);
    if (!t) return null;
    if (t.times.length === n) out.set(t.values.subarray(0, n * size));
    else {
      const ip = t.createInterpolant();
      for (let f = 0; f < n; f++) out.set(ip.evaluate(times[f]), f * size);
    }
    return out;
  };
  const qsrc = BONES.map(([b]) => sample(b + '.quaternion', 4));
  const rootSrc = sample('root.position', 3);
  const k = dst.L / ref.L;
  const kRoot = info.root === 'hip' ? dst.hipY / ref.hipY : k;
  const kHand = dst.height / ref.height;
  const onMat = !!(info.lying || info.mat) && !!ref.body && !!dst.body;
  const qOut = BONES.map(() => new Float32Array(n * 4));
  const rootOut = new Float32Array(n * 3);
  const headW: THREE.Quaternion[] = [];

  const qr = BONES.map(() => new THREE.Quaternion());
  const qc = BONES.map(() => new THREE.Quaternion());
  const Wr = BONES.map(() => new THREE.Quaternion());
  const Pr = BONES.map(() => new THREE.Vector3());
  const Wc = BONES.map(() => new THREE.Quaternion());
  const Pc = BONES.map(() => new THREE.Vector3());
  const Tr = new THREE.Vector3(), Tc = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  // the hand turns relative to the forearm: carry it over to this forearm's rest direction
  const handConj = (['L', 'R'] as const).map((s) => arc(ref.off[I('hand' + s)], dst.off[I('hand' + s)]));
  const armLen = (r: Rig, s: string) => r.off[I('forearm' + s)].length() + r.off[I('hand' + s)].length();

  for (let f = 0; f < n; f++) {
    for (let i = 0; i < NB; i++) {
      const a = qsrc[i];
      if (a) qr[i].fromArray(a, f * 4).normalize(); else qr[i].identity();
      qc[i].copy(qr[i]);
    }
    if (rootSrc) Tr.fromArray(rootSrc, f * 3); else Tr.copy(ref.off[0]);
    fk(ref, qr, Tr, Wr, Pr);
    Tc.copy(Tr).sub(ref.off[0]).multiplyScalar(kRoot).add(dst.off[0]);
    fk(dst, qc, Tc, Wc, Pc);   // torso is right already; limbs are fixed below

    // ---- legs
    // Ankles go to the baked targets (offset from rest, scaled). A knee the clip puts on the mat
    // (kneeling, seiza) must stay as high off the floor as it was baked (scaled): proportions differ,
    // so the hips rise until it is (the ankles stay where they are).
    const A = { L: new THREE.Vector3(), R: new THREE.Vector3() };
    const stands = { L: 0, R: 0 };
    let drop = 0;
    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), v2 = new THREE.Vector3(), qa = new THREE.Quaternion();
    const legs = () => {
      let need = 0;
      drop = 0;
      for (const s of ['L', 'R'] as const) {
        const th = I('thigh' + s), sh = I('shin' + s), ft = I('foot' + s);
        const H = Pc[th];
        // The knee is a hinge: it keeps the axis it was baked with, so it folds the same (human) way
        // wherever this body's hip ends up over the foot. A baked leg that is nearly straight has no
        // axis to speak of: there the knee goes where the baked thigh pointed.
        const tr = Pr[sh].clone().sub(Pr[th]), sr = Pr[ft].clone().sub(Pr[sh]);
        const hinge = tr.clone().cross(sr);
        const bent = hinge.length() / (tr.length() * sr.length() + 1e-9);
        let pole = tr;
        if (bent > 0.05) {
          const hp = A[s].clone().sub(H).normalize().cross(hinge.normalize());
          const wh = smooth(0.05, 0.3, bent);
          if (hp.lengthSq() > 1e-6) pole = hp.normalize().multiplyScalar(wh).addScaledVector(tr.clone().normalize(), 1 - wh);
        }
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(Wc[0]);
        const [K, A2] = twoBone(H, A[s], dst.off[sh].length(), dst.off[ft].length(), pole, fwd);
        // a standing foot this leg cannot reach (a long leg on a short foot, up on its toes) would hang in
        // the air: the hips come down until it does
        if (stands[s] > 0) {
          const d = A[s].clone().sub(H);
          const miss = d.length() - 0.995 * (dst.off[sh].length() + dst.off[ft].length());
          if (miss > 0) drop = Math.max(drop, stands[s] * miss * d.length() / Math.max(0.3 * d.length(), -d.y));
        }
        const Wh = Wc[I('hips')];
        const qth = arc(dst.off[sh], K.clone().sub(H).applyQuaternion(tmpQ.copy(Wh).invert()));
        const Wth = Wh.clone().multiply(qth);
        const qsh = arc(dst.off[ft], A2.clone().sub(K).applyQuaternion(tmpQ.copy(Wth).invert()));
        const Wsh = Wth.clone().multiply(qsh);
        qc[th].copy(qth);
        qc[sh].copy(qsh);
        qc[ft].copy(tmpQ.copy(Wsh).invert().multiply(Wr[ft]));
        const kneeRef = Pr[sh].y;
        if (!onMat && kneeRef < 0.3 * ref.L) {
          const w = 1 - smooth(0.15 * ref.L, 0.3 * ref.L, kneeRef);
          need = Math.max(need, w * (kneeRef * k - K.y));
        }
      }
      return need;
    };
    const solveLegs = () => {
    for (const s of ['L', 'R'] as const) {
      const ft = I('foot' + s);
      const footRestR = ref.rest[ft].clone().sub(ref.rest[0]).applyQuaternion(Wc[0]);
      const footRestC = dst.rest[ft].clone().sub(dst.rest[0]).applyQuaternion(Wc[0]);
      A[s].copy(Pc[0]).add(footRestC).add(Pr[ft].clone().sub(Pr[0]).sub(footRestR).multiplyScalar(k));
      // a shoe the clip has on the mat (flat, on its toes, on its heel) stays on it: shoes are not
      // in proportion to legs, so put this shoe's lowest point where the baked shoe's was
      if (ref.foot && dst.foot) {
        const refLow = Pr[ft].y + footLow(ref.foot[s], Wr[ft]);
        const w = 1 - smooth(0.01, 0.05, refLow);
        // (only where the clip itself says the foot is planted, json `plant`: a foot peeling off the mat
        // for a kick is near it too, and is not to pull the hips down. `planted` fades over a tenth of a
        // second either side of a span, so nothing switches between two frames)
        let planted = 0;
        for (const [t0, t1] of info.plant?.[s] ?? []) {
          const out = Math.max(t0 - times[f], times[f] - t1, 0);
          planted = Math.max(planted, 1 - smooth(1 / 60, 0.1 + 1 / 60, out));
        }
        stands[s] = onMat ? 0 : w * planted;
        const free = A[s].clone();
        if (w > 0) A[s].y += w * (refLow - (A[s].y + footLow(dst.foot[s], Wr[ft])));
        if (w > 0 && info.pivot?.[s]) {
          // a foot that turns on the spot or rises on its toes (a strike's pivot) does it about the ball of
          // the foot. Feet are not in proportion to legs: this foot turns about its own ball, which goes
          // where the baked foot's was (flat and unturned, as at rest, nothing changes)
          // (only its turn on the mat: rising on the toes it rolls over its own toe tip, which the height above takes care of)
          const q = qa.copy(Wr[0]).invert().multiply(Wr[ft]);
          q.set(0, q.y, 0, q.w).normalize();
          vA.copy(ball(ref.foot[s]));
          vB.copy(ball(dst.foot[s]));
          vA.sub(v2.copy(vA).applyQuaternion(q)).multiplyScalar(-k);     // k (R - 1) a
          vB.sub(v2.copy(vB).applyQuaternion(q)).multiplyScalar(-1);     // (R - 1) b
          vA.sub(vB).applyQuaternion(Wr[0]);
          A[s].x += w * vA.x;
          A[s].z += w * vA.z;
        }
        if (w > 0 && info.plant && !onMat && planted < 1) {
          // a foot near the mat that the clip does not call planted here is leaving it or coming down
          // (a kick): a foot shorter than the baked one is not to pull the leg straight to keep its toes
          // on the mat (the knee would snap as it lets go). It leaves a moment sooner instead: the leg
          // is stretched no further than the baked leg was (and a little)
          const th = I('thigh' + s), sh = I('shin' + s);
          const eRef = Pr[ft].distanceTo(Pr[th]) / (ref.off[sh].length() + ref.off[ft].length());
          const lim = Math.min(0.995, eRef + 0.03) * (dst.off[sh].length() + dst.off[ft].length());
          if (A[s].distanceTo(Pc[th]) > lim) {
            let lo = 0, hi = 1;
            for (let i = 0; i < 6; i++) {
              const u = (lo + hi) / 2;
              if (v2.copy(A[s]).lerp(free, u).distanceTo(Pc[th]) > lim) lo = u; else hi = u;
            }
            A[s].lerp(free, hi * (1 - planted));
          }
        }
        if (onMat || info.pivot) {
          // on the mat a foot in the air keeps the baked leg's shape instead (knees to the chest in a
          // roll, legs up in a breakfall): the place of the foot matters only where it stands. The same
          // goes for a kick (a clip with pivoting feet): the folded leg of the chamber is a shape, and a
          // foot that close to its hip has no steady direction to solve a knee from
          const air = smooth(0.03, onMat ? 0.1 : 0.2, refLow);
          if (air > 0) {
            const th = I('thigh' + s), sh = I('shin' + s);
            A[s].lerp(Pc[th].clone()
              .addScaledVector(Pr[sh].clone().sub(Pr[th]).normalize(), dst.off[sh].length())
              .addScaledVector(Pr[ft].clone().sub(Pr[sh]).normalize(), dst.off[ft].length()), air);
          }
        }
      }
    }
    let lift = legs();
    for (let it = 0; it < 4 && lift > 0.002; it++) {
      Tc.y += lift;
      fk(dst, qc, Tc, Wc, Pc);
      lift = legs();
    }
    for (let it = 0; it < 4 && drop > 0.001 && lift <= 0.002; it++) {
      Tc.y -= drop;
      fk(dst, qc, Tc, Wc, Pc);
      lift = legs();
    }
    fk(dst, qc, Tc, Wc, Pc);
    };

    // ---- arms
    const solveArms = () => {
    const chest = I('chest');
    const ikR = info.ik?.R, ikL = info.ik?.L;
    const targets: Partial<Record<'L' | 'R', THREE.Vector3>> = {};
    const rel = (s: 'L' | 'R', anchor: string) => {
      const a = I(anchor);
      return Pr[I('hand' + s)].clone().sub(Pr[a]).applyQuaternion(tmpQ.copy(Wr[a]).invert());
    };
    const scaleOf = (anchor: string, s: 'L' | 'R') => (anchor === 'chest' ? armLen(dst, s) / armLen(ref, s) : k);
    // (head anchor: the target is the middle of the hand, and the IK's second bone is the forearm and half the hand)
    const ext = { L: 0, R: 0 };
    for (const [s, anchor] of [['R', ikR], ['L', ikL]] as const) {
      if (!anchor) continue;
      const a = I(anchor);
      if (anchor === 'head') {
        const fa = I('forearm' + s), hd = I('hand' + s), ua = I('upper_arm' + s);
        const fr = Pr[hd].clone().sub(Pr[fa]).normalize();
        const midR = Pr[hd].clone().addScaledVector(fr, handMid(ref, s));
        // how much the baked hand is at the head: all within a tenth of a head-and-a-half of its surface, none
        // twice as far (the head as a ball round the height of the eyes)
        const e = ref.off[I('eyeL')];
        const rad = Math.hypot(e.x, e.z);
        const d = midR.distanceTo(v2.set(0, e.y, 0).applyQuaternion(Wr[a]).add(Pr[a])) - rad;
        const w = 1 - smooth(0.5 * rad, 1.1 * rad, d);
        if (w <= 0) continue;
        // the arm as the baked directions leave it on this body, and the middle of its hand
        const du = Pr[fa].clone().sub(Pr[ua]).normalize();
        const base = Pc[ua].clone().addScaledVector(du, dst.off[fa].length()).addScaledVector(fr, dst.off[hd].length() + handAt(dst, ref, s));
        // the same way out from the middle of this head (eye height on its axis), as far off this head's own
        // surface (hair, cap and beard are part of it) as the baked hand is off hers, by the size of the head
        const kH = headSize(dst) / headSize(ref);
        const rel = midR.sub(Pr[a]).applyQuaternion(tmpQ.copy(Wr[a]).invert());
        const cR = new THREE.Vector3(0, e.y, 0), cD = new THREE.Vector3(0, dst.off[I('eyeL')].y, 0);
        const out = rel.clone().sub(cR);
        const len = out.length();
        out.normalize();
        const sR = headReach(ref, cR, out), sD = headReach(dst, cD, out);
        const local = sR > 0 && sD > 0 && len > 1e-6 ? cD.addScaledVector(out, Math.max(0.3 * sD, sD + (len - sR) * kH)) : rel.multiplyScalar(kH);
        const at = local.applyQuaternion(Wc[a]).add(Pc[a]);
        targets[s] = base.lerp(at, w);
        ext[s] = handAt(dst, ref, s);
        continue;
      }
      targets[s] = rel(s, anchor).multiplyScalar(scaleOf(anchor, s)).applyQuaternion(Wc[a]).add(Pc[a]);
    }
    if (ikR && ikL && ikR === ikL && ikR !== 'head') {
      // both hands from one bone and close together (a clap, a two-handed grip, a box): keep their
      // middle where it was (scaled) and their spacing hand-sized, and if a hand cannot reach, slide
      // the pair toward the shoulders until both can, so they still meet
      const rR = rel('R', ikR), rL = rel('L', ikL);
      const gap = rR.distanceTo(rL);
      const w = 1 - smooth(0.08, 0.16, gap);
      if (w > 0) {
        const a = I(ikR);
        const sc = (scaleOf(ikR, 'R') + scaleOf(ikR, 'L')) / 2;
        const mid = rR.clone().add(rL).multiplyScalar(0.5 * sc);
        const half = rR.clone().sub(rL).multiplyScalar(0.5 * kHand);
        const toWorld = (v: THREE.Vector3) => v.clone().applyQuaternion(Wc[a]).add(Pc[a]);
        const SR = Pc[I('upper_armR')], SL = Pc[I('upper_armL')];
        const shoulders = SR.clone().add(SL).multiplyScalar(0.5).sub(Pc[a]).applyQuaternion(tmpQ.copy(Wc[a]).invert());
        let m = mid;
        for (let step = 0; step <= 10; step++) {
          m = mid.clone().lerp(shoulders, step / 10);
          const tR = toWorld(m.clone().add(half)), tL = toWorld(m.clone().sub(half));
          if (tR.distanceTo(SR) <= armLen(dst, 'R') * 0.97 && tL.distanceTo(SL) <= armLen(dst, 'L') * 0.97) break;
        }
        targets.R!.lerp(toWorld(m.clone().add(half)), w);
        targets.L!.lerp(toWorld(m.clone().sub(half)), w);
      }
    }
    for (const s of ['L', 'R'] as const) {
      const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
      const Wch = Wc[chest];
      let T = targets[s];
      // a hand the clip has on the mat (posted behind her, slapping in a breakfall) stays on it
      const hr = ref.body?.[hd], hc = dst.body?.[hd];
      if (hr && hc) {
        const refLow = Pr[hd].y + footLow(hr, Wr[hd]);
        const w = 1 - smooth(0.01, 0.05, refLow);
        // (and in a clip on the mat no hand goes under it, whatever the body's size)
        const fix = (y: number) => w * (refLow - y) + (onMat ? (1 - w) * Math.max(0, -y) : 0);
        if (T && (w > 0 || onMat)) T.y += fix(T.y + footLow(hc, Wr[hd]));
      }
      if (T) {
        const S = Pc[ua];
        // the elbow keeps the axis it was baked with (as the knee does), unless the baked arm is straight
        const ur = Pr[fa].clone().sub(Pr[ua]), fr = Pr[hd].clone().sub(Pr[fa]);
        const hinge = ur.clone().cross(fr);
        const bent = hinge.length() / (ur.length() * fr.length() + 1e-9);
        // (a straight arm has none: its elbow then gives the way an elbow can, behind and outside the
        // line from shoulder to hand as the chest sees it, wherever the body is lying)
        const natural = new THREE.Vector3(s === 'R' ? -0.6 : 0.6, -0.3, -1).applyQuaternion(Wch);
        let pole = natural;
        if (bent > 0.05) {
          const hp = T.clone().sub(S).normalize().cross(hinge.normalize());
          // (a hand taken to this person's own face can lie almost along the baked hinge: there the hinge says
          // nothing about where the elbow goes, and the elbow goes the natural way instead of flipping)
          const wh = smooth(0.05, 0.3, bent) * (ext[s] ? smooth(0.25, 0.7, hp.length()) : 1);
          if (hp.lengthSq() > 1e-6) pole = hp.normalize().multiplyScalar(wh).addScaledVector(natural.clone().normalize(), 1 - wh);
        }
        const [E, end] = twoBone(S, T, dst.off[fa].length(), dst.off[hd].length() + ext[s], pole, natural);
        const Wr2 = ext[s] ? E.clone().add(end.sub(E).setLength(dst.off[hd].length())) : end;
        const dirU = E.clone().sub(S).applyQuaternion(tmpQ.copy(Wch).invert());
        if (info.roll || ext[s]) {
          // the baked turns, carried to this arm's rest directions (as for an arm without IK), then each
          // bone swung the short way from where that points it to where the IK wants it
          // (a head-anchored arm too: where it lets go of the head it is then exactly the copied arm)
          const fix1 = arc(dst.off[fa], ref.off[fa]), fix2 = arc(dst.off[hd], ref.off[hd]);
          const bu = qr[ua].clone().multiply(fix1);
          qc[ua].copy(arc(dst.off[fa].clone().applyQuaternion(bu), dirU)).multiply(bu);
          const Wua = Wch.clone().multiply(qc[ua]);
          const bf = fix1.invert().multiply(qr[fa]).multiply(fix2);
          qc[fa].copy(arc(dst.off[hd].clone().applyQuaternion(bf), Wr2.clone().sub(E).applyQuaternion(tmpQ.copy(Wua).invert()))).multiply(bf);
        } else {
          const qua = arc(dst.off[fa], dirU);
          const Wua = Wch.clone().multiply(qua);
          qc[ua].copy(qua);
          qc[fa].copy(arc(dst.off[hd], Wr2.clone().sub(E).applyQuaternion(tmpQ.copy(Wua).invert())));
        }
      } else {
        // same directions as baked; on the mat an arm whose hand would go under it swings up as a
        // whole about the shoulder (the elbow keeps its shape, nothing snaps)
        const Ch = handConj[s === 'L' ? 0 : 1];
        const qh = Ch.clone().multiply(qr[hd]).multiply(tmpQ.copy(Ch).invert());
        // (the baked turns themselves, carried to this arm's rest directions, so the twist along the
        // arm is the baked one too and never flips)
        const fix1 = arc(dst.off[fa], ref.off[fa]), fix2 = arc(dst.off[hd], ref.off[hd]);
        const d1 = ref.off[fa].clone().applyQuaternion(Wr[ua]).normalize(), d2 = ref.off[hd].clone().applyQuaternion(Wr[fa]).normalize();
        const l1 = dst.off[fa].length(), l2 = dst.off[hd].length();
        const set = (sw: THREE.Quaternion | null) => {
          qc[ua].copy(qr[ua]).multiply(fix1);
          if (sw) qc[ua].premultiply(tmpQ.copy(Wch).invert().multiply(sw).multiply(Wch));
          qc[fa].copy(fix1).invert().multiply(qr[fa]).multiply(fix2);
          const Wua = Wch.clone().multiply(qc[ua]);
          const e = dst.off[fa].clone().applyQuaternion(Wua);
          const Wfa = Wua.multiply(qc[fa]);
          const h = dst.off[hd].clone().applyQuaternion(Wfa);
          return Pc[ua].y + e.y + h.y + (hc ? footLow(hc, Wfa.multiply(qh)) : 0);
        };
        let low = set(null);
        if (onMat && hc && low < 0) {
          const v = d1.clone().multiplyScalar(l1).addScaledVector(d2, l2);
          const flat = Math.hypot(v.x, v.z);
          if (flat > 0.02) {
            const ax = v.clone().cross(UP).normalize();
            let ang = 0;
            for (let it = 0; it < 3 && low < -0.001; it++) {
              ang = Math.min(0.6, ang - low / flat);
              low = set(new THREE.Quaternion().setFromAxisAngle(ax, ang));
            }
          }
        }
      }
      const C = handConj[s === 'L' ? 0 : 1];
      qc[hd].copy(C).multiply(qr[hd]).multiply(tmpQ.copy(C).invert());
    }
    fk(dst, qc, Tc, Wc, Pc);
    };
    solveLegs();
    solveArms();
    // ---- on the mat: where the clip rests her back, side, seat or knees on the floor, this body's
    // lowest point goes where the baked body's was (bodies are not in proportion: a long-backed adult
    // would sink in or float), then the limbs are fitted again from there
    if (onMat) {
      // (never under the mat, whatever the baked body does: a gi skirt comes down before the seat does)
      const refLow = bodyLow(ref, Wr, Pr);
      // resting on it (not a leg swinging past just above), and only while the clip rests the body
      // there: with the feet and hands carrying it (a crouch before a roll) the legs set the height
      const rest = info.rest && info.rest.length ? info.rest[Math.min(info.rest.length - 1, Math.round((f / Math.max(1, n - 1)) * (info.rest.length - 1)))] : 1;
      const w = (1 - smooth(0.006, 0.08, refLow)) * rest;
      let want = 0;
      for (let pass = 0; pass < 3; pass++) {
        const low = bodyLow(dst, Wc, Pc);
        // (as high over the mat as the baked body, for this body's size)
        if (pass === 0) want = low + w * (refLow * Math.max(1, k) - low) + (1 - w) * Math.max(0, -low);
        const dy = want - low;
        if (Math.abs(dy) < 0.0015) break;
        Tc.y += dy;
        fk(dst, qc, Tc, Wc, Pc);
        solveLegs();
        solveArms();
      }
      // something of the baked body is on the mat (hands and feet before a roll): then this body is
      // not left in the air either, it comes down until its first part touches
      const refAll = allLow(ref, Wr, Pr);
      for (let pass = 0; pass < 2 && refAll < 0.02; pass++) {
        const gap = allLow(dst, Wc, Pc) - Math.max(0, refAll);
        if (gap < 0.006) break;
        Tc.y -= gap;
        fk(dst, qc, Tc, Wc, Pc);
        solveLegs();
        solveArms();
      }
      // kneeling: a shoe the legs could not bring up to the mat (big shoes tucked under the body) lifts it
      for (let pass = 0; pass < 2 && dst.foot && info.mat; pass++) {
        let under = 0;
        for (const s of ['L', 'R'] as const) under = Math.max(under, -(Pc[I('foot' + s)].y + footLow(dst.foot[s], Wc[I('foot' + s)])));
        if (under < 0.004) break;
        Tc.y += under;
        fk(dst, qc, Tc, Wc, Pc);
        solveLegs();
        solveArms();
      }
    }

    headW.push(Wc[I('head')].clone());
    for (let i = 0; i < NB; i++) qc[i].toArray(qOut[i], f * 4);
    Tc.toArray(rootOut, f * 3);
  }

  // ---- hair: hangs, lags behind the head, swings back (as lib/clips.py pose_frames), folded aside when lying
  const d0 = dst.off[I('hair2')];
  if (d0.length() > 1e-4) {
    const d0n = d0.clone().normalize();
    const at = (i: number) => headW[info.loop ? ((i % (n - 1)) + (n - 1)) % (n - 1) : Math.max(0, Math.min(n - 1, i))];
    const hanging = d0n.y < 0;
    const gravUp = new THREE.Vector3(0, -1, -0.15).normalize();
    for (let f = 0; f < n; f++) {
      const Rh = headW[f];
      const cur = d0n.clone().applyQuaternion(Rh);
      const upright = Math.max(0, UP.clone().applyQuaternion(Rh).y);
      const grav = (hanging ? gravUp.clone() : cur.clone()).lerp(cur, 1 - upright);
      const lag1 = d0n.clone().applyQuaternion(at(f - 3)), lag2 = d0n.clone().applyQuaternion(at(f - 6));
      const want1 = cur.clone().multiplyScalar(0.55).addScaledVector(lag1, 0.3).addScaledVector(grav, 0.15);
      const want2 = cur.clone().multiplyScalar(0.35).addScaledVector(lag2, 0.4).addScaledVector(grav, 0.25);
      if (hanging) {
        const lie = smooth(0.55, 0.15, upright);
        if (lie > 0) {
          want1.lerp(LYING_HAIR[0].clone().applyQuaternion(Rh), lie);
          want2.lerp(LYING_HAIR[1].clone().applyQuaternion(Rh), lie);
        }
      }
      const RhI = Rh.clone().invert();
      const l1 = arc(d0n, want1.applyQuaternion(RhI));
      const R1 = Rh.clone().multiply(l1);
      const l2 = arc(d0n, want2.applyQuaternion(R1.invert()));
      l1.toArray(qOut[I('hair1')], f * 4);
      l2.toArray(qOut[I('hair2')], f * 4);
    }
  }

  const out: THREE.KeyframeTrack[] = [];
  const t = Float32Array.from(times);
  BONES.forEach(([b], i) => out.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', t, qOut[i])));
  out.push(new THREE.VectorKeyframeTrack('root.position', t, rootOut));
  for (const e of ['eyeL.scale', 'eyeR.scale']) {
    const tr = tracks.get(e);
    if (tr) out.push(tr.clone());
  }
  return new THREE.AnimationClip(src.name, src.duration, out);
}

// ------------------------------------------------------------------------------------ the guard
// No arm goes into the body (docs/CLIPS_HANDOFF.md, "The guard"). Every person gets, once, from its own skin:
//   shells  head (hair cap, ears, nose and chin are in it), neck, chest, belly, pelvis, each thigh: how far the
//           skin reaches from the middle of the part in every direction (an octahedral map of GN x GN cells that
//           rides the part's bone), so a shell hugs the real surface instead of being an egg round it;
//   balls   each hand (a few spheres that cover the mitten), each forearm and the outer half of each upper arm
//           (spheres along the bone), and a held prop (points along it, in the hand's socket).
// A clip is then gone through 60 times a second: where a ball is inside a shell (plus the skin margin) it is
// pushed out along the shell's own slope, the push is shared between elbow and wrist, and the arm is solved
// again from the shoulder (two bones, the elbow on the side it was on, the hand's turn in the world kept).
// The pushes are eased over time (the largest push within 0.1 s either side, then smoothed) and the arm is
// pushed clear once more from there, so nothing pops and a hand that taps at the face keeps tapping, at the
// skin. Arms that never touch are left exactly as they were (their tracks are not rewritten).
const GN = 24;
const GW = GN + 1;
/** The skin margin (m): a ball stops this far outside a shell. */
const SKIN = 0.005;
/** For a hand that is meant to be at the face (a clip that keeps its head as animated, a head-anchored arm). */
const SKIN_TOUCH = 0.0015;
/** Shells in this order; the bones whose skin each one is made of. */
const SHELLS: [string, string, string[]][] = [
  ['head', 'head', ['head', 'eyeL', 'eyeR']], ['neck', 'neck', ['neck']], ['chest', 'chest', ['chest']], ['belly', 'spine', ['spine']],
  ['pelvis', 'hips', ['hips']], ['thighL', 'thighL', ['thighL']], ['thighR', 'thighR', ['thighR']],
];
const HEAD_SHELL = 0;

interface Shell { name: string; bone: number; c: THREE.Vector3; R: Float32Array; far: number }
interface ArmBalls {
  /** Along the upper arm and the forearm: [share of the bone's length, radius]... */
  up: number[]; fa: number[];
  /** The hand: [x, y, z (from the wrist, the hand's frame), radius]... */
  hand: number[];
  /** The hand socket from the wrist, the hand's frame (a held prop rides it). */
  sock: THREE.Vector3;
  /** What each ball is inside each shell in the bind pose (never counted): [ball * shells + shell]. */
  allow: Float32Array;
}
interface GuardData { shells: Shell[]; arms: { L: ArmBalls; R: ArmBalls } }
/** A prop in a hand for the guard: points along it in the socket's frame, and its thickness. */
export interface GuardProp { side: 'L' | 'R'; pts: [number, number, number][]; r: number }

/** A direction's place on the octahedral square, as cell coordinates (0..GN). */
function octa(x: number, y: number, z: number, out: [number, number]) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / s, v = y / s;
  if (z < 0) { const au = Math.abs(u), av = Math.abs(v); u = (1 - av) * (u < 0 ? -1 : 1); v = (1 - au) * (v < 0 ? -1 : 1); }
  out[0] = (u + 1) * 0.5 * GN;
  out[1] = (v + 1) * 0.5 * GN;
}
const uv: [number, number] = [0, 0];
/** How far a shell's skin reaches in a direction (not normalised). */
function shellR(R: Float32Array, x: number, y: number, z: number) {
  octa(x, y, z, uv);
  let i = Math.floor(uv[0]), j = Math.floor(uv[1]);
  if (i < 0) i = 0; else if (i > GN - 1) i = GN - 1;
  if (j < 0) j = 0; else if (j > GN - 1) j = GN - 1;
  const fu = uv[0] - i, fv = uv[1] - j, o = j * GW + i;
  return (R[o] * (1 - fu) + R[o + 1] * fu) * (1 - fv) + (R[o + GW] * (1 - fu) + R[o + GW + 1] * fu) * fv;
}
/** The two edges of the octahedral square that are the same directions: make their nodes agree (the larger). */
function sewShell(R: Float32Array) {
  const pair = (a: number, b: number) => { const m = Math.max(R[a], R[b]); R[a] = m; R[b] = m; };
  for (let k = 0; k <= GN; k++) {
    pair(k * GW, (GN - k) * GW);                 // u = -1
    pair(k * GW + GN, (GN - k) * GW + GN);       // u = +1
    pair(k, GN - k);                             // v = -1
    pair(GN * GW + k, GN * GW + GN - k);         // v = +1
  }
}

/** The collision shapes of a person, from the skin in its bind pose. */
function guardOfSkin(model: THREE.Object3D, rig: Rig): GuardData | null {
  const shellOf = new Int8Array(NB).fill(-1);
  SHELLS.forEach(([, , bones], k) => { for (const b of bones) shellOf[I(b)] = k; });
  const ns = SHELLS.length;
  // pass 1: every vertex's shell (0.4 or more of its weight) and arm bone (half or more); the shells' boxes
  interface Part { pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; bind: THREE.Matrix4; shell: Int8Array; index: THREE.BufferAttribute | null }
  const parts: Part[] = [];
  const lo = SHELLS.map(() => new THREE.Vector3(Infinity, Infinity, Infinity)), hi = SHELLS.map(() => new THREE.Vector3(-Infinity, -Infinity, -Infinity));
  const armBones = ['upper_armL', 'forearmL', 'handL', 'upper_armR', 'forearmR', 'handR'].map(I);
  const armPts: number[][] = armBones.map(() => []);
  const v = new THREE.Vector3();
  const wsum = new Float32Array(ns);
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const pos = m.geometry.getAttribute('position'), si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
    if (!pos || !si || !sw) return;
    const which = m.skeleton.bones.map((b) => IDX[b.name] ?? -1);
    const shell = new Int8Array(pos.count).fill(-1);
    for (let i = 0; i < pos.count; i++) {
      wsum.fill(0);
      let total = 0, arm = -1, armW = 0;
      for (let c = 0; c < 4; c++) {
        const w = sw.getComponent(i, c), b = which[si.getComponent(i, c)];
        total += w;
        if (b < 0 || w <= 0) continue;
        if (shellOf[b] >= 0) wsum[shellOf[b]] += w;
        const a = armBones.indexOf(b);
        if (a >= 0 && w > armW) { armW = w; arm = a; }
      }
      if (total <= 0) continue;
      let best = -1, bw = 0.4 * total;
      for (let k = 0; k < ns; k++) if (wsum[k] >= bw) { bw = wsum[k]; best = k; }
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      if (best >= 0) { shell[i] = best; lo[best].min(v); hi[best].max(v); }
      if (arm >= 0 && armW >= 0.5 * total) armPts[arm].push(v.x, v.y, v.z);
    }
    parts.push({ pos, bind: m.bindMatrix, shell, index: m.geometry.index });
  });
  if (!parts.length || lo[HEAD_SHELL].x === Infinity) return null;
  // pass 2: the maps. Every triangle with a corner in a shell is sampled into it (corners, edge middles, middle):
  // each sample raises the four nodes round it, so the map is never under the skin between nodes
  const shells: Shell[] = SHELLS.map(([name, bone], k) => ({
    name, bone: I(bone), far: 0, R: new Float32Array(GW * GW).fill(-1),
    c: lo[k].x === Infinity ? new THREE.Vector3() : lo[k].clone().add(hi[k]).multiplyScalar(0.5).sub(rig.rest[I(bone)]),
  }));
  const cen = shells.map((sh) => sh.c.clone().add(rig.rest[sh.bone]));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  const put = (k: number, q: THREE.Vector3) => {
    const sh = shells[k], x = q.x - cen[k].x, y = q.y - cen[k].y, z = q.z - cen[k].z;
    const r = Math.hypot(x, y, z);
    if (r < 1e-5) return;
    octa(x, y, z, uv);
    const i = Math.min(GN - 1, Math.max(0, Math.floor(uv[0]))), j = Math.min(GN - 1, Math.max(0, Math.floor(uv[1]))), o = j * GW + i;
    const R = sh.R;
    if (r > R[o]) R[o] = r;
    if (r > R[o + 1]) R[o + 1] = r;
    if (r > R[o + GW]) R[o + GW] = r;
    if (r > R[o + GW + 1]) R[o + GW + 1] = r;
  };
  for (const part of parts) {
    const n = part.index ? part.index.count : part.pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const ia = part.index ? part.index.getX(t) : t, ib = part.index ? part.index.getX(t + 1) : t + 1, ic = part.index ? part.index.getX(t + 2) : t + 2;
      const sa = part.shell[ia], sb = part.shell[ib], sc = part.shell[ic];
      if (sa < 0 && sb < 0 && sc < 0) continue;
      a.fromBufferAttribute(part.pos, ia).applyMatrix4(part.bind);
      b.fromBufferAttribute(part.pos, ib).applyMatrix4(part.bind);
      c.fromBufferAttribute(part.pos, ic).applyMatrix4(part.bind);
      for (const k of sa === sb && sb === sc ? [sa] : [...new Set([sa, sb, sc])]) {
        if (k < 0) continue;
        put(k, a); put(k, b); put(k, c);
        put(k, p.copy(a).add(b).multiplyScalar(0.5)); put(k, p.copy(b).add(c).multiplyScalar(0.5)); put(k, p.copy(c).add(a).multiplyScalar(0.5));
        put(k, p.copy(a).add(b).add(c).multiplyScalar(1 / 3));
      }
    }
  }
  for (const sh of shells) {
    const R = sh.R;
    sewShell(R);
    // directions with no skin (where the part goes on into its neighbour): as near as the nearest skin round them
    for (let pass = 0; pass < GW * 2; pass++) {
      let empty = 0;
      const next = R.slice();
      for (let j = 0; j <= GN; j++) for (let i = 0; i <= GN; i++) {
        const o = j * GW + i;
        if (R[o] >= 0) continue;
        let m = Infinity;
        if (i > 0 && R[o - 1] >= 0) m = Math.min(m, R[o - 1]);
        if (i < GN && R[o + 1] >= 0) m = Math.min(m, R[o + 1]);
        if (j > 0 && R[o - GW] >= 0) m = Math.min(m, R[o - GW]);
        if (j < GN && R[o + GW] >= 0) m = Math.min(m, R[o + GW]);
        if (m < Infinity) next[o] = m; else empty++;
      }
      R.set(next);
      if (!empty) break;
    }
    for (let o = 0; o < R.length; o++) { if (R[o] < 0) R[o] = 0; sh.far = Math.max(sh.far, R[o]); }
    sewShell(R);
  }
  // the arms
  const arm = (s: 'L' | 'R'): ArmBalls => {
    const k0 = s === 'L' ? 0 : 3;
    const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
    const along = (pts: number[], A: THREE.Vector3, B: THREE.Vector3, stations: number[]) => {
      const out: number[] = [];
      const d = B.clone().sub(A), L = d.length();
      d.normalize();
      const half = (stations[1] - stations[0]) * 0.55 * L;
      for (const st of stations) {
        let r = 0;
        for (let i = 0; i < pts.length; i += 3) {
          const x = pts[i] - A.x, y = pts[i + 1] - A.y, z = pts[i + 2] - A.z;
          const t = x * d.x + y * d.y + z * d.z - st * L;
          if (Math.abs(t) > half) continue;
          r = Math.max(r, Math.hypot(x - (t + st * L) * d.x, y - (t + st * L) * d.y, z - (t + st * L) * d.z, t));
        }
        if (r > 0) out.push(st, r);
      }
      return out;
    };
    // the hand: a few spheres that hold every vertex of it between them (the vertices in clusters, each cluster's
    // sphere round the middle of its box): two or three for a mitten, more for a flat hand with fingers
    const hp = armPts[k0 + 2], W = rig.rest[hd];
    const hand: number[] = [];
    const nh = hp.length / 3;
    if (nh >= 8) {
      let long = 0, thin = Infinity;
      for (const d of DIRS) {
        let a0 = Infinity, a1 = -Infinity;
        for (let i = 0; i < hp.length; i += 3) { const x = hp[i] * d.x + hp[i + 1] * d.y + hp[i + 2] * d.z; if (x < a0) a0 = x; if (x > a1) a1 = x; }
        long = Math.max(long, a1 - a0); thin = Math.min(thin, a1 - a0);
      }
      const K = Math.min(10, Math.max(2, Math.round((2 * long) / Math.max(1e-4, thin)) - 1));
      // seeds: the vertex farthest from the wrist, then each time the vertex farthest from every seed
      const seeds: number[] = [];
      const dmin = new Float32Array(nh).fill(Infinity);
      let far = 0, fd = -1;
      for (let i = 0; i < nh; i++) { const d = (hp[i * 3] - W.x) ** 2 + (hp[i * 3 + 1] - W.y) ** 2 + (hp[i * 3 + 2] - W.z) ** 2; if (d > fd) { fd = d; far = i; } }
      for (let k = 0; k < K; k++) {
        seeds.push(hp[far * 3], hp[far * 3 + 1], hp[far * 3 + 2]);
        fd = -1;
        for (let i = 0; i < nh; i++) {
          const d = (hp[i * 3] - seeds[k * 3]) ** 2 + (hp[i * 3 + 1] - seeds[k * 3 + 1]) ** 2 + (hp[i * 3 + 2] - seeds[k * 3 + 2]) ** 2;
          if (d < dmin[i]) dmin[i] = d;
          if (dmin[i] > fd) { fd = dmin[i]; far = i; }
        }
      }
      const own = new Uint8Array(nh);
      const blo = new Float32Array(K * 3), bhi = new Float32Array(K * 3);
      for (let round = 0; round < 6; round++) {
        blo.fill(Infinity); bhi.fill(-Infinity);
        for (let i = 0; i < nh; i++) {
          let bk = 0, bd = Infinity;
          for (let k = 0; k < K; k++) { const d = (hp[i * 3] - seeds[k * 3]) ** 2 + (hp[i * 3 + 1] - seeds[k * 3 + 1]) ** 2 + (hp[i * 3 + 2] - seeds[k * 3 + 2]) ** 2; if (d < bd) { bd = d; bk = k; } }
          own[i] = bk;
          for (let c = 0; c < 3; c++) { const x = hp[i * 3 + c]; if (x < blo[bk * 3 + c]) blo[bk * 3 + c] = x; if (x > bhi[bk * 3 + c]) bhi[bk * 3 + c] = x; }
        }
        for (let k = 0; k < K; k++) if (blo[k * 3] < Infinity) for (let c = 0; c < 3; c++) seeds[k * 3 + c] = (blo[k * 3 + c] + bhi[k * 3 + c]) / 2;
      }
      const rad = new Float32Array(K);
      for (let i = 0; i < nh; i++) { const k = own[i]; rad[k] = Math.max(rad[k], Math.hypot(hp[i * 3] - seeds[k * 3], hp[i * 3 + 1] - seeds[k * 3 + 1], hp[i * 3 + 2] - seeds[k * 3 + 2])); }
      for (let k = 0; k < K; k++) if (rad[k] > 0) hand.push(seeds[k * 3] - W.x, seeds[k * 3 + 1] - W.y, seeds[k * 3 + 2] - W.z, rad[k]);
    }
    const sockNode = model.getObjectByName('socket_hand_' + s);
    const sock = sockNode ? sockNode.position.clone() : rig.off[hd].clone().setLength(handMid(rig, s));
    return {
      // (the upper arm: its elbow end. Its shoulder end is in the chest by design)
      up: along(armPts[k0], rig.rest[ua], rig.rest[fa], [0.72, 0.95]),
      fa: along(armPts[k0 + 1], rig.rest[fa], rig.rest[hd], [0.1, 0.3, 0.5, 0.7, 0.9]),
      hand, sock, allow: new Float32Array(0),
    };
  };
  const g: GuardData = { shells, arms: { L: arm('L'), R: arm('R') } };
  // what is inside what in the bind pose (a puffed sleeve under a shoulder strap) is never counted
  const W = BONES.map(() => new THREE.Quaternion()), Pw = rig.rest;
  const G = new Guard(rig, g, 0);
  for (const s of ['L', 'R'] as const) g.arms[s].allow = G.bindDepths(s, W, Pw);
  return g;
}

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _d = new THREE.Vector3();
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _x = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0);

/**
 * The guard of one person: its shapes, and the solver that keeps the arms out of them. `tipMax`: how far the
 * Actor tips this person's chin up for a high camera (radians); a clip that takes the tip is kept clear of the
 * head both level and tipped.
 */
export class Guard {
  /** This frame's shells in the body's space: turn (x, y, z, w) and middle, the head's tipped copies last. */
  private sq: THREE.Quaternion[] = [];
  private sc: THREE.Vector3[] = [];
  private sk: number[] = [];      // which shell each one is
  private ns = 0;
  /** Counters for the reports: clips gone through, clips changed, milliseconds, balls that could not be freed. */
  static stats = { clips: 0, changed: 0, ms: 0, stuck: 0, live: 0, frames: 0 };
  /** (reports) what was stuck where: 'ball in shell' -> frames. */
  static stuckAt: Record<string, number> = {};

  constructor(readonly rig: Rig, readonly data: GuardData, readonly tipMax: number) {
    for (let k = 0; k < data.shells.length + 2; k++) { this.sq.push(new THREE.Quaternion()); this.sc.push(new THREE.Vector3()); }
  }

  /** Place the shells for a pose (bone turns W and places P in the body's space); `tips`: also the head tipped up. */
  private place(W: THREE.Quaternion[], P: THREE.Vector3[], tips: boolean) {
    const sh = this.data.shells;
    let n = 0;
    for (let k = 0; k < sh.length; k++) {
      this.sq[n].copy(W[sh[k].bone]);
      this.sc[n].copy(sh[k].c).applyQuaternion(this.sq[n]).add(P[sh[k].bone]);
      this.sk[n++] = k;
    }
    if (tips && this.tipMax > 0) {
      for (const f of [0.5, 1]) {
        this.sq[n].copy(W[sh[HEAD_SHELL].bone]).multiply(_q.setFromAxisAngle(X_AXIS, -this.tipMax * f));
        this.sc[n].copy(sh[HEAD_SHELL].c).applyQuaternion(this.sq[n]).add(P[sh[HEAD_SHELL].bone]);
        this.sk[n++] = HEAD_SHELL;
      }
    }
    this.ns = n;
  }

  /**
   * How deep a ball (middle `x`, radius r + the margin) is in the placed shells, less `allow`; the way out is
   * left in _n (unit, the body's space). 0: it is outside them all.
   */
  private depth(x: THREE.Vector3, r: number, allow: Float32Array | null, ball: number, only = -1): number {
    const shells = this.data.shells, nsh = shells.length;
    let best = 0;
    for (let k = 0; k < this.ns; k++) {
      if (only >= 0 && k !== only) continue;
      const sh = shells[this.sk[k]];
      if (sh.far <= 0) continue;
      _d.copy(x).sub(this.sc[k]);
      const far = sh.far + r;
      const l2 = _d.lengthSq();
      if (l2 > far * far || l2 < 1e-10) continue;
      _d.applyQuaternion(_q.copy(this.sq[k]).invert());
      const l = Math.sqrt(l2);
      const R = shellR(sh.R, _d.x, _d.y, _d.z);
      let dep = R + r - l - (allow ? allow[ball * nsh + this.sk[k]] : 0);
      if (dep <= best) continue;
      // the shell's slope there: two steps across the direction
      _d.multiplyScalar(1 / l);
      if (Math.abs(_d.x) < 0.8) _t1.set(0, _d.z, -_d.y); else _t1.set(-_d.z, 0, _d.x);
      _t1.normalize();
      _t2.crossVectors(_d, _t1);
      const h = 0.07;
      const g1 = (shellR(sh.R, _d.x + h * _t1.x, _d.y + h * _t1.y, _d.z + h * _t1.z) - shellR(sh.R, _d.x - h * _t1.x, _d.y - h * _t1.y, _d.z - h * _t1.z)) / (2 * h);
      const g2 = (shellR(sh.R, _d.x + h * _t2.x, _d.y + h * _t2.y, _d.z + h * _t2.z) - shellR(sh.R, _d.x - h * _t2.x, _d.y - h * _t2.y, _d.z - h * _t2.z)) / (2 * h);
      // (never more than 55 degrees off the way straight out from the middle: a noisy slope is not to send it sideways)
      let tx = -g1 / R, ty = -g2 / R;
      const tl = Math.hypot(tx, ty);
      if (tl > 1.4) { tx *= 1.4 / tl; ty *= 1.4 / tl; }
      _x.copy(_d).addScaledVector(_t1, tx).addScaledVector(_t2, ty).normalize();
      dep *= _x.dot(_d);
      if (dep <= best) continue;
      best = dep;
      _n.copy(_x).applyQuaternion(this.sq[k]);
    }
    return best;
  }

  /** The balls of an arm in the bind pose against the shells: what is counted as "already there". */
  bindDepths(s: 'L' | 'R', W: THREE.Quaternion[], P: THREE.Vector3[]): Float32Array {
    const A = this.data.arms[s], nsh = this.data.shells.length;
    const nb = (A.up.length + A.fa.length) / 2 + A.hand.length / 4;
    const out = new Float32Array(nb * nsh);
    this.place(W, P, false);
    const S = P[I('upper_arm' + s)], E = P[I('forearm' + s)], Wr = P[I('hand' + s)];
    let b = 0;
    const one = (x: THREE.Vector3, r: number) => {
      // each shell on its own
      for (let k = 0; k < nsh; k++) {
        const d = this.depth(x, r + SKIN, null, 0, k);
        if (d > 0) out[b * nsh + k] = d + 0.001;
      }
      b++;
    };
    for (let i = 0; i < A.up.length; i += 2) one(_v.copy(E).sub(S).multiplyScalar(A.up[i]).add(S), A.up[i + 1]);
    for (let i = 0; i < A.fa.length; i += 2) one(_v.copy(Wr).sub(E).multiplyScalar(A.fa[i]).add(E), A.fa[i + 1]);
    for (let i = 0; i < A.hand.length; i += 4) one(_v.set(A.hand[i], A.hand[i + 1], A.hand[i + 2]).add(Wr), A.hand[i + 3]);
    return out;
  }

  /**
   * Both bones back to their lengths from the shoulder S, elbow E and wrist T moved as little as it takes
   * (the elbow goes back onto its sphere round the shoulder; what is then wrong between elbow and wrist is
   * shared between the two, a few times; the wrist takes the last of it).
   */
  private reach(S: THREE.Vector3, E: THREE.Vector3, T: THREE.Vector3, l1: number, l2: number, pole0: THREE.Vector3) {
    for (let it = 0; it < 5; it++) {
      _d.copy(E).sub(S);
      if (_d.lengthSq() < 1e-10) _d.copy(pole0);
      E.copy(S).addScaledVector(_d.normalize(), l1);
      _d.copy(T).sub(E);
      const l = _d.length();
      if (l < 1e-6) { _d.copy(pole0).normalize(); T.copy(E).addScaledVector(_d, l2); continue; }
      const err = l - l2;
      if (it === 4 || Math.abs(err) < 1e-5) { T.copy(E).addScaledVector(_d, l2 / l); if (Math.abs(err) < 1e-5) break; continue; }
      E.addScaledVector(_d, (0.5 * err) / l);
      T.addScaledVector(_d, (-0.5 * err) / l);
    }
  }

  /**
   * Free one arm: E (elbow) and T (wrist) are moved, from where they are, until no ball is in a shell. Rh: the
   * hand's turn in the body's space (kept). The shells must be placed. Returns how far the wrist and elbow
   * moved in all (0: nothing was touching).
   */
  private free(s: 'L' | 'R', S: THREE.Vector3, E: THREE.Vector3, T: THREE.Vector3, Rh: THREE.Quaternion, pole0: THREE.Vector3, skin: number, prop: GuardProp | null): number {
    const A = this.data.arms[s], rig = this.rig;
    const l1 = rig.off[I('forearm' + s)].length(), l2 = rig.off[I('hand' + s)].length();
    const nu = A.up.length / 2, nf = A.fa.length / 2, nh = A.hand.length / 4;
    let moved = 0, last = Infinity;
    for (let it = 0; it < 12; it++) {
      let step = 0, ball = 0;
      for (let i = 0; i < nu; i++, ball++) {
        const st = A.up[i * 2];
        const d = this.depth(_v.copy(E).sub(S).multiplyScalar(st).add(S), A.up[i * 2 + 1] + skin, A.allow, ball);
        if (d > 1e-4) { E.addScaledVector(_n, d / st); step += d; }
      }
      for (let i = 0; i < nf; i++, ball++) {
        const st = A.fa[i * 2];
        const d = this.depth(_v.copy(T).sub(E).multiplyScalar(st).add(E), A.fa[i * 2 + 1] + skin, A.allow, ball);
        if (d > 1e-4) { const k = d / (st * st + (1 - st) * (1 - st)); E.addScaledVector(_n, k * (1 - st)); T.addScaledVector(_n, k * st); step += d; }
      }
      for (let i = 0; i < nh; i++, ball++) {
        const d = this.depth(_v.set(A.hand[i * 4], A.hand[i * 4 + 1], A.hand[i * 4 + 2]).applyQuaternion(Rh).add(T), A.hand[i * 4 + 3] + skin, A.allow, ball);
        if (d > 1e-4) { T.addScaledVector(_n, d); step += d; }
      }
      if (prop && prop.side === s) for (const p of prop.pts) {
        const d = this.depth(_v.set(p[0], p[1], p[2]).add(A.sock).applyQuaternion(Rh).add(T), prop.r + skin, null, 0);
        if (d > 1e-4) { T.addScaledVector(_n, d); step += d; }
      }
      if (step === 0) return moved;
      moved += step;
      this.reach(S, E, T, l1, l2, pole0);
      // (no nearer than the round before, three rounds on: this arm cannot get out, it stays where it has got to)
      if (it >= 3 && step > 0.8 * last) break;
      last = Math.min(last, step);
    }
    Guard.stats.stuck++;
    return moved;
  }

  /** For the reports: which ball of an arm is deepest in which shell in a pose (after `place`). */
  worst(s: 'L' | 'R', S: THREE.Vector3, E: THREE.Vector3, T: THREE.Vector3, Rh: THREE.Quaternion, skin: number) {
    const A = this.data.arms[s];
    const nu = A.up.length / 2, nf = A.fa.length / 2, nh = A.hand.length / 4;
    let best = { d: 0, ball: '', shell: '' }, ball = 0;
    const one = (x: THREE.Vector3, r: number, name: string) => {
      for (let k = 0; k < this.ns; k++) {
        const d = this.depth(x, r + skin, A.allow, ball, k);
        if (d > best.d) best = { d, ball: name, shell: this.data.shells[this.sk[k]].name + (k >= this.data.shells.length ? '(tipped)' : '') };
      }
      ball++;
    };
    for (let i = 0; i < nu; i++) one(_v.copy(E).sub(S).multiplyScalar(A.up[i * 2]).add(S), A.up[i * 2 + 1], 'up' + i);
    for (let i = 0; i < nf; i++) one(_v.copy(T).sub(E).multiplyScalar(A.fa[i * 2]).add(E), A.fa[i * 2 + 1], 'fa' + i);
    for (let i = 0; i < nh; i++) one(_v.set(A.hand[i * 4], A.hand[i * 4 + 1], A.hand[i * 4 + 2]).applyQuaternion(Rh).add(T), A.hand[i * 4 + 3], 'hand' + i);
    return best;
  }

  /**
   * A clip with the arms kept out of the body (see the header of this section). `tip`: the Actor tips the head
   * up in this clip (the clip is kept clear of the tipped head too); `touch`: hands are meant to be at the face
   * (they stop at the skin, not a margin away); `prop`: a thing in a hand. Returns the clip itself when no arm
   * ever touches.
   */
  clip(src: THREE.AnimationClip, o: { tip: boolean; touch?: boolean; loop?: boolean; prop?: GuardProp | null }): THREE.AnimationClip {
    const t0 = performance.now();
    Guard.stats.clips++;
    const rig = this.rig;
    const tracks = new Map(src.tracks.map((t) => [t.name, t]));
    const base = tracks.get('hips.quaternion') ?? tracks.get('chest.quaternion') ?? src.tracks.find((t) => t.name.endsWith('.quaternion'));
    if (!base || base.times.length < 2) return src;
    // the times: the clip's own keys, and the middle of every gap wider than 1/45 s (60 a second for a clip keyed at 30)
    const T: number[] = [];
    for (let i = 0; i < base.times.length; i++) {
      if (i > 0 && base.times[i] - base.times[i - 1] > 1 / 45) T.push((base.times[i] + base.times[i - 1]) / 2);
      T.push(base.times[i]);
    }
    const n = T.length;
    const quats = BONES.map(([b]) => {
      const t = tracks.get(b + '.quaternion');
      if (!t) return null;
      const out = new Float32Array(n * 4), ip = t.createInterpolant();
      for (let f = 0; f < n; f++) out.set(ip.evaluate(T[f]) as ArrayLike<number>, f * 4);
      return out;
    });
    const poss = BONES.map(([b]) => {
      const t = tracks.get(b + '.position');
      if (!t) return null;
      const out = new Float32Array(n * 3), ip = t.createInterpolant();
      for (let f = 0; f < n; f++) out.set(ip.evaluate(T[f]) as ArrayLike<number>, f * 3);
      return out;
    });
    const q = BONES.map(() => new THREE.Quaternion()), W = BONES.map(() => new THREE.Quaternion()), P = BONES.map(() => new THREE.Vector3());
    const pose = (f: number) => {
      for (let i = 0; i < NB; i++) {
        const a = quats[i];
        if (a) q[i].fromArray(a, f * 4).normalize(); else q[i].identity();
        const p = PARENT[i], ps = poss[i];
        if (p < 0) { W[i].copy(q[i]); if (ps) P[i].fromArray(ps, f * 3); else P[i].copy(rig.off[i]); }
        else {
          W[i].copy(W[p]).multiply(q[i]);
          if (ps) P[i].fromArray(ps, f * 3); else P[i].copy(rig.off[i]);
          P[i].applyQuaternion(W[p]).add(P[p]);
        }
      }
    };
    const skin = o.touch ? SKIN_TOUCH : SKIN;
    const prop = o.prop ?? null;
    const sides = ['L', 'R'] as const;
    const chest = I('chest');
    // pass 1: every frame on its own. The pushes (elbow, wrist) are kept in the chest's frame
    const push = { L: new Float32Array(n * 6), R: new Float32Array(n * 6) };
    const active = { L: false, R: false };
    const E = new THREE.Vector3(), Tw = new THREE.Vector3(), pole = new THREE.Vector3(), inv = new THREE.Quaternion();
    Guard.stats.frames += n;
    for (let f = 0; f < n; f++) {
      pose(f);
      this.place(W, P, o.tip);
      inv.copy(W[chest]).invert();
      for (const s of sides) {
        const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
        E.copy(P[fa]); Tw.copy(P[hd]); pole.copy(P[fa]).sub(P[ua]);
        if (this.free(s, P[ua], E, Tw, W[hd], pole, skin, prop) > 2e-4) {
          active[s] = true;
          E.sub(P[fa]).applyQuaternion(inv).toArray(push[s], f * 6);
          Tw.sub(P[hd]).applyQuaternion(inv).toArray(push[s], f * 6 + 3);
        }
      }
    }
    if (!active.L && !active.R) { Guard.stats.ms += performance.now() - t0; return src; }
    Guard.stats.changed++;
    // pass 2: the pushes eased over time (the largest within ENV frames either way, then a rolling mean over
    // SM frames either way), and from there every frame pushed clear again
    const loop = !!o.loop && n > 2;
    const at = (f: number) => (loop ? ((f % (n - 1)) + (n - 1)) % (n - 1) : Math.max(0, Math.min(n - 1, f)));
    const fps = (n - 1) / Math.max(1e-6, T[n - 1] - T[0]);
    const ENV = Math.max(1, Math.round(0.1 * fps)), SM = Math.max(1, Math.round(0.07 * fps));
    const out: Partial<Record<string, Float32Array>> = {};
    const eased = { L: new Float32Array(n * 6), R: new Float32Array(n * 6) };
    for (const s of sides) {
      if (!active[s]) continue;
      const src6 = push[s], env = new Float32Array(n * 6);
      for (let f = 0; f < n; f++) {
        let best = -1, bm = 0;
        for (let d = -ENV; d <= ENV; d++) {
          const g = at(f + d) * 6;
          const m = src6[g] ** 2 + src6[g + 1] ** 2 + src6[g + 2] ** 2 + src6[g + 3] ** 2 + src6[g + 4] ** 2 + src6[g + 5] ** 2;
          if (m > bm) { bm = m; best = g; }
        }
        if (best >= 0) for (let c = 0; c < 6; c++) env[f * 6 + c] = src6[best + c];
      }
      for (let f = 0; f < n; f++) for (let c = 0; c < 6; c++) {
        let sum = 0;
        for (let d = -SM; d <= SM; d++) sum += env[at(f + d) * 6 + c];
        eased[s][f * 6 + c] = sum / (2 * SM + 1);
      }
      for (const b of ['upper_arm', 'forearm', 'hand']) out[b + s] = new Float32Array(n * 4);
    }
    const Ru = new THREE.Quaternion(), Rf = new THREE.Quaternion(), Rh = new THREE.Quaternion(), u0 = new THREE.Vector3(), f0 = new THREE.Vector3();
    const prev: Partial<Record<string, THREE.Quaternion>> = {};
    for (let f = 0; f < n; f++) {
      pose(f);
      this.place(W, P, o.tip);
      for (const s of sides) {
        if (!active[s]) continue;
        const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
        const e6 = eased[s];
        E.set(e6[f * 6], e6[f * 6 + 1], e6[f * 6 + 2]).applyQuaternion(W[chest]).add(P[fa]);
        Tw.set(e6[f * 6 + 3], e6[f * 6 + 4], e6[f * 6 + 5]).applyQuaternion(W[chest]).add(P[hd]);
        pole.copy(P[fa]).sub(P[ua]);
        const l1 = rig.off[fa].length(), l2 = rig.off[hd].length();
        this.reach(P[ua], E, Tw, l1, l2, pole);
        const stuck0 = Guard.stats.stuck;
        this.free(s, P[ua], E, Tw, W[hd], pole, skin, prop);
        if (Guard.stats.stuck > stuck0) { const w = this.worst(s, P[ua], E, Tw, W[hd], skin); const k = `${w.ball} in ${w.shell}`; Guard.stuckAt[k] = (Guard.stuckAt[k] ?? 0) + 1; }
        // the bones: each swung the short way from where it pointed to where it points now; the hand's turn in
        // the body's space kept, unless that would fold the wrist past 80 degrees
        u0.copy(P[fa]).sub(P[ua]); f0.copy(P[hd]).sub(P[fa]);
        Ru.copy(arc(u0, _v.copy(E).sub(P[ua]))).multiply(W[ua]);
        Rf.copy(arc(f0, _v.copy(Tw).sub(E))).multiply(W[fa]);
        Rh.copy(W[hd]);
        const bend0 = _v.copy(rig.off[hd]).applyQuaternion(W[fa]).angleTo(_x.copy(rig.off[hd]).applyQuaternion(Rh));
        const bend = _v.copy(rig.off[hd]).applyQuaternion(Rf).angleTo(_x), most = Math.max(1.4, bend0 + 0.1);
        if (bend > most) Rh.slerp(_q.copy(arc(_x, _v)).multiply(Rh), (bend - most) / bend);
        const set = (b: string, qq: THREE.Quaternion) => {
          const p = prev[b];
          if (p && p.dot(qq) < 0) qq.set(-qq.x, -qq.y, -qq.z, -qq.w);
          (prev[b] ??= new THREE.Quaternion()).copy(qq);
          qq.toArray(out[b]!, f * 4);
        };
        set('upper_arm' + s, _q.copy(W[chest]).invert().multiply(Ru).normalize());
        set('forearm' + s, _q.copy(Ru).invert().multiply(Rf).normalize());
        set('hand' + s, _q.copy(Rf).invert().multiply(Rh).normalize());
      }
    }
    const times = Float32Array.from(T);
    const list = src.tracks.filter((t) => !(t.name.endsWith('.quaternion') && out[t.name.slice(0, -11)]));
    for (const [b, vals] of Object.entries(out)) list.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, vals!));
    Guard.stats.ms += performance.now() - t0;
    return new THREE.AnimationClip(src.name, src.duration, list);
  }

  /**
   * The same on a live skeleton, for the frames a baked clip cannot answer for (a cross-fade between two clips):
   * `bones` in BONES order, as the mixer has just left them (the chin tip already on the head). Arms that are in
   * the body are moved out, this frame only. Returns true if it moved one.
   */
  live(bones: (THREE.Object3D | null)[], W: THREE.Quaternion[], P: THREE.Vector3[]): boolean {
    for (let i = 0; i < NB; i++) {
      const b = bones[i], p = PARENT[i];
      if (!b) { W[i].copy(p < 0 ? _q.identity() : W[p]); P[i].copy(p < 0 ? this.rig.off[i] : _v.copy(this.rig.off[i]).applyQuaternion(W[p]).add(P[p])); continue; }
      if (p < 0) { W[i].copy(b.quaternion); P[i].copy(b.position); }
      else { W[i].copy(W[p]).multiply(b.quaternion); P[i].copy(b.position).applyQuaternion(W[p]).add(P[p]); }
    }
    this.place(W, P, false);
    let any = false;
    const E = L_E, Tw = L_T, pole = L_P;
    for (const s of ['L', 'R'] as const) {
      const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
      if (!bones[ua] || !bones[fa] || !bones[hd]) continue;
      E.copy(P[fa]); Tw.copy(P[hd]); pole.copy(P[fa]).sub(P[ua]);
      if (this.free(s, P[ua], E, Tw, W[hd], pole, SKIN, null) <= 2e-4) continue;
      any = true;
      const chest = I('chest');
      L_Ru.copy(arc(_v.copy(P[fa]).sub(P[ua]), _x.copy(E).sub(P[ua]))).multiply(W[ua]);
      L_Rf.copy(arc(_v.copy(P[hd]).sub(P[fa]), _x.copy(Tw).sub(E))).multiply(W[fa]);
      bones[ua]!.quaternion.copy(_q.copy(W[chest]).invert().multiply(L_Ru).normalize());
      bones[fa]!.quaternion.copy(_q.copy(L_Ru).invert().multiply(L_Rf).normalize());
      bones[hd]!.quaternion.copy(_q.copy(L_Rf).invert().multiply(W[hd]).normalize());
    }
    if (any) Guard.stats.live++;
    return any;
  }
}
const L_E = new THREE.Vector3(), L_T = new THREE.Vector3(), L_P = new THREE.Vector3(), L_Ru = new THREE.Quaternion(), L_Rf = new THREE.Quaternion();

/** The points of a prop held as the pack json's `hold` says (from the fist's edge to the working end, in the socket's frame). */
function propOfHold(info: PackClipInfo | undefined): GuardProp | null {
  const h = (info as unknown as { hold?: { socket?: string; axis?: number[]; reach?: number } } | undefined)?.hold;
  if (!h || !h.axis || !h.reach || !/^socket_hand_[RL]$/.test(h.socket ?? '')) return null;
  const ax = new THREE.Vector3(...(h.axis as [number, number, number])).normalize();
  const pts: [number, number, number][] = [];
  for (let k = 0; k <= 5; k++) { const d = 0.03 + (h.reach - 0.03) * (k / 5); pts.push([ax.x * d, ax.y * d, ax.z * d]); }
  return { side: h.socket!.slice(-1) as 'L' | 'R', pts, r: 0.008 };
}

/** How far the Actor tips a person's chin up for a high camera (src/game/actor.ts CHIN_UP_MAX, CHIN_UP_ARIANNA). */
const tipOf = (key: string) => THREE.MathUtils.degToRad(key.startsWith('arianna') ? 20 : 15);

const rigs = new Map<string, Rig | null>();
/** A model's rig, measured once per `key` (every copy of a person shares its bones and skin). */
function rigFor(model: THREE.Object3D, height: number, key: string): Rig | null {
  let r = rigs.get(key);
  if (r === undefined) { r = rigOfModel(model, height); rigs.set(key, r); }
  return r;
}

const guards = new Map<string, Guard | null>();
/** The guard of a person model (null: not a person, or no skin), made once per `key`. */
export function guardFor(model: THREE.Object3D, height: number, key: string): Guard | null {
  let g = guards.get(key);
  if (g === undefined) {
    const rig = rigFor(model, height, key);
    g = rig?.guard ? new Guard(rig, rig.guard, tipOf(key)) : null;
    guards.set(key, g);
  }
  return g;
}

const ownClips = new Map<string, THREE.AnimationClip>();
/**
 * One of a person's own clips (walk, wave, sit...: the ones inside its GLB) with the arms kept out of the body,
 * made once per person and clip. `tip`: the Actor tips the head up in it.
 */
export function guardOwnClip(model: THREE.Object3D, height: number, key: string, clip: THREE.AnimationClip, name: string, tip: boolean, loop: boolean): THREE.AnimationClip {
  const id = key + '|' + name;
  let c = ownClips.get(id);
  if (!c) {
    c = clip;
    try {
      const g = guardFor(model, height, key);
      if (g) {
        c = g.clip(clip, { tip, loop });
        if (c !== clip && c.name !== name) c.name = name;
      }
    } catch (e) { console.warn(`[art] ${key}: the guard could not go through "${name}"`, e); c = clip; }
    ownClips.set(id, c);
  }
  return c;
}

// ------------------------------------------------------------------------------------ the pack
export class ClipPack {
  private ref: Rig;
  private src = new Map<string, THREE.AnimationClip>();
  private cache = new Map<string, Map<string, THREE.AnimationClip>>();
  private scales = new Map<string, { k: number; kHip: number }>();
  private reaches = new Map<string, THREE.Vector3 | null>();

  constructor(scene: THREE.Object3D, animations: THREE.AnimationClip[], readonly json: PackJson) {
    const ref = rigOfModel(scene, json.height);
    if (!ref) throw new Error('anim_people.glb: skeleton is incomplete');
    if (json.foot) ref.foot = { L: json.foot.L.map((p) => new THREE.Vector3(...p)), R: json.foot.R.map((p) => new THREE.Vector3(...p)) };
    if (json.body) {
      ref.body = BONES.map(([b]) => json.body![b]?.map((p) => new THREE.Vector3(...p)) ?? null);
      ref.mat = matOfBody(ref.off, ref.body);
    }
    this.ref = ref;
    for (const a of animations) this.src.set(a.name.split('|').pop()!, a);
  }

  /** Clip names in the pack. */
  names() {
    return Object.keys(this.json.clips).filter((c) => this.src.has(c));
  }

  info(name: string): PackClipInfo | undefined {
    return this.json.clips[name];
  }

  /**
   * The pack's clips fitted to a model's skeleton (cached per `key`, e.g. the person's id, since
   * every copy of a person shares its bones). Null if the model is not a person skeleton.
   */
  clipsFor(model: THREE.Object3D, height: number, key: string, names = this.names()): THREE.AnimationClip[] | null {
    let done = this.cache.get(key);
    const missing = names.filter((n) => this.src.has(n) && !done?.has(n));
    if (missing.length) {
      const rig = rigFor(model, height, key);
      if (!rig) return null;
      if (!done) { done = new Map(); this.cache.set(key, done); }
      const guard = guardFor(model, height, key);
      for (const n of missing) {
        const info = this.json.clips[n];
        let clip = retarget(this.src.get(n)!, info, this.ref, rig);
        // the arms kept out of this person's own body (the guard), baked into the fitted tracks
        if (guard) {
          try {
            clip = guard.clip(clip, {
              tip: info.chinUp ?? !info.lying, loop: info.loop, prop: propOfHold(info),
              touch: info.chinUp === false || info.ik?.R === 'head' || info.ik?.L === 'head',
            });
          } catch (e) { console.warn(`[art] ${key}: the guard could not go through "${n}"`, e); }
        }
        done.set(n, clip);
      }
    }
    if (!done) return null;
    return names.filter((n) => done!.has(n)).map((n) => done!.get(n)!);
  }

  /** A clip's pair offset, travel, seat and speed fitted to a model (see PackFit). */
  fit(model: THREE.Object3D, height: number, key: string, name: string): PackFit | null {
    const info = this.info(name);
    if (!info) return null;
    let sc = this.scales.get(key);
    if (!sc) {
      const rig = rigFor(model, height, key);
      sc = rig ? { k: rig.L / this.ref.L, kHip: rig.hipY / this.ref.hipY } : { k: height / this.json.height, kHip: height / this.json.height };
      this.scales.set(key, sc);
    }
    const k = sc.k;
    const kT = info.root === 'hip' ? sc.kHip : k;
    const tr = info.travel;
    let reach: THREE.Vector3 | null = null;
    if (info.strike) {
      const id = key + '|' + name;
      if (!this.reaches.has(id)) {
        const rig = rigFor(model, height, key);
        const clip = rig ? this.clipsFor(model, height, key, [name])?.[0] : null;
        const r = info.reach;
        this.reaches.set(id, rig && clip ? strikePoint(clip, info, rig, height / this.json.height)
          : r ? new THREE.Vector3(-r[0], r[2], r[1]).multiplyScalar(k) : null);
      }
      reach = this.reaches.get(id)?.clone() ?? null;
    }
    return {
      k,
      offset: info.pair ? new THREE.Vector3(...info.pair.offset).multiplyScalar(k) : null,
      travel: tr ? new THREE.Vector3(-tr[0], tr[2], tr[1]).multiplyScalar(kT) : null,
      endYaw: info.end_yaw ?? 0,
      seat: info.seat !== undefined ? info.seat * k : undefined,
      speed: info.speed !== undefined ? info.speed * k : undefined,
      reach,
    };
  }
}

let packP: Promise<ClipPack | null> | null = null;

/** Load the clip pack once; null if the files are missing (callers fall back to idle). */
export function loadClipPack(): Promise<ClipPack | null> {
  if (!packP) {
    packP = loadModel('anim_people').then((asset) => {
      if (!asset || !asset.sidecar) return null;
      try {
        return new ClipPack(asset.scene, asset.animations, asset.sidecar as unknown as PackJson);
      } catch (e) {
        console.warn('[art] anim_people could not be used', e);
        return null;
      }
    });
  }
  return packP;
}

let loaded: ClipPack | null = null;

/**
 * Give an Actor (a real person model) the pack's clips: all of them, or `names`. Resolves to the
 * names it can now play. Placeholder figures get none (Actor.play falls back to idle).
 */
export async function addPackClips(actor: Actor, names?: string[]): Promise<string[]> {
  const pack = await loadClipPack();
  if (!pack) return [];
  loaded = pack;
  const clips = pack.clipsFor(actor.model, actor.sidecar.height ?? 1.2, actor.name, names);
  if (!clips) return [];
  const info: Record<string, { loop: boolean; chinUp?: boolean }> = {};
  for (const c of clips) {
    const i = pack.info(c.name)!;
    info[c.name] = { loop: i.loop, chinUp: i.chinUp ?? !i.lying };
  }
  actor.addClips(clips, info);
  return clips.map((c) => c.name);
}

/** Seconds into a pack clip of a named event (needs the pack loaded), e.g. packEvent('throw', 'release'). */
export function packEvent(clip: string, event: string): number | undefined {
  return loaded?.info(clip)?.events[event];
}

/**
 * A pack clip's distances for this actor (needs the pack loaded): where a pair partner stands, how
 * far the body travels, the seat height, the ground speed. Null for an unknown clip.
 */
export function packFit(actor: Actor, clip: string): PackFit | null {
  return loaded?.fit(actor.model, actor.sidecar.height ?? 1.2, actor.name, clip) ?? null;
}

/** Everything the json says about a pack clip (needs the pack loaded). */
export function packInfo(clip: string): PackClipInfo | undefined {
  return loaded?.info(clip);
}

// ------------------------------------------------------------------------------------ test hook
// `?audit=1` (tools/tests/anatomy.mjs and the contact sheets): window.__pack hands out real Actors with
// the pack fitted, so a test measures the poses the game shows. Not installed otherwise.
if (params.raw.has('audit')) {
  (window as unknown as { __pack: unknown }).__pack = {
    THREE,
    load: loadClipPack,
    /** A model's body-part extremes, as written to the pack json's `body` for the reference person. */
    async body(model: string) {
      const asset = await loadModel(model);
      const b = asset ? bodyOfSkin(asset.scene) : null;
      return b ? Object.fromEntries(BONES.map(([n], i) => [n, b[i]?.map((p) => p.toArray().map((x) => Math.round(x * 1e4) / 1e4)) ?? null]).filter(([, v]) => v)) : null;
    },
    fit: packFit,
    info: packInfo,
    /** The guard's counters: clips gone through, clips it changed, milliseconds in all, balls it could not free, live corrections. */
    guardStats: () => ({ ...Guard.stats, ms: Math.round(Guard.stats.ms * 10) / 10, stuckAt: { ...Guard.stuckAt } }),
    /** A person's collision shapes, for looking at: every shell's middle and reach, every ball. */
    async guardInfo(model: string) {
      const asset = await loadModel(model);
      const g = asset ? guardFor(asset.scene, asset.sidecar?.height ?? 1.2, model) : null;
      if (!g) return null;
      const r = (x: number) => Math.round(x * 1e4) / 1e4;
      return {
        shells: g.data.shells.map((sh) => ({ name: sh.name, c: sh.c.toArray().map(r), far: r(sh.far), min: r(Math.min(...sh.R)), R: Array.from(sh.R, r) })),
        arms: Object.fromEntries((['L', 'R'] as const).map((s) => [s, { up: g.data.arms[s].up.map(r), fa: g.data.arms[s].fa.map(r), hand: g.data.arms[s].hand.map(r), sock: g.data.arms[s].sock.toArray().map(r), allow: Array.from(g.data.arms[s].allow, r) }])),
      };
    },
    /** A person model as an Actor (at the origin, facing +Z) with pack clips added; null if the model is missing. */
    async actor(model: string, names?: string[]) {
      const asset = await loadModel(model);
      if (!asset) return null;
      const a = await Actor.create(model, asset.sidecar?.height ?? 1.2, () => { throw new Error('no model ' + model); }, {});
      await addPackClips(a, names);
      return a;
    },
  };
}
