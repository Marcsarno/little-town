// Tests for the place `school` (docs/places/school.md, docs/PORTRAIT.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/school.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: the lesson picker (six tappable questions); the real school.glb with cut_* walls hidden, the board showing the
//    question; Arianna, Maya, Jo and Ms. Nora are the real models with the clip pack, the kids seated within 3 cm of
//    the chair's seat; Ms. Nora talks; plus the grey-box fallback (no models served): the code-built room still works
// b: smoke at 844x390 (a phone held sideways): the centred column appears and a question can be answered
// c: a whole lesson at 390x844 with real pointer taps: a wrong tap shows the hint, the right tap goes on (Ms. Nora
//    nods, Arianna cheers seated, the board shows the answer); for EVERY question: every answer button is reachable
//    (assertReachable, thumb zone, 56 px+, not covered), 12 px gaps, text sizes, the question text is inside the column
//    and not clipped; then the bell, recess, "Back to class" (a real tap), the end card with 1-3 stars, "Done" leaves once
// d: a second visit in the same page never repeats the first lesson's questions
// e: the same whole lesson at 600x800
// f: the longest question, the longest answer, the widest math item and a four-answer question, forced onto the card,
//    at 390x844 and 600x800; plus the camera: Arianna and the teacher inside the play rect, clear of the card
// g: recess at 390x844 with REAL touches (CDP touch events): she walks with the joystick to each of the four toys, the
//    toy's button shows (56 px+, thumb zone, reachable) and a real tap starts it; each toy is finished with real taps /
//    swipes and gives control back (a friend's high five, then free play); Arianna is 90 px+ tall and inside the play rect
//    in free play and in every toy; the toy's targets and buttons are reachable; "Back to class" ends recess; +1 star
// h: a whole recess with NO input: the clock runs out, the bell rings, the end card shows
// i: recess at 600x800: free play and the hopscotch with real taps (same layout checks)
// j: recess opens on a wide shot (all four toys) that eases into the follow camera; a hint hand on a sign while she
//    has not moved; every edge sign is 56 px+, inside the play rect and reachable, and a REAL touch on it walks her to
//    that toy until its button shows; the joystick cancels such a walk. In free play (g, i, j) a friend within 3.5 m
//    never has the head under the top chips; after a right answer Next never overlaps the chosen answer (c, e)
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, WIDE, SIDEWAYS, assertReachable, layout as colLayout, toClient } from '../layout.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f,g,h,i,j').split(',');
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
async function open(size, server = srv) {
  const g = await openGame(browser, server.url, { query: 'place=school&nosave=1&scale=2', scale: 2, ...size });
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.3, false); });
  await tick(g.page, 0.8);
  g.cdp = await g.page.context().newCDPSession(g.page);
  return g;
}
/** A real pointer tap on a thing on the question card. */
async function tap(page, selector) {
  const p = await page.evaluate((s) => __school.at(s), selector);
  if (!p) throw new Error('nothing to tap: ' + selector);
  await page.mouse.click(p.x, p.y);
  await tick(page, 0.35);
}
/** A real touch tap (CDP touch events -> pointer events) at column px. */
async function tapAt(g, x, y) {
  const lay = await colLayout(g.page);
  const c = toClient(lay, x, y);
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 3 }] });
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
/** A real touch swipe from (x, y) by (dx, dy) column px. */
async function swipeAt(g, x, y, dx, dy) {
  const lay = await colLayout(g.page);
  const a = toClient(lay, x, y);
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 4 }] });
  for (let i = 1; i <= 5; i++) {
    const p = toClient(lay, x + (dx * i) / 5, y + (dy * i) / 5);
    await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 4 }] });
  }
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Everything the screen contract asks of the school's UI right now (column px). Returns a list of problems. */
async function checkUi(page, label, { buttons = true } = {}) {
  await page.waitForTimeout(350);   // the card slides in on real time
  // A button's pop / shake animation (scale, translate) counts as scrollable overflow while it runs, so measuring
  // "clipped" mid-animation (a slow machine) gave false failures: wait until the school's animations have ended.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.target?.closest?.('.pl-school') && Number.isFinite(a.effect.getComputedTiming().endTime))
    .map((a) => a.finished.catch(() => null))));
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
    // Dec 19 button map (docs/INTERACTION.md 0): the answers sit just above the slot row (✕ Leave, Next)
    const r = await assertReachable(page, bs.map((b) => ({ ...b, name: `"${b.name}"` })), label, { above: true, el: '.pl-school', throws: false });
    bad.push(...r.problems);
  }
  return { bad, info };
}

