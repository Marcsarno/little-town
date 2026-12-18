// The anatomy audit: does every pack clip look like a human child (or grown-up) doing it, on every character
// that plays it, measured on the poses the GAME shows (the clip pack after src/game/clip-pack.ts has fitted it
// to that character, played through Actor: the same code path as every place)? Exit code 1 on any violation.
//
//   npx vite build --outDir <dir> --emptyOutDir && node tools/optimize-models.mjs --dir <dir>/models
//   node tools/tests/anatomy.mjs --dist <dir> [--shots <dir>] [--only clip,clip] [--people a,b] [--all]
//        [--json out.json] [--dump <dir>] [--from <dir>] [--table] [--verbose]
//
// How: the page is opened with ?audit=1 (clip-pack.ts then offers window.__pack). For each character the test
// makes a real Actor, adds the pack clips, and for every clip steps through the WHOLE clip at 30 frames a
// second (Actor.play + Actor.update, so the chin-up tip and everything else the game adds is in). It reads
// every bone's world matrix and skins a sample of the model's vertices, then checks, frame by frame:
//
//   knee_back   a knee bent the wrong way: flexion signed about the knee's hinge (the hinge is the pelvis'
//               side axis carried along the thigh); more than 8 degrees past straight fails
//   knee_max    a knee folded past 155 degrees
//   elbow_back  an elbow bent the wrong way (the forearm folds toward the back of the upper arm: the shoulder
//               would have to twist past human range), arms below shoulder height only
//   elbow_max   an elbow folded past 155 degrees
//   knee_foot   the knee points more than 50 degrees away from where the foot points (twist in the shin)
//   ankle       the foot folded up toward the shin further than an ankle goes: the shin-to-foot angle (90 = standing)
//               under 68 with a straight knee, down to 52 with the knee bent 90 or more (a flat foot far behind a
//               straight leg is the "hind leg" look), or rolled over sideways more than 40 degrees
//   hip_twist   the thigh twisted in the hip past 60 degrees (in or out)
//   hip_range   the thigh outside the hip's cone: 135 forward, 35 back, 70 out, 40 in (degrees; +5 allowed)
//   shoulder    the upper arm pointing straight back (inside a 35 degree cone behind the shoulder)
//   spine       hips to chest: more than 80 forward, 40 back, 45 sideways, 55 of twist
//   neck        chest to head (as shown, with the chin-up tip): more than 65 forward, 75 back, 50 sideways, 85 twist
//   bone_len    a bone changing length (more than 1%: a scale track or a broken fit)
//   sink        any part of the body more than 1.5 cm under the mat (scaled by height)
//   float       nothing on the mat (lowest point above 2.5 cm) in a clip that does not jump or sit on a seat; or
//               a shoe the reference person has on the mat hangs above it on this person (in a clip that says
//               where its feet are planted, json `plant`: only inside those spans; outside them a foot is
//               leaving the mat or landing, and a shorter foot leaves a frame sooner); or a part the clip
//               says is planted (json `plant`) is off the mat
//   slide       a shoe on the mat skating (its stillest sole point travels more than 3 cm while it is down;
//               travelling loops are measured against their own ground speed); a planted part (json `plant`)
//               drifting more than 2.5 cm (a foot the clip says turns on the spot, json `pivot`, may turn and
//               rise on its toes: then one point of it has to stay put on the mat within 2.5 cm, and that
//               replaces the summed path of the stillest sole point for that foot in that span)
//   self_hit    a hand, forearm, shin or foot inside the head, ribcage or pelvis by more than 2.5 cm (not a shin
//               or foot against the seat while that knee is folded past 120: sitting on the heels is soft contact)
//   pair_hit    pair clips, both people placed as the gym places them: one body inside the other's head,
//               ribcage or pelvis by more than 3 cm
//   touch       pair clips: a hand the clip says holds the partner (json `touch`) is more than 4 cm from it
//   pop         a joint that jumps: more than 50 degrees in one frame, or a one-frame spike (over 18 degrees and
//               2.5 times its neighbours); the root jumping
//   loop        a looping clip whose last pose is not its first (4 degrees / 1 cm)
//
// Lengths scale with the character's height over 1.2 m. Angles do not.
// Characters: every model that plays the clip in the game (USAGE below, from the places' own lists); --all
// runs every clip on every person model.
// --shots: a picture of the worst frame of every failing clip (front and side).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, launch, openGame, realErrors, serveDist } from '../lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const flag = (k) => args.includes(k);
const dist = opt('--dist', null);
const shots = opt('--shots', null);
const onlyClips = opt('--only', null)?.split(',') ?? null;
const onlyPeople = opt('--people', null)?.split(',') ?? null;
const dumpDir = opt('--dump', null);
const fromDir = opt('--from', null);
const jsonOut = opt('--json', null);
const verbose = flag('--verbose');
if (shots) fs.mkdirSync(shots, { recursive: true });
if (dumpDir) fs.mkdirSync(dumpDir, { recursive: true });

// ------------------------------------------------------------------ who plays what (from the places' own lists)
// (the last line of each: clips of the pack before the bag: only there when that older build is audited)
const DOJO_SOLO = ['bow', 'seiza', 'jj_stance', 'breakfall_back', 'shrimp', 'bridge'];
const STRIKES = ['guard', 'jab', 'cross', 'hook', 'kick_round', 'kick_front'];
const DOJO_OLD = ['technical_standup', 'jj_grip_pull_a', 'jj_grip_pull_b', 'jj_sweep_a', 'jj_sweep_b', 'jj_escape_a', 'jj_escape_b'];
const DOJO = [...DOJO_SOLO, 'roll_forward', ...STRIKES, 'block_high', 'block_body', 'oops', 'clap', 'high_five', 'hug', 'talk', 'nod',
  ...DOJO_OLD];
const TENNIS = ['tennis_ready', 'tennis_shuffle', 'tennis_forehand', 'tennis_backhand', 'tennis_serve', 'tennis_volley', 'clap', 'high_five', 'talk', 'throw', 'nod', 'jump'];
const SCHOOL_KID = ['hand_up', 'read_sit', 'clap', 'jump', 'high_five', 'tag_run', 'swing_sit', 'slide_sit', 'kick_ball', 'catch', 'nod'];
// quests 11 to 20 (docs/QUESTS.md, "The next ten quests"): who does which of their moves in the story
const Q_FAMILY = ['shield_face', 'look_up', 'eat_sit', 'pose_photo'];                    // everyone in the room, at the table, in the photo
const Q_SNACK = ['shush', 'sit_floor', 'eat_spoon_sit'];                                  // the midnight snack: her and the grown-ups
const Q_HERS = ['drip_wet', 'flip_pan', 'poke_up', 'point', 'yawn', 'hold_up', 'kite_hold', 'shake_tree', 'duck_cover', 'push', 'squeeze_hug',
  'nervous', 'deep_breath', 'present_show', 'freeze_step', 'sneeze'];
