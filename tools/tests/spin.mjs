// The spin check: does any bone whip round or pile up a turn while a clip plays the way the game plays it?
// (Written after "when she does the bow, her head actually spins in a circle a couple of times": the gym adds
// a bend to the spine, chest and neck on top of `seiza` every frame, and on a bone the clip holds still the
// bend was never taken off again.) Exit code 1 on any hit.
//
//   npx vite build --outDir <dir> --emptyOutDir && node tools/optimize-models.mjs --dir <dir>/models
//   node tools/tests/spin.mjs --dist <dir> [--people a,b] [--only clip,clip] [--json out.json]
//
// How: the page is opened with ?audit=1 (window.__pack hands out real Actors with the clip pack fitted). For
// each person, every clip they have (their own and the pack's) is played THROUGH Actor, 60 frames a second:
// 0.2 s of idle (of `tennis_ready` before a tennis stroke, as on the court), then the clip with the game's cross-fade (loops for a length and a quarter, then back to idle;
// one-shots with playOnce, which fades back to idle by itself), under five cameras, set the way the Actor's own
// camera watch sets them: level; 50 degrees above her in front (the chin tip full on); above to the side; above
// behind; and above while she turns round on the spot (the tip easing in and out). Every frame, every bone's
// turn (in her own frame) is compared with the frame before.
//
//   whip    a bone turns more than 40 degrees in one 1/60 s frame
//   twist   the head is more than 100 degrees away from the chest
//   carry   a turn added to a bone after Actor.update (0.1 rad on every bone, every frame: what the gym's kneeling
//           bow, the shoe store's windmill arms and a sleeper's drooping head do) is still there after the next
//           Actor.update: the bone is not where the clip alone puts it (by more than half a degree). It happens on
//           the bones a clip holds still, because the mixer only writes a bone whose value has changed
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const people = opt('--people', 'arianna,arianna_gi,dad,lilah,coach_dojo').split(',');
const only = opt('--only', null)?.split(',') ?? null;
const WHIP = 40, TWIST = 100, CARRY = 0.5;

async function pageSweep([model, only, WHIP, TWIST, CARRY]) {
  const P = window.__pack, T = P.THREE;
  const first = await P.actor(model);
  if (!first) return null;
  const names = Object.keys(first.sidecar.clips ?? {}).filter((c) => first.has(c) && (!only || only.includes(c)));
  const loops = (c) => { const i = P.info(c); return i ? i.loop : !!first.sidecar.clips[c]?.loop || ['idle', 'walk', 'run', 'sit', 'sleep', 'drive'].includes(c); };
  const lenOf = (c) => P.info(c)?.length ?? first.sidecar.clips[c]?.length ?? 1.5;
  const EL = (50 * Math.PI) / 180, dt = 1 / 60;
  const CASES = [['level', 0, () => 1], ['above in front', EL, () => 1], ['above to the side', EL, () => 0], ['above behind', EL, () => -1], ['above, turning round', EL, (t) => Math.cos(t * Math.PI)]];
  const qo = new T.Quaternion(), qw = new T.Quaternion(), inv = new T.Quaternion();
  // (the angle between two turns; a track's values are not exactly unit length, so divide the lengths out)
  const ang = (A, i, B, j) => {
    const d = Math.abs(A[i] * B[j] + A[i + 1] * B[j + 1] + A[i + 2] * B[j + 2] + A[i + 3] * B[j + 3]);
    const la = Math.hypot(A[i], A[i + 1], A[i + 2], A[i + 3]), lb = Math.hypot(B[j], B[j + 1], B[j + 2], B[j + 3]);
    return (2 * Math.acos(Math.min(1, d / (la * lb || 1))) * 180) / Math.PI;
  };
  const hits = [];
  let frames = 0, N = 0;
  /** One clip under one camera on one actor; `clean` given = the added-turn run, compared with it. Returns the bones' own turns after each update. */
  const run = (a, clip, [cname, el, faceAt], clean) => {
    const bones = [];
    a.model.traverse((o) => { if (o.isBone) bones.push(o); });
    N = bones.length;
    const chest = bones.findIndex((b) => b.name === 'chest'), head = bones.findIndex((b) => b.name === 'head');
    const len = lenOf(clip), loop = loops(clip);
    a.object.position.set(0, 0, 0);
    a.yaw = 0;
    a.viewEl = el;
    a.viewFace = faceAt(0);
    // start the lead-in clip from its first frame, whatever played before
    // (a tennis stroke is played from the court's rest clip, `tennis_ready`, never from `idle`)
    const from = clip === 'idle' ? 'walk' : /^tennis_(?!ready)/.test(clip) && a.has('tennis_ready') ? 'tennis_ready' : 'idle';
    a.play(from === 'idle' ? 'walk' : 'idle', 1, 0);
    a.play(from, 1, 0);
    a.update(0);
    a.snapHead();
    const total = Math.round((0.2 + (loop ? len * 1.25 + 0.4 : len + 0.5)) * 60);
    const local = new Float64Array(total * N * 4);
    let prev = new Float64Array(N * 4), cur = new Float64Array(N * 4), have = false;
    const worst = {};   // kind|bone -> { deg, t }
    const note = (kind, bone, deg, t) => { const k = kind + '|' + bone; if (!worst[k] || deg > worst[k].deg) worst[k] = { deg, t }; };
    for (let f = 0; f < total; f++) {
      const t = f * dt;
      if (f === 12) { if (loop) a.play(clip); else void a.playOnce(clip); }
      if (loop && f === 12 + Math.round(len * 1.25 * 60)) a.play(from);
      a.viewFace = faceAt(t);
      if (cname === 'above, turning round') a.yaw = t * Math.PI;
      a.update(dt);
      for (let i = 0; i < N; i++) bones[i].quaternion.toArray(local, (f * N + i) * 4);
      if (clean) {
        for (let i = 0; i < N; i++) {
          const d = ang(local, (f * N + i) * 4, clean, (f * N + i) * 4);
          // (counted while the clip itself is up, after its fade in: the lead-in and the way back are `idle`'s own run)
          if (d > CARRY && f >= 24 && f < 12 + Math.round(len * (loop ? 1.25 : 1) * 60)) note('carry', bones[i].name, d, t - 0.2);
        }
        // what a place does on top of a clip: a turn on the bones, after the Actor's update, every frame
        for (const b of bones) b.rotateX(0.1);
        continue;
      }
      a.object.updateMatrixWorld(true);
      a.object.getWorldQuaternion(qo);
      inv.copy(qo).invert();
      for (let i = 0; i < N; i++) { bones[i].getWorldQuaternion(qw).premultiply(inv); qw.toArray(cur, i * 4); }
      if (have) for (let i = 0; i < N; i++) { const d = ang(cur, i * 4, prev, i * 4); if (d > WHIP) note('whip', bones[i].name, d, t - 0.2); }
      if (chest >= 0 && head >= 0) { const d = ang(cur, head * 4, cur, chest * 4); if (d > TWIST) note('twist', 'head', d, t - 0.2); }
      [prev, cur] = [cur, prev];
      have = true;
      frames++;
    }
    for (const [k, w] of Object.entries(worst)) { const [kind, bone] = k.split('|'); hits.push({ clip, camera: cname, kind, bone, deg: +w.deg.toFixed(1), t: +w.t.toFixed(3) }); }
    return local;
  };
  for (const clip of names) {
    let clean = null;
    for (const c of CASES) { const l = run(first, clip, c, null); if (c[0] === 'level') clean = l; }
    // the added turn on a person of its own, so one clip's left-overs are not counted against the next
    const b = await P.actor(model, []);
    for (const n of [clip, 'idle', 'walk', 'tennis_ready']) if (!b.has(n)) { const src = first.anim?.sourceClip?.(n); if (src) b.addClips([src], { [n]: { loop: loops(n), chinUp: !first.flatHead?.has(n) } }); }
    run(b, clip, ['added turn', 0, () => 1], clean);
  }
  return { clips: names.length, frames, bones: N, hits };
}

