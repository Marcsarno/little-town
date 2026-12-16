// export_shape.mjs: the reference person's surface for the pack baker's keep-out (solve.py `_clear`).
// Writes ref_shape.json next to this file: the bind-pose vertices (thinned) and normals of the head, chest,
// spine, hips, thighs and shins, each relative to its bone's joint, in Blender axes (x = her left,
// -y = forward, z = up), and how thick the forearms and hands are.
//   node blender/people/anim/export_shape.mjs --dist <built folder> [--model arianna]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openGame, serveDist } from '../../../tools/lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const model = opt('--model', 'arianna');
const srv = await serveDist({ art: true, dir: opt('--dist', null) });
const browser = await launch();
const g = await openGame(browser, srv.url, { query: 'place=clips&nosave=1&audit=1&scale=1' });
const page = g.page;
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); for (let i = 0; i < 40; i++) __lt.tick(1 / 30, false); });
await page.waitForFunction(() => window.__clips && window.__pack, null, { timeout: 120000 });
const raw = await page.evaluate(async (model) => {
  const P = window.__pack, T = P.THREE;
  const a = await P.actor(model);
  const meshes = [];
  a.model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const out = { verts: [] };
  const v = new T.Vector3(), n = new T.Vector3();
  for (const m of meshes) {
    const names = m.skeleton.bones.map((b) => b.name);
    out.joints ??= Object.fromEntries(m.skeleton.bones.map((b, i) => { const e = m.skeleton.boneInverses[i].elements; return [b.name, [-e[12], -e[13], -e[14]]]; }));
    const pos = m.geometry.getAttribute('position'), nrm = m.geometry.getAttribute('normal'), si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
    for (let i = 0; i < pos.count; i++) {
      let best = 0, bw = -1, sum = 0;
      for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); sum += w; if (w > bw) { bw = w; best = si.getComponent(i, c); } }
      if (sum <= 0 || bw / sum < 0.5) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      n.fromBufferAttribute(nrm, i).transformDirection(m.bindMatrix);
      out.verts.push([names[best], v.x, v.y, v.z, n.x, n.y, n.z]);
    }
  }
  return out;
}, model);
await browser.close();
srv.close();

const J = raw.joints;
const B = (p) => [+p[0].toFixed(4), +(-p[2]).toFixed(4), +p[1].toFixed(4)];   // glTF -> Blender axes
const PART = { head: 'head', hair1: 'head', hair2: 'head', eyeL: 'head', eyeR: 'head', chest: 'chest', spine: 'spine', hips: 'hips', thighL: 'thighL', thighR: 'thighR', shinL: 'shinL', shinR: 'shinR' };
const THIN = { head: 3, chest: 1, spine: 1, hips: 1, thighL: 1, thighR: 1, shinL: 2, shinR: 2 };
const parts = {};
const count = {};
for (const [bone, x, y, z, nx, ny, nz] of raw.verts) {
  const part = PART[bone];
  if (!part) continue;
  count[part] = (count[part] ?? 0) + 1;
  if (count[part] % THIN[part]) continue;
  const j = J[part];
  (parts[part] ??= []).push([...B([x - j[0], y - j[1], z - j[2]]), ...B([nx, ny, nz])]);
}
// the arm: how far the skin is from the line elbow -> wrist (five stretches), and the hand as a ball
const arm = {};
for (const s of ['L', 'R']) {
  const e = J['forearm' + s], w = J['hand' + s];
  const ax = [w[0] - e[0], w[1] - e[1], w[2] - e[2]], len = Math.hypot(...ax);
  const d = ax.map((x) => x / len);
  const prof = [0, 0, 0, 0, 0];
  for (const [bone, x, y, z] of raw.verts) {
    if (bone !== 'forearm' + s) continue;
    const r = [x - e[0], y - e[1], z - e[2]];
    const t = r[0] * d[0] + r[1] * d[1] + r[2] * d[2];
    const k = Math.max(0, Math.min(4, Math.floor((t / len) * 5)));
    prof[k] = Math.max(prof[k], Math.sqrt(Math.max(0, r[0] ** 2 + r[1] ** 2 + r[2] ** 2 - t * t)));
  }
  const hv = raw.verts.filter((q) => q[0] === 'hand' + s);
  const c = [0, 0, 0];
  for (const q of hv) for (let k = 0; k < 3; k++) c[k] += q[k + 1] / hv.length;
  const rel = [c[0] - w[0], c[1] - w[1], c[2] - w[2]];
  const along = rel[0] * d[0] + rel[1] * d[1] + rel[2] * d[2];
  const rs = hv.map((q) => Math.hypot(q[1] - c[0], q[2] - c[1], q[3] - c[2])).sort((p, q) => p - q);
  // the hand's reach along the forearm's line, both ways from its middle, and across it
  let fwd = 0, back = 0, across = 0;
  for (const q of hv) {
    const r = [q[1] - c[0], q[2] - c[1], q[3] - c[2]];
    const t = r[0] * d[0] + r[1] * d[1] + r[2] * d[2];
    fwd = Math.max(fwd, t); back = Math.max(back, -t);
    across = Math.max(across, Math.sqrt(Math.max(0, r[0] ** 2 + r[1] ** 2 + r[2] ** 2 - t * t)));
  }
  arm[s] = { forearm: +len.toFixed(4), profile: prof.map((x) => +x.toFixed(4)), hand_mid: +along.toFixed(4), hand_off: B(rel), hand_r: +rs[rs.length - 1].toFixed(4), hand_r90: +rs[Math.floor(rs.length * 0.9)].toFixed(4), hand_fwd: +fwd.toFixed(4), hand_back: +back.toFixed(4), hand_across: +across.toFixed(4) };
}
const here = path.dirname(fileURLToPath(import.meta.url));
const out = { _note: `the surface of ${model} at rest, for solve.py's keep-out (written by export_shape.mjs)`, model, parts, arm };
fs.writeFileSync(path.join(here, 'ref_shape.json'), JSON.stringify(out));
console.log('ref_shape.json', Object.entries(parts).map(([k, v]) => k + ':' + v.length).join(' '));
console.log(JSON.stringify(arm, null, 0));