const Q_TASKS = ['scrub_pet', 'rinse_pet', 'pour_bag'];                                 // her three task moves (the dog's bath, the food bag)
const LOW = ['hug_low', 'high_five_low'];                                                // a grown-up's hug and high five for a child of her height
// the iPad and the match against Gregory (docs/IPAD_AND_MATCH.md): her three iPad moves and her high five with a shorter child;
// Gregory's own moves between points
const IPAD = ['ipad_out', 'ipad_hold', 'ipad_away'];
const GREGORY = ['hyper_idle', 'fist_pump', 'flop', 'flop_up', 'zoomies'];
const USAGE = {
  // the gym (src/places/dojo/people.ts PACK): the coach shows every warm-up move but the forward roll (Leo
  // shows that one), shows the strikes, and has the noodle
  arianna_gi: [...DOJO, 'belt_receive', ...IPAD],
  maya_gi: DOJO, leo_gi: DOJO, zoe_gi: DOJO, sam_gi: DOJO,
  coach_dojo: [...DOJO_SOLO, ...STRIKES, 'noodle_swing', 'call_combo', 'clap', 'high_five', 'hug', 'talk', 'nod', ...DOJO_OLD, 'belt_tie', 'hold_board', 'high_five_low'],
  // home (src/game/family.ts), tennis, school, the park (park-data.ts), and the gym's family bench
  arianna: [...new Set(['hug', 'high_five', 'clap', ...TENNIS, ...SCHOOL_KID, 'throw', 'catch', 'kneel_pet', 'jump', 'tag_run', ...Q_FAMILY, ...Q_SNACK, ...Q_HERS, ...Q_TASKS, ...IPAD, 'high_five_down'])],
  mom: ['stir', 'hug', 'clap', 'talk', ...Q_FAMILY, ...Q_SNACK, ...LOW],
  dad: ['read_sit', 'hand_up', 'high_five', 'clap', 'hug', 'talk', ...Q_FAMILY, ...Q_SNACK, 'drip_wet', ...LOW],
  lilah: ['clap', 'jump', 'hand_up', 'hug', 'talk', ...Q_FAMILY, 'yawn', 'hold_up', 'sneeze'],
  djadju: ['talk', 'nod', 'hug', 'clap', ...Q_FAMILY, ...Q_SNACK, ...LOW],
  babcia: ['talk', 'nod', 'hug', 'clap', ...Q_FAMILY, ...Q_SNACK, ...LOW],
  coach_tennis: [...TENNIS, 'duck_cover', 'high_five_low'],
  classmate_maya: SCHOOL_KID, classmate_jo: SCHOOL_KID,
  teacher: ['talk', 'nod', 'clap'],
  clerk: ['talk', 'nod', 'clap', 'push'],
  harper: ['tag_run', 'jump', 'clap', 'high_five'],
  gregory: [...TENNIS, ...GREGORY],
  kayla: ['talk', 'nod', 'clap', 'hand_up'],
  chris: ['talk', 'nod', 'throw', 'catch', 'clap'],
};
/** Clips no place plays yet are still audited, on these three sizes. */
const SPARE = ['arianna', 'dad', 'lilah'];
const ALL_PEOPLE = Object.keys(USAGE);
/** Who did a pair clip with whom in the gym: [a's model, b's model]. (The pack has no pair clips any more: this
 *  and the pair checks below only run when the build before the bag is audited, for the before table.) */
const PAIRS = [['arianna_gi', 'maya_gi'], ['maya_gi', 'arianna_gi'], ['coach_dojo', 'leo_gi']];
const BELT_PAIR = ['coach_dojo', 'arianna_gi'];
/** The gym kneels the coach this much further away than the clip's fit (src/places/dojo/scene.ts TIE_WIDEN). */
const TIE_WIDEN = 0.12;
/** Clips with a hop, a jump or a flight phase: no "something is always on the mat" rule. */
const AIR = new Set(['jump', 'jump_rope', 'tag_run', 'run', 'zz_run', 'walk', 'zz_walk', 'carry', 'carry_far', 'tennis_ready', 'tennis_serve', 'catch',
  'hyper_idle', 'fist_pump', 'flop_up', 'zoomies']);      // (Gregory's: bounces, a jump, the hop up from the flop, four hops round)
const REF = 'arianna';

const FPS = 30;
const deg = (r) => (r * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;

// ------------------------------------------------------------------ small vector maths (arrays of 3; matrices column-major 16)
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const perp = (v, n) => sub(v, mul(n, dot(v, n)));
const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b)))));
/** Signed angle from a to b about axis n (all taken perpendicular to n). */
const angAbout = (a, b, n) => { const x = perp(a, n), y = perp(b, n); return Math.atan2(dot(cross(x, y), n), dot(x, y)); };
const mpos = (m, o = 0) => [m[o + 12], m[o + 13], m[o + 14]];
/** Rotate v by the matrix's 3x3 (bones have no scale except the eyes). */
const mrot = (m, o, v) => [m[o] * v[0] + m[o + 4] * v[1] + m[o + 8] * v[2], m[o + 1] * v[0] + m[o + 5] * v[1] + m[o + 9] * v[2], m[o + 2] * v[0] + m[o + 6] * v[1] + m[o + 10] * v[2]];
const mrotT = (m, o, v) => [m[o] * v[0] + m[o + 1] * v[1] + m[o + 2] * v[2], m[o + 4] * v[0] + m[o + 5] * v[1] + m[o + 6] * v[2], m[o + 8] * v[0] + m[o + 9] * v[1] + m[o + 10] * v[2]];
const mpoint = (m, o, v) => add(mrot(m, o, v), mpos(m, o));
/** Rodrigues: rotate v by the shortest arc that takes unit a to unit b. */
function arcRot(a, b, v) {
  const c = dot(a, b);
  if (c > 0.999999) return v.slice();
  let ax = cross(a, b);
  if (c < -0.999999) { ax = norm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])); return sub(mul(ax, 2 * dot(ax, v)), v); }
  const s = len(ax);
  ax = mul(ax, 1 / s);
  return add(add(mul(v, c), mul(cross(ax, v), s)), mul(ax, dot(ax, v) * (1 - c)));
}
/** Angle of the rotation between two 3x3s inside 4x4 matrices (a at oa, b at ob). */
function rotAngle(a, oa, b, ob) {
  let tr = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) tr += a[oa + i * 4 + j] * b[ob + i * 4 + j];
  return Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
}
function mmul(a, oa, b, ob, out, oo) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[oo + c * 4 + r] = a[oa + r] * b[ob + c * 4] + a[oa + 4 + r] * b[ob + c * 4 + 1] + a[oa + 8 + r] * b[ob + c * 4 + 2] + a[oa + 12 + r] * b[ob + c * 4 + 3];
  }
}