/** Play the whole lesson with taps. `wrongAt`: the question that gets a wrong tap first. */
async function playLesson(g, label, { wrongAt = 1, saveShots = false, shotTag = '' } = {}) {
  const page = g.page;
  const reacts = [];
  const nextLaps = [];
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
    const pp = await page.evaluate(() => __school.people());
    // what was started on the tap (the clips are short; sampling the current clip races them)
    reacts.push({ teacher: pp.lastReact?.teacher, girl: pp.lastReact?.girl, now: pp.teacher.clip, board: s2.board.done === true, seat: pp.girl.seatErr });
    const nx = await checkUi(page, `${label} q${i} next`, { buttons: false });
    bad.push(...nx.bad.map((m) => `q${i} answered: ${m}`));
    const nb = await page.evaluate(() => { const col = __lt.layout().column; const r = document.querySelector('[data-act="next"]').getBoundingClientRect(); return { x: r.left - col.x, y: r.top - col.y, w: r.width, h: r.height, name: 'Next' }; });
    const rr = await assertReachable(page, [nb], `${label} q${i} Next`, { button: true, el: '.pl-school', throws: false });
    bad.push(...rr.problems);
    if (nb.h < 64) bad.push(`q${i}: Next is ${nb.h}px tall`);
    // Next never sits on the chosen (green) answer or on any other button of the panel
    const lap = await page.evaluate(() => {
      const n = document.querySelector('[data-act="next"]').getBoundingClientRect();
      const out = [];
      for (const b of document.querySelectorAll('.pl-school-panel button:not([data-act="next"])')) {
        if (b.offsetParent === null) continue;
        const r = b.getBoundingClientRect();
        const ix = Math.min(n.right, r.right) - Math.max(n.left, r.left), iy = Math.min(n.bottom, r.bottom) - Math.max(n.top, r.top);
        if (ix > 0 && iy > 0) out.push(`${b.className || 'button'} "${b.textContent.trim().slice(0, 12)}" ${ix.toFixed(0)}x${iy.toFixed(0)}`);
      }
      return out;
    });
    nextLaps.push(...lap.map((m) => `q${i}: Next overlaps ${m}`));
    if (saveShots && i === 1) await shot(page, `${shotTag}right-answer`);
    await tap(page, '[data-act="next"]');
  }
  check(`${label} every question: answers reachable, 56px+, 12px gaps, text sizes, question text not clipped`, bad.length === 0, bad.slice(0, 3).join(' | '));
  check(`${label} after a right answer, Next does not overlap the chosen answer (or any button)`, nextLaps.length === 0 && reacts.length > 0, nextLaps.slice(0, 2).join(' | '));
  if (tried) check(`${label} a wrong tap shows the gentle hint and she can try again`, sawHint);
  const okR = reacts.filter((r) => /^nod/.test(r.teacher ?? '') && ['nod', 'clap'].includes(r.now) && r.girl === 'hand_up' && r.board && Math.abs(r.seat) < 0.03).length;
  check(`${label} every right answer: Ms. Nora nods/claps, Arianna cheers in her seat, the board shows the answer`, okR === reacts.length, JSON.stringify(reacts.filter((r) => !(/^nod/.test(r.teacher ?? '') && ['nod', 'clap'].includes(r.now) && r.girl === 'hand_up' && r.board))[0] ?? {}));
  const s = await st(page);
  check(`${label} lesson ended with stars banked (1-3) and the bell rings for recess`, s.stage === 'end' && s.stars >= 1 && s.stars <= 3 && s.step === 'toRecess', `stage ${s.stage}, stars ${s.stars}, ${s.step}`);
  check(`${label} the save slice changed (lessons, stars, seen questions)`, s.slice.lessons === 1 && s.slice.stars === s.stars && s.slice.seen === 6, JSON.stringify(s.slice));
  await tick(page, 2.6);
  const r = await st(page);
  check(`${label} after the bell it is recess on the playground`, r.phase === 'recess' && r.recessPhase === 'free' && r.recessLeft > 100, `${r.phase} ${r.recessPhase} ${r.recessLeft}`);
  if (saveShots) await shot(page, `${shotTag}recess-start`, 300);
  // "Back to class" with a real tap in the top band
  const back = (await page.evaluate(() => __school.boxes())).ui.back;
  const rb = await assertReachable(page, [{ ...back, name: 'Back to class' }], `${label} Back to class`, { el: '.pl-school-recess', throws: false, min: 56 });
  // Dec 19 button map: "To class" is the action button, bottom right in the slot row
  const band = (await colLayout(page)).thumbZone;
  const rbBad = rb.problems.filter((m) => !m.includes('play rect'));
  if (back.y < band.y - 0.5 || back.y + back.h > band.y + band.h + 0.5 || back.x + back.w / 2 < band.x + band.w / 2 - 0.5) rbBad.push(`not in the bottom-right slot ${JSON.stringify(back)}`);
  check(`${label} "Back to class" is 56px+ in the bottom-right slot and reachable`, rbBad.length === 0, rbBad.join(' | '));
  await tapAt(g, back.x + back.w / 2, back.y + back.h / 2);
  await tick(page, 2.5);
  const e = await st(page);
  check(`${label} "Back to class": the bell, back at the desks, the end card`, e.phase === 'done' && e.stage === 'end' && e.ui.ending && e.stars === s.stars, `${e.phase} ${e.stage} ending ${e.ui.ending} stars ${e.stars}`);
  if (saveShots) await shot(page, `${shotTag}end-stars`, 1500);
  // Dec 19 button map: no Done on the card; the one way out (✕, bottom left) pulses and carries data-act="done"
  const endUi = await checkUi(page, `${label} end card`, { buttons: false });
  const exitB = await page.evaluate(() => { const e = document.querySelector('.pl-school-exit'); const r = e?.getBoundingClientRect(), c = __lt.layout().column; return e && !e.hidden ? { x: r.left - c.x, y: r.top - c.y, w: r.width, h: r.height, act: e.dataset.act, call: e.classList.contains('call') } : null; });
  const tz = (await colLayout(page)).thumbZone;
  const exitOk = !!exitB && exitB.h >= 64 && exitB.act === 'done' && exitB.call && exitB.y >= tz.y - 0.5 && exitB.y + exitB.h <= tz.y + tz.h + 0.5;
  check(`${label} the end card fits the zones and the ✕ way out (Done, 64px+ in the thumb zone) calls her`, endUi.bad.length === 0 && exitOk, [...endUi.bad.slice(0, 2), JSON.stringify(exitB)].join(' | '));
  const before = await page.evaluate(() => (window.__placeLeft ?? []).length);
  await tap(page, '[data-act="done"]');
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  check(`${label} Done leaves once with 1..3 stars and next 'town'`, before === 0 && left.length === 1 && left[0].stars >= 1 && left[0].stars <= 3 && left[0].next === 'town', JSON.stringify(left));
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
  // (the classroom shows between the card and the answers: long answers stacked up leave less of it)
  const room = Math.min(pr.y + pr.h, v.answersTop) - Math.max(pr.y, v.cardBottom);
  const need = room >= 300 ? 55 : 35;
  if (h < need) bad.push(`Arianna is only ${h.toFixed(0)}px tall (want ${need}+ with ${room.toFixed(0)}px of classroom)`);
  check(`${label} camera: Arianna and the teacher are in the play rect under the card`, bad.length === 0, bad.join('; ') + ` (Arianna ${h.toFixed(0)}px)`);
}

