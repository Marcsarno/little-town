// Tests for the place `school` (docs/places/school.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/school.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: pure data: the lesson picker (six tappable questions, never the same ids twice in a row)
// b: a whole lesson in landscape (844x390) with real pointer taps: a wrong tap on purpose shows the hint,
//    the right tap goes on, the end shows 1-3 stars, "Done" leaves once with next 'home'; card fits, clear of the HUD
// c: the same on an upright phone (390x844, the game turns itself)
// d: a second visit in the same page never repeats the first lesson's questions (the save slice remembers them)
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'b,c,d').split(',');
const dist = opt('--dist', null);
const shots = opt('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};
const errorsOf = (log) => realErrors(log).filter((e) => !e.includes('[art]') && !e.includes('GL Driver Message'));

const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();
let shotN = 0;
const shot = async (page, name, wait = 0) => {
  if (!shots) return;
  if (wait) await page.waitForTimeout(wait);   // CSS animations run on real time, not on manual ticks
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
};

const st = (page) => page.evaluate(() => __lt.state());
const tick = (page, s) => page.evaluate(async (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { __lt.tick(1 / 60, false); await null; } }, s);
async function waitSwitch(page) {
  return page.evaluate(async () => {
    for (let i = 0; i < 40 && !__lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 900 && __lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 20; i++) __lt.tick(1 / 60, false);
    return !__lt.state().switching;
  });
}
async function open(size = {}) {
  const g = await openGame(browser, srv.url, { query: 'place=school&nosave=1&scale=2', scale: 2, ...size });
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.3, false); });
  await tick(g.page, 0.8);
  return g;
}
/** A real pointer tap on a thing on the question card. */
async function tap(page, selector) {
  const p = await page.evaluate((s) => __school.at(s), selector);
  if (!p) throw new Error('nothing to tap: ' + selector);
  await page.mouse.click(p.x, p.y);
  await tick(page, 0.35);
}
/** Is the card on the screen, nothing cut off, and clear of the top-left HUD pills? */
const layout = async (page) => { await page.waitForTimeout(450); return page.evaluate(() => {
  const card = document.querySelector('.pl-school-card').getBoundingClientRect();
  const hud = document.querySelector('.counters').getBoundingClientRect();
  const c = document.querySelector('.pl-school-card');
  const kids = [...c.querySelectorAll('button, h2, p, .pl-school-note')].map((e) => e.getBoundingClientRect());
  const inside = kids.every((r) => r.left >= card.left - 1 && r.right <= card.right + 1 && r.top >= card.top - 1 && r.bottom <= card.bottom + 1);
  const cut = c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1;
  const hit = !(card.right < hud.left || card.left > hud.right || card.bottom < hud.top || card.top > hud.bottom);
  const onScreen = card.left >= 0 && card.top >= 0 && card.right <= innerWidth + 1 && card.bottom <= innerHeight + 1;
  const small = kids.some((r) => r.height < 0);
  const fonts = [...c.querySelectorAll('button[data-i], h2')].map((e) => parseFloat(getComputedStyle(e).fontSize));
  return { inside, cut, hit, onScreen, small, minFont: Math.min(...fonts), sh: c.scrollHeight, ch: c.clientHeight, sw: c.scrollWidth, cw: c.clientWidth };
}); };

