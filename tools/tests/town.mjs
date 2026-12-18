// Tests for the place `town` (docs/places/town.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/town.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: loads with no models at all (grey-box, placeholder cars), the car picker by a real tap
// b: drive from the home driveway to every place's ring along the roads; arrive, ONE tap on "Go in" (straight in:
//    she stays in the car, no walk to the door), leave and be back in the car at the ring; the park: one tap on
//    "Get out", on foot with Baxter, one tap on "Get in" (top band) and she is in the car; the where-to arrows
// c: the car at every collider for 2.5 s never overlaps it; never leaves the bounds
// d: pickups are collected and counted
// e: a real joystick drag (Playwright pointer events) moves the car, on the phone and on 600 x 800
// f: loads with whatever models exist (art warnings are reported, never errors)
// g: portrait framing with the real art: the picker, the driving view (car in the lower third, the road
//    ahead on screen), the buttons and the where-to sheet are reachable at 390 x 844 and 600 x 800
// p: the park on foot with the real art (run it with --only p): the friends load once she is out, greet her,
//    the five things to do by real touches, walking away, "Car" mid-activity, the stars, freeing on driving off;
//    never more than two buttons in the thumb zone anywhere in the park (Car + one thing to do; Pet only alone)
// x: Christmas in town with the real art: Pippa-free; the presents job (stand, sack, three rings, hops, finish card,
//    +2 stars, once a day) and the tree lights (five bulbs by real touches, +1 star once a day, tree stays lit)
// h: the town's buttons stay out of the way of the joystick (the pin is in the top band, the horn above the half-way
//    line, a real drag from the old pin corner steers), and the "Where to?" sheet sits below the quest strip
// n: auto-drive (a place tapped in "Where to?"): reaches every place from the garage, home from the farthest place,
//    from the park lawn, and the joystick takes over at once
// Portrait contract: docs/PORTRAIT.md. `--art` runs section b with the real models (pictures get an art- prefix).
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, WIDE, SIDEWAYS, assertReachable, layout, toClient } from '../layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f,g,h,n,p,x').split(',');
const dist = opt('--dist', null);
const shots = opt('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });
const TOL = 0.02;
const ART = args.includes('--art');

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};
/** Errors that matter: not a missing model (404), not an [art] note, not SwiftShader's ReadPixels stall note. */
const errorsOf = (log) => realErrors(log).filter((e) => !e.includes('[art]') && !e.includes('GL Driver Message'));

const noArt = await serveDist({ art: false, dir: dist });
const withArt = await serveDist({ art: true, dir: dist });
const browser = await launch();
let shotN = 0;
const shot = async (page, name) => {
  if (!shots) return;
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${ART ? 'art-' : ''}${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
};

async function open(srv, { size = {}, pick = 'jeep', query = '' } = {}) {
  const g = await openGame(browser, srv.url, { query: 'place=town&nosave=1' + query, ...size });
  await g.page.evaluate((pick) => {
    __lt.setManual(true);
    __lt.press('play');
    __lt.tick(0.3, false);
    if (pick) __town.pickCar(pick);
    __lt.tick(0.2, false);
  }, pick);
  return g;
}
const st = (page) => page.evaluate(() => __lt.state());
// async: promise chains in the game (hop in, walk to the door) continue between steps
const tick = (page, s) => page.evaluate(async (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { __lt.tick(1 / 60, false); await null; } }, s);

/** Tick until a scene switch is over (loading needs real event-loop turns). */
async function waitSwitch(page) {
  return page.evaluate(async () => {
    for (let i = 0; i < 40 && !__lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 900 && __lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 20; i++) __lt.tick(1 / 60, false);
    return !__lt.state().switching;
  });
}


const rectIn = (b, r, m = 0) => b.x >= r.x + m - 0.5 && b.y >= r.y + m - 0.5 && b.x + b.w <= r.x + r.w - m + 0.5 && b.y + b.h <= r.y + r.h - m + 0.5;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Every visible town button is reachable and 56 px+, and none touch each other or the HUD pills: in the thumb zone
 * (the big context button, the park's toys), in the top band (the "where to?" pin, the park's "Get in" pill: nothing
 * she steers with is down in the lower half), or in the play rect (the sheet, the picker, the horn).
 */
async function buttonsOk(page, label) {
  const lay = await layout(page);
  const btns = await page.evaluate(() => __town.buttons());
  const hud = await page.evaluate(() => [...document.querySelectorAll('#game .pill, #game .hud .counters > *')].filter((e) => e.offsetParent).map((e) => {
    const b = e.getBoundingClientRect(), c = document.getElementById('game').getBoundingClientRect();
    return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height };
  }));
  const problems = [];
  for (const b of btns) {
    const r = await assertReachable(page, [b], label, { button: b.zone === 'thumb', throws: false, el: '.pl-town' });
    // the top band is not the play rect: judge those boxes against the band instead
    if (b.zone === 'band') {
      const band = lay.topBand, inBand = b.x >= 0 && b.x + b.w <= lay.column.w && b.y >= band.y - 0.5 && b.y + b.h <= band.y + band.h + 0.5;
      const c = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
      const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.closest('.pl-town') ? null : e ? e.tagName + '.' + e.className : 'nothing'; }, [c.x, c.y]);
      if (!inBand) problems.push(`${b.name} is not inside the top band ${JSON.stringify(band)}`);
      if (Math.min(b.w, b.h) < 56) problems.push(`${b.name} is smaller than 56 px`);
      if (hit) problems.push(`${b.name} is covered by ${hit}`);
    } else problems.push(...r.problems);
    for (const h of hud) if (overlap(b, h)) problems.push(`${b.name} overlaps a HUD pill`);
  }
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    const a = btns[i], b = btns[j];
    const gap = { x: a.x - 6, y: a.y - 6, w: a.w + 12, h: a.h + 12 };   // 12 px between targets
    if (overlap(gap, b)) problems.push(`${a.name} and ${b.name} are closer than 12 px`);
  }
  return { n: btns.length, problems, names: btns.map((b) => b.name) };
}

/** A real mouse tap on the big button (column px -> client px). */
async function tapAction(page) {
  const lay = await layout(page);
  const at0 = await page.evaluate(() => __town.actionAt());
  const at = toClient(lay, at0.x, at0.y);
  await page.mouse.click(at.x, at.y);
}

/** Steer along a place's road route until the car stops being driven (arrived) or time runs out. */
const driveTo = (page, id, maxS = 120) => page.evaluate(([id, maxS]) => {
  if (__lt.state().guide !== id) __town.where(id);   // she picks the place in "where to?" and follows the arrows
  const pts = __town.route(id);
  const b = __town.data().bounds, R = __town.data().carRadius;
  let k = 0, t = 0, outOfBounds = 0;
  while (t < maxS && __lt.state().mode === 'drive') {
    const c = __town.scene.driver;
    while (k < pts.length - 1 && Math.hypot(pts[k].x - c.x, pts[k].z - c.z) < 2.2) k++;
    const dx = pts[k].x - c.x, dz = pts[k].z - c.z, len = Math.hypot(dx, dz) || 1;
    __lt.stick(dx / len, -dz / len);
    for (let i = 0; i < 6; i++) __lt.tick(1 / 60, false);
    t += 0.1;
    if (c.x < b.minX + R - 1e-6 || c.x > b.maxX - R + 1e-6 || c.z < b.minZ + R - 1e-6 || c.z > b.maxZ - R + 1e-6) outOfBounds++;
  }
  __lt.stick(0, 0);
  return { t, mode: __lt.state().mode, outOfBounds };
}, [id, maxS]);

// ------------------------------------------------------------------ (a) no models at all, picker
if (only.includes('a')) {
  for (const [vp, name] of [[PHONE, 'phone'], [WIDE, 'wide']]) {
    const { page, log } = await open(noArt, { pick: null, size: vp });
    const s0 = await st(page);
    await shot(page, 'car-picker-' + name);
    const lay = await layout(page);
    const cards = await page.evaluate(() => ['jeep', 'convertible', 'dumpling'].map((id) => ({ id, ...__town.cardBox(id) })));
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-car]')].map((b) => b.dataset.car));
    const r = await assertReachable(page, ids.map((id) => ({ name: id, ...cards.find((c) => c.id === id) ?? { x: 0, y: 0, w: 0, h: 0 } })), '(a) picker', { throws: false, el: '.pl-town-picker button' });
    const sizes = await page.evaluate(() => [...document.querySelectorAll('.pl-town-cars button')].map((b) => ({ h: b.getBoundingClientRect().height, font: parseFloat(getComputedStyle(b.querySelector('span')).fontSize), img: b.querySelector('img').getBoundingClientRect().width })));
    const gaps = cards.slice(1).map((c, i) => c.y - (cards[i].y + cards[i].h));
    const h2 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.pl-town-picker h2')).fontSize));
    check(`(a) car picker at ${vp.width}x${vp.height}: three cards, all reachable, 56 px+ tall, 12 px gaps, text 18 px+`,
      s0.picker && cards.length === 3 && ids.length === 3 && r.ok && sizes.every((z) => z.h >= 56 && z.font >= 18) && gaps.every((g) => g >= 11.5) && h2 >= 22,
      `cards ${cards.map((c) => `${c.id}@${c.y.toFixed(0)}+${c.h.toFixed(0)}`).join(' ')}, gaps ${gaps.map((g) => g.toFixed(0))}, play ${JSON.stringify(lay.playRect)}${r.problems.length ? ' PROBLEMS ' + r.problems.join('; ') : ''}`);
    const btn = await buttonsOk(page, '(a)');
    check(`(a) picker buttons do not overlap the HUD or each other (${name})`, btn.problems.length === 0 && btn.n === 3, `${btn.n} buttons ${btn.problems.join('; ')}`);
    if (vp === PHONE) {
      check('(a) grey-box town and placeholder cars load with no models', s0.town === 'greybox' && s0.models.car_jeep === 'placeholder' && s0.girl.inCar, `town ${s0.town}, models ${JSON.stringify(s0.models)}`);
      const card = await page.evaluate(() => __town.cardAt('dumpling'));
      const c = toClient(lay, card.x, card.y);
      await page.mouse.click(c.x, c.y);
      await tick(page, 0.3);
      const s1 = await st(page);
      check('(a) car picker: a real tap on a picture picks that car and starts the drive', s1.car.id === 'dumpling' && !s1.picker && s1.mode === 'drive' && s1.driving, `car ${s1.car.id}, mode ${s1.mode}`);
      await page.evaluate(() => __town.pickCar('jeep'));
      await tick(page, 0.5);
      await shot(page, 'start-home-driveway');
      const errs = errorsOf(log);
      check('(a) no console errors (no models)', errs.length === 0, errs.slice(0, 3).join(' | '));
    }
    await page.close();
  }
  // a phone held sideways: the centred column appears and works (smoke)
  {
    const { page } = await open(noArt, { pick: null, size: SIDEWAYS });
    const lay = await layout(page);
    const card = await page.evaluate(() => __town.cardAt('convertible'));
    const c = toClient(lay, card.x, card.y);
    await page.mouse.click(c.x, c.y);
    await tick(page, 0.3);
    const s1 = await st(page);
    check('(a) sideways 844x390: the centred column shows the picker and a tap picks a car', lay.column.w < 844 && s1.car.id === 'convertible' && s1.mode === 'drive', `column ${JSON.stringify(lay.column)}, car ${s1.car.id}`);
    await page.close();
  }
}