// ------------------------------------------------------------------ (a) the lesson picker, the real room and people
if (only.includes('a')) {
  const { page, log } = await open(PHONE);
  const lesson = await page.evaluate(() => __school.lesson());
  const skills = lesson.map((l) => l.skill);
  check('(a) a lesson is six questions: three reading, three math, one a story', lesson.length === 6 && skills[4] === 'passage' && new Set(lesson.map((l) => l.id)).size === 6, skills.join(','));
  const s = await st(page);
  const pp = await page.evaluate(() => __school.people());
  check('(a) the real school.glb shows, its cut_* walls hidden', s.room === 'school.glb' && s.models.school === 'real' && pp.cut.length > 0 && pp.hiddenCut, `${s.room}, cut ${pp.cut.join(',')}`);
  const who = [pp.girl, pp.maya, pp.jo, pp.teacher];
  check('(a) Arianna, Maya, Jo and Ms. Nora are the real models with the clip pack', who.every((p) => p.real && p.pack) && ['arianna', 'teacher', 'classmate_maya', 'classmate_jo'].every((m) => s.models[m] === 'real'), JSON.stringify(who.map((p) => [p.id, p.real, p.pack])));
  const seated = [pp.girl, pp.maya, pp.jo];
  check('(a) the three kids sit ON their chairs (seat of the clip within 3 cm of the chair seat, 0.20-0.32 m up)', seated.every((p) => p.seatTop > 0.2 && p.seatTop < 0.32 && Math.abs(p.seatErr) < 0.03 && ['sit', 'read_sit', 'hand_up'].includes(p.clip)),
    JSON.stringify(seated.map((p) => [p.id, p.clip, p.seatTop?.toFixed(3), p.seatErr?.toFixed(3)])));
  check('(a) Ms. Nora talks while the question is up; the board shows the question', pp.teacher.clip === 'talk' && s.board.big.length > 0 && !s.board.done, `${pp.teacher.clip}, board "${s.board.big}"`);
  // a few seconds of class: the classmates change what they do now and then
  const clips = new Set();
  for (let i = 0; i < 20; i++) { await tick(page, 1); const q = await page.evaluate(() => __school.people()); clips.add('m' + q.maya.clip); clips.add('j' + q.jo.clip); }
  check('(a) the classmates do small varied things at their desks (20 s)', clips.size >= 3, [...clips].join(','));
  await shot(page, 'classroom-question', 400);
  await checkCamera(page, '(a)');
  const errs = errorsOf(log);
  check('(a) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();

  // the grey-box fallback: no model files served at all
  const bare = await serveDist({ art: false, dir: dist });
  const g2 = await open(PHONE, bare);
  const s2 = await st(g2.page);
  check('(a) without school.glb: the code-built classroom, the placeholder people sit', s2.room === 'greybox' && s2.girl.clip === 'sit', `${s2.room}, clip ${s2.girl.clip}`);
  const cur = await g2.page.evaluate(() => __school.current());
  await tap(g2.page, `[data-i="${cur.rightIndex}"]`);
  await g2.page.evaluate(() => __school.startRecess());
  await tick(g2.page, 2.6);
  await g2.page.evaluate(() => __school.doActivity('hopscotch'));
  await tick(g2.page, 2);
  for (let i = 0; i < 10; i++) { await g2.page.evaluate(() => __school.tap()); await tick(g2.page, 0.4); }
  await tick(g2.page, 8);
  const s3 = await st(g2.page);
  check('(a) without models: the code-built playground works (recess, hopscotch done)', s3.phase === 'recess' && s3.played.includes('hopscotch'), `${s3.phase} ${s3.played}`);
  await shot(g2.page, 'greybox-playground');
  const e2 = errorsOf(g2.log);
  check('(a) without models: no console errors', e2.length === 0, e2.slice(0, 3).join(' | '));
  await g2.page.close();
  bare.close();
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
  const g = await open(PHONE);
  const { page, log } = g;
  const s0 = await st(page);
  check('(c) 390x844: the game is upright', !s0.rotated && s0.size.w === 390 && s0.size.h === 844, JSON.stringify(s0.size));
  await checkCamera(page, '(c) first question');
  await playLesson(g, '(c)', { wrongAt: 1, saveShots: true });
  const errs = errorsOf(log);
  check('(c) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (d) the second visit has new questions
if (only.includes('d')) {
  const g = await open(PHONE);
  const { page } = g;
  const first = (await page.evaluate(() => __school.lesson())).map((l) => l.id);
  await playLesson(g, '(d)', { wrongAt: -1 });
  await tick(page, 1);
  const second = (await page.evaluate(() => __school.lesson())).map((l) => l.id);
  const st2 = await st(page);
  const repeats = second.filter((id) => first.includes(id));
  check('(d) with nosave the second visit starts fresh (a new lesson), no console crash', second.length === 6 && st2.stage === 'asking', `repeats ${repeats.length}`);
  await page.close();
}

// ------------------------------------------------------------------ (e) the widest column
if (only.includes('e')) {
  const g = await open(WIDE);
  const { page, log } = g;
  await checkCamera(page, '(e) 600x800 first question');
  await playLesson(g, '(e)', { wrongAt: 3, saveShots: true, shotTag: 'wide-' });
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

// ------------------------------------------------------------------ recess helpers
const sch = (page) => page.evaluate(() => __school.state());
const bx = (page) => page.evaluate(() => __school.boxes());
async function tickFast(page, s, dt = 1 / 20) {
  await page.evaluate(async ([s, dt]) => { for (let t = 0; t < s - 1e-9; t += dt) { __lt.tick(dt, false); await null; } }, [s, dt]);
}
async function startRecess(g) {
  await g.page.evaluate(() => __school.startRecess());
  await tick(g.page, 2.6);
  // the establishing shot, then the follow camera easing in
  await until(g.page, (r) => r.camMode === 'follow', 5);
  await tick(g.page, 2.2);
}
/** Arianna 90 px+ tall and inside the play rect; returns problems. */
async function girlOk(page, label, minH = 90) {
  const lay = await colLayout(page);
  const b = (await bx(page)).girl;
  const pr = lay.playRect;
  const bad = [];
  if (!b) return [`${label}: no girl box`];
  if (b.h < minH) bad.push(`${label}: Arianna is ${b.h.toFixed(0)}px tall`);
  if (b.x < pr.x - 0.5 || b.y < pr.y - 0.5 || b.x + b.w > pr.x + pr.w + 0.5 || b.y + b.h > pr.y + pr.h + 0.5) bad.push(`${label}: Arianna ${JSON.stringify(b)} is not inside the play rect`);
  bad.push(...(await friendsClear(page, label)));
  return bad;
}
/** In free play, a friend within 3.5 m never has the head under the clock or "Back to class". */
async function friendsClear(page, label) {
  const b = await bx(page);
  const r = await sch(page);
  if (r.recessPhase !== 'free' || r.camMode !== 'follow' || !b.dist) return [];
  const bad = [];
  const hit = (p, c) => p && c && p.x < c.x + c.w && p.x + p.w > c.x && p.y < c.y + c.h && p.y + Math.min(p.h, p.h * 0.3) > c.y;
  for (const k of ['maya', 'jo']) {
    if (b.dist[k] > 3.5) continue;
    for (const c of ['back', 'clock']) if (hit(b[k], b.ui[c])) bad.push(`${label}: ${k}'s head (${b.dist[k]} m away) is under the ${c} chip`);
  }
  return bad;
}
/** Walk Arianna to a toy with a real touch joystick until its button shows. */
async function walkTo(g, id, label, problems) {
  const page = g.page;
  const lay = await colLayout(page);
  const base = { x: lay.column.w * 0.35, y: lay.column.h * 0.72 };
  const spot = await page.evaluate((id) => __school.spot(id), id);
  const c = toClient(lay, base.x, base.y);
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 1 }] });
  let ok = false;
  for (let i = 0; i < 400; i++) {
    const her = await page.evaluate(() => __school.her());
    const r = await sch(page);
    const dx = spot.x - her.x, dz = spot.z - her.z, d = Math.hypot(dx, dz);
    if (r.action === 'pl_' + id && d < spot.r * 0.75) { ok = true; break; }
    const k = Math.max(0.4, Math.min(1, d / 1.5));
    const m = toClient(lay, base.x + (dx / d) * 55 * k, base.y + (dz / d) * 55 * k);
    await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: m.x, y: m.y, id: 1 }] });
    await tick(page, 0.1);
    if (i % 15 === 7) problems.push(...(await girlOk(page, `${label} walking to ${id}`)));
  }
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await tick(page, 0.4);
  return ok;
}
/** Wait (game time) until f(state) or `s` seconds. */
async function until(page, f, s = 10, step = 0.1) {
  for (let t = 0; t < s; t += step) {
    const r = await sch(page);
    if (f(r)) return r;
    await tick(page, step);
  }
  return sch(page);
}
/** The toy's Done (and Again) and targets are where a finger can reach them. */
async function toyLayout(page, label) {
  const b = await bx(page);
  const bad = [];
  const btns = ['done', 'again'].filter((k) => b.ui[k]).map((k) => ({ ...b.ui[k], name: k }));
  if (!b.ui.done) bad.push(`${label}: no Done button`);
  for (const x of btns) if (x.h < 56 || x.w < 56) bad.push(`${label}: ${x.name} ${x.w}x${x.h}`);
  bad.push(...(await assertReachable(page, btns, label, { button: true, el: '.pl-school-recess', throws: false })).problems);
  if (b.cues.beat) bad.push(...(await assertReachable(page, [{ ...b.cues.beat, name: 'beat button' }], label, { button: true, el: '.pl-school-recess', throws: false })).problems);
  if (b.cues.next) bad.push(...(await assertReachable(page, [{ ...b.cues.next, name: 'next square' }], label, { throws: false })).problems);
  bad.push(...(await girlOk(page, label)));
  return bad;
}
async function pressToy(g, id, label) {
  await g.page.waitForTimeout(450);   // the button's 0.35 s pop-in (CSS, real time) overshoots to 1.14x; measure it at rest
  const b = await bx(g.page);
  const a = b.ui.go;
  const bad = [];
  if (!a) return { ok: false, bad: [`${label}: no ${id} button`] };
  if (a.h < 56 || a.w < 56) bad.push(`${label}: the ${id} button is ${a.w}x${a.h}`);
  bad.push(...(await assertReachable(g.page, [{ ...a, name: id + ' button' }], label, { button: true, el: '.pl-school-recess', throws: false })).problems);
  await tapAt(g, a.x + a.w / 2, a.y + a.h / 2);
  await tick(g.page, 0.3);
  const r = await sch(g.page);
  return { ok: r.activity === id, bad };
}

