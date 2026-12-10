// Logic tests through window.__lt, in headless Chromium. Exit code 1 on any failure.
//   npm run build && node tools/test.mjs [--url http://localhost:5190/] [--dist <dir>] [--only a,b,...] [--no-art]
// --dist serves another build folder than dist/ (helpers build to their own folder).
// Without --url it serves dist/ itself (models from public/models, so new art is picked up);
// --no-art hides every model so the built-in placeholders and the grey-box house are tested.
import { launch, openGame, realErrors, serveDist } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f,g').split(',');
const R = 0.25;            // walker radius
const TOL = 0.02;          // allowed overlap (m)

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};

// independent copy of the collision geometry (so the test does not trust the game's own code)
function dist(c, x, z) {
  if (c.t === 'circle') return Math.hypot(x - c.x, z - c.z) - c.r;
  const rot = c.rot || 0, cs = Math.cos(rot), sn = Math.sin(rot);
  const dx = x - c.x, dz = z - c.z;
  const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
  const ox = Math.abs(lx) - c.w / 2, oz = Math.abs(lz) - c.d / 2;
  return Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) + Math.min(Math.max(ox, oz), 0);
}
const worstOverlap = (cols, x, z) => cols.reduce((w, c) => Math.max(w, R - dist(c, x, z)), 0);

const srv = opt('--url', null) ? null : await serveDist({ art: !args.includes('--no-art'), dir: opt('--dist', null) });
const base = opt('--url', null) ?? srv.url;
const browser = await launch();

async function fresh(query = 'nosave=1', size = {}) {
  const g = await openGame(browser, base, { query, ...size });
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.5, false); });
  return g;
}
const st = (page) => page.evaluate(() => __lt.state());
const tick = (page, s, draw = false) => page.evaluate(([s, draw]) => {
  for (let t = 0; t < s - 1e-9; t += 1 / 60) __lt.tick(1 / 60, draw);
}, [s, draw]);

/** Tick until a scene switch is over (loading needs real event-loop turns, so yield between ticks). */
async function waitSwitch(page) {
  const done = await page.evaluate(async () => {
    for (let i = 0; i < 600 && __lt.state().switching; i++) {
      __lt.tick(1 / 30, false);
      await new Promise((r) => setTimeout(r, 5));
    }
    for (let i = 0; i < 30; i++) __lt.tick(1 / 60, false);
    return !__lt.state().switching;
  });
  if (!done) throw new Error('scene switch did not finish');
}

/** Find today's elf (stand next to him, press the button) and say good night. Returns the elf spot. */
async function playDay(page) {
  const s0 = await st(page);
  const e = s0.elf;
  await page.evaluate(([x, z]) => __lt.teleport(x, z), [e.x, e.z]);   // lands on the closest free floor
  await tick(page, 0.2);
  const s1 = await st(page);
  const pressed = await page.evaluate(() => __lt.press('found'));
  await tick(page, 2);
  const s2 = await st(page);
  const bed = await page.evaluate(() => __lt.house().spawns.bed);
  await page.evaluate(([x, z]) => __lt.teleport(x, z), [bed[0], bed[2]]);
  await tick(page, 0.2);
  const night = await page.evaluate(() => __lt.press('goodnight'));
  await waitSwitch(page);
  const s3 = await st(page);
  return { spot: e.spot, actionNear: s1.action, pressed, found: s2.elf.found, starsBefore: s0.stars, starsAfter: s2.stars, note: s2.note, night, dayBefore: s0.day, dayAfter: s3.day, s3 };
}

