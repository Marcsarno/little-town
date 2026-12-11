// Logic tests through window.__lt, in headless Chromium. Exit code 1 on any failure.
//   npm run build && node tools/test.mjs [--url http://localhost:5190/] [--dist <dir>] [--only a,b,...] [--no-art]
// --dist serves another build folder than dist/ (helpers build to their own folder).
// Without --url it serves dist/ itself (models from public/models, so new art is picked up);
// --no-art hides every model so the built-in placeholders and the grey-box house are tested.
import { launch, openGame, realErrors, serveDist } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f,g,h,i,j,k,l,m').split(',');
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
  // while the house has no `stations` key yet the station placeholders are expected (reported, not failed)
  const hasStations = await page.evaluate(() => Array.isArray(__lt.house().stations));
  const pending = hasStations ? [] : artWarnings.filter((w) => w.includes('[art] station '));
  const strict = artWarnings.filter((w) => !pending.includes(w));
  check('(f2) the models found match the contract (no [art] warnings)', strict.length === 0,
    (strict.join(' | ') || 'none') + (pending.length ? ` (pending, house.json has no stations yet: ${pending.length} station warnings)` : ''));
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


// ------------------------------------------------------------------ stations
/** Tick with real event-loop turns in between (the activities are async). */
const play = (page, s) => page.evaluate(async (s) => {
  for (let t = 0; t < s - 1e-9; t += 1 / 30) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 0)); }
}, s);
const active = (page) => page.evaluate(() => __lt.state().stations.active);

/** Run one station to the end through the test hook (stationStep); returns what happened. */
async function hookRun(page, id) {
  const s0 = await st(page);
  const started = await page.evaluate((id) => __lt.startStation(id), id);
  await play(page, 2.5);
  let a = await active(page), steps = 0;
  for (let n = 0; a && a.phase !== 'free' && n < 300; n++) {
    if (a.phase === 'steps') { await page.evaluate(() => __lt.stationStep()); steps++; }
    await play(page, 0.4);
    a = await active(page);
  }
  if (a?.phase === 'free') await page.evaluate(() => __lt.press('back'));
  await play(page, 3);
  const s1 = await st(page);
  return { started, steps, stars: s1.stars - s0.stars, ended: s1.stations.active === null, s1 };
}

/** Client (screen) point for a game px point (the game is turned on an upright phone). */
const client = (rot, vp, x, y) => (rot ? { x: vp.width - y, y: x } : { x, y });

/** Run one station with real pointer events (taps, rubs, swipes, holds at the targets the game shows). */
async function touchRun(page, id, rot) {
  const vp = page.viewportSize();
  const s0 = await st(page);
  await page.evaluate((id) => __lt.startStation(id), id);
  await play(page, 2.5);
  let a = await active(page), gestures = 0;
  for (let n = 0; a && a.phase !== 'free' && n < 200; n++) {
    if (a.phase === 'steps') {
      const t = await page.evaluate(() => __lt.stationTarget());
      const p = client(rot, vp, t.x, t.y);
      const m = page.mouse;
      if (t.kind === 'tap') await m.click(p.x, p.y);
      else if (t.kind === 'hold') { await m.move(p.x, p.y); await m.down(); await play(page, 1.6); await m.up(); }
      else if (t.kind === 'swipe') {
        const d = t.dir ?? { x: 0, y: -1 };
        const q = client(rot, vp, t.x + d.x * 70, t.y + d.y * 70);
        await m.move(p.x, p.y); await m.down(); await m.move(q.x, q.y, { steps: 6 }); await m.up();
      } else if (t.kind === 'rub') {
        await m.move(p.x, p.y); await m.down();
        for (let k = 0; k < 14; k++) {
          const q = client(rot, vp, t.x + (k % 2 ? 22 : -22), t.y + (k % 3) * 4);
          await m.move(q.x, q.y, { steps: 3 });
        }
        await m.up();
      }
      gestures++;
    }
    await play(page, 0.5);
    a = await active(page);
  }
  let free = false;
  if (a?.phase === 'free') {
    // free play: a few real taps on keys, then the back button
    free = true;
    const t = await page.evaluate(() => __lt.stationTarget());
    const before = await page.evaluate(() => __lt.state().stations.active.step);
    for (let k = 0; k < 3; k++) { const p = client(rot, vp, t.x + (k - 1) * 30, t.y); await page.mouse.click(p.x, p.y); }
    await play(page, 0.3);
    await page.locator('.back').dispatchEvent('pointerdown');
    void before;
  }
  await play(page, 3);
  const s1 = await st(page);
  return { gestures, free, stars: s1.stars - s0.stars, ended: s1.stations.active === null };
}

