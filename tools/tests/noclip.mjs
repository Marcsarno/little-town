// The no-clip check: does an arm (or the thing in its hand) go INTO the body, on any frame, the way the game
// plays the clip? Written after "the arms are constantly clipping through the face": the anatomy audit sampled
// 30 frames a second against three egg shapes and let 2.5 cm pass. This one has no allowance.
//
//   npx vite build --outDir <dir> --emptyOutDir && node tools/optimize-models.mjs --dir <dir>/models
//   node tools/tests/noclip.mjs --dist <dir> [--shots <dir>] [--people a,b] [--only clip,clip] [--table out.txt]
//        [--json out.json] [--all] [--pics n]
//
// How: the page is opened with ?audit=1 (window.__pack hands out real Actors with the clip pack fitted, so the
// self-collision guard of src/game/clip-pack.ts and src/game/actor.ts is in). For each person EVERY clip they
// have (their own GLB's and the pack's) is played THROUGH Actor at 60 frames a second, as a place plays it:
// 0.2 s of the lead-in clip (idle; `tennis_ready` before a stroke; the loop before its `_done` clip), then the
// clip with the game's 0.2 s cross-fade (a loop for a length and a quarter, then the cross-fade back; a one-shot
// with playOnce, which fades back by itself), under the home camera: 50 degrees above her, in front, so the
// chin tip is full on. Every frame the bones are read back and the REAL skinned mesh is posed in node.
//
// The number: for every vertex of the hands, the forearms and the outer half of the upper arms (and for points
// along a held prop: the pack json's `hold`), how deep it is inside the head (hair cap and all), the trunk
// (neck, chest, belly, pelvis; clothes are part of it) and each thigh. "Inside" is measured on the triangles of
// the posed mesh: from the vertex a fan of 13 rays looks away from the middle of that body part (the head's
// middle; the nearest point of the spine; of the thigh bone); if every ray still meets that part's skin the
// vertex is under it, and its depth is the shortest way out among them. What a vertex is under in the bind
// pose (a sleeve seam under the shoulder of a jacket) is taken off.
//
//   PASS LINE  0 mm beyond the 5 mm skin margin, on every frame of every clip, for Arianna, arianna_gi, Mom and
//              Dad (LEADS). Everybody else is listed, not failed (--all fails them too).
//   eyes       (listed, never failed) a forearm or hand between the camera and an eye for more than 0.3 s in a
//              clip that is not about covering the face
//
// --shots: a picture of the worst frame of every pair over the line (the home camera's angle and a close one).
import fs from 'node:fs';
import path from 'node:path';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const flag = (k) => args.includes(k);
const LEADS = ['arianna', 'arianna_gi', 'mom', 'dad'];
const OTHERS = ['lilah', 'djadju', 'babcia', 'coach_dojo', 'coach_tennis'];
const people = opt('--people', [...LEADS, ...OTHERS].join(',')).split(',');
const only = opt('--only', null)?.split(',') ?? null;
const shots = opt('--shots', null);
const tableOut = opt('--table', null);
const jsonOut = opt('--json', null);
const maxPics = +opt('--pics', 40);
if (shots) fs.mkdirSync(shots, { recursive: true });

const FPS = 60;
const SKIN = 0.005;          // the skin margin (m): the pass line is nothing deeper than this
const EL = (50 * Math.PI) / 180;
const LEAD_FRAMES = 12;      // 0.2 s
/** Clips that are about covering the face (the eyes flag does not apply). */
const COVERS = /^(shield_face|duck_cover|block_high|oops|sneeze|yawn|sleep|sleep_sit|hold_nose|fan_air|laugh|peek|cry|rub_eyes)/;
/** The clip a clip is entered from in the game (default idle). */
const leadOf = (clip, has) => {
  if (clip === 'idle') return 'walk';
  if (/^tennis_(?!ready)/.test(clip) && has('tennis_ready')) return 'tennis_ready';
  if (/_done$/.test(clip) && has(clip.replace(/_done$/, ''))) return clip.replace(/_done$/, '');
  return 'idle';
};

// ------------------------------------------------------------------ in the page
/** One person: the mesh (bind pose), the skin, the bones, the clips. */
async function pageMesh(model) {
  const P = window.__pack, T = P.THREE;
  window.__nc ??= {};
  let a = window.__nc[model];
  if (!a) {
    const t0 = performance.now();
    a = await P.actor(model);
    if (!a) return null;
    a.__fitMs = performance.now() - t0;
    window.__nc[model] = a;
  }
  const meshes = [];
  a.model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const sk = meshes[0].skeleton;
  const bones = sk.bones.map((b) => b.name);
  const b64 = (arr) => { const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const inv = new Float32Array(bones.length * 16);
  sk.boneInverses.forEach((m, i) => inv.set(m.elements, i * 16));
  const vp = [], vi = [], vw = [], tri = [];
  const v = new T.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position'), si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
    const remap = m.skeleton.bones.map((b) => bones.indexOf(b.name));
    const base = vp.length / 3;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      vp.push(v.x, v.y, v.z);
      let sum = 0;
      for (let c = 0; c < 4; c++) sum += sw.getComponent(i, c);
      for (let c = 0; c < 4; c++) { vi.push(remap[si.getComponent(i, c)]); vw.push(sw.getComponent(i, c) / (sum || 1)); }
    }
    const ix = m.geometry.index;
    if (ix) for (let i = 0; i < ix.count; i++) tri.push(base + ix.getX(i));
    else for (let i = 0; i < pos.count; i++) tri.push(base + i);
  }
  const loopsBy = new Set(['idle', 'walk', 'run', 'sit', 'sleep', 'drive', 'look_around']);
  const clips = {};
  for (const c of Object.keys(a.sidecar.clips ?? {})) {
    if (!a.has(c)) continue;
    const i = P.info(c), own = a.sidecar.clips[c];
    const length = i?.length ?? own.length ?? a.anim?.sourceClip?.(c)?.duration ?? 1.5;
    clips[c] = { loop: i ? !!i.loop : own.loop ?? loopsBy.has(c), length, pack: !!i, hold: i?.hold ?? null, props: i?.props ?? null, seat: i?.seat ?? null, lying: !!i?.lying };
  }
  // the hand sockets as the hand bones see them (a held prop rides the socket)
  const socks = {};
  for (const s of ['R', 'L']) {
    const o = a.model.getObjectByName('socket_hand_' + s);
    if (o) { o.updateMatrix(); socks[s] = { parent: o.parent?.name ?? null, m: Array.from(o.matrix.elements) }; }
  }
  return { model, height: a.sidecar.height ?? 1.2, bones, inv: b64(inv), vp: b64(new Float32Array(vp)), vi: b64(new Uint16Array(vi)), vw: b64(new Float32Array(vw)), tri: b64(new Uint32Array(tri)), clips, socks, fitMs: a.__fitMs, guard: window.__pack.guardStats?.() ?? null };
}