// ------------------------------------------------------------------ (a) walls
if (only.includes('a')) {
  const { page } = await fresh();
  const house = await page.evaluate(() => __lt.house());
  const cols = house.colliders;
  const starts = [];
  cols.forEach((c, i) => {
    const dirs = c.t === 'circle'
      ? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => [x, z, c.r])
      : [[1, 0, c.w / 2], [-1, 0, c.w / 2], [0, 1, c.d / 2], [0, -1, c.d / 2]].map(([lx, lz, h]) => {
        const rot = c.rot || 0, cs = Math.cos(rot), sn = Math.sin(rot);
        return [lx * cs + lz * sn, -lx * sn + lz * cs, h];
      });
    for (const [nx, nz, h] of dirs) starts.push({ i, x: c.x + nx * (h + 0.9), z: c.z + nz * (h + 0.9), tx: c.x, tz: c.z });
  });
  let runs = 0, worst = 0, worstAt = null;
  for (const s of starts) {
    const traj = await page.evaluate(({ x, z, tx, tz }) => {
      const p = __lt.teleport(x, z);
      if (Math.hypot(p.x - x, p.z - z) > 0.05) return null;          // start point not free: skip
      const dx = tx - p.x, dz = tz - p.z, len = Math.hypot(dx, dz) || 1;
      __lt.stick(dx / len, -dz / len);                                  // full push = run
      const out = [];
      const pos = __lt.scene.player.pos;
      for (let k = 0; k < 300; k++) { __lt.tick(1 / 60, false); out.push(pos.x, pos.z); }
      __lt.stick(0, 0);
      return out;
    }, s);
    if (!traj) continue;
    runs++;
    for (let k = 0; k < traj.length; k += 2) {
      const w = worstOverlap(cols, traj[k], traj[k + 1]);
      if (w > worst) { worst = w; worstAt = { collider: s.i, x: traj[k], z: traj[k + 1] }; }
    }
  }
  check('(a) 5 s runs at every collider never pass through', runs > cols.length && worst <= TOL,
    `${runs} runs at ${cols.length} colliders, deepest overlap ${worst.toFixed(4)} m${worst > TOL ? ' at ' + JSON.stringify(worstAt) : ''}`);
  await page.close();
}

// ------------------------------------------------------------------ (b) elf days 1..14
if (only.includes('b')) {
  const { page } = await fresh();
  const spots = [];
  let ok = true, why = '';
  for (let d = 1; d <= 14; d++) {
    const r = await playDay(page);
    spots.push(r.spot);
    if (r.dayBefore !== d) { ok = false; why = `day ${d}: game is on day ${r.dayBefore}`; break; }
    if (r.actionNear !== 'found' || !r.pressed || !r.found || r.starsAfter !== r.starsBefore + 1 || !r.note) {
      ok = false; why = `day ${d} (${r.spot}): button ${r.actionNear}, pressed ${r.pressed}, found ${r.found}, stars ${r.starsBefore}->${r.starsAfter}, note ${r.note}`; break;
    }
    if (!r.night || r.dayAfter !== d + 1) { ok = false; why = `day ${d}: good night ${r.night}, next day ${r.dayAfter}`; break; }
  }
  const distinct = new Set(spots).size;
  check('(b) elf found on days 1..14, a different spot every day', ok && distinct === 14, why || `spots: ${spots.join(', ')}`);
  await page.close();
}

// ------------------------------------------------------------------ (c) squishies
if (only.includes('c')) {
  const { page } = await fresh();
  let ok = true, why = '', got = 0;
  for (let d = 0; d < 3 && ok; d++) {
    const s0 = await st(page);
    if (s0.squishiesLeft.length !== 3) { ok = false; why = `day ${s0.day}: ${s0.squishiesLeft.length} squishies`; break; }
    // standing 1.5 m away does not collect
    const q0 = s0.squishiesLeft[0];
    await page.evaluate(([x, z]) => __lt.teleport(x, z), [q0.x + 1.5, q0.z]);
    await tick(page, 0.3);
    if ((await st(page)).squishies !== s0.squishies) { ok = false; why = 'collected from 1.5 m away'; break; }
    for (const q of s0.squishiesLeft) {
      await page.evaluate(([x, z]) => __lt.teleport(x, z), [q.x, q.z]);
      await tick(page, 0.6);
    }
    const s1 = await st(page);
    got += s1.squishies - s0.squishies;
    if (s1.squishies !== s0.squishies + 3 || s1.squishiesLeft.length) { ok = false; why = `day ${s0.day}: count ${s0.squishies}->${s1.squishies}, left ${JSON.stringify(s1.squishiesLeft)}`; break; }
    const r = await playDay(page);
    if (r.dayAfter !== s0.day + 1) { ok = false; why = `day ${s0.day}: bedtime did not start the next day (${JSON.stringify(r)})`; }
  }
  check('(c) squishies are collected (by walking into them) and counted', ok, why || `${got} collected over 3 days`);
  await page.close();
}

