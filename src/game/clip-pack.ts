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
   * 'knee': a hand resting on her own knee (same side): bodies fold differently, so it is measured from that knee.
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

type IkAnchor = 'chest' | 'hips' | 'root' | 'head' | 'knee';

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
    const t0 = performance.now();
    // (not for a body whose upper arm is shorter than GUARD_MIN_ARM, Lilah's 5.4 cm: all of such an arm is inside the
    // shoulder, the guard cannot get it clear, and what it tried pulled her clapping hands 12 cm apart and made her
    // arms jump; she plays her clips as authored)
    try { rig.guard = rig.off[I('forearmL')].length() < GUARD_MIN_ARM ? null : guardOfSkin(model, rig); } catch (e) { console.warn('[art] no collision shapes for a model', e); rig.guard = null; }
    Guard.stats.shapesMs += performance.now() - t0;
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
      const a = I(anchor === 'knee' ? 'hips' : anchor);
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
      if (anchor === 'knee') {
        // where the baked hand is off her knee, off this person's own (in the hips' frame; a little nearer, as grown-ups' thighs
        // are slimmer for their size, and the arm guard keeps the hand out of a thick one)
        const kn = I('shin' + s), hp = I('hips');
        targets[s] = Pr[I('hand' + s)].clone().sub(Pr[kn]).applyQuaternion(tmpQ.copy(Wr[hp]).invert()).multiplyScalar(0.8).applyQuaternion(Wc[hp]).add(Pc[kn]);
        continue;
      }
      targets[s] = rel(s, anchor).multiplyScalar(scaleOf(anchor, s)).applyQuaternion(Wc[a]).add(Pc[a]);
    }
    if (ikR && ikL && ikR === ikL && ikR !== 'head' && ikR !== 'knee') {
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
//           skin reaches from the middle of the part, measured in the part's own half sizes, as a map that rides
//           the part's bone, so a shell hugs the real surface instead of being an egg round it. The head's map
//           is over every direction (an octahedral map of GN x GN cells); the others are tubes (how far from
//           the part's upright axis, by angle and height: NA x NY cells), so they push an arm out sideways and
//           never out of one part into the next;
//   points  real skin points of each hand, each forearm and the outer half of each upper arm (spread evenly,
//           each in its bone's frame), and a held prop (points along it, in the hand's socket).
// A clip is then gone through 60 times a second, in order: where a point is inside a shell (plus the skin
// margin) the arm is pushed out along the shell's own slope (the deepest point of each part, the push shared
// between elbow and wrist, both bones kept their length from the shoulder, the hand's turn in the world kept).
// Each frame starts from where the frame before ended (most of its push), so an arm that a clip sends through
// the head slides round it on the side it came in, and comes back to the clip's own pose within a tenth of a
// second of being free. The pushes are then smoothed a little over time and every frame is pushed clear once
// more. Arms that never touch are left exactly as they were (their tracks are not rewritten).
const GN = 32;
const GW = GN + 1;
/** The skin margin (m): an arm point stops this far outside a shell. */
const SKIN = 0.008;
/** For a hand that is meant to be at the face (a clip that keeps its head as animated, a head-anchored arm). */
const SKIN_TOUCH = 0.0015;
/** Of a frame's push, how much the next frame starts with when the arm is clear there (else all of it). */
const KEEP = 0.85;
/** A tube's map: angles round the axis, rows up it. */
const NA = 64, NY = 16;
/** Shells in this order; the bones whose skin each one is made of. The first (the head) is a ball, the others tubes. */
const SHELLS: [string, string, string[]][] = [
  ['head', 'head', ['head', 'eyeL', 'eyeR']], ['neck', 'neck', ['neck']], ['chest', 'chest', ['chest']], ['belly', 'spine', ['spine']],
  ['pelvis', 'hips', ['hips']], ['thighL', 'thighL', ['thighL']], ['thighR', 'thighR', ['thighR']],
];
const HEAD_SHELL = 0;
/** Skin points kept per part of an arm, and the numbers each one is. */
/** Upper arm and forearm stay this much farther off than the hand: the skin under an arm and at a waist is soft and moves with
 *  two bones, which the shapes (each rigid with one bone) do not follow to better than about 7 mm. */
const SKIN_ARM = 0.007;
const N_HAND = 40, N_FORE = 40, N_UPPER = 36, PT = 6;

interface Shell {
  name: string; bone: number;
  /** The middle (from the bone's joint, the bone's frame) and the half sizes the map is measured in. */
  c: THREE.Vector3; e: THREE.Vector3;
  /** How far the skin reaches in each direction, in half sizes (a tube: from its axis, [row * NA + angle]). */
  R: Float32Array; tube: boolean;
  /** The farthest skin from the middle (m), what turns the margin into half sizes at most, and the largest half size across. */
  far: number; rej: number; big: number;
}
interface ArmPts {
  /**
   * Skin points [x, y, z, t, a, m]: from the shoulder (upper arm), the elbow (forearm), the wrist (hand), each in
   * its bone's frame; t: how far along the bone; a: how deep the point is in the shells `m` (bits) in the bind
   * pose (a thick forearm lies against the belly by design: that much is never counted).
   */
  up: Float32Array; fa: Float32Array; hand: Float32Array;
  /** A ball round each part's points [x, y, z, r] x 3 (upper arm, forearm, hand), the same frames. */
  ball: Float32Array;
  /**
   * For each part (upper arm, forearm, hand) and each shell [x, y, z]: add it to a point to get where that point is
   * in the shell's frame in the bind pose. A point's allowance `a` counts in full only within 1 cm of there and not
   * at all 3 cm away: a sleeve that lies against the jacket where it hangs may not go that deep into the chest
   * somewhere else. (Forearm and hand; the upper arm's allowance counts everywhere, it cannot leave the chest.)
   */
  home: Float32Array[];
  /** The hand socket from the wrist, the hand's frame (a held prop rides it). */
  sock: THREE.Vector3;
  /** (reports) skin points left out because they are deep in a shell in the bind pose, per part. */
  out: number[];
}
interface GuardData { shells: Shell[]; arms: { L: ArmPts; R: ArmPts } }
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

/** A tube's angle (0..NA) for a direction (x, z) across its axis: even steps round the diamond |x| + |z| = 1, from +z through +x. */
function tubeA(x: number, z: number) {
  const s = Math.abs(x) + Math.abs(z) || 1, t = z / s;
  return (x >= 0 ? 1 - t : 3 + t) * (NA / 4);
}
/** How far a tube's skin is from its axis at an angle (0..NA, any turn of it) and a row (0..NY). */
function tubeR(R: Float32Array, a: number, v: number) {
  let i = Math.floor(a);
  const fa = a - i;
  i = ((i % NA) + NA) % NA;
  const i1 = i + 1 === NA ? 0 : i + 1;
  let j = Math.floor(v);
  if (j < 0) j = 0; else if (j > NY - 1) j = NY - 1;
  let fv = v - j;
  if (fv < 0) fv = 0; else if (fv > 1) fv = 1;
  const o = j * NA;
  return (R[o + i] * (1 - fa) + R[o + i1] * fa) * (1 - fv) + (R[o + NA + i] * (1 - fa) + R[o + NA + i1] * fa) * fv;
}

/** `n` of the points [x, y, z, ...] (stride `st`) spread as far from each other as can be; the first is the one farthest from `from`. */
function spread(pts: number[], st: number, n: number, from: THREE.Vector3): number[] {
  const m = pts.length / st;
  if (m <= n) return Array.from({ length: m }, (_, i) => i);
  const dmin = new Float32Array(m).fill(Infinity);
  let far = 0, fd = -1;
  for (let i = 0; i < m; i++) { const d = (pts[i * st] - from.x) ** 2 + (pts[i * st + 1] - from.y) ** 2 + (pts[i * st + 2] - from.z) ** 2; if (d > fd) { fd = d; far = i; } }
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    out.push(far);
    const x = pts[far * st], y = pts[far * st + 1], z = pts[far * st + 2];
    fd = -1;
    for (let i = 0; i < m; i++) {
      const d = (pts[i * st] - x) ** 2 + (pts[i * st + 1] - y) ** 2 + (pts[i * st + 2] - z) ** 2;
      if (d < dmin[i]) dmin[i] = d;
      if (dmin[i] > fd) { fd = dmin[i]; far = i; }
    }
  }
  return out;
}

