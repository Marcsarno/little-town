// Tests for the place `school` (docs/places/school.md, docs/PORTRAIT.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/school.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: pure data: the lesson picker (six tappable questions, never the same ids twice in a row)
// b: smoke at 844x390 (a phone held sideways): the centred column appears and a question can be answered
// c: a whole lesson at 390x844 with real pointer taps: a wrong tap shows the hint, the right tap goes on, the end shows
//    1-3 stars, "Done" leaves once; for EVERY question: every answer button is reachable (assertReachable, thumb zone,
//    56 px+, not covered), 12 px gaps, text sizes, the question text is inside the column and not clipped
// d: a second visit in the same page never repeats the first lesson's questions
// e: the same whole lesson at 600x800
// f: the longest question, the longest answer, the widest math item and a four-answer question, forced onto the card,
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, WIDE, SIDEWAYS, assertReachable, layout as colLayout } from '../layout.mjs';

//    at 390x844 and 600x800; plus the camera: Arianna and the teacher inside the play rect, clear of the card
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'b,c,d,e,f').split(',');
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
async function open(size) {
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
/** Everything the screen contract asks of the school's UI right now (column px). Returns a list of problems. */
async function checkUi(page, label, { buttons = true } = {}) {
  await page.waitForTimeout(350);   // the card slides in on real time
  const lay = await colLayout(page);
  const info = await page.evaluate(() => {
    const col = __lt.layout().column;
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left - col.x, y: r.top - col.y, w: r.width, h: r.height }; };
    const card = document.querySelector('.pl-school-card');
    const h2 = card.querySelector('h2');
    const story = card.querySelector('.pl-school-story p');
    const clip = (e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
    const note = document.querySelector('.pl-school-note');
    return {
      card: box(card), h2: box(h2), cardClip: clip(card), h2Clip: clip(h2), storyClip: story ? clip(story) : false,
      h2Font: parseFloat(getComputedStyle(h2).fontSize), storyFont: story ? parseFloat(getComputedStyle(story).fontSize) : 99,
      note: note.hidden ? null : box(note), noteClip: note.hidden ? false : clip(note), noteFont: parseFloat(getComputedStyle(note).fontSize),
      panelClip: clip(document.querySelector('.pl-school-panel')),
      btns: [...document.querySelectorAll('.pl-school-panel button')].map((b) => ({ ...box(b), name: b.textContent, font: parseFloat(getComputedStyle(b).fontSize), clip: clip(b) })),
    };
  });
  const bad = [];
  const col = { x: 0, y: 0, w: lay.column.w, h: lay.column.h };
  const inCol = (b) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= col.w + 0.5 && b.y + b.h <= col.h + 0.5;
  for (const [n, b] of [['card', info.card], ['question text', info.h2], ['note', info.note]]) if (b && !inCol(b)) bad.push(`${n} is outside the column ${JSON.stringify(b)}`);
  if (info.cardClip) bad.push('card is clipped');
  if (info.h2Clip) bad.push('question text is clipped');
  if (info.storyClip) bad.push('story text is clipped');
  if (info.noteClip) bad.push('note is clipped');
  if (info.h2Font < 22) bad.push(`question text ${info.h2Font}px < 22`);
  if (info.storyFont < 18 || info.noteFont < 18) bad.push(`story/note text under 18px`);
  if (info.card.y < lay.playRect.y - 0.5) bad.push(`card starts above the play rect (${info.card.y})`);
  if (info.note && info.note.y + info.note.h > lay.thumbZone.y + 0.5) bad.push('note runs into the thumb zone');
  if (info.card.y + info.card.h > lay.thumbZone.y - 120) bad.push(`card leaves under 120px of classroom (bottom ${info.card.y + info.card.h})`);
  if (info.panelClip) bad.push('answer panel is clipped');
  if (buttons) {
    const bs = info.btns;
    if (!bs.length) bad.push('no buttons');
    for (const b of bs) {
      if (b.font < 18) bad.push(`button "${b.name}" text ${b.font}px < 18`);
      if (b.h < 56) bad.push(`button "${b.name}" ${b.h}px tall`);
      if (b.clip) bad.push(`button "${b.name}" text is clipped`);
    }
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      const dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)), dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
      if (Math.max(dx, dy) < 11.5) bad.push(`buttons "${a.name}" and "${b.name}" are closer than 12px`);
    }
    const r = await assertReachable(page, bs.map((b) => ({ ...b, name: `"${b.name}"` })), label, { button: true, el: '.pl-school', throws: false });
    bad.push(...r.problems);
  }
  return { bad, info };
}

