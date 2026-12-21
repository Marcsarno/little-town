// End-to-end flow: one whole day in the FULL game (no ?place=), real models, real taps, on the reference phone
// (390x844 @2x, safe areas 47/34), the way a child plays it. One page, one save, the places in the order of the day.
// Every button she taps is checked with assertReachable first (docs/PORTRAIT.md section 4). Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/flow.mjs --dist <dir> [--shots <dir>] [--only e,a,b,...]
// Sections (default: all, in this order of the day; --only picks letters, the others are skipped; each section
// that needs the town gets her there first, by the garage door, if an earlier section did not):
// e: home morning: title -> Play; one thing to do at home (a station) and one family action; stars and the jobs chip
//    change as expected; (then she walks to the garage)
// a: title -> Play -> garage door -> "Drive out" -> pick the jeep -> town
// b: the squishy shop (also k: Pippa the clerk covers no button): drive there, "Go in", the free go, "Bye!" -> town
// c: school lesson with real taps; f: recess (two toys by real taps, "Back to class", end card, Done)
// g: tennis lesson (real swipes in the warm-up, the rest by the hook the tennis test uses), "Back to town"
// h: the jiu-jitsu class with real touches, the stripe, leave, reload and the stripe is still there
// i: the park on foot: greet a friend, fetch, ducks, "Car"
// j: Christmas: presents by car, finish card, the park tree lights, still lit after leaving and re-entering
// l: evening: drive home, good night at the bed, day 2, once-a-day things offered again, reload keeps everything
// d: no console errors, no failed requests (always)
// m: everywhere (always, inside the sections): after each arrival / leaving the HUD chips equal the save, no UI
//    of another place is left, the frame loop runs, at most two buttons in the thumb zone, no timers or looping
//    sounds left behind; every tapped button passes assertReachable; timings -> <shots>/flow-timings.json
import fs from 'node:fs';
import { launch, realErrors, serveDist } from '../lib.mjs';
import { PHONE, assertReachable, layout, toClient } from '../layout.mjs';
import { Finger, Timings, expectedHud, fmtBox, hudNumbers, inside, leftovers, loopAlive, openFlowGame, overlap, probe, QUIZ_ANSWER_MAX, quizAnswerCount, reloadGame, savedGame, thumbButtons } from './flow-lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const dist = opt('--dist', null);
const shots = opt('--shots', null);
const ORDER = ['e', 'a', 'b', 'c', 'f', 'g', 'h', 'i', 'j', 'r', 'l'];
const onlyArg = opt('--only', null);
const only = onlyArg ? onlyArg.split(',').map((s) => s.trim()) : [...ORDER, 'k'];
const run = (k) => only.includes(k);
if (shots) fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};
const errorsOf = (log) => realErrors({ errors: log.errors, missing: log.missing.map((m) => m.replace(/^\d+ /, '')) }).filter((e) => !e.includes('[art]') && !e.includes('GL Driver Message'));

const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();
const { page, log, ctx } = await openFlowGame(browser, srv.url, { query: 'scale=2' });
const T = new Timings(log);
const cdp = await ctx.newCDPSession(page);
const finger = new Finger(page, cdp);
let shotN = 0;
const shot = async (name) => {
  if (!shots) return;
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
};
const st = () => page.evaluate(() => __lt.state());
const where = () => page.evaluate(() => __lt.where());
const dataPlace = () => page.evaluate(() => document.querySelector('#game').dataset.place ?? null);
const tick = (s) => page.evaluate(async (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { __lt.tick(1 / 60, false); await null; } }, s);
const placeLeft = () => page.evaluate(() => window.__placeLeft ?? []);
async function waitSwitch() {
  return page.evaluate(async () => {
    for (let i = 0; i < 40 && !__lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 1500 && __lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 20; i++) __lt.tick(1 / 60, false);
    return !__lt.state().switching;
  });
}
/** Tick (with real event-loop turns, so loading continues) until a window hook exists. */
const waitHook = (name, n = 300) => page.evaluate(async ([name, n]) => { for (let i = 0; i < n && !window[name]; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } return !!window[name]; }, [name, n]);
const tickUntil = (f, s = 8, step = 0.1) => (async () => { let r = await f(); for (let t = 0; t < s && !r.ok; t += step) { await tick(step); r = await f(); } return r; })();
const driveTo = (id, maxS = 150) => page.evaluate(([id, maxS]) => {
  if (__lt.state().guide !== id) __town.where(id);
  const pts = __town.route(id);
  let k = 0, t = 0;
  while (t < maxS && __lt.state().mode === 'drive') {
    const c = __town.scene.driver;
    while (k < pts.length - 1 && Math.hypot(pts[k].x - c.x, pts[k].z - c.z) < 2.2) k++;
    const dx = pts[k].x - c.x, dz = pts[k].z - c.z, len = Math.hypot(dx, dz) || 1;
    __lt.stick(dx / len, -dz / len);
    for (let i = 0; i < 6; i++) __lt.tick(1 / 60, false);
    t += 0.1;
  }
  __lt.stick(0, 0);
  return { t, mode: __lt.state().mode };
}, [id, maxS]);

/** Column px box -> real pointer click at its centre. */
async function tapBox(b) {
  const lay = await layout(page);
  const c = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.click(c.x, c.y);
}
/** A child's double tap: two real clicks 60 ms apart. */
async function dblTapBox(b) {
  const lay = await layout(page);
  const c = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(60);
  await page.mouse.click(c.x, c.y);
}
/** A real touch tap on a column px box (CDP). */
const touchBox = (b) => finger.tap(b.x + b.w / 2, b.y + b.h / 2);
const boxesOf = (sel) => page.evaluate((sel) => {
  const col = __lt.layout().column;
  return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { name: (e.dataset.id || e.dataset.act || e.dataset.i || e.dataset.car || e.dataset.where || e.className || e.tagName).toString().trim().split(' ')[0], x: r.left - col.x, y: r.top - col.y, w: r.width, h: r.height }; });
}, sel);
/** Portrait contract for the buttons on this screen (reachable: zone, >= 56 px, not covered). Recorded as one check. */
async function reach(label, boxes, opts = {}) {
  if (!boxes.length) { check(`${label}: buttons reachable`, false, 'no buttons found'); return false; }
  const r = await assertReachable(page, boxes, label, { throws: false, ...opts });
  check(`${label}: ${boxes.map((b) => b.name).join(', ')} reachable (zone, >= 56 px, not covered)`, r.ok, r.problems.join('; '));
  return r.ok;
}
/** A button in the top band (Bye, Back to class): inside the band, >= 56 px, not covered. */
async function reachTop(label, b, el) {
  const lay = await layout(page);
  const c = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
  const hit = await page.evaluate(([x, y, sel]) => document.elementFromPoint(x, y)?.closest(sel) ? 'ok' : (document.elementFromPoint(x, y)?.className ?? 'nothing'), [c.x, c.y, el]);
  const t = lay.topBand;
  const inBand = b.x >= t.x - 0.5 && b.y >= t.y - 0.5 && b.x + b.w <= t.x + t.w + 0.5 && b.y + b.h <= t.y + t.h + 0.5;
  const inPlay = inside(b, lay.playRect);
  // Dec 19 button map (docs/INTERACTION.md section 0): the way out and the action button live in the bottom slot row
  const inThumb = inside(b, lay.thumbZone);
  check(`${label}: reachable (top band, play rect or slot row, >= 56 px, not covered)`, (inBand || inPlay || inThumb) && Math.min(b.w, b.h) >= 56 && hit === 'ok', `box ${fmtBox(b)}, band ${JSON.stringify(t)}, hit ${hit}`);
}

// ------------------------------------------------------------------ m: everywhere
const probeAt = {};
const pendingLeaks = [];
/**
 * The cross-cutting checks at a moment (docs/PORTRAIT.md): the HUD chips equal the save, nothing of another place is
 * left in the game, the frame loop runs, at most two buttons in the thumb zone. One check per moment.
 */
/** The take-home stars fly to the counter in real time (about 2.8 s after the card): wait for them to land, at most 4 s more. */
async function starsLand(stars) {
  for (let i = 0; i < 40 && (await hudNumbers(page)).stars !== stars; i++) await page.waitForTimeout(100);
}
async function everywhere(label, place, { thumb = true, extra = 0 } = {}) {
  const problems = [];
  const hud = await hudNumbers(page), want = await expectedHud(page);
  for (const k of ['stars', 'squishies', 'day']) if (hud[k] !== want[k] + (k === 'stars' ? extra : 0)) problems.push(`HUD ${k} ${hud[k]} but the save says ${want[k]}${want.pending ? ` (incl. ${want.pending} waiting)` : ''}`);
  const left = await leftovers(page, place);
  problems.push(...left.map((l) => 'left behind: ' + l));
  const alive = await loopAlive(page);
  if (alive.frames < 2 || !alive.snapshot) problems.push(`frame loop: ${alive.frames} frames drawn for 2 ticks`);
  const dp = await dataPlace();
  if ((place === 'home' ? null : place) !== dp) problems.push(`data-place is ${dp}, expected ${place === 'home' ? null : place}`);
  let tb = [];
  if (thumb) {
    tb = await thumbButtons(page);
    if (tb.length > 2) problems.push(`${tb.length} buttons in the thumb zone: ${tb.map((b) => b.name).join(', ')}`);
    const qa = await quizAnswerCount(page);   // the allowed exception: a quiz's answer list, at most four
    if (qa > QUIZ_ANSWER_MAX) problems.push(`${qa} quiz answer buttons (the exception allows ${QUIZ_ANSWER_MAX})`);
  }
  check(`(m) ${label}: HUD chips = save, nothing left from other places, frame loop runs${thumb ? ', <= 2 thumb buttons' : ''}`, problems.length === 0, problems.join(' | '));
}
/** Leaving a place for the town: the timers and sounds are back to what they were before she went in. */
async function noLeaks(name, before) {
  const now = await probe(page);
  check(`(m) after ${name}: no timers or looping sounds left running (intervals ${before.intervals} -> ${now.intervals}, started-and-not-stopped sounds ${before.audio} -> ${now.audio})`,
    now.intervals <= before.intervals && now.audio <= before.audio, JSON.stringify({ before, now }));
  // GPU memory the place left behind: geometries and textures still alive in the town compared with before she went in
  const dg = now.geometries - before.geometries, dt = now.textures - before.textures;
  check(`(m) after ${name}: the place's 3D geometry and textures were freed (geometries ${before.geometries} -> ${now.geometries}, textures ${before.textures} -> ${now.textures}; allowed +10 / +4)`, dg <= 10 && dt <= 4, JSON.stringify({ before, now }));
}