if (only.includes('h')) {
  // every station: starts, finishes, one star the first time today, none on a replay; jobs bonus once
  const { page, log } = await fresh();
  const list = await page.evaluate(() => __lt.stations());
  const bad = [];
  let total = 0;
  for (const s of list) {
    const r = await hookRun(page, s.id);
    total += r.stars;
    const jobsNow = r.s1.stations.jobs;
    const bonusJustNow = r.stars === 3 && jobsNow.every((j) => j.done);
    if (!r.started || !r.ended || r.steps < 1 || !(r.stars === 1 || bonusJustNow)) bad.push(`${s.id}: started ${r.started} ended ${r.ended} steps ${r.steps} stars +${r.stars}`);
  }
  const replay = await hookRun(page, list[0].id);
  const j = (await st(page)).stations;
  const ids = list.map((s) => s.id).join(',');
  const errs = realErrors(log).filter((e) => !/GL Driver/.test(e) && !e.includes('[art]'));
  const ok = list.length === 13 && !bad.length && replay.stars === 0 && replay.ended && total === 13 + 2 && j.jobsBonus && !errs.length;
  check('(h) all 13 stations start, finish and give one star a day (replay: none; jobs bonus once)', ok,
    `${list.length} stations (${ids}); stars +${total} (13 + bonus 2); replay +${replay.stars}; jobs ${j.jobs.map((x) => x.id + (x.done ? '✓' : '')).join(' ')}` + (bad.length ? ' | ' + bad.join(' | ') : '') + (errs.length ? ' | errors: ' + errs.slice(0, 3).join(' | ') : ''));
  await page.close();
}

if (only.includes('i')) {
  // the back button leaves cleanly mid-way: no star, nothing left half-done, she can walk again
  const { page } = await fresh();
  const s0 = await st(page);
  await page.evaluate(() => __lt.startStation('cook'));
  await play(page, 2.5);
  await page.evaluate(() => __lt.stationStep());
  await play(page, 2);
  await page.evaluate(() => __lt.stationStep());
  await play(page, 0.3);
  const mid = await active(page);
  const pressed = await page.locator('.back').isVisible();
  await page.locator('.back').dispatchEvent('pointerdown');
  await play(page, 1.5);
  const s1 = await st(page);
  const cake = await page.evaluate(() => __lt.scene.stations.get('cook').part('pancake_0').visible);
  const backShown = await page.locator('.back').isVisible();
  await page.evaluate(() => __lt.stick(-1, 0));
  await play(page, 1);
  await page.evaluate(() => __lt.stick(0, 0));
  const s2 = await st(page);
  const moved = Math.hypot(s2.player.x - s1.player.x, s2.player.z - s1.player.z);
  const ok = mid?.id === 'cook' && pressed && s1.stations.active === null && s1.stars === s0.stars && !cake && !backShown && moved > 0.5;
  check('(i) the back button leaves an activity cleanly mid-way', ok,
    `mid ${JSON.stringify(mid)}, after: active ${JSON.stringify(s1.stations.active)}, stars ${s0.stars}->${s1.stars}, pancake left ${cake}, back still shown ${backShown}, walked ${moved.toFixed(2)} m`);
  await page.close();
}