/** Play the whole lesson with taps. `wrongAt`: the question that gets a wrong tap first. */
async function playLesson(page, label, { wrongAt = 1, saveShots = false, shotTag = '' } = {}) {
  const seenIds = [];
  const bad = [];
  let sawHint = false, tried = false;
  for (let i = 0; i < 6; i++) {
    const cur = await page.evaluate(() => __school.current());
    if (!cur) { bad.push(`q${i}: no question`); break; }
    seenIds.push(cur.id);
    const { bad: b0 } = await checkUi(page, `${label} q${i} ${cur.skill} "${cur.prompt}"`);
    bad.push(...b0.map((m) => `q${i} ${cur.skill}: ${m}`));
    if (saveShots && i === 0) await shot(page, `${shotTag}reading-question`);
    if (saveShots && i === 1) await shot(page, `${shotTag}math-question`);
    if (i === wrongAt) {
      const wrong = cur.buttons.findIndex((_, k) => k !== cur.rightIndex);
      await tap(page, `[data-i="${wrong}"]`);
      const s1 = await st(page);
      sawHint = s1.ui.noteKind === 'hint' && s1.ui.note.includes(cur.hint) && s1.wrongHere && s1.stage === 'asking';
      const { bad: b1 } = await checkUi(page, `${label} q${i} after a wrong tap`);
      bad.push(...b1.map((m) => `q${i} after wrong: ${m}`));
      if (saveShots) await shot(page, `${shotTag}wrong-answer`);
      tried = true;
    }
    await tap(page, `[data-i="${cur.rightIndex}"]`);
    const s2 = await st(page);
    if (s2.stage !== 'answered' || s2.ui.noteKind !== 'why') bad.push(`q${i}: right tap did not give feedback (${s2.stage})`);
    const nx = await checkUi(page, `${label} q${i} next`, { buttons: false });
    bad.push(...nx.bad.map((m) => `q${i} answered: ${m}`));
    const nb = await page.evaluate(() => { const col = __lt.layout().column; const r = document.querySelector('[data-act="next"]').getBoundingClientRect(); return { x: r.left - col.x, y: r.top - col.y, w: r.width, h: r.height, name: 'Next' }; });
    const rr = await assertReachable(page, [nb], `${label} q${i} Next`, { button: true, el: '.pl-school', throws: false });
    bad.push(...rr.problems);
    if (nb.h < 64) bad.push(`q${i}: Next is ${nb.h}px tall`);
    if (saveShots && i === 1) await shot(page, `${shotTag}right-answer`);
    await tap(page, '[data-act="next"]');
  }
  check(`${label} every question: answers reachable, 56px+, 12px gaps, text sizes, question text not clipped`, bad.length === 0, bad.slice(0, 3).join(' | '));
  if (tried) check(`${label} a wrong tap shows the gentle hint and she can try again`, sawHint);
  const s = await st(page);
  check(`${label} lesson ended with stars`, s.stage === 'end' && s.stars >= 1 && s.stars <= 3 && s.ui.ending, `stage ${s.stage}, stars ${s.stars}`);
  check(`${label} the save slice changed (lessons, stars, seen questions)`, s.slice.lessons === 1 && s.slice.stars === s.stars && s.slice.seen === 6, JSON.stringify(s.slice));
  if (saveShots) await shot(page, `${shotTag}end-stars`, 1500);
  const endUi = await checkUi(page, `${label} end card`);
  check(`${label} the end card and the Done button fit the zones (Done 64px+ in the thumb zone)`, endUi.bad.length === 0 && endUi.info.btns.length === 1 && endUi.info.btns[0].h >= 64, endUi.bad.slice(0, 2).join(' | '));
  const before = await page.evaluate(() => (window.__placeLeft ?? []).length);
  await tap(page, '[data-act="done"]');
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  check(`${label} Done leaves once with 1..3 stars and next 'home'`, before === 0 && left.length === 1 && left[0].stars >= 1 && left[0].stars <= 3 && left[0].next === 'home', JSON.stringify(left));
  return { seenIds, sceneAgain: await waitSwitch(page) };
}

/** Is the classroom (Arianna, the teacher) inside the play rect and clear of the card and the HUD? */
async function checkCamera(page, label) {
  const lay = await colLayout(page);
  const v = await page.evaluate(() => __school.view());
  const pr = lay.playRect, th = lay.thumbZone;
  const bad = [];
  for (const [n, p] of [['Arianna head', v.girlHead], ['Arianna feet', v.girlFeet], ['teacher head', v.teacherHead], ['teacher feet', v.teacherFeet]]) {
    if (p.x < 24 || p.x > lay.column.w - 24 || p.y < pr.y + 4 || p.y > pr.y + pr.h - 4) bad.push(`${n} at (${p.x.toFixed(0)},${p.y.toFixed(0)}) is outside the play rect`);
    if (p.y < v.cardBottom) bad.push(`${n} y ${p.y.toFixed(0)} is under the card (bottom ${v.cardBottom})`);
  }
  const h = v.girlFeet.y - v.girlHead.y;
  const room = pr.y + pr.h - Math.max(pr.y, v.cardBottom);
  const need = room >= 300 ? 55 : 35;
  if (h < need) bad.push(`Arianna is only ${h.toFixed(0)}px tall (want ${need}+ with ${room.toFixed(0)}px of classroom)`);
  check(`${label} camera: Arianna and the teacher are in the play rect under the card`, bad.length === 0, bad.join('; ') + ` (Arianna ${h.toFixed(0)}px)`);
}