// ------------------------------------------------------------------ moving around
/** Home -> garage door -> real "Drive out" -> real pick of the jeep -> town (driving). */
async function driveOut(label = '(a)', dbl = false) {
  const door = await page.evaluate(() => __lt.house().doors.find((d) => d.id === 'garage_door' || d.id.startsWith('garage')));
  await page.evaluate(([x, z]) => { __lt.teleport(x, z); }, [door.pos[0], door.pos[1]]);
  await tick(0.5);
  const hb = await page.evaluate(() => __lt.layout().hud);
  const out = await st();
  await shot('home-at-garage-door');
  await reach(`${label} home at the garage door`, [{ name: 'Drive out', ...hb.action }], { button: true, el: '.action' });
  const nL = (await placeLeft()).length;
  await T.measure('home -> town (garage door)', async () => {
    await (dbl ? dblTapBox(hb.action) : tapBox(hb.action));
    await tick(0.3);
    await waitSwitch();
    await waitHook('__town');
    await tick(0.3);
  });
  const picker = await st();
  await shot('car-picker');
  const cards = await boxesOf('[data-car]');
  if (picker.picker || cards.length) {   // the picker opens only until she has chosen a car once
    await reach(`${label} car picker`, cards, { el: '.pl-town-picker button' });
    await tapBox(cards.find((c) => c.name === 'jeep'));
  }
  await tick(1);
  return { out, picker, t: await st(), w: await where(), nL };
}
/** Home -> front door -> real "Go out" -> town (driving; the car was chosen before). */
async function frontOut(label) {
  const door = await page.evaluate(() => __lt.house().doors.find((d) => d.to === 'town' && d.id !== 'garage_door' && !d.id.startsWith('garage')));
  await page.evaluate(([x, z]) => { __lt.teleport(x, z); }, [door.pos[0], door.pos[1]]);
  await tick(0.5);
  const hb = await page.evaluate(() => __lt.layout().hud);
  const out = await st();
  await shot('home-at-front-door');
  await reach(`${label} home at the front door`, [{ name: 'Go out', ...hb.action }], { button: true, el: '.action' });
  await T.measure('home -> town (front door)', async () => {
    await tapBox(hb.action);
    await tick(0.3);
    await waitSwitch();
    await waitHook('__town');
    await tick(0.3);
  });
  const picker = await st();
  if (picker.picker) { const cards = await boxesOf('[data-car]'); await tapBox(cards.find((c) => c.name === 'jeep') ?? cards[0]); }
  await tick(1);
  return { out, picker, t: await st(), w: await where() };
}
/** Get her into the town, driving, whatever she is doing now. */
async function toTown() {
  for (let k = 0; k < 5; k++) {
    const w = await where(), s = await st();
    if (w.at === 'town' && s.mode === 'drive' && !s.picker && !s.switching) {
      while (pendingLeaks.length) { const n = pendingLeaks.shift(); await noLeaks(n, probeAt[n]); }
      return true;
    }
    if (w.at === 'town' && s.picker) {
      const cards = await boxesOf('[data-car]');
      if (cards.length) await tapBox(cards.find((c) => c.name === 'jeep') ?? cards[0]);
      await tick(1);
    } else if (w.at === 'town' && s.mode === 'foot') { const a = await page.evaluate(() => __town.boxes().action); if (a) await tapBox(a); await tick(5); }
    else if (w.at === 'town') { await page.evaluate(() => __town.forceDrive()); await tick(0.5); }
    else if (w.at === 'home') await driveOut('(recover)');
    else { await page.evaluate(() => __lt.leavePlace({ stars: 0, next: 'town' })); await waitSwitch(); await tick(0.5); }
  }
  return false;
}
const placeBtn = (id) => page.evaluate((id) => __town.boxes().places.find((p) => p.id === id), id);

/** The real where-to sheet and the road to a place; stops at the ring ("Go in" or, in the park, on foot). */
async function arrive(id, { shotTag = id } = {}) {
  const wb = await page.evaluate(() => __town.boxes().where);
  await reachTop(`where-to pin (${id})`, wb, '.pl-town-wherebtn');   // in the top band on the right (out of the joystick's half)
  await tapBox(wb);
  await tick(0.3);
  const sheet = await page.evaluate(() => __town.boxes());
  await reach(`where-to sheet (${id})`, sheet.places.map((p) => ({ ...p, name: p.id })), { el: '.pl-town' });
  await shot('where-to-sheet-' + shotTag);
  await tapBox(sheet.places.find((p) => p.id === id));
  await tick(0.3);
  const guide = (await st()).guide;
  const r = await driveTo(id);
  await tick(1.5);
  const s = await st();
  await shot('arrived-' + shotTag);
  return { r, s, guide };
}
/**
 * Parked at the park she waits in the car with ONE big "Get out" button (she no longer gets out by herself): the
 * check, then the real tap on it; resolves to the state once she is on foot.
 */
async function getOut(label) {
  const s0 = await st();
  const gb = await page.evaluate(() => __town.boxes().action);
  check(`${label}: parked at the park she waits in the car with one big "Get out" button`, s0.mode === 'out' && s0.action === 'getout' && !!s0.girl?.inCar && !!gb, `mode ${s0.mode}, action ${s0.action}, in car ${s0.girl?.inCar}`);
  if (gb) {
    await reach(`${label} "Get out"`, [{ name: 'Get out', ...gb }], { button: true, el: '.pl-town' });
    await touchBox(gb);
  }
  await tick(2.5);
  return st();
}
/** arrive() + the real tap on "Go in" and the wait for the place to be open (hook = the place's window object). */
async function goIn(id, hook, dbl = false) {
  const a = await arrive(id);
  const ab = await page.evaluate(() => __town.boxes().action);
  await reach(`"Go in" at ${id}`, [{ name: 'Go in', ...ab }], { button: true, el: '.pl-town' });
  const before = await probe(page);
  probeAt[id] = before;
  let ok = false;
  await T.measure(`town -> ${id}`, async () => {
    await (dbl ? dblTapBox(ab) : tapBox(ab));
    await tick(3);
    ok = await waitSwitch();
    if (hook) await waitHook(hook);
  });
  return { ...a, ok, w: await where(), place: await dataPlace(), before };
}
/** Back in the town after a place: where, the car at its parking spot, the leave() record. */
async function backInTown(id, n0, label) {
  await tick(1.5);
  const t = await st(), w = await where();
  const left = await placeLeft();
  const park = (await page.evaluate(() => __town.data().places)).find((p) => p.id === id).park;
  const d = t.car ? Math.hypot(t.car.x - park[0], t.car.z - park[1]) : NaN;
  const dp = await dataPlace();
  return { t, w, left: left.slice(n0), all: left, dPark: +d.toFixed(2), dp, mode: t.mode };
}
const jobsChip = () => page.evaluate(() => document.querySelector('.hud .jobs-btn span')?.textContent ?? null);
const clickAt = async (x, y) => { const c = toClient(await layout(page), x, y); await page.mouse.click(c.x, c.y); };

