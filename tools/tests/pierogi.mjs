// The pierogi with Babcia session (docs/PIEROGI.md) in headless Chromium: the opening quest at its cook step, the
// quest-only station 'pierogi' started, every step done (a real tap on its target where it is a tap, the step hook
// otherwise), a picture at each step's start and in the middle of what follows. Checks: the station starts, every
// step's target is on screen, it runs to its end, the quest moves on to "give", no errors.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/pierogi.mjs --dist <dir> [--shots <dir>] [--every]
// --every: a picture at the start and the middle of every step (else every third step and the chapter starts).
// --from N --to M: pictures only for steps N..M, and the run stops after step M (for a quick look at a few steps).
// --url URL: play the live build at that link (with --from/--to, a quick live check).
// --stove: Djadju's Snore's short version (only the stove part), in place of the opening quest's whole session.
// --snore-first: Djadju's Snore's cook step on a save that never made pierogi from scratch: it must be the whole session.
// --hands: the stove steps done with real finger moves (drag each pierogi to the pot, stir round, drag the floaters to
//   the pan, swipe up to flip, swipe to the plate, swirl the sour cream, rub the dill on); each must finish its step.
import fs from 'node:fs';
import { launch, serveDist } from '../lib.mjs';
import { PHONE, layout, toClient } from '../layout.mjs';
import { openFlowGame, reloadGame } from './flow-lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const dist = opt('--dist', null);
const shots = opt('--shots', null);
const every = args.includes('--every');
const mids = +opt('--mids', 0);   // --mids N: N more pictures, 0.5 s apart, after each mid one (to see an animation through)
// --from N --to M (a look at a few steps): pictures only for steps N..M, and the run stops after step M
const from = +opt('--from', 0), to = +opt('--to', 1e9);
if (shots) fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  return ok;
};

