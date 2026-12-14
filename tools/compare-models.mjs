// Checks that optimized GLBs behave exactly like the originals for the game code (three.js in Node):
//   node tools/compare-models.mjs --opt <outDir>/models [--orig public/models] [--only a,b] [--verbose]
// Per file it asserts: the same node names (and counts); every node's local transform equal and its world
// position within 1 mm; the same material names per mesh (and the same colour/roughness values); vertex
// colours present where they were; the same vertex / triangle counts; the same distributions of positions
// (sorted, within 1 mm), colours, normals and skin weights per mesh (the vertex ORDER may change, the
// values may not); the same skin bone names, order and inverse bind matrices; the same clip names,
// durations and track names, and sampled clip values (position 1 mm, rotation 0.2 degrees); bounding
// boxes (per mesh and whole model) within 2 mm; the same custom properties (extras) on every node.
// Exit code 1 if anything is outside the tolerance.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const origDir = path.resolve(opt('--orig', path.join(ROOT, 'public/models')));
const optDir = opt('--opt') ? path.resolve(opt('--opt')) : null;
if (!optDir) { console.error('usage: node tools/compare-models.mjs --opt <outDir>/models [--orig public/models] [--only a,b]'); process.exit(2); }
const only = opt('--only')?.split(',') ?? null;
const verbose = args.includes('--verbose');

const TOL_POS = 0.001, TOL_BOX = 0.002, TOL_COL = 0.004, TOL_NRM = 0.03, TOL_W = 0.002, TOL_ROT = 0.2 * Math.PI / 180;

async function load(file) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const buf = fs.readFileSync(file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new Promise((res, rej) => loader.parse(ab, '', res, rej));
  gltf.scene.updateMatrixWorld(true);
  return gltf;
}

const sortedComponents = (attr, k) => {
  const out = new Float64Array(attr.count);
  for (let i = 0; i < attr.count; i++) out[i] = attr.getComponent(i, k);
  return out.sort();
};
const maxDiffSorted = (a, b) => {
  if (a.length !== b.length) return Infinity;
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
};
const fmt = (v) => (Number.isFinite(v) ? v.toExponential(2) : String(v));