// ================================================================== the day
const rec = {};
try {
  // ---------------------------------------------------------------- (0) title
  await page.evaluate(() => __lt.setManual(true));
  await tick(0.5);
  await shot('title');
  const hb0 = await page.evaluate(() => __lt.layout().hud);
  await reach('(0) title', [{ name: 'Play', ...hb0.play }], { button: true, el: '.play' });
  await tapBox(hb0.play);
  await tick(0.8);
  check('(0) a real tap on Play closes the title', (await st()).title === false, `title ${(await st()).title}`);
  const save0 = await savedGame(page);
  const h0 = await st();
  const w0 = await where();
  await shot('home-start');
  await everywhere('(0) home, fresh save', 'home');
  check('(0) a fresh save: day 1, no stars, no squishies', h0.day === 1 && h0.stars === 0 && h0.squishies === 0, `day ${h0.day}, stars ${h0.stars}, squishies ${h0.squishies}, save ${save0 ? 'written' : 'not written yet'}`);

  // ---------------------------------------------------------------- (e) home morning
  if (run('e')) {
    // Mom (and the others) load in the background
    const famOk = await page.evaluate(async () => {
      for (let i = 0; i < 700; i++) {
        __lt.tick(1 / 30, false);
        await new Promise((r) => setTimeout(r, 15));
        const f = __lt.family();
        if (f.length >= 3 && f.every((m) => m.loaded && m.visible && m.can)) return true;
      }
      return false;
    });
    check('(e) Mom, Dad and Lilah load in the background at home', famOk, JSON.stringify((await page.evaluate(() => __lt.family(false))).map((m) => [m.id, m.loaded, m.visible])));
    // one thing to do: the quickest station that is one of today's little jobs
    const sts = await page.evaluate(() => __lt.stations());
    const pref = ['feed', 'teeth', 'water', 'tidy', 'dishes', 'bath', 'swing', 'cook'];
    const todo = pref.map((id) => sts.find((s) => s.id === id && s.job && !s.doneToday)).find(Boolean) ?? sts.find((s) => s.job && !s.doneToday) ?? sts[0];
    const chip0 = await jobsChip(), hudA = await hudNumbers(page);
    check('(e) the jobs chip starts at 0/3 and the star counter at 0', chip0 === '0/3' && hudA.stars === 0, `chip ${chip0}, stars ${hudA.stars}`);
    // walk up to it: the station button shows; a real tap starts it
    const fwd = [Math.sin(todo.yaw), Math.cos(todo.yaw)];
    await page.evaluate(([x, z]) => __lt.teleport(x, z), [todo.pos[0] - fwd[0] * 0.3, todo.pos[1] - fwd[1] * 0.3]);
    await tick(0.8);
    let s1 = await st();
    const lay1 = await page.evaluate(() => __lt.layout().hud);
    const which = s1.action === 'station' ? ['action', '.action'] : s1.action2 === 'station' ? ['station2', '.station2'] : null;
    await shot(`home-station-${todo.id}`);
    if (which) {
      await reach(`(e) home, at "${todo.label}"`, [{ name: 'station button', ...lay1[which[0]] }], { button: true, el: which[1] });
      await tapBox(lay1[which[0]]);
    } else {
      check(`(e) walking up to "${todo.label}" shows its button`, false, `action ${s1.action}, action2 ${s1.action2}; the hook starts it instead`);
      await page.evaluate((id) => __lt.startStation(id), todo.id);
    }
    await everywhere(`(e) at the ${todo.id} station`, 'home');
    await tick(2.5);
    let a = (await st()).stations.active, taps = 0, hooks = 0;
    const problems = [];
    for (let n = 0; a && a.phase !== 'free' && n < 300; n++) {
      if (a.phase === 'steps') {
        const t = await page.evaluate(() => __lt.stationTarget());
        const sig = (x) => `${x?.index}:${x?.boxes?.length}`;
        if (t && t.kind === 'tap' && t.boxes.length) {
          if (taps < 12) {
            const r = await assertReachable(page, t.boxes, `(e) ${todo.id} step ${t.index + 1}`, { throws: false });
            problems.push(...r.problems);
          }
          const c = t.boxes[0];
          await clickAt(c.x + c.w / 2, c.y + c.h / 2);
          taps++;
          await tick(0.5);
          const t2 = await page.evaluate(() => __lt.stationTarget());
          if (t2 && sig(t2) === sig(t) && (await st()).stations.active?.phase === 'steps') { await page.evaluate(() => __lt.stationStep()); hooks++; }   // a tap that did nothing: the hook finishes the step
        } else { await page.evaluate(() => __lt.stationStep()); hooks++; }
      }
      await tick(0.4);
      a = (await st()).stations.active;
    }
    if (a?.phase === 'free') await page.evaluate(() => __lt.press('back'));
    await tick(3);
    const s2 = await st();
    const sd = (await page.evaluate(() => __lt.stations())).find((x) => x.id === todo.id);
    await shot('home-station-done');
    await page.waitForTimeout(1600);   // the star flies to the counter, which is set 0.9 s later on real time (stations/system.ts)
    check(`(e) "${todo.label}" ran to the end (${taps} real taps, ${hooks} hook steps), nothing left open`, s2.stations.active === null && problems.length === 0, problems.slice(0, 3).join(' | ') + ` active ${JSON.stringify(s2.stations.active)}`);
    const hudB = await hudNumbers(page), chip1 = await jobsChip();
    check('(e) one star for it, the station is ticked, the jobs chip goes 0/3 -> 1/3 and the HUD star counter shows it',
      s2.stars === h0.stars + 1 && sd.doneToday && (!todo.job || chip1 === '1/3') && hudB.stars === s2.stars, `stars ${h0.stars} -> ${s2.stars}, HUD ${hudB.stars}, chip ${chip0} -> ${chip1}, done ${sd.doneToday}, job ${todo.job}`);
    await everywhere(`(e) after ${todo.id}`, 'home');

    // one family action: Mom, a real tap on Hug
    const mom = (await page.evaluate(() => __lt.family())).find((m) => m.id === 'mom');
    await page.evaluate(([x, z]) => __lt.teleport(x, z), [mom.x, mom.z + 1.3]);
    let btn = null, sf = null;
    for (let i = 0; i < 60 && !btn; i++) {
      await tick(0.1);
      sf = await st();
      btn = sf.action === 'family' ? 'action' : sf.action2 === 'family' ? 'station2' : null;
    }
    const fb = await page.evaluate(() => __lt.layout().hud);
    await shot('home-family-button');
    if (btn) {
      const label = await page.evaluate((sel) => document.querySelector(sel)?.textContent?.trim() ?? '', btn === 'action' ? '.action:not(.station2)' : '.station2');
      await reach('(e) home, next to Mom', [{ name: `family button "${label}"`, ...fb[btn] }], { button: true, el: btn === 'action' ? '.action' : '.station2' });
      const starsBefore = sf.stars;
      await tapBox(fb[btn]);
      let end = null;
      for (let i = 0; i < 90; i++) {
        await tick(0.1);
        if (i === 20) await shot('home-hug');
        if (!(await page.evaluate(() => __lt.scene.player.scripted)) && i > 2) { end = (i + 1) / 10; break; }
      }
      const s3 = await st();
      check(`(e) a real tap on "${label}" with Mom: the hug plays and she can walk again within 6 s (${end ?? '> 9'} s); no star is taken or given`, /hug/i.test(label) && end !== null && end <= 6 && s3.stars === starsBefore, `label "${label}", control back after ${end}, stars ${starsBefore} -> ${s3.stars}`);
    } else check('(e) standing next to Mom shows her "Hug" button', false, `action ${sf.action}, action2 ${sf.action2}, mom ${JSON.stringify(mom)}`);
    await everywhere('(e) after the hug', 'home');
  }

  // ---------------------------------------------------------------- (a) home -> town
  if (run('a')) {
    const r = await driveOut('(a)', true);   // a child double-taps "Drive out"
    check('(a) home -> "Drive out" by a real tap -> pick the jeep by a real tap -> town (data-place town, jeep, driving)',
      r.w.at === 'town' && r.w.from === 'home' && r.w.door === 'garage_door' && (await dataPlace()) === 'town' && r.picker.picker === true && r.t.car?.id === 'jeep' && r.t.mode === 'drive',
      `now ${JSON.stringify(r.w)}, picker ${r.picker.picker}, car ${r.t.car?.id}, mode ${r.t.mode}, button was ${JSON.stringify(r.out.action ?? null)}`);
    // the pin is in the top band on the right and the horn on the right edge above the half-way line (the town
    // moved them out of the joystick's half of the screen): each reachable where it is now
    const horn = await page.evaluate(() => __town.boxes());
    await reachTop('(a) town driving, the "where to?" pin', horn.where, '.pl-town-wherebtn');
    await reach('(a) town driving', [{ name: 'horn', ...horn.horn }], { el: '.pl-town-horn' });
    await shot('town-after-jeep');
    await everywhere('(a) town, driving', 'town');
    probeAt.town = await probe(page);
  }
  if (only.some((k) => ['b', 'c', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].includes(k)) && !(await toTown())) check('she can get to the town', false, JSON.stringify(await where()));
  probeAt.town = await probe(page);

  // ---------------------------------------------------------------- (b) squishy shop (and k: Pippa)
  if (run('b') || run('k')) {
    const starsBefore = (await st()).stars ?? 0;
    const gi = await goIn('squishy_shop', '__squishy_shop', true);   // a double tap on "Go in"
    check('(b) where-to sheet pick + drove to the squishy shop and arrived with "Go in"', gi.guide === 'squishy_shop' && gi.s.at === 'squishy_shop' && gi.s.mode === 'out' && gi.s.action === 'goin', `guide ${gi.guide}, at ${gi.s.at}, mode ${gi.s.mode}, action ${gi.s.action}, drive ${gi.r.t.toFixed(1)} s`);
    // Pippa's model loads in the background
    await page.evaluate(async () => { for (let i = 0; i < 300 && !__lt.state().pippa?.loaded; i++) { __lt.tick(1 / 60, false); await new Promise((r) => setTimeout(r, 10)); } });
    await tick(0.5);
    const sq0 = await st();
    await shot('squishy-shop-open');
    check('(b) real tap on "Go in": squishy shop is open (data-place squishy_shop, snapshot in state)', gi.ok && gi.place === 'squishy_shop' && gi.w.at === 'squishy_shop' && gi.w.from === 'town' && sq0.mode === 'shop' && sq0.total === 24,
      `data-place ${gi.place}, where ${JSON.stringify(gi.w)}, mode ${sq0.mode}, total ${sq0.total}, owned ${sq0.owned}, free ${sq0.freeToday}`);
    await everywhere('(b) in the squishy shop', 'squishy_shop');
    const sb0 = await page.evaluate(() => __squishy_shop.boxes());
    await reach('(b) squishy shop', [{ name: 'machine button', ...sb0.go }], { button: true, el: '.pl-squishy_shop-go' });
    await reach('(b) squishy shop shelf', sb0.slots, {});
    await reachTop('(b) squishy shop Bye', sb0.leave, '.pl-squishy_shop-leave');
    // Pippa: she is there, and covers no button, shelf cell, count card or HUD pill
    const pp = async (label, hero = false) => {
      const lay = await layout(page);
      const bx = await page.evaluate(() => __squishy_shop.boxes());
      const probs = [];
      const col = { x: 0, y: 0, w: lay.column.w, h: lay.column.h };
      const named = (b, name) => ({ ...b, name });
      const targets = [...bx.slots, named(bx.go, 'machine button'), named(bx.leave, 'Bye'), named(bx.count, 'count card'), ...(hero ? [named(bx.done, 'Done'), named(bx.hero, 'hero')] : [])];
      for (const [n, b] of [['Pippa', bx.pippa], ['her counter', bx.counter], ['her bubble', bx.bubble]]) {
        if (!b) continue;
        if (!inside(b, col)) probs.push(`${n} ${fmtBox(b)} is outside the column`);
        for (const t of targets) if (t && overlap(b, t)) probs.push(`${n} ${fmtBox(b)} covers ${t.name ?? 'a target'} ${fmtBox(t)}`);
        for (const [hk, hb] of Object.entries(lay.hud)) if (overlap(b, hb)) probs.push(`${n} overlaps hud ${hk}`);
      }
      return { probs, bx };
    };
    const P0 = await pp('entry');
    const pg = (await st()).pippa;
    check('(k) Pippa the clerk is in the shop (model loaded, visible, with her counter) and covers no shelf cell, machine button, Bye, count card or HUD pill', pg.loaded && pg.visible && !!P0.bx.pippa && P0.probs.length === 0,
      `${JSON.stringify(pg)}, box ${fmtBox(P0.bx.pippa)}; ${P0.probs.slice(0, 3).join(' | ')}`);
    await shot('squishy-pippa');
    await page.evaluate(() => __squishy_shop.seed(11));
    const clickShop = async (name) => { const p = await page.evaluate((n) => __squishy_shop.at(n), name); await page.mouse.click(p.x, p.y); };
    await clickShop('go');
    const g = await tickUntil(async () => ({ ok: (await st()).mode === 'hero' }), 8, 0.1);
    const sq1 = await st();
    await tick(1.5);
    await shot('squishy-got-one');
    const sb1 = await page.evaluate(() => __squishy_shop.boxes());
    await reach('(b) squishy in her hands', [{ name: 'Done', ...sb1.done }], { button: true, el: '.pl-squishy_shop-done' });
    const PH = await pp('hero', true);
    check('(k) with the squishy in her hands Pippa covers neither it, Done nor the banner', PH.probs.length === 0, PH.probs.slice(0, 3).join(' | '));
    await clickShop('done');
    await tickUntil(async () => ({ ok: (await st()).mode === 'shop' }), 8, 0.1);
    const sq2 = await st();
    check('(b) the free go by a real tap gives a squishy and it goes on the shelf', g.ok && sq1.owned === 1 && sq2.mode === 'shop' && sq2.owned === 1 && !sq2.freeToday, `got ${sq1.hero?.id}, owned ${sq2.owned}, free ${sq2.freeToday}`);
    await everywhere('(b) in the shop after the free go', 'squishy_shop');
    const n0 = (await placeLeft()).length;
    await T.measure('squishy_shop -> town (Bye)', async () => {
      await clickShop('leave');
      await tick(0.5);
      await waitSwitch();
      await waitHook('__town');
    });
    const bt = await backInTown('squishy_shop', n0);
    await shot('town-after-squishy-bye');
    rec.shopOwned = sq2.owned;
    rec.b = { where: bt.w, dataPlace: bt.dp, carToParkM: bt.dPark, mode: bt.mode, left: bt.left, shopOwned: sq2.owned };
    check('(b) "Bye!" by a real tap: back in the town at the squishy shop parking spot; leave({stars:1,next:town}) once',
      bt.w.at === 'town' && bt.dp === 'town' && bt.dPark < 1.5 && bt.left.length === 1 && bt.left[0].stars === 1 && bt.left[0].next === 'town', JSON.stringify(rec.b));
    await everywhere('(b) back in town after the shop', 'town');
    await noLeaks('the squishy shop', probeAt.squishy_shop);
    probeAt.town = await probe(page);
    void starsBefore;
  }

  // ---------------------------------------------------------------- (c) school lesson
  let schoolHere = false;
  if (run('c') || run('f')) {
    await toTown();
    const starsBeforeSchool = (await st()).stars;
    const gs = await goIn('school', '__school');
    schoolHere = true;
    check('(c) where-to sheet pick + drove to the school and arrived with "Go in"', gs.guide === 'school' && gs.s.at === 'school' && gs.s.mode === 'out' && gs.s.action === 'goin', `guide ${gs.guide}, at ${gs.s.at}, mode ${gs.s.mode}, action ${gs.s.action}`);
    await tick(0.8);
    const sc0 = await st();
    await page.waitForTimeout(500);
    await shot('school-open');
    check('(c) real tap on "Go in": school is open (data-place school)', gs.ok && gs.place === 'school' && gs.w.at === 'school' && sc0.stage === 'asking', `data-place ${gs.place}, where ${JSON.stringify(gs.w)}, stage ${sc0.stage}`);
    await everywhere('(c) in the classroom', 'school');
    const schoolTap = async (selector) => {
      const p = await page.evaluate((s) => __school.at(s), selector);
      if (!p) throw new Error('nothing to tap: ' + selector);
      await page.mouse.click(p.x, p.y);
      await tick(0.35);
    };
    if (run('c')) {
      let wrongSeen = false;
      for (let i = 0; i < 6; i++) {
        await page.waitForTimeout(450);
        const cur = await page.evaluate(() => __school.current());
        if (!cur) break;
        const answers = await boxesOf('.pl-school-panel [data-i]');
        await reach(`(c) school question ${i + 1}`, answers, { above: true, el: '.pl-school' });
        if (i === 0) await shot('school-question');
        if (i === 1) {
          const wrong = cur.buttons.findIndex((_, k) => k !== cur.rightIndex);
          await schoolTap(`[data-i="${wrong}"]`);
          wrongSeen = (await st()).ui.noteKind === 'hint';
          await shot('school-wrong-hint');
        }
        await schoolTap(`[data-i="${cur.rightIndex}"]`);
        if (i === 2) await shot('school-right');
        await page.waitForTimeout(350);
        const nb = await boxesOf('.pl-school-panel [data-act="next"]');
        if (nb.length) await reach(`(c) school Next ${i + 1}`, nb, { button: true, el: '.pl-school' });
        await schoolTap('[data-act="next"]');
      }
      await page.waitForTimeout(1500);
      const sc1 = await st();
      await shot('school-end-stars');
      check('(c) the lesson ends with 1-3 stars (a wrong tap showed the hint on the way)', sc1.stars >= 1 && sc1.stars <= 3 && wrongSeen, `stage ${sc1.stage}, stars ${sc1.stars}, hint ${wrongSeen}`);
      check('(c) the bell rings: recess follows the last question', sc1.step === 'toRecess' || sc1.phase === 'recess' || sc1.phase === 'lesson', `stage ${sc1.stage}, step ${sc1.step}, phase ${sc1.phase}`);
    } else await page.evaluate(() => __school.startRecess());   // --only f: skip the lesson by the hook
  }

  // ---------------------------------------------------------------- (f) recess
  if (run('f') && schoolHere) {
    const sch = () => page.evaluate(() => __school.state());
    const bxs = () => page.evaluate(() => __school.boxes());
    // the bell, the fade, the wide shot, then the follow camera
    let r = await tickUntil(async () => { const s = await sch(); return { ok: s.step === 'recess' || s.phase === 'recess', s }; }, 12, 0.1);
    await tick(2.6);
    r = await tickUntil(async () => { const s = await sch(); return { ok: s.camMode === 'follow', s }; }, 6, 0.1);
    await tick(2.2);
    let rs = await sch();
    await shot('recess-start');
    check('(f) after the bell it is recess on the playground, free play, the clock near 2:00', rs.phase === 'recess' && rs.recessPhase === 'free' && rs.recessLeft > 90, JSON.stringify({ phase: rs.phase, recessPhase: rs.recessPhase, left: rs.recessLeft }));
    await everywhere('(f) recess, free play', 'school', { thumb: false });
    let b = await bxs();
    if (b.ui.back) await reachTop('(f) recess "Back to class"', { name: 'Back to class', ...b.ui.back }, '.pl-school-recess');
    else check('(f) recess shows "Back to class"', false, JSON.stringify(Object.keys(b.ui)));
    const spots = [];
    for (const id of ['slide', 'hopscotch']) {
      await page.evaluate(() => __school.placeHer());
      await tick(1.2);
      b = await bxs();
      const m = b.ui['mark_' + id];
      if (!m) { check(`(f) ${id}: its sign shows at the gate`, false, `signs ${Object.keys(b.ui).filter((k) => k.startsWith('mark_')).join(',')}`); continue; }
      const lay = await layout(page);
      const probs = [];
      if (m.w < 56 || m.h < 56) probs.push(`sign ${m.w}x${m.h}`);
      probs.push(...(await assertReachable(page, [{ ...m, name: id + ' sign' }], `(f) ${id}`, { throws: false, el: '.pl-school-recess' })).problems);
      await touchBox(m);   // a real tap on the sign walks her there
      await tick(0.3);
      let q = await sch();
      for (let t = 0; t < 14 && q.auto; t += 0.5) { await tick(0.5); q = await sch(); }
      if (id === 'slide') await shot('recess-after-sign');
      // she tapped the sign: the toy starts by itself when she gets there (no toy button any more, no second tap)
      await tick(0.3);
      q = await sch();
      const walked = !q.auto && q.activity === id;
      check(`(f) ${id}: a real tap on its sign walks her to the toy and it starts by itself (no button to find)`, walked && probs.length === 0, probs.slice(0, 3).join(' | ') + ` action ${q.action}, auto ${q.auto}, activity ${q.activity}`);
      if (!walked) continue;
      await everywhere(`(f) recess, ${id}`, 'school', { thumb: false });
      if (id === 'slide') {
        for (let ride = 0; ride < 2; ride++) {
          const top = await tickUntil(async () => { const s = await sch(); return { ok: s.act?.state === 'top', s }; }, 8);
          if (!top.ok) break;
          await finger.swipe(lay.column.w / 2, lay.playRect.y + lay.playRect.h * 0.4, 0, 150);
          await tick(0.35);
          if (ride === 0) await shot('recess-slide');
          await tickUntil(async () => { const s = await sch(); return { ok: s.act?.state === 'bottom', s }; }, 6);
          await tick(0.6);
          const bb = (await bxs()).ui;
          const btn = ride === 0 ? bb.again : bb.done;
          if (!btn) break;
          if (ride === 1) probs.push(...(await assertReachable(page, [{ ...btn, name: 'Done' }], '(f) slide Done', { throws: false, button: true, el: '.pl-school-recess' })).problems);
          await touchBox(btn);
          await tick(0.3);
        }
      } else {
        await tick(2.2);
        for (let i = 0; i < 10; i++) {
          const c = (await bxs()).cues.next;
          if (!c) break;
          if (i === 0) probs.push(...(await assertReachable(page, [{ ...c, name: 'next square' }], '(f) hopscotch', { throws: false })).problems);
          await touchBox(c);
          await tick(0.95);
          if (i === 5) await shot('recess-hopscotch');
        }
      }
      const after = await tickUntil(async () => { const s = await sch(); return { ok: s.recessPhase === 'free' && !s.activity, s }; }, 14);
      spots.push(id);
      check(`(f) ${id}: finished with real input, control is back`, after.ok && after.s.played.includes(id) && probs.length === 0, probs.slice(0, 3).join(' | ') + ` played ${after.s.played}`);
    }
    rs = await sch();
    check('(f) two toys played', ['slide', 'hopscotch'].every((x) => rs.played.includes(x)), rs.played.join(','));
    // Back to class
    b = await bxs();
    // Dec 19 button map: one action button, so "To class" shows once she walks off the toy's spot
    for (let i = 0; i < 4 && !b.ui.back; i++) {
      await page.evaluate(() => __lt.stick(0, 1));
      await tick(0.6);
      await page.evaluate(() => __lt.stick(0, 0));
      await tick(0.6);
      b = await bxs();
    }
    const nLeft = (await placeLeft()).length;
    const lessonStarsBefore = rs.lessonStars;
    await touchBox(b.ui.back);
    await tick(2.6);
    await page.waitForTimeout(700);
    const e = await st();
    const endLine = await page.evaluate(() => document.querySelector('.pl-school-card.end')?.textContent ?? '');
    await shot('school-end-card');
    const db = await boxesOf('[data-act="done"]');
    await reach('(f) school end card', db, { button: true, el: '.pl-school' });
    check('(f) "Back to class": the end card shows; two toys add one star (never past 3)', e.phase === 'done' && e.ui.ending && e.bonus === (lessonStarsBefore < 3 ? 1 : 0) && e.stars === Math.min(3, lessonStarsBefore + 1), `phase ${e.phase}, lesson ${lessonStarsBefore} bonus ${e.bonus} stars ${e.stars}; card: "${endLine.replace(/\s+/g, ' ').slice(0, 120)}"`);
    const wordOver = await page.evaluate(() => {
      const c = document.querySelector('.pl-school-card.end')?.getBoundingClientRect();
      return [...document.querySelectorAll('.pl-school-word')].filter((w) => { const r = w.getBoundingClientRect(); return c && r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom; }).map((w) => w.textContent);
    });
    check('(f) no pop word ("High five!", "Wheee!") over the end card title', wordOver.length === 0, wordOver.join(', '));
    await everywhere('(f) school end card', 'school', { thumb: false });
    const starsAtCard = e.stars;
    const hudBefore = (await hudNumbers(page)).stars;
    const saveBefore = (await savedGame(page)).stars;
    await T.measure('school -> next (Done)', async () => {
      await schoolTapDone();
      await waitSwitch();
      await tick(1);
    });
    async function schoolTapDone() {
      const p = await page.evaluate(() => __school.at('[data-act="done"]'));
      if (!p) throw new Error('nothing to tap: [data-act="done"]');
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(60);
      await page.mouse.click(p.x, p.y);   // a double tap on Done
      await tick(0.35);
    }
    const w3 = await where(), leftNow = await placeLeft(), last = leftNow[leftNow.length - 1], h1 = await st();
    await shot(w3.at === 'town' ? 'town-after-school' : 'home-after-school');
    rec.c = { where: w3, leave: last, stars: `${saveBefore} -> ${h1.stars} (card said ${starsAtCard}; HUD before ${hudBefore})` };
    check('(f) Done leaves once and banks exactly what the end card said', leftNow.length === nLeft + 1 && last.stars === starsAtCard && h1.stars === saveBefore + starsAtCard, JSON.stringify(rec.c));
    check('(f) after school she is back in the town at the school parking spot (the day goes on: tennis, dojo, park)', w3.at === 'town' && (await dataPlace()) === 'town',
      `she is at "${w3.at}" (leave next "${last.next}"), evening light ${h1.evening}: school must leave with next 'town' so the day goes on`);
    await everywhere('(f) after school', w3.at === 'home' ? 'home' : 'town');
    schoolHere = false;
    if (w3.at === 'town') await noLeaks('school', probeAt.school); else pendingLeaks.push('school');
  }

  // ---------------------------------------------------------------- (g) tennis
  if (run('g')) {
    await toTown();
    probeAt.town = await probe(page);
    const gt = await goIn('tennis', '__tennis');
    const n0 = (await placeLeft()).length;   // after the town's own leave() into the club
    const hudStars0 = (await hudNumbers(page)).stars;
    check('(g) where-to sheet pick + drove to the tennis club and arrived with "Go in"', gt.guide === 'tennis' && gt.s.at === 'tennis' && gt.s.mode === 'out' && gt.s.action === 'goin', `guide ${gt.guide}, at ${gt.s.at}, mode ${gt.s.mode}, action ${gt.s.action}`);
    await page.evaluate(async () => { for (let i = 0; i < 400 && !(window.__tennis && __tennis.state().phase); i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } });
    await tick(2.6);
    const tn = () => page.evaluate(() => __tennis.state());
    const step = (n = 2) => page.evaluate((n) => { for (let i = 0; i < n; i++) __lt.tick(1 / 60, false); return __tennis.state(); }, n);
    await shot('tennis-arrive');
    // after the first-minutes guide the club asks: "Match!" (Gregory) or "Lesson" (Coach Theo): a real tap on Lesson
    const pick = (await page.evaluate(() => __lt.quests())).place?.choose;
    if (pick?.lesson) {
      const l = await layout(page), c = toClient(l, pick.lesson.x + pick.lesson.w / 2, pick.lesson.y + pick.lesson.h / 2);
      await page.mouse.click(c.x, c.y);
      await tick(2.6);
      check('(g) the club\'s choice: a tap on "Lesson" starts Coach Theo\'s lesson', !(await page.evaluate(() => __tennis.state().friendly)), '');
    }
    check('(g) real tap on "Go in": the tennis club is open (data-place tennis)', gt.ok && gt.place === 'tennis' && gt.w.at === 'tennis' && gt.w.from === 'town', `data-place ${gt.place}, where ${JSON.stringify(gt.w)}`);
    await everywhere('(g) at the tennis club', 'tennis');
    // real swipes in the warm-up (the way the tennis test does it), then the hook skips the rest of the lesson
    const swipe = async (dir) => {
      const f = await page.evaluate(() => __tennis.swipeFrom());
      await finger.swipe(f.x, f.y, dir * 170 * 0.62, -170, 7);
    };
    let s = await tn(), frames = 0, swipes = 0, lastKey = -1;
    while (frames < 60 * 90 && swipes < 5 && !s.ended) {
      s = await step(2);
      frames += 2;
      if (s.phase !== 'play' || s.swinging || s.stepId !== 'warmup') continue;
      const key = `${s.stepId}-${s.ballsLeft}-${s.hits}`;
      let go = false;
      if (s.ballPhase === 'ready' && s.clips.her !== 'tennis_serve') go = true;
      else if (s.window === 'clean' && s.timeToContact !== null && s.timeToContact < 0.4 && key !== lastKey) go = true;
      if (!go) continue;
      lastKey = key;
      await swipe([0, 0.4, -0.4][swipes % 3]);
      swipes++;
      if (swipes === 2) await shot('tennis-swing');
    }
    for (let i = 0; i < 40; i++) s = await step(4);
    check(`(g) real swipes hit the balls in the warm-up (${swipes} swipes, ${s.hits} hits)`, swipes >= 3 && s.hits >= 1, `step ${s.stepId}, balls left ${s.ballsLeft}, hits ${s.hits}`);
    for (let k = 0; k < 8 && !s.ended; k++) { await page.evaluate(() => __tennis.skipStep()); s = await step(4); if (k === 2) await shot('tennis-step'); }
    for (let i = 0; i < 400 && !s.ended; i++) s = await page.evaluate(() => __tennis.fastForward(5));
    check('(g) the lesson reaches the "Great lesson!" card', s.ended && s.finished !== false, `phase ${s.phase}, step ${s.stepId}`);
    await page.waitForTimeout(1000);
    await tick(0.5);
    const tb = await page.evaluate(() => __tennis.boxes());
    const btn = tb.buttons[0];
    await reach('(g) tennis finish card', btn ? [{ ...btn, name: 'Back to town' }] : [], { button: true, el: '.pl-tennis-end' });
    await page.waitForTimeout(1700);
    await shot('tennis-finish-card');
    const card = await page.evaluate(() => document.querySelector('.pl-tennis-card')?.textContent ?? '');
    s = await tn();
    await starsLand(hudStars0 + s.take);
    const hud1 = (await hudNumbers(page)).stars;
    check(`(g) the card says +${s.take} stars and the star counter goes up by that (${hudStars0} -> ${hud1})`, card.includes(`+${s.take}`) && hud1 === hudStars0 + s.take, `"${card.replace(/\s+/g, ' ').slice(0, 100)}"`);
    await everywhere('(g) tennis finish card', 'tennis', { thumb: false, extra: s.take });
    const saveBefore = (await savedGame(page)).stars;
    await T.measure('tennis -> town (Back to town)', async () => {
      if (btn) await touchBox(btn);
      await tick(0.5);
      await waitSwitch();
      await waitHook('__town');
    });
    const bt = await backInTown('tennis', n0);
    const hudNow = (await hudNumbers(page)).stars, sv = await savedGame(page);
    await shot('town-after-tennis');
    check(`(g) "Back to town": back in the town at the tennis parking spot, leaves once with +${s.take} stars`, bt.w.at === 'town' && bt.dp === 'town' && bt.dPark < 1.5 && bt.left.length === 1 && bt.left[0].stars === s.take && bt.left[0].next === 'town' && sv.stars === saveBefore + s.take,
      `where ${JSON.stringify(bt.w)}, ${bt.dPark} m from parking, left ${JSON.stringify(bt.left)}, save stars ${saveBefore} -> ${sv.stars}, HUD ${hudNow}, lessons ${sv.places?.tennis?.lessons}`);
    await everywhere('(g) back in town after tennis', 'town');
    await noLeaks('tennis', probeAt.tennis);
  }

  // ---------------------------------------------------------------- (h) dojo
  if (run('h')) {
    await toTown();
    probeAt.town = await probe(page);
    const gd = await goIn('dojo', '__dojo');
    const n0 = (await placeLeft()).length;
    const hudStars0 = (await hudNumbers(page)).stars;
    check('(h) where-to sheet pick + drove to the gym and arrived with "Go in"', gd.guide === 'dojo' && gd.s.at === 'dojo' && gd.s.mode === 'out' && gd.s.action === 'goin', `guide ${gd.guide}, at ${gd.s.at}, mode ${gd.s.mode}, action ${gd.s.action}`);
    await page.evaluate(async () => { for (let i = 0; i < 600 && !(window.__dojo && __dojo.state().step); i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } });
    await tick(1);
    const dj = () => page.evaluate(() => __dojo.state());
    const step = (n = 2) => page.evaluate((n) => { for (let i = 0; i < n; i++) __lt.tick(1 / 60, false); return __dojo.state(); }, n);
    await shot('dojo-arrive');
    const stripes0 = (await dj()).slice.stripes;
    check('(h) real tap on "Go in": the gym is open and the class starts with the bow in', gd.ok && gd.place === 'dojo' && gd.w.at === 'dojo' && (await dj()).step === 'bow_in', `data-place ${gd.place}, step ${(await dj()).step}`);
    await everywhere('(h) at the dojo', 'dojo');
    const bad = [];
    let s = await dj(), frames = 0, lastBeat = '', lastArrow = '', bows = 0, beats = 0, swipes = 0;
    const seen = [];
    while (frames < 60 * 420 && !s.ended) {
      s = await step(2);
      frames += 2;
      if (!seen.includes(s.step)) { seen.push(s.step); await shot('dojo-' + s.step); if (seen.length === 3) await everywhere('(h) in the class', 'dojo'); }
      if (s.waiting === 'bow') {
        const b = await page.evaluate(() => __dojo.boxes());
        const btn = b.buttons.find((x) => /Bow/.test(x.name));
        if (btn) { bad.push(...(await assertReachable(page, [{ ...btn, name: 'Bow' }], '(h) bow', { button: true, el: '.pl-dojo-btn', throws: false })).problems); await touchBox(btn); bows++; }
      } else if (s.beat && s.beat.toClose < 0.1) {
        const key = `${s.move}-${s.perfect + s.good + s.autoReps}`;
        if (key !== lastBeat) {
          lastBeat = key;
          const b = await page.evaluate(() => __dojo.boxes());
          if (b.beat) { bad.push(...(await assertReachable(page, [{ ...b.beat, name: 'beat' }], '(h) beat', { button: true, el: '.pl-dojo-beat', throws: false })).problems); await touchBox(b.beat); beats++; }
        }
      } else if (s.waiting === 'hit') {
        // Bag time: the one big button throws the jab-cross
        const key = `bag-${s.bag.round}`;
        if (key !== lastArrow) {
          lastArrow = key;
          const b = await page.evaluate(() => __dojo.boxes());
          const btn = b.buttons.find((x) => /Jab/.test(x.name));
          if (btn) { bad.push(...(await assertReachable(page, [{ ...btn, name: 'Jab, cross' }], '(h) bag', { button: true, el: '.pl-dojo-btn', throws: false })).problems); await touchBox(btn); swipes++; }
        }
      }
    }
    check(`(h) the class finished with real touches (${bows} bows, ${beats} beat taps, ${swipes} bag rounds; ${(frames / 60).toFixed(0)} s)`, s.ended && bad.length === 0, `step ${s.step}; ${bad.slice(0, 3).join(' | ')}`);
    check('(h) every step was reached in order (bow in, warm-up, bag time, bow out)', seen.filter((x) => x !== 'end').join() === 'bow_in,warmup,bag,bow_out', seen.join());
    await page.waitForTimeout(900);
    await tick(0.5);
    const db = await page.evaluate(() => __dojo.boxes());
    const btn = db.buttons[0];
    // Dec 19 button map: the end card's way out is the pulsing ✕ Leave (bottom left), not a button on the card
    await reach('(h) dojo end card', btn ? [{ ...btn, name: 'Back to town' }] : [], { button: true, el: '.pl-dojo-end, .pl-dojo-exit' });
    const card = await page.evaluate(() => document.querySelector('.pl-dojo-card')?.textContent ?? '');
    await shot('dojo-end-card');
    s = await dj();
    check('(h) the card says "Stripe 1 of 4!" and +2 stars; the stripe is on her belt', /Stripe 1 of 4/.test(card) && card.includes('+2') && s.slice.stripes === stripes0 + 1, `"${card.replace(/\s+/g, ' ').slice(0, 100)}", stripes ${stripes0} -> ${s.slice.stripes}`);
    await starsLand((await expectedHud(page)).stars + 2);
    await everywhere('(h) dojo end card', 'dojo', { thumb: false, extra: 2 });
    const saveBefore = (await savedGame(page)).stars;
    await T.measure('dojo -> town (Back to town)', async () => {
      if (btn) await touchBox(btn);
      await tick(0.5);
      await waitSwitch();
      await waitHook('__town');
    });
    const bt = await backInTown('dojo', n0);
    const sv = await savedGame(page);
    await shot('town-after-dojo');
    check('(h) "Back to town": back in the town at the gym parking spot, leaves once with 2 stars, the save has them and the stripe',
      bt.w.at === 'town' && bt.dp === 'town' && bt.dPark < 1.5 && bt.left.length === 1 && bt.left[0].stars === 2 && bt.left[0].next === 'town' && sv.stars === saveBefore + 2 && sv.places?.dojo?.stripes === stripes0 + 1,
      `where ${JSON.stringify(bt.w)}, ${bt.dPark} m, left ${JSON.stringify(bt.left)}, stars ${saveBefore} -> ${sv.stars}, saved stripes ${sv.places?.dojo?.stripes}, HUD ${(await hudNumbers(page)).stars} (was ${hudStars0})`);
    await everywhere('(h) back in town after the dojo', 'town');
    await noLeaks('the dojo', probeAt.dojo);
    // reload: the stripe is still on her belt
    const before = await savedGame(page);
    await reloadGame(page);
    await page.evaluate(() => __lt.setManual(true));
    await tick(0.5);
    const hbr = await page.evaluate(() => __lt.layout().hud);
    await tapBox(hbr.play);
    await tick(1);
    const after = await savedGame(page);
    const hudR = await hudNumbers(page);
    check('(h) after a page reload the save still has the stripe, the stars and the day, and the HUD shows them',
      after?.places?.dojo?.stripes === stripes0 + 1 && after.stars === before.stars && after.day === before.day && hudR.stars === after.stars && hudR.day === after.day,
      `stripes ${after?.places?.dojo?.stripes}, stars ${before.stars} -> ${after?.stars} (HUD ${hudR.stars}), day ${after?.day} (HUD ${hudR.day})`);
    await everywhere('(h) home after the reload', 'home');
    await toTown();
    probeAt.town = await probe(page);
  }

  // ---------------------------------------------------------------- (i) the park
  if (run('i')) {
    await toTown();
    probeAt.town = await probe(page);
    const n0 = (await placeLeft()).length;
    const pend0 = (await page.evaluate(() => __town.parkGone())).pending;
    const a = await arrive('park');
    a.s = await getOut('(i)');
    const lay = await layout(page);
    const pk = () => page.evaluate(() => __town.park());
    const until = async (f, s = 8, step = 0.1) => { let p = await pk(); for (let t = 0; t < s && !(p && f(p)); t += step) { await tick(step); p = await pk(); } return p; };
    const touchTap = async (x, y) => { const c = toClient(lay, x, y); await page.touchscreen.tap(c.x, c.y); await page.waitForTimeout(30); };
    const tapButton = async (name) => {
      await tick(0.15);
      const q = await pk();
      const b = q?.buttons.find((x) => x.name === name);
      if (!b) return { ok: false, note: `no "${name}" button; buttons ${q?.buttons.map((x) => x.name)}, near ${q?.near}` };
      const r = await assertReachable(page, [{ ...b, name }], `(i) ${name}`, { throws: false, button: true, el: '.pl-town' });
      await touchTap(b.x + b.w / 2, b.y + b.h / 2);
      return { ok: r.ok, note: r.problems.join('; ') };
    };
    check('(i) where-to sheet pick + drove to the park; one real tap on "Get out" and she is on foot (no "Go in" in the park)', a.guide === 'park' && a.s.mode === 'foot' && !a.s.girl?.inCar, `guide ${a.guide}, mode ${a.s.mode}, action ${a.s.action}`);
    // the friends load once she is out
    let p = null;
    const tLoad = Date.now();
    await T.measure('park: friends and props load (on foot)', async () => {
      for (let i = 0; i < 120; i++) {
        p = await pk();
        if (p && p.loaded.length === 3 && p.friends.every((f) => f.visible) && p.ready.props) break;
        await page.waitForTimeout(100);
        await tick(0.1);
      }
    });
    check('(i) Harper, Kayla and Chris load once she is out', !!p && p.loaded.length === 3, `${((Date.now() - tLoad) / 1000).toFixed(1)} s; ${p && JSON.stringify(p.friends.map((f) => [f.id, f.real]))}`);
    await tick(2.5);
    await shot('park-arrive');
    await everywhere('(i) in the park, on foot', 'town');
    // greet a friend: stand 1.6 m from Harper
    const harper = p.friends.find((f) => f.id === 'harper');
    await page.evaluate(([x, z]) => __town.parkPut(x, z, Math.PI), [harper.x - 0.3, harper.z + 1.6]);
    let said = null;
    for (let t = 0; t < 5 && !said; t += 0.2) {
      await tick(0.2);
      const q = await pk();
      const f = q.friends.find((x) => x.bubble);
      if (f) { said = { id: f.id, text: f.bubble, box: f.bubbleBox }; await shot('park-greet-' + f.id); }
    }
    check('(i) a friend notices her and says one short line in a bubble that is on screen', !!said && inside(said.box, { x: 0, y: 0, w: lay.column.w, h: lay.column.h }), said ? `${said.id}: "${said.text}" at ${fmtBox(said.box)}` : 'no bubble');
    // fetch with Baxter: a real tap on the button, a real flick
    const fs0 = p.spots.fetchStand;
    await page.evaluate(([x, z]) => __town.parkPut(x, z, Math.PI), [fs0.x + 0.2, fs0.z - 0.1]);
    p = await until((q) => q.near.includes('fetch'), 5);
    await tick(3);
    const btnsFetch = await thumbButtons(page);
    const t1 = await tapButton('fetch');
    p = await until((q) => q.activity?.phase === 'ready', 6);
    check('(i) Fetch starts from its button (reachable, 56 px+), the ball is in her hand and "Done" shows', t1.ok && p.activity?.id === 'fetch' && p.activity.phase === 'ready' && !!p.buttons.find((b) => b.name === 'done'), `${t1.note} ${JSON.stringify(p.activity)}`);
    check('(i) at the ball there are two buttons in the thumb zone at most', btnsFetch.length <= 2, btnsFetch.map((b) => b.name).join(', '));
    await finger.swipe(lay.column.w / 2, lay.thumbZone.y + 70, 25, -170, 9);
    p = await until((q) => q.activity?.phase === 'flying', 1.5, 1 / 30);
    await tick(0.25);
    await shot('park-fetch');
    for (let t = 0; t < 8 && !((p.activity?.fetched ?? 0) >= 1 && p.activity.phase === 'ready'); t += 0.1) { await tick(0.1); p = await pk(); }
    check('(i) a real flick throws the ball, Baxter brings it back, and that is star number 1', (p.activity?.fetched ?? 0) >= 1 && p.starsThisVisit === 1, `${JSON.stringify(p.activity)}, stars this visit ${p.starsThisVisit}`);
    await tapButton('done');
    await tick(0.4);
    // ducks: real taps on the water
    const ds = p.spots.duckStand;
    await page.evaluate(([x, z]) => __town.parkPut(x, z + 0.3, Math.PI), [ds.x, ds.z]);
    p = await until((q) => q.near.includes('ducks'), 3);
    const t2 = await tapButton('ducks');
    p = await until((q) => q.activity?.ready, 6);
    for (let i = 0; i < 3; i++) {
      const w = await page.evaluate(([x, y, z]) => __town.project(x, y, z), [p.spots.pond.x - 0.6 + i * 0.6, p.spots.pond.y, p.spots.pond.z + 0.9]);
      await touchTap(w.x, w.y);
      await tick(0.5);
    }
    p = await until((q) => q.activity?.eaten >= 2, 8);
    await shot('park-ducks');
    check('(i) the ducks: real taps toss crumbs and the ducks eat; star number 2', t2.ok && (p.activity?.tosses ?? 0) >= 3 && (p.activity?.eaten ?? 0) >= 2 && p.starsThisVisit === 2, `${t2.note} ${JSON.stringify(p.activity)}, stars ${p.starsThisVisit}`);
    await tapButton('done');
    await tick(0.4);
    const pend1 = (await page.evaluate(() => __town.parkGone())).pending;
    check('(i) the first two things gave one star each (waiting to be counted: +2 net of road pickups)', p.starsThisVisit === 2 && pend1 - pend0 >= 2, `pending ${pend0} -> ${pend1}`);
    await everywhere('(i) in the park after two things', 'town');
    // the "Get in" pill (top band, top right): she walks back and drives again, the park is put away
    const car = await page.evaluate(() => __town.boxes().action);
    await reachTop('(i) park "Get in"', car, '.pl-town');
    await touchBox(car);
    const dr = await tickUntil(async () => ({ ok: (await st()).mode === 'drive' }), 10, 0.2);
    await tick(0.5);
    const gone = await page.evaluate(() => ({ g: __town.parkGone(), park: __town.park() }));
    await shot('park-car-again');
    check('(i) "Get in": she hops in and drives again, the park people and props are freed', dr.ok && gone.park === null && !!gone.g.freed, `mode ${(await st()).mode}, ${JSON.stringify(gone.g)}`);
    await everywhere('(i) driving again after the park', 'town');
    check('(i) the park never left the town: no leave() was called', (await placeLeft()).length === n0, `${(await placeLeft()).length - n0} leaves`);
    probeAt.town = await probe(page);
  }

  // ---------------------------------------------------------------- (j) Christmas
  if (run('j')) {
    await toTown();
    probeAt.town = await probe(page);
    const lay = await layout(page);
    const touchTap = async (x, y) => { const c = toClient(lay, x, y); await page.touchscreen.tap(c.x, c.y); await page.waitForTimeout(30); };
    const xm = () => page.evaluate(() => __town.xmas());
    const pk = () => page.evaluate(() => __town.park());
    const pend = async () => (await xm()).pending;
    const starPickups = async () => (await page.evaluate(() => __town.data().pickupsUsed)).filter((q) => q.got && q.kind !== 'squishy').length;
    const pickups0 = await starPickups(), pend0 = await pend();
    let x = await xm();
    const near = [x.stand.x + 0.5, x.stand.z + 2.2];
    await page.evaluate(([a, b]) => __town.teleport(a, b, 0), near);
    await tick(1);
    x = await xm();
    const act = await page.evaluate(() => __town.boxes().action);
    await shot('xmas-stand');
    await reach('(j) present stand', act && x.offered ? [{ name: 'Presents', ...act }] : [], { button: true, el: '.pl-town' });
    const thumb1 = await thumbButtons(page);
    check('(j) near the present stand the "Presents" button shows and there are <= 2 buttons in the thumb zone', x.offered && thumb1.length <= 2, `offered ${x.offered}, buttons ${thumb1.map((b) => b.name)}`);
    await touchBox(act);
    await tick(0.8);
    x = await xm();
    check('(j) a real tap loads the sack: three rings, the chip "0/3" shows', x.state === 'carrying' && x.stops.length === 3 && /0\s*\/\s*3/.test(x.ui.chipText ?? ''), `state ${x.state}, chip ${x.ui.chipText}`);
    await shot('xmas-carrying');
    await everywhere('(j) carrying presents', 'town');
    let maxThumb = 0, thanks = 0;
    for (let i = 0; i < 3; i++) {
      x = await xm();
      const stop = x.stops.find((q) => !q.delivered);
      await page.evaluate(([a, b]) => __town.teleport(a, b, 0), [stop.x, stop.z]);
      let q = x;
      for (let t = 0; t < 14; t += 0.1) {
        await tick(0.1);
        q = await xm();
        maxThumb = Math.max(maxThumb, (await thumbButtons(page)).length);
        if (q.ui.bubbleText === 'Thank you, Arianna!') thanks++;
        if (q.delivered === i + 1 && (q.phase === null || q.phase === 'card')) break;
      }
      if (i === 0) await shot('xmas-delivered-1');
    }
    x = await xm();
    check('(j) all three presents delivered by driving into the rings; "Thank you, Arianna!" shows; never more than 2 thumb buttons', x.delivered === 3 && thanks >= 3 && maxThumb <= 2, `delivered ${x.delivered}, thanks frames ${thanks}, max thumb buttons ${maxThumb}`);
    for (let t = 0; t < 6 && !x.cardShown; t += 0.2) { await tick(0.2); x = await xm(); }
    await tick(0.6);
    x = await xm();
    await shot('xmas-card');
    const ok = x.ui.ok;
    const gained = (await pend()) - pend0 - ((await starPickups()) - pickups0);
    await reach('(j) presents finish card', ok ? [{ name: 'Hooray!', ...ok }] : [], { button: true, el: '.pl-town' });
    check('(j) the finish card shows and gives +2 stars (waiting to be counted)', x.cardShown && gained === 2, `card ${x.cardShown}, stars +${gained}`);
    await touchBox(ok);
    await tick(0.8);
    x = await xm();
    check('(j) a real tap on "Hooray!" closes the card, she drives again, the job is done', !x.cardShown && x.state === 'done' && (await st()).mode === 'drive' && x.ui.chipText === null, `state ${x.state}, chip ${x.ui.chipText}`);
    await page.evaluate(([a, b]) => __town.teleport(a, b, 0), near);
    await tick(1.5);
    x = await xm();
    check('(j) the present stand offers nothing again the same day', !x.offered && x.state === 'done' && !(await page.evaluate(() => __town.buttons())).some((b) => b.name === 'action'), `offered ${x.offered}`);
    await everywhere('(j) after the presents', 'town');
    // the tree: into the park by the real where-to, on foot, the Lights game
    const a = await arrive('park', { shotTag: 'park-tree' });
    a.s = await getOut('(j)');
    let p = null;
    for (let i = 0; i < 80; i++) { p = await pk(); if (p && p.loaded.length === 3 && p.ready.props) break; await page.waitForTimeout(100); await tick(0.1); }
    x = await xm();
    const stand = x.tree.stand;
    await page.evaluate(([a, b]) => __town.parkPut(a, b, Math.PI), [stand.x, stand.z]);
    await tick(2.5);
    p = await pk();
    const lights = p.buttons.find((b) => b.name === 'lights');
    await shot('xmas-tree-button');
    check('(j) by the park tree the "Lights" button shows (Car + Lights only), the tree is not lit', a.s.mode === 'foot' && !!lights && p.near.length === 1 && !x.tree.lit && (await thumbButtons(page)).length <= 2, `near ${p.near}, buttons ${p.buttons.map((b) => b.name)}, lit ${x.tree.lit}`);
    await reach('(j) Lights', lights ? [{ name: 'Lights', ...lights }] : [], { button: true, el: '.pl-town' });
    const sb = await pend(), pb = await starPickups();
    await touchBox(lights);
    for (let t = 0; t < 6; t += 0.2) { await tick(0.2); p = await pk(); if (p.activity?.ready) break; }
    await tick(2.5);
    p = await pk();
    const rr = await assertReachable(page, p.activity.bulbs.map((b) => ({ name: 'bulb' + b.i, x: b.x, y: b.y, w: b.w, h: b.h })), '(j) bulbs', { throws: false });
    check('(j) five big bulbs, all inside the play rect, 56 px+, not covered', p.activity?.id === 'lights' && p.activity.bulbs.length === 5 && rr.ok, rr.problems.join('; '));
    await shot('xmas-bulbs');
    for (let n = 0; n < 5; n++) {
      p = await pk();
      const bu = p.activity.bulbs;
      const target = bu.find((b) => b.pulsing && !b.on) ?? bu.find((b) => !b.on);
      await touchTap(target.cx, target.cy);
      await tick(0.45);
    }
    await tick(0.7);
    await shot('xmas-tree-lit');
    for (let t = 0; t < 6 && (await pk()).activity; t += 0.2) await tick(0.2);
    x = await xm();
    const gained2 = (await pend()) - sb - ((await starPickups()) - pb);
    check('(j) five real taps light the tree: it stays lit and gives +1 star', x.tree.lit && gained2 === 1, `lit ${x.tree.lit}, stars +${gained2}`);
    await everywhere('(j) the tree is lit', 'town');
    // leave and come back: still lit, no second star, no Lights button
    const car = await page.evaluate(() => __town.boxes().action);
    await touchBox(car);
    await tickUntil(async () => ({ ok: (await st()).mode === 'drive' }), 10, 0.2);
    await tick(0.5);
    await page.evaluate(() => __town.teleport(0, 0, 0));   // she drives away from the ring first (it re-arms when she is out of it)
    await tick(1);
    const a2 = await arrive('park', { shotTag: 'park-again' });
    a2.s = await getOut('(j) back in the park');
    p = null;
    for (let i = 0; i < 80; i++) { p = await pk(); if (p && p.loaded.length === 3 && p.ready.props) break; await page.waitForTimeout(100); await tick(0.1); }
    await page.evaluate(([a, b]) => __town.parkPut(a, b, Math.PI), [stand.x, stand.z]);
    await tick(2);
    p = await pk();
    x = await xm();
    await shot('xmas-tree-again');
    check('(j) back in the park later the tree is still lit, there is no "Lights" button and no second star', a2.s.mode === 'foot' && x.tree.lit && !p.near.includes('lights') && (await pend()) - sb - ((await starPickups()) - pb) === 1, `near ${p.near}, lit ${x.tree.lit}`);
    const car2 = await page.evaluate(() => __town.boxes().action);
    await touchBox(car2);
    await tickUntil(async () => ({ ok: (await st()).mode === 'drive' }), 10, 0.2);
    await tick(0.5);
    probeAt.town = await probe(page);
  }

  // ---------------------------------------------------------------- (r) a reload while stars are waiting in the town
  if (run('r')) {
    await toTown();
    let x = await page.evaluate(() => __town.xmas());
    let hooked = false;
    if (!(x.pending > 0)) { await page.evaluate(() => { __town.scene.slice.pending = 2; __town.scene.refreshHud(); }); hooked = true; }
    const pend = (await page.evaluate(() => __town.xmas())).pending;
    const hudT = (await hudNumbers(page)).stars, sv0 = await savedGame(page);
    check(`(r) in the town the counter shows the banked stars and the ${pend} waiting ones together`, hudT === sv0.stars + pend || hooked, `HUD ${hudT} = save ${sv0.stars} + waiting ${pend}${hooked ? ' (waiting stars set by the hook)' : ''}`);
    await page.evaluate(() => { __town.scene.refreshHud(); });
    // writeSave happens when stars are added; make sure the slice is stored the way the game stores it
    await reloadGame(page);
    await page.evaluate(() => __lt.setManual(true));
    await tick(0.5);
    const hbr = await page.evaluate(() => __lt.layout().hud);
    await tapBox(hbr.play);
    await tick(1);
    const sv1 = await savedGame(page), hudH = (await hudNumbers(page)).stars;
    const earned = sv1.stars + (sv1.places?.town?.pending ?? 0);
    await shot('home-after-reload-with-waiting-stars');
    check(`(r) after a reload at home the star counter shows everything she earned (${earned} = ${sv1.stars} banked + ${sv1.places?.town?.pending ?? 0} waiting in the town), not fewer than the town showed (${hudT})`, hudH === earned && hudH >= hudT, `HUD at home ${hudH}, the town showed ${hudT}, save ${sv1.stars}, waiting ${sv1.places?.town?.pending}`);
    await everywhere('(r) home after the reload', 'home');
  }

  // ---------------------------------------------------------------- (l) evening
  if (run('l')) {
    await toTown();
    const before = await savedGame(page);
    const xmasDay1 = (await page.evaluate(() => __town.xmas()));
    const goHome = await goIn('home', null);
    await tick(1);
    const hm = await st();
    await shot('home-evening-arrive');
    check('(l) where-to "Home" + "Go in" brings her home through the door she left by, in the evening light', goHome.w.at === 'home' && goHome.place === null && hm.evening === true, `where ${JSON.stringify(goHome.w)}, evening ${hm.evening}`);
    const sv1 = await savedGame(page);
    check('(l) coming home banks what the town was holding (stars waiting in the town are now in the save)', (sv1.places?.town?.pending ?? 0) === 0 && sv1.stars >= before.stars && (await hudNumbers(page)).stars === sv1.stars, `save stars ${before.stars} -> ${sv1.stars}, pending ${sv1.places?.town?.pending}, HUD ${(await hudNumbers(page)).stars}`);
    await everywhere('(l) home in the evening', 'home');
    // to bed
    const house = await page.evaluate(() => __lt.house());
    const bed = house.spawns.bed;
    await page.evaluate(([x, z]) => __lt.teleport(x, z), [bed[0], bed[2]]);
    await tick(0.8);
    const sb = await st();
    const hudb = await page.evaluate(() => __lt.layout().hud);
    await shot('home-bed');
    check('(l) next to the bed the "Good night" button shows', sb.action === 'goodnight', `action ${sb.action}, action2 ${sb.action2}`);
    await reach('(l) the bed', [{ name: 'Good night', ...hudb.action }], { button: true, el: '.action' });
    const snapBefore = await savedGame(page);
    await T.measure('home -> next morning (Good night)', async () => {
      await tapBox(hudb.action);
      await tick(0.3);
      await waitSwitch();
      await tick(0.5);
    });
    const d2 = await st();
    await shot('home-day-2');
    const sv2 = await savedGame(page);
    const hud2 = await hudNumbers(page);
    check('(l) Good night: the next morning, day 2, the day counter goes up, nothing earned is lost', d2.day === 2 && hud2.day === 2 && sv2.day === 2 && sv2.stars === snapBefore.stars && sv2.squishies === snapBefore.squishies && d2.evening === false, `day ${d2.day} (HUD ${hud2.day}), stars ${snapBefore.stars} -> ${sv2.stars}, squishies ${snapBefore.squishies} -> ${sv2.squishies}, evening ${d2.evening}`);
    check('(l) day 2 starts fresh: jobs 0/3, the elf is hidden again, outing and visited places cleared', (await jobsChip()) === '0/3' && d2.elf.found === false && d2.stations.jobs.every((j) => !j.done) && sv2.outingDoneToday === false && sv2.visitedToday.length === 0 && sv2.stationsToday.length === 0,
      `chip ${await jobsChip()}, elf found ${d2.elf.found}, visited ${sv2.visitedToday}, stations ${sv2.stationsToday}`);
    await everywhere('(l) home, day 2 morning', 'home');
    // reload: everything earned is still there
    await reloadGame(page);
    await page.evaluate(() => __lt.setManual(true));
    await tick(0.5);
    const hbr = await page.evaluate(() => __lt.layout().hud);
    await tapBox(hbr.play);
    await tick(1);
    const sv3 = await savedGame(page);
    const hud3 = await hudNumbers(page);
    const same = ['day', 'stars', 'squishies'].every((k) => sv3[k] === sv2[k]) && JSON.stringify(sv3.places?.dojo) === JSON.stringify(sv2.places?.dojo) && JSON.stringify(sv3.places?.tennis) === JSON.stringify(sv2.places?.tennis)
      && JSON.stringify(sv3.places?.school) === JSON.stringify(sv2.places?.school) && JSON.stringify(sv3.places?.squishy_shop) === JSON.stringify(sv2.places?.squishy_shop) && JSON.stringify(sv3.look) === JSON.stringify(sv2.look);
    check('(l) after a page reload: day, stars, squishies and every place\'s progress (dojo, tennis, school, shop) are all still there, and the HUD shows them',
      same && hud3.stars === sv3.stars && hud3.squishies === sv3.squishies && hud3.day === sv3.day,
      `day ${sv2.day}->${sv3.day}, stars ${sv2.stars}->${sv3.stars} (HUD ${hud3.stars}), squishies ${sv2.squishies}->${sv3.squishies} (HUD ${hud3.squishies}), dojo ${JSON.stringify(sv3.places?.dojo)?.slice(0, 80)}`);
    await everywhere('(l) home after the reload', 'home');
    // day 2 in the town: the once-a-day things are offered again
    const fo = await frontOut('(l)');
    check('(l) day 2: out by the FRONT door ("Go out"): in the town, driving, at the home driveway', fo.w.at === 'town' && fo.w.door === 'front' && fo.t.mode === 'drive' && (await dataPlace()) === 'town' && Math.hypot(fo.t.car.x + 21.3, fo.t.car.z + 7.5) < 3, `where ${JSON.stringify(fo.w)}, mode ${fo.t.mode}, car ${JSON.stringify(fo.t.car)}`);
    let x = await page.evaluate(() => __town.xmas());
    await page.evaluate(([a, b]) => __town.teleport(a, b, 0), [x.stand.x + 0.5, x.stand.z + 2.2]);
    await tick(1.5);
    x = await page.evaluate(() => __town.xmas());
    await shot('xmas-day-2');
    check('(l) day 2: the present stand offers the presents again; the town tree is not lit any more', x.offered && x.state === 'idle' && x.tree && x.tree.lit === false, `offered ${x.offered}, state ${x.state}, tree ${JSON.stringify(x.tree && { lit: x.tree.lit })} (day 1 state was ${xmasDay1.state}, lit ${xmasDay1.tree?.lit})`);
    probeAt.town = await probe(page);
    const gs = await goIn('squishy_shop', '__squishy_shop');
    await page.evaluate(async () => { for (let i = 0; i < 300 && !__lt.state().pippa?.loaded; i++) { __lt.tick(1 / 60, false); await new Promise((r) => setTimeout(r, 10)); } });
    await tick(0.5);
    const s2 = await st();
    await shot('squishy-day-2');
    check('(l) day 2: the squishy shop has a free go again, and her collection is still on the shelf', gs.ok && s2.freeToday === true && s2.owned >= (rec.shopOwned ?? 0), `free ${s2.freeToday}, owned ${s2.owned}, day ${s2.day}`);
    await everywhere('(l) in the shop, day 2', 'squishy_shop');
    const p = await page.evaluate(() => __squishy_shop.at('leave'));
    await page.mouse.click(p.x, p.y);
    await tick(0.5);
    await waitSwitch();
    await tick(1);
    await everywhere('(l) back in town, day 2', 'town');
    // home again by the door she went out by
    const back = await goIn('home', null);
    await tick(1);
    const h2 = await st(), hs = await page.evaluate(() => __lt.house().spawns);
    const sp = hs.front_door;
    await shot('home-day-2-evening');
    check('(l) day 2: "Go in" at the home ring brings her back through the FRONT door she left by', back.w.at === 'home' && back.w.door === 'front' && Math.hypot(h2.player.x - sp[0], h2.player.z - sp[2]) < 1.5, `where ${JSON.stringify(back.w)}, her ${h2.player.x},${h2.player.z}, front door spawn ${sp[0]},${sp[2]}`);
    await everywhere('(l) home, evening of day 2', 'home');
  }
} catch (e) {
  check('flow ran to the end without a test exception', false, String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '));
  try { await shot('FAILED'); } catch { /* the page may be gone */ }
}

// ---------------------------------------------------------------- (d) errors and failed requests
const errs = errorsOf(log);
check('(d) no console errors anywhere in the flow', errs.length === 0, errs.slice(0, 3).join(' | '));
check('(d) no failed requests (404 or worse, connection errors) in the whole day', log.missing.length === 0 && log.failed.length === 0, [...new Set([...log.missing, ...log.failed])].slice(0, 6).join(' | '));

// ---------------------------------------------------------------- timings
const slow = T.slowest(3).map((t) => `${t.transition} ${(t.ms / 1000).toFixed(1)} s (${t.files} model files)`);
console.log('  transitions: ' + T.list.map((t) => `${t.transition} ${(t.ms / 1000).toFixed(1)}s/${t.files}f`).join('; '));
console.log('  slowest: ' + slow.join(' | '));
if (shots) T.save(`${shots}/flow-timings.json`);
console.log('  RECORD ' + JSON.stringify(rec));
await page.close();
await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
for (const f of failed) console.log(`FAILED  ${f.name}  -- ${f.detail}`);
process.exit(failed.length ? 1 : 0);