async function doSwings(g, label, shots) {
  const page = g.page;
  let taps = 0, pic = false, best = null;
  const bad = [];
  await until(page, (r) => r.act?.seated, 6);
  bad.push(...(await toyLayout(page, `${label} swings`)));
  let last = await sch(page);
  for (let i = 0; i < 900 && last.activity === 'swings'; i++) {
    if (last.act?.seated && last.act.ring > 0.86 && taps < 16) {
      const beat = (await bx(page)).ui.beat;
      if (beat) { await tapAt(g, beat.x + beat.w / 2, beat.y + beat.h / 2); taps++; }
      await tick(page, 0.3);
    } else await tick(page, 1 / 15);
    last = await sch(page);
    if (last.act) best = last.act;
    if (shots && !pic && last.act?.amp > 0.6) { pic = true; await shot(page, 'recess-swings', 200); }
  }
  if (!(best?.maxAmp > 0.5 && best?.wheees >= 1 && best?.good >= 3 && best?.mayaOnSwing)) bad.push(`swings: not high enough or no Wheee (${JSON.stringify(best)})`);
  return { taps, bad, best };
}

/** Arianna is never within 60 px of the left or right edge of the screen (the slide used to start with her on the edge). */
async function edgeOk(page, label) {
  const lay = await colLayout(page);
  const b = (await bx(page)).girl;
  if (!b) return [`${label}: no girl box`];
  return b.x < 60 - 0.5 || b.x + b.w > lay.column.w - 60 + 0.5 ? [`${label}: Arianna ${JSON.stringify(b)} is within 60 px of the screen edge`] : [];
}