/** The collision shapes of a person, from the skin in its bind pose. */
function guardOfSkin(model: THREE.Object3D, rig: Rig): GuardData | null {
  const shellOf = new Int8Array(NB).fill(-1);
  SHELLS.forEach(([, , bones], k) => { for (const b of bones) shellOf[I(b)] = k; });
  const ns = SHELLS.length;
  // pass 1: every vertex in the bind pose, its shell and arm bone (half or more of its weight); the shells' boxes
  interface Part { P: Float32Array; shell: Int8Array; index: ArrayLike<number> | null; count: number }
  const parts: Part[] = [];
  const lo = SHELLS.map(() => new THREE.Vector3(Infinity, Infinity, Infinity)), hi = SHELLS.map(() => new THREE.Vector3(-Infinity, -Infinity, -Infinity));
  const armBones = ['upper_armL', 'forearmL', 'handL', 'upper_armR', 'forearmR', 'handR'].map(I);
  const armOf = new Int8Array(NB).fill(-1);
  armBones.forEach((b, k) => { armOf[b] = k; });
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
    const P = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      wsum.fill(0);
      let total = 0, arm = -1, armW = 0;
      for (let c = 0; c < 4; c++) {
        const w = sw.getComponent(i, c);
        if (w <= 0) continue;
        total += w;
        const b = which[si.getComponent(i, c)];
        if (b < 0) continue;
        if (shellOf[b] >= 0) wsum[shellOf[b]] += w;
        else if (armOf[b] >= 0 && w > armW) { armW = w; arm = armOf[b]; }
      }
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
      if (total <= 0) continue;
      // (a shell's: the shells hold more of it than an arm does and 0.4 of it or more; the shell that holds most)
      let best = -1, bw = 0, sum = 0;
      for (let k = 0; k < ns; k++) { sum += wsum[k]; if (wsum[k] > bw) { bw = wsum[k]; best = k; } }
      if (sum < 0.4 * total || sum < armW) best = -1;
      if (best >= 0) { shell[i] = best; lo[best].min(v); hi[best].max(v); }
      if (arm >= 0 && armW >= 0.5 * total) armPts[arm].push(v.x, v.y, v.z);
    }
    const ix = m.geometry.index;
    parts.push({ P, shell, index: ix ? (ix.array as ArrayLike<number>) : null, count: ix ? ix.count : pos.count });
  });
  if (!parts.length || lo[HEAD_SHELL].x === Infinity) return null;
  // pass 2: the maps. Every vertex of a shell is put in it, and so are the corners of a triangle on a seam and
  // the middles of a large triangle: each sample raises the four nodes round it, so the map is never under the
  // skin between nodes
  const shells: Shell[] = SHELLS.map(([name, bone], k) => {
    const none = lo[k].x === Infinity;
    const e = none ? new THREE.Vector3(1, 1, 1) : hi[k].clone().sub(lo[k]).multiplyScalar(0.5);
    e.set(Math.max(e.x, 0.01), Math.max(e.y, 0.01), Math.max(e.z, 0.01));
    const tube = k !== HEAD_SHELL;
    return {
      name, bone: I(bone), far: 0, tube, e, big: tube ? Math.max(e.x, e.z) : Math.max(e.x, e.y, e.z),
      rej: tube ? 2.45 / Math.min(e.x, e.z) : 1.72 / Math.min(e.x, e.y, e.z), R: new Float32Array(tube ? (NY + 1) * NA : GW * GW).fill(-1),
      c: none ? new THREE.Vector3() : lo[k].clone().add(hi[k]).multiplyScalar(0.5).sub(rig.rest[I(bone)]),
    };
  });
  const cen = shells.map((sh) => sh.c.clone().add(rig.rest[sh.bone]));
  const put = (k: number, px: number, py: number, pz: number) => {
    const sh = shells[k], e = sh.e;
    const mx = px - cen[k].x, my = py - cen[k].y, mz = pz - cen[k].z;
    const x = mx / e.x, y = my / e.y, z = mz / e.z;
    const m = Math.sqrt(mx * mx + my * my + mz * mz);
    if (m > sh.far) sh.far = m;
    if (sh.tube) {
      const r = Math.sqrt(x * x + z * z);
      if (r < 1e-4) return;
      const a = tubeA(x, z), i = Math.min(NA - 1, Math.floor(a)), i1 = i + 1 === NA ? 0 : i + 1;
      const j = Math.min(NY - 1, Math.max(0, Math.floor((y * 0.5 + 0.5) * NY))), o = j * NA;
      const R = sh.R;
      if (r > R[o + i]) R[o + i] = r;
      if (r > R[o + i1]) R[o + i1] = r;
      if (r > R[o + NA + i]) R[o + NA + i] = r;
      if (r > R[o + NA + i1]) R[o + NA + i1] = r;
      return;
    }
    const r = Math.sqrt(x * x + y * y + z * z);
    if (r < 1e-4) return;
    octa(x, y, z, uv);
    const i = Math.min(GN - 1, Math.max(0, Math.floor(uv[0]))), j = Math.min(GN - 1, Math.max(0, Math.floor(uv[1]))), o = j * GW + i;
    const R = sh.R;
    if (r > R[o]) R[o] = r;
    if (r > R[o + 1]) R[o + 1] = r;
    if (r > R[o + GW]) R[o + GW] = r;
    if (r > R[o + GW + 1]) R[o + GW + 1] = r;
  };
  const BIG = 0.012 * 0.012;
  for (const part of parts) {
    const { P, shell, index, count } = part;
    for (let i = 0; i < shell.length; i++) if (shell[i] >= 0) put(shell[i], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    for (let t = 0; t + 2 < count; t += 3) {
      const ia = index ? index[t] : t, ib = index ? index[t + 1] : t + 1, ic = index ? index[t + 2] : t + 2;
      const sa = shell[ia], sb = shell[ib], sc = shell[ic];
      if (sa < 0 && sb < 0 && sc < 0) continue;
      const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2], bx = P[ib * 3], by = P[ib * 3 + 1], bz = P[ib * 3 + 2], cx = P[ic * 3], cy = P[ic * 3 + 1], cz = P[ic * 3 + 2];
      const seam = sa !== sb || sb !== sc;
      const big = (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2 > BIG || (bx - cx) ** 2 + (by - cy) ** 2 + (bz - cz) ** 2 > BIG || (cx - ax) ** 2 + (cy - ay) ** 2 + (cz - az) ** 2 > BIG;
      if (!seam && !big) continue;
      for (let w = 0; w < 3; w++) {
        const k = w === 0 ? sa : w === 1 ? sb : sc;
        if (k < 0 || (w === 1 && sb === sa) || (w === 2 && (sc === sa || sc === sb))) continue;
        if (seam) { put(k, ax, ay, az); put(k, bx, by, bz); put(k, cx, cy, cz); }
        if (big) {
          put(k, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); put(k, (bx + cx) / 2, (by + cy) / 2, (bz + cz) / 2); put(k, (cx + ax) / 2, (cy + ay) / 2, (cz + az) / 2);
          put(k, (ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
        }
      }
    }
  }
  for (const sh of shells) {
    const R = sh.R;
    if (sh.tube) {
      // (angles with no skin at a height: as near as the nearest skin beside, above or below them)
      for (let pass = 0; pass < NA + NY; pass++) {
        let empty = 0;
        const next = R.slice();
        for (let j = 0; j <= NY; j++) for (let i = 0; i < NA; i++) {
          const o = j * NA + i;
          if (R[o] >= 0) continue;
          let m = Infinity;
          const l = R[j * NA + (i + NA - 1) % NA], r = R[j * NA + (i + 1) % NA];
          if (l >= 0) m = Math.min(m, l);
          if (r >= 0) m = Math.min(m, r);
          if (j > 0 && R[o - NA] >= 0) m = Math.min(m, R[o - NA]);
          if (j < NY && R[o + NA] >= 0) m = Math.min(m, R[o + NA]);
          if (m < Infinity) next[o] = m; else empty++;
        }
        R.set(next);
        if (!empty) break;
      }
      for (let o = 0; o < R.length; o++) if (R[o] < 0) R[o] = 0;
      continue;
    }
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
    for (let o = 0; o < R.length; o++) if (R[o] < 0) R[o] = 0;
    sewShell(R);
  }
  const g: GuardData = { shells, arms: { L: null as unknown as ArmPts, R: null as unknown as ArmPts } };
  // the arms: skin points that are clear of every shell in the bind pose (a sleeve's top is in the chest by design)
  const G = new Guard(rig, g, 0);
  G.place(BONES.map(() => new THREE.Quaternion()), rig.rest, false);
  const arm = (s: 'L' | 'R'): ArmPts => {
    const k0 = s === 'L' ? 0 : 3;
    const joints = [rig.rest[I('upper_arm' + s)], rig.rest[I('forearm' + s)], rig.rest[I('hand' + s)]];
    const ends = [joints[1], joints[2], null];
    const ball = new Float32Array(12);
    const left = [0, 0, 0];
    const seg = (j: number, n: number): Float32Array => {
      const A = joints[j], B = ends[j], src = armPts[k0 + j];
      const d = B ? B.clone().sub(A) : null, L2 = d ? d.lengthSq() : 1;
      const ok: number[] = [];
      for (let i = 0; i < src.length; i += 3) {
        const x = src[i] - A.x, y = src[i + 1] - A.y, z = src[i + 2] - A.z;
        const t = d ? (x * d.x + y * d.y + z * d.z) / L2 : 0;
        // (the upper arm: its elbow half, and nothing within 4.5 cm of the shoulder joint; its shoulder end is in the chest by design)
        if (j === 0 && (t < 0.5 || t * Math.sqrt(L2) < 0.045)) continue;
        let allow = 0, bits = 0;
        _v.set(src[i], src[i + 1], src[i + 2]);
        for (let k = 0; k < G.ns; k++) {
          const dep = G.depth(_v, SKIN + (j < 2 ? SKIN_ARM : 0), 1 << k, 0, 0);
          if (dep > 0) { allow = Math.max(allow, dep + 0.001); bits |= 1 << G.sk[k]; }
        }
        if (allow > 0.03 + (j < 2 ? SKIN_ARM : 0)) { left[j]++; continue; }      // (a sleeve's top: in the chest by design)
        ok.push(x, y, z, j === 0 ? Math.max(0.5, Math.min(1, t)) : Math.max(0, Math.min(1, t)), allow, bits);
      }
      // an arm segment is sampled on its hull: round the bone in 16 directions and along it in 8 steps, the skin point
      // farthest from the bone in each (what sticks out is what goes into the body first), then spread out evenly
      let from = ok;
      if (d) {
        const ax = d.clone().normalize();
        const u = new THREE.Vector3(1, 0, 0).cross(ax).lengthSq() > 0.1 ? new THREE.Vector3(1, 0, 0).cross(ax).normalize() : new THREE.Vector3(0, 0, 1).cross(ax).normalize();
        const w = ax.clone().cross(u);
        const best = new Int32Array(8 * 16).fill(-1), far = new Float32Array(8 * 16);
        for (let i = 0; i < ok.length; i += PT) {
          const x = ok[i], y = ok[i + 1], z = ok[i + 2];
          const pu = x * u.x + y * u.y + z * u.z, pw = x * w.x + y * w.y + z * w.z;
          const r = pu * pu + pw * pw;
          const cell = Math.min(7, Math.max(0, Math.floor(ok[i + 3] * 8))) * 16 + (Math.floor(((Math.atan2(pw, pu) + Math.PI) / (2 * Math.PI)) * 16) & 15);
          if (best[cell] < 0 || r > far[cell]) { best[cell] = i; far[cell] = r; }
        }
        from = [];
        for (const i of best) if (i >= 0) for (let c = 0; c < PT; c++) from.push(ok[i + c]);
      }
      const pick = spread(from, PT, n, new THREE.Vector3());
      const out = new Float32Array(pick.length * PT);
      let cx = 0, cy = 0, cz = 0;
      pick.forEach((i, k) => { for (let c = 0; c < PT; c++) out[k * PT + c] = from[i * PT + c]; cx += from[i * PT]; cy += from[i * PT + 1]; cz += from[i * PT + 2]; });
      const m = Math.max(1, pick.length);
      cx /= m; cy /= m; cz /= m;
      let r = 0;
      for (let k = 0; k < pick.length; k++) r = Math.max(r, Math.hypot(out[k * PT] - cx, out[k * PT + 1] - cy, out[k * PT + 2] - cz));
      ball.set([cx, cy, cz, r], j * 4);
      return out;
    };
    const sockNode = model.getObjectByName('socket_hand_' + s);
    const sock = sockNode ? sockNode.position.clone() : rig.off[I('hand' + s)].clone().setLength(handMid(rig, s));
    const home = joints.map((J) => {
      const h = new Float32Array(shells.length * 3);
      shells.forEach((sh, k) => { h[k * 3] = J.x - rig.rest[sh.bone].x - sh.c.x; h[k * 3 + 1] = J.y - rig.rest[sh.bone].y - sh.c.y; h[k * 3 + 2] = J.z - rig.rest[sh.bone].z - sh.c.z; });
      return h;
    });
    return { up: seg(0, N_UPPER), fa: seg(1, N_FORE), hand: seg(2, N_HAND), ball, sock, out: left, home };
  };
  g.arms.L = arm('L');
  g.arms.R = arm('R');
  return g;
}

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _d = new THREE.Vector3();
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _x = new THREE.Vector3(), _bn = new THREE.Vector3();
const _ru = new THREE.Quaternion(), _rf = new THREE.Quaternion(), _u0 = new THREE.Vector3(), _f0 = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0);
/** The short turn from one direction to another (neither need be unit), into `out`. */
function arcTo(out: THREE.Quaternion, a: THREE.Vector3, b: THREE.Vector3) {
  const la = a.length(), lb = b.length();
  if (la < 1e-9 || lb < 1e-9) return out.identity();
  const d = a.dot(b) / (la * lb);
  if (d < -0.999999) return out.identity();
  // (a x b, |a||b| + a.b), normalised
  out.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x, la * lb + a.dot(b));
  return out.normalize();
}