// --url: play a live build (the link) in place of a local one
const liveUrl = opt('--url', null);
const srv = liveUrl ? { url: liveUrl, close() {} } : await serveDist({ art: true, dir: dist });
const browser = await launch();
const { page, log } = await openFlowGame(browser, srv.url, { width: PHONE.width, height: PHONE.height, scale: 2 });
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
// game time with real event-loop turns (the props file loads over the network)
const tick = (s) => page.evaluate(async (s) => {
  let n = 0;
  for (let t = 0; t < s - 1e-9; t += 1 / 30) { __lt.tick(1 / 30, false); if (++n % 6 === 0) await new Promise((r) => setTimeout(r, 4)); else await null; }
}, s);
const st = () => page.evaluate(() => __lt.state());
let shotN = 0;
const shot = async (name) => {
  if (!shots) return;
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${String(++shotN).padStart(3, '0')}-${name}.png`;
  await page.screenshot({ path: file });
};
// the family loaded
for (let i = 0; i < 60; i++) {
  await tick(0.5);
  const f = await page.evaluate(() => (__lt.state().scene === 'home' ? __lt.family(false) : []));
  if (f.length >= 3 && f.every((m) => m.loaded)) break;
}
// the opening quest's first step (the whole session); --stove: Djadju's Snore's cook step (the stove part only)
const stove = args.includes('--stove'), snoreFirst = args.includes('--snore-first');
await page.evaluate(([stove, snoreFirst]) => __lt.setQuests(stove || snoreFirst
  ? { done: snoreFirst ? ['shoe', 'cookies', 'socks'] : ['pierogi', 'shoe', 'cookies', 'socks'], keepsakes: [], active: { id: 'snore', step: 2, got: [], replay: false, day: 1 } }
  : { done: [], keepsakes: [], active: { id: 'pierogi', step: 0, got: [], replay: false, day: 1 } }), [stove, snoreFirst]);
// the grandparents are in the house on a quest of theirs: a reload with the quest on brings them
await reloadGame(page);
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
for (let i = 0; i < 60; i++) {
  await tick(0.5);
  const f = await page.evaluate(() => (__lt.state().scene === 'home' ? __lt.family(false) : []));
  if (f.some((m) => m.id === 'babcia') && f.every((m) => m.loaded)) break;
}
check('Babcia is home', (await page.evaluate(() => __lt.family(false))).some((m) => m.id === 'babcia'));
await tick(1);
// the step's own line ("The smell will wake him!"): tapped away, as she would
for (let n = 0; n < 12; n++) {
  const h = (await page.evaluate(() => __lt.quests())).home;
  if (!h?.talking) { await tick(0.4); if (!(await page.evaluate(() => __lt.quests())).home?.talking) break; continue; }
  await page.waitForTimeout(450);
  const l = await layout(page);
  const c = toClient(l, l.width / 2, l.playRect.y + l.playRect.h * 0.3);
  await page.mouse.click(c.x, c.y);
  await tick(0.3);
}
const started = await page.evaluate(() => __lt.startStation('pierogi'));
check('the pierogi station starts', started === true);
let a = null;
for (let t = 0; t < 30; t += 0.5) {
  await tick(0.5);
  a = (await st()).stations.active;
  if (a?.phase === 'steps') break;
}
check('it reaches its steps', a?.phase === 'steps', JSON.stringify(a));
const steps = a?.steps ?? 0;
console.log(`  ${steps} steps`);
if (stove) check('the stove version is the short one', steps > 0 && steps < 15, `${steps} steps`);
if (snoreFirst || !stove) check('it is the whole session (mashing and dough first)', steps >= 20, `${steps} steps`);
// --hands: real finger moves for the stove's steps (game px in, the page's mouse out)
const hands = args.includes('--hands');
const handMissed = [];
const STOVE = { pot: [6.86, 0.95, -5.505], pan: [6.54, 0.83, -5.505], plate: [6.1, 0.9, -5.45] };
const scr = (k) => page.evaluate((v) => __lt.stationScreen(v[0], v[1], v[2]), STOVE[k]);
const mid = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
async function path(pts, dt = 1 / 30) {
  const lay = await layout(page);
  const cl = (p) => toClient(lay, p.x, p.y);
  let c = cl(pts[0]);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  for (const p of pts.slice(1)) { c = cl(p); await page.mouse.move(c.x, c.y); await tick(dt); }
  await page.mouse.up();
}
const line = (a, b, n = 14) => Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }));
const ring = (c, r0, r1, turns, n = 60) => Array.from({ length: n + 1 }, (_, i) => {
  const k = i / n, a = k * turns * Math.PI * 2, r = r0 + (r1 - r0) * k;
  return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r * 0.8 };
});
const stepNow = async () => (await st()).stations.active;
/** The stove steps by their words; true when there was a move for it. */
async function handsFor(cap) {
  if (/^drop them in/i.test(cap) || /^scoop them out/i.test(cap)) {
    const to = await scr(/^drop/i.test(cap) ? 'pot' : 'pan');
    for (let n = 0; n < 4; n++) {
      const t = await page.evaluate(() => __lt.stationTarget());
      if (!t?.boxes?.length || t.phase !== 'steps') break;
      await path(line(mid(t.boxes[0]), to));
      await tick(0.6);
    }
    return true;
  }
  if (/^stir round/i.test(cap)) { await path(ring(await scr('pot'), 36, 36, 2.3)); return true; }
  if (/flip/i.test(cap)) { const p = await scr('pan'); await path(line(p, { x: p.x, y: p.y - 150 }, 8)); return true; }
  if (/^onto the plate/i.test(cap)) {
    const t = await page.evaluate(() => __lt.stationTarget()), p = await scr('pan');
    await path(line(p, { x: p.x + t.dir.x * 150, y: p.y + t.dir.y * 150 }, 8));
    return true;
  }
  if (/sour cream/i.test(cap)) { await path(ring(await scr('plate'), 8, 44, 2.5, 90)); return true; }
  if (/dill/i.test(cap)) {
    const c = await scr('plate');
    const pts = [];
    for (let i = 0; i <= 80; i++) pts.push({ x: c.x + Math.sin(i * 0.35) * 40, y: c.y - 30 + i * 0.75 });
    await path(pts);
    return true;
  }
  return false;
}
const off = [];
let last = -1, guard = 0;
while (a && (a.phase === 'steps' || a.phase === 'react') && guard++ < 600) {
  const i = a.step;
  if (a.phase === 'steps' && i !== last) {
    last = i;
    await tick(i >= from ? 0.7 : 0.1);
    const hint = await page.evaluate(() => __lt.hint());
    const cap = (hint?.caption ?? '').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    const t = await page.evaluate(() => __lt.stationTarget());
    const lay = await layout(page);
    const box = t?.boxes?.[0];
    if (box) {
      const pr = lay.playRect, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      const inside = cx >= pr.x && cx <= pr.x + pr.w && cy >= pr.y && cy <= pr.y + pr.h;
      if (!inside) off.push(`${i} ${hint?.caption}`);
    }
    const pics = i >= from && i <= to;
    if (pics && (every || i % 3 === 0)) await shot(`s${String(i).padStart(2, '0')}-${cap}`);
    if (hands && await handsFor(hint?.caption ?? '')) {
      await tick(0.4);
      const a2 = await stepNow();
      if (a2?.step === i && a2.phase === 'steps') { handMissed.push(`${i} ${hint?.caption}`); await page.evaluate(() => __lt.stationStep()); }
    } else if (t && t.kind === 'tap' && box) {
      const c = toClient(lay, box.x + box.w / 2, box.y + box.h / 2);
      await page.mouse.click(c.x, c.y);
      await tick(0.3);
      const a2 = (await st()).stations.active;
      if (a2?.step === i && a2.phase === 'steps') await page.evaluate(() => __lt.stationStep());
    } else await page.evaluate(() => __lt.stationStep());
    await tick(0.45);
    if (pics && every) await shot(`s${String(i).padStart(2, '0')}-mid`);
    if (pics) for (let n = 2; n < 2 + mids; n++) { await tick(0.5); await shot(`s${String(i).padStart(2, '0')}-mid${n}`); }
    if (i >= to) break;
    if (i === steps - 1) { await tick(2.4); await shot('finale'); }
  }
  await tick(0.3);
  a = (await st()).stations.active;
}
check('every step\'s target is on screen', !off.length, off.slice(0, 6).join(' | '));
if (hands) check('every stove step was done by the finger moves alone', !handMissed.length, handMissed.join(' | '));
if (to < 1e9) { await browser.close(); srv.close?.(); process.exit(off.length ? 1 : 0); }
for (let t = 0; t < 12 && (await st()).stations.active; t += 0.5) {
  const b = (await st()).stations.active;
  if (b?.phase === 'free') { await shot('done'); await page.evaluate(() => __lt.press('back')); }
  await tick(0.5);
}
check('the station ran to its end', !(await st()).stations.active, JSON.stringify((await st()).stations.active));
await tick(1.5);
const q = await page.evaluate(() => __lt.quests());
check('the quest moved on to its give step', q.active?.stepId === 'give', JSON.stringify(q.active));
await shot('after');
const errs = log.errors.filter((e) => !e.includes('GL Driver Message') && !/status of 404/.test(e));
check('no errors', !errs.length, errs.slice(0, 4).join(' | '));
await browser.close();
srv.close?.();
const bad = results.filter((r) => !r.ok).length;
console.log(`${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