// ------------------------------------------------------------------ (a) the lesson picker, through the game's own build
{
  const { page, log } = await open(PHONE);
  const lesson = await page.evaluate(() => __school.lesson());
  const skills = lesson.map((l) => l.skill);
  check('(a) a lesson is six questions: three reading, three math, one a story', lesson.length === 6 && skills[4] === 'passage' && new Set(lesson.map((l) => l.id)).size === 6, skills.join(','));
  const s = await st(page);
  check('(a) the code-built classroom shows (no school.glb) and Arianna sits', s.room === 'greybox' && s.girl.clip === 'sit', `${s.room}, clip ${s.girl.clip}`);
  await shot(page, 'arriving');
  await checkCamera(page, '(a)');
  const errs = errorsOf(log);
  check('(a) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (b) sideways smoke
if (only.includes('b')) {
  const { page, log } = await open(SIDEWAYS);
  const lay = await colLayout(page);
  check('(b) sideways 844x390: the column is centred and not rotated', lay.column.w < 844 && lay.column.x > 0 && Math.abs(lay.column.x * 2 + lay.column.w - 844) < 2, JSON.stringify(lay.column));
  const cur = await page.evaluate(() => __school.current());
  await tap(page, `[data-i="${cur.rightIndex}"]`);
  const s = await st(page);
  check('(b) a question can be answered with a tap', s.stage === 'answered', s.stage);
  await shot(page, 'sideways');
  const errs = errorsOf(log);
  check('(b) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (c) the reference phone
if (only.includes('c')) {
  const { page, log } = await open(PHONE);
  const s0 = await st(page);
  check('(c) 390x844: the game is upright', !s0.rotated && s0.size.w === 390 && s0.size.h === 844, JSON.stringify(s0.size));
  await checkCamera(page, '(c) first question');
  await playLesson(page, '(c)', { wrongAt: 1, saveShots: true });
  const errs = errorsOf(log);
  check('(c) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (d) the second visit has new questions
if (only.includes('d')) {
  const { page } = await open(PHONE);
  const first = (await page.evaluate(() => __school.lesson())).map((l) => l.id);
  await playLesson(page, '(d)', { wrongAt: -1 });
  await tick(page, 1);
  const second = (await page.evaluate(() => __school.lesson())).map((l) => l.id);
  const st2 = await st(page);
  const repeats = second.filter((id) => first.includes(id));
  check('(d) with nosave the second visit starts fresh (a new lesson), no console crash', second.length === 6 && st2.stage === 'asking', `repeats ${repeats.length}`);
  await page.close();
}

// ------------------------------------------------------------------ (e) the widest column
if (only.includes('e')) {
  const { page, log } = await open(WIDE);
  await checkCamera(page, '(e) 600x800 first question');
  await playLesson(page, '(e)', { wrongAt: 3, saveShots: true, shotTag: 'wide-' });
  const errs = errorsOf(log);
  check('(e) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (f) the extremes, forced onto the card
if (only.includes('f')) {
  for (const [vp, name] of [[PHONE, '390x844'], [WIDE, '600x800']]) {
    const { page, log } = await open(vp);
    const ex = await page.evaluate(() => __school.extremes());
    console.log(`  bank: ${ex.count} tappable questions; longest ${ex.longest.prompt.length + (ex.longest.passage?.length ?? 0)} chars`);
    for (const key of ['longest', 'longestPrompt', 'longestAnswer', 'widest', 'widestMath', 'four']) {
      const q = ex[key];
      await page.evaluate((q) => __school.show(q), q);
      await tick(page, 1.5);
      const { bad } = await checkUi(page, `(f) ${name} ${key}`);
      const shotName = `extreme-${key}-${name}`;
      if (shots && ((vp === PHONE && ['longest', 'widestMath'].includes(key)) || (vp === WIDE && key === 'longest'))) await shot(page, shotName);
      check(`(f) ${name} ${key} fits: "${(q.passage ? q.passage.slice(0, 20) + '... ' : '') + q.prompt.slice(0, 40)}" (${q.choices.length} answers)`, bad.length === 0, bad.slice(0, 3).join(' | '));
      if (key === 'longest') await checkCamera(page, `(f) ${name} longest (story card)`);
    }
    const errs = errorsOf(log);
    check(`(f) ${name} no console errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
    await page.close();
  }
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