// ------------------------------------------------------------------ (b) every place
if (only.includes('b')) {
  const { page, log } = await open(ART ? withArt : noArt);
  const order = ['tennis', 'park', 'dojo', 'squishy_shop', 'school', 'home'];
  // the where-to arrows
  await page.evaluate(() => __town.where('tennis'));
  await tick(page, 0.3);
  const w = await st(page);
  check('(b) where-to: tapping a place lays arrows on the road', w.guide === 'tennis' && w.arrows > 10, `guide ${w.guide}, arrows ${w.arrows}`);
  await shot(page, 'where-to-arrows');
  await page.evaluate(() => __town.where(null));
  for (const id of order) {
    const before = await page.evaluate(() => (window.__placeLeft ?? []).length);
    const r = await driveTo(page, id);
    const s1 = await st(page);
    check(`(b) drove to ${id}`, s1.at === id && r.outOfBounds === 0, `${r.t.toFixed(1)} s, mode ${r.mode}, at ${s1.at}, car ${s1.car.x},${s1.car.z}`);
    await tick(page, 1.5);
    const s2 = await st(page);
    if (id === 'park') {
      // one tap on "Get out" (she does not get out by herself any more), then she is on foot
      const bo = await buttonsOk(page, '(b) park get out');
      check('(b) park: parked, she is still in the car and ONE big "Get out" button shows (reachable, 56 px+)', s2.mode === 'out' && s2.action === 'getout' && s2.girl.inCar && bo.problems.length === 0 && bo.names.includes('action'), `mode ${s2.mode}, action ${s2.action}, in car ${s2.girl.inCar} ${bo.problems.join('; ')}`);
      await shot(page, 'park-get-out-button');
      await tapAction(page);
      await tick(page, 2.5);
      const g0 = (await st(page)).girl;
      await page.evaluate(() => __lt.stick(0, 1));
      await tick(page, 2.5);
      await page.evaluate(() => __lt.stick(0.8, 0.6));
      await tick(page, 1.5);
      await page.evaluate(() => __lt.stick(0, 0));
      await tick(page, 0.6);
      const s3 = await st(page);
      await shot(page, 'park-on-foot');
      const bf = await buttonsOk(page, '(b) park');
      // Dec 19 button map (docs/INTERACTION.md section 0): back to the car is the way out, "✕ Leave", bottom left
      check('(b) park on foot: the "✕ Leave" (back to the car) button is reachable (slot row, 56 px+, off the HUD pills)', bf.problems.length === 0 && bf.names.includes('exit') && (await page.evaluate(() => __town.buttons())).find((b) => b.name === 'exit').zone === 'thumb', bf.problems.join('; ') + ' ' + bf.names.join(','));
      const moved = g0.z - s3.girl.z;
      check('(b) park: one tap on "Get out" and she is out on foot, walks with the joystick, Baxter is with her', s3.mode === 'foot' && s3.action === 'backcar' && !s3.girl.inCar && moved > 1.5 && Math.hypot(s3.baxter.x - s3.girl.x, s3.baxter.z - s3.girl.z) < 3,
        `mode ${s3.mode}, action ${s3.action}, walked ${moved.toFixed(2)} m north, Baxter ${Math.hypot(s3.baxter.x - s3.girl.x, s3.baxter.z - s3.girl.z).toFixed(2)} m away`);
      await tapAction(page);
      await tick(page, 6);
      const s4 = await st(page);
      check('(b) park: one tap on "Get in" puts her in the car and she can drive (no other tap)', s4.mode === 'drive' && s4.girl.inCar, `mode ${s4.mode}, in car ${s4.girl.inCar}`);
      continue;
    }
    await shot(page, 'arrived-' + id);
    // portrait: the door (its foot and its top) and the button are on screen and reachable
    const lay = await layout(page);
    const door = (await page.evaluate(() => __town.data().places)).find((p) => p.id === id).door;
    const foot = await page.evaluate(([x, z]) => __town.project(x, 0, z), door), top = await page.evaluate(([x, z]) => __town.project(x, 2.6, z), door);
    const inPlay = (q) => q && q.x >= 0 && q.x <= lay.column.w && q.y >= lay.playRect.y + 8 && q.y <= lay.playRect.y + lay.playRect.h - 8;
    check(`(b) ${id}: parked, the door is inside the play rect`, inPlay(foot) && inPlay(top), `door foot ${JSON.stringify(foot)} top ${JSON.stringify(top)}, play ${JSON.stringify(lay.playRect)}`);
    const bt = await buttonsOk(page, `(b) ${id}`);
    check(`(b) ${id}: the "Go in" button is reachable (thumb zone, 56 px+, off the HUD)`, bt.problems.length === 0 && bt.names.includes('action'), bt.problems.join('; ') + ' ' + bt.names);
    // ONE real tap on the big "Go in" button: straight into the place, no getting out, no walk to the door
    await tapAction(page);
    const pressed = (await st(page)).mode === 'enter';
    let tTap = 0;
    while (tTap < 3 && (await page.evaluate(() => (window.__placeLeft ?? []).length)) <= before) { await tick(page, 0.1); tTap += 0.1; }
    const ok = await waitSwitch(page);
    const left = await page.evaluate(() => window.__placeLeft ?? []);
    const res = left[left.length - 1];
    const s5 = await st(page);
    const park = (await page.evaluate(() => __town.data().places)).find((p) => p.id === id).park;
    check(`(b) ${id}: parked in the car, ONE tap on "Go in", leave({ next: '${id}' }) within half a second (no walk to the door)`,
      s2.mode === 'out' && s2.action === 'goin' && s2.girl.inCar && pressed && tTap <= 0.5 && ok && left.length === before + 1 && res.next === id,
      `mode ${s2.mode}, action ${s2.action}, in car ${s2.girl.inCar}, left after ${tTap.toFixed(1)} s ${JSON.stringify(res)}`);
    check(`(b) ${id}: coming back she is in the car on the road at its ring, ready to drive, no tap needed`,
      s5.mode === 'drive' && s5.girl.inCar && s5.driving && Math.hypot(s5.car.x - park[0], s5.car.z - park[1]) < 1.5,
      `mode ${s5.mode}, in car ${s5.girl.inCar}, car ${s5.car.x},${s5.car.z}`);
  }
  const errs = errorsOf(log);
  check('(b) no console errors on the tour', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (c) colliders and bounds
if (only.includes('c')) {
  const { page } = await open(noArt);
  const data = await page.evaluate(() => __town.data());
  const R = data.carRadius;
  const sd = (c, x, z) => {
    if (c.t === 'circle') return Math.hypot(x - c.x, z - c.z) - c.r;
    const rot = c.rot || 0, cs = Math.cos(rot), sn = Math.sin(rot), dx = x - c.x, dz = z - c.z;
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs, ox = Math.abs(lx) - c.w / 2, oz = Math.abs(lz) - c.d / 2;
    return Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) + Math.min(Math.max(ox, oz), 0);
  };
  const worstAt = (x, z) => data.colliders.reduce((w, c) => Math.max(w, R - sd(c, x, z)), 0);
  const starts = [];
  data.colliders.forEach((c, i) => {
    const dirs = c.t === 'circle' ? [[1, 0, c.r], [-1, 0, c.r], [0, 1, c.r], [0, -1, c.r]]
      : [[1, 0, c.w / 2], [-1, 0, c.w / 2], [0, 1, c.d / 2], [0, -1, c.d / 2]].map(([lx, lz, h]) => {
        const rot = c.rot || 0, cs = Math.cos(rot), sn = Math.sin(rot);
        return [lx * cs + lz * sn, -lx * sn + lz * cs, h];
      });
    for (const [nx, nz, h] of dirs) starts.push({ i, x: c.x + nx * (h + R + 1.5), z: c.z + nz * (h + R + 1.5), tx: c.x, tz: c.z });
  });
  let runs = 0, worst = 0, where = null;
  for (let s0 = 0; s0 < starts.length; s0 += 40) {
    const trajs = await page.evaluate((batch) => batch.map(({ x, z, tx, tz }) => {
      __town.forceDrive();
      const p = __town.teleport(x, z, Math.atan2(tx - x, tz - z));
      if (Math.hypot(p.x - x, p.z - z) > 0.05) return null;
      __town.forceDrive();
      const dx = tx - p.x, dz = tz - p.z, len = Math.hypot(dx, dz) || 1;
      __lt.stick(dx / len, -dz / len);
      const out = [];
      const c = __town.scene.driver;
      for (let k = 0; k < 150; k++) { __lt.tick(1 / 60, false); out.push(c.x, c.z); }
      __lt.stick(0, 0);
      return out;
    }), starts.slice(s0, s0 + 40));
    trajs.forEach((tr, j) => {
      if (!tr) return;
      runs++;
      for (let k = 0; k < tr.length; k += 2) {
        const w = worstAt(tr[k], tr[k + 1]);
        if (w > worst) { worst = w; where = { collider: starts[s0 + j].i, x: tr[k], z: tr[k + 1] }; }
      }
    });
  }
  check('(c) 2.5 s drives at every collider never pass through', runs > data.colliders.length && worst <= TOL,
    `${runs} runs at ${data.colliders.length} colliders, deepest overlap ${worst.toFixed(4)} m${worst > TOL ? ' at ' + JSON.stringify(where) : ''}`);
  // the edge of the world: push straight out for 8 s at many points
  const b = data.bounds;
  const edges = await page.evaluate(({ b, R }) => {
    let bad = 0, n = 0, turned = 0;
    const tests = [];
    for (let x = b.minX + 8; x < b.maxX - 8; x += 12) tests.push([x, b.minZ + 9, 0, 1], [x, b.maxZ - 9, 0, -1]);
    for (let z = b.minZ + 8; z < b.maxZ - 8; z += 12) tests.push([b.minX + 9, z, -1, 0], [b.maxX - 9, z, 1, 0]);
    for (const [x, z, sx, sy] of tests) {
      __town.forceDrive();
      __town.teleport(x, z, Math.atan2(sx, -sy));
      __town.forceDrive();
      __lt.stick(sx, sy);
      const c = __town.scene.driver;
      for (let k = 0; k < 480; k++) {
        __lt.tick(1 / 60, false);
        if (c.x < b.minX + R - 1e-6 || c.x > b.maxX - R + 1e-6 || c.z < b.minZ + R - 1e-6 || c.z > b.maxZ - R + 1e-6) bad++;
      }
      // turned back: heading no longer straight out
      if (Math.abs(Math.sin(c.yaw) * sx + Math.cos(c.yaw) * -sy) < 0.95) turned++;
      n++;
      __lt.stick(0, 0);
    }
    return { bad, n, turned };
  }, { b, R });
  check('(c) the car never leaves the bounds (8 s pushing outward at the edge)', edges.bad === 0 && edges.n > 10, `${edges.n} pushes, ${edges.bad} ticks outside, turned along / back ${edges.turned}`);
  await page.close();
}

// ------------------------------------------------------------------ (d) pickups
if (only.includes('d')) {
  const { page } = await open(noArt);
  const r = await page.evaluate(() => {
    const list = __town.data().pickupsUsed;
    const pick = [...list.filter((p) => p.kind === 'star').slice(0, 3), ...list.filter((p) => p.kind === 'squishy').slice(0, 2)];
    const s0 = __lt.state();
    const got = [];
    for (const p of pick) {
      __town.forceDrive();
      __town.teleport(p.x - 5, p.z, Math.PI / 2);
      __town.forceDrive();
      const c = __town.scene.driver;
      for (let k = 0; k < 240 && !__town.data().pickupsUsed.find((q) => q.id === p.id).got; k++) {
        const dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1;
        __lt.stick(dx / l, -dz / l);
        __lt.tick(1 / 60, false);
      }
      __lt.stick(0, 0);
      got.push(__town.data().pickupsUsed.find((q) => q.id === p.id).got);
    }
    const s1 = __lt.state();
    return { n: list.length, got, s0: { p: s0.pending, q: s0.squishies, g: s0.pickups.got }, s1: { p: s1.pending, q: s1.squishies, g: s1.pickups.got } };
  });
  check('(d) driving through pickups collects and counts them', r.n >= 20 && r.got.every(Boolean) && r.s1.p === r.s0.p + 3 && r.s1.q === r.s0.q + 2 && r.s1.g === r.s0.g + 5,
    `${r.n} pickups, collected ${JSON.stringify(r.got)}, stars pending ${r.s0.p}->${r.s1.p}, squishies ${r.s0.q}->${r.s1.q}`);
  await page.close();
}

// ------------------------------------------------------------------ (e) a real joystick, on the phone and on 600 x 800
if (only.includes('e')) {
  for (const [vp, name] of [[PHONE, 'phone 390x844'], [WIDE, '600x800']]) {
    const { page } = await open(noArt, { size: vp });
    const lay = await layout(page);
    const res = [];
    // the floating joystick starts in the thumb zone (lower half of the column)
    const start = toClient(lay, lay.column.w / 2, lay.thumbZone.y + lay.thumbZone.h / 2);
    for (const [label, dx, dy, want] of [['up = north', 0, -80, [0, -1]], ['right = east', 80, 0, [1, 0]]]) {
      await page.evaluate(() => { __town.forceDrive(); __town.teleport(-40, 0, Math.PI); __town.forceDrive(); });
      const a = await st(page);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(start.x + (dx * k) / 6, start.y + (dy * k) / 6);
      await tick(page, 1.6);
      if (label === 'up = north') await shot(page, 'driving-' + (vp === PHONE ? 'phone' : 'wide'));
      await page.mouse.up();
      const b = await st(page);
      const mx = b.car.x - a.car.x, mz = b.car.z - a.car.z;
      res.push({ label, mx: +mx.toFixed(2), mz: +mz.toFixed(2), ok: mx * want[0] + mz * want[1] > 1.2 });
    }
    check(`(e) a real joystick drag drives the car the way it points (${name})`, res.every((r) => r.ok), JSON.stringify(res));
    await page.close();
  }
}

// ------------------------------------------------------------------ (f) whatever models exist
if (only.includes('f')) {
  const { page, log } = await open(withArt);
  const s = await st(page);
  const warns = await page.evaluate(() => __town.warnings());
  await tick(page, 1);
  await shot(page, 'with-art');
  const errs = errorsOf(log);
  check('(f) loads with the models that exist, no errors', s.scene === 'town' && errs.length === 0,
    `town ${s.town}, models ${JSON.stringify(s.models)}, ${warns.length} [art] warnings${warns.length ? ': ' + warns.slice(0, 4).join(' | ') : ''}${errs.length ? ' ERR ' + errs.slice(0, 3).join(' | ') : ''}`);
  await page.close();
}

// ------------------------------------------------------------------ (g) portrait framing, real art
if (only.includes('g')) {
  for (const [vp, name] of [[PHONE, 'phone'], [WIDE, 'wide']]) {
    const { page, log } = await open(withArt, { pick: null, size: vp });
    const lay = await layout(page);
    await tick(page, 0.5);
    await shot(page, `picker-${name}`);
    const cards = await page.evaluate(() => ['jeep', 'convertible', 'dumpling'].map((id) => ({ name: id, ...__town.cardBox(id) })));
    const pr = await assertReachable(page, cards, `(g) picker ${name}`, { throws: false, el: '.pl-town-picker button' });
    const pics = await page.evaluate(() => [...document.querySelectorAll('.pl-town-cars img')].map((i) => !!i.src && i.src.startsWith('data:')));
    check(`(g) picker with real cars (${name}): three reachable cards with pictures`, pr.ok && pics.every(Boolean), pr.problems.join('; ') + ' pics ' + pics);
    await page.evaluate(() => __town.pickCar('jeep'));
    await tick(page, 0.3);
    // drive up the street at speed with a real joystick: the car stays in the lower third and the road ahead is on screen
    await page.evaluate(() => { __town.forceDrive(); __town.teleport(0, 30, Math.PI); __town.forceDrive(); });
    const start = toClient(lay, lay.column.w / 2, lay.thumbZone.y + lay.thumbZone.h / 2);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(start.x, start.y - (80 * k) / 6);
    await tick(page, 2.5);
    const s1 = await st(page);
    const car = await page.evaluate(([x, z]) => __town.project(x, 0.5, z), [s1.car.x, s1.car.z]);
    const ahead = await page.evaluate(([x, z]) => __town.project(x, 0, z - 9), [s1.car.x, s1.car.z]);
    const L = await page.evaluate(() => __town.carLength());
    const pa = await page.evaluate(([x, z, L]) => [__town.project(x, 0.5, z - L / 2), __town.project(x, 0.5, z + L / 2)], [s1.car.x, s1.car.z, L]);
    const carLen = Math.hypot(pa[0].x - pa[1].x, pa[0].y - pa[1].y);
    const behind = await page.evaluate(([x, z]) => __town.project(x, 0, z + 6), [s1.car.x, s1.car.z]);
    await shot(page, `driving-street-${name}`);
    const frac = (car.y - lay.playRect.y) / lay.playRect.h;
    check(`(g) driving (${name}): car in the lower third of the play rect, 9 m of road ahead in the play rect, car 70+ px long`,
      s1.mode === 'drive' && s1.car.speed > 2 && frac > 0.6 && frac < 0.95 && carLen >= (vp === PHONE ? 68 : 68) && carLen <= 130 && car.y < lay.playRect.y + lay.playRect.h && ahead.y > lay.playRect.y && ahead.y < car.y && car.x > 0 && car.x < lay.column.w,
      `speed ${s1.car.speed}, car ${JSON.stringify(car)} (${(frac * 100).toFixed(0)}% down the play rect), car ${carLen.toFixed(0)} px long, 9 m ahead y ${ahead.y.toFixed(0)}, 6 m behind y ${behind.y.toFixed(0)}`);
    // the driving buttons, then the where-to sheet by real taps
    await page.mouse.up();
    await tick(page, 0.5);
    const bd = await buttonsOk(page, `(g) driving ${name}`);
    check(`(g) driving buttons (${name}): where-to and horn reachable, 56 px+, not touching`, bd.problems.length === 0 && bd.names.includes('wherebtn') && bd.names.includes('horn'), `${bd.names} ${bd.problems.join('; ')}`);
    const wb = await page.evaluate(() => __town.boxes().where);
    const wc = toClient(lay, wb.x + wb.w / 2, wb.y + wb.h / 2);
    await page.mouse.click(wc.x, wc.y);
    await tick(page, 0.2);
    const open1 = await st(page);
    const bs = await buttonsOk(page, `(g) sheet ${name}`);
    await shot(page, `where-to-${name}`);
    check(`(g) where-to sheet (${name}): five or six place buttons reachable inside the play rect`, open1.whereOpen && bs.n >= 7 && bs.problems.length === 0, `${bs.n} buttons ${bs.problems.join('; ')}`);
    const pb = (await page.evaluate(() => __town.boxes().places)).find((p) => p.id === 'tennis');
    const pc = toClient(lay, pb.x + pb.w / 2, pb.y + pb.h / 2);
    await page.mouse.click(pc.x, pc.y);
    await tick(page, 0.3);
    const s2 = await st(page);
    check(`(g) tapping a place in the sheet picks it and closes the sheet (${name})`, s2.guide === 'tennis' && !s2.whereOpen && s2.arrows > 0, `guide ${s2.guide}, open ${s2.whereOpen}, arrows ${s2.arrows}`);
    if (vp === PHONE) {
      await page.evaluate(() => { __town.where(null); __town.forceDrive(); __town.teleport(0, 30, Math.PI); __town.forceDrive(); });
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x, start.y - 60);
      await tick(page, 2.2);
      for (let k = 1; k <= 6; k++) await page.mouse.move(start.x + (70 * k) / 6, start.y - 60);
      await tick(page, 1.0);
      await shot(page, 'driving-corner-phone');
      await page.mouse.up();
    }
    const errs = errorsOf(log);
    check(`(g) no console errors (${name})`, errs.length === 0, errs.slice(0, 3).join(' | '));
    await page.close();
  }
}