const srv = await serveDist({ art: true, dir: opt('--dist', null) });
const browser = await launch();
const g = await openGame(browser, srv.url, { query: 'place=clips&nosave=1&audit=1&scale=1' });
const page = g.page;
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); for (let i = 0; i < 40; i++) __lt.tick(1 / 30, false); });
await page.waitForFunction(() => window.__pack, null, { timeout: 60000 });

const report = {};
let bad = 0, runs = 0;
for (const who of people) {
  const r = await page.evaluate(pageSweep, [who, only, WHIP, TWIST, CARRY]);
  if (!r) { console.log(`FAIL  ${who}: no such model`); bad++; continue; }
  report[who] = r;
  runs += r.clips;
  // one line per clip and fault: the bones, the worst angle, the cameras it shows under
  const by = new Map();
  for (const h of r.hits) {
    const k = `${h.clip}|${h.kind}`;
    const e = by.get(k) ?? { clip: h.clip, kind: h.kind, bones: new Set(), cams: new Set(), deg: 0, t: 0 };
    e.bones.add(h.bone); e.cams.add(h.camera);
    if (h.deg > e.deg) { e.deg = h.deg; e.t = h.t; }
    by.set(k, e);
  }
  console.log(`${by.size ? 'FAIL' : 'PASS'}  ${who}: ${r.clips} clips, ${r.frames} frames, ${r.bones} bones: ${by.size} hit${by.size === 1 ? '' : 's'}`);
  for (const e of by.values()) {
    bad++;
    const cams = e.cams.size === 5 ? 'every camera' : [...e.cams].join('; ');
    console.log(`      ${e.kind.padEnd(5)} ${e.clip.padEnd(18)} ${[...e.bones].join(',')}  worst ${e.deg} deg at ${e.t} s  (${e.kind === 'carry' ? 'a turn added after the clip stays on these' : cams})`);
  }
}
const errs = realErrors(g.log).filter((e) => !e.includes('[art]') && !e.includes('GL Driver Message'));
if (errs.length) { bad++; console.log('FAIL  console errors: ' + errs.slice(0, 3).join(' | ')); }
if (opt('--json', null)) fs.writeFileSync(opt('--json', null), JSON.stringify(report, null, 1));
await browser.close();
srv.close();
console.log(`\n${runs} clip runs on ${Object.keys(report).length} people; ${bad} hit${bad === 1 ? '' : 's'}`);
process.exit(bad ? 1 : 0);