/** One clip on one person, played as the game plays it: every bone's matrix (3 x 4), 60 frames a second. */
function pageRun([model, clip, lead, loop, len, EL, LEAD, upto]) {
  const a = window.__nc[model];
  const bones = [];
  a.model.traverse((o) => { if (o.isSkinnedMesh && !bones.length) bones.push(...o.skeleton.bones); });
  const dt = 1 / 60;
  a.object.position.set(0, 0, 0);
  a.yaw = 0;
  a.viewEl = EL;
  a.viewFace = 1;
  const rest0 = a.rest;
  a.rest = lead === 'walk' ? 'idle' : lead;
  a.play(lead === 'idle' ? 'walk' : 'idle', 1, 0);
  a.play(lead, 1, 0);
  a.update(0);
  a.snapHead();
  const back = LEAD + Math.round(len * 1.25 * 60);
  const total = upto ?? Math.round((LEAD / 60 + (loop ? len * 1.25 + 0.4 : len + 0.5)) * 60);
  const nb = bones.length;
  const data = new Float32Array(total * nb * 12);
  for (let f = 0; f < total; f++) {
    if (f === LEAD) { if (loop) a.play(clip); else void a.playOnce(clip); }
    if (loop && f === back) a.play(a.rest);
    a.viewEl = EL;
    a.viewFace = 1;
    a.update(dt);
    a.object.updateMatrixWorld(true);
    for (let i = 0; i < nb; i++) {
      const e = bones[i].matrixWorld.elements, o = (f * nb + i) * 12;
      data[o] = e[0]; data[o + 1] = e[1]; data[o + 2] = e[2]; data[o + 3] = e[4]; data[o + 4] = e[5]; data[o + 5] = e[6];
      data[o + 6] = e[8]; data[o + 7] = e[9]; data[o + 8] = e[10]; data[o + 9] = e[12]; data[o + 10] = e[13]; data[o + 11] = e[14];
    }
  }
  a.rest = rest0;
  if (upto) return null;
  const u = new Uint8Array(data.buffer);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return { total, back, data: btoa(s) };
}