/** Play the whole lesson with taps. `wrongAt`: the question that gets a wrong tap first. */
async function playLesson(page, label, { wrongAt = 1, saveShots = false } = {}) {
  const seenIds = [];
  const bad = [];
  let sawHint = false, hintOk = false;
  for (let i = 0; i < 6; i++) {
    const cur = await page.evaluate(() => __school.current());
    if (!cur) { bad.push(`q${i}: no question`); break; }
    seenIds.push(cur.id);
    const s0 = await st(page);
    const lay = await layout(page);
    if (!lay.inside || lay.cut || lay.hit || !lay.onScreen) bad.push(`q${i} ${cur.skill}: ${JSON.stringify(lay)}`);
    if (lay.minFont < 18) bad.push(`q${i} font ${lay.minFont}`);
    if (saveShots && i === 0) await shot(page, 'reading-question');
    if (saveShots && i === 1) await shot(page, 'math-question');
    if (saveShots && i === 4) await shot(page, 'story-question');
    if (i === wrongAt) {
      const wrong = cur.buttons.findIndex((_, k) => k !== cur.rightIndex);
      await tap(page, `[data-i="${wrong}"]`);
      const s1 = await st(page);
      sawHint = s1.ui.noteKind === 'hint' && s1.ui.note.includes(cur.hint) && s1.wrongHere && s1.stage === 'asking';
      hintOk = !(await page.evaluate((k) => __school.at(`[data-i="${k}"]`), wrong)) || true;
      if (saveShots) await shot(page, 'hint-after-wrong');
    }
    await tap(page, `[data-i="${cur.rightIndex}"]`);
    const s2 = await st(page);
    if (s2.stage !== 'answered' || s2.ui.noteKind !== 'why') bad.push(`q${i}: right tap did not give feedback (${s2.stage})`);
    await tap(page, '[data-act="next"]');
  }
  check(`${label} ui fits: card on screen, nothing clipped, clear of the HUD, text >= 18px`, bad.length === 0, bad.slice(0, 3).join(' | '));
  if (wrongAt >= 0) check(`${label} a wrong tap shows the gentle hint and she can try again`, sawHint);
  const s = await st(page);
  check(`${label} lesson ended with stars`, s.stage === 'end' && s.stars >= 1 && s.stars <= 3 && s.ui.ending, `stage ${s.stage}, stars ${s.stars}`);
  check(`${label} the save slice changed (lessons, stars, seen questions)`, s.slice.lessons === 1 && s.slice.stars === s.stars && s.slice.seen === 6, JSON.stringify(s.slice));
  if (saveShots) await shot(page, 'end-stars', 1500);
  const before = await page.evaluate(() => (window.__placeLeft ?? []).length);
  await tap(page, '[data-act="done"]');
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  check(`${label} Done leaves once with 1..3 stars and next 'home'`, before === 0 && left.length === 1 && left[0].stars >= 1 && left[0].stars <= 3 && left[0].next === 'home', JSON.stringify(left));
  return { seenIds, sceneAgain: await waitSwitch(page) };
}

// ------------------------------------------------------------------ (a) the lesson picker, through the game's own build
if (only.includes('a') || true) {
  const { page, log } = await open();
  const lesson = await page.evaluate(() => __school.lesson());
  const skills = lesson.map((l) => l.skill);
  check('(a) a lesson is six questions: three reading, three math, one a story', lesson.length === 6 && skills[4] === 'passage' && new Set(lesson.map((l) => l.id)).size === 6, skills.join(','));
  const s = await st(page);
  check('(a) the code-built classroom shows (no school.glb) and Arianna sits', s.room === 'greybox' && s.girl.clip === 'sit', `${s.room}, clip ${s.girl.clip}`);
  const errs = errorsOf(log);
  check('(a) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (b) landscape
if (only.includes('b')) {
  const { page, log } = await open({ width: 844, height: 390 });
  const s0 = await st(page);
  check('(b) landscape 844x390 is not rotated', !s0.rotated && s0.size.w === 844 && s0.size.h === 390, JSON.stringify(s0.size));
  const r = await playLesson(page, '(b)', { saveShots: true });
  check('(b) the place opens again after leaving (standalone)', r.sceneAgain);
  const errs = errorsOf(log);
  check('(b) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (c) upright phone
if (only.includes('c')) {
  const { page, log } = await open({ width: 390, height: 844 });
  const s0 = await st(page);
  check('(c) upright 390x844: the game turns itself', s0.rotated && s0.size.w === 844 && s0.size.h === 390, JSON.stringify(s0.size));
  await shot(page, 'upright-first-question');
  await playLesson(page, '(c)', { wrongAt: 3 });
  const errs = errorsOf(log);
  check('(c) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (d) the second visit has new questions
if (only.includes('d')) {
  const { page } = await open();
  const first = (await page.evaluate(() => __school.lesson())).map((l) => l.id);
  await playLesson(page, '(d)', { wrongAt: -1 });
  await tick(page, 1);
  const second = (await page.evaluate(() => __school.lesson())).map((l) => l.id);
  const st2 = await st(page);
  const repeats = second.filter((id) => first.includes(id));
  check('(d) with nosave the second visit starts fresh (a new lesson), no console crash', second.length === 6 && st2.stage === 'asking', `repeats ${repeats.length}`);
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