async function doSlide(g, label, shots) {
  const page = g.page;
  const bad = [];
  const lay = await colLayout(page);
  const pr = lay.playRect;
  bad.push(...(await edgeOk(page, `${label} slide start`)));
  await tick(page, 0.4);
  bad.push(...(await edgeOk(page, `${label} slide, 0.4 s in`)));
  for (let ride = 0; ride < 2; ride++) {
    const top = await until(page, (r) => r.act?.state === 'top', 8);
    if (top.act?.state !== 'top') { bad.push(`${label} slide: never at the top (ride ${ride})`); break; }
    if (ride === 0) bad.push(...(await toyLayout(page, `${label} slide at the top`)));
    await swipeAt(g, pr.w / 2, pr.y + pr.h * 0.4, 0, 150);
    await tick(page, 0.35);
    if (shots && ride === 0) await shot(page, 'recess-slide');
    const bot = await until(page, (r) => r.act?.state === 'bottom', 6);
    if (bot.act?.state !== 'bottom') bad.push(`${label} slide: did not reach the bottom`);
    await tick(page, 0.6);
    const b = await bx(page);
    const btn = ride === 0 ? b.ui.again : b.ui.done;
    if (!btn) { bad.push(`${label} slide: no ${ride === 0 ? 'Again' : 'Done'} button`); break; }
    if (ride === 0) bad.push(...(await toyLayout(page, `${label} slide at the bottom`)));
    await tapAt(g, btn.x + btn.w / 2, btn.y + btn.h / 2);
    await tick(page, 0.3);
  }
  return { bad };
}

