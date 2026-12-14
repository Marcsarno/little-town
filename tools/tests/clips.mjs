// Tests for the clip pack (docs/CONTRACTS.md, "Clip pack") and its viewer place `clips`
// (?place=clips&nosave=1), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/clips.mjs --dist <dir> [--shots <dir>] [--only a,b,c,d]
//     [--people arianna,dad] [--clips tennis_forehand,clap]
// a: the viewer opens with no console error; every pack clip is listed and every person below gets every pack clip
// b: the viewer's buttons (clip and person, back and on) are reachable in the thumb zone (assertReachable), the clip
//    name label is at the top; real taps change the clip and the person
// c: for EVERY person x EVERY pack clip: the clip lasts the declared seconds (AnimationClip length, and a one-shot
//    played through Actor.playOnce resolves after that long); the lowest shoe point stays above -2 cm (except clips
//    that lie on the floor); the head stays inside the play rect; hands meet at the clap and the two-handed
//    backhand's contact (the two hands' skins within 3 cm); no console error
// d: the home game never sees the viewer: no __clips hook, and the town's "Where to?" list (town.json) has no `clips`
// --shots: a sample of poses (each person in four clips) and the four buttons
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, assertReachable, layout as colLayout } from '../layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d').split(',');
const dist = opt('--dist', null);
const shots = opt('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });
const PEOPLE = opt('--people', 'arianna,lilah,mom,dad,djadju,babcia').split(',');
const onlyClips = opt('--clips', null)?.split(',') ?? null;

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};
const errorsOf = (log) => realErrors(log).filter((e) => !e.includes('GL Driver Message'));