/**
 * The guard of one person: its shapes, and the solver that keeps the arms out of them. `tipMax`: how far the
 * Actor tips this person's chin up for a high camera (radians); a clip that takes the tip is kept clear of the
 * head both level and tipped.
 */
export class Guard {
  /** This frame's shells in the body's space: turn, its inverse and middle; the head's tipped copies last. */
  private sq: THREE.Quaternion[] = [];
  private si: THREE.Quaternion[] = [];
  private sc: THREE.Vector3[] = [];
  sk: number[] = [];      // which shell each one is
  ns = 0;
  private hit = -1;               // the placed shell the last `depth` was deepest in
  /** Counters for the reports: clips gone through, clips changed, milliseconds, frames an arm could not be freed in. */
  static stats = { clips: 0, changed: 0, ms: 0, stuck: 0, live: 0, frames: 0, shapesMs: 0, left: 0 };
  /** (reports) what was stuck where: 'part in shell' -> frames. */
  static stuckAt: Record<string, number> = {};
  /** (tests) the solver's settings: rounds per frame, when a round counts as no nearer. */
  static tune = { rounds: 40, slow: 0.8, from: 12, relax: 1.5, swing: 5 };
  static trace: string[] | null = null;

  constructor(readonly rig: Rig, readonly data: GuardData, readonly tipMax: number) {
    for (let k = 0; k < data.shells.length + 2; k++) { this.sq.push(new THREE.Quaternion()); this.si.push(new THREE.Quaternion()); this.sc.push(new THREE.Vector3()); }
  }