// ------------------------------------------------------------------ sampling (in the page)
/** Runs in the page: one character's rig, vertex sample and every clip's bone matrices at 30 fps. */
async function pageSample([model, clips, fps]) {
  const P = window.__pack, T = P.THREE;
  window.__aud ??= {};
  let a = window.__aud[model];
  if (!a) {
    a = await P.actor(model);
    if (!a) return null;
    window.__aud[model] = a;
  }
  a.object.position.set(0, 0, 0);
  a.yaw = 0;
  const meshes = [];
  a.model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  // the skeleton (all skinned meshes of a person share it)
  const sk = meshes[0].skeleton;
  const bones = sk.bones.map((b) => b.name);
  a.play('idle', 1, 0); a.update(0); a.object.updateMatrixWorld(true);
  const b64 = (f32) => { const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const inv = new Float32Array(bones.length * 16);
  sk.boneInverses.forEach((m, i) => inv.set(m.elements, i * 16));
  // a sample of the vertices: bind position (bind matrix applied), four bones, four weights
  const vp = [], vi = [], vw = [];
  const v = new T.Vector3();
  for (const m of meshes) {
    if (m.skeleton !== sk && m.skeleton.bones.length !== sk.bones.length) continue;
    const pos = m.geometry.getAttribute('position'), si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
    const remap = m.skeleton.bones.map((b) => bones.indexOf(b.name));
    const small = new Set(['handL', 'handR', 'footL', 'footR'].map((n) => bones.indexOf(n)));
    for (let i = 0; i < pos.count; i++) {
      let best = 0, bw = -1, sum = 0;
      for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); sum += w; if (w > bw) { bw = w; best = remap[si.getComponent(i, c)]; } }
      if (i % (small.has(best) ? 3 : 7) !== 0 || sum <= 0) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      vp.push(v.x, v.y, v.z);
      for (let c = 0; c < 4; c++) { vi.push(remap[si.getComponent(i, c)]); vw.push(sw.getComponent(i, c) / sum); }
    }
  }
  const out = { model, height: a.sidecar.height ?? 1.2, bones, inv: b64(inv), vp: b64(new Float32Array(vp)), vi, vw: b64(new Float32Array(vw)), clips: {} };
  const list = clips ?? Object.keys((await P.load()).json.clips);
  for (const name of list) {
    // a pack clip, or one of the person's own (walk, run): its length and ground speed are in the person's json
    const own = !P.info(name) && a.sidecar.clips?.[name]?.length ? a.sidecar.clips[name] : null;
    const info = P.info(name) ?? own;
    if (!info || !a.has(name)) continue;
    const dur = info.length;
    const n = Math.round(dur * fps);
    const data = new Float32Array((n + 1) * bones.length * 16);
    for (let f = 0; f <= n; f++) {
      // (never exactly 0: cut to a clip whose first pose has the head exactly as the model was bound, the
      // mixer writes nothing to the head and the Actor's chin-up code leaves the last clip's head there for
      // that one sample; the game always fades and steps a real frame, so it never shows that)
      const t = Math.min(Math.max(f / fps, 1e-4), dur - 1e-4);
      a.play(name === 'idle' ? 'walk' : 'idle', 1, 0);
      a.play(name, 1, 0);
      a.update(t);
      a.object.updateMatrixWorld(true);
      sk.bones.forEach((b, i) => data.set(b.matrixWorld.elements, (f * bones.length + i) * 16));
    }
    const fit = P.fit(a, name);
    out.clips[name] = { n, dur, own: own ? { speed: own.speed, length: own.length } : null, data: b64(data), fit: fit ? { k: fit.k, offset: fit.offset?.toArray() ?? null, travel: fit.travel?.toArray() ?? null, endYaw: fit.endYaw } : null };
  }
  a.play('idle', 1, 0);
  return out;
}

const unb64 = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4).slice(); };

function decode(raw) {
  const c = { model: raw.model, height: raw.height, bones: raw.bones, inv: unb64(raw.inv), vp: unb64(raw.vp), vi: Int16Array.from(raw.vi), vw: unb64(raw.vw), clips: {} };
  for (const [k, v] of Object.entries(raw.clips)) c.clips[k] = { n: v.n, dur: v.dur, own: v.own ?? null, data: unb64(v.data), fit: v.fit };
  return prepare(c);
}

// ------------------------------------------------------------------ the character: rest pose, body volumes
const PART = {
  head: ['head', 'eyeL', 'eyeR'], ribs: ['chest', 'spine', 'neck'], pelvis: ['hips'],
  handL: ['handL'], handR: ['handR'], forearmL: ['forearmL'], forearmR: ['forearmR'], upperL: ['upper_armL'], upperR: ['upper_armR'],
  footL: ['footL'], footR: ['footR'], shinL: ['shinL'], shinR: ['shinR'], thighL: ['thighL'], thighR: ['thighR'],
  hair: ['hair1', 'hair2'],
};
const VOLUME_BONE = { head: 'head', ribs: 'chest', pelvis: 'hips' };
const PROBES = ['handL', 'handR', 'forearmL', 'forearmR', 'footL', 'footR', 'shinL', 'shinR'];

function prepare(c) {
  const nb = c.bones.length;
  c.B = Object.fromEntries(c.bones.map((b, i) => [b, i]));
  c.s = c.height / 1.2;
  // rest joints from the inverse bind matrices (rest rotations are the identity)
  c.rest = c.bones.map((_, i) => { const m = c.inv, o = i * 16; return [-m[o + 12], -m[o + 13], -m[o + 14]]; });
  c.nv = c.vp.length / 3;
  // each sampled vertex's main bone and body part
  const partOf = {};
  for (const [p, bs] of Object.entries(PART)) for (const b of bs) partOf[b] = p;
  c.vpart = new Array(c.nv);
  c.vmain = new Float32Array(c.nv);
  for (let i = 0; i < c.nv; i++) {
    const acc = {};
    for (let k = 0; k < 4; k++) { const b = c.bones[c.vi[i * 4 + k]]; const p = partOf[b] ?? 'other'; acc[p] = (acc[p] ?? 0) + c.vw[i * 4 + k]; }
    let best = 'other', bw = 0;
    for (const [p, w] of Object.entries(acc)) if (w > bw) { bw = w; best = p; }
    c.vpart[i] = best;
    c.vmain[i] = bw;
  }
  c.idx = {};
  for (const p of Object.keys(PART)) c.idx[p] = [];
  for (let i = 0; i < c.nv; i++) if (c.idx[c.vpart[i]] && c.vmain[i] >= 0.6) c.idx[c.vpart[i]].push(i);
  // head, ribcage and pelvis as ellipsoids in their bone's frame (3rd..97th percentile of their vertices)
  c.vol = {};
  for (const [p, bone] of Object.entries(VOLUME_BONE)) {
    const ids = c.idx[p];
    if (ids.length < 20) continue;
    const o = c.rest[c.B[bone]];
    const lo = [], hi = [];
    for (let ax = 0; ax < 3; ax++) {
      const xs = ids.map((i) => c.vp[i * 3 + ax] - o[ax]).sort((x, y) => x - y);
      lo.push(xs[Math.floor(xs.length * 0.03)]);
      hi.push(xs[Math.ceil(xs.length * 0.97) - 1]);
    }
    c.vol[p] = { bone: c.B[bone], c: lo.map((l, i) => (l + hi[i]) / 2), r: lo.map((l, i) => ((hi[i] - l) / 2) * 0.9) };
  }
  // how deep each probe vertex already sits in a volume at rest (sleeves against the ribs): not counted
  const restM = new Float32Array(nb * 16);
  c.rest.forEach((p, i) => { restM.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p[0], p[1], p[2], 1], i * 16); });
  c.restDepth = {};
  const sv = skin(c, restM, 0);
  for (const vn of Object.keys(c.vol)) {
    const d = new Float32Array(c.nv);
    for (let i = 0; i < c.nv; i++) d[i] = depthIn(c.vol[vn], restM, 0, [sv[i * 3], sv[i * 3 + 1], sv[i * 3 + 2]]);
    c.restDepth[vn] = d;
  }
  c.L = c.rest[c.B.thighL][1] - c.rest[c.B.footL][1];
  return c;
}