// ------------------------------------------------------------------ the mesh in node
const unb = (s, C) => { const b = Buffer.from(s, 'base64'); return new C(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const BODY = ['head', 'trunk', 'thighL', 'thighR'];
const PART_OF = {
  head: 'head', eyeL: 'head', eyeR: 'head', hair1: 'hair', hair2: 'hair',
  neck: 'trunk', chest: 'trunk', spine: 'trunk', hips: 'trunk', thighL: 'thighL', thighR: 'thighR',
  upper_armL: 'upL', forearmL: 'faL', handL: 'haL', upper_armR: 'upR', forearmR: 'faR', handR: 'haR',
};
const PROBE_NAME = { up: 'upper arm', fa: 'forearm', ha: 'hand', pr: 'prop' };

function prepare(raw) {
  const c = { model: raw.model, height: raw.height, bones: raw.bones, clips: raw.clips, socks: raw.socks };
  c.inv = unb(raw.inv, Float32Array); c.vp = unb(raw.vp, Float32Array); c.vi = unb(raw.vi, Uint16Array); c.vw = unb(raw.vw, Float32Array); c.tri = unb(raw.tri, Uint32Array);
  const nb = c.bones.length, nv = c.vp.length / 3, nt = c.tri.length / 3;
  c.nb = nb; c.nv = nv;
  c.B = Object.fromEntries(c.bones.map((b, i) => [b, i]));
  // rest joints (rest rotations are the identity): the inverse bind matrix is a translation
  c.rest = c.bones.map((_, i) => [-c.inv[i * 16 + 12], -c.inv[i * 16 + 13], -c.inv[i * 16 + 14]]);
  // inverse binds as 3 x 4
  c.inv12 = new Float32Array(nb * 12);
  for (let b = 0; b < nb; b++) { const m = c.inv, o = b * 16, p = b * 12; c.inv12.set([m[o], m[o + 1], m[o + 2], m[o + 4], m[o + 5], m[o + 6], m[o + 8], m[o + 9], m[o + 10], m[o + 12], m[o + 13], m[o + 14]], p); }
  // every vertex's part (the bone group that holds most of it)
  const vpart = new Array(nv), vbone = new Int16Array(nv);
  for (let i = 0; i < nv; i++) {
    const acc = {};
    let bb = 0, bw = -1;
    for (let k = 0; k < 4; k++) {
      const w = c.vw[i * 4 + k], b = c.vi[i * 4 + k];
      if (w > bw) { bw = w; bb = b; }
      const p = PART_OF[c.bones[b]] ?? 'leg';
      acc[p] = (acc[p] ?? 0) + w;
    }
    let best = 'leg', top = 0;
    for (const [p, w] of Object.entries(acc)) if (w > top) { top = w; best = p; }
    vpart[i] = best; vbone[i] = bb;
  }
  c.vpart = vpart; c.vbone = vbone;
  // body triangles per group
  c.groups = {};
  for (const g of BODY) c.groups[g] = { tris: [], verts: null };
  for (let t = 0; t < nt; t++) {
    const ps = [vpart[c.tri[t * 3]], vpart[c.tri[t * 3 + 1]], vpart[c.tri[t * 3 + 2]]];
    const g = ps[0] === ps[1] || ps[0] === ps[2] ? ps[0] : ps[1] === ps[2] ? ps[1] : ps[0];
    if (c.groups[g]) c.groups[g].tris.push(t);
  }
  for (const g of BODY) {
    const G = c.groups[g];
    G.tris = Uint32Array.from(G.tris);
    const seen = new Uint8Array(nv), vs = [];
    for (const t of G.tris) for (let k = 0; k < 3; k++) { const v = c.tri[t * 3 + k]; if (!seen[v]) { seen[v] = 1; vs.push(v); } }
    G.verts = Uint32Array.from(vs);
  }
  // the middle of the head, from its joint (bind pose)
  {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < nv; i++) if (vpart[i] === 'head') for (let ax = 0; ax < 3; ax++) { lo[ax] = Math.min(lo[ax], c.vp[i * 3 + ax]); hi[ax] = Math.max(hi[ax], c.vp[i * 3 + ax]); }
    const h = c.rest[c.B.head];
    c.headMid = [(lo[0] + hi[0]) / 2 - h[0], (lo[1] + hi[1]) / 2 - h[1], (lo[2] + hi[2]) / 2 - h[2]];
  }
  // probes: the arms' vertices (the upper arm's outer half only, and nothing within 4.5 cm of the shoulder joint: its inner end is the shoulder, in the trunk by design)
  c.probes = [];   // { v, kind: 'haL'..., side }
  for (const S of ['L', 'R']) {
    const sh = c.rest[c.B['upper_arm' + S]], el = c.rest[c.B['forearm' + S]];
    const ax = [el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]], l2 = ax[0] * ax[0] + ax[1] * ax[1] + ax[2] * ax[2];
    for (let i = 0; i < nv; i++) {
      const p = vpart[i];
      if (p !== 'ha' + S && p !== 'fa' + S && p !== 'up' + S) continue;
      // (skin that the body's bones hold a tenth of or more is a join, not an arm: a shoulder, an armpit. It lags
      // behind the arm by that share of every move, which no pose of the arm can mend)
      let armW = 0;
      for (let k = 0; k < 4; k++) if (/^(upper_arm|forearm|hand)/.test(c.bones[c.vi[i * 4 + k]])) armW += c.vw[i * 4 + k];
      if (armW < 0.9) continue;
      if (p === 'up' + S) {
        const t = ((c.vp[i * 3] - sh[0]) * ax[0] + (c.vp[i * 3 + 1] - sh[1]) * ax[1] + (c.vp[i * 3 + 2] - sh[2]) * ax[2]) / l2;
        if (t < 0.5 || t * Math.sqrt(l2) < 0.045) continue;
      }
      c.probes.push({ v: i, kind: p.slice(0, 2), side: S });
    }
  }
  c.pv = Uint32Array.from(c.probes.map((p) => p.v));
  // the arms as tubes, for the eyes flag: mean distance of the skin from the bone
  c.armR = {};
  for (const S of ['L', 'R']) for (const [part, a, b] of [['fa', 'forearm', 'hand'], ['ha', 'hand', null]]) {
    const A = c.rest[c.B[a + S]], Bp = b ? c.rest[c.B[b + S]] : null;
    const d = Bp ? [Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]] : (() => { const f = c.rest[c.B['forearm' + S]]; return [A[0] - f[0], A[1] - f[1], A[2] - f[2]]; })();
    const L = Math.hypot(...d); const n = d.map((x) => x / L);
    let sum = 0, k = 0, far = 0;
    for (let i = 0; i < nv; i++) if (vpart[i] === part + S) {
      const r = [c.vp[i * 3] - A[0], c.vp[i * 3 + 1] - A[1], c.vp[i * 3 + 2] - A[2]];
      const t = r[0] * n[0] + r[1] * n[1] + r[2] * n[2];
      sum += Math.hypot(r[0] - t * n[0], r[1] - t * n[1], r[2] - t * n[2]); k++;
      far = Math.max(far, t);
    }
    c.armR[part + S] = { r: k ? sum / k : 0.02, len: b ? L : far };
  }
  // rest pose matrices and what each probe is under in the bind pose
  const restM = new Float32Array(nb * 12);
  for (let b = 0; b < nb; b++) restM.set([1, 0, 0, 0, 1, 0, 0, 0, 1, c.rest[b][0], c.rest[b][1], c.rest[b][2]], b * 12);
  c.work = { P: new Float32Array(nv * 3), S: new Float32Array(nb * 12), stamp: new Uint32Array(nv), stampN: 1 };
  c.restDepth = null;
  const r = measureFrame(c, restM, 0, null);
  c.restDepth = r.depths;
  if (process.env.NOCLIP_DEBUG) for (const g of BODY) { const by = {}; c.probes.forEach((p, k) => { const d = c.restDepth[g][k]; if (d > 0) { const e = (by[p.kind + p.side] ??= { n: 0, max: 0 }); e.n++; e.max = Math.max(e.max, d); } }); console.log('   rest', c.model, g, JSON.stringify(by)); }
  return c;
}

// ------------------------------------------------------------------ posing and rays
/** Skin matrices for a frame: bone (3 x 4 at `off`) times its inverse bind. */
function skinMats(c, M, off) {
  const S = c.work.S, I = c.inv12;
  for (let b = 0; b < c.nb; b++) {
    const m = off + b * 12, i = b * 12;
    for (let col = 0; col < 3; col++) {
      const x = I[i + col * 3], y = I[i + col * 3 + 1], z = I[i + col * 3 + 2];
      S[i + col * 3] = M[m] * x + M[m + 3] * y + M[m + 6] * z;
      S[i + col * 3 + 1] = M[m + 1] * x + M[m + 4] * y + M[m + 7] * z;
      S[i + col * 3 + 2] = M[m + 2] * x + M[m + 5] * y + M[m + 8] * z;
    }
    const x = I[i + 9], y = I[i + 10], z = I[i + 11];
    S[i + 9] = M[m] * x + M[m + 3] * y + M[m + 6] * z + M[m + 9];
    S[i + 10] = M[m + 1] * x + M[m + 4] * y + M[m + 7] * z + M[m + 10];
    S[i + 11] = M[m + 2] * x + M[m + 5] * y + M[m + 8] * z + M[m + 11];
  }
}
function skinVerts(c, list) {
  const { P, S, stamp } = c.work, id = c.work.stampN;
  for (let k = 0; k < list.length; k++) {
    const i = list[k];
    if (stamp[i] === id) continue;
    stamp[i] = id;
    const x = c.vp[i * 3], y = c.vp[i * 3 + 1], z = c.vp[i * 3 + 2];
    let ox = 0, oy = 0, oz = 0;
    for (let q = 0; q < 4; q++) {
      const w = c.vw[i * 4 + q];
      if (w <= 0) continue;
      const o = c.vi[i * 4 + q] * 12;
      ox += w * (S[o] * x + S[o + 3] * y + S[o + 6] * z + S[o + 9]);
      oy += w * (S[o + 1] * x + S[o + 4] * y + S[o + 7] * z + S[o + 10]);
      oz += w * (S[o + 2] * x + S[o + 5] * y + S[o + 8] * z + S[o + 11]);
    }
    P[i * 3] = ox; P[i * 3 + 1] = oy; P[i * 3 + 2] = oz;
  }
}