  /** Place the shells for a pose (bone turns W and places P in the body's space); `tips`: also the head tipped up. */
  place(W: THREE.Quaternion[], P: THREE.Vector3[], tips: boolean) {
    const sh = this.data.shells;
    let n = 0;
    for (let k = 0; k < sh.length; k++) {
      if (sh[k].far <= 0) continue;
      this.sq[n].copy(W[sh[k].bone]);
      this.si[n].copy(this.sq[n]).invert();
      this.sc[n].copy(sh[k].c).applyQuaternion(this.sq[n]).add(P[sh[k].bone]);
      this.sk[n++] = k;
    }
    if (tips && this.tipMax > 0) {
      for (const f of [0.5, 1]) {
        this.sq[n].copy(W[sh[HEAD_SHELL].bone]).multiply(_q.setFromAxisAngle(X_AXIS, -this.tipMax * f));
        this.si[n].copy(this.sq[n]).invert();
        this.sc[n].copy(sh[HEAD_SHELL].c).applyQuaternion(this.sq[n]).add(P[sh[HEAD_SHELL].bone]);
        this.sk[n++] = HEAD_SHELL;
      }
    }
    this.ns = n;
  }

  /** Which placed shells a ball (middle x, radius r) can reach, as bits. */
  private near(x: THREE.Vector3, r: number): number {
    let mask = 0;
    const shells = this.data.shells;
    for (let k = 0; k < this.ns; k++) {
      const far = shells[this.sk[k]].far + r;
      if (this.sc[k].distanceToSquared(x) < far * far) mask |= 1 << k;
    }
    return mask;
  }

  /**
   * How deep a point is in the placed shells `mask` (bits), counting `skin` outside them as in, less `allow` in
   * the shells `abits`; the way out is left in _n (unit, the body's space). Only what is deeper than `floor`
   * counts (and is worked out in full): it returns `floor` when nothing is.
   */
  depth(x: THREE.Vector3, skin: number, mask: number, allow: number, abits: number, floor = 0): number {
    const shells = this.data.shells;
    let best = floor;
    for (let k = 0; k < this.ns; k++) {
      if (!(mask & (1 << k))) continue;
      const sh = shells[this.sk[k]];
      _d.copy(x).sub(this.sc[k]);
      const far = sh.far + skin;
      if (_d.lengthSq() > far * far) continue;
      _d.applyQuaternion(this.si[k]);
      const e = sh.e;
      if (sh.tube) {
        const v = (_d.y / e.y * 0.5 + 0.5) * NY;
        if (v < -0.5 || v > NY + 0.5) continue;
        const qx = _d.x / e.x, qz = _d.z / e.z, r = Math.sqrt(qx * qx + qz * qz);
        if (r < 1e-6) continue;
        const R = tubeR(sh.R, tubeA(qx, qz), v);
        const al = abits & (1 << this.sk[k]) ? allow : 0;
        // (it cannot be deeper than this, whatever the slope)
        if ((R > r ? (R - r) * sh.big : (R - r) / sh.rej) + skin - al <= best) continue;
        // the tube's slope there, round it and up it
        const ux = qx / r, uz = qz / r, h = 0.06;
        const g1 = (tubeR(sh.R, tubeA(ux - h * uz, uz + h * ux), v) - tubeR(sh.R, tubeA(ux + h * uz, uz - h * ux), v)) / (2 * h);
        let tx = -g1 / R;
        if (tx > 1.4) tx = 1.4; else if (tx < -1.4) tx = -1.4;
        const gx = (ux - tx * uz) / e.x, gz = (uz + tx * ux) / e.z, gl = Math.sqrt(gx * gx + gz * gz);
        // (up or down no more than sideways: a shoulder's slope sends a hand up and out, a seam never sends it into the next part)
        let gy = -(tubeR(sh.R, tubeA(qx, qz), v + 0.5) - tubeR(sh.R, tubeA(qx, qz), v - 0.5)) * NY / (2 * e.y);
        if (gy > gl) gy = gl; else if (gy < -gl) gy = -gl;
        const gg = Math.sqrt(gl * gl + gy * gy);
        const dep = (R - r) / gg + skin - al;
        if (dep <= best) continue;
        best = dep;
        this.hit = k;
        _n.set(gx / gg, gy / gg, gz / gg).applyQuaternion(this.sq[k]);
        continue;
      }
      _d.set(_d.x / e.x, _d.y / e.y, _d.z / e.z);
      const l = _d.length();
      if (l < 1e-6) continue;
      const R = shellR(sh.R, _d.x, _d.y, _d.z);
      const al = abits & (1 << this.sk[k]) ? allow : 0;
      if ((R > l ? (R - l) * sh.big : (R - l) / sh.rej) + skin - al <= best) continue;
      // the shell's slope there: two steps across the direction
      _d.multiplyScalar(1 / l);
      if (Math.abs(_d.x) < 0.8) _t1.set(0, _d.z, -_d.y); else _t1.set(-_d.z, 0, _d.x);
      _t1.normalize();
      _t2.crossVectors(_d, _t1);
      const h = 0.06;
      const g1 = (shellR(sh.R, _d.x + h * _t1.x, _d.y + h * _t1.y, _d.z + h * _t1.z) - shellR(sh.R, _d.x - h * _t1.x, _d.y - h * _t1.y, _d.z - h * _t1.z)) / (2 * h);
      const g2 = (shellR(sh.R, _d.x + h * _t2.x, _d.y + h * _t2.y, _d.z + h * _t2.z) - shellR(sh.R, _d.x - h * _t2.x, _d.y - h * _t2.y, _d.z - h * _t2.z)) / (2 * h);
      // (never more than 55 degrees off the way straight out from the middle: a noisy slope is not to send it sideways)
      let tx = -g1 / R, ty = -g2 / R;
      const tl = Math.hypot(tx, ty);
      if (tl > 1.4) { tx *= 1.4 / tl; ty *= 1.4 / tl; }
      // the way out in half sizes, then in metres
      _x.copy(_d).addScaledVector(_t1, tx).addScaledVector(_t2, ty);
      _x.set(_x.x / e.x, _x.y / e.y, _x.z / e.z);
      const gl = _x.length();
      const dep = (R - l) / gl + skin - al;
      if (dep <= best) continue;
      best = dep;
      this.hit = k;
      _n.copy(_x).multiplyScalar(1 / gl).applyQuaternion(this.sq[k]);
    }
    return best;
  }