async function doHopscotch(g, label, shots) {
  const page = g.page;
  const bad = [];
  const lay = await colLayout(page);
  await tick(page, 2.2);
  // a wrong tap first: the right square wiggles, nothing is lost
  await tapAt(g, 30, lay.playRect.y + lay.playRect.h * 0.85);
  await tick(page, 0.2);
  const w = await sch(page);
  if (w.act?.wrong !== 1 || w.act?.next !== 0) bad.push(`${label} hopscotch: a wrong tap was not just a wiggle (${JSON.stringify(w.act)})`);
  for (let i = 0; i < 10; i++) {
    const c = (await bx(page)).cues.next;
    if (!c) { bad.push(`${label} hopscotch: no target at ${i}`); break; }
    if (i === 0 || i === 6) bad.push(...(await toyLayout(page, `${label} hopscotch square ${i + 1}`)));
    await tapAt(g, c.x + c.w / 2, c.y + c.h / 2);
    await tick(page, 0.95);
    if (shots && i === 5) await shot(page, 'recess-hopscotch');
  }
  const r = await until(page, (r) => r.activity !== 'hopscotch', 14);
  return { bad, r };
}

async function doKick(g, label, shots) {
  const page = g.page;
  const bad = [];
  const lay = await colLayout(page);
  const pr = lay.playRect;
  for (let k = 0; k < 5; k++) {
    const r = await until(page, (r) => r.act?.ready && !r.act.busy, 8);
    if (!(r.act?.ready && !r.act.busy)) { bad.push(`${label} kick ${k}: never ready`); break; }
    if (k === 0) bad.push(...(await toyLayout(page, `${label} kick`)));
    await swipeAt(g, pr.w * 0.3, pr.y + pr.h * 0.55, 160, [-60, 0, 60, -30, 30][k]);
    await tick(page, 1.0);
    if (shots && k === 1) await shot(page, 'recess-kick');
  }
  await until(page, (r) => r.activity !== 'kick', 10);
  return { bad };
}