function compare(a, b) {
  const bad = [];
  const fail = (m) => bad.push(m);
  // nodes
  const names = (g) => { const m = new Map(); g.scene.traverse((o) => m.set(o.name, [...(m.get(o.name) ?? []), o])); return m; };
  const na = names(a), nb = names(b);
  const setA = [...na.keys()].sort().join('|'), setB = [...nb.keys()].sort().join('|');
  if (setA !== setB) fail(`node name sets differ: only in original ${[...na.keys()].filter((k) => !nb.has(k)).slice(0, 5)}, only in optimized ${[...nb.keys()].filter((k) => !na.has(k)).slice(0, 5)}`);
  let nodes = 0, worstPos = 0, worstLocal = 0;
  const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s1 = new THREE.Vector3(), s2 = new THREE.Vector3();
  for (const [name, la] of na) {
    const lb = nb.get(name);
    if (!lb) continue;
    if (la.length !== lb.length) { fail(`node "${name}" appears ${la.length}x vs ${lb.length}x`); continue; }
    la.forEach((x, i) => {
      const y = lb[i];
      nodes++;
      x.matrixWorld.decompose(p1, q1, s1);
      y.matrixWorld.decompose(p2, q2, s2);
      worstPos = Math.max(worstPos, p1.distanceTo(p2));
      worstLocal = Math.max(worstLocal, x.position.distanceTo(y.position), x.scale.distanceTo(y.scale), 2 * Math.acos(Math.min(1, Math.abs(x.quaternion.dot(y.quaternion)))));
      if ((x.parent?.name ?? '') !== (y.parent?.name ?? '')) fail(`node "${name}" has another parent`);
      if (x.visible !== y.visible) fail(`node "${name}" visible differs`);
      if (x.type !== y.type) fail(`node "${name}" type ${x.type} vs ${y.type}`);
      if (JSON.stringify(x.userData) !== JSON.stringify(y.userData)) fail(`node "${name}" custom properties differ`);
    });
  }
  if (worstPos > TOL_POS) fail(`world position moved by ${fmt(worstPos)} m`);
  if (worstLocal > 1e-4) fail(`a local transform changed by ${fmt(worstLocal)}`);
  // meshes
  const meshes = (g) => { const l = []; g.scene.traverse((o) => { if (o.isMesh) l.push(o); }); return l; };
  const ma = meshes(a), mb = meshes(b);
  if (ma.length !== mb.length) fail(`mesh count ${ma.length} vs ${mb.length}`);
  let worstBox = 0, worstCol = 0, worstNrm = 0, worstPosD = 0, worstW = 0, verts = 0;
  const key = (m) => `${m.name}#${[...na.get(m.name)].indexOf(m)}`;
  const byName = new Map(mb.map((m) => [key({ name: m.name, ...{} }) && m.name + '#' + nb.get(m.name).indexOf(m), m]));
  for (const x of ma) {
    const y = byName.get(x.name + '#' + na.get(x.name).indexOf(x));
    if (!y) { fail(`mesh "${x.name}" missing`); continue; }
    const mat = (m) => (Array.isArray(m.material) ? m.material : [m.material]);
    const mx = mat(x), my = mat(y);
    if (mx.map((m) => m.name).join('|') !== my.map((m) => m.name).join('|')) fail(`mesh "${x.name}" materials ${mx.map((m) => m.name)} vs ${my.map((m) => m.name)}`);
    mx.forEach((m, i) => {
      const n = my[i];
      if (!n) return;
      if (m.color && !m.color.equals(n.color)) fail(`material "${m.name}" colour differs`);
      if (Math.abs((m.roughness ?? 0) - (n.roughness ?? 0)) > 1e-6 || Math.abs((m.metalness ?? 0) - (n.metalness ?? 0)) > 1e-6) fail(`material "${m.name}" roughness/metalness differ`);
      if (Math.abs((m.emissiveIntensity ?? 0) - (n.emissiveIntensity ?? 0)) > 1e-6) fail(`material "${m.name}" emissive differs`);
    });
    if (!!x.isSkinnedMesh !== !!y.isSkinnedMesh) fail(`mesh "${x.name}" skinned differs`);
    const gx = x.geometry, gy = y.geometry;
    const attrs = (g) => Object.keys(g.attributes).sort().join(',');
    if (attrs(gx) !== attrs(gy)) fail(`mesh "${x.name}" attributes ${attrs(gx)} vs ${attrs(gy)}`);
    if (!!gx.getAttribute('color') !== !!gy.getAttribute('color')) fail(`mesh "${x.name}" vertex colours lost`);
    const px = gx.getAttribute('position'), py = gy.getAttribute('position');
    if (px.count !== py.count) { fail(`mesh "${x.name}" vertex count ${px.count} vs ${py.count}`); continue; }
    const ix = gx.index?.count ?? px.count, iy = gy.index?.count ?? py.count;
    if (ix !== iy) fail(`mesh "${x.name}" index count ${ix} vs ${iy}`);
    verts += px.count;
    gx.computeBoundingBox(); gy.computeBoundingBox();
    const bx = gx.boundingBox, by = gy.boundingBox;
    worstBox = Math.max(worstBox, bx.min.distanceTo(by.min), bx.max.distanceTo(by.max));
    for (let k = 0; k < 3; k++) worstPosD = Math.max(worstPosD, maxDiffSorted(sortedComponents(px, k), sortedComponents(py, k)));
    const cx = gx.getAttribute('color'), cy = gy.getAttribute('color');
    if (cx && cy) for (let k = 0; k < Math.min(cx.itemSize, 3); k++) worstCol = Math.max(worstCol, maxDiffSorted(sortedComponents(cx, k), sortedComponents(cy, k)));
    const nx = gx.getAttribute('normal'), ny = gy.getAttribute('normal');
    if (nx && ny) for (let k = 0; k < 3; k++) worstNrm = Math.max(worstNrm, maxDiffSorted(sortedComponents(nx, k), sortedComponents(ny, k)));
    const wx = gx.getAttribute('skinWeight'), wy = gy.getAttribute('skinWeight');
    if (wx && wy) for (let k = 0; k < 4; k++) worstW = Math.max(worstW, maxDiffSorted(sortedComponents(wx, k), sortedComponents(wy, k)));
    const jx = gx.getAttribute('skinIndex'), jy = gy.getAttribute('skinIndex');
    if (jx && jy) {
      // the joints actually used (index with a weight): same multiset
      const used = (j, w) => { const c = new Map(); for (let i = 0; i < j.count; i++) for (let k = 0; k < 4; k++) if (w.getComponent(i, k) > 0.001) c.set(j.getComponent(i, k), (c.get(j.getComponent(i, k)) ?? 0) + 1); return [...c.entries()].sort((p, q) => p[0] - q[0]).join(';'); };
      if (used(jx, wx) !== used(jy, wy)) fail(`mesh "${x.name}" joints used differ`);
    }
    if (x.isSkinnedMesh && y.isSkinnedMesh) {
      const bn = (s) => s.bones.map((b) => b.name).join('|');
      if (bn(x.skeleton) !== bn(y.skeleton)) fail(`mesh "${x.name}" bone names/order differ`);
      x.skeleton.boneInverses.forEach((m, i) => {
        const n = y.skeleton.boneInverses[i];
        if (n) for (let e = 0; e < 16; e++) if (Math.abs(m.elements[e] - n.elements[e]) > 1e-5) { fail(`mesh "${x.name}" boneInverse ${i} differs`); break; }
      });
    }
  }
  if (worstBox > TOL_BOX) fail(`mesh bounding box moved by ${fmt(worstBox)} m`);
  if (worstPosD > TOL_POS) fail(`vertex positions moved by ${fmt(worstPosD)} m`);
  if (worstCol > TOL_COL) fail(`vertex colours changed by ${fmt(worstCol)}`);
  if (worstNrm > TOL_NRM) fail(`normals changed by ${fmt(worstNrm)}`);
  if (worstW > TOL_W) fail(`skin weights changed by ${fmt(worstW)}`);
  const ba = new THREE.Box3().setFromObject(a.scene, true), bb = new THREE.Box3().setFromObject(b.scene, true);
  const worldBox = ba.isEmpty() && bb.isEmpty() ? 0 : Math.max(ba.min.distanceTo(bb.min), ba.max.distanceTo(bb.max));
  if (worldBox > TOL_BOX) fail(`model bounding box moved by ${fmt(worldBox)} m`);
  // animation
  const ca = new Map(a.animations.map((c) => [c.name, c])), cb = new Map(b.animations.map((c) => [c.name, c]));
  if ([...ca.keys()].sort().join('|') !== [...cb.keys()].sort().join('|')) fail(`clip names differ`);
  let worstClipP = 0, worstClipR = 0, worstDur = 0, tracks = 0;
  for (const [name, c] of ca) {
    const d = cb.get(name);
    if (!d) continue;
    worstDur = Math.max(worstDur, Math.abs(c.duration - d.duration));
    const tn = (cl) => cl.tracks.map((t) => t.name).sort().join('|');
    if (tn(c) !== tn(d)) { fail(`clip "${name}" track names differ (${c.tracks.length} vs ${d.tracks.length})`); continue; }
    const tb = new Map(d.tracks.map((t) => [t.name, t]));
    for (const t of c.tracks) {
      tracks++;
      const u = tb.get(t.name);
      const ia = t.createInterpolant(), ib = u.createInterpolant();
      const n = 60;
      for (let i = 0; i <= n; i++) {
        const time = (c.duration * i) / n;
        const va = ia.evaluate(time), vb = ib.evaluate(time);
        if (t.name.endsWith('.quaternion')) {
          q1.fromArray(va).normalize(); q2.fromArray(vb).normalize();
          worstClipR = Math.max(worstClipR, 2 * Math.acos(Math.min(1, Math.abs(q1.dot(q2)))));
        } else {
          let m = 0;
          for (let k = 0; k < va.length; k++) m = Math.max(m, Math.abs(va[k] - vb[k]));
          worstClipP = Math.max(worstClipP, t.name.endsWith('.scale') ? m * 0.5 : m);
        }
      }
    }
  }
  if (worstDur > 1e-6) fail(`clip duration changed by ${fmt(worstDur)} s`);
  if (worstClipP > TOL_POS) fail(`clip translation/scale values off by ${fmt(worstClipP)}`);
  if (worstClipR > TOL_ROT) fail(`clip rotation off by ${(worstClipR * 180 / Math.PI).toFixed(3)} degrees`);
  const stats = { nodes, meshes: ma.length, verts, clips: ca.size, tracks, worstPos, worstBox: Math.max(worstBox, worldBox), worstCol, worstNrm, worstW, worstPosD, worstClipP, worstClipR: worstClipR * 180 / Math.PI };
  return { bad, stats };
}