const CELL = 0.022;
/** A uniform grid over a group's posed triangles. */
function buildGrid(c, G) {
  const P = c.work.P, T = c.tri, tris = G.tris;
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let k = 0; k < G.verts.length; k++) {
    const i = G.verts[k] * 3;
    if (P[i] < x0) x0 = P[i]; if (P[i] > x1) x1 = P[i];
    if (P[i + 1] < y0) y0 = P[i + 1]; if (P[i + 1] > y1) y1 = P[i + 1];
    if (P[i + 2] < z0) z0 = P[i + 2]; if (P[i + 2] > z1) z1 = P[i + 2];
  }
  const e = 1e-4;
  x0 -= e; y0 -= e; z0 -= e; x1 += e; y1 += e; z1 += e;
  const nx = Math.max(1, Math.ceil((x1 - x0) / CELL)), ny = Math.max(1, Math.ceil((y1 - y0) / CELL)), nz = Math.max(1, Math.ceil((z1 - z0) / CELL));
  const g = (G.grid ??= {});
  const nc = nx * ny * nz;
  if (!g.start || g.start.length < nc + 1) g.start = new Uint32Array(nc + 1);
  else g.start.fill(0, 0, nc + 1);
  const start = g.start;
  const nt = tris.length;
  if (!g.box || g.box.length < nt * 6) g.box = new Int16Array(nt * 6);
  const box = g.box;
  let total = 0;
  for (let k = 0; k < nt; k++) {
    const t = tris[k] * 3, a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3;
    const ax0 = Math.floor((Math.min(P[a], P[b], P[d]) - x0) / CELL), ax1 = Math.min(nx - 1, Math.floor((Math.max(P[a], P[b], P[d]) - x0) / CELL));
    const ay0 = Math.floor((Math.min(P[a + 1], P[b + 1], P[d + 1]) - y0) / CELL), ay1 = Math.min(ny - 1, Math.floor((Math.max(P[a + 1], P[b + 1], P[d + 1]) - y0) / CELL));
    const az0 = Math.floor((Math.min(P[a + 2], P[b + 2], P[d + 2]) - z0) / CELL), az1 = Math.min(nz - 1, Math.floor((Math.max(P[a + 2], P[b + 2], P[d + 2]) - z0) / CELL));
    box[k * 6] = ax0; box[k * 6 + 1] = ax1; box[k * 6 + 2] = ay0; box[k * 6 + 3] = ay1; box[k * 6 + 4] = az0; box[k * 6 + 5] = az1;
    for (let z = az0; z <= az1; z++) for (let y = ay0; y <= ay1; y++) for (let x = ax0; x <= ax1; x++) { start[(z * ny + y) * nx + x + 1]++; total++; }
  }
  for (let i = 0; i < nc; i++) start[i + 1] += start[i];
  if (!g.items || g.items.length < total) g.items = new Uint32Array(Math.ceil(total * 1.3));
  if (!g.fill || g.fill.length < nc) g.fill = new Uint32Array(nc);
  else g.fill.fill(0, 0, nc);
  const items = g.items, fill = g.fill;
  for (let k = 0; k < nt; k++) {
    for (let z = box[k * 6 + 4]; z <= box[k * 6 + 5]; z++) for (let y = box[k * 6 + 2]; y <= box[k * 6 + 3]; y++) for (let x = box[k * 6]; x <= box[k * 6 + 1]; x++) {
      const ci = (z * ny + y) * nx + x;
      items[start[ci] + fill[ci]++] = k;
    }
  }
  if (!g.seen || g.seen.length < nt) g.seen = new Uint32Array(nt);
  g.x0 = x0; g.y0 = y0; g.z0 = z0; g.x1 = x1; g.y1 = y1; g.z1 = z1; g.nx = nx; g.ny = ny; g.nz = nz;
  g.ray ??= 1;
  return g;
}

/** The farthest point (distance along the ray) where a ray from o along unit d meets the group's skin; 0: it never does. */
function farHit(c, G, ox, oy, oz, dx, dy, dz, tmax) {
  const g = G.grid, P = c.work.P, T = c.tri, tris = G.tris;
  // clip to the grid's box
  let t0 = 0, t1 = tmax;
  for (let ax = 0; ax < 3; ax++) {
    const o = ax === 0 ? ox : ax === 1 ? oy : oz, d = ax === 0 ? dx : ax === 1 ? dy : dz;
    const lo = ax === 0 ? g.x0 : ax === 1 ? g.y0 : g.z0, hi = ax === 0 ? g.x1 : ax === 1 ? g.y1 : g.z1;
    if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) return 0; continue; }
    let a = (lo - o) / d, b = (hi - o) / d;
    if (a > b) { const s = a; a = b; b = s; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return 0;
  }
  const id = ++g.ray;
  const seen = g.seen, start = g.start, items = g.items;
  const { nx, ny, nz } = g;
  const sx = ox + dx * (t0 + 1e-7), sy = oy + dy * (t0 + 1e-7), sz = oz + dz * (t0 + 1e-7);
  let ix = Math.min(nx - 1, Math.max(0, Math.floor((sx - g.x0) / CELL))), iy = Math.min(ny - 1, Math.max(0, Math.floor((sy - g.y0) / CELL))), iz = Math.min(nz - 1, Math.max(0, Math.floor((sz - g.z0) / CELL)));
  const stx = dx > 0 ? 1 : -1, sty = dy > 0 ? 1 : -1, stz = dz > 0 ? 1 : -1;
  const ddx = Math.abs(dx) < 1e-12 ? Infinity : CELL / Math.abs(dx), ddy = Math.abs(dy) < 1e-12 ? Infinity : CELL / Math.abs(dy), ddz = Math.abs(dz) < 1e-12 ? Infinity : CELL / Math.abs(dz);
  let tx = Math.abs(dx) < 1e-12 ? Infinity : ((g.x0 + (ix + (dx > 0 ? 1 : 0)) * CELL) - ox) / dx;
  let ty = Math.abs(dy) < 1e-12 ? Infinity : ((g.y0 + (iy + (dy > 0 ? 1 : 0)) * CELL) - oy) / dy;
  let tz = Math.abs(dz) < 1e-12 ? Infinity : ((g.z0 + (iz + (dz > 0 ? 1 : 0)) * CELL) - oz) / dz;
  let best = 0;
  for (;;) {
    const ci = (iz * ny + iy) * nx + ix;
    for (let q = start[ci]; q < start[ci + 1]; q++) {
      const k = items[q];
      if (seen[k] === id) continue;
      seen[k] = id;
      const t = tris[k] * 3, a = T[t] * 3, b = T[t + 1] * 3, e = T[t + 2] * 3;
      // Moller-Trumbore, both faces
      const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
      const e2x = P[e] - P[a], e2y = P[e + 1] - P[a + 1], e2z = P[e + 2] - P[a + 2];
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-14 && det < 1e-14) continue;
      const inv = 1 / det;
      const tvx = ox - P[a], tvy = oy - P[a + 1], tvz = oz - P[a + 2];
      const u = (tvx * px + tvy * py + tvz * pz) * inv;
      if (u < -1e-6 || u > 1 + 1e-6) continue;
      const qx = tvy * e1z - tvz * e1y, qy = tvz * e1x - tvx * e1z, qz = tvx * e1y - tvy * e1x;
      const v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < -1e-6 || u + v > 1 + 1e-6) continue;
      const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (tt > 1e-5 && tt <= tmax && tt > best) best = tt;
    }
    if (tx <= ty && tx <= tz) { if (tx > t1) break; ix += stx; if (ix < 0 || ix >= nx) break; tx += ddx; }
    else if (ty <= tz) { if (ty > t1) break; iy += sty; if (iy < 0 || iy >= ny) break; ty += ddy; }
    else { if (tz > t1) break; iz += stz; if (iz < 0 || iz >= nz) break; tz += ddz; }
  }
  return best;
}

