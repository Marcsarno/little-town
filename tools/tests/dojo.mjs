// Tests for the place `dojo`, the jiu-jitsu class (docs/places/dojo.md, docs/PORTRAIT.md), in headless Chromium.
// Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/dojo.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: arriving at 390x844: the real models are in use (coach_dojo, the four kids in gis; arianna_gi when it exists, else
//    arianna, reported as usingGi), the clip pack plays on them, the kids' belts are recoloured; the bow-in UI
// b: a whole class at 390x844 with REAL touches (CDP touch events -> pointer events): the Bow button, the beat button on
//    the closing ring, swipes the way of the arrow (one wrong swipe first: the arrow comes back bigger, nothing fails);
//    every step in order; in the warm-up and the drills Arianna is 110 px+ tall and her posed body inside the play rect;
//    both girls inside the play rect in every pair clip; the coach inside it while he shows a move; buttons 56 px+ and
//    inside the column; text 18 px+; the stripe on her belt at the knot; the "Stripe 1 of 4!" card and its one big
//    button (real tap) leaves once with 2 stars and next 'town'; the save slice; a picture of every step, two mid-move
//    frames of pair drills
// c: no input at all: the class still reaches the stripe card (beats play themselves after two misses, the arrows after
//    a wait, the Bow button presses itself); no fail words anywhere
// d: the graduation: setProgress({ stripes: 4 }) before the class starts turns it into the graduation; the family loads
//    and sits on the bench; the coach ties the yellow belt (it turns yellow at the knot); confetti, a hug; the card says
//    "Yellow belt!", 3 stars, the save has belt yellow with 0 stripes; three pictures
// e: a whole class at 600x800 with real touches (the same layout checks; the room-edge check samples the camera at every
//    picture moment, with or without --shots)
// f: skipStep walks every step to the card; taps before the ring has closed far enough wait for the next tap
// Every picture moment (with or without --shots) also checks that the camera sees the room at the play rect's four
// corners (floor, wall, mat), never the empty space past the room's edges. The stripe / belt tie: both heads inside
// the play rect and overlapping by under 15% of the smaller, Arianna 250 px+ tall; the hero shot after it: her belt
// 40 px+ wide on screen.
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, WIDE, assertReachable, layout as colLayout, toClient } from '../layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f').split(',');
const dist = opt('--dist', null);
const shots = opt('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};
const errorsOf = (log) => realErrors(log).filter((e) => !e.includes('[art]') && !e.includes('GL Driver Message'));
const giExists = fs.existsSync(new URL('../../public/models/arianna_gi.glb', import.meta.url));

const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();
let shotN = 0;
/** Every picture moment: where the play rect's corners show no room. */
const edgeLog = { checked: 0, misses: [] };
const shot = async (page, name, wait = 0) => {
  const e = await page.evaluate(() => (window.__dojo ? __dojo.edges() : null));
  if (e) {
    edgeLog.checked++;
    const miss = e.filter((c) => !c.hit);
    if (miss.length) edgeLog.misses.push(`${name}: ${miss.map((c) => `(${c.x.toFixed(0)},${c.y.toFixed(0)})`).join(' ')}`);
  }
  if (!shots) return null;
  if (wait) await page.waitForTimeout(wait);   // CSS animations run on real time, not on manual ticks
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
  return file;
};

const st = (page) => page.evaluate(() => __dojo.state());
const tick = (page, s) => page.evaluate((s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) __lt.tick(1 / 60, false); }, s);
const step = (page, n = 2) => page.evaluate((n) => { for (let i = 0; i < n; i++) __lt.tick(1 / 60, false); return __dojo.state(); }, n);

async function open(size, extra = '') {
  const g = await openGame(browser, srv.url, { query: `place=dojo&nosave=1&scale=2${extra}`, scale: size.scale ?? 1, ...size });
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
  const ok = await g.page.evaluate(async () => {
    for (let i = 0; i < 1200; i++) {
      __lt.tick(1 / 30, false);
      const s = __lt.state();
      if (s.scene === 'dojo' && !s.switching && window.__dojo) return true;
      await new Promise((r) => setTimeout(r, 20));
    }
    return false;
  });
  if (!ok) throw new Error('the dojo place did not open');
  g.cdp = await g.page.context().newCDPSession(g.page);
  return g;
}

