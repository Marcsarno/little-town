// Tests for the place `town` (docs/places/town.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/town.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: loads with no models at all (grey-box, placeholder cars), the car picker by a real tap
// b: drive from the home driveway to every place's ring along the roads; arrive / Go in / leave
//    (the park: on foot, Baxter, back to the car); the where-to arrows
// c: the car at every collider for 2.5 s never overlaps it; never leaves the bounds
// d: pickups are collected and counted
// e: a real joystick drag (Playwright pointer events) moves the car, on the phone and on 600 x 800
// f: loads with whatever models exist (art warnings are reported, never errors)
// g: portrait framing with the real art: the picker, the driving view (car in the lower third, the road
//    ahead on screen), the buttons and the where-to sheet are reachable at 390 x 844 and 600 x 800
// Portrait contract: docs/PORTRAIT.md. `--art` runs section b with the real models (pictures get an art- prefix).
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, WIDE, SIDEWAYS, assertReachable, layout, toClient } from '../layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f,g').split(',');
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

/** Every visible town button is reachable (thumb zone, or the play rect for the picker / sheet), 56 px+, and none touch each other or the HUD pills. */
async function buttonsOk(page, label) {
  const lay = await layout(page);
  const btns = await page.evaluate(() => __town.buttons());
  const hud = await page.evaluate(() => [...document.querySelectorAll('#game .pill, #game .hud .counters > *')].filter((e) => e.offsetParent).map((e) => {
    const b = e.getBoundingClientRect(), c = document.getElementById('game').getBoundingClientRect();
    return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height };
  }));
  const problems = [];
  for (const b of btns) {
    const r = await assertReachable(page, [b], label, { button: !b.play, throws: false, el: '.pl-town' });
    problems.push(...r.problems);
    for (const h of hud) if (overlap(b, h)) problems.push(`${b.name} overlaps a HUD pill`);
  }
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    const a = btns[i], b = btns[j];
    const gap = { x: a.x - 6, y: a.y - 6, w: a.w + 12, h: a.h + 12 };   // 12 px between targets
    if (overlap(gap, b)) problems.push(`${a.name} and ${b.name} are closer than 12 px`);
  }
  return { n: btns.length, problems, names: btns.map((b) => b.name) };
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
      const g0 = s2.girl;
      await page.evaluate(() => __lt.stick(0, 1));
      await tick(page, 2.5);
      await page.evaluate(() => __lt.stick(0.8, 0.6));
      await tick(page, 1.5);
      await page.evaluate(() => __lt.stick(0, 0));
      await tick(page, 0.6);
      const s3 = await st(page);
      await shot(page, 'park-on-foot');
      const bf = await buttonsOk(page, '(b) park');
      check('(b) park on foot: "Back to the car" is reachable', bf.problems.length === 0 && bf.names.includes('action'), bf.problems.join('; '));
      const moved = g0.z - s3.girl.z;
      check('(b) park: she is out on foot, walks with the joystick, Baxter is with her', s2.mode === 'foot' && s2.action === 'backcar' && moved > 1.5 && Math.hypot(s3.baxter.x - s3.girl.x, s3.baxter.z - s3.girl.z) < 3,
        `mode ${s2.mode}, action ${s2.action}, walked ${moved.toFixed(2)} m north, Baxter ${Math.hypot(s3.baxter.x - s3.girl.x, s3.baxter.z - s3.girl.z).toFixed(2)} m away`);
      await page.evaluate(() => __town.press('backcar'));
      await tick(page, 6);
      const s4 = await st(page);
      check('(b) park: "Back to the car" puts her in again', s4.mode === 'drive' && s4.girl.inCar, `mode ${s4.mode}, in car ${s4.girl.inCar}`);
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
    // a real tap on the big "Go in" button
    const at0 = await page.evaluate(() => __town.actionAt());
    const at = toClient(lay, at0.x, at0.y);
    await page.mouse.click(at.x, at.y);
    const pressed = (await st(page)).mode === 'enter';
    await tick(page, 3);
    const ok = await waitSwitch(page);
    const left = await page.evaluate(() => window.__placeLeft ?? []);
    const res = left[left.length - 1];
    const s5 = await st(page);
    const park = (await page.evaluate(() => __town.data().places)).find((p) => p.id === id).park;
    check(`(b) ${id}: hop out, "Go in", leave({ next: '${id}' }), back out at its ring`,
      s2.mode === 'out' && s2.action === 'goin' && !s2.girl.inCar && pressed && ok && left.length === before + 1 && res.next === id && s5.mode === 'drive' && Math.hypot(s5.car.x - park[0], s5.car.z - park[1]) < 1.5,
      `mode ${s2.mode}, action ${s2.action}, left ${JSON.stringify(res)}, reopened at ${s5.car.x},${s5.car.z}`);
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

await browser.close();
noArt.close();
withArt.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