// the fan: the axis, six rays at 28 degrees, six at 55
const FAN = [[0, 0]];
for (const [a, n, ph] of [[28, 6, 0], [55, 6, 30]]) for (let i = 0; i < n; i++) FAN.push([(a * Math.PI) / 180, ((ph + i * 60) * Math.PI) / 180]);
const TMAX = 0.3;

/** How deep the point is under a group's skin, looking away from `mid` (0: it is outside). */
function depthAt(c, G, px, py, pz, mx, my, mz) {
  let ax = px - mx, ay = py - my, az = pz - mz;
  const l = Math.hypot(ax, ay, az);
  if (l < 1e-6) return 0;
  ax /= l; ay /= l; az /= l;
  let best = farHit(c, G, px, py, pz, ax, ay, az, TMAX);
  if (best === 0) return 0;
  // two axes across
  let ux, uy, uz;
  if (Math.abs(ax) < 0.8) { ux = 0; uy = az; uz = -ay; } else { ux = -az; uy = 0; uz = ax; }
  const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
  const vx = ay * uz - az * uy, vy = az * ux - ax * uz, vz = ax * uy - ay * ux;
  for (let k = 1; k < FAN.length; k++) {
    const [th, ph] = FAN[k];
    const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph) * st, sp = Math.sin(ph) * st;
    const d = farHit(c, G, px, py, pz, ax * ct + ux * cp + vx * sp, ay * ct + uy * cp + vy * sp, az * ct + uz * cp + vz * sp, TMAX);
    if (d === 0) return 0;
    if (d < best) best = d;
  }
  return best;
}