/** Skinned positions of the vertex sample for the frame whose bone matrices start at `off`. */
function skin(c, M, off, out = new Float32Array(c.nv * 3)) {
  const nb = c.bones.length;
  const S = skin.tmp?.length === nb * 16 ? skin.tmp : (skin.tmp = new Float32Array(nb * 16));
  for (let b = 0; b < nb; b++) mmul(M, off + b * 16, c.inv, b * 16, S, b * 16);
  for (let i = 0; i < c.nv; i++) {
    const x = c.vp[i * 3], y = c.vp[i * 3 + 1], z = c.vp[i * 3 + 2];
    let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < 4; k++) {
      const w = c.vw[i * 4 + k];
      if (w <= 0) continue;
      const o = c.vi[i * 4 + k] * 16;
      ox += w * (S[o] * x + S[o + 4] * y + S[o + 8] * z + S[o + 12]);
      oy += w * (S[o + 1] * x + S[o + 5] * y + S[o + 9] * z + S[o + 13]);
      oz += w * (S[o + 2] * x + S[o + 6] * y + S[o + 10] * z + S[o + 14]);
    }
    out[i * 3] = ox; out[i * 3 + 1] = oy; out[i * 3 + 2] = oz;
  }
  return out;
}

/** How deep (metres, 0 = outside) a world point is inside a volume that rides its bone. */
function depthIn(vol, M, off, p) {
  const o = off + vol.bone * 16;
  const l = sub(mrotT(M, o, sub(p, mpos(M, o))), vol.c);
  const q = Math.hypot(l[0] / vol.r[0], l[1] / vol.r[1], l[2] / vol.r[2]);
  if (q >= 1) return 0;
  const d = len(l);
  return q < 1e-6 ? Math.min(...vol.r) : (d / q) * (1 - q);
}

// ------------------------------------------------------------------ the checks, one clip on one character
const KNEE = { L: 0, R: 0 };   // this frame's knee bends (set in the leg checks, read by self_hit)
const LIMIT = {
  kneeBack: 8, kneeMax: 155, ankleMin: 68, ankleBent: 52, ankleRoll: 40, elbowMax: 155, kneeFoot: 50, hipTwist: 60, shoulderTwistIn: 125, shoulderTwistOut: 105,
  hip: { fwd: 135, out: 70, back: 35, in: 40, slack: 5 }, shoulderBackCone: 35,
  spine: { fwd: 80, back: 40, side: 45, twist: 55 }, neck: { fwd: 65, back: 75, side: 50, twist: 85 },
  boneLen: 0.01, sink: 0.015, float: 0.025, footDown: 0.015, slide: 0.03, plantDrift: 0.025, plantLift: 0.02,
  selfHit: 0.025, pairHit: 0.03, touch: 0.04, pop: 50, popSpike: 18, loopDeg: 4, loopPos: 0.01,
};

/** Swing (how far and which way the up axis tips) and twist of rotation child-in-parent. */
function swingTwist(M, op, oc) {
  // child's up and forward in the parent's frame
  const up = mrotT(M, op, mrot(M, oc, [0, 1, 0]));
  const fw = mrotT(M, op, mrot(M, oc, [0, 0, 1]));
  const swing = Math.acos(Math.max(-1, Math.min(1, up[1])));
  const az = Math.atan2(up[0], up[2]);          // 0 = tipped forward, +-pi = back, +-pi/2 = sideways
  const f0 = arcRot(norm(up), [0, 1, 0], fw);   // undo the swing: what is left is a turn about the up axis
  const twist = Math.atan2(f0[0], f0[2]);
  return { swing: deg(swing), fwd: deg(swing) * Math.cos(az), side: deg(swing) * Math.sin(az), twist: deg(twist) };
}