if (only.includes('j')) {
  // today's jobs card: three jobs from different rooms, the card opens, ticks, bonus stars once
  const { page } = await fresh();
  const list = await page.evaluate(() => __lt.stations());
  const jobs = list.filter((s) => s.job);
  const rooms = new Set(jobs.map((s) => s.room));
  await page.evaluate(() => __lt.press('jobs'));
  const cardOpen = await page.locator('.card').isVisible();
  const items0 = await page.locator('.card li:not(.outing)').count();
  const outingRow = await page.locator('.card li.outing').count();
  const s0 = await st(page);
  const per = [];
  for (const s of jobs) per.push((await hookRun(page, s.id)).stars);
  await page.evaluate(() => { __lt.press('jobs'); });
  const card = await page.evaluate(() => [...document.querySelectorAll('.card li:not(.outing)')].map((li) => li.className));
  const btn = await page.locator('.jobs-btn span').textContent();
  const s1 = await st(page);
  // next day: a different set of three
  const next = await (async () => { await playDay(page); return (await page.evaluate(() => __lt.stations())).filter((s) => s.job).map((s) => s.id); })();
  const ok = jobs.length === 3 && rooms.size === 3 && cardOpen && items0 === 3 && outingRow === 1 && per.join() === '1,1,3' && card.every((c) => c === 'done')
    && btn === '3/3' && s1.stations.jobsBonus && s1.stars === s0.stars + 5 && next.length === 3 && next.sort().join() !== jobs.map((s) => s.id).sort().join();
  check("(j) today's jobs card: three rooms, ticks, bonus once; tomorrow is different", ok,
    `jobs ${jobs.map((s) => `${s.id}(${s.room})`).join(', ')}; card open ${cardOpen} (${items0} jobs + ${outingRow} outing); stars per job ${per.join(',')}; card ${card.join(',')}; button ${btn}; tomorrow ${next.join(', ')}`);
  await page.close();
}

if (only.includes('k')) {
  // save / reload keeps today's ticks and the garden; the next morning clears the ticks only
  const { page } = await fresh('');
  const r = await hookRun(page, 'water');
  const jobs0 = (await page.evaluate(() => __lt.stations())).filter((s) => s.job).map((s) => s.id);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('little-town-save-v1')));
  await page.reload();
  await page.waitForFunction(() => window.__lt);
  await page.evaluate(() => __lt.ready);
  await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.5, false); });
  const after = await page.evaluate(() => __lt.stations());
  const water = after.find((s) => s.id === 'water');
  const stage = await page.evaluate(() => [0, 1, 2, 3].map((i) => [0, 1, 2].findIndex((k) => __lt.scene.stations.get('water').part(`plant_${i}_s${k}`).visible)));
  const again = await hookRun(page, 'water');   // same day: no growth, no star
  const saved2 = await page.evaluate(() => JSON.parse(localStorage.getItem('little-town-save-v1')));
  await playDay(page);
  const day2 = await page.evaluate(() => JSON.parse(localStorage.getItem('little-town-save-v1')));
  const ok = r.stars >= 1 && saved.stationsToday.includes('water') && water.doneToday && stage.every((s) => s === 1)
    && after.filter((s) => s.job).map((s) => s.id).join() === jobs0.join() && again.stars === 0 && saved2.plants.join() === '1,1,1,1'
    && day2.day === 2 && day2.stationsToday.length === 0 && day2.plants.join() === '1,1,1,1' && day2.stationTotals.water === 2;
  check('(k) save / reload keeps today\'s ticks and plant stages; the next day clears the ticks', ok,
    `saved ${JSON.stringify({ today: saved.stationsToday, plants: saved.plants, watered: saved.wateredDay })}; after reload done ${water.doneToday}, plant stages ${stage.join(',')}; replay +${again.stars} plants ${saved2.plants}; day 2 ${JSON.stringify({ day: day2.day, today: day2.stationsToday, plants: day2.plants, totals: day2.stationTotals })}`);
  await page.close();
}