/** The nearest point of a chain of points to p (written to out). */
function nearOnChain(pts, n, px, py, pz, out) {
  let bd = Infinity, seg = 0;
  for (let i = 0; i + 1 < n; i++) {
    const ax = pts[i * 3], ay = pts[i * 3 + 1], az = pts[i * 3 + 2];
    const dx = pts[i * 3 + 3] - ax, dy = pts[i * 3 + 4] - ay, dz = pts[i * 3 + 5] - az;
    const l2 = dx * dx + dy * dy + dz * dz;
    let t = l2 > 1e-12 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t, qy = ay + dy * t, qz = az + dz * t;
    const d = (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
    if (d < bd) { bd = d; out[0] = qx; out[1] = qy; out[2] = qz; seg = i; }
  }
  return seg;
}

// (a bone runs from its own joint to its child's: the chest from the chest joint up to the neck joint)
const TRUNK_SEG = ['neck', 'chest', 'belly', 'pelvis', 'pelvis'];
const chain = new Float32Array(18), mid = [0, 0, 0];
/**
 * One frame: the deepest any probe is under each body group. `M`: every bone's matrix (3 x 4) from `off`.
 * `prop`: null or { side, pts: [[x,y,z] in the socket's frame...], r }.
 * Returns { worst: { depth, kind, side, part } | null, depths (only for the rest pose) }.
 */
function measureFrame(c, M, off, prop) {
  const W = c.work, P = W.P, B = c.B;
  W.stampN++;
  skinMats(c, M, off);
  skinVerts(c, c.pv);
  const J = (b, o) => { const m = off + B[b] * 12; o[0] = M[m + 9]; o[1] = M[m + 10]; o[2] = M[m + 11]; return o; };
  const np = c.probes.length;
  // prop points in the world
  let extra = null;
  if (prop && c.socks[prop.side]) {
    const s = c.socks[prop.side], m = off + B[s.parent] * 12, e = s.m;
    extra = prop.pts.map((q) => {
      // socket-local to hand-local, then to the world
      const hx = e[0] * q[0] + e[4] * q[1] + e[8] * q[2] + e[12], hy = e[1] * q[0] + e[5] * q[1] + e[9] * q[2] + e[13], hz = e[2] * q[0] + e[6] * q[1] + e[10] * q[2] + e[14];
      return [M[m] * hx + M[m + 3] * hy + M[m + 6] * hz + M[m + 9], M[m + 1] * hx + M[m + 4] * hy + M[m + 7] * hz + M[m + 10], M[m + 2] * hx + M[m + 5] * hy + M[m + 8] * hz + M[m + 11]];
    });
  }
  const depths = c.restDepth ? null : {};
  let worst = null;
  const j = [0, 0, 0];
  for (const gname of BODY) {
    const G = c.groups[gname];
    if (!G.tris.length) continue;
    // the group's middle line
    let nchain = 0;
    const push = (p) => { chain[nchain * 3] = p[0]; chain[nchain * 3 + 1] = p[1]; chain[nchain * 3 + 2] = p[2]; nchain++; };
    if (gname === 'head') {
      const m = off + B.head * 12, h = c.headMid;
      push([M[m] * h[0] + M[m + 3] * h[1] + M[m + 6] * h[2] + M[m + 9], M[m + 1] * h[0] + M[m + 4] * h[1] + M[m + 7] * h[2] + M[m + 10], M[m + 2] * h[0] + M[m + 5] * h[1] + M[m + 8] * h[2] + M[m + 11]]);
      push([chain[0], chain[1], chain[2]]);
    } else if (gname === 'trunk') {
      for (const b of ['head', 'neck', 'chest', 'spine', 'hips']) push(J(b, j));
      const a = J('thighL', [0, 0, 0]), b = J('thighR', [0, 0, 0]);
      push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    } else {
      const S = gname.slice(-1);
      push(J('thigh' + S, j)); push(J('shin' + S, j));
    }
    // candidates: probes inside the group's box
    let built = false, bx = null;
    const D = depths ? (depths[gname] = new Float32Array(np)) : null;
    const rest = c.restDepth?.[gname];
    const test = (px, py, pz) => {
      if (!built) {
        skinVerts(c, G.verts);
        // (a cheap box first, from the posed vertices)
        bx = buildGrid(c, G);
        built = true;
      }
      if (px < bx.x0 || px > bx.x1 || py < bx.y0 || py > bx.y1 || pz < bx.z0 || pz > bx.z1) return 0;
      const seg = nearOnChain(chain, nchain, px, py, pz, mid);
      const d = depthAt(c, G, px, py, pz, mid[0], mid[1], mid[2]);
      test.seg = seg;
      return d;
    };
    // a rough reach of the group from its middle line: skip probes far from it without posing the group
    const reach = (G.reach ??= groupReach(c, gname));
    for (let k = 0; k < np; k++) {
      const i = c.pv[k] * 3;
      const px = P[i], py = P[i + 1], pz = P[i + 2];
      nearOnChain(chain, nchain, px, py, pz, mid);
      if ((px - mid[0]) ** 2 + (py - mid[1]) ** 2 + (pz - mid[2]) ** 2 > reach * reach) continue;
      let d = test(px, py, pz);
      if (D) { D[k] = d; continue; }
      if (d <= 0) continue;
      d -= rest[k];
      if (d > (worst?.depth ?? 0)) worst = { k, rest: rest[k], depth: d, kind: c.probes[k].kind, side: c.probes[k].side, part: gname === 'trunk' ? TRUNK_SEG[test.seg] : gname === 'head' ? 'head' : 'thigh ' + gname.slice(-1) };
    }
    if (extra && !D) for (const p of extra) {
      nearOnChain(chain, nchain, p[0], p[1], p[2], mid);
      if ((p[0] - mid[0]) ** 2 + (p[1] - mid[1]) ** 2 + (p[2] - mid[2]) ** 2 > reach * reach) continue;
      let d = test(p[0], p[1], p[2]);
      if (d <= 0) continue;
      d += prop.r;
      if (d > (worst?.depth ?? 0)) worst = { depth: d, kind: 'pr', side: prop.side, part: gname === 'trunk' ? TRUNK_SEG[test.seg] : gname === 'head' ? 'head' : 'thigh ' + gname.slice(-1) };
    }
  }
  return { worst, depths };
}

/** How far a group's skin reaches from its middle line in the bind pose (plus a little: the skin stretches). */
function groupReach(c, gname) {
  const G = c.groups[gname], pts = new Float32Array(18);
  let n = 0;
  const push = (p) => { pts[n * 3] = p[0]; pts[n * 3 + 1] = p[1]; pts[n * 3 + 2] = p[2]; n++; };
  if (gname === 'head') { const h = c.rest[c.B.head]; push([h[0] + c.headMid[0], h[1] + c.headMid[1], h[2] + c.headMid[2]]); push([pts[0], pts[1], pts[2]]); }
  else if (gname === 'trunk') { for (const b of ['head', 'neck', 'chest', 'spine', 'hips']) push(c.rest[c.B[b]]); const a = c.rest[c.B.thighL], b = c.rest[c.B.thighR]; push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]); }
  else { const S = gname.slice(-1); push(c.rest[c.B['thigh' + S]]); push(c.rest[c.B['shin' + S]]); }
  let far = 0;
  const o = [0, 0, 0];
  for (const v of G.verts) {
    nearOnChain(pts, n, c.vp[v * 3], c.vp[v * 3 + 1], c.vp[v * 3 + 2], o);
    far = Math.max(far, Math.hypot(c.vp[v * 3] - o[0], c.vp[v * 3 + 1] - o[1], c.vp[v * 3 + 2] - o[2]));
  }
  return far * 1.15 + 0.01;
}

/** Shortest distance between two segments (p1-q1, p2-q2). */
function segSeg(p1, q1, p2, q2) {
  const d1 = [q1[0] - p1[0], q1[1] - p1[1], q1[2] - p1[2]], d2 = [q2[0] - p2[0], q2[1] - p2[1], q2[2] - p2[2]], r = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
  const a = d1[0] ** 2 + d1[1] ** 2 + d1[2] ** 2, e = d2[0] ** 2 + d2[1] ** 2 + d2[2] ** 2, f = d2[0] * r[0] + d2[1] * r[1] + d2[2] * r[2];
  const cc = d1[0] * r[0] + d1[1] * r[1] + d1[2] * r[2], b = d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2];
  const den = a * e - b * b;
  let s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - cc * e) / den)) : 0;
  let t = e > 1e-12 ? (b * s + f) / e : 0;
  if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -cc / (a || 1))); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - cc) / (a || 1))); }
  return Math.hypot(r[0] + d1[0] * s - d2[0] * t, r[1] + d1[1] * s - d2[1] * t, r[2] + d1[2] * s - d2[2] * t);
}

/** A held prop as points along it, in the socket's frame (the pack json's `hold`: axis and reach; else nothing). */
function propOf(info) {
  const h = info.hold;
  if (!h || !h.axis || !h.reach || !/socket_hand_[RL]/.test(h.socket ?? '')) return null;
  const n = Math.hypot(...h.axis), ax = h.axis.map((x) => x / n);
  const pts = [];
  // from the fist's edge (3 cm out) to the working end
  for (let k = 0; k <= 6; k++) { const d = 0.03 + (h.reach - 0.03) * (k / 6); pts.push([ax[0] * d, ax[1] * d, ax[2] * d]); }
  return { side: h.socket.slice(-1), pts, r: 0.008 };
}