function analyse(c, name, info, ref) {
  const clip = c.clips[name];
  const nb = c.bones.length, B = c.B, M = clip.data, n = clip.n, s = c.s;
  const V = [];   // violations: { check, t, v, what }
  const worst = {};
  const hit = (check, f, v, what) => {
    const w = worst[check + '|' + what];
    if (!w || Math.abs(v) > Math.abs(w.v)) worst[check + '|' + what] = { check, t: +(f / FPS).toFixed(2), f, v: +v.toFixed(1), what, frames: (w?.frames ?? 0) + 1 };
    else w.frames++;
  };
  const off = (f, b) => (f * nb + B[b]) * 16;
  const P = (f, b) => mpos(M, off(f, b));
  const lying = !!info.lying, seated = info.seat !== undefined, air = AIR.has(name);
  const restDir = (a, b) => norm(sub(c.rest[B[b]], c.rest[B[a]]));
  const lows = [];
  const sv = new Float32Array(c.nv * 3);
  const footLow = { L: [], R: [] };
  const ankLog = {};   // --verbose: the ankle angle frame by frame (and the limit where it is under it)
  const footPts = { L: [], R: [] };
  const partLow = {};
  let prevSv = null;

  for (let f = 0; f <= n; f++) {
    const oh = off(f, 'hips'), och = off(f, 'chest');
    // ---- legs
    for (const S of ['L', 'R']) {
      const H = P(f, 'thigh' + S), K = P(f, 'shin' + S), A = P(f, 'foot' + S);
      const d1 = norm(sub(K, H)), d2 = norm(sub(A, K));
      const flex = deg(ang(d1, d2));
      KNEE[S] = flex;
      const t0 = mrot(M, oh, restDir('thigh' + S, 'shin' + S));
      const left = mrot(M, oh, [1, 0, 0]), fwd = mrot(M, oh, [0, 0, 1]);
      // the knee's axis with no twist in the hip: the pelvis' side-to-side axis, taken across the thigh
      // (steady wherever the thigh points, except straight out sideways)
      let refLeft = perp(left, d1);
      refLeft = len(refLeft) > 0.2 ? norm(refLeft) : norm(perp(arcRot(t0, d1, left), d1));
      const refFwd = norm(cross(d1, refLeft));
      void fwd;
      let hinge = null;
      if (flex > LIMIT.kneeBack) {
        hinge = norm(cross(d1, d2));
        const tw = deg(angAbout(refLeft, hinge, d1));
        if (Math.abs(tw) > 90) hit('knee_back', f, -flex, 'knee' + S);
        else if (flex > 20 && Math.abs(tw) > LIMIT.hipTwist) hit('hip_twist', f, tw, 'hip' + S);
      }
      if (flex > LIMIT.kneeMax) hit('knee_max', f, flex, 'knee' + S);
      // the foot against the knee: both taken across the shin
      const toe = mrot(M, off(f, 'foot' + S), [0, 0, 1]);
      const tp = perp(toe, d2);
      if (len(tp) > 0.4) {
        const front = hinge && flex > 15 ? norm(cross(d2, hinge)) : norm(perp(refFwd, d2));
        const a = deg(ang(tp, front));
        if (a > LIMIT.kneeFoot + (flex > 15 ? 0 : 15)) hit('knee_foot', f, a, 'foot' + S);
      }
      // the hip's cone, in the pelvis' frame (x = out to this side)
      const dl = mrotT(M, oh, d1);
      const out = S === 'L' ? dl[0] : -dl[0];
      const alpha = deg(Math.acos(Math.max(-1, Math.min(1, -dl[1]))));
      const az = Math.atan2(out, dl[2]);
      const h = LIMIT.hip, cz = Math.cos(az), sz = Math.sin(az);
      const lim = Math.sqrt((cz > 0 ? h.fwd : h.back) ** 2 * cz * cz + (sz > 0 ? h.out : h.in) ** 2 * sz * sz);
      if (alpha > lim + h.slack) hit('hip_range', f, alpha, `hip${S} too far ${cz > 0.5 ? 'forward' : cz < -0.5 ? 'back' : sz > 0 ? 'out' : 'in'} (limit there ${lim.toFixed(0)})`.replace(/\(limit there \d+\)/, cz > 0.5 ? '(limit 135)' : cz < -0.5 ? '(limit 35)' : sz > 0 ? '(limit 70)' : '(limit 40)'));
      // the ankle: the shin against the foot (90 = standing); a bent knee frees the calf, so the limit eases with it
      const ank = deg(ang(mul(d2, -1), toe));
      // (the calf muscle that stops a straight-legged ankle crosses the knee: it is slack by about 40 degrees of knee bend)
      const ankMin = LIMIT.ankleMin - (LIMIT.ankleMin - LIMIT.ankleBent) * Math.min(1, flex / 40);
      (ankLog[S] ??= []).push(`${ank.toFixed(0)}${ank < ankMin ? '<' + ankMin.toFixed(0) : ''}`);
      if (ank < ankMin) hit('ankle', f, ank, `ankle${S} folded up (shin to foot, 90 = standing; limit 68 straight-legged to 52 knee bent)`);
      const roll = 90 - deg(ang(mrot(M, off(f, 'foot' + S), [1, 0, 0]), d2));
      if (Math.abs(roll) > LIMIT.ankleRoll) hit('ankle', f, roll, `ankle${S} rolled over sideways`);
    }
    // ---- arms
    for (const S of ['L', 'R']) {
      const Sh = P(f, 'upper_arm' + S), E = P(f, 'forearm' + S), W = P(f, 'hand' + S);
      const d1 = norm(sub(E, Sh)), d2 = norm(sub(W, E));
      const flex = deg(ang(d1, d2));
      if (flex > LIMIT.elbowMax) hit('elbow_max', f, flex, 'elbow' + S);
      const outw = mrot(M, och, [S === 'L' ? 1 : -1, 0, 0]), fwd = mrot(M, och, [0, 0, 1]), up = mrot(M, och, [0, 1, 0]);
      if (flex > 20 && dot(d1, up) < 0.7) {
        const refBend = norm(perp(arcRot(outw, d1, fwd), d1));
        let tw = deg(angAbout(refBend, d2, d1));
        if (S === 'R') tw = -tw;       // + = turned in (toward the body), - = turned out
        if (tw > LIMIT.shoulderTwistIn || tw < -LIMIT.shoulderTwistOut) hit('elbow_back', f, tw, 'elbow' + S);
      }
      const back = deg(ang(d1, mul(fwd, -1)));
      if (back < LIMIT.shoulderBackCone) hit('shoulder', f, back, 'arm' + S + ' points straight back');
    }
    // ---- trunk and neck
    const sp = swingTwist(M, oh, och), lim = LIMIT.spine;
    if (sp.fwd > lim.fwd) hit('spine', f, sp.fwd, 'folded forward');
    if (sp.fwd < -lim.back) hit('spine', f, sp.fwd, 'bent back');
    if (Math.abs(sp.side) > lim.side) hit('spine', f, sp.side, 'bent sideways');
    if (Math.abs(sp.twist) > lim.twist) hit('spine', f, sp.twist, 'twisted');
    const nk = swingTwist(M, och, off(f, 'head')), ln = LIMIT.neck;
    if (nk.fwd > ln.fwd) hit('neck', f, nk.fwd, 'chin through the chest');
    if (nk.fwd < -ln.back) hit('neck', f, nk.fwd, 'head thrown back');
    if (Math.abs(nk.side) > ln.side) hit('neck', f, nk.side, 'head on the shoulder');
    if (Math.abs(nk.twist) > ln.twist) hit('neck', f, nk.twist, 'head turned round');
    // ---- bone lengths
    for (let b = 0; b < nb; b++) {
      const bn = c.bones[b];
      if (bn.startsWith('eye') || bn === 'root') continue;
      const par = PARENTS[bn];
      if (!par || B[par] === undefined) continue;
      const l0 = len(sub(c.rest[b], c.rest[B[par]]));
      const l = len(sub(mpos(M, (f * nb + b) * 16), P(f, par)));
      if (l0 > 0.01 && Math.abs(l - l0) / l0 > LIMIT.boneLen) hit('bone_len', f, ((l - l0) / l0) * 100, bn);
    }
    // ---- the skin: the mat, the body's own volumes
    skin(c, M, f * nb * 16, sv);
    let low = Infinity, lowPart = '';
    const pl = {};
    for (let i = 0; i < c.nv; i++) {
      const y = sv[i * 3 + 1], p = c.vpart[i];
      if (p === 'hair') continue;
      if (y < low) { low = y; lowPart = p; }
      if (pl[p] === undefined || y < pl[p]) pl[p] = y;
    }
    lows.push(low);
    for (const p of Object.keys(pl)) (partLow[p] ??= []).push(pl[p]);
    if (low < -LIMIT.sink * s) hit('sink', f, low * 100, lowPart + ' under the mat (cm)');
    if (!air && !seated && low > LIMIT.float * s) hit('float', f, low * 100, 'nothing on the mat (cm)');
    for (const S of ['L', 'R']) {
      const ids = c.idx['foot' + S];
      let fl = Infinity;
      for (const i of ids) fl = Math.min(fl, sv[i * 3 + 1]);
      footLow[S].push(fl);
    }
    for (const vn of Object.keys(c.vol)) {
      for (const pr of PROBES) {
        // sitting on the heels: calf against thigh, heel against seat is soft contact, not a limb through the body
        if (vn === 'pelvis' && /^(shin|foot)/.test(pr) && KNEE[pr.slice(-1)] > 110) continue;
        let worstD = 0;
        for (const i of c.idx[pr]) {
          const d = depthIn(c.vol[vn], M, f * nb * 16, [sv[i * 3], sv[i * 3 + 1], sv[i * 3 + 2]]) - c.restDepth[vn][i];
          if (d > worstD) worstD = d;
        }
        // (a shin against the seat: the gi's skirt and the soft seat give more than ribs or a head do)
        const soft = vn === 'pelvis' && /^(shin|foot)/.test(pr) ? 1.6 : 1;
        if (worstD > LIMIT.selfHit * s * soft) hit('self_hit', f, (worstD / s) * 100, `${pr} in ${vn} (cm)`);
      }
    }
    // ---- sliding shoes (standing clips): the stillest sole point of a shoe that is down in both frames
    if (prevSv) {
      for (const S of ['L', 'R']) {
        const ids = c.idx['foot' + S];
        const a = footLow[S][f - 1], b = footLow[S][f];
        let best = null;
        // (a foot the clip says turns on the spot is checked as a pivot below: one point of it must stay put.
        // The path of the stillest sole point from frame to frame would add up the turn itself.)
        const turning = (info.pivot?.[S] ?? []).some(([t0, t1]) => f - 1 >= Math.ceil(t0 * FPS) - 1 && f <= Math.floor(t1 * FPS) + 1);
        if (!turning && a < LIMIT.footDown * s && b < LIMIT.footDown * s) {
          for (const i of ids) {
            if (prevSv[i * 3 + 1] > a + 0.012 * s || sv[i * 3 + 1] > b + 0.012 * s) continue;
            const dx = sv[i * 3] - prevSv[i * 3], dz = sv[i * 3 + 2] - prevSv[i * 3 + 2];
            const d = Math.hypot(dx, dz);
            if (!best || d < best.d) best = { d, dx, dz };
          }
        }
        footPts[S].push(best);
      }
    }
    prevSv = sv.slice();
  }

  // ---- sliding, summed over each stretch a shoe is down
  if (!lying && !seated) {
    // a travelling loop slides on purpose: its ground speed is the middle of what the planted shoes do
    let drift = [0, 0];
    if (info.speed !== undefined) {
      const xs = [], zs = [];
      for (const S of ['L', 'R']) for (const p of footPts[S]) if (p) { xs.push(p.dx); zs.push(p.dz); }
      const med = (a) => (a.length ? a.sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
      drift = [med(xs), med(zs)];
      const sp = Math.hypot(drift[0], drift[1]) * FPS, want = info.speed * (clip.fit?.k ?? 1);
      if (Math.abs(sp - want) > 0.2 * want + 0.03) hit('slide', 0, sp * 100, `ground speed ${sp.toFixed(2)} m/s, the clip says ${want.toFixed(2)} (cm/s)`);
    }
    if (verbose && info.speed !== undefined) {
      // frame by frame: how low each shoe is (cm) and how far its stillest low point left the ground's own travel (cm)
      const row = (S) => footPts[S].map((p, i) => `${(footLow[S][i + 1] * 100).toFixed(1)}${p ? '/' + (Math.hypot(p.dx - drift[0], p.dz - drift[1]) * 100).toFixed(1) : ''}`).join(' ');
      console.log(`    ${c.model} ${name}: ground ${(Math.hypot(drift[0], drift[1]) * FPS).toFixed(3)} m/s; low/slide per frame  L ${row('L')}  |  R ${row('R')}`);
      console.log(`    ${c.model} ${name}: ankle (shin to foot, degrees)  L ${(ankLog.L ?? []).join(' ')}  |  R ${(ankLog.R ?? []).join(' ')}`);
    }
    for (const S of ['L', 'R']) {
      let run = 0, start = 0;
      footPts[S].forEach((p, i) => {
        if (p) {
          if (run === 0) start = i;
          run += Math.hypot(p.dx - drift[0], p.dz - drift[1]);
        }
        if ((!p || i === footPts[S].length - 1) && run > 0) {
          if (run > LIMIT.slide * s) hit('slide', start, (run / s) * 100, `shoe${S} skates (cm)`);
          run = 0;
        }
      });
    }
  }
  // ---- parts the clip says are planted
  for (const [part, spans] of Object.entries(info.plant ?? {})) {
    const pn = { L: 'footL', R: 'footR', handL: 'handL', handR: 'handR' }[part] ?? part;
    const ids = c.idx[pn] ?? [];
    for (const [t0, t1] of spans) {
      const f0 = Math.ceil(t0 * FPS), f1 = Math.min(n, Math.floor(t1 * FPS));
      let anchor = null, maxDrift = 0, maxLift = -Infinity, minLow = Infinity, at = f0;
      // a foot the clip says turns on the spot (json `pivot`): it may turn and come up on its toes, but one
      // point of it stays where it is on the mat. That point is looked for (the stillest one of the part).
      const pivots = !!info.pivot?.[part];
      const start = pivots ? new Float32Array(ids.length * 2) : null;
      const far = pivots ? new Float32Array(ids.length) : null, high = pivots ? new Float32Array(ids.length) : null;
      for (let f = f0; f <= f1; f++) {
        skin(c, M, f * nb * 16, sv);
        let lowY = Infinity;
        for (const i of ids) lowY = Math.min(lowY, sv[i * 3 + 1]);
        if (pivots) {
          ids.forEach((i, j) => {
            if (f === f0) { start[j * 2] = sv[i * 3]; start[j * 2 + 1] = sv[i * 3 + 2]; }
            far[j] = Math.max(far[j], Math.hypot(sv[i * 3] - start[j * 2], sv[i * 3 + 2] - start[j * 2 + 1]));
            high[j] = Math.max(high[j], sv[i * 3 + 1]);
          });
          maxLift = Math.max(maxLift, lowY);
          continue;
        }
        // the part's lowest points now: their middle is where it rests
        let cx = 0, cz = 0, k = 0;
        for (const i of ids) if (sv[i * 3 + 1] < lowY + 0.015 * s) { cx += sv[i * 3]; cz += sv[i * 3 + 2]; k++; }
        cx /= k; cz /= k;
        if (!anchor) anchor = [cx, cz];
        const d = Math.hypot(cx - anchor[0], cz - anchor[1]);
        if (d > maxDrift) { maxDrift = d; at = f; }
        maxLift = Math.max(maxLift, lowY); minLow = Math.min(minLow, lowY);
      }
      if (pivots) {
        // the stillest point that also stays on the mat
        let best = Infinity;
        for (let j = 0; j < ids.length; j++) if (high[j] < (LIMIT.plantLift + 0.015) * s) best = Math.min(best, far[j]);
        if (best === Infinity) hit('float', f0, maxLift * 100, `pivoting ${pn}: no point of it stays on the mat (cm)`);
        else if (best > LIMIT.plantDrift * s) hit('slide', f0, (best / s) * 100, `pivoting ${pn} leaves its spot (cm)`);
        if (maxLift > LIMIT.plantLift * s) hit('float', f0, maxLift * 100, `planted ${pn} off the mat (cm)`);
        continue;
      }
      if (maxDrift > LIMIT.plantDrift * s) hit('slide', at, (maxDrift / s) * 100, `planted ${pn} drifts (cm)`);
      if (maxLift > LIMIT.plantLift * s) hit('float', f0, maxLift * 100, `planted ${pn} off the mat (cm)`);
    }
  }
  // ---- a shoe the reference person has on the mat must be on it here too
  // (a clip each person has their own bake of, with their own length, such as the walk since Dec 2026, is not in step
  // with the reference person's frame for frame: nothing to compare)
  if (ref && ref !== c && ref.clips[name] && !lying && ref.__footLow?.[name]?.L.length === footLow.L.length) {
    const rl = ref.__footLow?.[name];
    if (rl) for (const S of ['L', 'R']) for (let f = 0; f <= n; f++) {
      // (a clip that says where its feet are planted, json `plant`, is held to that: the planted checks above.
      // Outside those spans a foot is leaving the mat or coming down, and a foot shorter than the reference
      // shoe leaves a frame sooner: holding its toes down would pull the leg straight and snap the knee)
      const spans = info.plant?.[S];
      if (spans && !spans.some(([t0, t1]) => f >= Math.ceil(t0 * FPS) && f <= Math.floor(t1 * FPS))) continue;
      if (rl[S][f] < 0.01 && footLow[S][f] > LIMIT.float * s) hit('float', f, footLow[S][f] * 100, `shoe${S} hangs where ${REF}'s is down (cm)`);
    }
  }
  (c.__footLow ??= {})[name] = footLow;
  (c.__lows ??= {})[name] = lows;

  // ---- pops: every joint's local turn per frame, and the root
  const local = (f, b) => {
    const par = PARENTS[c.bones[b]];
    return par && B[par] !== undefined ? [(f * nb + B[par]) * 16, (f * nb + b) * 16] : null;
  };
  for (let b = 0; b < nb; b++) {
    const bn = c.bones[b];
    if (bn.startsWith('hair') || bn.startsWith('eye') || !PARENTS[bn] && bn !== 'root') continue;
    const step = [];
    for (let f = 0; f < n; f++) {
      if (bn === 'root') { step.push(deg(rotAngle(M, (f * nb + b) * 16, M, ((f + 1) * nb + b) * 16))); continue; }
      const a = local(f, b), d = local(f + 1, b);
      // turn of the bone in its parent's frame between the two frames
      const ra = relRot(M, a[0], a[1]), rd = relRot(M, d[0], d[1]);
      step.push(deg(rotAngle(ra, 0, rd, 0)));
    }
    for (let f = 0; f < n; f++) {
      const x = step[f], before = step[f - 1] ?? step[f + 1] ?? 0, after = step[f + 1] ?? step[f - 1] ?? 0;
      if (x > LIMIT.pop) hit('pop', f, x, bn + ' jumps (deg in one frame)');
      else if (x > LIMIT.popSpike && x > 2.5 * Math.max(before, after) + 6) hit('pop', f, x, bn + ' spikes (deg in one frame)');
    }
  }
  {
    const step = [];
    for (let f = 0; f < n; f++) step.push(len(sub(P(f + 1, 'hips'), P(f, 'hips'))) / s);
    for (let f = 0; f < n; f++) {
      const x = step[f], before = step[f - 1] ?? step[f + 1] ?? 0, after = step[f + 1] ?? step[f - 1] ?? 0;
      if (x > 0.12 || (x > 0.03 && x > 2.5 * Math.max(before, after) + 0.01)) hit('pop', f, x * 100, 'the hips jump (cm in one frame)');
    }
  }
  // ---- loops close
  if (info.loop) {
    let worstDeg = 0, wb = '';
    for (let b = 0; b < nb; b++) {
      const bn = c.bones[b];
      if (bn.startsWith('hair') || bn.startsWith('eye')) continue;
      const a = deg(rotAngle(M, b * 16, M, (n * nb + b) * 16));
      if (a > worstDeg) { worstDeg = a; wb = bn; }
    }
    if (worstDeg > LIMIT.loopDeg) hit('loop', n, worstDeg, wb + ' (deg between the last and the first pose)');
    const dp = len(sub(P(n, 'hips'), P(0, 'hips'))) / s;
    if (dp > LIMIT.loopPos) hit('loop', n, dp * 100, 'hips (cm between the last and the first pose)');
  }
  for (const w of Object.values(worst)) V.push(w);
  return V;
}

const PARENTS = {
  hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', hair1: 'head', hair2: 'hair1', eyeL: 'head', eyeR: 'head',
  upper_armL: 'chest', forearmL: 'upper_armL', handL: 'forearmL', upper_armR: 'chest', forearmR: 'upper_armR', handR: 'forearmR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR',
};
/** parent^T * child as a fresh 16-array (rotation part). */
function relRot(M, op, oc) {
  const out = new Float32Array(16);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let x = 0;
    for (let k = 0; k < 3; k++) x += M[op + i * 4 + k] * M[oc + j * 4 + k];
    out[j * 4 + i] = x;
  }
  return out;
}