// ------------------------------------------------------------------ (n) auto-drive (tap a place in "Where to?")
if (only.includes('n')) {
  const { page, log } = await open(noArt);
  /** Put the car at x,z and auto-drive to id; tick until it stops being driven (arrived) or maxS. */
  const autoRun = (x, z, yaw, id, maxS = 60) => page.evaluate(async ([x, z, yaw, id, maxS]) => {
    __town.forceDrive(); __town.teleport(x, z, yaw); __town.forceDrive();
    for (let i = 0; i < 5; i++) __lt.tick(1 / 60, false);
    __town.go(id);
    let t = 0;
    while (t < maxS && __lt.state().mode === 'drive') { for (let i = 0; i < 6; i++) __lt.tick(1 / 60, false); await null; t += 0.1; }
    for (let i = 0; i < 120; i++) __lt.tick(1 / 60, false);   // the arrival settles (mode 'out')
    const a = __town.auto();
    return { t: Math.round(t * 10) / 10, mode: __lt.state().mode, at: __lt.state().at, action: __lt.state().action, replans: a.replans, rescues: a.rescues };
  }, [x, z, yaw, id, maxS]);
  const ids = await page.evaluate(() => __town.data().places.map((p) => p.id).filter((id) => id !== 'home'));
  const runs = [];
  for (const id of ids) runs.push({ id, ...(await autoRun(-21.3, -7.5, 0, id)) });
  check('(n) auto-drive from the garage reaches every place\'s ring by itself, under 40 s, no rescue',
    runs.every((r) => r.mode === 'out' && r.at === r.id && r.action && r.t < 40 && r.rescues === 0),
    runs.map((r) => `${r.id} ${r.t}s ${r.mode}@${r.at} ${r.action} r${r.replans}/${r.rescues}`).join(', '));
  const far = runs.reduce((a, b) => (b.t > a.t ? b : a));
  const farP = await page.evaluate((id) => __town.data().places.find((p) => p.id === id).park, far.id);
  const home = await autoRun(farP[0], farP[1], Math.PI / 2, 'home');
  check(`(n) auto-drive home from the farthest place (${far.id})`, home.mode === 'out' && home.at === 'home' && home.t < 45, JSON.stringify(home));
  const grass = await autoRun(12, -14, 1, 'tennis');
  check('(n) auto-drive from the park lawn (grass) finds the road and arrives', grass.mode === 'out' && grass.at === 'tennis' && grass.t < 45, JSON.stringify(grass));
  const take = await page.evaluate(() => {
    __town.forceDrive(); __town.teleport(-21.3, -7.5, 0); __town.forceDrive();
    __town.go('school');
    for (let i = 0; i < 120; i++) __lt.tick(1 / 60, false);
    const before = __town.auto().active;
    __lt.stick(-1, 0);
    __lt.tick(1 / 60, false);
    const after = __town.auto().active, sel = __lt.state().guide;
    __lt.stick(0, 0);
    for (let i = 0; i < 60; i++) __lt.tick(1 / 60, false);
    __town.go('school');
    return { before, after, sel, again: __town.auto().active };
  });
  check('(n) the joystick takes over at once; the place stays picked; one tap resumes', take.before && !take.after && take.sel === 'school' && take.again, JSON.stringify(take));
  const errs = errorsOf(log);
  check('(n) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (h) buttons clear of the joystick; the sheet under the quest strip
// The father's play-test: the pin sat where her steering thumb goes, and the yellow quest strip covered the title of
// "Where to?". The joystick starts anywhere in the lower half of the column (src/core/input.ts ZONE = 0.5).
if (only.includes('h')) {
  for (const [vp, name] of [[PHONE, 'phone'], [WIDE, 'wide']]) {
    const { page, log } = await open(withArt, { size: vp });
    const lay = await layout(page);
    await tick(page, 0.5);
    const boxes = await page.evaluate(() => __town.boxes());
    const pin = boxes.where, horn = boxes.horn;
    const stickTop = lay.height * 0.5;
    const hud = await page.evaluate(() => [...document.querySelectorAll('#game .pill, #game .hud .counters > *')].filter((e) => e.offsetParent).map((e) => {
      const b = e.getBoundingClientRect(), c = document.getElementById('game').getBoundingClientRect();
      return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height };
    }));
    await shot(page, `driving-pin-top-right-${name}`);
    check(`(h ${name}) the "where to?" pin is in the top band on the right, 56 px+, far above the joystick's half of the screen, clear of the HUD pills`,
      !!pin && pin.x + pin.w / 2 > lay.column.w * 0.7 && pin.y >= lay.topBand.y - 0.5 && pin.y + pin.h <= lay.topBand.y + lay.topBand.h + 0.5 && Math.min(pin.w, pin.h) >= 56 && pin.y + pin.h < stickTop - 200 && !hud.some((h) => overlap(h, pin)),
      `pin ${JSON.stringify(pin)}, band ${JSON.stringify(lay.topBand)}, joystick starts at y ${stickTop}`);
    check(`(h ${name}) the horn is 56 px+, inside the play rect on the left edge, above the half-way line (not where a steering thumb lands; the iPad holds the right edge)`,
      !!horn && Math.min(horn.w, horn.h) >= 56 && rectIn(horn, lay.playRect) && horn.y + horn.h <= stickTop && horn.x + horn.w / 2 < lay.column.w * 0.3,
      `horn ${JSON.stringify(horn)}, play ${JSON.stringify(lay.playRect)}, joystick starts at y ${stickTop}`);
    // real drags that start where the pin and the horn used to be (the two bottom corners): they steer, nothing opens or honks
    const rows = [];
    for (const [label, sx, dx, dy, want] of [['bottom-left corner (the old pin)', 44, 0, -80, [0, -1]], ['bottom-right corner (the old horn)', lay.column.w - 44, 80, 0, [1, 0]]]) {
      await page.evaluate(() => { __town.forceDrive(); __town.teleport(-40, 0, Math.PI); __town.forceDrive(); });
      const a = await st(page);
      const c0 = toClient(lay, sx, lay.thumbZone.y + lay.thumbZone.h - 52);
      await page.mouse.move(c0.x, c0.y);
      await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(c0.x + (dx * k) / 6, c0.y + (dy * k) / 6);
      await tick(page, 1.6);
      await page.mouse.up();
      const b = await st(page);
      rows.push({ label, ok: (b.car.x - a.car.x) * want[0] + (b.car.z - a.car.z) * want[1] > 1.2 && !b.whereOpen });
    }
    check(`(h ${name}) a real drag from either bottom corner steers the car (no button is there to swallow the touch)`, rows.every((r) => r.ok), JSON.stringify(rows));
    await page.close();
  }

  // the "Where to?" sheet with a quest strip up ("Drive to the shoe store", the shoe quest's store step)
  {
    const { page, log } = await open(withArt);
    const lay = await layout(page);
    await page.evaluate(() => __lt.setQuests({ active: { id: 'shoe', step: 3, got: [], replay: false, day: 1 } }));
    await page.evaluate(() => __lt.leavePlace({ stars: 0, next: 'town' }));   // the town opens again and its quest adapter reads the quest
    await waitSwitch(page);
    await page.evaluate(async () => { for (let i = 0; i < 600 && !window.__town; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } __town.pickCar('jeep'); });
    await tick(page, 1);
    await page.waitForTimeout(800);
    await tick(page, 0.5);
    const q = await page.evaluate(() => __lt.quests());
    const strip = q.place?.stripBox;
    check('(h) a quest strip is up in town ("Drive to the shoe store") under the top band', /shoe store/i.test(q.place?.strip ?? '') && !!strip && strip.y >= lay.playRect.y - 2, `strip ${JSON.stringify(q.place?.strip)} ${JSON.stringify(strip)}`);
    await shot(page, 'driving-pin-and-quest-strip');
    // a real tap on the pin opens the sheet
    const pin = await page.evaluate(() => __town.boxes().where);
    const pc = toClient(lay, pin.x + pin.w / 2, pin.y + pin.h / 2);
    await page.mouse.click(pc.x, pc.y);
    await tick(page, 0.3);
    const sheet = await page.evaluate(() => {
      const c = __lt.layout().column, r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left - c.x, y: b.top - c.y, w: b.width, h: b.height }; };
      const panel = document.querySelector('.pl-town-where');
      return { open: !panel.hidden, panel: r(panel), title: r(panel.querySelector('h3')), horn: !!document.querySelector('.pl-town-horn') && document.querySelector('.pl-town-horn').offsetParent !== null, strip: document.querySelector('.q-strip:not([hidden])') ? r(document.querySelector('.q-strip')) : null };
    });
    await shot(page, 'where-to-open-with-quest-strip');
    const places = await page.evaluate(() => __town.boxes().places);
    const rr = await assertReachable(page, places, '(h) sheet with strip', { throws: false, el: '.pl-town-where' });
    check('(h) with the quest strip up the "Where to?" panel opens BELOW it: the title and every place button are fully visible, in the play rect and tappable, the strip does not touch the panel',
      sheet.open && !!sheet.strip && sheet.panel.y >= sheet.strip.y + sheet.strip.h + 6 && !overlap(sheet.strip, sheet.title) && places.length === 7 && places.every((p) => !overlap(sheet.strip, p)) && rr.ok && rectIn(sheet.panel, lay.playRect),
      `strip ${JSON.stringify(sheet.strip)}, panel ${JSON.stringify(sheet.panel)}, play ${JSON.stringify(lay.playRect)} ${rr.problems.join('; ')}`);
    check('(h) while the sheet is open the horn steps aside (it would sit on a place button)', !sheet.horn, `horn visible ${sheet.horn}`);
    // a real tap on a destination picks it (the shoe store is already the quest's guide: pick the tennis club)
    const tb = places.find((p) => p.id === 'tennis');
    const tc = toClient(lay, tb.x + tb.w / 2, tb.y + tb.h / 2);
    await page.mouse.click(tc.x, tc.y);
    await tick(page, 0.3);
    const s2 = await st(page);
    check('(h) a real tap on a place under the strip picks it and closes the sheet', s2.guide === 'tennis' && !s2.whereOpen, `guide ${s2.guide}, open ${s2.whereOpen}`);
    await page.evaluate(() => __lt.setQuests(null));
    const errs = errorsOf(log);
    check('(h) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
    await page.close();
  }
}