const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();
let shotN = 0;
const shot = async (page, name) => {
  if (!shots) return;
  const file = `${shots}/clips-${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
};

async function openViewer(size = PHONE, extra = '') {
  const g = await openGame(browser, srv.url, { query: `place=clips&nosave=1${extra}`, ...size });
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); for (let i = 0; i < 40; i++) __lt.tick(1 / 30, false); });
  await g.page.waitForFunction(() => window.__clips, null, { timeout: 120000 });
  await g.page.evaluate(() => __clips.play('arianna', __clips.list().pack[0]));
  return g;
}

const g = await openViewer();
const { page, log } = g;
const list = await page.evaluate(() => __clips.list());
const packClips = onlyClips ?? list.pack;

if (only.includes('a')) {
  check('a: the pack has its 41 clips', list.pack.length === 41, `${list.pack.length}`);
  const missing = PEOPLE.filter((p) => !list.people.includes(p));
  check('a: the viewer has the six people', missing.length === 0, missing.join(', '));
  const lacks = [];
  for (const p of PEOPLE) {
    const has = await page.evaluate(async (p) => {
      const out = [];
      for (const c of __clips.list().pack) { await __clips.play(p, c); if (!__clips.state().has) out.push(c); }
      return out;
    }, p);
    if (has.length) lacks.push(`${p}: ${has.join(',')}`);
  }
  check('a: every person can play every pack clip', lacks.length === 0, lacks.join('; '));
  check('a: no console error opening the viewer', errorsOf(log).length === 0, errorsOf(log).slice(0, 3).join(' | '));
}

if (only.includes('b')) {
  await page.evaluate(() => __clips.play('arianna', 'clap'));
  const lay = await colLayout(page);
  const boxes = await page.evaluate(() => __clips.boxes());
  check('b: four buttons', boxes.length === 4, boxes.map((b) => b.name).join(','));
  const r = await assertReachable(page, boxes, 'clip viewer', { button: true, el: '.pl-clips', throws: false });
  check('b: buttons reachable in the thumb zone', r.ok, r.problems.join('; '));
  const label = await page.evaluate(() => __clips.label());
  check('b: clip name on top', label.text.includes('clap') && label.y + label.h <= lay.playRect.y + lay.playRect.h * 0.25 && label.y >= -0.5,
    JSON.stringify(label));
  const tap = async (name) => {
    const b = (await page.evaluate(() => __clips.boxes())).find((x) => x.name === name);
    await page.mouse.click(lay.column.x + b.x + b.w / 2, lay.column.y + b.y + b.h / 2);
    await page.evaluate(async () => { for (let i = 0; i < 10; i++) { __lt.tick(1 / 30, false); await null; } });
    await page.waitForTimeout(150);
    return page.evaluate(() => __clips.state());
  };
  const s0 = await page.evaluate(() => __clips.state());
  const s1 = await tap('clip+');
  check('b: tapping "next clip" changes the clip', s1.clip !== s0.clip, `${s0.clip} -> ${s1.clip}`);
  const s2 = await tap('clip-');
  check('b: tapping "previous clip" goes back', s2.clip === s0.clip, `${s1.clip} -> ${s2.clip}`);
  const s3 = await tap('who+');
  await page.waitForFunction((p) => __clips.state().person !== p, s2.person, { timeout: 60000 }).catch(() => {});
  const s3b = await page.evaluate(() => __clips.state());
  check('b: tapping "next person" changes the person', s3b.person !== s2.person, `${s2.person} -> ${s3b.person ?? s3.person}`);
  await shot(page, 'buttons');
}

if (only.includes('c')) {
  const fails = { len: [], once: [], sole: [], head: [], hands: [] };
  let n = 0;
  const frame = 1 / 30 + 0.005;
  for (const person of PEOPLE) {
    for (const clip of packClips) {
      const info = list.info[clip];
      const m = await page.evaluate(([p, c]) => __clips.measure(p, c), [person, clip]);
      n++;
      if (m.clipLength === null || Math.abs(m.clipLength - info.length) > frame) fails.len.push(`${person}/${clip} ${m.clipLength} vs ${info.length}`);
      if (!info.lying && m.sole < -0.02) fails.sole.push(`${person}/${clip} ${(m.sole * 100).toFixed(1)}cm at ${m.soleAt.toFixed(2)}s`);
      if (m.headOut > 0) fails.head.push(`${person}/${clip} ${m.headOut} frames`);
      const meet = { clap: 'clap', tennis_backhand: 'contact' }[clip];
      if (meet) {
        const gap = m.gaps[meet];
        const lim = 0.03;
        if (!(gap <= lim)) fails.hands.push(`${person}/${clip} ${(gap * 100).toFixed(1)}cm (limit ${(lim * 100).toFixed(1)})`);
      }
      if (!info.loop) {
        const r = await page.evaluate(([p, c]) => __clips.runOnce(p, c), [person, clip]);
        if (!r.done || Math.abs(r.seconds - info.length) > 0.1) fails.once.push(`${person}/${clip} ${r.done ? r.seconds.toFixed(2) + 's' : 'never'} vs ${info.length}`);
      }
    }
    console.log(`  measured ${person}`);
  }
  check(`c: ${n} clips last their declared length`, fails.len.length === 0, fails.len.slice(0, 6).join('; '));
  check('c: one-shots resolve after their length (Actor.playOnce)', fails.once.length === 0, fails.once.slice(0, 6).join('; '));
  check('c: shoes never more than 2 cm under the floor (standing clips)', fails.sole.length === 0, fails.sole.slice(0, 6).join('; '));
  check('c: the head stays inside the play rect', fails.head.length === 0, fails.head.slice(0, 6).join('; '));
  check('c: hands meet (clap, two-handed backhand)', fails.hands.length === 0, fails.hands.slice(0, 6).join('; '));
  check('c: no console error playing every clip', errorsOf(log).length === 0, errorsOf(log).slice(0, 3).join(' | '));
  if (shots) {
    const sample = ['tennis_forehand', 'clap', 'roll_forward', 'jj_grip_pull_a'];
    for (const person of PEOPLE) {
      for (const clip of sample) {
        const info = list.info[clip];
        const t = Object.values(info.events ?? {})[0] ?? info.length / 2;
        await page.evaluate(([p, c, t]) => __clips.pose(p, c, t, 'q'), [person, clip, t]);
        await shot(page, `${person}-${clip}`);
      }
    }
  }
}
await page.close();

if (only.includes('d')) {
  const h = await openGame(browser, srv.url, { query: 'nosave=1' });
  await h.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); for (let i = 0; i < 60; i++) __lt.tick(1 / 30, false); });
  const hook = await h.page.evaluate(() => typeof window.__clips);
  check('d: the home game has no clip viewer', hook === 'undefined', hook);
  check('d: no console error in the home game', errorsOf(h.log).length === 0, errorsOf(h.log).slice(0, 3).join(' | '));
  const town = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'models', 'town.json'), 'utf8'));
  check('d: "Where to?" (town.json) does not list the viewer', !JSON.stringify(town).includes('"clips"'));
  await h.page.close();
}

await browser.close();
srv.close?.();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
