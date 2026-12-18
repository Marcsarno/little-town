// Tests for the place `dojo`, the martial arts class (docs/places/dojo.md, docs/DOJO_COMBOS.md, docs/PORTRAIT.md), in
// headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/dojo.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// The class: bow in -> warm-up (two solo moves on the beat) -> Bag time (the combo pads: Coach calls a combination, she
// taps the picture pads in order, Arianna throws each strike at the bag; the noodle swings for a block; six to eight
// combos a class) -> bow out (the stripe, or the next belt, appears on her; a high five) -> end card.
// a: arriving at 390x844: the real models are in use (coach_dojo, the four kids in gis; arianna_gi when it exists, else
//    arianna, reported as usingGi), the clip pack plays on them, the kids' belts are recoloured; the bow-in UI
// b: a whole class at 390x844 with REAL touches (CDP touch events -> pointer events): the Bow button, the beat button on
//    the closing ring, the combo pads (each pad the coach called, in order, as fast as a child taps: the taps are
//    buffered); every step in order; in the warm-up and at the bag Arianna is 110 px+ tall and her posed body inside
//    the play rect; the bag (the real model) inside it too; whoever shows a move inside it; buttons 56 px+ and inside
//    the column; the pads 72 px+, in the thumb zone and not covered; text 18 px+; every combo done first time, one
//    hit on the bag per strike, the bag rocks; the stripe
//    appears on her belt; the "Stripe 1 of 4!" card and its one big button (real tap) leaves once with 2 stars and next
//    'town'; the save slice; a picture of every step
// c: no input at all: the class still reaches the stripe card (beats play themselves after two misses, the combo moves
//    and the Bow button after a wait); no fail words anywhere
// d: the fifth class: setProgress({ stripes: 4 }) before the class starts; the same steps; at the end her belt turns
//    yellow (no ceremony), confetti; the card says "Yellow belt!", 3 stars, the save has belt yellow with 0 stripes
// e: a whole class at 600x800 with real touches (the same layout checks; the room-edge check samples the camera at every
//    picture moment, with or without --shots)
// f: skipStep walks every step to the card; taps before the ring has closed far enough wait for the next tap
// g: the strikes at the bag (hook __dojo.hit): each of jab, cross, hook, kick_front, kick_round at its `contact` time
//    has its striking point on the bag's surface (measured on her bones, within 6 cm), a picture of each; the five
//    chains of docs/DOJO_COMBOS.md flow: no hand or foot jumps between two frames, she never stands frozen between two
//    strikes, the bag is hit once per strike, she ends in the guard; with --shots, frames of every chain
// h: the combo pads: a wrong pad wobbles and the same combo comes again, slower and guided (the next pad glows); three
//    quick taps while her body is still busy are all thrown, in order (the taps are buffered); no console errors
// Every picture moment (with or without --shots) also checks that the camera sees the room at the play rect's four
// corners (floor, wall, mat), never the empty space past the room's edges. The hero shot after the bow out: her belt
// 40 px+ wide on screen.
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, WIDE, assertReachable, layout as colLayout, toClient } from '../layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f,g,h').split(',');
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