// ------------------------------------------------------------------ run
const srv = await serveDist({ art: true, dir: opt('--dist', null) });
const browser = await launch();
const g = await openGame(browser, srv.url, { query: 'place=clips&nosave=1&audit=1&scale=1' });
const page = g.page;
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); for (let i = 0; i < 40; i++) __lt.tick(1 / 30, false); });
await page.waitForFunction(() => window.__pack && window.__clips, null, { timeout: 120000 });

const t0 = Date.now();
const rows = [];   // { who, clip, mm, t, probe, part, phase, eyes }
const fit = {};
for (const who of people) {
  const raw = await page.evaluate(pageMesh, who);
  if (!raw) { console.log(`FAIL  ${who}: no such model`); rows.push({ who, clip: '(model)', mm: 999, t: 0, probe: '', part: 'missing', phase: '' }); continue; }
  const c = prepare(raw);
  fit[who] = { ms: raw.fitMs, clips: Object.values(raw.clips).filter((x) => x.pack).length, guard: raw.guard };
  const names = Object.keys(c.clips).filter((n) => !only || only.includes(n));
  const has = (n) => !!c.clips[n];
  const camDir = [0, Math.sin(EL), Math.cos(EL)];
  for (const clip of names) {
    const info = c.clips[clip];
    const lead = leadOf(clip, has);
    const r = await page.evaluate(pageRun, [who, clip, lead, info.loop, info.length, EL, LEAD_FRAMES, null]);
    const M = unb(r.data, Float32Array);
    const prop = propOf(info);
    const row = { who, clip, mm: 0, t: 0, f: 0, probe: '', part: '', phase: '', eyes: 0, lead, loop: info.loop, len: info.length };
    const endBody = info.loop ? r.back : LEAD_FRAMES + Math.round(info.length * 60);
    const eyeRun = { L: 0, R: 0 };
    for (let f = LEAD_FRAMES; f < r.total; f++) {
      const off = f * c.nb * 12;
      const { worst } = measureFrame(c, M, off, prop);
      if (worst && worst.depth * 1000 > row.mm) {
        Object.assign(row, { mm: worst.depth * 1000, t: (f - LEAD_FRAMES) / 60, f, probe: PROBE_NAME[worst.kind] + ' ' + worst.side, part: worst.part, phase: f < LEAD_FRAMES + 12 ? 'fade in' : f < endBody ? '' : 'fade out' });
      }
      // the eyes: a forearm or hand on the line from an eye to the camera
      const J = (b) => { const m = off + c.B[b] * 12; return [M[m + 9], M[m + 10], M[m + 11]]; };
      for (const E of ['L', 'R']) {
        const eye = J('eye' + E), cam = [eye[0] + camDir[0] * 1.2, eye[1] + camDir[1] * 1.2, eye[2] + camDir[2] * 1.2];
        const eye1 = [eye[0] + camDir[0] * 0.06, eye[1] + camDir[1] * 0.06, eye[2] + camDir[2] * 0.06];
        let covered = false;
        for (const S of ['L', 'R']) {
          const el = J('forearm' + S), wr = J('hand' + S);
          const hd = [wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]], hl = Math.hypot(...hd) || 1, hr = c.armR['ha' + S];
          const tip = [wr[0] + (hd[0] / hl) * hr.len, wr[1] + (hd[1] / hl) * hr.len, wr[2] + (hd[2] / hl) * hr.len];
          if (segSeg(eye1, cam, el, wr) < c.armR['fa' + S].r * 0.85 || segSeg(eye1, cam, wr, tip) < hr.r * 0.85) covered = true;
        }
        eyeRun[E] = covered ? eyeRun[E] + 1 : 0;
        if (eyeRun[E] / 60 > row.eyes) row.eyes = eyeRun[E] / 60;
      }
    }
    if (process.env.NOCLIP_DEBUG && row.mm > 5) {
      // the worst probe: where it is on its bone at rest (along it, and across), what holds it, what it was under at rest
      const { worst } = measureFrame(c, M, row.f * c.nb * 12, prop);
      if (worst && worst.k !== undefined) {
        const v = c.pv[worst.k], S = worst.side;
        const A = c.rest[c.B[(worst.kind === 'up' ? 'upper_arm' : worst.kind === 'fa' ? 'forearm' : 'hand') + S]], Bn = c.rest[c.B[(worst.kind === 'up' ? 'forearm' : 'hand') + S]];
        const d = [Bn[0] - A[0], Bn[1] - A[1], Bn[2] - A[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
        const r = [c.vp[v * 3] - A[0], c.vp[v * 3 + 1] - A[1], c.vp[v * 3 + 2] - A[2]];
        const t = (r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) / l2;
        const w = [0, 1, 2, 3].filter((q) => c.vw[v * 4 + q] > 0).map((q) => `${c.bones[c.vi[v * 4 + q]]} ${c.vw[v * 4 + q].toFixed(2)}`).join(', ');
        console.log(`   debug ${who} ${clip} f${row.f}: ${row.probe} in ${row.part} ${row.mm.toFixed(1)} mm; vertex ${v} at rest (${[0, 1, 2].map((q) => c.vp[v * 3 + q].toFixed(3)).join(', ')}), ${t.toFixed(2)} along its bone, ${(Math.hypot(r[0] - t * d[0], r[1] - t * d[1], r[2] - t * d[2]) * 1000).toFixed(0)} mm off it; weights ${w}; under at rest ${(worst.rest * 1000).toFixed(1)} mm`);
      }
    }
    rows.push(row);
  }
  console.log(`  measured ${who}: ${names.length} clips (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}

// ------------------------------------------------------------------ report
const lines = [];
const out = (s = '') => { lines.push(s); console.log(s); };
const over = (r) => r.mm > SKIN * 1000 + 0.05;
const isLead = (w) => LEADS.includes(w);
const clipsAll = [...new Set(rows.map((r) => r.clip))];
out(`No-clip check: deepest an arm (hand, forearm, outer upper arm, held prop) is under the skin of the head, trunk or a thigh, in mm,`);
out(`on any frame at 60 a second, played through Actor (0.2 s cross-fade in and out, chin tip for a camera 50 degrees above in front).`);
out(`The line: ${SKIN * 1000} mm (the skin margin). "-" = the person does not have the clip. * = over the line.`);
out('');
const col = (w) => w.replace('arianna_gi', 'ari_gi').replace('coach_', 'c_').slice(0, 8).padStart(9);
out('clip'.padEnd(20) + people.map(col).join(''));
for (const clip of clipsAll) {
  const cells = people.map((w) => { const r = rows.find((x) => x.who === w && x.clip === clip); return (r ? r.mm.toFixed(0) + (over(r) ? '*' : ' ') : '- ').padStart(9); });
  out(clip.padEnd(20) + cells.join(''));
}
out('');
out('Per person: pairs over the line / clips, the worst');
for (const w of people) {
  const rs = rows.filter((r) => r.who === w), bad = rs.filter(over).sort((a, b) => b.mm - a.mm);
  out(`  ${w.padEnd(13)} ${String(bad.length).padStart(3)} / ${String(rs.length).padStart(3)}` + (bad.length ? `   worst ${bad[0].clip} ${bad[0].mm.toFixed(0)} mm` : '') + (fit[w] ? `   (pack fitted in ${fit[w].ms.toFixed(0)} ms for ${fit[w].clips} clips)` : ''));
}
out('');
out('Every pair over the line (mm, seconds into the clip, what is in what):');
for (const r of rows.filter(over).sort((a, b) => (isLead(b.who) - isLead(a.who)) || b.mm - a.mm)) {
  out(`  ${isLead(r.who) ? 'LEAD ' : '     '}${r.who.padEnd(13)} ${r.clip.padEnd(20)} ${r.mm.toFixed(1).padStart(6)} mm at ${r.t.toFixed(2).padStart(5)} s  ${r.probe} in ${r.part}${r.phase ? '  (' + r.phase + ')' : ''}`);
}
out('');
out('Eyes: a forearm or hand between the camera and an eye for more than 0.3 s (clips that cover the face on purpose are left out):');
const eyes = rows.filter((r) => r.eyes > 0.3 && !COVERS.test(r.clip)).sort((a, b) => b.eyes - a.eyes);
for (const r of eyes) out(`  ${r.who.padEnd(13)} ${r.clip.padEnd(20)} ${r.eyes.toFixed(2)} s`);
if (!eyes.length) out('  none');
out('');
if (Object.values(fit).some((f) => f.guard)) {
  out('The guard at fit time (ms):');
  for (const [w, f] of Object.entries(fit)) if (f.guard) out(`  ${w.padEnd(13)} ${JSON.stringify(f.guard)}`);
  out('');
}
const badLead = rows.filter((r) => over(r) && isLead(r.who)), badOther = rows.filter((r) => over(r) && !isLead(r.who));
const nLead = rows.filter((r) => isLead(r.who)).length, nOther = rows.length - nLead;
out(`LEADS (${LEADS.filter((w) => people.includes(w)).join(', ')}): ${badLead.length} of ${nLead} clip-character pairs over the line`);
out(`OTHERS: ${badOther.length} of ${nOther} pairs over the line`);
const errs = realErrors(g.log).filter((e) => !e.includes('[art]') && !e.includes('GL Driver Message'));
if (errs.length) out('console errors: ' + errs.slice(0, 3).join(' | '));
if (tableOut) fs.writeFileSync(tableOut, lines.join('\n') + '\n');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ rows, fit, skin: SKIN }, null, 1));

// ------------------------------------------------------------------ pictures of the worst frames
if (shots) {
  const sharp = (await import('sharp')).default;
  const bad = rows.filter(over).sort((a, b) => (isLead(b.who) - isLead(a.who)) || b.mm - a.mm).slice(0, maxPics);
  for (const r of bad) {
    await page.evaluate(pageRun, [r.who, r.clip, r.lead, r.loop, r.len, EL, LEAD_FRAMES, r.f + 1]);
    const bufs = [];
    for (const view of ['game', 'close']) {
      await page.evaluate(([model, view, EL]) => {
        const T = __pack.THREE, sc = __clips.scene, a = window.__nc[model];
        for (const o of [...sc.scene.children]) if (o.name?.startsWith('actor_')) o.removeFromParent();
        sc.paused = true;
        sc.scene.add(a.object);
        a.object.updateMatrixWorld(true);
        const head = a.model.getObjectByName('head').getWorldPosition(new T.Vector3());
        const chest = a.model.getObjectByName('chest').getWorldPosition(new T.Vector3());
        const h = a.sidecar.height ?? 1.2, cam = sc.camera;
        const at = view === 'game' ? chest.clone().lerp(head, 0.5) : chest.clone().lerp(head, 0.6);
        const d = view === 'game' ? 3.4 * h : 2.6 * h;
        if (view === 'game') cam.position.set(at.x, at.y + Math.sin(EL) * d, at.z + Math.cos(EL) * d);
        else cam.position.set(at.x - 0.75 * d, at.y + 0.15 * d, at.z + 0.65 * d);
        cam.lookAt(at);
        cam.updateProjectionMatrix();
        sc.ctx.stage.render(sc.scene, cam);
      }, [r.who, view, EL]);
      bufs.push(await page.screenshot());
    }
    await page.evaluate((model) => window.__nc[model].object.removeFromParent(), r.who);
    const meta = await sharp(bufs[0]).metadata();
    const w = meta.width, hh = meta.height, top = Math.round(hh * 0.18), ch = Math.round(hh * 0.6);
    const tiles = await Promise.all(bufs.map((b) => sharp(b).extract({ left: 0, top, width: w, height: ch }).toBuffer()));
    await sharp({ create: { width: w * 2, height: ch, channels: 3, background: '#fff' } })
      .composite(tiles.map((b, i) => ({ input: b, left: i * w, top: 0 }))).png().toFile(path.join(shots, `worst_${r.clip}_${r.who}.png`));
  }
}

await browser.close();
srv.close();
console.log(`\n${rows.length} clip runs on ${people.length} people in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const failed = flag('--all') ? badLead.length + badOther.length : badLead.length;
console.log(failed ? `FAIL  ${failed} pair${failed === 1 ? '' : 's'} over the line` : 'PASS  nothing over the line');
process.exit(failed || errs.length ? 1 : 0);