// ------------------------------------------------------------------ (d) bedtime + save
if (only.includes('d')) {
  const { page } = await fresh('');   // saving on; every page has its own empty storage
  const s0 = await st(page);
  const q = s0.squishiesLeft[0];
  await page.evaluate(([x, z]) => __lt.teleport(x, z), [q.x, q.z]);
  await tick(page, 0.6);
  const r = await playDay(page);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('little-town-save-v1')));
  await page.reload();
  await page.waitForFunction(() => window.__lt);
  await page.evaluate(() => __lt.ready);
  const s1 = await st(page);
  const ok = s0.day === 1 && r.dayAfter === 2 && saved?.day === 2 && s1.day === 2 && s1.stars === 1 && s1.squishies === 1 && !s1.elf.found;
  check('(d) good night advances the day and the save survives a reload', ok,
    `day ${s0.day} -> ${r.dayAfter}, saved ${JSON.stringify(saved)}, after reload day ${s1.day} stars ${s1.stars} squishies ${s1.squishies}`);
  await page.close();
}

// ------------------------------------------------------------------ (e) Baxter keeps up
if (only.includes('e')) {
  const { page } = await fresh();
  const r = await page.evaluate(() => {
    const h = __lt.scene;
    const rooms = __lt.house().rooms;
    const start = __lt.state();
    // the room centre farthest from where she wakes up
    const far = rooms.map((r) => ({ x: (r.rect[0] + r.rect[2]) / 2, z: (r.rect[1] + r.rect[3]) / 2 }))
      .sort((a, b) => Math.hypot(b.x - start.player.x, b.z - start.player.z) - Math.hypot(a.x - start.player.x, a.z - start.player.z))[0];
    // let Baxter settle next to her first
    for (let i = 0; i < 300; i++) __lt.tick(1 / 60, false);
    const path = h.world.path({ x: h.player.pos.x, z: h.player.pos.z }, far);
    let travelled = 0, maxGap = 0, t = 0;
    let last = { x: h.player.pos.x, z: h.player.pos.z };
    for (const wp of path) {
      for (let k = 0; k < 600; k++) {
        const p = h.player.pos, dx = wp.x - p.x, dz = wp.z - p.z, len = Math.hypot(dx, dz);
        if (len < 0.2) break;
        __lt.stick(dx / len, -dz / len);
        __lt.tick(1 / 60, false);
        t += 1 / 60;
        travelled += Math.hypot(p.x - last.x, p.z - last.z);
        last = { x: p.x, z: p.z };
        maxGap = Math.max(maxGap, Math.hypot(p.x - h.baxter.pos.x, p.z - h.baxter.pos.z));
      }
    }
    __lt.stick(0, 0);
    for (let i = 0; i < 180; i++) __lt.tick(1 / 60, false);
    const s = __lt.state();
    return { travelled, t, maxGap, end: Math.hypot(s.player.x - s.baxter.x, s.player.z - s.baxter.z), room: s.room, from: start.room };
  });
  check('(e) Baxter ends within 2.5 m after she runs across the house', r.travelled > 8 && r.end < 2.5,
    `ran ${r.travelled.toFixed(1)} m in ${r.t.toFixed(1)} s (${r.from} -> ${r.room}), widest gap ${r.maxGap.toFixed(2)} m, end gap ${r.end.toFixed(2)} m`);
  await page.close();
}