// ------------------------------------------------------------------ pairs: two people placed as the gym places them
function analysePair(ca, cb, na, nb_, infoA, infoB, widen = 0) {
  const A = ca.clips[na], Bc = cb.clips[nb_];
  if (!A || !Bc) return [];
  const worst = {};
  const hit = (check, f, v, what) => {
    const w = worst[check + '|' + what];
    if (!w || Math.abs(v) > Math.abs(w.v)) worst[check + '|' + what] = { check, t: +(f / FPS).toFixed(2), f, v: +v.toFixed(1), what, frames: (w?.frames ?? 0) + 1 };
    else w.frames++;
  };
  // b's place in a's frame: the gym averages the two fitted offsets (scene.ts pairSpots)
  const oa = A.fit?.offset ?? infoA.pair.offset, ob = Bc.fit?.offset ?? infoB.pair.offset;
  const l = (len(oa) + len(ob)) / 2 + widen;
  const o = mul(norm(oa), l);
  const yaw = infoA.pair.yaw;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const toA = (p) => [cy * p[0] + sy * p[2] + o[0], p[1] + o[1], -sy * p[0] + cy * p[2] + o[2]];
  const n = Math.min(A.n, Bc.n);
  const sa = new Float32Array(ca.nv * 3), sb = new Float32Array(cb.nv * 3);
  const s = (ca.s + cb.s) / 2;
  const nbA = ca.bones.length, nbB = cb.bones.length;
  // b's bone matrices moved into a's frame (for b's volumes)
  const T = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, o[0], o[1], o[2], 1]);
  const MB = new Float32Array(nbB * 16);
  const touches = infoA.touch ?? [];
  const touchWorst = touches.map(() => ({ d: 0, f: 0 }));
  for (let f = 0; f <= n; f++) {
    skin(ca, A.data, f * nbA * 16, sa);
    skin(cb, Bc.data, f * nbB * 16, sb);
    for (let i = 0; i < cb.nv; i++) { const p = toA([sb[i * 3], sb[i * 3 + 1], sb[i * 3 + 2]]); sb[i * 3] = p[0]; sb[i * 3 + 1] = p[1]; sb[i * 3 + 2] = p[2]; }
    for (let b = 0; b < nbB; b++) mmul(T, 0, Bc.data, (f * nbB + b) * 16, MB, b * 16);
    // a's body in b's volumes and b's in a's
    for (const [who, pts, npts, parts, vols, M, offM, other] of [
      ['a', sa, ca.nv, ca.vpart, cb.vol, MB, 0, 'b'], ['b', sb, cb.nv, cb.vpart, ca.vol, A.data, f * nbA * 16, 'a'],
    ]) {
      for (const vn of Object.keys(vols)) {
        let wd = 0, wp = '';
        for (let i = 0; i < npts; i++) {
          if (parts[i] === 'hair') continue;
          const d = depthIn(vols[vn], M, offM, [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]]);
          if (d > wd) { wd = d; wp = parts[i]; }
        }
        if (wd > LIMIT.pairHit * s) hit('pair_hit', f, (wd / s) * 100, `${who}'s ${wp} in ${other}'s ${vn} (cm)`);
      }
    }
    // hands that hold: the nearest point of the partner's named part
    touches.forEach((tc, ti) => {
      if (f / FPS < tc.t[0] - 1e-6 || f / FPS > tc.t[1] + 1e-6) return;
      const hs = ca.idx['hand' + tc.hand], on = [].concat(tc.on).flatMap((p) => cb.idx[p] ?? []);
      let best = Infinity;
      for (const i of hs) for (const j of on) {
        const d = Math.hypot(sa[i * 3] - sb[j * 3], sa[i * 3 + 1] - sb[j * 3 + 1], sa[i * 3 + 2] - sb[j * 3 + 2]);
        if (d < best) best = d;
      }
      if (best > touchWorst[ti].d) touchWorst[ti] = { d: best, f };
    });
  }
  touches.forEach((tc, ti) => {
    if (touchWorst[ti].d > LIMIT.touch * s) hit('touch', touchWorst[ti].f, (touchWorst[ti].d / s) * 100, `a's hand${tc.hand} is off b's ${[].concat(tc.on).join('/')} (cm)`);
  });
  return Object.values(worst);
}