let failed = 0, files = 0;
for (const f of fs.readdirSync(origDir).filter((f) => f.endsWith('.glb')).sort()) {
  if (only && !only.includes(f.replace(/\.glb$/, ''))) continue;
  if (!fs.existsSync(path.join(optDir, f))) { console.log(`FAIL  ${f}  -- missing in ${optDir}`); failed++; continue; }
  files++;
  try {
    const a = await load(path.join(origDir, f)), b = await load(path.join(optDir, f));
    const { bad, stats: s } = compare(a, b);
    const same = fs.readFileSync(path.join(origDir, f)).equals(fs.readFileSync(path.join(optDir, f)));
    if (bad.length) failed++;
    console.log(`${bad.length ? 'FAIL' : 'PASS'}  ${f.padEnd(20)}${same ? ' (identical file)' : ''}`
      + (verbose || bad.length ? `  nodes ${s.nodes} meshes ${s.meshes} verts ${s.verts} clips ${s.clips}/${s.tracks} tracks | world pos ${fmt(s.worstPos)} box ${fmt(s.worstBox)} vtx ${fmt(s.worstPosD)} col ${fmt(s.worstCol)} nrm ${fmt(s.worstNrm)} w ${fmt(s.worstW)} clipP ${fmt(s.worstClipP)} clipR ${s.worstClipR.toFixed(3)}deg` : ''));
    for (const m of bad) console.log(`        - ${m}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${f}  -- ${e.message}`);
  }
}
console.log(`${files - failed}/${files} files within tolerance`);
process.exit(failed ? 1 : 0);