async function tapAt(g, x, y) {
  const lay = await colLayout(g.page);
  const c = toClient(lay, x, y);
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 2 }] });
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const PAIR = /^jj_(grip_pull|sweep|escape)_[ab]$/;
const DIRS = { up: [0, -1], down: [0, 1], right: [1, 0], left: [-1, 0] };
/** A real touch swipe (CDP touch events) from the middle of the screen's lower part, 150 px the given way. */
async function swipe(g, dir, len = 150) {
  const { page, cdp } = g;
  const lay = await colLayout(page);
  const f = await page.evaluate(() => __dojo.swipeFrom());
  const [dx, dy] = DIRS[dir];
  const from = { x: f.x - dx * len * 0.5, y: f.y - dy * len * 0.5 };
  const a = toClient(lay, from.x, from.y);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
  for (let i = 1; i <= 5; i++) {
    const p = toClient(lay, from.x + dx * len * (i / 5), from.y + dy * len * (i / 5));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The room-edge check for the pictures since the last call. */
function edgeCheck(label) {
  check(`${label} no shot shows past the room's floor and walls (${edgeLog.checked} shots checked, the play rect's four corners)`, edgeLog.checked > 0 && edgeLog.misses.length === 0, edgeLog.misses.slice(0, 4).join(' | '));
  edgeLog.checked = 0;
  edgeLog.misses = [];
}

/** Overlap of two boxes as a share of the smaller one. */
const overlapShare = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
};

/** At the knot: both faces show (heads inside the play rect, overlapping < 15%), she is 250 px+ tall. */
async function tieCheck(page, label) {
  const b = await page.evaluate(() => __dojo.boxes());
  const share = b.herHead && b.coachHead ? overlapShare(b.herHead, b.coachHead) : 1;
  check(`${label} at the knot both heads are in the play rect and overlap ${(share * 100).toFixed(0)}% (< 15%); she is ${b.ariannaPose.h.toFixed(0)} px tall (250+)`,
    inside(b.herHead, b.playRect, 1) && inside(b.coachHead, b.playRect, 1) && share < 0.15 && b.ariannaPose.h >= 250,
    `her head ${fmt(b.herHead)}, coach head ${fmt(b.coachHead)}, her ${fmt(b.ariannaPose)}`);
}

/** The hero shot: her belt (and stripes) 40 px+ wide on screen, her whole body in the play rect. */
async function heroCheck(page, label, usingGi) {
  const b = await page.evaluate(() => __dojo.boxes());
  if (usingGi) check(`${label} the hero shot: her belt is ${b.herBelt ? b.herBelt.w.toFixed(0) : 0} px wide (40+) and she is inside the play rect (${b.ariannaPose.h.toFixed(0)} px tall)`,
    b.herBelt && b.herBelt.w >= 40 && inside(b.ariannaPose, b.playRect, 1), `belt ${fmt(b.herBelt)}, her ${fmt(b.ariannaPose)}`);
  else check(`${label} the hero shot: she is inside the play rect (no gi: the belt is in the top band)`, inside(b.ariannaPose, b.playRect, 1), fmt(b.ariannaPose));
}

const inside = (b, r, m = 0.5) => b && b.x >= r.x - m && b.y >= r.y - m && b.x + b.w <= r.x + r.w + m && b.y + b.h <= r.y + r.h + m;
const overlap = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const fmt = (b) => (b ? `{x ${b.x.toFixed(0)}, y ${b.y.toFixed(0)}, w ${b.w.toFixed(0)}, h ${b.h.toFixed(0)}}` : 'null');

/** The screen contract for the class's UI right now: a list of problems. */
async function checkUi(page, label) {
  const lay = await colLayout(page);
  const b = await page.evaluate(() => __dojo.boxes());
  const bad = [];
  const col = { x: 0, y: 0, w: lay.column.w, h: lay.column.h };
  for (const [k, box] of Object.entries(b.ui)) if (k !== 'hint' && !inside(box, col)) bad.push(`${label}: ${k} ${fmt(box)} is outside the column`);
  for (const btn of b.buttons) {
    if (Math.min(btn.w, btn.h) < 56) bad.push(`${label}: button "${btn.name}" ${fmt(btn)} is under 56 px`);
    if (!inside(btn, col)) bad.push(`${label}: button "${btn.name}" is outside the column`);
  }
  for (const [k, v] of Object.entries(b.fonts)) if (v !== null && v < 18) bad.push(`${label}: ${k} text ${v}px < 18`);
  if (b.ui.belt && overlap(b.ui.belt, lay.hud.counters)) bad.push(`${label}: her belt ${fmt(b.ui.belt)} overlaps the HUD pills ${fmt(lay.hud.counters)}`);
  if (b.ui.belt && !inside(b.ui.belt, lay.topBand, 1)) bad.push(`${label}: her belt is not in the top band`);
  if (b.ui.strip && b.ui.strip.y < lay.playRect.y - 0.5) bad.push(`${label}: the strip is above the play rect`);
  return bad;
}

/**
 * Play a whole class like a child: the Bow button, the beat button when the ring has nearly closed, a swipe the way
 * of the arrow (the first arrow gets one wrong swipe first). Checks sizes and boxes on the way.
 */
async function playClass(g, label, { tag = '', pictures = true, wrongOnce = true } = {}) {
  const { page } = g;
  const bad = [];
  const sizes = { herMin: Infinity, herAt: '', herOut: [], pairOut: [], coachOut: [], pairFrames: 0, beatsTapped: 0, swipes: 0, bows: 0, wrong: 0 };
  const stepsSeen = [];
  let pairShots = 0, frames = 0, lastBeatKey = '', lastArrowKey = '', wrongDone = !wrongOnce, demoChecked = 0, s = await st(page);
  const shotKeys = new Set();
  const maxFrames = 60 * 420;
  while (frames < maxFrames) {
    s = await step(page, 2);
    frames += 2;
    if (s.ended) break;
    if (!stepsSeen.includes(s.step)) {
      stepsSeen.push(s.step);
      bad.push(...(await checkUi(page, `${label} ${s.step}`)));
    }
    const live = ['warmup', 'drill', 'roll', 'show'].includes(s.step);
    // sizes and boxes while she is at work: each beat, each arrow, each pair clip
    if (live && (s.beat || s.arrow || s.pairClip) && frames % 6 === 0) {
      const b = await page.evaluate(() => __dojo.boxes());
      const where = `${s.step} ${s.move} ${s.clips.her}`;
      if (s.beat || s.arrow) {
        if (b.arianna.h < sizes.herMin) { sizes.herMin = b.arianna.h; sizes.herAt = where; }
        if (!inside(b.ariannaPose, b.playRect, 1)) sizes.herOut.push(`${where} ${fmt(b.ariannaPose)}`);
      }
      if (s.pairClip && PAIR.test(s.clips.her)) {
        sizes.pairFrames++;
        if (!inside(b.ariannaPose, b.playRect, 1) || !inside(b.mayaPose, b.playRect, 1)) sizes.pairOut.push(`${where} her ${fmt(b.ariannaPose)} maya ${fmt(b.mayaPose)}`);
        if (b.arianna.h < sizes.herMin) { sizes.herMin = b.arianna.h; sizes.herAt = where; }
      }
    }
    // the coach while he shows a move (warm-up demo, drill demo); walking over and the
    // ready stance are skipped (the camera is still gliding onto him then)
    if (live && s.demo && !/^(walk|idle|jj_stance|seiza)/.test(s.clips.coach) && frames % 6 === 0) {
      const b = await page.evaluate(() => __dojo.boxes());
      demoChecked++;
      if (!inside(b.coachPose, b.playRect, 1)) sizes.coachOut.push(`${s.step} ${s.clips.coach} ${fmt(b.coachPose)}`);
    }
    // pictures: each step once it has settled, each warm-up move, the first two pair clips mid-move
    if (pictures) {
      const k = `${s.step}:${s.move}`;
      if ((s.beat || s.arrow || s.waiting === 'bow') && !shotKeys.has(k)) {
        shotKeys.add(k);
        await shot(page, `${tag}${s.step}${s.move ? '-' + s.move : ''}`, 250);
      }
      if (s.pairClip && pairShots < 2 && PAIR.test(s.clips.her)) {
        await tick(page, 1.0);
        frames += 60;
        pairShots++;
        await shot(page, `${tag}pair-mid-${pairShots}`);
      }
    }
    if (s.pairClip === 'belt_tie' && s.knotAt > 0 && !shotKeys.has('stripe')) {
      shotKeys.add('stripe');
      await tieCheck(page, label);
      if (pictures) await shot(page, `${tag}stripe-tied`);
    }
    if (s.shot === 'hero' && !shotKeys.has('hero')) {
      shotKeys.add('hero');
      await tick(page, 1.0);   // the camera eases onto her
      frames += 60;
      await heroCheck(page, label, s.usingGi);
      if (pictures) await shot(page, `${tag}stripe-hero`, 150);
    }
    if (s.shot === 'belt' && !shotKeys.has('belt')) {
      shotKeys.add('belt');
      await tick(page, 0.4);
      frames += 24;
      const b = await page.evaluate(() => __dojo.boxes());
      if (s.usingGi) check(`${label} the belt close-up: the new stripe (dark on the white belt) is ${b.herStripes ? b.herStripes.w.toFixed(0) : 0} px wide (8+; the model's stripe is 3.5 cm), inside the play rect`, b.herStripes && b.herStripes.w >= 8 && inside(b.herStripes, b.playRect, 1), `stripes ${fmt(b.herStripes)}, belt ${fmt(b.herBelt)}`);
      if (pictures) await shot(page, `${tag}stripe-closeup`, 150);
    }
    // a child's touches
    if (s.waiting === 'bow') {
      const b = await page.evaluate(() => __dojo.boxes());
      const btn = b.buttons.find((x) => /Bow/.test(x.name));
      if (btn) {
        const r = await assertReachable(page, [{ ...btn, name: 'Bow' }], `${label} bow`, { button: true, el: '.pl-dojo-btn', throws: false });
        bad.push(...r.problems);
        await tapAt(g, btn.x + btn.w / 2, btn.y + btn.h / 2);
        sizes.bows++;
      }
    } else if (s.beat && s.beat.toClose < 0.1) {
      const key = `${s.move}-${s.perfect + s.good + s.autoReps}`;
      if (key !== lastBeatKey) {
        lastBeatKey = key;
        const b = await page.evaluate(() => __dojo.boxes());
        if (b.beat) {
          const r = await assertReachable(page, [{ ...b.beat, name: 'beat' }], `${label} beat`, { button: true, el: '.pl-dojo-beat', throws: false });
          bad.push(...r.problems);
          await tapAt(g, b.beat.x + b.beat.w / 2, b.beat.y + b.beat.h / 2);
          sizes.beatsTapped++;
        }
      }
    } else if (s.arrow) {
      const key = `${s.step}-${s.move}-${s.swipesOk}-${s.swipesWrong}-${s.autoSwipes}`;
      if (key !== lastArrowKey) {
        lastArrowKey = key;
        await tick(page, 0.3);
        if (!wrongDone) {
          wrongDone = true;
          await swipe(g, s.arrow === 'up' ? 'down' : 'up');
          sizes.wrong++;
          const s2 = await step(page, 4);
          const big = await page.evaluate(() => document.querySelector('.pl-dojo-arrow')?.classList.contains('big'));
          check(`${label} a wrong-way swipe just shows the arrow again, bigger (no fail)`, s2.arrow === s.arrow && big && s2.swipesWrong === 1 && !s2.ended, `arrow ${s2.arrow}, big ${big}`);
          if (pictures) await shot(page, `${tag}arrow-bigger`, 200);
          lastArrowKey = `${s2.step}-${s2.move}-${s2.swipesOk}-${s2.swipesWrong}-${s2.autoSwipes}`;
        }
        await swipe(g, s.arrow);
        sizes.swipes++;
      }
    }
  }
  check(`${label} the class finished with real touches (${sizes.bows} bows, ${sizes.beatsTapped} beat taps, ${sizes.swipes} swipes; ${(frames / 60).toFixed(0)} s)`, s.ended, `step ${s.step}`);
  check(`${label} every step was reached in order`, JSON.stringify(stepsSeen) === JSON.stringify([...s.steps]) && s.stepLog.join() === s.steps.join(), `seen ${stepsSeen.join()}`);
  check(`${label} the taps landed on the beat (${s.perfect} perfect, ${s.good} good, ${s.autoReps} auto) and the swipes played the moves (${s.swipesOk} ok, ${s.autoSwipes} auto)`,
    s.perfect + s.good >= 10 && s.autoReps === 0 && s.swipesOk >= 9 && s.autoSwipes === 0, JSON.stringify({ perfect: s.perfect, good: s.good, auto: s.autoReps, ok: s.swipesOk }));
  check(`${label} warm-up and drills: Arianna is 110 px+ tall (min ${sizes.herMin.toFixed(0)} at ${sizes.herAt}) and her posed body inside the play rect`, sizes.herMin >= 110 && sizes.herOut.length === 0, sizes.herOut.slice(0, 3).join(' | '));
  check(`${label} both girls inside the play rect in every pair-clip frame checked (${sizes.pairFrames})`, sizes.pairFrames > 20 && sizes.pairOut.length === 0, sizes.pairOut.slice(0, 3).join(' | '));
  check(`${label} the coach inside the play rect while he shows the moves (${demoChecked} frames)`, demoChecked > 5 && sizes.coachOut.length === 0, sizes.coachOut.slice(0, 3).join(' | '));
  check(`${label} UI: nothing outside the column, buttons 56 px+ and reachable, text 18 px+, her belt clear of the HUD`, bad.length === 0, bad.slice(0, 3).join(' | '));
  check(`${label} the teamwork meter filled in the friendly roll`, s.teamwork === 1);
  check(`${label} the sounds played (bell, beat, mat, whoosh, slap, stripe)`, ['bell', 'beat', 'mat', 'whoosh', 'slap', 'stripe'].every((k) => s.sounds[k] > 0), JSON.stringify(s.sounds));
  return s;
}

/** The end card: one big button (64 px+) in the thumb zone, reachable; a real tap leaves once with the stars. */
async function endCard(g, label, s, { stars, title, tag = '' }) {
  const { page } = g;
  await page.waitForTimeout(900);
  await tick(page, 0.5);
  const bad = await checkUi(page, `${label} end`);
  const b = await page.evaluate(() => __dojo.boxes());
  const btn = b.buttons[0];
  const reach = btn ? await assertReachable(page, [{ ...btn, name: 'Back to town' }], `${label} end`, { button: true, el: '.pl-dojo-end', throws: false }) : { problems: ['no button'] };
  check(`${label} the end card: one big button (64 px+) in the thumb zone, reachable`, b.buttons.length === 1 && btn.h >= 64 && reach.problems.length === 0 && bad.length === 0, [...reach.problems, ...bad].slice(0, 3).join(' | '));
  const text = await page.evaluate(() => document.querySelector('.pl-dojo-card')?.textContent ?? '');
  check(`${label} the card says "${title}" and +${stars} stars`, text.includes(title) && text.includes(`+${stars}`), text);
  if (shots) await shot(page, `${tag}end-card`, 900);
  const n0 = await page.evaluate(() => (window.__placeLeft ?? []).length);
  if (btn) await tapAt(g, btn.x + btn.w / 2, btn.y + btn.h / 2);
  await tick(page, 0.2);
  if (btn) await tapAt(g, btn.x + btn.w / 2, btn.y + btn.h / 2);   // a second tap does nothing
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  check(`${label} a real tap on "Back to town" leaves once with ${stars} stars and next 'town'`, n0 === 0 && left.length === 1 && left[0].stars === stars && left[0].next === 'town', JSON.stringify(left));
}

// ------------------------------------------------------------------ (a) arriving
if (only.includes('a')) {
  const g = await open(PHONE);
  const { page, log } = g;
  const s = await st(page);
  check('(a) the real models are in use: coach_dojo and the kids in gis (leo_gi, zoe_gi, sam_gi, maya_gi), the clip pack fitted to all', s.usingModels && s.models.coach === 'coach_dojo' && s.models.maya === 'maya_gi' && s.models.leo === 'leo_gi', JSON.stringify(s.models));
  check(`(a) Arianna: ${giExists ? 'arianna_gi' : 'arianna (arianna_gi is not there yet)'} chosen at run time, usingGi ${s.usingGi}`, s.herModel === (giExists ? 'arianna_gi' : 'arianna') && s.usingGi === giExists, `${s.herModel}, usingGi ${s.usingGi}`);
  console.log(`  Arianna's model: ${s.herModel} (usingGi ${s.usingGi})`);
  const belts = await page.evaluate(() => {
    const sc = __dojo.scene;
    const col = (p) => { let c = null; p.actor.model.traverse((o) => { if (!o.isMesh || c) return; const m = (Array.isArray(o.material) ? o.material : [o.material]).find((x) => x.name === 'belt'); if (m) c = m.color.getHexString(); }); return c; };
    return Object.fromEntries([...sc.kids.entries()].map(([k, p]) => [k, col(p)]));
  });
  check('(a) the kids wear their own belts (Leo orange, Zoe and Sam yellow, Maya white), each a material of its own', belts.leo === 'ff8a2a' && belts.zoe === 'ffcf2e' && belts.sam === 'ffcf2e' && belts.maya === 'f7f4ee', JSON.stringify(belts));
  check('(a) the class opens with the bow in, everyone kneeling in seiza in the line', s.step === 'bow_in' && s.clips.her === 'seiza' && s.clips.coach === 'seiza', JSON.stringify(s.clips));
  await shot(page, 'arriving', 300);
  edgeCheck('(a)');
  const bad = await checkUi(page, '(a) arriving');
  check('(a) arriving: UI inside the column, text sizes, her belt in the top band clear of the HUD pills', bad.length === 0, bad.join(' | '));
  let s2 = s;
  for (let i = 0; i < 300 && s2.waiting !== 'bow'; i++) s2 = await step(page, 4);
  check('(a) fun within 10 seconds: the Bow button is up and waiting in under 10 s of game time', s2.waiting === 'bow' && s2.time < 10, `${s2.waiting} at ${s2.time.toFixed(1)} s`);
  const errs = errorsOf(log);
  check('(a) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (b) a whole class on the reference phone
if (only.includes('b')) {
  const g = await open(PHONE);
  const s = await playClass(g, '(b) 390x844');
  check('(b) a stripe was tied on at the knot and saved (1 stripe, 1 class, 2 stars), the top band shows it', s.knotAt > 0 && s.slice.stripes === 1 && s.slice.classes === 1 && s.slice.stars === 2 && s.beltShown.stripes === 1 && s.stripes === 1, JSON.stringify(s.slice));
  if (s.usingGi) check('(b) the stripe shows on her gi belt (stripe_1)', s.stripeShown === 1);
  await endCard(g, '(b) 390x844', s, { stars: 2, title: 'Stripe 1 of 4!' });
  edgeCheck('(b) 390x844');
  const errs = errorsOf(g.log);
  check('(b) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await g.page.close();
}

// ------------------------------------------------------------------ (c) no input at all
if (only.includes('c')) {
  const g = await open(PHONE);
  const { page } = g;
  let s = await st(page);
  let hint = false;
  const said = new Set();
  for (let i = 0; i < 120 && !s.ended; i++) {
    s = await page.evaluate(() => __dojo.fastForward(4));
    if (s.hint) hint = true;
    if (s.say) said.add(s.say);
  }
  check(`(c) with no touch at all the class still reaches the stripe card (${s.time.toFixed(0)} s of game time)`, s.ended && s.stepLog.join() === 'bow_in,warmup,drill,roll,bow_out' && s.slice.stripes === 1, `step ${s.step}`);
  check(`(c) no touch: the moves played anyway (${s.autoReps} beats, ${s.autoSwipes} swipes) and the hand hint showed`, s.autoReps >= 10 && s.autoSwipes >= 9 && hint, JSON.stringify({ auto: s.autoReps, swipes: s.autoSwipes, hint }));
  await page.waitForTimeout(300);
  const all = await page.evaluate(() => document.querySelector('.pl-dojo')?.textContent ?? '');
  check('(c) never a "you lose", "wrong" or "fail" anywhere', ![...said, all].some((x) => /\blos[te]\b|lose|loser|wrong|fail/i.test(x)), [...said].join(' / '));
  check('(c) the class takes about three minutes or more of game time without input, and moves on', s.time > 120 && s.time < 400, `${s.time.toFixed(0)} s`);
  const errs = errorsOf(g.log);
  check('(c) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (d) the graduation
if (only.includes('d')) {
  const g = await open(PHONE);
  const { page } = g;
  let s = await page.evaluate(() => __dojo.setProgress({ stripes: 4 }));
  check('(d) setProgress({ stripes: 4 }) before the class gets going turns it into the graduation', s.graduation && s.steps.join() === 'bow_in,show,belt,bow_out' && s.stripes === 4, s.steps.join());
  for (let i = 0; i < 200 && !s.familyReady; i++) { await page.waitForTimeout(100); s = await step(page, 2); }
  check('(d) the family (mom, dad, Lilah, Djadju, Babcia) is loaded for it and sits on the bench', s.familyReady && s.family.length === 5, s.family.join());
  const famBest = {};
  let knotSeen = false, heroSeen = false, beltSeen = false, famShots = 0, colourBefore = s.herBeltColor, colourAtKnot = null, beltAtKnot = null, hugged = false, seated = 0, famSize = 0, lastShot = '';
  for (let i = 0; i < 60 * 300 && !s.ended; i++) {
    s = await step(page, 3);
    if (s.waiting === 'bow' || (s.beat && s.beat.toClose < 0.1)) await page.evaluate(() => __dojo.tap());
    if (s.arrow) await page.evaluate((d) => __dojo.swipe(d), s.arrow);
    if (s.shot === 'family' && lastShot !== 'family') {
      famShots++;
      await tick(page, 0.9);   // the camera eases onto the bench
      if (famShots === 1) seated = await page.evaluate(() => __dojo.scene.family.filter((p) => /sit|seated/.test(p.actor.current)).length);
      await shot(page, famShots === 1 ? 'grad-1-family-bench' : 'grad-4-family-cheers', 200);
    }
    if (s.shot === 'family' && famShots === 1 && i % 4 === 0) {
      // the pan along the bench: each of them seen with the face in the play rect, big enough to know
      const b = await page.evaluate(() => __dojo.boxes());
      for (const h of b.familyHeads) if (h.w > 0 && inside(h, b.playRect, 1)) famBest[h.id] = Math.max(famBest[h.id] ?? 0, h.w);
    }
    lastShot = s.shot;
    if (s.knotAt > 0 && !knotSeen) {
      knotSeen = true;
      colourAtKnot = s.herBeltColor;
      beltAtKnot = s.beltShown;
      await tieCheck(page, '(d) graduation');
      await shot(page, 'grad-2-belt-tie');
    }
    if (s.shot === 'hero' && !heroSeen) {
      heroSeen = true;
      await tick(page, 1.0);
      await heroCheck(page, '(d) graduation', s.usingGi);
      await shot(page, 'grad-3-yellow-hero', 150);
    }
    if (s.shot === 'belt' && !beltSeen) {
      beltSeen = true;
      await tick(page, 0.4);
      const b = await page.evaluate(() => __dojo.boxes());
      if (s.usingGi) check(`(d) the belt close-up: the yellow belt is ${b.herBelt ? b.herBelt.w.toFixed(0) : 0} px wide (100+), inside the play rect`, b.herBelt && b.herBelt.w >= 100 && inside(b.herBelt, b.playRect, 1), fmt(b.herBelt));
      await shot(page, 'grad-3b-belt-closeup', 150);
    }
    if (s.clips.her === 'hug' && !hugged) {
      hugged = true;
      await tick(page, 1.0);
      const b = await page.evaluate(() => __dojo.boxes());
      const mom = b.family.find((f) => f.id === 'mom');
      check(`(d) the hug with Mom is close: Mom ${mom ? mom.h.toFixed(0) : 0} px tall (230+), Arianna ${b.ariannaPose.h.toFixed(0)} (180+), both inside the play rect`, mom && mom.h >= 230 && b.ariannaPose.h >= 180 && inside(b.ariannaPose, b.playRect, 1) && inside(mom, b.playRect, 1), `her ${fmt(b.ariannaPose)} mom ${fmt(mom)}`);
      await shot(page, 'grad-5-hug');
    }
  }
  famSize = Math.min(...['mom', 'dad', 'lilah', 'djadju', 'babcia'].map((id) => famBest[id] ?? 0));
  check(`(d) the family shot pans along the bench: all five seated, each face seen in the play rect at ${famSize.toFixed(0)} px+ wide (30+)`, seated === 5 && famSize >= 30, `seated ${seated}, best head widths ${JSON.stringify(famBest)}`);
  check('(d) the family is shown twice (at the bow-in, cheering after the belt)', famShots >= 2, `${famShots}`);
  check('(d) the graduation ran to the card (bow in, show, new belt, bow out)', s.ended && s.stepLog.join() === 'bow_in,show,belt,bow_out', s.stepLog.join());
  check(`(d) at the knot her belt turned yellow (${s.usingGi ? 'on her gi: ' + colourBefore + ' -> ' + colourAtKnot : 'in the top band: ' + JSON.stringify(beltAtKnot)})`,
    s.usingGi ? colourAtKnot === '#ffcf2e' && colourBefore !== colourAtKnot : beltAtKnot?.belt === 'yellow', '');
  check('(d) the yellow belt is saved: belt yellow, 0 stripes, graduations [yellow], 3 stars', s.slice.belt === 'yellow' && s.slice.stripes === 0 && s.slice.graduations.join() === 'yellow' && s.stars === 3, JSON.stringify(s.slice));
  check('(d) confetti, the family cheering and a hug with Mom', s.sounds.fanfare > 0 && s.sounds.family > 0 && hugged);
  await endCard(g, '(d) graduation', s, { stars: 3, title: 'Yellow belt!', tag: 'grad-' });
  edgeCheck('(d) graduation');
  const errs = errorsOf(g.log);
  check('(d) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (e) the widest column
if (only.includes('e')) {
  const g = await open(WIDE);
  const s = await playClass(g, '(e) 600x800', { tag: 'wide-', pictures: true, wrongOnce: false });
  await endCard(g, '(e) 600x800', s, { stars: 2, title: 'Stripe 1 of 4!', tag: 'wide-' });
  edgeCheck('(e) 600x800');
  const errs = errorsOf(g.log);
  check('(e) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await g.page.close();
}

// ------------------------------------------------------------------ (f) skipStep, early taps
if (only.includes('f')) {
  const g = await open(PHONE);
  const { page } = g;
  let s = await st(page);
  const order = [];
  for (let k = 0; k < 8 && !s.ended; k++) {
    order.push(s.step);
    if (s.step === 'warmup') {
      // a tap straight after the ring appears is too early: it waits for the ring
      for (let i = 0; i < 600 && !s.beat; i++) s = await step(page, 4);
      await page.evaluate(() => __dojo.tap());
      s = await step(page, 2);
      const early = s.perfect + s.good;
      for (let i = 0; i < 200 && s.beat && s.beat.toClose > 0.05; i++) s = await step(page, 2);
      await page.evaluate(() => __dojo.tap());
      s = await step(page, 2);
      check('(f) a tap long before the ring closes waits; the next tap on the ring counts', early === 0 && s.perfect + s.good === 1, `early ${early}, then ${s.perfect + s.good}`);
    }
    await page.evaluate(() => __dojo.skipStep());
    s = await step(page, 4);
  }
  check('(f) skipStep walks all five steps to the card', order.join() === 'bow_in,warmup,drill,roll,bow_out' && s.ended && s.slice.stripes === 1, `${order.join()} ended ${s.ended}`);
  const errs = errorsOf(g.log);
  check('(f) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