// ------------------------------------------------------------------ (f) no console errors
if (only.includes('f')) {
  const { page, log } = await openGame(browser, base, { query: 'nosave=1' });
  await page.evaluate(() => __lt.setManual(true));
  // the real Play button, a real thumb on the joystick, a real tap on a pokeable thing
  await page.locator('.play').dispatchEvent('pointerdown');
  const vp = page.viewportSize();
  await page.mouse.move(vp.width * 0.2, vp.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(vp.width * 0.2 + 40, vp.height * 0.6 - 30, { steps: 4 });
  await tick(page, 3, true);
  await page.mouse.up();
  await page.mouse.click(vp.width * 0.75, vp.height * 0.55);
  await tick(page, 1, true);
  const s0 = await st(page);
  // wander for a while, pick up a squishy, find the elf, sleep
  await page.evaluate(() => __lt.stick(-1, 0.4));
  await tick(page, 4, true);
  await page.evaluate(() => __lt.stick(0, 0));
  const q = s0.squishiesLeft[0];
  await page.evaluate(([x, z]) => __lt.teleport(x, z), [q.x, q.z]);
  await tick(page, 1, true);
  await page.evaluate(() => __lt.stick(0.6, -0.2));
  await tick(page, 3, true);
  await page.evaluate(() => __lt.stick(0, 0));
  await tick(page, 2, true);
  const r = await playDay(page);
  await tick(page, 4, true);
  // SwiftShader prints "GPU stall due to ReadPixels" driver notices for screenshots: not the game's
  const driver = (e) => /GL Driver Message/.test(e);
  // "[art]" warnings are the game reporting a model that does not match docs/CONTRACTS.md
  const art = (e) => e.includes('[art]');
  const errs = realErrors(log).filter((e) => !driver(e) && !art(e));
  check('(f) no console errors or warnings in a 20 s session', errs.length === 0 && r.dayAfter === 2,
    errs.length ? errs.slice(0, 5).join(' | ') : `clean (ignored: ${log.missing.length} missing-model 404s, ${log.errors.filter(driver).length} SwiftShader driver notices); day ${r.dayAfter}`);
  const artWarnings = [...new Set(log.errors.filter(art))];
  check('(f2) the models found match the contract (no [art] warnings)', artWarnings.length === 0, artWarnings.join(' | ') || 'none');
  await page.close();
}

// ------------------------------------------------------------------ (g) portrait phone
if (only.includes('g')) {
  const { page } = await openGame(browser, base, { query: 'nosave=1', width: 390, height: 844 });
  await page.evaluate(() => __lt.setManual(true));
  await page.locator('.play').dispatchEvent('pointerdown');
  await tick(page, 0.5);
  const s0 = await st(page);
  const canvas = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  // game px -> client px on a turned screen: client = (innerWidth - gy, gx)
  const drag = async (gx, gy, dgx, dgy) => {
    const c = (x, y) => ({ x: 390 - y, y: x });
    const a = c(gx, gy), b = c(gx + dgx, gy + dgy);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await tick(page, 1);
    await page.mouse.up();
    await tick(page, 0.3);
  };
  // clear space first (middle of a room), then push right, then up
  // a room centre with clear floor to the east and north
  const start = await page.evaluate(() => {
    const w = __lt.scene.world;
    for (const r of __lt.house().rooms) {
      const p = w.nearestFree((r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2);
      if (w.clearLine(p, { x: p.x + 1.5, z: p.z }) && w.clearLine(p, { x: p.x, z: p.z - 1.5 })) return __lt.teleport(p.x, p.z);
    }
    throw new Error('no open floor');
  });
  await tick(page, 0.2);
  const p0 = (await st(page)).player;
  await drag(150, 250, 60, 0);
  const p1 = (await st(page)).player;
  await page.evaluate(([x, z]) => __lt.teleport(x, z), [start.x, start.z]);
  await drag(150, 250, 0, -60);
  const p2 = (await st(page)).player;
  const right = p1.x - p0.x, rightDz = Math.abs(p1.z - p0.z), up = p2.z - start.z, upDx = Math.abs(p2.x - start.x);
  const ok = s0.rotated && s0.size.w === 844 && s0.size.h === 390 && Math.round(canvas.w) === 390 && Math.round(canvas.h) === 844
    && right > 0.3 && rightDz < right * 0.3 && up < -0.3 && upDx < -up * 0.3;
  check('(g) portrait phone: game turned to landscape, joystick moves her the right way', ok,
    `rotated ${s0.rotated}, game ${s0.size.w}x${s0.size.h}, canvas on screen ${Math.round(canvas.w)}x${Math.round(canvas.h)}, stick right -> dx ${right.toFixed(2)} dz ${rightDz.toFixed(2)}, stick up -> dz ${up.toFixed(2)} dx ${upDx.toFixed(2)}`);
  await page.close();
}

await browser.close();
srv?.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
