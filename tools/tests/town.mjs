// Tests for the place `town` (docs/places/town.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/town.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: loads with no models at all (grey-box, placeholder cars), the car picker by a real tap
// b: drive from the home driveway to every place's ring along the roads; arrive / Go in / leave
//    (the park: on foot, Baxter, back to the car); the where-to arrows
// c: the car at every collider for 2.5 s never overlaps it; never leaves the bounds
// d: pickups are collected and counted
// e: a real joystick drag (Playwright pointer events) moves the car; the same on an upright phone
// f: loads with whatever models exist (art warnings are reported, never errors)
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f').split(',');
const dist = opt('--dist', null);
const shots = opt('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });
const TOL = 0.02;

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
  const file = `${shots}/${String(++shotN).padStart(2, '0')}-${name}.png`;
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
  const { page, log } = await open(noArt, { pick: null, size: { scale: 2 }, query: '&scale=2' });
  const s0 = await st(page);
  await shot(page, 'car-picker');
  const card = await page.evaluate(() => __town.cardAt('dumpling'));
  await page.mouse.click(card.x, card.y);
  await tick(page, 0.3);
  const s1 = await st(page);
  check('(a) grey-box town and placeholder cars load with no models', s0.town === 'greybox' && s0.models.car_jeep === 'placeholder' && s0.picker === true && s0.girl.inCar,
    `town ${s0.town}, picker ${s0.picker}, models ${JSON.stringify(s0.models)}`);
  check('(a) car picker: a real tap on a picture picks that car and starts the drive', s1.car.id === 'dumpling' && !s1.picker && s1.mode === 'drive' && s1.driving, `car ${s1.car.id}, mode ${s1.mode}`);
  await page.evaluate(() => __town.pickCar('jeep'));
  await tick(page, 0.5);
  await shot(page, 'start-home-driveway');
  const errs = errorsOf(log);
  check('(a) no console errors (no models)', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (b) every place
if (only.includes('b')) {
  const { page, log } = await open(noArt, { size: { scale: 2 }, query: '&scale=2' });
  const order = ['tennis', 'park', 'dojo', 'squishy_shop', 'school', 'home'];
  // the where-to arrows
  await page.evaluate(() => __town.where('tennis'));
  await tick(page, 0.3);
  const w = await st(page);
  check('(b) where-to: tapping a place lays arrows on the road', w.guide === 'tennis' && w.arrows > 10, `guide ${w.guide}, arrows ${w.arrows}`);
  await shot(page, 'where-to-arrows');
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
    // a real tap on the big "Go in" button
    const at = await page.evaluate(() => __town.actionAt());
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

// ------------------------------------------------------------------ (e) a real joystick, landscape and upright
if (only.includes('e')) {
  for (const upright of [false, true]) {
    const size = upright ? { width: 390, height: 844, scale: 2 } : { scale: 2 };
    const { page } = await open(noArt, { size, query: '&scale=2' });
    const rot = (await st(page)).rotated;
    const res = [];
    // game px -> client px (an upright phone shows the game turned 90 degrees)
    const client = (gx, gy) => (upright ? { x: 390 - gy, y: gx } : { x: gx, y: gy });
    for (const [name, dx, dy, want] of [['up = north', 0, -80, [0, -1]], ['right = east', 80, 0, [1, 0]]]) {
      await page.evaluate(() => { __town.forceDrive(); __town.teleport(-40, 0, Math.PI); __town.forceDrive(); });
      const a = await st(page);
      const p0 = client(160, 260), p1 = client(160 + dx, 260 + dy);
      await page.mouse.move(p0.x, p0.y);
      await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(p0.x + ((p1.x - p0.x) * k) / 6, p0.y + ((p1.y - p0.y) * k) / 6);
      await tick(page, 1.6);
      if (name === 'up = north' && upright) await shot(page, 'upright-phone-driving');
      await page.mouse.up();
      const b = await st(page);
      const mx = b.car.x - a.car.x, mz = b.car.z - a.car.z;
      res.push({ name, mx: +mx.toFixed(2), mz: +mz.toFixed(2), ok: mx * want[0] + mz * want[1] > 1.2 });
    }
    check(`(e) a real joystick drag drives the car the way it points (${upright ? 'upright phone' : 'landscape'})`, res.every((r) => r.ok) && rot === upright, JSON.stringify(res));
    await page.close();
  }
}

// ------------------------------------------------------------------ (f) whatever models exist
if (only.includes('f')) {
  const { page, log } = await open(withArt, { size: { scale: 2 }, query: '&scale=2' });
  const s = await st(page);
  const warns = await page.evaluate(() => __town.warnings());
  await tick(page, 1);
  await shot(page, 'with-art');
  const errs = errorsOf(log);
  check('(f) loads with the models that exist, no errors', s.scene === 'town' && errs.length === 0,
    `town ${s.town}, models ${JSON.stringify(s.models)}, ${warns.length} [art] warnings${warns.length ? ': ' + warns.slice(0, 4).join(' | ') : ''}${errs.length ? ' ERR ' + errs.slice(0, 3).join(' | ') : ''}`);
  await page.close();
}

await browser.close();
noArt.close();
withArt.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