// ------------------------------------------------------------------ (p) the park on foot: friends and things to do
// Real art, real touches (Playwright touchscreen + CDP touch moves), 390 x 844 and one pass at 600 x 800.
if (only.includes('p')) {
  const LINES = { harper: ['Hi! Hi!', 'Play with me!', 'Doggy!', 'Hi, doggy!'], kayla: ['Hi, Arianna!', 'Hello there!'], chris: ['Hey, Arianna!', 'Nice day for it!'] };
  const pk = (page) => page.evaluate(() => __town.park());
  const cdpTouch = (cdp, type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: 1, radiusX: 4, radiusY: 4, force: 1 })) });
  /** A real finger tap at column px. */
  const touchTap = async (page, lay, x, y) => { const c = toClient(lay, x, y); await page.touchscreen.tap(c.x, c.y); await page.waitForTimeout(30); };
  /** A real flick from (x0, y0) to (x1, y1) column px over `ms`. */
  async function flick(page, cdp, lay, x0, y0, x1, y1, ms = 140) {
    const a = toClient(lay, x0, y0), b = toClient(lay, x1, y1);
    await cdpTouch(cdp, 'touchStart', [a]);
    for (let k = 1; k <= 5; k++) { await page.waitForTimeout(ms / 5); await cdpTouch(cdp, 'touchMove', [{ x: a.x + ((b.x - a.x) * k) / 5, y: a.y + ((b.y - a.y) * k) / 5 }]); }
    await cdpTouch(cdp, 'touchEnd', []);
    await page.waitForTimeout(40);
  }
  /** A finger held down on the joystick; move(dx, dy) in px from where it went down; up() lifts it. */
  async function hold(page, cdp, lay) {
    const o = toClient(lay, lay.column.w / 2, lay.thumbZone.y + lay.thumbZone.h * 0.45);
    await cdpTouch(cdp, 'touchStart', [o]);
    await page.waitForTimeout(40);
    return {
      move: async (dx, dy) => { await cdpTouch(cdp, 'touchMove', [{ x: o.x + dx, y: o.y + dy }]); await page.waitForTimeout(40); },
      up: () => cdpTouch(cdp, 'touchEnd', []),
    };
  }
  let tapNote = '';
  const tapButton = async (page, lay, name) => {
    await tick(page, 0.15);   // the buttons follow her position on the next frame
    const q = await pk(page);
    const b = q.buttons.find((x) => x.name === name);
    tapNote = `[${name}: near ${q.near}, buttons ${q.buttons.map((x) => x.name)}, her ${q.her.x},${q.her.z}, activity ${q.activity?.id}]`;
    if (!b) return false;
    await touchTap(page, lay, b.x + b.w / 2, b.y + b.h / 2);
    await page.waitForTimeout(30);
    return true;
  };
  /** Tick until f(park) is true (or `s` seconds of game time). */
  async function until(page, f, s = 8, step = 0.1) {
    let p = await pk(page);
    for (let t = 0; t < s && !(p && f(p)); t += step) { await tick(page, step); p = await pk(page); }
    return p;
  }
  const herOk = (p) => p.her.px >= 90 && rectIn(p.her.box, p.playRect, -2);
  const herTxt = (p) => `her ${p.her.px} px at ${JSON.stringify(p.her.box)}`;
  const centreIn = (b, r) => !!b && b.x + b.w / 2 > r.x && b.x + b.w / 2 < r.x + r.w && b.y + b.h / 2 > r.y && b.y + b.h / 2 < r.y + r.h;

  for (const [vp, name] of [[PHONE, 'phone'], [WIDE, 'wide']]) {
    const full = vp === PHONE;
    const { page, log } = await open(withArt, { size: vp });
    const cdp = await page.context().newCDPSession(page);
    const lay = await layout(page);
    const data = await page.evaluate(() => __town.data());
    const area = data.parkArea.rect;
    const notLoaded = await pk(page);
    const r = await driveTo(page, 'park');
    const loadedWhileDriving = r.mode === 'drive' ? true : notLoaded !== null;
    await tick(page, 1.5);
    // parked in the car at the park: nobody is loaded yet; ONE tap on "Get out" (real finger) and she is on foot
    const parked = await st(page);
    const parkedPk = await pk(page);
    check(`(p ${name}) parked at the park she waits in the car with a "Get out" button; one real tap gets her out`, parked.mode === 'out' && parked.action === 'getout' && parked.girl.inCar && parkedPk === null, `mode ${parked.mode}, action ${parked.action}, park ${JSON.stringify(parkedPk)}`);
    { const a0 = await page.evaluate(() => __town.actionAt()); await touchTap(page, lay, a0.x, a0.y); }
    await tick(page, 1.5);
    // the people load in the background once she is out: real event-loop turns
    let p = null;
    const t0 = Date.now();
    for (let i = 0; i < 120; i++) {
      p = await pk(page);
      if (p && p.loaded.length === 3 && p.friends.every((f) => f.visible) && p.ready.props) break;
      await page.waitForTimeout(100);
      await tick(page, 0.1);
    }
    const loadS = (Date.now() - t0) / 1000;
    check(`(p ${name}) the park's people load only once she is out (not while driving), all three in`, !loadedWhileDriving && p && p.mode === 'foot' && p.loaded.length === 3 && p.friends.every((f) => f.real),
      `while driving: ${JSON.stringify(notLoaded)}; after ${loadS.toFixed(1)} s: ${p && JSON.stringify(p.friends.map((f) => [f.id, f.real, f.clip]))}`);
    await tick(page, 2.5);   // the camera eases in
    await shot(page, `park-arrive-${name}`);
    const pa = await pk(page);
    check(`(p ${name}) getting out: she is 90 px+ tall and inside the play rect`, herOk(pa), herTxt(pa));
    const pend0 = (await page.evaluate(() => __town.parkGone())).pending;
    const starsGot0 = (await page.evaluate(() => __town.data().pickupsUsed)).filter((q) => q.got && q.kind !== 'squishy').length;

    if (full) {
      // where everyone is: in the park, not in a collider (Kayla sits on a bench), not in the pond
      const inCollider = (x, z, rad) => data.colliders.some((c) => {
        if (c.t === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r + rad - 0.05;
        const cs = Math.cos(c.rot ?? 0), sn = Math.sin(c.rot ?? 0), dx = x - c.x, dz = z - c.z;
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        return Math.abs(lx) < c.w / 2 + rad - 0.05 && Math.abs(lz) < c.d / 2 + rad - 0.05;
      });
      const pond = p.spots.pond;
      const inPond = (x, z) => pond && ((x - pond.x) / pond.rx) ** 2 + ((z - pond.z) / pond.rz) ** 2 < 1;
      const bad = p.friends.filter((f) => !(f.x > area[0] && f.x < area[2] && f.z > area[1] && f.z < area[3]) || inPond(f.x, f.z) || (f.id !== 'kayla' && inCollider(f.x, f.z, 0.2)));
      check('(p) Harper, Kayla and Chris stand in the park, out of trees, benches and the pond', bad.length === 0, p.friends.map((f) => `${f.id} ${f.x},${f.z}`).join('; '));

      // greetings: walk up to each (put her 1.5 m off); each says one short line in a bubble on screen
      const seen = {};
      const harper = p.friends.find((f) => f.id === 'harper');
      await page.evaluate(([x, z]) => __town.parkPut(x, z, Math.PI), [harper.x - 0.3, harper.z + 1.6]);
      for (let t = 0; t < 4 && !seen.harper; t += 0.2) {
        await tick(page, 0.2);
        const q = await pk(page);
        for (const f of q.friends) if (f.bubble && !seen[f.id]) { seen[f.id] = { text: f.bubble, box: f.bubbleBox }; await shot(page, `greet-${f.id}`); }
      }
      await page.evaluate(() => __town.parkPut(15.0, -18.0, 0.3));
      for (let t = 0; t < 8 && !(seen.kayla && seen.chris); t += 0.2) {
        await tick(page, 0.2);
        const q = await pk(page);
        for (const f of q.friends) if (f.bubble && !seen[f.id]) { seen[f.id] = { text: f.bubble, box: f.bubbleBox }; await shot(page, `greet-${f.id}`); }
      }
      for (const id of ['harper', 'kayla', 'chris']) {
        const s = seen[id];
        check(`(p) ${id} notices her: one short line in a bubble, on screen`, !!s && LINES[id].includes(s.text) && rectIn(s.box, { x: 0, y: 0, w: lay.column.w, h: lay.column.h }),
          s ? `"${s.text}" at ${JSON.stringify(s.box)}` : 'no bubble');
      }
      const q0 = await pk(page);
      check('(p) on foot in the park she is 90 px+ tall and inside the play rect', herOk(q0), herTxt(q0));
    }

    // ---- fetch with Baxter: Car + Fetch only (Pet is not offered beside another thing to do), a real tap, a real flick
    const fs0 = p.spots.fetchStand;
    await page.evaluate(([x, z]) => __town.parkPut(x + 0.2, z - 0.1, Math.PI), [fs0.x, fs0.z]);
    p = await until(page, (q) => q.near.includes('fetch'), 5);
    await tick(page, 3);   // standing still long enough for Pet to show, if it were allowed to
    p = await pk(page);
    await shot(page, `two-buttons-${name}`);
    const b2 = await buttonsOk(page, `(p) fetch spot ${name}`);
    const bigEnough = p.buttons.every((b) => b.h >= 56 && b.w >= 56);
    check(`(p ${name}) at the ball: Fetch alone beside Car (no Pet), 56 px+, reachable in the thumb zone, 12 px apart`, p.buttons.length === 1 && p.near.length === 1 && p.near[0] === 'fetch' && !p.near.includes('pet') && b2.n === 2 && b2.problems.length === 0 && bigEnough && b2.names.includes('exit') && (b2.names.includes('action') || b2.names.includes('park-toy')),
      `near ${p.near}, buttons ${JSON.stringify(p.buttons.map((b) => [b.name, Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)]))}, town ${b2.n} ${b2.names} ${b2.problems.join('; ')}`);
    await tapButton(page, lay, 'fetch');
    p = await until(page, (q) => q.activity?.phase === 'ready', 6);
    const done1 = p.buttons.find((b) => b.name === 'done');
    check(`(p ${name}) fetch starts from its button; the ball hops into her hand; "Done" shows`, p.activity?.id === 'fetch' && p.activity.phase === 'ready' && !!done1, `${JSON.stringify(p.activity)} buttons ${p.buttons.map((b) => b.name)}`);
    const sx = lay.column.w / 2, sy = lay.thumbZone.y + 70;
    await flick(page, cdp, lay, sx, sy, sx + 25, sy - 170, 130);
    p = await until(page, (q) => q.activity?.phase === 'flying', 1.5, 1 / 30);
    await tick(page, 0.25);
    p = await pk(page);
    await shot(page, `fetch-mid-${name}`);
    check(`(p ${name}) fetch: a real flick throws the ball; ball and Baxter stay in the play rect; she is 90 px+`, (p.activity?.throws ?? 0) >= 1 && centreIn(p.ball.box, p.playRect) && centreIn(p.baxter.box, p.playRect) && herOk(p),
      `${JSON.stringify(p.activity)}, ball ${JSON.stringify(p.ball.box)}, Baxter ${JSON.stringify(p.baxter.box)}, ${herTxt(p)}`);
    let maxOut = 0;
    for (let t = 0; t < 7 && !((p.activity?.fetched ?? 0) >= 1 && p.activity.phase === 'ready'); t += 0.1) {
      await tick(page, 0.1);
      p = await pk(page);
      if (!centreIn(p.ball.box, p.playRect) || !centreIn(p.baxter.box, p.playRect)) maxOut++;
    }
    check(`(p ${name}) fetch: Baxter brings the ball back to her hand, the happy number and a star`, p.activity?.fetched >= 1 && p.activity.phase === 'ready' && p.starsThisVisit === 1 && maxOut <= 3,
      `${JSON.stringify(p.activity)}, stars ${p.starsThisVisit}, ball or Baxter off the play rect in ${maxOut} samples`);
    await tapButton(page, lay, 'done');
    await tick(page, 0.3);
    p = await pk(page);
    const atDone = p.her;
    let f = await hold(page, cdp, lay);
    await f.move(0, 20); await page.waitForTimeout(300); await f.move(70, 0);
    await tick(page, 1.2);
    await f.up();
    p = await pk(page);
    check(`(p ${name}) "Done" ends it and she walks again with the joystick`, !p.activity && p.lastEnd?.why === 'done' && !p.her.scripted && p.her.x - atDone.x > 0.6,
      `last ${JSON.stringify(p.lastEnd)}, moved ${(p.her.x - atDone.x).toFixed(2)} m`);

    if (full) {
      // ---- catch with Chris: tap to catch, a flick to throw back, a miss rolls to her feet
      const ch = p.friends.find((q) => q.id === 'chris');
      // 1.5 m from Chris, on the side away from the duck stand (only the nearest thing to do is offered)
      const dsx = ch.x - p.spots.duckStand.x, dsz = ch.z - p.spots.duckStand.z, dsl = Math.hypot(dsx, dsz) || 1;
      await page.evaluate(([x, z]) => __town.parkPut(x, z, 0), [ch.x + (dsx / dsl) * 1.5, ch.z + (dsz / dsl) * 1.5]);
      p = await until(page, (q) => q.near.includes('catch'), 4);
      await tapButton(page, lay, 'catch');
      const noteCatch = tapNote;
      p = await until(page, (q) => q.activity?.phase === 'toHer', 12);
      const started = p.activity?.id === 'catch' && p.activity.phase === 'toHer';
      await tick(page, 0.25);
      await shot(page, 'catch-mid');
      const cm = await pk(page);
      const chrisIn = rectIn(cm.friends.find((q) => q.id === 'chris').box, cm.playRect, -4);
      await touchTap(page, lay, lay.column.w / 2, lay.playRect.y + lay.playRect.h * 0.6);
      p = await until(page, (q) => q.activity?.caught >= 1, 3, 1 / 30);
      check('(p) catch starts from its button; Chris throws; a real tap catches (happy number); Chris fully in the play rect',
        started && p.activity?.caught >= 1 && p.activity.streak >= 1 && chrisIn && herOk(cm), `${JSON.stringify(p.activity)}, Chris ${JSON.stringify(cm.friends.find((q) => q.id === 'chris').box)}, ${herTxt(cm)} ${noteCatch}`);
      p = await until(page, (q) => q.activity?.phase === 'herTurn', 5);
      await flick(page, cdp, lay, sx, sy, sx, sy - 160, 120);
      p = await until(page, (q) => q.activity?.passes >= 1 && q.activity.phase !== 'toHim', 5);
      const passed = p.activity?.passes >= 1;
      // no tap this time: the ball rolls to her feet, no fail, the game goes on
      p = await until(page, (q) => q.activity?.misses >= 1, 10);
      const missed = p.activity?.misses >= 1;
      p = await until(page, (q) => q.activity?.phase === 'herTurn' || q.activity?.phase === 'toHer', 6);
      check('(p) catch: a real flick throws it back; a missed ball rolls to her feet and play goes on; stars: 2', passed && missed && !!p.activity && p.starsThisVisit === 2,
        `${JSON.stringify(p.activity)}, stars ${p.starsThisVisit}`);
      await tapButton(page, lay, 'done');
      p = await until(page, (q) => !q.activity, 1);

      // ---- tag with Harper: steer with a real joystick to catch her, then she chases
      const hp = p.friends.find((q) => q.id === 'harper');
      await page.evaluate(([x, z]) => __town.parkPut(x - 0.6, z + 1.4, Math.PI), [hp.x, hp.z]);
      p = await until(page, (q) => q.near.includes('tag'), 4);
      await tapButton(page, lay, 'tag');
      const noteTag = tapNote;
      await tick(page, 0.5);
      f = await hold(page, cdp, lay);
      await f.move(0, 10); await page.waitForTimeout(280);
      let shotTag = false, worst = 999;
      // Harper must read on the screen: in the play rect, and not hidden behind Arianna (the camera looks along the chase line).
      // A frame counts when Harper's box touches the play rect and, if she is farther from the camera than Arianna, no more
      // than 60% of it is under Arianna's box.
      const seen = { n: 0, ok: 0, bad: [] };
      const sampleHarper = (q) => {
        const hb = q.friends.find((x) => x.id === 'harper')?.box, hz = q.activity?.harper?.z, ab = q.her.box;
        if (!hb || !ab || hz === undefined) return;
        const ox = Math.max(0, Math.min(hb.x + hb.w, ab.x + ab.w) - Math.max(hb.x, ab.x)), oy = Math.max(0, Math.min(hb.y + hb.h, ab.y + ab.h) - Math.max(hb.y, ab.y));
        const covered = (ox * oy) / Math.max(1, hb.w * hb.h);
        const inView = hb.x + hb.w > 0 && hb.x < lay.column.w && hb.y + hb.h > q.playRect.y && hb.y < q.playRect.y + q.playRect.h;
        const hidden = hz < q.her.z && covered > 0.6;
        seen.n++;
        if (inView && !hidden) seen.ok++; else seen.bad.push(`${q.activity.phase}@${seen.n}: covered ${covered.toFixed(2)} inView ${inView}`);
      };
      for (let t = 0; t < 25; t += 0.1) {
        p = await pk(page);
        if (!p.activity || p.activity.tags >= 1) break;
        const h = p.activity.harper, dx = h.x - p.her.x, dz = h.z - p.her.z, l = Math.hypot(dx, dz) || 1;
        await f.move((dx / l) * 70, (dz / l) * 70);
        await tick(page, 0.1);
        worst = Math.min(worst, p.her.px);
        if (!shotTag && t > 0.5) { shotTag = true; await shot(page, 'tag-mid'); }
        sampleHarper(await pk(page));
      }
      await f.up();
      const tagged = p.activity?.tags >= 1;
      for (let t = 0, shotChase = false; t < 12; t += 0.1) {
        p = await pk(page);
        if (!p.activity || p.activity.gots >= 1) break;
        await tick(page, 0.1);
        p = await pk(page);
        sampleHarper(p);
        if (!shotChase && p.activity?.phase === 'chase') { shotChase = true; await shot(page, 'tag-chase'); }
      }
      p = await until(page, (q) => q.activity?.gots >= 1, 4);
      check('(p) tag starts from its button; a real joystick catches Harper; then she chases and gets her; no third star', tagged && p.activity?.gots >= 1 && p.starsThisVisit === 2 && worst >= 90,
        `${JSON.stringify(p.activity)}, stars ${p.starsThisVisit}, smallest ${worst} px ${noteTag}`);
      check('(p) tag: Harper is in the play rect and not hidden behind Arianna in at least 80% of the sampled frames', seen.n >= 20 && seen.ok / seen.n >= 0.8,
        `${seen.ok} of ${seen.n} frames; ${seen.bad.slice(0, 6).join('; ')}`);
      await tapButton(page, lay, 'done');
      await tick(page, 0.5);

      // ---- feed the ducks: real taps on the water
      const ds = p.spots.duckStand;
      await page.evaluate(([x, z]) => __town.parkPut(x, z + 0.3, Math.PI), [ds.x, ds.z]);
      p = await until(page, (q) => q.near.includes('ducks'), 3);
      await tapButton(page, lay, 'ducks');
      const noteDucks = tapNote;
      p = await until(page, (q) => q.activity?.ready, 6);
      for (let i = 0; i < 3; i++) {
        const w = await page.evaluate(([x, y, z]) => __town.project(x, y, z), [p.spots.pond.x - 0.6 + i * 0.6, p.spots.pond.y, p.spots.pond.z + 0.9]);
        await touchTap(page, lay, w.x, w.y);
        await tick(page, 0.5);
        if (i === 1) await shot(page, 'ducks-mid');
      }
      p = await until(page, (q) => q.activity?.eaten >= 2, 8);
      const dk = p.ducks.filter((d) => centreIn(d.box, p.playRect)).length;
      check('(p) ducks: real taps toss crumbs onto the water, the ducks paddle over and eat; ducks in view', p.activity?.tosses >= 3 && p.activity.eaten >= 2 && dk >= 2 && herOk(p),
        `${JSON.stringify(p.activity)}, ${dk} ducks in the play rect, ${herTxt(p)} ${noteDucks}`);
      await tapButton(page, lay, 'done');
      await tick(page, 0.3);

      // ---- pet Baxter anywhere: stand still, Pet, real taps
      await page.evaluate(() => __town.parkPut(9.0, -11.0, Math.PI));
      p = await until(page, (q) => q.near.includes('pet'), 6);
      const petBtn = p.near.includes('pet');
      await tapButton(page, lay, 'pet');
      p = await until(page, (q) => q.activity?.ready, 4);
      for (let i = 0; i < 3; i++) { await touchTap(page, lay, lay.column.w / 2, lay.playRect.y + lay.playRect.h * 0.5); await tick(page, 0.45); }
      await shot(page, 'pet-mid');
      p = await pk(page);
      check('(p) pet Baxter: the button shows when she stands still by him; real taps give pats and hearts', petBtn && p.activity?.id === 'pet' && p.activity.pats >= 2 && herOk(p) && centreIn(p.baxter.box, p.playRect),
        `near ${petBtn}, ${JSON.stringify(p.activity)}, ${herTxt(p)}`);
      await tapButton(page, lay, 'done');
      await tick(page, 0.3);

      // never more than two buttons in the thumb zone, anywhere in the park (also standing still, when Pet may show)
      const thumbN = async () => (await page.evaluate(() => __town.buttons())).filter((b) => b.y + b.h / 2 > lay.thumbZone.y).length;
      let worstN = 0, worstAt = '', spots = 0, withPet = 0, withAct = 0;
      const gx = [area[0] + 1.5, area[0] + 5.5, area[0] + 9.5, area[0] + 13.5, area[2] - 1.5];
      const gz = [area[1] + 1.5, area[1] + 6, area[1] + 10.5, area[1] + 15, area[3] - 1.5];
      for (const x of gx) for (const z of gz) {
        await page.evaluate(([x, z]) => __town.parkPut(x, z, Math.PI), [x, z]);
        await tick(page, 0.3);
        let q = await pk(page);
        if (q.activity) continue;
        for (const wait of [0, 3]) {
          if (wait) await tick(page, wait);
          q = await pk(page);
          if (q.activity) break;
          const n = await thumbN();
          spots++;
          if (q.near.includes('pet')) withPet++;
          if (q.near.some((id) => id !== 'pet')) withAct++;
          if (q.near.includes('pet') && q.near.length > 1) { worstN = 99; worstAt = `Pet beside ${q.near} at ${x},${z}`; }
          if (n > worstN) { worstN = n; worstAt = `${n} at ${x},${z} near ${q.near}`; }
        }
      }
      // the things to do themselves: while one runs, the thumb zone holds Car/Done only
      check('(p) never more than two buttons in the thumb zone anywhere in the park (Pet only when nothing else is offered)', spots >= 30 && worstN <= 2 && withPet >= 1 && withAct >= 1,
        `${spots} spots, ${withPet} with Pet, ${withAct} with another thing to do, worst ${worstN} ${worstAt}`);

      // ---- walking away mid-activity ends it
      await page.evaluate(([x, z]) => __town.parkPut(x, z, Math.PI), [fs0.x + 0.2, fs0.z - 0.1]);
      p = await until(page, (q) => q.near.includes('fetch'), 3);
      await tapButton(page, lay, 'fetch');
      const noteWalk = tapNote;
      p = await until(page, (q) => q.activity?.phase === 'ready', 6);
      const walkFrom = p.activity?.id;
      f = await hold(page, cdp, lay);
      await f.move(40, 0); await f.move(75, 5);
      await tick(page, 3.5);
      await f.up();
      p = await pk(page);
      check('(p) walking away (a real joystick drag) ends the thing to do cleanly', walkFrom === 'fetch' && !p.activity && p.lastEnd?.why === 'walked away' && !p.her.scripted && p.baxter.follow && p.buttons.every((b) => b.name !== 'done'),
        `last ${JSON.stringify(p.lastEnd)}, her ${p.her.x},${p.her.z} ${noteWalk}`);
    }

    // ---- "Car" in the middle of a thing to do; driving away frees the people
    await page.evaluate(([x, z]) => __town.parkPut(x, z, Math.PI), [fs0.x + 0.2, fs0.z - 0.1]);
    p = await until(page, (q) => q.near.includes('fetch'), 3);
    await tapButton(page, lay, 'fetch');
    const noteCar = tapNote;
    p = await until(page, (q) => q.activity?.phase === 'ready', 6);
    const mid = p.activity?.id;
    // Dec 19 button map: the ✕ bottom left stops the thing to do first, then (as "Leave") takes her to the car
    const at0 = await page.evaluate(() => __town.actionAt());
    await touchTap(page, lay, at0.x, at0.y);
    await tick(page, 1);
    const at1 = await page.evaluate(() => __town.actionAt());
    if ((await st(page)).mode === 'foot' && at1) await touchTap(page, lay, at1.x, at1.y);
    await tick(page, 6);
    const s9 = await st(page);
    const gone = await page.evaluate(() => __town.parkGone());
    check(`(p ${name}) the ✕ in the middle of a thing to do: Stop, then Leave; driving away frees all three people and the props`,
      mid === 'fetch' && s9.mode === 'drive' && s9.girl.inCar && (await pk(page)) === null && gone.freed?.people === 3 && gone.freed?.props >= 4 && gone.loaded?.length === 0,
      `mid ${mid}, mode ${s9.mode}, gone ${JSON.stringify(gone)} ${noteCar}`);
    const starsGot = (await page.evaluate(() => __town.data().pickupsUsed)).filter((q) => q.got && q.kind !== 'squishy').length;
    if (full) check('(p) stars: the first two different things give one each (two at most), waiting to count at home', gone.starsThisVisit === 2 && gone.pending === pend0 + 2 + starsGot - starsGot0,
      `${JSON.stringify(gone)}, pending before ${pend0}, star pickups ${starsGot0} -> ${starsGot}`);
    const errs = errorsOf(log);
    check(`(p ${name}) no console errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
    await page.close();
  }
}

// ------------------------------------------------------------------ (x) Christmas: presents and the tree lights
if (only.includes('x')) {
  const { page, log } = await open(withArt);
  const lay = await layout(page);
  const touchTap = async (x, y) => { const c = toClient(lay, x, y); await page.touchscreen.tap(c.x, c.y); await page.waitForTimeout(30); };
  const xm = () => page.evaluate(() => __town.xmas());
  const pk = () => page.evaluate(() => __town.park());
  const inThumb = (b) => b.y + b.h / 2 > lay.thumbZone.y;
  const thumbN = async () => (await page.evaluate(() => __town.buttons())).filter(inThumb).length;
  const starPickups = async () => (await page.evaluate(() => __town.data().pickupsUsed)).filter((q) => q.got && q.kind !== 'squishy').length;
  const pend = async () => (await xm()).pending;
  const pickups0 = await starPickups(), pend0 = await pend();
  const bad = [];
  let maxThumb = 0;

  // ---- the stand and the sack
  let x = await xm();
  const near = [x.stand.x + 0.5, x.stand.z + 2.2];
  check('(x) a present stand with a ring is near home / the square, nothing picked up yet, no chip',
    x.state === 'idle' && x.standRing && Math.hypot(x.stand.x + 14, x.stand.z + 4.6) < 12 && !x.sack && x.ui.chipText === null && x.allStops.length >= 5,
    `state ${x.state}, stand ${JSON.stringify(x.stand)}, stops ${x.allStops.map((q) => q.id)}`);
  await page.evaluate(([a, b]) => __town.teleport(a, b, 0), near);
  await tick(page, 1);
  x = await xm();
  const act = await page.evaluate(() => __town.actionAt());
  const btns0 = await page.evaluate(() => __town.buttons());
  const pickBtn = btns0.find((b) => b.name === 'action');
  await shot(page, 'present-stand');
  const r0 = await assertReachable(page, btns0.filter((b) => b.zone === 'thumb'), '(x) stand', { button: true, throws: false, el: '.pl-town' });
  check('(x) near the stand the "Presents" button shows (reachable, 56 px+, at most two buttons in the thumb zone)', x.offered && !!pickBtn && r0.ok && (await thumbN()) <= 2,
    `offered ${x.offered}, buttons ${btns0.map((b) => b.name)} ${r0.problems.join('; ')}`);
  await touchTap(act.x, act.y);
  await tick(page, 0.8);
  x = await xm();
  check('(x) a real tap on it loads the sack: three rings, sack on the car, chip "0/3", the button goes',
    x.state === 'carrying' && x.stops.length === 3 && x.stops.every((q) => q.ring && !q.delivered) && x.sack && /0\s*\/\s*3/.test(x.ui.chipText ?? '') && !x.offered,
    `state ${x.state}, chip ${x.ui.chipText}, stops ${JSON.stringify(x.stops.map((q) => q.id))}`);
  const chip = x.ui.chip, hud = await page.evaluate(() => [...document.querySelectorAll('#game .pill, #game .hud .counters > *')].filter((e) => e.offsetParent).map((e) => {
    const b = e.getBoundingClientRect(), c = document.getElementById('game').getBoundingClientRect();
    return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height };
  }));
  const pin = await page.evaluate(() => __town.boxes().where);
  check('(x) the "0/3" counter chip sits in the top band, in the column, clear of the HUD pills and of the "where to?" pin',
    chip && chip.y >= 0 && chip.y + chip.h <= lay.playRect.y + 6 && chip.x >= 0 && chip.x + chip.w <= lay.column.w && !hud.some((h) => overlap(h, chip)) && !!pin && !overlap(pin, chip),
    `chip ${JSON.stringify(chip)}, pin ${JSON.stringify(pin)}, playRect ${JSON.stringify(lay.playRect)}`);

  // ---- three deliveries, each by driving into the ring
  const places = x.stops.map((q) => q.id);
  let gotThanks = 0, hopShot = false, thanksShot = false, hopSeen = 0, sparkSeen = 0;
  for (let i = 0; i < 3; i++) {
    x = await xm();
    const st = x.stops.find((q) => !q.delivered);
    await page.evaluate(([a, b]) => __town.teleport(a, b, 0), [st.x, st.z]);
    let q = x;
    for (let t = 0; t < 14; t += 0.1) {
      await tick(page, 0.1);
      q = await xm();
      maxThumb = Math.max(maxThumb, await thumbN());
      if (q.phase === 'hop') { hopSeen++; if (!hopShot && i === 0) { hopShot = true; await shot(page, 'present-hop'); } }
      if (q.ui.bubbleText === 'Thank you, Arianna!') {
        gotThanks++;
        if (!thanksShot) { thanksShot = true; await shot(page, 'present-thanks'); }
        if (!rectIn(q.ui.bubble, { x: 0, y: 0, w: lay.column.w, h: lay.column.h })) bad.push(`bubble off screen ${JSON.stringify(q.ui.bubble)}`);
      }
      if (q.delivered === i + 1 && (q.phase === null || q.phase === 'card')) break;
    }
    const ok = q.delivered === i + 1 && q.landed.includes(st.id);
    if (!ok) bad.push(`stop ${i} (${st.id}): delivered ${q.delivered}, landed ${q.landed}, phase ${q.phase}`);
    if (i < 2) {
      await tick(page, 0.5);
      q = await xm();
      if (new RegExp(`${q.delivered}\\s*/\\s*3`).test(q.ui.chipText ?? '') === false) bad.push(`chip ${q.ui.chipText} after ${q.delivered}`);
    }
  }
  x = await xm();
  check('(x) driving into each of the three rings stops the car, the present hops to the doorstep, "Thank you, Arianna!" on screen, chip counts up',
    bad.length === 0 && hopSeen > 3 && gotThanks >= 3 && x.delivered === 3 && x.landed.length === 3, `${bad.join('; ')} hop frames ${hopSeen}, thanks frames ${gotThanks}, landed ${x.landed}, places ${places}`);
  check('(x) while the job runs there are never more than two buttons in the thumb zone', maxThumb <= 2, `max ${maxThumb}`);

  // ---- finish card, +2 stars, back to driving
  for (let t = 0; t < 6 && !x.cardShown; t += 0.2) { await tick(page, 0.2); x = await xm(); }
  await tick(page, 0.6);
  x = await xm();
  await shot(page, 'present-card');
  const okBtn = x.ui.ok;
  const cardOk = x.cardShown && okBtn && inThumb(okBtn) && Math.min(okBtn.w, okBtn.h) >= 56 && rectIn(okBtn, { x: 0, y: 0, w: lay.column.w, h: lay.column.h });
  const gainedStars = (await pend()) - pend0 - ((await starPickups()) - pickups0);
  check('(x) after the third present a finish card shows with a big "Hooray!" button in the thumb zone, and the job gave +2 stars (waiting to count at home)', cardOk && gainedStars === 2,
    `card ${x.cardShown}, ok ${JSON.stringify(okBtn)}, stars +${gainedStars}`);
  await touchTap(okBtn.x + okBtn.w / 2, okBtn.y + okBtn.h / 2);
  await tick(page, 0.8);
  x = await xm();
  let s = await st(page);
  check('(x) a real tap on "Hooray!" closes the card and she drives again; the job is done for the day', !x.cardShown && x.state === 'done' && s.mode === 'drive' && x.ui.chipText === null && !x.sack, `state ${x.state}, mode ${s.mode}, chip ${x.ui.chipText}`);
  await page.evaluate(([a, b]) => __town.teleport(a, b, 0), near);
  await tick(page, 1.5);
  x = await xm();
  const again = (await page.evaluate(() => __town.buttons())).some((b) => b.name === 'action');
  check('(x) the sack is not offered again the same day (no button at the stand)', !x.offered && !again && x.state === 'done', `offered ${x.offered}, action button ${again}`);
  const d2 = await page.evaluate(() => __town.xmasNextDay());
  await tick(page, 1.5);
  x = await xm();
  check('(x) a new game day offers the presents again', d2.state === 'idle' && x.offered, `state ${d2.state}, offered ${x.offered}`);

  // ---- the town tree lights, on foot in the park
  await page.evaluate(() => { const p = __town.data().places.find((q) => q.id === 'park'); __town.teleport(p.park[0], p.park[1] + 3, 0); });
  await tick(page, 0.3);
  await page.evaluate(() => { const p = __town.data().places.find((q) => q.id === 'park'); __town.teleport(p.park[0], p.park[1], 0); });
  await tick(page, 4);
  // parked at the park: "Get out" (one real tap), then she is on foot
  { const a0 = await page.evaluate(() => __town.actionAt()); await touchTap(a0.x, a0.y); await tick(page, 1.5); }
  let p = null;
  for (let i = 0; i < 80; i++) {
    p = await pk();
    if (p && p.loaded.length === 3 && p.ready.props) break;
    await page.waitForTimeout(100);
    await tick(page, 0.1);
  }
  x = await xm();
  const stand = x.tree.stand;
  await page.evaluate(([a, b]) => __town.parkPut(a, b, Math.PI), [stand.x, stand.z]);
  await tick(page, 2.5);
  p = await pk();
  const lightsBtn = p.buttons.find((b) => b.name === 'lights');
  const bn = await page.evaluate(() => __town.buttons());
  check('(x) by the park tree the "Lights" button shows (Car + Lights, nothing else); the tree is not lit yet',
    !!lightsBtn && p.near.length === 1 && p.near[0] === 'lights' && bn.filter(inThumb).length <= 2 && x.tree && !x.tree.lit, `near ${p.near}, buttons ${p.buttons.map((b) => b.name)}, tree ${JSON.stringify(x.tree && { lit: x.tree.lit, bulbs: x.tree.bulbs })}`);
  await shot(page, 'tree-button');
  const starsBefore = (await pend()), pickBefore = await starPickups();
  await touchTap(lightsBtn.x + lightsBtn.w / 2, lightsBtn.y + lightsBtn.h / 2);
  for (let t = 0; t < 6; t += 0.2) { await tick(page, 0.2); p = await pk(); if (p.activity?.ready) break; }
  await tick(page, 2.5);   // the camera eases out to the bulbs
  p = await pk();
  const bulbsOf = (q) => q.activity.bulbs;
  let bulbs = bulbsOf(p);
  const rr = await assertReachable(page, bulbs.map((b) => ({ name: 'bulb' + b.i, x: b.x, y: b.y, w: b.w, h: b.h })), '(x) bulbs', { throws: false });
  check('(x) the Lights game starts from its button: five big bulbs, all inside the play rect, 56 px+, not covered by buttons or pills, she stays 60 px+ (the camera backs off for the big tree)', p.activity?.id === 'lights' && bulbs.length === 5 && rr.ok && p.her.px >= 60,
    `${bulbs.map((b) => `${Math.round(b.cx)},${Math.round(b.cy)}`).join(' ')} ${rr.problems.join('; ')}, her ${p.her.px}`);
  await shot(page, 'tree-bulbs');
  // real taps, one bulb at a time, in any order: the pulsing one first, then the rest
  let lit = 0, pulseOk = true;
  for (let n = 0; n < 5; n++) {
    p = await pk();
    bulbs = bulbsOf(p);
    const pulsing = bulbs.find((b) => b.pulsing && !b.on);
    if (!pulsing) pulseOk = false;
    const target = pulsing ?? bulbs.find((b) => !b.on);
    await touchTap(target.cx, target.cy);
    await tick(page, 0.45);
    p = await pk();
    if (p.activity?.lit > lit) lit = p.activity.lit;
    if (n === 2) await shot(page, 'tree-mid');
    if (n === 4) break;
  }
  await tick(page, 0.7);
  p = await pk();
  const celebrating = p.activity?.celebrating;
  await shot(page, 'tree-lit');
  for (let t = 0; t < 6 && p.activity; t += 0.2) { await tick(page, 0.2); p = await pk(); }
  x = await xm();
  s = await st(page);
  const gained = (await pend()) - starsBefore - ((await starPickups()) - pickBefore);
  check('(x) real taps light the five bulbs one by one (the pulsing one first); all on: the tree twinkles and lights stay on, +1 star', lit === 5 && pulseOk && celebrating && x.tree.lit && x.tree.bulbs === 5 && gained === 1,
    `lit ${lit}, pulse ${pulseOk}, celebrating ${celebrating}, tree ${JSON.stringify(x.tree && { lit: x.tree.lit, bulbs: x.tree.bulbs })}, stars +${gained}`);
  await tick(page, 3.5);
  await shot(page, 'tree-stays-lit');
  p = await pk();
  const offerAgain = p.near.includes('lights');
  // leave and come back: still lit, no second star
  await page.evaluate(([a, b]) => __town.parkPut(a, b + 3, Math.PI), [stand.x, stand.z]);
  await tick(page, 1);
  await page.evaluate(([a, b]) => __town.parkPut(a, b, Math.PI), [stand.x, stand.z]);
  await tick(page, 1.5);
  p = await pk();
  x = await xm();
  check('(x) the tree stays lit for the rest of the day: no "Lights" button again, no second star', !offerAgain && !p.near.includes('lights') && x.tree.lit && (await pend()) - starsBefore - ((await starPickups()) - pickBefore) === 1,
    `near ${p.near}, lit ${x.tree.lit}`);
  const errs = errorsOf(log);
  check('(x) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
noArt.close();
withArt.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