if (only.includes('l')) {
  // real fingers (pointer events) on cook, dishes, piano and fetch: landscape and an upright phone
  const res = [];
  let ok = true;
  for (const rot of [false, true]) {
    const { page, log } = await fresh('nosave=1', rot ? { width: 390, height: 844 } : {});
    for (const id of ['cook', 'dishes', 'piano', 'fetch']) {
      const r = await touchRun(page, id, rot);
      res.push(`${rot ? 'portrait' : 'landscape'} ${id}: ${r.gestures} gestures, +${r.stars}${r.free ? ', free play' : ''}${r.ended ? '' : ', NOT ENDED'}`);
      if (!r.ended || r.stars < 1 || r.gestures < 3) ok = false;
    }
    const errs = realErrors(log).filter((e) => !/GL Driver/.test(e) && !e.includes('[art]'));
    if (errs.length) { ok = false; res.push('errors: ' + errs.slice(0, 3).join(' | ')); }
    await page.close();
  }
  check('(l) real touch gestures finish cook, dishes, piano and fetch (landscape and upright phone)', ok, res.join('; '));
}

if (only.includes('m')) {
  // the day loop: out by each door to the town, back with stars and next 'home' at the matching door, evening, Good night
  const res = [];
  let ok = true;
  for (const door of ['front', 'garage_door']) {
    const { page, log } = await fresh();
    const s0 = await st(page);
    const spot = door === 'front' ? [-2.825, 5.5] : [5.7, 5.5];
    await page.evaluate(([x, z]) => __lt.teleport(x, z - 0.5), spot);
    await tick(page, 0.3);
    const offer = await st(page);
    await page.evaluate(([d]) => { void __lt.goOut(d, d === 'garage_door'); }, [door]);
    await waitSwitch(page);
    const out = await page.evaluate(() => ({ w: __lt.where(), place: document.querySelector('#game').dataset.place ?? null }));
    await page.evaluate(() => { void __lt.leavePlace({ stars: 2, next: 'home' }); });
    await waitSwitch(page);
    const back = await st(page);
    const w2 = await page.evaluate(() => __lt.where());
    const sp = door === 'front' ? [-2.825, 5.0] : [4.65, 3.65];
    const atDoor = Math.hypot(back.player.x - sp[0], back.player.z - sp[1]);
    const placeLeft = await page.evaluate(() => (window.__placeLeft ?? []).length);
    await page.evaluate(() => { const [x, , z] = __lt.house().spawns.bed; __lt.teleport(x, z); });
    await tick(page, 0.3);
    const bed = await st(page);
    const errs = realErrors(log).filter((e) => !/GL Driver/.test(e) && !e.includes('[art]'));
    const good = offer.action === 'out' && offer.door === door && out.w.at === 'town' && out.w.door === door && out.place === 'town'
      && w2.at === 'home' && back.stars === s0.stars + 2 && atDoor < 0.6 && back.evening && bed.action === 'goodnight' && placeLeft === 1 && !errs.length;
    if (!good) ok = false;
    res.push(`${door}: button ${offer.action}, in ${out.w.at} (data-place ${out.place}), back ${w2.at} ${atDoor.toFixed(2)} m from the door spawn, stars ${s0.stars}->${back.stars}, evening ${back.evening}, by the bed ${bed.action}${errs.length ? ', errors ' + errs.slice(0, 2).join(' | ') : ''}`);
    await page.close();
  }
  // the day card names an outing with a picture
  const { page } = await fresh();
  const s = await st(page);
  await page.evaluate(() => __lt.press('jobs'));
  const row = await page.locator('.card li.outing').textContent().catch(() => '');
  if (!s.outing || !row) ok = false;
  res.push(`outing ${JSON.stringify(s.outing)}, card row "${row?.trim()}"`);
  await page.close();
  check('(m) out by each door to the town, home with stars at the matching door, evening and Good night; the card shows the outing', ok, res.join('; '));
}

await browser.close();
srv?.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