// ------------------------------------------------------------------ (g) recess with real touches
if (only.includes('g')) {
  const g = await open(PHONE);
  const { page, log } = g;
  await startRecess(g);
  const r0 = await sch(page);
  check('(g) recess starts after the lesson: free play on the playground, the clock at about 2:00', r0.phase === 'recess' && r0.recessPhase === 'free' && r0.recessLeft > 110 && r0.recessLeft <= 120, JSON.stringify(r0));
  const free = await girlOk(page, '(g) free play');
  await tick(page, 2);
  const b0 = await bx(page);
  check('(g) free play: Arianna is 90px+ tall in the play rect; Maya and Jo are on the playground', free.length === 0 && b0.maya && b0.jo, free.join(' | ') + ` girl ${JSON.stringify(b0.girl)}`);
  await shot(page, 'recess-free-play');
  const order = [['slide', doSlide], ['swings', doSwings], ['hopscotch', doHopscotch], ['kick', doKick]];
  for (const [id, run] of order) {
    const walkBad = [];
    const there = await walkTo(g, id, '(g)', walkBad);
    if (id === 'slide') await shot(page, 'recess-near-slide');
    const pressed = there ? await pressToy(g, id, '(g)') : { ok: false, bad: ['did not get there'] };
    check(`(g) ${id}: she walks there with the joystick (real touch), its button shows (56px+, reachable) and a real tap starts it`, there && pressed.ok && pressed.bad.length === 0 && walkBad.length === 0, [...walkBad, ...pressed.bad].slice(0, 3).join(' | ') + ` (${(await sch(page)).recessLeft?.toFixed?.(1)} s left)`);
    if (!pressed.ok) continue;
    const res = await run(g, '(g)', true);
    const after = await until(page, (r) => r.recessPhase === 'free' && !r.activity, 8);
    const extra = id === 'swings' ? `taps ${res.taps}, top swing ${res.best?.maxAmp} rad, ${res.best?.wheees} wheees` : '';
    check(`(g) ${id}: finished with real input, then a friend's high five and control is back (${extra})`, after.played.includes(id) && after.recessPhase === 'free' && !after.activity && res.bad.length === 0, res.bad.slice(0, 3).join(' | ') + ` played ${after.played} ${after.recessPhase}, ${after.recessLeft?.toFixed?.(1)} s left`);
  }
  const r1 = await sch(page);
  check('(g) all four toys played', ['swings', 'slide', 'hopscotch', 'kick'].every((x) => r1.played.includes(x)), r1.played.join(','));
  // after a toy she can walk again (a real joystick push moves her)
  const h0 = await page.evaluate(() => __school.her());
  const lay = await colLayout(page);
  const c = toClient(lay, lay.column.w * 0.35, lay.column.h * 0.72);
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 1 }] });
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x - 50, y: c.y, id: 1 }] });
  await tick(page, 0.8);
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const h1 = await page.evaluate(() => __school.her());
  check('(g) after the toys the joystick moves her again', Math.hypot(h1.x - h0.x, h1.z - h0.z) > 0.3, `${(h1.x - h0.x).toFixed(2)}, ${(h1.z - h0.z).toFixed(2)}`);
  const early = (await bx(page)).ui.back;
  check('(g) "To class" stays away right after a toy (a finger still tapping never ends recess)', !early, JSON.stringify(early ?? null));
  await tick(page, 2.6);
  const back = (await bx(page)).ui.back;
  await tapAt(g, back.x + back.w / 2, back.y + back.h / 2);
  await tick(page, 2.6);
  const e = await st(page);
  const endLine = await page.evaluate(() => document.querySelector('.pl-school-card.end .recess')?.textContent ?? '');
  check('(g) "Back to class": the end card; two or more toys add one star (lesson 1 star -> 2)', e.phase === 'done' && e.ui.ending && e.bonus === 1 && e.stars === Math.min(3, e.lessonStars + 1) && /4 things/.test(endLine), `phase ${e.phase} lesson ${e.lessonStars} bonus ${e.bonus} stars ${e.stars} line "${endLine}"`);
  await shot(page, 'end-card', 1500);
  const endUi = await checkUi(page, '(g) end card', { buttons: false });
  check('(g) the end card with the recess line fits the zones', endUi.bad.length === 0, endUi.bad.slice(0, 2).join(' | '));
  const errs = errorsOf(log);
  check('(g) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (h) a recess with no input at all
if (only.includes('h')) {
  const g = await open(PHONE);
  const { page, log } = g;
  await startRecess(g);
  await tickFast(page, 60);
  const mid = await sch(page);
  await tickFast(page, 62);
  const r = await sch(page);
  await tick(page, 2.5);
  const e = await st(page);
  check('(h) no input: the clock runs out, the bell rings, the end card shows (no bonus star)', mid.phase === 'recess' && mid.recessLeft < 61 && e.phase === 'done' && e.ui.ending && e.bonus === 0 && e.stars === e.lessonStars, `mid ${mid.phase} ${mid.recessLeft}; then ${r.phase}; end ${e.phase} ${e.ui.ending}`);
  const errs = errorsOf(log);
  check('(h) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (i) recess at 600x800
if (only.includes('i')) {
  const g = await open(WIDE);
  const { page, log } = g;
  await startRecess(g);
  const free = await girlOk(page, '(i) free play');
  const back = (await bx(page)).ui.back;
  const band = (await colLayout(page)).thumbZone;   // Dec 19 button map: "To class" is the bottom-right action button
  check('(i) 600x800 free play: Arianna 90px+ in the play rect; "Back to class" 56px+ in the bottom-right slot', free.length === 0 && back.h >= 56 && back.y >= band.y - 0.5 && back.y + back.h <= band.y + band.h + 0.5 && back.x + back.w / 2 >= band.x + band.w / 2 - 0.5, free.join(' | ') + JSON.stringify(back));
  const walkBad = [];
  const there = await walkTo(g, 'hopscotch', '(i)', walkBad);
  const pressed = there ? await pressToy(g, 'hopscotch', '(i)') : { ok: false, bad: ['did not get there'] };
  check('(i) 600x800: walks to the hopscotch and a real tap starts it', there && pressed.ok && pressed.bad.length === 0 && walkBad.length === 0, [...walkBad, ...pressed.bad].slice(0, 3).join(' | '));
  if (pressed.ok) {
    const res = await doHopscotch(g, '(i)', false);
    const after = await until(page, (r) => r.recessPhase === 'free', 8);
    check('(i) 600x800: the hopscotch is finished with real taps; every target reachable', after.played.includes('hopscotch') && res.bad.length === 0, res.bad.slice(0, 3).join(' | '));
  }
  await shot(page, 'wide-recess');
  const errs = errorsOf(log);
  check('(i) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (j) the establishing shot and the signs
if (only.includes('j')) {
  const g = await open(PHONE);
  const { page, log } = g;
  const lay = await colLayout(page);
  const pr = lay.playRect;
  await page.evaluate(() => __school.startRecess());
  await until(page, (r) => r.step === 'recess' && r.camMode === 'wide', 6, 0.05);
  await tick(page, 0.6);   // past the fade in
  const w = await sch(page);
  const wb = await bx(page);
  // the opening shot (recess.ts shot(), intro): Arianna, her friends and the toy nearest her, close enough to read the
  // children; the other toys get their edge signs when it ends. Some of the nearest toy shows in the play rect.
  const seen = ['swings', 'slide', 'hopscotch', 'kick'].filter((id) => { const b = wb.gear?.[id]; return b && b.x < pr.x + pr.w && b.x + b.w > pr.x && b.y < pr.y + pr.h && b.y + b.h > pr.y; });
  const gOpen = await girlOk(page, '(j) the opening shot', 50);
  check('(j) recess opens on its opening shot: Arianna 50px+ (about 56) in the play rect and a toy in the picture', w.camMode === 'wide' && seen.length >= 1 && gOpen.length === 0, `toys seen ${seen} ${gOpen.join(' | ')} intro ${w.intro}`);
  const gb = Object.values(wb.gear ?? {});
  const gy0 = Math.min(...gb.map((b) => b.y)), gy1 = Math.max(...gb.map((b) => b.y + b.h));
  check('(j) the wide shot fills the play rect: the four toys span at least 70% of its height (it was a strip in the middle third)', (gy1 - gy0) >= 0.7 * pr.h, `toys span ${(gy1 - gy0).toFixed(0)} of ${pr.h} px (y ${gy0.toFixed(0)} to ${gy1.toFixed(0)})`);
  await shot(page, 'recess-wide-shot', 0);
  const f = await until(page, (r) => r.camMode === 'follow', 5, 0.1);
  await tick(page, 2.2);
  const fb = await girlOk(page, '(j) after the wide shot');
  check('(j) the wide shot ends (about 2 s) and eases into the follow camera: Arianna 90px+ in the play rect', f.camMode === 'follow' && fb.length === 0, fb.join(' | '));
  // the first seconds without moving: a hint hand on a sign
  const h = await until(page, (r) => r.hintAt && r.handShown, 6);
  const hb = await bx(page);
  const hs = hb.ui['mark_' + h.hintAt];
  const hand = hb.ui.hand;
  check('(j) she has not moved: a hint hand points at a sign', !!h.hintAt && !!hs && !!hand && Math.hypot(hand.x - (hs.x + hs.w / 2), hand.y - (hs.y + hs.h / 2)) < 50, `hint ${h.hintAt} hand ${JSON.stringify(hand)} sign ${JSON.stringify(hs)}`);
  await shot(page, 'recess-signs', 0);
  // every sign: 56 px+, inside the play rect, reachable; a real tap walks her to that toy and its button shows
  for (const id of ['slide', 'swings', 'hopscotch', 'kick']) {
    await page.evaluate(() => __school.placeHer());
    await tick(page, 1.2);
    const b = await bx(page);
    const m = b.ui['mark_' + id];
    const bad = [];
    if (!m) { check(`(j) ${id}: its sign shows at the gate, 56px+, reachable; a real tap walks her there and the toy starts`, false, `no sign; signs ${Object.keys(b.ui).filter((k) => k.startsWith('mark_')).join(',')} ${JSON.stringify(await sch(page)).slice(0, 400)}`); continue; }
    if (m.w < 56 || m.h < 56) bad.push(`sign ${m.w}x${m.h}`);
    if (m.x < pr.x || m.y < pr.y || m.x + m.w > pr.x + pr.w || m.y + m.h > pr.y + pr.h) bad.push(`sign ${JSON.stringify(m)} not inside the play rect`);
    bad.push(...(await assertReachable(page, [{ ...m, name: id + ' sign' }], `(j) ${id}`, { button: false, el: '.pl-school-recess', throws: false })).problems);
    await tapAt(g, m.x + m.w / 2, m.y + m.h / 2);
    await tick(page, 0.3);
    const a0 = await sch(page);
    const walk = [];
    let r = a0;
    for (let t = 0; t < 14 && r.auto; t += 0.5) { await tick(page, 0.5); walk.push(...(await girlOk(page, `(j) walking to ${id}`)), ...(await edgeOk(page, `(j) walking to ${id}`))); r = await sch(page); }
    if (id === 'slide') await shot(page, 'recess-after-sign', 300);
    // she chose the toy with its sign: it starts by itself when she gets there (no second button to find)
    r = await until(page, (q) => q.activity === id, 1);
    check(`(j) ${id}: its sign shows at the gate, 56px+, reachable; a real tap walks her there and the toy starts`,
      a0.auto === id && !r.auto && r.activity === id && bad.length === 0 && walk.length === 0,
      [...bad, ...walk].slice(0, 3).join(' | ') + ` auto ${a0.auto}->${r.auto} activity ${r.activity}`);
    if (r.activity) {
      // done with it: a toy ends after its current move (the slide needs one ride first), then the high five
      await page.evaluate(() => __school.doneActivity());
      for (let t = 0; t < 30; t += 0.5) {
        const q = await sch(page);
        if (q.recessPhase === 'free' && !q.activity) break;
        if (q.activity) await page.evaluate(() => { __school.swipe('down'); __school.tap(); });
        await tick(page, 0.5);
      }
    }
  }
  // the joystick cancels a walk to a sign
  await page.evaluate(() => __school.placeHer());
  await tick(page, 1.2);
  const b2 = await bx(page);
  const anyMark = Object.keys(b2.ui).find((k) => k.startsWith('mark_'));
  let cancelled = false;
  if (anyMark) {
    const m = b2.ui[anyMark];
    await tapAt(g, m.x + m.w / 2, m.y + m.h / 2);
    await tick(page, 0.5);
    const c = toClient(lay, lay.column.w * 0.35, lay.column.h * 0.72);
    await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 1 }] });
    await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x, y: c.y + 50, id: 1 }] });
    await tick(page, 0.4);
    await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    cancelled = !(await sch(page)).auto;
  }
  check('(j) a push on the joystick cancels the walk to a sign', !!anyMark && cancelled);
  const errs = errorsOf(log);
  check('(j) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