/** The room-edge check for the pictures since the last call. */
function edgeCheck(label) {
  check(`${label} no shot shows past the room's floor and walls (${edgeLog.checked} shots checked, the play rect's four corners)`, edgeLog.checked > 0 && edgeLog.misses.length === 0, edgeLog.misses.slice(0, 4).join(' | '));
  edgeLog.checked = 0;
  edgeLog.misses = [];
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
 * Play a whole class like a child: the Bow button, the beat button when the ring has nearly closed, the bag button
 * each round. Checks sizes and boxes on the way.
 */
async function playClass(g, label, { tag = '', pictures = true } = {}) {
  const { page } = g;
  const bad = [];
  const sizes = { herMin: Infinity, herAt: '', herOut: [], bagOut: [], demoOut: [], beatsTapped: 0, padTaps: 0, padRounds: 0, bows: 0, tiltMax: 0, bagFrames: 0 };
  const stepsSeen = [];
  let frames = 0, lastBeatKey = '', lastPadKey = '', lastRound = -1, demoChecked = 0, s = await st(page);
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
    const live = ['warmup', 'bag'].includes(s.step);
    // sizes and boxes while she is at work: each beat, each bag round and strike (not in a camera move: the
    // finisher's low-angle shot of the last strike fills the screen while the pads are faded out)
    if (live && (s.beat || s.bag.turn || s.bag.strike) && !s.cine && frames % 6 === 0) {
      const b = await page.evaluate(() => __dojo.boxes());
      const where = `${s.step} ${s.move} ${s.clips.her}`;
      if (b.arianna.h < sizes.herMin) { sizes.herMin = b.arianna.h; sizes.herAt = where; }
      if (!inside(b.ariannaPose, b.playRect, 1)) sizes.herOut.push(`${where} ${fmt(b.ariannaPose)}`);
      if (s.step === 'bag') {
        sizes.bagFrames++;
        if (!inside(b.bag, b.playRect, 1)) sizes.bagOut.push(`${where} ${fmt(b.bag)}`);
      }
    }
    if (s.step === 'bag') sizes.tiltMax = Math.max(sizes.tiltMax, Math.abs(s.bag.tilt));
    // whoever shows a move (the coach, Leo for the forward roll); walking over and the ready stance are
    // skipped (the camera is still gliding onto him then)
    if (s.step === 'warmup' && s.demo && !/^(walk|idle|jj_stance|seiza)/.test(s.clips.demo) && frames % 6 === 0) {
      const b = await page.evaluate(() => __dojo.scene.poseBox(__dojo.scene.demoBy ?? __dojo.scene.coach));
      const r = await page.evaluate(() => __dojo.boxes().playRect);
      demoChecked++;
      if (!inside(b, r, 1)) sizes.demoOut.push(`${s.clips.demo} by ${s.demoBy ?? 'coach'} ${fmt(b)}`);
    }
    // pictures: each step once it has settled, each warm-up move, the bag before a round and mid-combo
    if (pictures) {
      const k = `${s.step}:${s.move}`;
      if ((s.beat || (s.bag.turn && s.bag.round === 0) || s.waiting === 'bow') && !shotKeys.has(k)) {
        shotKeys.add(k);
        await shot(page, `${tag}${s.step}${s.move ? '-' + s.move : ''}`, 250);
      }
      if (s.bag.strike === 'cross' && !shotKeys.has('cross')) {
        shotKeys.add('cross');
        await tick(page, 0.2);
        frames += 12;
        await shot(page, `${tag}bag-cross`);
      }
    }
    if (s.shot === 'hero' && s.awardAt > 0 && !shotKeys.has('hero')) {
      shotKeys.add('hero');
      await tick(page, 0.6);   // the camera has eased onto her; the stripe has just appeared
      frames += 36;
      await heroCheck(page, label, s.usingGi);
      if (pictures) await shot(page, `${tag}stripe-hero`, 150);
    }
    if (s.shot === 'belt' && !shotKeys.has('belt')) {
      shotKeys.add('belt');
      await tick(page, 0.4);
      frames += 24;
      const b = await page.evaluate(() => __dojo.boxes());
      if (s.usingGi) check(`${label} the belt close-up: the new stripe (dark on the white belt) is ${b.herStripes ? b.herStripes.w.toFixed(0) : 0} px wide (8+; the model's stripe is 3.5 cm), inside the play rect`, b.herStripes && b.herStripes.w >= 8 && inside(b.herStripes, b.playRect, 1), fmt(b.herStripes));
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
    } else if (s.step === 'bag' && s.bag.turn && s.bag.next) {
      // the pad the coach called next, straight away (a quick child: the taps wait for her body)
      const key = `${s.bag.round}-${s.bag.retries}-${s.bag.expect}`;
      if (key !== lastPadKey) {
        lastPadKey = key;
        const pads = await page.evaluate(() => __dojo.pads());
        if (s.bag.round !== lastRound) {
          lastRound = s.bag.round;
          sizes.padRounds++;
          const r = await assertReachable(page, pads.map((p) => ({ ...p.box, name: `pad ${p.id}` })), `${label} pads`, { button: true, min: 72, el: '.pl-dojo-pad', throws: false });
          bad.push(...r.problems);
        }
        const p = pads.find((x) => x.id === s.bag.next);
        if (p) { await tapAt(g, p.box.x + p.box.w / 2, p.box.y + p.box.h / 2); sizes.padTaps++; }
      }
    }
  }
  check(`${label} the class finished with real touches (${sizes.bows} bows, ${sizes.beatsTapped} beat taps, ${sizes.padTaps} pad taps in ${sizes.padRounds} combos; ${(frames / 60).toFixed(0)} s)`, s.ended, `step ${s.step}`);
  check(`${label} every step was reached in order (bow in, warm-up, bag time, bow out)`, JSON.stringify(stepsSeen) === JSON.stringify([...s.steps]) && s.stepLog.join() === 'bow_in,warmup,bag,bow_out', `seen ${stepsSeen.join()}`);
  check(`${label} the taps landed on the beat (${s.perfect} perfect, ${s.good} good, ${s.autoReps} auto)`, s.perfect + s.good >= 6 && s.autoReps === 0, JSON.stringify({ perfect: s.perfect, good: s.good, auto: s.autoReps }));
  const strikes = await page.evaluate(() => __dojo.scene.plan.combos.flat().filter((m) => m !== 'block').length);
  check(`${label} Bag time: ${s.bag.done} of ${s.bag.combos} combos done by her own taps (${s.bag.auto} moves played themselves, ${s.bag.retries} again), ${s.bag.blocks} blocks, ${s.bag.hits} hits on the bag (one a strike: ${strikes}), it rocked (${(sizes.tiltMax * 57.3).toFixed(1)} degrees at most, under 12)`,
    s.bag.combos >= 6 && s.bag.done === s.bag.combos && s.bag.retries === 0 && s.bag.auto === 0 && s.bag.hits === strikes && sizes.tiltMax > 0.01 && sizes.tiltMax < 0.21, JSON.stringify({ ...s.bag, bar: undefined }));
  check(`${label} the bag is the real model and inside the play rect in every frame checked (${sizes.bagFrames})`, s.bag.model === 'dojo_props.glb' && sizes.bagFrames > 10 && sizes.bagOut.length === 0, `${s.bag.model}; ${sizes.bagOut.slice(0, 3).join(' | ')}`);
  check(`${label} warm-up and bag: Arianna is 110 px+ tall (min ${sizes.herMin.toFixed(0)} at ${sizes.herAt}) and her posed body inside the play rect`, sizes.herMin >= 110 && sizes.herOut.length === 0, sizes.herOut.slice(0, 3).join(' | '));
  check(`${label} whoever shows a move is inside the play rect (${demoChecked} frames)`, demoChecked > 5 && sizes.demoOut.length === 0, sizes.demoOut.slice(0, 3).join(' | '));
  check(`${label} UI: nothing outside the column, buttons 56 px+ and reachable, the pads 72 px+ in the thumb zone (${sizes.padRounds} combos checked), text 18 px+, her belt clear of the HUD`, sizes.padRounds > 0 && bad.length === 0, bad.slice(0, 3).join(' | '));
  check(`${label} the sounds played (bell, beat, mat, stripe)`, ['bell', 'beat', 'mat', 'stripe'].every((k) => s.sounds[k] > 0), JSON.stringify(s.sounds));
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
  const reach = btn ? await assertReachable(page, [{ ...btn, name: 'Back to town' }], `${label} end`, { button: true, el: '.pl-dojo-end, .pl-dojo-exit', throws: false }) : { problems: ['no button'] };
  check(`${label} the end card: one big button (64 px+) in the thumb zone, reachable`, b.buttons.length === 1 && btn.h >= 64 && reach.problems.length === 0 && bad.length === 0, [...reach.problems, ...bad].slice(0, 3).join(' | '));
  const text = await page.evaluate(() => document.querySelector('.pl-dojo-card')?.textContent ?? '');
  check(`${label} the card says "${title}" and +${stars} stars`, text.includes(title) && text.includes(`+${stars}`), text);
  if (shots) await shot(page, `${tag}end-card`, 900);
  const n0 = await page.evaluate(() => (window.__placeLeft ?? []).length);
  if (btn) await tapAt(g, btn.x + btn.w / 2, btn.y + btn.h / 2);
  await tick(page, 0.2);
  if (btn) await tapAt(g, btn.x + btn.w / 2, btn.y + btn.h / 2);   // a second tap does nothing
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  // Dec 19 button map: the way out is the ✕ (bottom left), there from the first frame; a place opened on its own
  // (?place=dojo) opens again after leaving, so the second tap may leave that fresh class (0 stars): only one paid leave
  const paid = left.filter((l) => l.stars > 0);
  check(`${label} a real tap on "Back to town" leaves once with ${stars} stars and next 'town'`, n0 === 0 && paid.length === 1 && left[0].stars === stars && left[0].next === 'town', JSON.stringify(left));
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
  check('(b) the stripe appeared on her at the bow out and is saved (1 stripe, 1 class, 2 stars), the top band shows it', s.awardAt > 0 && !s.newBelt && s.slice.stripes === 1 && s.slice.classes === 1 && s.slice.stars === 2 && s.beltShown.stripes === 1 && s.stripes === 1, JSON.stringify(s.slice));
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
  check(`(c) with no touch at all the class still reaches the stripe card (${s.time.toFixed(0)} s of game time)`, s.ended && s.stepLog.join() === 'bow_in,warmup,bag,bow_out' && s.slice.stripes === 1, `step ${s.step}`);
  check(`(c) no touch: the moves played anyway (${s.autoReps} beats, ${s.bag.auto} combo moves, ${s.bag.done} of ${s.bag.combos} combos, ${s.bag.hits} hits) and the hand hint showed`, s.autoReps >= 6 && s.bag.auto > 0 && s.bag.done === s.bag.combos && s.bag.hits > 0 && hint, JSON.stringify({ auto: s.autoReps, bag: { ...s.bag, bar: undefined }, hint }));
  await page.waitForTimeout(300);
  const all = await page.evaluate(() => document.querySelector('.pl-dojo')?.textContent ?? '');
  check('(c) never a "you lose", "wrong" or "fail" anywhere', ![...said, all].some((x) => /\blos[te]\b|lose|loser|wrong|fail/i.test(x)), [...said].join(' / '));
  check('(c) the class takes between one and five minutes of game time without input, and moves on', s.time > 60 && s.time < 300, `${s.time.toFixed(0)} s`);
  const errs = errorsOf(g.log);
  check('(c) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (d) the fifth class: the next belt
if (only.includes('d')) {
  const g = await open(PHONE);
  const { page } = g;
  let s = await page.evaluate(() => __dojo.setProgress({ stripes: 4 }));
  check('(d) setProgress({ stripes: 4 }) before the class gets going: the same class, and it ends with the next belt', s.graduation && s.steps.join() === 'bow_in,warmup,bag,bow_out' && s.stripes === 4, s.steps.join());
  const colourBefore = s.herBeltColor;
  let heroSeen = false, beltSeen = false, colourAtAward = null, beltAtAward = null;
  for (let i = 0; i < 60 * 300 && !s.ended; i++) {
    s = await step(page, 3);
    if (s.waiting === 'bow' || (s.beat && s.beat.toClose < 0.1)) await page.evaluate(() => __dojo.tap());
    if (s.step === 'bag' && s.bag.turn && s.bag.next) await page.evaluate((id) => __dojo.pad(id), s.bag.next);
    if (s.awardAt > 0 && colourAtAward === null) { colourAtAward = s.herBeltColor; beltAtAward = s.beltShown; }
    if (s.shot === 'hero' && s.awardAt > 0 && !heroSeen) {
      heroSeen = true;
      await tick(page, 0.6);
      await heroCheck(page, '(d) new belt', s.usingGi);
      await shot(page, 'belt-1-yellow-hero', 150);
    }
    if (s.shot === 'belt' && !beltSeen) {
      beltSeen = true;
      await tick(page, 0.4);
      const b = await page.evaluate(() => __dojo.boxes());
      if (s.usingGi) check(`(d) the belt close-up: the yellow belt is ${b.herBelt ? b.herBelt.w.toFixed(0) : 0} px wide (100+), inside the play rect`, b.herBelt && b.herBelt.w >= 100 && inside(b.herBelt, b.playRect, 1), fmt(b.herBelt));
      await shot(page, 'belt-2-closeup', 150);
    }
  }
  check('(d) the class ran to the card (bow in, warm-up, bag time, bow out), no ceremony step', s.ended && s.stepLog.join() === 'bow_in,warmup,bag,bow_out', s.stepLog.join());
  check(`(d) at the bow out her belt turned yellow (${s.usingGi ? 'on her gi: ' + colourBefore + ' -> ' + colourAtAward : 'in the top band: ' + JSON.stringify(beltAtAward)})`,
    s.newBelt && (s.usingGi ? colourAtAward === '#ffcf2e' && colourBefore !== colourAtAward : beltAtAward?.belt === 'yellow'), '');
  check('(d) the yellow belt is saved: belt yellow, 0 stripes, graduations [yellow], 3 stars', s.slice.belt === 'yellow' && s.slice.stripes === 0 && s.slice.graduations.join() === 'yellow' && s.stars === 3, JSON.stringify(s.slice));
  check('(d) a fanfare and confetti for the new belt', s.sounds.fanfare > 0, JSON.stringify(s.sounds));
  await endCard(g, '(d) new belt', s, { stars: 3, title: 'Yellow belt!', tag: 'belt-' });
  edgeCheck('(d) new belt');
  const errs = errorsOf(g.log);
  check('(d) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (e) the widest column
if (only.includes('e')) {
  const g = await open(WIDE);
  const s = await playClass(g, '(e) 600x800', { tag: 'wide-', pictures: true });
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
  check('(f) skipStep walks all four steps to the card', order.join() === 'bow_in,warmup,bag,bow_out' && s.ended && s.slice.stripes === 1, `${order.join()} ended ${s.ended}`);
  const errs = errorsOf(g.log);
  check('(f) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (g) the strikes at the bag, the chains
if (only.includes('g')) {
  const g = await open(PHONE, '&audit=1');
  const { page } = g;
  /** Her striking point (the pack json's `strike`: a bone and a point on it) and the bag, in the room. */
  const probe = (clip) => page.evaluate((clip) => {
    const sc = __dojo.scene, m = sc.her.actor.model;
    m.updateMatrixWorld(true);
    const info = window.__pack?.info ? __pack.info(clip) : null;
    const pos = (n) => { const o = m.getObjectByName(n); return o ? o.getWorldPosition(new sc.her.pos.constructor()) : null; };
    const pts = {};
    for (const n of ['handL', 'handR', 'footL', 'footR', 'hips']) { const p = pos(n); if (p) pts[n] = [p.x, p.y, p.z]; }
    let tip = null;
    if (info?.strike) {
      const o = m.getObjectByName(info.strike.bone);
      if (o) { const p = o.localToWorld(new sc.her.pos.constructor(...info.strike.point)); tip = [p.x, p.y, p.z]; }
    }
    const s = __dojo.state();
    return { pts, tip, bag: s.bag, clip: s.clips.her, y: sc.her.pos.y };
  }, clip);
  const strikes = ['jab', 'cross', 'hook', 'kick_front', 'kick_round'];
  const gaps = [];
  await tick(page, 2.5);   // the step card has gone
  for (const c of strikes) {
    const h = await page.evaluate((c) => __dojo.hit([c]), c);
    const at = h.strikes[0].contact;
    await tick(page, at);
    const p = await probe(c);
    const tip = p.tip ?? p.pts[/kick/.test(c) ? 'footR' : c === 'cross' ? 'handR' : 'handL'];
    const gap = Math.hypot(tip[0] - p.bag.at[0], tip[2] - p.bag.at[1]) - p.bag.radius;
    gaps.push({ c, gap, h: tip[1] - p.y, hits: p.bag.hits, measured: p.tip ? 'point' : 'joint' });
    await shot(page, `bag-${c}-contact`);
    await tick(page, h.length - at + 0.4);
  }
  check(`(g) each strike's point is on the bag at its contact: ${gaps.map((x) => `${x.c} ${(x.gap * 100).toFixed(1)} cm at ${(x.h * 100).toFixed(0)} cm up`).join(', ')} (gap to the surface, -6 to +3 cm; minus = pressed in)`,
    gaps.every((x) => x.gap > -0.06 && x.gap < 0.03), JSON.stringify(gaps.map((x) => x.measured)));
  const chains = [['jab', 'cross'], ['jab', 'cross', 'hook'], ['jab', 'cross', 'kick_round'], ['kick_front', 'jab', 'cross'], ['jab', 'cross', 'block_high', 'cross']];
  for (const ch of chains) {
    const name = ch.join('-');
    const hits0 = (await st(page)).bag.hits;
    const h = await page.evaluate((ch) => __dojo.hit(ch), ch);
    const n = Math.round((h.length + 0.3) * 60);
    let prev = null, jump = 0, jumpAt = '', still = 0, stillMax = 0, lastClip = '';
    const seen = [], moved = [];
    for (let f = 0; f < n; f++) {
      const s = await step(page, 1);
      const p = await probe(null);
      if (p.clip !== lastClip) { seen.push(p.clip); lastClip = p.clip; }
      if (prev) {
        let d = 0;
        for (const k of ['handL', 'handR', 'footL', 'footR']) d = Math.max(d, Math.hypot(p.pts[k][0] - prev.pts[k][0], p.pts[k][1] - prev.pts[k][1], p.pts[k][2] - prev.pts[k][2]));
        if (d > jump) { jump = d; jumpAt = `${(f / 60).toFixed(2)} s in ${p.clip}`; }
        moved.push({ d, at: `${(f / 60).toFixed(2)} s in ${p.clip}` });
        // frozen: nothing moves a millimetre (the guard's own bounce moves more than that)
        still = d < 0.0005 && f < h.length * 60 ? still + 1 : 0;
        stillMax = Math.max(stillMax, still);
      }
      prev = p;
      if (shots && f % 6 === 3 && f < h.length * 60) await shot(page, `chain-${name}-${String(f).padStart(3, '0')}`);
      void s;
    }
    const s = await st(page);
    const want = ch.filter((c) => !/block/.test(c)).length;
    // a pop: one frame in which a hand or foot moves far more than in the frames either side of it (a fast
    // punch or kick speeds up and slows down over several frames; a jump between two clips does not)
    const pops = moved.filter((m, i) => i > 0 && i < moved.length - 1 && m.d > 0.03 + 2.5 * Math.max(moved[i - 1].d, moved[i + 1].d));
    check(`(g) chain ${name}: ${(h.length).toFixed(2)} s, every strike plays in turn (${seen.join(' > ')}), ${s.bag.hits - hits0} hits on the bag (${want}), no pop (the fastest hand or foot moves ${(jump * 100).toFixed(1)} cm in a frame at ${jumpAt}, under 14, and no frame stands out from its neighbours), never frozen (${stillMax} still frames, under 6), ends in the guard`,
      ch.every((c) => seen.includes(c)) && s.bag.hits - hits0 === want && jump < 0.14 && pops.length === 0 && stillMax < 6 && s.clips.her === 'guard', pops.slice(0, 3).map((m) => `${(m.d * 100).toFixed(1)} cm at ${m.at}`).join(' | '));
  }
  edgeCheck('(g) at the bag');
  const errs = errorsOf(g.log);
  check('(g) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (h) the combo pads: a wrong tap, buffered taps
if (only.includes('h')) {
  const g = await open(PHONE);
  const { page } = g;
  await page.evaluate(() => { __dojo.skipStep(); __dojo.skipStep(); });   // to Bag time (class 1: [J] [X] [J,X] [J,J,X] ...)
  let s = await st(page);
  const turn = async (round) => { for (let i = 0; i < 900 && !(s.step === 'bag' && s.bag.turn && s.bag.round === round && s.bag.next); i++) s = await step(page, 2); return s.bag.turn; };
  const padAt = async (id) => (await page.evaluate(() => __dojo.pads())).find((p) => p.id === id)?.box ?? null;
  const tapPad = async (id) => { const b = await padAt(id); if (b) await tapAt(g, b.x + b.w / 2, b.y + b.h / 2); return !!b; };
  // the first two combos, one pad each
  for (const r of [0, 1]) { await turn(r); await tapPad(s.bag.next); }
  // combo 3 is jab-cross: she taps Cross first
  await turn(2);
  const before = { ...s.bag };
  await tapPad('cross');
  s = await step(page, 2);
  const wrong = { missed: s.bag.missed, wrongs: s.bag.wrongs - before.wrongs, say: s.say };
  // the same combo again, guided: the coach calls it, then the next pad glows before she taps
  for (let i = 0; i < 900 && !(s.bag.turn && s.bag.guided && s.bag.retries > before.retries); i++) s = await step(page, 2);
  await tick(page, 0.1);
  s = await st(page);
  const glow = s.bag.padHint?.pad ?? null;
  await shot(page, 'pads-wrong-then-guided', 150);
  for (let k = 0; k < 2 && s.bag.next; k++) { await tapPad(s.bag.next); s = await step(page, 2); }
  for (let i = 0; i < 600 && s.bag.round === 2; i++) s = await step(page, 2);
  check(`(h) a wrong pad: it wobbles, "${wrong.say}", the same jab-cross again, slower and guided (the ${glow} pad glows), and then it is done`,
    wrong.missed === 'wrong' && wrong.wrongs === 1 && s.bag.retries === before.retries + 1 && glow === 'jab' && s.bag.done === before.done + 1 && s.bag.round === 3, JSON.stringify({ wrong, glow, retries: s.bag.retries, done: s.bag.done, round: s.bag.round }));
  // combo 4 is jab-jab-cross: three quick taps with no frame between them, while her body is busy with the first
  await turn(3);
  const h0 = s.bag.hits, a0 = s.bag.auto;
  await tapPad('jab'); await tapPad('jab'); await tapPad('cross');
  s = await step(page, 2);
  const queued = { expect: s.bag.expect, queue: s.bag.queue.join(','), thrown: s.bag.thrown };
  for (let i = 0; i < 600 && s.bag.round === 3; i++) s = await step(page, 2);
  check(`(h) three quick taps while she is still throwing the first: all three wait in turn (${JSON.stringify(queued)}) and all three are thrown, ${s.bag.hits - h0} hits, none played by itself`,
    queued.expect === 3 && queued.thrown <= 1 && s.bag.hits - h0 === 3 && s.bag.auto === a0 && s.bag.log.slice(-3).join() === 'jab,jab,cross', JSON.stringify({ queued, log: s.bag.log.slice(-4) }));
  const errs = errorsOf(g.log);
  check('(h) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