  /**
   * Both bones back to their lengths from the shoulder S, elbow E and wrist T moved as little as it takes
   * (the elbow goes back onto its sphere round the shoulder; what is then wrong between elbow and wrist is
   * shared between the two, `wE` of it to the elbow, a few times; the wrist takes the last of it).
   */
  private reach(S: THREE.Vector3, E: THREE.Vector3, T: THREE.Vector3, l1: number, l2: number, pole0: THREE.Vector3, wE = 0.5) {
    for (let it = 0; it < 5; it++) {
      _d.copy(E).sub(S);
      if (_d.lengthSq() < 1e-10) _d.copy(pole0);
      E.copy(S).addScaledVector(_d.normalize(), l1);
      _d.copy(T).sub(E);
      const l = _d.length();
      if (l < 1e-6) { _d.copy(pole0).normalize(); T.copy(E).addScaledVector(_d, l2); continue; }
      const err = l - l2;
      if (it === 4 || Math.abs(err) < 1e-5) { T.copy(E).addScaledVector(_d, l2 / l); if (Math.abs(err) < 1e-5) break; continue; }
      E.addScaledVector(_d, (wE * err) / l);
      T.addScaledVector(_d, (-(1 - wE) * err) / l);
    }
  }

  /** The deepest of a part's points (turned by q, from `at`); its depth, the way out in _bn, how far along the bone in `this.bt`. */
  private bt = 0;
  private bhit = -1;
  private deepest(pts: Float32Array, q: THREE.Quaternion, at: THREE.Vector3, skin: number, mask: number, home: Float32Array | null): number {
    let best = 0;
    const shells = this.data.shells;
    for (let k = 0; k < this.ns; k++) {
      if (!(mask & (1 << k))) continue;
      const sh = shells[this.sk[k]], e = sh.e, bit = 1 << this.sk[k];
      const hx = home ? home[this.sk[k] * 3] : 0, hy = home ? home[this.sk[k] * 3 + 1] : 0, hz = home ? home[this.sk[k] * 3 + 2] : 0;
      // the part's frame straight into the shell's: M p + o
      _q.copy(this.si[k]).multiply(q);
      const x = _q.x, y = _q.y, z = _q.z, w = _q.w;
      const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w);
      const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
      const m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y);
      _v.copy(at).sub(this.sc[k]).applyQuaternion(this.si[k]);
      const ox = _v.x, oy = _v.y, oz = _v.z;
      const far2 = (sh.far + skin) * (sh.far + skin);
      for (let i = 0; i < pts.length; i += PT) {
        const px = pts[i], py = pts[i + 1], pz = pts[i + 2];
        const lx = m00 * px + m01 * py + m02 * pz + ox, ly = m10 * px + m11 * py + m12 * pz + oy, lz = m20 * px + m21 * py + m22 * pz + oz;
        if (lx * lx + ly * ly + lz * lz > far2) continue;
        // (it cannot be deeper than this, whatever the slope; only what can beat the deepest so far is worked out in full)
        let al = 0;
        if (pts[i + 5] & bit) {
          // (the allowance counts where the point was in the bind pose, and fades out from 1 to 3 cm away)
          // (not the upper arm: it cannot leave the chest it grows out of)
          const dx = lx - px - hx, dy = ly - py - hy, dz = lz - pz - hz, dd = home ? dx * dx + dy * dy + dz * dz : 0;
          al = dd <= 1e-4 ? pts[i + 4] : dd >= 9e-4 ? 0 : pts[i + 4] * (1 - (Math.sqrt(dd) - 0.01) / 0.02);
        }
        let R: number, r: number;
        if (sh.tube) {
          const v = (ly / e.y * 0.5 + 0.5) * NY;
          if (v < -0.5 || v > NY + 0.5) continue;
          const qx = lx / e.x, qz = lz / e.z;
          r = Math.sqrt(qx * qx + qz * qz);
          if (r < 1e-6) continue;
          R = tubeR(sh.R, tubeA(qx, qz), v);
        } else {
          const qx = lx / e.x, qy = ly / e.y, qz = lz / e.z;
          r = Math.sqrt(qx * qx + qy * qy + qz * qz);
          if (r < 1e-6) continue;
          R = shellR(sh.R, qx, qy, qz);
        }
        if ((R > r ? (R - r) * sh.big : (R - r) / sh.rej) + skin - al <= best) continue;
        const d = this.depth(_v.set(px, py, pz).applyQuaternion(q).add(at), skin, 1 << k, al, bit, best);
        if (d > best) { best = d; _bn.copy(_n); this.bt = pts[i + 3]; this.bhit = k; }
      }
    }
    return best;
  }

  /** How many of free()'s first rounds keep the wrist in place (set per frame by clip(); none on a live skeleton). */
  private sw = 0;
  /**
   * How much the two hands are together in the pose as authored (a clap, two hands on one racket): 1 when the
   * wrists are nearer than the two hands are wide, 0 from 6 cm farther apart. The wrists then keep their places and
   * only the elbows give way, so the hands still meet.
   */
  private tog = 0;
  private together(P: THREE.Vector3[]) {
    const a = this.data.arms, r = a.L.ball[11] + a.R.ball[11];
    this.tog = Math.max(0, Math.min(1, (r + 0.06 - P[I('handL')].distanceTo(P[I('handR')])) / 0.06));
  }

  /**
   * Free one arm: E (elbow) and T (wrist) are moved, from where they are, until no point of the arm is in a
   * shell. W, P: the pose as the clip has it (the bones' turns and places; the hand keeps its turn). The shells
   * must be placed. Returns how far the arm was pushed in all (0: nothing was touching).
   */
  private free(s: 'L' | 'R', W: THREE.Quaternion[], P: THREE.Vector3[], E: THREE.Vector3, T: THREE.Vector3, skin: number, prop: GuardProp | null, probe = false): number {
    const A = this.data.arms[s], rig = this.rig;
    const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
    const S = P[ua], Rh = W[hd];
    const l1 = rig.off[fa].length(), l2 = rig.off[hd].length();
    _u0.copy(P[fa]).sub(S); _f0.copy(P[hd]).sub(P[fa]);
    const B = A.ball;
    let moved = 0, last = Infinity, part = '', worst = 0;
    const tune = Guard.tune, rx = tune.relax;
    for (let it = 0; it < tune.rounds; it++) {
      // (pE, pT: how far the elbow and the wrist were pushed this round)
      let step = 0, pE = 0, pT = 0;
      worst = 0;
      // the upper arm
      if (A.up.length) {
        arcTo(_ru, _u0, _d.copy(E).sub(S)).multiply(W[ua]);
        const mask = this.near(_x.set(B[0], B[1], B[2]).applyQuaternion(_ru).add(S), B[3] + skin + SKIN_ARM);
        if (mask) {
          const d = this.deepest(A.up, _ru, S, skin + SKIN_ARM, mask, null);
          if (d > 1e-4 && probe) return d;
          if (d > 1e-4) { E.addScaledVector(_bn, (rx * d) / this.bt); step += d; pE += d / this.bt; if (d > worst) { worst = d; part = 'upper arm in ' + this.data.shells[this.sk[this.bhit]].name; } }
        }
      }
      // the forearm
      if (A.fa.length) {
        arcTo(_rf, _f0, _d.copy(T).sub(E)).multiply(W[fa]);
        const mask = this.near(_x.set(B[4], B[5], B[6]).applyQuaternion(_rf).add(E), B[7] + skin + SKIN_ARM);
        if (mask) {
          const d = this.deepest(A.fa, _rf, E, skin + SKIN_ARM, mask, A.home[1]);
          if (d > 1e-4 && probe) return d;
          if (d > 1e-4) {
            const st = this.bt, k = (rx * d) / (st * st + (1 - st) * (1 - st));
            // (hands that are together stay together: the forearm does not push the wrist then, the elbow gives way)
            const kt = k * st * (1 - this.tog);
            E.addScaledVector(_bn, k * (1 - st)); T.addScaledVector(_bn, kt); step += d;
            pE += k * (1 - st); pT += kt;
            if (d > worst) { worst = d; part = 'forearm in ' + this.data.shells[this.sk[this.bhit]].name; }
          }
        }
      }
      // the hand, and what it holds
      if (A.hand.length) {
        const mask = this.near(_x.set(B[8], B[9], B[10]).applyQuaternion(Rh).add(T), B[11] + skin);
        if (mask) {
          const d = this.deepest(A.hand, Rh, T, skin, mask, A.home[2]);
          if (d > 1e-4 && probe) return d;
          if (d > 1e-4) { T.addScaledVector(_bn, rx * d); step += d; pT += d; if (d > worst) { worst = d; part = 'hand in ' + this.data.shells[this.sk[this.bhit]].name; } }
        }
      }
      if (prop && prop.side === s) {
        let best = 0;
        for (const p of prop.pts) {
          const d = this.depth(_v.set(p[0], p[1], p[2]).add(A.sock).applyQuaternion(Rh).add(T), prop.r + skin, -1, 0, 0, best);
          if (d > best) { best = d; _bn.copy(_n); this.bhit = this.hit; }
        }
        if (best > 1e-4 && probe) return best;
        if (best > 1e-4) { T.addScaledVector(_bn, best); step += best; pT += best; if (best > worst) { worst = best; part = 'prop in ' + this.data.shells[this.sk[this.bhit]].name; } }
      }
      if (Guard.trace && Guard.trace.length < 400) Guard.trace.push(`${s} round ${it}: ${(step * 1000).toFixed(2)} mm, worst ${part} ${(worst * 1000).toFixed(2)} (t ${this.bt.toFixed(2)}) E ${E.x.toFixed(3)},${E.y.toFixed(3)},${E.z.toFixed(3)} T ${T.x.toFixed(3)},${T.y.toFixed(3)},${T.z.toFixed(3)} n ${_bn.x.toFixed(2)},${_bn.y.toFixed(2)},${_bn.z.toFixed(2)}`);
      if (step === 0 || probe) return moved;
      moved += step;
      // just before and at an event (a strike, a racket contact) the wrist stays where it is for the first rounds
      // (or where its own push sent it) and the elbow swings round the line from shoulder to wrist: a hand that
      // hits something keeps its place if the arm can get clear that way. Otherwise, and after those rounds, the
      // joint that was pushed keeps its place and the other one follows it
      this.reach(S, E, T, l1, l2, _u0, it < this.sw ? 1 : Math.max(this.tog, (pT + 0.1 * (pE + pT)) / (1.2 * (pE + pT))));
      // (no nearer than the round before, four rounds on: this arm cannot get out, it stays where it has got to)
      if (it >= tune.from && step > tune.slow * last) break;
      last = Math.min(last, step);
    }
    // (what is left under 2 mm is inside the margin)
    if (worst > 0.002) {
      Guard.stats.stuck++;
      Guard.stuckAt[part] = (Guard.stuckAt[part] ?? 0) + 1;
      if (worst > Guard.stats.left) Guard.stats.left = worst;
    }
    return moved;
  }

  /**
   * A clip with the arms kept out of the body (see the header of this section). `tip`: the Actor tips the head
   * up in this clip (the clip is kept clear of the tipped head too); `touch`: hands are meant to be at the face
   * (they stop at the skin, not a margin away); `prop`: a thing in a hand; `events`: the clip's event times (a
   * strike's contact, a racket's): what is left of an earlier push is gone by then, so a hand that is clear at
   * its contact is exactly where the clip has it. Returns the clip itself when no arm ever touches.
   */
  clip(src: THREE.AnimationClip, o: { tip: boolean; touch?: boolean; loop?: boolean; prop?: GuardProp | null; events?: number[] }): THREE.AnimationClip {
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
    const loop = !!o.loop && n > 2;
    // pass 1: the frames in order, each from most of the push of the one before (a looping clip is run in over
    // its last third of a second first). The pushes (elbow, wrist) are kept in the chest's frame
    const push = { L: new Float32Array(n * 6), R: new Float32Array(n * 6) };
    const active = { L: false, R: false };
    const carry = { L: new Float32Array(6), R: new Float32Array(6) };
    const E = new THREE.Vector3(), Tw = new THREE.Vector3(), inv = new THREE.Quaternion();
    const l1 = { L: rig.off[I('forearmL')].length(), R: rig.off[I('forearmR')].length() }, l2 = { L: rig.off[I('handL')].length(), R: rig.off[I('handR')].length() };
    const lead = loop ? Math.min(n - 1, 20) : 0;
    // (how much of the last push a frame may keep: less and less over the 0.15 s before an event, none at it)
    const keep = new Float32Array(n).fill(KEEP);
    const isEvent = new Uint8Array(n);
    for (const te of o.events ?? []) {
      let fe = 0;
      for (let f = 1; f < n; f++) if (Math.abs(T[f] - te) < Math.abs(T[fe] - te)) fe = f;
      isEvent[fe] = 1;
      for (let k = 0; fe - k >= 0 && T[fe] - T[fe - k] <= 0.15; k++) keep[fe - k] = Math.min(keep[fe - k], k / (k + 1));
    }
    Guard.stats.frames += n;
    for (let g = -lead; g < n; g++) {
      const f = g < 0 ? n - 1 + g : g;
      pose(f);
      this.place(W, P, o.tip);
      this.sw = keep[f] < KEEP || isEvent[f] ? Guard.tune.swing : 0;
      this.together(P);
      const tg = this.tog;
      this.tog = 0;
      inv.copy(W[chest]).invert();
      for (const s of sides) {
        const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
        const c = carry[s];
        const had = c[0] !== 0 || c[1] !== 0 || c[2] !== 0 || c[3] !== 0 || c[4] !== 0 || c[5] !== 0;
        E.copy(P[fa]); Tw.copy(P[hd]);
        if (had) {
          // (most of the last push if the arm is clear there: it is on its way back; else all of it)
          E.add(_v.set(c[0], c[1], c[2]).multiplyScalar(keep[f]).applyQuaternion(W[chest]));
          Tw.add(_v.set(c[3], c[4], c[5]).multiplyScalar(keep[f]).applyQuaternion(W[chest]));
          this.reach(P[ua], E, Tw, l1[s], l2[s], _u0.copy(P[fa]).sub(P[ua]));
          if (this.free(s, W, P, E, Tw, skin, prop, true) > 0) {
            E.copy(P[fa]).add(_v.set(c[0], c[1], c[2]).applyQuaternion(W[chest]));
            Tw.copy(P[hd]).add(_v.set(c[3], c[4], c[5]).applyQuaternion(W[chest]));
            this.reach(P[ua], E, Tw, l1[s], l2[s], _u0.copy(P[fa]).sub(P[ua]));
          }
        }
        const moved = this.free(s, W, P, E, Tw, skin, prop);
        E.sub(P[fa]); Tw.sub(P[hd]);
        // (a push that has faded to under a third of a millimetre is over)
        if (moved > 2e-4 || (had && E.lengthSq() + Tw.lengthSq() > 1e-7)) {
          E.applyQuaternion(inv).toArray(c, 0);
          Tw.applyQuaternion(inv).toArray(c, 3);
          if (g >= 0) { active[s] = true; push[s].set(c, f * 6); }
        } else c.fill(0);
      }
      // hands that are together in the pose (a clap, two hands on a racket or a book) move together: both wrists
      // take the mean of the two pushes, and from there only the elbows give way
      if (tg > 0 && sides.length === 2 && (carry.L.some((x) => x !== 0) || carry.R.some((x) => x !== 0))) {
        const cl = carry.L, cr = carry.R;
        const mx = (cl[3] + cr[3]) / 2, my = (cl[4] + cr[4]) / 2, mz = (cl[5] + cr[5]) / 2;
        this.tog = tg;
        // (a short solve: what the elbows cannot clear in 14 rounds they cannot clear at all)
        const rounds = Guard.tune.rounds;
        Guard.tune.rounds = this.sw = Math.min(14, rounds);
        for (const s of sides) {
          const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
          const c = carry[s];
          c[3] += (mx - c[3]) * tg; c[4] += (my - c[4]) * tg; c[5] += (mz - c[5]) * tg;
          E.copy(P[fa]).add(_v.set(c[0], c[1], c[2]).applyQuaternion(W[chest]));
          Tw.copy(P[hd]).add(_v.set(c[3], c[4], c[5]).applyQuaternion(W[chest]));
          this.reach(P[ua], E, Tw, l1[s], l2[s], _u0.copy(P[fa]).sub(P[ua]), 1);
          this.free(s, W, P, E, Tw, skin, prop);
          E.sub(P[fa]).applyQuaternion(inv).toArray(c, 0);
          Tw.sub(P[hd]).applyQuaternion(inv).toArray(c, 3);
          if (g >= 0) { active[s] = true; push[s].set(c, f * 6); }
        }
        Guard.tune.rounds = rounds;
        this.tog = 0;
      }
    }
    if (!active.L && !active.R) { Guard.stats.ms += performance.now() - t0; return src; }
    Guard.stats.changed++;
    // pass 2: the pushes smoothed over time (a rolling mean over SM frames either way), and from there every
    // frame pushed clear again
    const at = (f: number) => (loop ? ((f % (n - 1)) + (n - 1)) % (n - 1) : Math.max(0, Math.min(n - 1, f)));
    const fps = (n - 1) / Math.max(1e-6, T[n - 1] - T[0]);
    const SM = Math.max(1, Math.round(0.05 * fps));
    const out: Partial<Record<string, Float32Array>> = {};
    const eased = { L: new Float32Array(n * 6), R: new Float32Array(n * 6) };
    for (const s of sides) {
      if (!active[s]) continue;
      const src6 = push[s];
      for (let f = 0; f < n; f++) for (let c = 0; c < 6; c++) {
        let sum = 0;
        for (let d = -SM; d <= SM; d++) sum += src6[at(f + d) * 6 + c];
        eased[s][f * 6 + c] = sum / (2 * SM + 1);
      }
      // (at an event: the frame's own push, not its neighbours')
      for (let f = 0; f < n; f++) if (isEvent[f]) for (let c = 0; c < 6; c++) eased[s][f * 6 + c] = src6[f * 6 + c];
      for (const b of ['upper_arm', 'forearm', 'hand']) out[b + s] = new Float32Array(n * 4);
    }
    const Ru = new THREE.Quaternion(), Rf = new THREE.Quaternion(), Rh = new THREE.Quaternion(), u0 = new THREE.Vector3(), f0 = new THREE.Vector3();
    const prev: Partial<Record<string, THREE.Quaternion>> = {};
    for (let f = 0; f < n; f++) {
      pose(f);
      this.place(W, P, o.tip);
      this.sw = keep[f] < KEEP || isEvent[f] ? Guard.tune.swing : 0;
      this.together(P);
      for (const s of sides) {
        if (!active[s]) continue;
        const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s);
        const e6 = eased[s];
        E.set(e6[f * 6], e6[f * 6 + 1], e6[f * 6 + 2]).applyQuaternion(W[chest]).add(P[fa]);
        Tw.set(e6[f * 6 + 3], e6[f * 6 + 4], e6[f * 6 + 5]).applyQuaternion(W[chest]).add(P[hd]);
        this.reach(P[ua], E, Tw, l1[s], l2[s], _u0.copy(P[fa]).sub(P[ua]));
        this.free(s, W, P, E, Tw, skin, prop);
        // the bones: each swung the short way from where it pointed to where it points now; the hand's turn in
        // the body's space kept, unless that would fold the wrist past 80 degrees
        u0.copy(P[fa]).sub(P[ua]); f0.copy(P[hd]).sub(P[fa]);
        arcTo(Ru, u0, _v.copy(E).sub(P[ua])).multiply(W[ua]);
        arcTo(Rf, f0, _v.copy(Tw).sub(E)).multiply(W[fa]);
        Rh.copy(W[hd]);
        const bend0 = _v.copy(rig.off[hd]).applyQuaternion(W[fa]).angleTo(_x.copy(rig.off[hd]).applyQuaternion(Rh));
        const bend = _v.copy(rig.off[hd]).applyQuaternion(Rf).angleTo(_x), most = Math.max(1.4, bend0 + 0.1);
        if (bend > most) Rh.slerp(_q.copy(arcTo(_ru, _x, _v)).multiply(Rh), (bend - most) / bend);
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
    if (!/^(kick|walk)/.test(src.name)) this.calm(out as Record<string, Float32Array>, quats, T, loop, isEvent);
    // (a loop ends as it starts)
    if (loop) for (const vals of Object.values(out)) for (let c = 0; c < 4; c++) vals![(n - 1) * 4 + c] = vals![c];
    const times = Float32Array.from(T);
    const list = src.tracks.filter((t) => !(t.name.endsWith('.quaternion') && out[t.name.slice(0, -11)]));
    for (const [b, vals] of Object.entries(out)) list.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, vals!));
    Guard.stats.ms += performance.now() - t0;
    return new THREE.AnimationClip(src.name, src.duration, list);
  }

  /**
   * The last solve has no memory: near an edge it can change its mind from one frame to the next, and the arm snaps.
   * Where an arm bone turns more than SNAP further in a frame than the drawn clip does, the whole arm goes the way from
   * 0.1 s before to 0.1 s after evenly instead. Never across an event (a hand is where it is meant to be there). The kicks and the
   * walk do not come here: the user likes them as they are.
   */
  private calm(out: Record<string, Float32Array>, src: (Float32Array | null)[], T: ArrayLike<number>, loop: boolean, isEvent: Uint8Array) {
    const n = T.length, N = loop ? n - 1 : n;     // (a loop's last frame is its first)
    if (N < 6) return;
    const wrap = (f: number) => (loop ? ((f % N) + N) % N : f);
    const A = new THREE.Quaternion(), B = new THREE.Quaternion(), C = new THREE.Quaternion();
    const step = (v: Float32Array, f: number, g: number) => A.fromArray(v, f * 4).normalize().angleTo(B.fromArray(v, g * 4).normalize());
    const half = Math.max(2, Math.round(0.1 / Math.max(1e-3, T[1] - T[0])));
    for (const s of ['L', 'R'] as const) {
      const bones = ['upper_arm' + s, 'forearm' + s].filter((b) => out[b]);
      if (!bones.length) continue;
      const over = (f: number) => Math.max(...bones.map((b) => step(out[b], f, wrap(f + 1)) - (src[I(b)] ? step(src[I(b)]!, f, wrap(f + 1)) : 0)));
      for (let f = 0; f < (loop ? N : N - 1); f++) {
        if (over(f) < SNAP) continue;
        let a = f - half, b = f + 1 + half;
        if (!loop) { a = Math.max(0, a); b = Math.min(n - 1, b); }
        for (let k = f; k > a; k--) if (isEvent[wrap(k)]) { a = k; break; }
        for (let k = f + 1; k < b; k++) if (isEvent[wrap(k)]) { b = k; break; }
        if (b - a < 3) continue;
        for (const name of ['upper_arm' + s, 'forearm' + s, 'hand' + s]) {
          const v = out[name];
          if (!v) continue;
          A.fromArray(v, wrap(a) * 4).normalize(); B.fromArray(v, wrap(b) * 4).normalize();
          for (let k = a + 1; k < b; k++) { const x = (k - a) / (b - a); C.slerpQuaternions(A, B, x * x * (3 - 2 * x)).toArray(v, wrap(k) * 4); }
        }
      }
      // (neighbours on the same side of the sphere, for the track's own blending)
      for (const v of Object.values(out)) for (let f = 1; f < n; f++) {
        if (v[f * 4] * v[f * 4 - 4] + v[f * 4 + 1] * v[f * 4 - 3] + v[f * 4 + 2] * v[f * 4 - 2] + v[f * 4 + 3] * v[f * 4 - 1] < 0) for (let c = 0; c < 4; c++) v[f * 4 + c] *= -1;
      }
    }
  }

  /**
   * The same on a live skeleton, for the frames a baked clip cannot answer for (a cross-fade between two clips):
   * `bones` in BONES order, as the mixer has just left them (the chin tip already on the head). Arms that are in
   * the body are moved out, this frame only. Returns true if it moved one. `letGo`: the clip now playing alone is
   * one the guard leaves as drawn (CLEAN_OWN_CLIPS).
   */
  live(bones: (THREE.Object3D | null)[], W: THREE.Quaternion[], P: THREE.Vector3[], state: Float32Array, letGo = false): boolean {
    for (let i = 0; i < NB; i++) {
      const b = bones[i], p = PARENT[i];
      if (!b) { W[i].copy(p < 0 ? _q.identity() : W[p]); P[i].copy(p < 0 ? this.rig.off[i] : _v.copy(this.rig.off[i]).applyQuaternion(W[p]).add(P[p])); continue; }
      if (p < 0) { W[i].copy(b.quaternion); P[i].copy(b.position); }
      else { W[i].copy(W[p]).multiply(b.quaternion); P[i].copy(b.position).applyQuaternion(W[p]).add(P[p]); }
    }
    this.place(W, P, false);
    this.tog = 0;
    let any = false;
    const E = L_E, Tw = L_T, chest = I('chest');
    L_Q.copy(W[chest]).invert();
    for (const s of ['L', 'R'] as const) {
      const ua = I('upper_arm' + s), fa = I('forearm' + s), hd = I('hand' + s), o = s === 'L' ? 0 : 6;
      if (!bones[ua] || !bones[fa] || !bones[hd]) continue;
      E.copy(P[fa]); Tw.copy(P[hd]);
      this.sw = 0;
      // (letGo: nothing is asked for any more, the push of the frames before only eases back to nothing)
      const moved = letGo ? 0 : this.free(s, W, P, E, Tw, SKIN, null);
      // the push this frame wants (in the chest's frame), reached from the last frame's by no more than LIVE_STEP:
      // a solve with no memory can change its mind from one frame to the next, and an arm must not jump for it
      if (moved > 2e-4) { E.sub(P[fa]).applyQuaternion(L_Q); Tw.sub(P[hd]).applyQuaternion(L_Q); } else { E.set(0, 0, 0); Tw.set(0, 0, 0); }
      let left = 0;
      for (let k = 0; k < 2; k++) {
        const want = k ? Tw : E, i0 = o + k * 3;
        _x.set(want.x - state[i0], want.y - state[i0 + 1], want.z - state[i0 + 2]);
        const l = _x.length();
        if (l > LIVE_STEP) _x.multiplyScalar(LIVE_STEP / l);
        state[i0] += _x.x; state[i0 + 1] += _x.y; state[i0 + 2] += _x.z;
        left += Math.abs(state[i0]) + Math.abs(state[i0 + 1]) + Math.abs(state[i0 + 2]);
      }
      if (left < 1e-4) { for (let k = 0; k < 6; k++) state[o + k] = 0; continue; }
      any = true;
      E.set(state[o], state[o + 1], state[o + 2]).applyQuaternion(W[chest]).add(P[fa]);
      Tw.set(state[o + 3], state[o + 4], state[o + 5]).applyQuaternion(W[chest]).add(P[hd]);
      this.reach(P[ua], E, Tw, this.rig.off[fa].length(), this.rig.off[hd].length(), L_P.copy(P[fa]).sub(P[ua]));
      arcTo(L_Ru, L_P.copy(P[fa]).sub(P[ua]), _x.copy(E).sub(P[ua])).multiply(W[ua]);
      arcTo(L_Rf, L_P.copy(P[hd]).sub(P[fa]), _x.copy(Tw).sub(E)).multiply(W[fa]);
      bones[ua]!.quaternion.copy(_q.copy(W[chest]).invert().multiply(L_Ru).normalize());
      bones[fa]!.quaternion.copy(_q.copy(L_Ru).invert().multiply(L_Rf).normalize());
      bones[hd]!.quaternion.copy(_q.copy(L_Rf).invert().multiply(W[hd]).normalize());
    }
    if (any) Guard.stats.live++;
    return any;
  }
}
/** An arm bone may turn this much further in one frame than the clip was drawn (Guard.calm; about 12 degrees). */
const SNAP = 0.21;
/** The live guard moves an elbow or a wrist no more than this far from one frame to the next (m; 0.9 m/s at 60 a second). */
const LIVE_STEP = 0.015;
/** The guard is not used on a body whose upper arm is shorter than this (m). */
const GUARD_MIN_ARM = 0.07;
const L_Q = new THREE.Quaternion();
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