// ------------------------------------------------------------------ run
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};

let page = null, browser = null, srv = null, log = null, packJson = null;
if (!fromDir) {
  srv = await serveDist({ art: true, dir: dist });
  browser = await launch();
  const g = await openGame(browser, srv.url, { query: 'place=clips&nosave=1&audit=1&scale=1' });
  page = g.page; log = g.log;
  await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); for (let i = 0; i < 40; i++) __lt.tick(1 / 30, false); });
  await page.waitForFunction(() => window.__clips && window.__pack, null, { timeout: 120000 });
  packJson = await page.evaluate(async () => (await __pack.load()).json);
  if (dumpDir) fs.writeFileSync(path.join(dumpDir, 'pack.json'), JSON.stringify(packJson));
} else {
  packJson = JSON.parse(fs.readFileSync(path.join(fromDir, 'pack.json'), 'utf8'));
}
// every person's own walk and run are audited with the pack's clips (they are baked into each model)
const OWN = ['walk', 'run'];
for (const c of OWN) packJson.clips[c] = { loop: true, own: true };
const allClips = Object.keys(packJson.clips);
const clipsWanted = onlyClips ?? allClips;

// who plays each clip
const players = {};
for (const c of allClips) players[c] = [];
for (const [who, list] of Object.entries(USAGE)) for (const c of list) players[c]?.push(who);
for (const c of allClips) if (flag('--all') || OWN.includes(c)) players[c] = [...ALL_PEOPLE]; else if (!players[c].length) players[c] = [...SPARE];
const people = [...new Set([REF, ...clipsWanted.flatMap((c) => players[c])])].filter((p) => p === REF || !onlyPeople || onlyPeople.includes(p));

