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
   */
  ik?: { R?: 'chest' | 'hips' | 'root'; L?: 'chest' | 'hips' | 'root' };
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
  return makeRig(rest, height, s ? bodyOfSkin(model) : null);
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
    for (const [s, anchor] of [['R', ikR], ['L', ikL]] as const) {
      if (!anchor) continue;
      const a = I(anchor);
      targets[s] = rel(s, anchor).multiplyScalar(scaleOf(anchor, s)).applyQuaternion(Wc[a]).add(Pc[a]);
    }
    if (ikR && ikL && ikR === ikL) {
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
          const wh = smooth(0.05, 0.3, bent);
          if (hp.lengthSq() > 1e-6) pole = hp.normalize().multiplyScalar(wh).addScaledVector(natural.clone().normalize(), 1 - wh);
        }
        const [E, Wr2] = twoBone(S, T, dst.off[fa].length(), dst.off[hd].length(), pole, natural);
        const dirU = E.clone().sub(S).applyQuaternion(tmpQ.copy(Wch).invert());
        if (info.roll) {
          // the baked turns, carried to this arm's rest directions (as for an arm without IK), then each
          // bone swung the short way from where that points it to where the IK wants it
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
      const rig = rigOfModel(model, height);
      if (!rig) return null;
      if (!done) { done = new Map(); this.cache.set(key, done); }
      for (const n of missing) done.set(n, retarget(this.src.get(n)!, this.json.clips[n], this.ref, rig));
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
      const rig = rigOfModel(model, height);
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
        const rig = rigOfModel(model, height);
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