/**
 * Own clips that are AUTHORED CLEAN: the guard leaves them exactly as they are drawn. The guard's shapes
 * stand a margin off the skin, and beside a child's chest that margin is wider than the room a runner's arm
 * has: guarded, her run came out with both forearms held in front, or with the arms spread like wings.
 * A clip may be in this set only while `node tools/tests/noclip.mjs --only <clip>` (the real skin, not the
 * guard's shapes) is at or under its line for every body that has the clip (docs/CLIPS_HANDOFF.md, 6).
 */
export const CLEAN_OWN_CLIPS: ReadonlySet<string> = new Set(['run']);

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
              tip: info.chinUp ?? !info.lying, loop: info.loop, prop: propOfHold(info) ?? (n.endsWith('_done') ? propOfHold(this.json.clips[n.slice(0, -5)]) : null),
              touch: info.chinUp === false || info.ik?.R === 'head' || info.ik?.L === 'head',
              events: Object.values(info.events ?? {}),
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
    guardTune: (t: Partial<typeof Guard.tune>) => Object.assign(Guard.tune, t),
    guardTrace: (on: boolean) => { const t = Guard.trace; Guard.trace = on ? [] : null; return t; },
    guardStats: () => ({ ...Guard.stats, ms: Math.round(Guard.stats.ms * 10) / 10, shapesMs: Math.round(Guard.stats.shapesMs * 10) / 10, stuckAt: { ...Guard.stuckAt } }),
    /** A person's collision shapes, for looking at: every shell's middle and reach, every ball. */
    async guardInfo(model: string) {
      const asset = await loadModel(model);
      const g = asset ? guardFor(asset.scene, asset.sidecar?.height ?? 1.2, model) : null;
      if (!g) return null;
      const r = (x: number) => Math.round(x * 1e4) / 1e4;
      return {
        shells: g.data.shells.map((sh) => ({ name: sh.name, c: sh.c.toArray().map(r), e: sh.e.toArray().map(r), far: r(sh.far) })),
        arms: Object.fromEntries((['L', 'R'] as const).map((s) => [s, { up: g.data.arms[s].up.length / PT, fa: g.data.arms[s].fa.length / PT, hand: g.data.arms[s].hand.length / PT, ball: Array.from(g.data.arms[s].ball, r), sock: g.data.arms[s].sock.toArray().map(r), out: g.data.arms[s].out, allow: (['up', 'fa', 'hand'] as const).map((k) => { const a = g.data.arms[s][k]; let n = 0, mx = 0; for (let i = 0; i < a.length; i += PT) if (a[i + 4] > 0) { n++; mx = Math.max(mx, a[i + 4]); } return `${n} of ${a.length / PT} allowed, most ${(mx * 1000).toFixed(0)} mm`; }) }])),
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