const chars = {};
async function character(model) {
  if (chars[model] !== undefined) return chars[model];
  let raw;
  const want = allClips.filter((c) => clipsWanted.includes(c) && (model === REF || players[c].includes(model)) || partnerNeeded(c, model));
  if (fromDir) {
    const f = path.join(fromDir, model + '.json');
    raw = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
  } else {
    raw = await page.evaluate(pageSample, [model, want, FPS]);
    if (raw && dumpDir) fs.writeFileSync(path.join(dumpDir, model + '.json'), JSON.stringify(raw));
  }
  chars[model] = raw ? decode(raw) : null;
  return chars[model];
}
function partnerNeeded(clip, model) {
  const info = packJson.clips[clip];
  if (!info?.pair || !clipsWanted.includes(info.pair.partner) && !clipsWanted.includes(clip)) return false;
  return PAIRS.some(([a, b]) => a === model || b === model) || BELT_PAIR.includes(model);
}

const t0 = Date.now();
const report = {};   // clip -> person -> [violations]
const ref = await character(REF);
check(`the reference person (${REF}) and the pack load`, !!ref && allClips.length > 0, `${allClips.length} clips`);
// the reference first: others are compared with its shoes
for (const person of people) {
  const c = await character(person);
  if (!c) { check(`${person}: the model loads`, false); continue; }
  for (const clip of clipsWanted) {
    if (!players[clip].includes(person) && person !== REF) continue;
    if (!c.clips[clip]) { if (players[clip].includes(person)) (report[clip] ??= {})[person] = [{ check: 'missing', t: 0, v: 0, what: 'the clip could not be fitted' }]; continue; }
    const V = analyse(c, clip, packJson.clips[clip].own ? { loop: true, speed: c.clips[clip].own?.speed } : packJson.clips[clip], ref);
    if (players[clip].includes(person)) (report[clip] ??= {})[person] = V;
  }
  if (verbose) console.log(`  measured ${person} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
// pairs
for (const clip of clipsWanted) {
  const info = packJson.clips[clip];
  if (!info.pair || info.pair.role !== 'a') continue;
  const isBelt = clip === 'belt_tie';
  for (const [ma, mb] of isBelt ? [BELT_PAIR] : PAIRS) {
    if (onlyPeople && !(onlyPeople.includes(ma) && onlyPeople.includes(mb))) continue;
    const ca = await character(ma), cb = await character(mb);
    if (!ca || !cb) continue;
    const V = analysePair(ca, cb, clip, info.pair.partner, info, packJson.clips[info.pair.partner], isBelt ? TIE_WIDEN : 0);
    const key = `${ma}+${mb}`;
    (report[clip] ??= {})[key] = V;
  }
}

// ------------------------------------------------------------------ report
const CHECKS = ['knee_back', 'knee_max', 'elbow_back', 'elbow_max', 'knee_foot', 'ankle', 'hip_twist', 'hip_range', 'shoulder', 'spine', 'neck', 'bone_len',
  'sink', 'float', 'slide', 'self_hit', 'pair_hit', 'touch', 'pop', 'loop', 'missing'];
const table = {};
let nRuns = 0;
for (const clip of clipsWanted) {
  const per = report[clip] ?? {};
  const bad = [];
  table[clip] = Object.fromEntries(CHECKS.map((k) => [k, 0]));
  for (const [who, V] of Object.entries(per)) {
    nRuns++;
    const kinds = new Set(V.map((v) => v.check));
    for (const k of kinds) table[clip][k]++;
    if (V.length) bad.push(`${who}: ` + V.sort((a, b) => CHECKS.indexOf(a.check) - CHECKS.indexOf(b.check)).map((v) => `${v.check} ${v.what} ${v.v} at ${v.t}s x${v.frames}`).join(', '));
  }
  const who = Object.keys(per);
  check(`${clip}: human on ${who.length} (${who.join(', ')})`, bad.length === 0, bad.join(' | '));
}
if (flag('--table') || true) {
  const used = CHECKS.filter((k) => clipsWanted.some((c) => table[c][k]));
  console.log('\nViolations (number of characters or pairs, per clip and check):');
  console.log('clip'.padEnd(20) + used.map((k) => k.padStart(11)).join(''));
  for (const clip of clipsWanted) {
    if (!used.some((k) => table[clip][k])) continue;
    console.log(clip.padEnd(20) + used.map((k) => String(table[clip][k] || '.').padStart(11)).join(''));
  }
  const clean = clipsWanted.filter((c) => !used.some((k) => table[c][k]));
  console.log(`clean: ${clean.length}/${clipsWanted.length} clips` + (clean.length ? ` (${clean.join(', ')})` : ''));
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ report, table, limits: LIMIT }, null, 1));
if (log) {
  const errs = realErrors(log).filter((e) => !e.includes('GL Driver Message'));
  check('no console error while sampling', errs.length === 0, errs.slice(0, 3).join(' | '));
}

// ------------------------------------------------------------------ pictures of the worst frames
if (shots && page) {
  for (const clip of clipsWanted) {
    for (const [who, V] of Object.entries(report[clip] ?? {})) {
      if (!V.length || who.includes('+')) continue;
      const w = V[0];
      const file = path.join(shots, `anatomy-${clip}-${who}-${w.check}.png`);
      await page.evaluate(async ([model, clip, t]) => {
        const T = __pack.THREE, sc = __clips.scene, a = window.__aud[model];
        for (const o of [...sc.scene.children]) if (o.name?.startsWith('actor_')) o.removeFromParent();
        sc.paused = true;
        sc.scene.add(a.object);
        a.play('idle', 1, 0); a.play(clip, 1, 0); a.update(t); a.object.updateMatrixWorld(true);
        const hips = a.model.getObjectByName('hips').getWorldPosition(new T.Vector3());
        const h = a.sidecar.height ?? 1.2, cam = sc.camera;
        cam.position.set(hips.x - 2.6 * h, hips.y + 0.5 * h, hips.z + 2.2 * h);
        cam.lookAt(hips.x, hips.y, hips.z);
        cam.updateProjectionMatrix();
        sc.ctx.stage.render(sc.scene, cam);
      }, [who, clip, w.t]);
      await page.screenshot({ path: file });
      await page.evaluate((model) => window.__aud[model].object.removeFromParent(), who);
    }
  }
}

await browser?.close();
srv?.close?.();
const failed = results.filter((r) => !r.ok);
console.log(`\n${nRuns} clip runs on ${Object.values(chars).filter(Boolean).length} characters in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(`${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
