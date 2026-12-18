// Logic tests through window.__lt, in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/test.mjs --dist <dir> [--url http://localhost:5190/] [--only a,b,...] [--no-art] [--shots <dir>]
// Every page is the reference phone (390 x 844 at 2x, upright, docs/PORTRAIT.md) unless a test says
// otherwise; (p) checks the portrait layout on the phone, on 600 x 800 and on a phone held sideways.
// --dist serves another build folder than dist/ (helpers build to their own folder).
// Without --url it serves dist/ itself (models from public/models, so new art is picked up);
// --no-art hides every model so the built-in placeholders and the grey-box house are tested.
import { launch, openGame, realErrors, serveDist } from './lib.mjs';
import { PHONE, SIDEWAYS, WIDE, assertReachable, layout, toClient } from './layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f,g,m,p,h,i,j,k,l,n,w,x,y').split(',');
const shots = opt('--shots', null);   // a folder: (n) saves its pictures there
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
  const lay = await layout(page);
  const a = toClient(lay, lay.width * 0.3, lay.height * 0.75);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y - 30, { steps: 4 });
  await tick(page, 3, true);
  await page.mouse.up();
  const b = toClient(lay, lay.width * 0.7, lay.height * 0.35);
  await page.mouse.click(b.x, b.y);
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
/** A clear spot (room centre with open floor to the east and north); teleports her there. */
const openFloor = (page) => page.evaluate(() => {
  const w = __lt.scene.world;
  for (const r of __lt.house().rooms) {
    const p = w.nearestFree((r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2);
    if (w.clearLine(p, { x: p.x + 1.5, z: p.z }) && w.clearLine(p, { x: p.x, z: p.z - 1.5 })) return __lt.teleport(p.x, p.z);
  }
  throw new Error('no open floor');
});

/** A real thumb on the joystick: down at column px (x, y), drag by (dx, dy), hold 1 s, let go. */
async function thumbDrag(page, x, y, dx, dy) {
  const lay = await layout(page);
  const a = toClient(lay, x, y), b = toClient(lay, x + dx, y + dy);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await tick(page, 1);
  await page.mouse.up();
  await tick(page, 0.3);
}

/** A point (column px) in the thumb zone where a thumb lands on the game, not on a button. */
async function freeThumbPoint(page) {
  const lay = await layout(page);
  const z = lay.thumbZone;
  for (const fy of [0.5, 0.25, 0.75]) for (const fx of [0.3, 0.2, 0.4, 0.1, 0.5, 0.6, 0.7]) {
    const x = z.x + z.w * fx, y = z.y + z.h * fy, c = toClient(lay, x, y);
    // the thumb lands on the game (the drag may then pass over a button: moves go to the stick)
    const free = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', [c.x, c.y]);
    if (free) return { x, y };
  }
  const c = toClient(lay, z.x + z.w * 0.3, z.y + z.h * 0.5);
  const what = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName}.${e.className}` : 'nothing'; }, [c.x, c.y]);
  throw new Error(`no free spot in the thumb zone ${JSON.stringify(z)} (at 30% / 50%: ${what})`);
}

/** Drag right, then up, from a point in the thumb zone; returns how far she went each way. */
async function stickDirections(page) {
  const start = await openFloor(page);
  await tick(page, 0.2, true);
  const { x: sx, y: sy } = await freeThumbPoint(page);
  const p0 = (await st(page)).player;
  await thumbDrag(page, sx, sy, 60, 0);
  const p1 = (await st(page)).player;
  await page.evaluate(([x, z]) => __lt.teleport(x, z), [start.x, start.z]);
  await thumbDrag(page, sx, sy, 0, -60);
  const p2 = (await st(page)).player;
  const right = p1.x - p0.x, rightDz = Math.abs(p1.z - p0.z), up = p2.z - start.z, upDx = Math.abs(p2.x - start.x);
  return { right, rightDz, up, upDx, ok: right > 0.3 && rightDz < right * 0.3 && up < -0.3 && upDx < -up * 0.3,
    text: `stick right -> dx ${right.toFixed(2)} dz ${rightDz.toFixed(2)}, stick up -> dz ${up.toFixed(2)} dx ${upDx.toFixed(2)}` };
}

if (only.includes('g')) {
  const { page } = await openGame(browser, base, { query: 'nosave=1' });
  await page.evaluate(() => __lt.setManual(true));
  await page.locator('.play').dispatchEvent('pointerdown');
  await tick(page, 0.5);
  const s0 = await st(page);
  const canvas = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const d = await stickDirections(page);
  const ok = !s0.rotated && s0.size.w === PHONE.width && s0.size.h === PHONE.height && canvas.x === 0 && canvas.y === 0
    && Math.round(canvas.w) === PHONE.width && Math.round(canvas.h) === PHONE.height && d.ok;
  check('(g) upright phone: the game fills it unturned, a real joystick drag moves her the right way', ok,
    `rotated ${s0.rotated}, game ${s0.size.w}x${s0.size.h}, canvas at ${canvas.x},${canvas.y} size ${Math.round(canvas.w)}x${Math.round(canvas.h)}, ${d.text}`);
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

/** Column px box of a DOM element inside #game (for buttons). */
const elBox = (page, sel) => page.evaluate((sel) => {
  const e = document.querySelector(sel), g = document.querySelector('#game');
  if (!e || e.offsetParent === null) return null;
  const r = e.getBoundingClientRect(), o = g.getBoundingClientRect();
  return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, name: sel };
}, sel);

/**
 * One station with a real finger (docs/PORTRAIT.md 4): she walks up, the station button is pressed
 * with a real tap, and at every step every target (or the gesture area) is checked with
 * assertReachable, every target is checked to be in plain view in 3D (no wall, furniture, Arianna or
 * Baxter in front of it), Arianna is whole or out of the picture, and the step is done with real
 * pointer events at those on-screen places. At the
 * first step nothing is touched for 6.5 s: the hint hand must show on the target and the step must
 * still be waiting (no timer). Returns { problems, steps, gestures, stars, ended }.
 */
async function fingerRun(page, id, size) {
  const lay = await layout(page);
  const client = (x, y) => toClient(lay, x, y);
  const m = page.mouse;
  const problems = [];
  const s0 = await st(page);
  const spot = await page.evaluate((id) => { const s = __lt.stations().find((x) => x.id === id); return s.pos; }, id);
  await page.evaluate(([x, z]) => __lt.teleport(x, z), spot);
  await play(page, 0.5);
  // the station's own button, tapped for real. There is only ever one button (docs/INTERACTION.md):
  // when Gumdrop hides at the spot (the toy box) her Found comes first; it is tapped for real too, and
  // then the one button must turn into the station's
  let here = await st(page);
  if (here.action === 'found') {
    const fb = await elBox(page, '.action');
    if (fb) { const pf = client(fb.x + fb.w / 2, fb.y + fb.h / 2); await m.click(pf.x, pf.y); }
    await play(page, 2.5);
    here = await st(page);
  }
  const sel = here.action === 'station' && !here.action2 ? '.action' : null;
  if (!sel) return { problems: [`${size} ${id}: no station button at its spot (buttons ${here.action}, ${here.action2})`], steps: 0, gestures: 0, stars: 0, ended: false };
  const btn = await elBox(page, sel);
  const rb = await assertReachable(page, [btn], `${size} ${id}: station button`, { button: true, el: sel, min: 56, throws: false });
  problems.push(...rb.problems);
  const pb = client(btn.x + btn.w / 2, btn.y + btn.h / 2);
  await m.click(pb.x, pb.y);
  const viaButton = sel;
  await play(page, 2.5);
  let a = await active(page);
  if (!a) return { problems: [...problems, 'the button did not start it'], steps: 0, gestures: 0, stars: 0, ended: false };
  const back = await elBox(page, '.back');
  const rk = back ? await assertReachable(page, [back], `${size} ${id}: back button`, { button: true, el: '.back', throws: false }) : { problems: ['no back button'] };
  problems.push(...rk.problems);
  const sig = (t, a) => `${a?.phase}:${t?.index}:${t?.boxes?.length}`;
  let steps = 0, gestures = 0, hinted = false;
  const seen = new Set();
  const girlCut = [];
  for (let n = 0; a && a.phase !== 'free' && n < 400; n++) {
    if (a.phase !== 'steps') { await play(page, 0.3); a = await active(page); continue; }
    const t = await page.evaluate(() => __lt.stationTarget());
    if (!t) { await play(page, 0.2); a = await active(page); continue; }
    const label = `${size} ${id} step ${t.index + 1}/${t.of} (${t.kind})`;
    const boxes = [...t.boxes, ...(t.area && t.boxes.length === 0 ? [t.area] : [])];
    if (!seen.has(t.index)) {
      seen.add(t.index);
      steps++;
      const r = await assertReachable(page, boxes, label, { throws: false, min: t.area && !t.boxes.length && t.area.name !== 'anywhere' ? 120 : 56 });
      problems.push(...r.problems);
      // in plain view: nothing solid (the house, Arianna, Baxter, other parts) between the camera
      // and any target (rays to the middle of each target's box and four points round it)
      for (const o of t.occlusion ?? []) if (!o.ok) problems.push(`${label}: ${o.name} is hidden behind ${o.blockers.join(', ')}`);
      // where the close-up is framed on her too, Arianna is a whole figure in the picture (never cut
      // by the edge); the rest (teeth, tree, piano, dishes) frame only the work, and she stands aside
      if (t.girl?.framed && t.girl.inside < 0.97) girlCut.push(`${label}: Arianna is cut by the edge (${Math.round(t.girl.inside * 100)}% in the picture)`);
      if (!hinted) {
        // no touch for 6.5 s: the hand points at the thing, and nothing has moved on without her
        hinted = true;
        await play(page, 6.5);
        // the task hint (src/game/hint.ts): the ghost hand and the ring on the thing (or on the dirtiest spot of a wipe)
        const h = await page.evaluate(() => { const e = document.querySelector('.hint-hand'); return e && !e.hidden ? { x: parseFloat(e.style.left), y: parseFloat(e.style.top) } : null; });
        const ring = (await page.evaluate(() => __lt.hint())).ring;
        const still = await page.evaluate(() => __lt.stationTarget());
        const near = (q) => q && boxes.some((b) => q.x >= b.x - 1 && q.x <= b.x + b.w + 1 && q.y >= b.y - 1 && q.y <= b.y + b.h + 1);
        if (!near(h) || !near(ring)) problems.push(`${label}: no hint hand and ring on the target after 6.5 s (hand ${JSON.stringify(h)}, ring ${JSON.stringify(ring)})`);
        if (!still || still.index !== t.index) problems.push(`${label}: the step moved on by itself while she waited`);
      }
    }
    const before = sig(t, a);
    // the gesture, with real pointer events at the on-screen places
    const b0 = boxes[0];
    const cx = t.boxes.length ? b0.x + b0.w / 2 : t.x, cy = t.boxes.length ? b0.y + b0.h / 2 : t.y;
    const p = client(cx, cy);
    if (t.kind === 'tap') await m.click(p.x, p.y);
    else if (t.kind === 'hold') { await m.move(p.x, p.y); await m.down(); await play(page, 1.6); await m.up(); }
    else if (t.kind === 'swipe') {
      const d = t.dir ?? { x: 0, y: -1 };
      const q = client(cx + d.x * 60, cy + d.y * 60);
      await m.move(p.x, p.y); await m.down(); await m.move(q.x, q.y, { steps: 6 }); await m.up();
    } else if (t.kind === 'rub' && t.area && !t.boxes.length) {
      // wipe the whole area, row by row, like a child would
      const ar = t.area;
      for (let y = ar.y + 10; y <= ar.y + ar.h - 6; y += 24) {
        const l = client(ar.x + 8, y), r = client(ar.x + ar.w - 8, y);
        await m.move(l.x, l.y); await m.down(); await m.move(r.x, r.y, { steps: 10 }); await m.up();
        await play(page, 0.05);
        if (sig(await page.evaluate(() => __lt.stationTarget()), await active(page)) !== before) break;
      }
    } else if (t.kind === 'rub') {
      const ar = t.area ?? b0;
      await m.move(p.x, p.y); await m.down();
      for (let k = 0; k < 24; k++) {
        const q = client(ar.x + ar.w * (0.2 + 0.6 * ((k % 2) ? 1 : 0)), ar.y + ar.h * (0.25 + 0.5 * ((k % 5) / 4)));
        await m.move(q.x, q.y, { steps: 3 });
      }
      await m.up();
    }
    gestures++;
    await play(page, 0.4);
    // wait for the step to move on (reactions take a moment)
    for (let k = 0; k < 12; k++) {
      a = await active(page);
      const now = a?.phase === 'steps' ? sig(await page.evaluate(() => __lt.stationTarget()), a) : 'other';
      if (now !== before) break;
      await play(page, 0.3);
    }
    a = await active(page);
    if (gestures > 200) { problems.push(`${size} ${id}: more than 200 gestures, still not finished`); break; }
  }
  if (a?.phase === 'free') {
    // free play (piano): a few real taps, then the back button
    const t = await page.evaluate(() => __lt.stationTarget());
    const r = await assertReachable(page, [t.area], `${size} ${id} free play`, { throws: false, min: 120 });
    problems.push(...r.problems);
    for (let k = 0; k < 3; k++) { const q = client(t.x + (k - 1) * 30, t.y); await m.click(q.x, q.y); }
    await play(page, 0.3);
    const bk = await elBox(page, '.back');
    const q = client(bk.x + bk.w / 2, bk.y + bk.h / 2);
    await m.click(q.x, q.y);
  }
  await play(page, 3);
  const s1 = await st(page);
  const ended = s1.stations.active === null;
  if (!ended) problems.push(`${size} ${id}: did not finish (${JSON.stringify(s1.stations.active)})`);
  return { problems: [...problems, ...girlCut], steps, gestures, stars: s1.stars - s0.stars, ended, viaButton };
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
  // every station, every step, on the reference phone and on 600 x 800: every target reachable
  // (inside the play rect, 56 px, not covered), finished with real touches, a hint after 6 s
  for (const [size, vp] of [['phone', PHONE], ['600x800', WIDE]]) {
    const { page, log } = await fresh('nosave=1', vp);
    const ids = (await page.evaluate(() => __lt.stations())).map((s) => s.id);
    for (const id of ids) {
      const r = await fingerRun(page, id, size);
      const ok = !r.problems.length && r.ended && r.stars >= 1;
      check(`(l) ${size} ${id}: every step reachable and finished with real touches`, ok,
        `started with its button (${r.viaButton}), ${r.steps} steps, ${r.gestures} gestures, +${r.stars} star${r.problems.length ? ' | ' + r.problems.slice(0, 4).join(' | ') : ''}`);
    }
    const errs = realErrors(log).filter((e) => !/GL Driver/.test(e) && !e.includes('[art]'));
    check(`(l) ${size}: no console errors during the stations`, !errs.length, errs.slice(0, 3).join(' | '));
    await page.close();
  }
}

if (only.includes('l')) {
  // two things on one spot: ONE action button (never a second one), in the thumb zone, reachable; it offers the
  // better thing (Gumdrop found beats a chore; the nearer of two chores), does that when tapped for real, and the
  // other thing comes up on the same button after: (1) Gumdrop hiding in the toy box next to "Tidy up",
  // (2) "Make the bed" at the bed and "Good night" by her bed
  const tapEl = async (page, sel) => {
    const lay = await layout(page);
    const b = await elBox(page, sel);
    if (!b) return false;
    const p = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
    await page.mouse.click(p.x, p.y);
    return true;
  };
  const one = async (page, label, want) => {
    const s = await st(page);
    const problems = [];
    if (s.action !== want) problems.push(`the button is ${s.action}, wanted ${want}`);
    const shown = await page.evaluate(() => [...document.querySelectorAll('.action, .station2')].filter((e) => e.offsetParent !== null && !e.hidden).length);
    if (shown !== 1) problems.push(`${shown} action buttons showing, wanted exactly one`);
    const main = await elBox(page, '.action');
    if (main) {
      const r = await assertReachable(page, [main], `${label} .action`, { button: true, el: '.action', min: 56, throws: false });
      problems.push(...r.problems);
    } else problems.push('the button is missing');
    return { problems, box: main };
  };
  for (const [size, vp] of [['phone', PHONE], ['600x800', WIDE]]) {
    // (1) Gumdrop in the toy box + Tidy up
    {
      const { page } = await fresh('nosave=1&elf=toy_box', vp);
      const tidy = await page.evaluate(() => __lt.stations().find((x) => x.id === 'tidy').pos);
      await page.evaluate(([x, z]) => __lt.teleport(x, z), tidy);
      await play(page, 0.5);
      const b = await one(page, `${size} toy box`, 'found');
      const problems = [...b.problems];
      await tapEl(page, '.action');
      await play(page, 2);
      if (!(await st(page)).elf.found) problems.push('tapping Found did not find Gumdrop');
      await play(page, 0.5);
      const b2 = await one(page, `${size} toy box after`, 'station');
      problems.push(...b2.problems);
      await tapEl(page, '.action');
      await play(page, 2.5);
      const a = await active(page);
      if (a?.id !== 'tidy') problems.push(`tapping the station button started ${a?.id ?? 'nothing'}`);
      await tapEl(page, '.back');
      await play(page, 2.5);
      if ((await active(page)) !== null) problems.push('back did not leave the station');
      check(`(l) ${size}: Gumdrop in the toy box and Tidy up: one button, Found first, then Tidy up; both reachable, both work`, !problems.length,
        `found ${JSON.stringify(b.box)}, station ${JSON.stringify(b2.box)}${problems.length ? ' | ' + problems.join(' | ') : ''}`);
      await page.close();
    }
    // (2) Make the bed (at the bed station) + Good night (by her bed; Gumdrop found first)
    {
      const { page } = await fresh('nosave=1', vp);
      const e = (await st(page)).elf;
      await page.evaluate(([x, z]) => __lt.teleport(x, z), [e.x, e.z]);
      await play(page, 0.2);
      await page.evaluate(() => __lt.press('found'));
      await play(page, 2);
      const bed = await page.evaluate(() => __lt.stations().find((x) => x.id === 'bed').pos);
      await page.evaluate(([x, z]) => __lt.teleport(x, z), bed);
      await play(page, 0.5);
      const b = await one(page, `${size} bed`, 'station');
      const problems = [...b.problems];
      await tapEl(page, '.action');
      await play(page, 2.5);
      const a = await active(page);
      if (a?.id !== 'bed') problems.push(`tapping the station button started ${a?.id ?? 'nothing'}`);
      await tapEl(page, '.back');
      await play(page, 2.5);
      if ((await active(page)) !== null) problems.push('back did not leave the station');
      // by her bed (the bed spawn, 1.4 m from the station spot): Good night
      const sp = await page.evaluate(() => __lt.scene.data.spawns.bed);
      await page.evaluate(([x, z]) => __lt.teleport(x, z), [sp[0], sp[2]]);
      await play(page, 0.5);
      const b2 = await one(page, `${size} by her bed`, 'goodnight');
      problems.push(...b2.problems);
      const day0 = (await st(page)).day;
      await tapEl(page, '.action');
      await waitSwitch(page);
      const s3 = await st(page);
      if (s3.day !== day0 + 1) problems.push(`Good night: day ${day0} -> ${s3.day}`);
      check(`(l) ${size}: Make the bed and Good night: one button each where it belongs, both reachable, both work`, !problems.length,
        `station ${JSON.stringify(b.box)}, good night ${JSON.stringify(b2.box)}${problems.length ? ' | ' + problems.join(' | ') : ''}`);
      await page.close();
    }
  }
}

if (only.includes('l')) {
  // the three chores are a little different every day (other toys, mess, plates): days 2 to 4 on
  // the phone and day 5 on 600 x 800 are just as reachable and finishable
  for (const [day, size, vp] of [[2, 'phone', PHONE], [3, 'phone', PHONE], [4, 'phone', PHONE], [5, '600x800', WIDE]]) {
    const { page, log } = await openGame(browser, base, { query: '', ...vp });
    await page.evaluate((day) => localStorage.setItem('little-town-save-v1', JSON.stringify({ day })), day);
    await page.reload();
    await page.waitForFunction(() => window.__lt);
    await page.evaluate(() => __lt.ready);
    await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.5, false); });
    const res = [];
    let ok = (await st(page)).day === day;
    for (const id of ['tidy', 'mop', 'dishes']) {
      const r = await fingerRun(page, id, `${size} day ${day}`);
      if (r.problems.length || !r.ended || r.stars < 1) ok = false;
      res.push(`${id}: ${r.steps} steps, ${r.gestures} gestures, +${r.stars}${r.problems.length ? ' | ' + r.problems.slice(0, 3).join(' | ') : ''}`);
    }
    const errs = realErrors(log).filter((e) => !/GL Driver/.test(e) && !e.includes('[art]'));
    if (errs.length) { ok = false; res.push('errors: ' + errs.slice(0, 2).join(' | ')); }
    check(`(l) ${size} day ${day}: today's tidy, mop and dishes are reachable and finished with real touches`, ok, res.join('; '));
    await page.close();
  }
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

// ------------------------------------------------------------------ (p) portrait layout
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (b, r, pad = 0.5) => b.x >= r.x - pad && b.y >= r.y - pad && b.x + b.w <= r.x + r.w + pad && b.y + b.h <= r.y + r.h + pad;
const fmt = (b) => b ? `${b.x.toFixed(0)},${b.y.toFixed(0)} ${b.w.toFixed(0)}x${b.h.toFixed(0)}` : 'none';

if (only.includes('p')) {
  const res = [];
  let ok = true;
  for (const [name, vp] of [['phone', PHONE], ['600x800', WIDE], ['sideways', SIDEWAYS]]) {
    const bad = [];
    const { page, log } = await openGame(browser, base, { query: 'nosave=1', ...vp });
    await page.evaluate(() => { __lt.setManual(true); __lt.tick(0.3, true); });
    const lay = await layout(page);
    // the column: full window on the phone, else height x 0.75 wide, centred, as tall as the window
    const wantW = vp.width / vp.height > 0.75 ? Math.round(vp.height * 0.75) : vp.width;
    if (lay.width !== wantW || lay.height !== vp.height) bad.push(`column ${lay.width}x${lay.height}, want ${wantW}x${vp.height}`);
    if (Math.abs(lay.column.x + lay.width / 2 - vp.width / 2) > 1) bad.push(`column not centred (x ${lay.column.x})`);
    const canvas = await page.evaluate(() => { const r = document.querySelector('#game canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    if (Math.abs(canvas.x - lay.column.x) > 1 || Math.abs(canvas.w - lay.width) > 1 || Math.abs(canvas.h - lay.height) > 1) bad.push(`canvas ${fmt(canvas)} is not the column`);
    const col = { x: 0, y: 0, w: lay.width, h: lay.height };
    if (name === 'phone' && (lay.safe.top !== 47 || lay.safe.bottom !== 34)) bad.push(`safe areas ${JSON.stringify(lay.safe)}, want 47 / 34`);
    if (lay.playRect.y < lay.safe.top + 60 || lay.thumbZone.y + lay.thumbZone.h > lay.height - lay.safe.bottom + 0.5) bad.push('zones cut into the safe areas');

    // title screen fits: the name and Play inside the column, Play big and in the thumb zone
    const t = lay.hud;
    if (!t.title || !within(t.title, col)) bad.push(`title name ${fmt(t.title)} outside the column`);
    if (!t.play || !within(t.play, col) || t.play.h < 56) bad.push(`Play ${fmt(t.play)} outside the column or small`);
    if (name !== 'sideways') {
      const r = await assertReachable(page, [{ ...t.play, name: 'Play' }], `${name} title`, { button: true, el: '.play', throws: false });
      bad.push(...r.problems);
      if (t.title && t.play && t.title.y + t.title.h > t.play.y - 24) bad.push('title name runs into Play');
    }
    await page.locator('.play').dispatchEvent('pointerdown');
    await tick(page, 0.6, true);

    // the top band: pills and the jobs button inside it, not overlapping
    const l2 = await layout(page);
    const h = l2.hud;
    if (!h.counters || !within(h.counters, l2.topBand)) bad.push(`pills ${fmt(h.counters)} not in the top band ${fmt(l2.topBand)}`);
    if (!h.jobs || !within(h.jobs, l2.topBand) || Math.min(h.jobs.w, h.jobs.h) < 56) bad.push(`jobs button ${fmt(h.jobs)} not in the top band or small`);
    if (h.counters && h.jobs && overlap(h.counters, h.jobs)) bad.push('pills overlap the jobs button');

    // the jobs card fits the column, below the band and above the thumb zone
    await page.evaluate(() => __lt.press('jobs'));
    await page.waitForTimeout(600);   // the card's drop-in animation runs on real time
    const card = (await layout(page)).hud.card;
    if (!card || !within(card, l2.playRect, 8)) bad.push(`jobs card ${fmt(card)} not inside the play rect ${fmt(l2.playRect)}`);
    await page.evaluate(() => __lt.press('jobs'));

    // the context button (by the front door): in the thumb zone, 64+ px tall, uncovered
    const door = await page.evaluate(() => (__lt.house().doors ?? []).find((d) => d.id === 'front')?.pos);
    await page.evaluate(([x, z]) => __lt.teleport(x, z - 0.5), door);
    await tick(page, 0.6, true);
    const l3 = await layout(page);
    const act = l3.hud.action;
    if (!act || act.h < 64) bad.push(`context button ${fmt(act)} missing or under 64 px tall`);
    else {
      if (name !== 'sideways') bad.push(...(await assertReachable(page, [{ ...act, name: 'context button' }], `${name} context button`, { button: true, el: '.action', throws: false })).problems);
      if (l3.hud.counters && overlap(act, l3.hud.counters)) bad.push('context button overlaps the pills');
    }

    // Arianna on the phone: 100-130 px tall, her middle 50-65 % down the play rect, fully seen
    const pb = await page.evaluate(() => { const [x, z] = __lt.house().rooms.find((r) => r.id === 'living').rect.reduce((a, v, i) => (a[i % 2] += v / 2, a), [0, 0]); __lt.teleport(x, z); __lt.tick(0.5, true); return __lt.playerBox(); });
    const at = (pb.midY - l3.playRect.y) / l3.playRect.h;
    if (name === 'phone' && (pb.tall < 100 || pb.tall > 130 || at < 0.5 || at > 0.65)) bad.push(`Arianna ${pb.tall} px tall at ${(at * 100).toFixed(0)}% of the play rect`);
    if (!within(pb, l3.playRect)) bad.push(`Arianna ${fmt(pb)} not inside the play rect`);

    // a real thumb in the thumb zone moves her the right way
    const d = await stickDirections(page);
    if (!d.ok) bad.push(d.text);
    // the joystick showed where the thumb landed (in the lower half, not over the HUD)
    const lay4 = await layout(page);
    const f = await freeThumbPoint(page);
    const a = toClient(lay4, f.x, f.y);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 20, a.y - 20, { steps: 3 });
    const stick = (await layout(page)).stick;
    await page.mouse.up();
    if (!stick || Math.abs(stick.x - f.x) > 25 || stick.y < lay4.height / 2 || stick.r * 2 < 90) bad.push(`joystick ${JSON.stringify(stick)}`);

    const errs = realErrors(log).filter((e) => !/GL Driver/.test(e) && !e.includes('[art]'));
    if (errs.length) bad.push('errors: ' + errs.slice(0, 2).join(' | '));
    if (bad.length) ok = false;
    res.push(`${name} ${vp.width}x${vp.height}: column ${lay.width}x${lay.height} at x ${lay.column.x}, play rect ${fmt(l2.playRect)}, thumb zone ${fmt(l2.thumbZone)}, `
      + `pills ${fmt(h.counters)}, jobs ${fmt(h.jobs)}, button ${fmt(act)}, her ${pb.tall} px at ${(at * 100).toFixed(0)}%, ${d.text}${bad.length ? ' | PROBLEMS: ' + bad.join('; ') : ''}`);
    await page.close();
  }
  check('(p) portrait layout on the phone, 600 x 800 and sideways: column, zones, HUD, button, joystick, title', ok, res.join(' || '));
}

// ------------------------------------------------------------------ (n) the family
if (only.includes('n')) {
  // Mom, Dad and Lilah live in the house (grandparents on visit days): loaded in the background, each in
  // their room and out of the way, a greeting and ONE together-action each (Hug, High five, Play,
  // Hug), control back in 6 s, never taking a station's button or the elf's
  const fs = await import('node:fs');
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const pic = async (page, name) => {
    if (!shots) return;
    await page.evaluate(() => __lt.tick(0, true));
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${shots}/${name}.png` });
  };
  const fam = (page) => page.evaluate(() => __lt.family());
  const famReady = (page, n) => page.evaluate(async (n) => {
    for (let i = 0; i < 700; i++) {
      __lt.tick(1 / 30, false);
      await new Promise((r) => setTimeout(r, 15));
      const f = __lt.family();
      if (f.length >= n && f.every((m) => m.loaded && m.visible && m.can)) return true;
    }
    return false;
  }, n);
  const open = async (day) => {
    // the family's own day, outside any quest: a new save starts with the shoe quest (Babcia's), so it is marked
    // done first (a saved game, reloaded). With ONE button (docs/INTERACTION.md) a giver's "!" puts "Talk" on the
    // button by that person (the next quest, cookies, is Dad's), so every built quest is marked done and today's
    // replay is used up too: no "!" anywhere, the hello and its button are the family's own
    const g = await fresh(`day=${day}`, PHONE);
    await g.page.evaluate((day) => {
      __lt.setQuests({ done: ['pierogi', 'shoe'], keepsakes: ['keep_pierogi', 'keep_shoe'], times: { pierogi: 1, shoe: 1 } });
      for (let i = 0; i < 40; i++) {
        const q = __lt.quests();
        if (!q.offered || q.offered.replay) break;
        __lt.setQuests({ done: [...q.done, q.offered.id] });
      }
      __lt.setQuests({ replayDay: day });
    }, day);
    await g.page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
    await g.page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
    await g.page.evaluate(() => window.__lt.ready);
    await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.5, false); });
    const ok = await famReady(g.page, day % 3 === 2 ? 5 : 3);
    return { ...g, ok };
  };
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const tapEl = async (page, sel) => {
    const lay = await layout(page);
    const b = await elBox(page, sel);
    if (!b) return false;
    const p = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
    await page.mouse.click(p.x, p.y);
    return true;
  };
  const famBtn = async (page) => {
    const s = await st(page);
    return s.action === 'family' ? '.action:not(.station2)' : s.action2 === 'family' ? '.station2' : null;
  };
  const ROOM = { mom: 'kitchen', dad: 'living', lilah: 'playroom' };
  const OWN_SEAT = { dad: [[1.54, -2.32]], lilah: [[0.05, 4.75], [2.45, 4.85]] };

  // ---- day 1: who is there, where, not in the way
  {
    const { page, log, ok } = await open(1);
    const f0 = await fam(page);
    check('(n) day 1: Mom, Dad and Lilah are loaded in the background, no grandparents', ok && f0.map((m) => m.id).join() === 'mom,dad,lilah',
      f0.map((m) => `${m.id} loaded ${m.loaded} visible ${m.visible} can ${m.can}`).join('; '));
    const house = await page.evaluate(() => __lt.house());
    const stationSpots = (await page.evaluate(() => __lt.stations())).map((x) => [x.id, x.pos[0], x.pos[1]]);
    const elfSpots = house.elfSpots.map((e) => [e.id, e.pos[0], e.pos[2]]);
    const problems = [], seen = { mom: new Set(), dad: new Set(), lilah: new Set() }, minDist = { mom: 9, dad: 9, lilah: 9 };
    // 90 s of a day at home: each member's place is sampled every half second
    for (let i = 0; i < 180; i++) {
      await tick(page, 0.5);
      for (const m of await page.evaluate(() => __lt.family(false))) {
        seen[m.id].add(m.state + '/' + m.clip);
        if (m.room !== ROOM[m.id]) problems.push(`${m.id} in ${m.room} at ${(i / 2).toFixed(1)} s`);
        const own = (OWN_SEAT[m.id] ?? []);
        for (const c of house.colliders) {
          if (own.some(([x, z]) => Math.hypot(c.x - x, c.z - z) < 1.0)) continue;
          if (dist(c, m.x, m.z) < 0) problems.push(`${m.id} inside a collider at ${m.x},${m.z}`);
        }
        for (const [id, x, z] of [...stationSpots, ...elfSpots]) {
          const d = Math.hypot(m.x - x, m.z - z);
          minDist[m.id] = Math.min(minDist[m.id], d);
          if (d < 0.6) problems.push(`${m.id} ${d.toFixed(2)} m from ${id} at ${m.x},${m.z}`);
        }
      }
    }
    const uniq = [...new Set(problems.map((p) => p.replace(/ at [-\d.]+ s$/, '')))];
    check('(n) day 1, 90 s: each in their own room, never inside a collider, 0.6 m from every station spot and elf hiding place', !uniq.length,
      `closest to a spot: ${Object.entries(minDist).map(([k, v]) => `${k} ${v.toFixed(2)} m`).join(', ')}${uniq.length ? ' | ' + uniq.slice(0, 5).join(' | ') : ''}`);
    check('(n) day 1: they do their own things (Mom stirs, Dad reads, Lilah sits, claps and toddles)',
      [...seen.mom].some((s) => /stir/.test(s)) && [...seen.dad].some((s) => /read_sit/.test(s))
      && [...seen.lilah].some((s) => /sit/.test(s)) && [...seen.lilah].some((s) => /clap/.test(s)) && [...seen.lilah].some((s) => /walk/.test(s)),
      Object.entries(seen).map(([k, v]) => `${k}: ${[...v].join(' ')}`).join(' | '));
    const errs = realErrors(log).filter((e) => !/GL Driver/.test(e) && !e.includes('[art]'));
    check('(n) day 1: no console errors while the family lives its day', !errs.length, errs.slice(0, 3).join(' | '));
    await page.close();
  }

  // ---- greeting, button, action, for Mom, Dad, Lilah (day 1) and the grandparents (day 2)
  // (the grown-ups bend down to her: the low hug and the low high five, family.ts)
  const hugs = { mom: 'hug_low', djadju: 'hug_low', babcia: 'hug_low', dad: 'high_five_low', lilah: 'clap' };
  const LABEL = { mom: 'Hug', dad: 'High five', lilah: 'Play', djadju: 'Hug', babcia: 'Hug' };
  for (const [day, ids] of [[1, ['mom', 'dad', 'lilah']], [2, ['djadju', 'babcia']]]) {
    for (const id of ids) {
      // a fresh page for each, so another member's hello does not use up this one's
      const { page, ok } = await open(day);
      if (!ok) check(`(n) day ${day}: family loaded`, false, JSON.stringify(await fam(page)));
      const problems = [];
      let m = (await fam(page)).find((x) => x.id === id);
      // she walks up from the south, 1.3 m away
      // (Babcia stands behind the coffee table: she comes round its east end)
      const [ax, az] = id === 'babcia' ? [1.0, 0.6] : [0, 1.3];
      await page.evaluate(([x, z]) => __lt.teleport(x, z), [m.x + ax, m.z + az]);
      let bubble = null, bubbleBox = null, tooSmall = null, onset = -1;
      for (let i = 0; i < 40 && !bubble; i++) {
        await play(page, 0.1);
        m = (await fam(page)).find((x) => x.id === id);
        if (m.bubble) { bubble = m.bubble; onset = (i + 1) / 10; }
      }
      if (!bubble) problems.push('no greeting bubble within 4 s');
      else {
        await play(page, 0.5);
        bubbleBox = await elBox(page, '.fam-bubble:not([hidden])');
        tooSmall = await page.evaluate(() => { const e = document.querySelector('.fam-bubble:not([hidden])'); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; });
        m = (await fam(page)).find((x) => x.id === id);
        const lay = await layout(page);
        if (!bubbleBox) problems.push('bubble element not visible');
        else {
          const r = lay.playRect;
          if (bubbleBox.x < r.x - 1 || bubbleBox.y < r.y - 1 || bubbleBox.x + bubbleBox.w > r.x + r.w + 1 || bubbleBox.y + bubbleBox.h > r.y + r.h + 1)
            problems.push(`bubble ${JSON.stringify(bubbleBox)} is outside the play rect ${JSON.stringify(r)}`);
          const face = { x: m.box.x + m.box.w * 0.3, y: m.box.y + m.box.h * 0.12, w: m.box.w * 0.4, h: m.box.h * 0.18 };   // the head, below the tip of a raised hand
          // (in "side" mode the game puts the bubble beside the head on purpose, because there is no room above it under the
          // strip; the face box here comes from the whole person's box, hand and book included, so it is not a face then)
          const sideMode = await page.evaluate(() => !!document.querySelector('.fam-bubble.side:not([hidden])'));
          if (!sideMode && hit(bubbleBox, face)) problems.push('the bubble covers the face');
        }
        if (tooSmall < 18) problems.push(`bubble text ${tooSmall} px`);
        if (!m.clip) problems.push('no clip');
        await pic(page, `${day === 1 ? 'd1' : 'd2'}_${id}_greeting`);
      }
      // the button
      const sel = await famBtn(page);
      const s = await st(page);
      if (!sel) problems.push(`no family button (action ${s.action}, action2 ${s.action2})`);
      else {
        const b = await elBox(page, sel);
        const r = await assertReachable(page, [b], `${id} button`, { button: true, el: sel, min: 56, throws: false });
        problems.push(...r.problems);
        const label = await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? '', sel);
        if (!label.includes(LABEL[id])) problems.push(`button says "${label.trim()}", wanted ${LABEL[id]}`);
        if (s.action2 && !(s.action === 'family' || s.action2 === 'family')) problems.push('family button missing');
      }
      check(`(n) day ${day} ${id}: notices her, says one warm line (>= 18 px), shows its ${LABEL[id]} button inside the thumb zone (>= 56 px, reachable)`, !problems.length,
        `"${bubble}" after ${onset} s, ${tooSmall} px, bubble ${JSON.stringify(bubbleBox)}, button ${sel} ${JSON.stringify(sel ? await elBox(page, sel) : null)}${problems.length ? ' | ' + problems.join(' | ') : ''}`);

      // cooldown: stay put 8 s after the line is gone; no second hello
      {
        await play(page, 3.5);
        let again = 0;
        for (let i = 0; i < 32; i++) {
          await play(page, 0.25);
          const mm = (await fam(page)).find((x) => x.id === id);
          if (mm.bubble) again++;
        }
        check(`(n) day ${day} ${id}: does not greet again while she stands there (cooldown)`, again === 0, `${again} samples with a bubble in 8 s`);
      }

      // the action, pressed like the button (a real tap for the first, the hook for the rest); Lilah may
      // have toddled off in the 12 s since, so she walks up to whoever it is again
      for (let n = 0; n < 4 && !(await famBtn(page)); n++) {
        const mm = (await fam(page)).find((x) => x.id === id);
        await page.evaluate(([x, z]) => __lt.teleport(x, z), [mm.x + ax, mm.z + az]);
        await play(page, 0.5);
      }
      if (sel && (await famBtn(page))) {
        const real = id === ids[0];
        const clips = new Set(), hers = new Set();
        const before = await st(page);
        if (real) await tapEl(page, await famBtn(page)); else await page.evaluate((id) => __lt.press('family'), id);
        let tEnd = null;
        for (let i = 0; i < 90; i++) {   // 9 s in 0.1 s steps
          await play(page, 0.1);
          const mm = (await fam(page)).find((x) => x.id === id);
          clips.add(mm.clip);
          hers.add((await st(page)).player.clip);
          const scripted = await page.evaluate(() => __lt.scene.player.scripted);
          if (i === 21 || i === 28) await pic(page, `${day === 1 ? 'd1' : 'd2'}_${id}_action${i === 21 ? 'A' : 'B'}`);
          if (!scripted && i > 2) { tEnd = (i + 1) / 10; break; }
        }
        const m2 = (await fam(page)).find((x) => x.id === id);
        const pb = await page.evaluate(() => __lt.state().player);
        const p2 = [];
        if (tEnd === null || tEnd > 6) p2.push(`control back after ${tEnd ?? '> 9'} s (limit 6)`);
        if (!clips.has(hugs[id])) p2.push(`${id} never played ${hugs[id]} (${[...clips].join(',')})`);
        if (id === 'lilah' && !clips.has('jump')) p2.push('Lilah never jumped');
        const hh = m2.hit;
        if (!hh && id !== 'lilah') p2.push('no contact event recorded');
        else if (id === 'dad' && hh.hands > 0.25) p2.push(`hands ${hh.hands} m apart at the slap (limit 0.25)`);
        else if (id === 'lilah') { /* Play has no single contact point: the clap clip and the jump are checked above */ }
        else if (id !== 'dad' && hh.hands > 0.8) p2.push(`bodies ${hh.hands} m apart at the squeeze`);
        // control: the stick moves her
        await play(page, 0.5);
        const q0 = (await st(page)).player;
        let walked = 0, qa = q0;
        for (const dir of [-1, 1]) {   // south, then north (a table or wall may be in one way)
          await page.evaluate((dir) => __lt.stick(0, dir), dir);
          await play(page, 0.6);
          await page.evaluate(() => __lt.stick(0, 0));
          const q1 = (await st(page)).player;
          walked = Math.max(walked, Math.hypot(q1.x - qa.x, q1.z - qa.z));
          qa = q1;
        }
        if (walked < 0.15) p2.push('the stick does not move her after the action');
        if (id === 'dad') {
          await play(page, 2.5);
          const d2 = (await fam(page)).find((x) => x.id === 'dad');
          if (Math.hypot(d2.x - 1.58, d2.z + 2.28) > 0.2 || !/read_sit/.test(d2.clip)) p2.push(`Dad not back in his chair (${d2.x},${d2.z} ${d2.clip})`);
        }
        check(`(n) day ${day} ${id}: ${LABEL[id]} ${real ? 'with a real tap' : 'with the button hook'} ends in control within 6 s, plays ${hugs[id]}, and she can walk after`, !p2.length,
          `ended ${tEnd} s, hers ${[...hers].join(',')}, his ${[...clips].join(',')}, hit ${JSON.stringify(hh)}${p2.length ? ' | ' + p2.join(' | ') : ''}`);
      } else check(`(n) day ${day} ${id}: action`, false, 'no button to press');
      // walk away so the next member is not in reach
      await page.close();
    }
  }

  // ---- who is there on which day
  for (const [day, want] of [[1, 3], [2, 5], [3, 3], [4, 3], [5, 5]]) {
    const { page, ok } = await open(day);
    const ids = (await fam(page)).map((m) => m.id);
    const grand = ids.includes('djadju') && ids.includes('babcia');
    check(`(n) day ${day}: ${want === 5 ? 'Djadju and Babcia are visiting' : 'no grandparents'}`, ok && ids.length === want && grand === (want === 5), ids.join());
    if (day === 2) {
      // the visit picture
      await page.evaluate(() => __lt.teleport(-1.0, -3.0));
      await play(page, 2.5);
      await pic(page, 'd2_visit');
    }
    await page.close();
  }

  // ---- buttons: a station's button and the elf's are never replaced; two at most
  {
    const { page, ok } = await open(1);
    const probs = [];
    const stations = await page.evaluate(() => __lt.stations());
    const byId = Object.fromEntries(stations.map((x) => [x.id, x]));
    const near = { cook: 'mom', tree: 'dad', piano: 'lilah' };
    for (const [sid, who] of Object.entries(near)) {
      const stn = byId[sid];
      if (!stn) { probs.push(`no station ${sid}`); continue; }
      await page.evaluate(([x, z]) => __lt.teleport(x, z), stn.pos);
      await play(page, 0.8);
      const s = await st(page);
      const m = (await fam(page)).find((x) => x.id === who);
      const sel = s.action === 'station' ? '.action:not(.station2)' : s.action2 === 'station' ? '.station2' : null;
      if (!sel) { probs.push(`${sid}: no station button (${s.action} + ${s.action2}), ${who} ${Math.hypot(m.x - stn.pos[0], m.z - stn.pos[1]).toFixed(2)} m away`); continue; }
      const b = await elBox(page, sel);
      const r = await assertReachable(page, [b], `${sid} button`, { button: true, el: sel, min: 56, throws: false });
      probs.push(...r.problems.map((p) => `${sid}: ${p}`));
      await pic(page, `buttons_${sid}_${who}`);
      await tapEl(page, sel);
      await play(page, 2.5);
      const a = await active(page);
      if (a?.id !== sid) probs.push(`${sid}: tapping its button started ${a?.id ?? 'nothing'}`);
      await tapEl(page, '.back');
      await play(page, 2.5);
      if ((await active(page)) !== null) probs.push(`${sid}: back did not leave`);
      await page.evaluate(() => __lt.teleport(-2, -1));
      await play(page, 0.5);
    }
    check('(n) day 1: the cook, tree and piano buttons show next to Mom, Dad and Lilah and start their station', ok && !probs.length, probs.join(' | ') || 'cook / tree / piano ok');
    await page.close();
  }
  {
    // Gumdrop next to Dad: ONE button; "Found" comes first (it beats a hello), then Dad's High five on the same button
    const { page } = await open(1);
    const problems = [];
    const dad = (await fam(page)).find((x) => x.id === 'dad');
    await page.evaluate(([x, z]) => { __lt.scene.elf.object.position.set(x, 0.5, z); __lt.teleport(x, z + 0.2); }, [dad.x - 0.3, dad.z + 1.0]);
    await play(page, 1);
    let s = await st(page);
    const d1 = (await fam(page)).find((x) => x.id === 'dad');
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.action, .station2')].filter((e) => e.offsetParent !== null && !e.hidden).length);
    if (s.action !== 'found' || s.action2) problems.push(`elf + Dad: buttons ${s.action} + ${s.action2}, wanted found alone (Dad ${d1.button})`);
    else {
      const n = await shown();
      if (n !== 1) problems.push(`${n} action buttons showing`);
      const main = await elBox(page, '.action');
      const r = await assertReachable(page, [main], 'elf+dad .action', { button: true, el: '.action', min: 56, throws: false });
      problems.push(...r.problems);
      await pic(page, 'buttons_elf_dad');
      await tapEl(page, '.action');
      await play(page, 2);
      if (!(await st(page)).elf.found) problems.push('Found did not find Gumdrop');
      await page.evaluate(([x, z]) => __lt.teleport(x, z), [dad.x - 0.5, dad.z + 0.9]);
      await play(page, 0.8);
      s = await st(page);
      if (s.action !== 'family') problems.push(`after Found the button is ${s.action}, wanted Dad's family button`);
      else {
        await tapEl(page, '.action');
        await play(page, 6);
        if ((await page.evaluate(() => __lt.scene.player.scripted))) problems.push('High five did not end');
      }
    }
    check('(n) Gumdrop next to Dad: one button, Found first and then High five; reachable, both work', !problems.length, problems.join(' | ') || 'ok');
    await page.close();
  }
  {
    // elf + a station + family: still ONE button (Found); the others wait their turn
    const { page } = await open(1);
    const problems = [];
    const stn = (await page.evaluate(() => __lt.stations())).find((x) => x.id === 'tree');
    await page.evaluate(([x, z]) => { __lt.scene.elf.object.position.set(x, 0.5, z); __lt.teleport(x, z); }, stn.pos);
    await play(page, 1);
    const s = await st(page);
    if (s.action !== 'found' || s.action2) problems.push(`elf + station + Dad: buttons ${s.action} + ${s.action2}, wanted found alone`);
    const count = await page.evaluate(() => [...document.querySelectorAll('.action, .station2')].filter((e) => e.offsetParent !== null && !e.hidden).length);
    if (count !== 1) problems.push(`${count} buttons showing`);
    check('(n) elf + station + family in reach: one button (Found), the others wait', !problems.length, problems.join(' | ') || `${s.action}`);
    await page.close();
  }

  // ---- not in her way: walking straight through where each stands is never blocked
  {
    const { page } = await open(1);
    const problems = [];
    for (const id of ['mom', 'lilah']) {
      const m = (await fam(page)).find((x) => x.id === id);
      await page.evaluate(([x, z]) => __lt.teleport(x, z + 2.0), [m.x, m.z]);
      await play(page, 0.3);
      await page.evaluate(() => __lt.stick(0, 1));      // north
      let moved = 0, last = (await st(page)).player;
      for (let i = 0; i < 30; i++) {
        await play(page, 0.1);
        const p = (await st(page)).player;
        moved += Math.hypot(p.x - last.x, p.z - last.z);
        last = p;
      }
      await page.evaluate(() => __lt.stick(0, 0));
      if (moved < 1.2) problems.push(`${id}: she moved only ${moved.toFixed(2)} m in 3 s walking up to and past them`);
    }
    check('(n) no hard collision: she walks straight up to and past Mom and Lilah', !problems.length, problems.join(' | ') || 'moved freely');
    await page.close();
  }
}

// ------------------------------------------------------------------ (w) wardrobe and decorations
if (only.includes('w')) {
  // "make it yours" in her bedroom (docs/WARDROBE.md), with real touches on the reference phone:
  // the wardrobe and the easel open from the station button at their spot, every tab, swatch and
  // slot button is in the thumb zone and 56 px or more, a free thing goes on and stays after a
  // reload, a locked one does not and says how many stars are missing, stars unlock everything,
  // every decoration slot changes the room and survives a reload, leaving gives the home buttons
  // back, and with a hat on she still sleeps and sits in the car
  const fs = await import('node:fs');
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const pic = async (page, name) => {
    if (!shots) return;
    await page.evaluate(() => __lt.tick(0, true));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${shots}/${name}.png` });
  };
  const { page, log } = await fresh('');   // saving on (each page has its own storage)
  const views = () => page.evaluate(() => __lt.views());
  const lay = await layout(page);
  const touch = async (b) => {
    const c = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
    await page.touchscreen.tap(c.x, c.y);
    await play(page, 0.1);
  };
  const find = (v, id, tab) => v.buttons.find((b) => b.id === id && (!tab || b.tab === tab));
  // Dec 19 button map (docs/INTERACTION.md section 0): the swatch rows sit above the slot row (the ✕ and the action
  // button own the bottom 30 %), so they must be inside the play rect + thumb zone, not only the thumb zone
  const reach = async (bs, label) => (await assertReachable(page, bs.map((b) => ({ ...b, name: `${b.tab}/${b.id}` })), label, { above: true, el: '.wr-panel', min: 56, throws: false })).problems;
  const calm = () => page.evaluate(() => document.querySelector('.hud').classList.contains('calm'));
  const reload = async () => {
    await page.reload();
    await page.waitForFunction(() => window.__lt);
    await page.evaluate(() => __lt.ready);
    await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.5, false); });
    await play(page, 0.5);
  };
  /** Walk to a spot, tap the station button for real; returns the problems. */
  const openAt = async (id) => {
    const v = await views();
    const spot = v.spots.find((s) => s.id === id);
    if (!spot) return [`no ${id} spot`];
    await page.evaluate(([x, z]) => __lt.teleport(x, z), spot.pos);
    await play(page, 0.6);
    const s = await st(page);
    const sel = s.action === 'station' ? '.action:not(.station2)' : s.action2 === 'station' ? '.station2' : null;
    if (!sel) return [`at the ${id} spot the buttons are ${s.action} + ${s.action2}, no station button`];
    const b = await elBox(page, sel);
    const r = await assertReachable(page, [b], `${id} button`, { button: true, el: sel, min: 56, throws: false });
    await touch(b);
    await play(page, 3);
    const v2 = await views();
    return [...r.problems, ...(v2.phase === 'open' && v2.view === id ? [] : [`the ${id} view did not open (${v2.phase} ${v2.view})`])];
  };
  /** Tap the view's own back button; the normal home buttons must come back. */
  const leave = async (id) => {
    const v = await views();
    const back = find(v, 'back');
    if (!back) return ['no back button'];
    await touch(back);
    await play(page, 1.2);
    const v2 = await views();
    const s = await st(page);
    const problems = [];
    if (v2.phase !== 'closed') problems.push(`still ${v2.phase}`);
    if (await calm()) problems.push('the counters are still hidden');
    if (await page.evaluate(() => !!document.querySelector('.wr-panel'))) problems.push('the panel is still up');
    if (s.action !== 'station' && s.action2 !== 'station') problems.push(`the ${id} button did not come back (${s.action} + ${s.action2})`);
    // the joystick works again
    const p0 = s.player;
    await page.evaluate(() => __lt.stick(1, 0));
    await play(page, 0.6);
    await page.evaluate(() => __lt.stick(0, 0));
    const p1 = (await st(page)).player;
    if (Math.hypot(p1.x - p0.x, p1.z - p0.z) < 0.3) problems.push('the joystick does not move her');
    return problems;
  };

  // ---- the wardrobe opens from the bedroom
  let problems = await openAt('wardrobe');
  const opened = !problems.length;
  check('(w) the wardrobe opens from the bedroom with the station button, tapped for real', opened, problems.join(' | ') || 'Dress up -> open');

  // ---- every tab and swatch on screen, 56 px or more; a picture of each tab
  problems = [];
  let count = 0;
  for (const tab of ['outfit', 'head', 'extra']) {
    let v = await views();
    const t = find(v, 'tab-' + tab);
    if (!t) { problems.push(`no ${tab} tab`); continue; }
    await touch(t);
    v = await views();
    if (v.tab !== tab) problems.push(`the ${tab} tab did not open`);
    problems.push(...(await reach(v.buttons, `wardrobe ${tab}`)));
    count += v.buttons.length;
    await pic(page, `w-wardrobe-${tab}`);
  }
  check('(w) every wardrobe tab and swatch is above the slot row, not covered, 56 px or more', opened && !problems.length, problems.slice(0, 4).join(' | ') || `${count} buttons over 3 tabs`);

  // ---- a free item goes on (and an outfit), and they stay on after a reload
  problems = [];
  {
    let v = await views();
    await touch(find(v, 'tab-head'));
    v = await views();
    const bow = find(v, 'head_bow', 'head');
    if (!bow || bow.locked) problems.push('the bow is not free');
    else await touch(bow);
    await touch(find(await views(), 'tab-outfit'));
    const xmas = find(await views(), 'christmas', 'outfit');
    if (!xmas || xmas.locked) problems.push('the Christmas outfit is not free');
    else await touch(xmas);
    await play(page, 1);
    v = await views();
    if (v.look.head !== 'head_bow' || v.saved.head !== 'head_bow') problems.push(`bow not on (${JSON.stringify(v.look)})`);
    if (v.look.outfit !== 'christmas' || v.saved.outfit !== 'christmas') problems.push(`outfit not christmas (${JSON.stringify(v.look)})`);
    if (v.shown.head !== true) problems.push('the bow is not showing');
    await reload();
    const w = await page.evaluate(() => __lt.wearing());
    if (w?.look?.head !== 'head_bow' || w?.look?.outfit !== 'christmas' || w?.shown?.head !== true) problems.push(`after a reload she wears ${JSON.stringify(w)}`);
  }
  check('(w) a free hat and outfit go on with a tap and are still on after a reload', !problems.length, problems.join(' | ') || 'bow + Christmas set, kept');

  // ---- a locked item does not go on and says how many stars are missing
  problems = [];
  {
    problems.push(...(await openAt('wardrobe')));
    await touch(find(await views(), 'tab-head'));
    let v = await views();
    const locked = v.buttons.find((b) => b.locked && b.tab === 'head');
    const stars = (await st(page)).stars;
    if (!locked) problems.push('nothing is locked at 0 stars');
    else {
      await touch(locked);
      v = await views();
      const want = await page.evaluate((id) => fetch('models/wardrobe_items.json').then((r) => r.json()).then((j) => j.items.find((i) => i.id === id).stars), locked.id);
      const n = want - stars;
      if (v.look.head === locked.id) problems.push(`${locked.id} went on while locked`);
      if (v.said !== (n === 1 ? '1 more star!' : `${n} more stars!`)) problems.push(`it said ${JSON.stringify(v.said)}, wanted ${n} more stars`);
      // she can see what she is saving up for: the picture of a locked item is at least 65 % opaque and has its star number on top
      const lk = await page.evaluate(() => {
        const out = [];
        for (const b of document.querySelectorAll('#game .wr-sw.locked')) {
          const pic = b.querySelector('.wr-pic'), badge = b.querySelector('.wr-lock');
          out.push({ opacity: Number(getComputedStyle(pic).opacity), badge: badge ? badge.textContent.trim() : null });
        }
        return out;
      });
      if (!lk.length) problems.push('no locked swatch in the DOM');
      for (const x of lk) {
        if (x.opacity < 0.65) problems.push(`a locked picture is washed out (opacity ${x.opacity})`);
        if (!x.badge || !/\d/.test(x.badge)) problems.push('a locked swatch has no star number');
      }
      await play(page, 0.15);
      await pic(page, 'w-locked');
    }
  }
  check('(w) a locked item wiggles, stays off and says how many stars are missing', !problems.length, problems.join(' | ') || (await views()).said);

  // ---- with stars set high everything unlocks; dragging turns her
  problems = [];
  {
    await page.evaluate(() => __lt.setStars(60));
    problems.push(...(await leave('wardrobe')));
    problems.push(...(await openAt('wardrobe')));
    let locked = 0, news = 0;
    for (const tab of ['outfit', 'head', 'extra']) {
      await touch(find(await views(), 'tab-' + tab));
      const v = await views();
      locked += v.buttons.filter((b) => b.locked).length;
      news += v.buttons.filter((b) => b.isNew).length;
    }
    if (locked) problems.push(`${locked} still locked at 60 stars`);
    if (!news) problems.push('no "New!" tags on what just opened');
    const cap = find(await views(), 'back_wings', 'extra');
    if (cap) await touch(cap);
    await play(page, 1);
    if ((await views()).look.extra !== 'back_wings') problems.push('the wings did not go on');
    // a drag across her turns her
    const t0 = (await views()).turn;
    const y = lay.playRect.y + lay.playRect.h * 0.5;
    const a = toClient(lay, lay.width * 0.3, y), b = toClient(lay, lay.width * 0.7, y);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(a.x + ((b.x - a.x) * i) / 8, a.y); await play(page, 0.03); }
    await page.mouse.up();
    const t1 = (await views()).turn;
    if (Math.abs(t1 - t0) < 0.5) problems.push(`a drag turned her only ${(t1 - t0).toFixed(2)} rad`);
  }
  check('(w) with 60 stars everything is open (with "New!" tags) and a drag turns her', !problems.length, problems.join(' | ') || 'all open, wings on, she turns');

  // ---- leaving the wardrobe gives the home buttons back
  problems = await leave('wardrobe');
  check('(w) leaving the wardrobe gives the normal home buttons and the joystick back', !problems.length, problems.join(' | ') || 'buttons back, she walks');

  // ---- the decorate view: every slot changes the room and survives a reload
  problems = [];
  const decorFirst = await page.evaluate(() => __lt.decor());
  if (!decorFirst) problems.push('no decorations loaded');
  problems.push(...(await openAt('decorate')));
  await pic(page, 'w-decorate-before');
  const picks = {};
  if (decorFirst) {
    let reachProblems = [];
    for (const slot of decorFirst.map((d) => d.slot)) {
      let v = await views();
      const sb = find(v, 'slot-' + slot);
      if (!sb) { problems.push(`no ${slot} slot button`); continue; }
      await touch(sb);
      v = await views();
      reachProblems.push(...(await reach(v.buttons, `decorate ${slot}`)));
      const choices = v.buttons.filter((b) => b.tab === slot && b.id !== 'back' && !b.id.startsWith('slot-'));
      const pick = choices[choices.length - 1];
      if (!pick || pick.locked) { problems.push(`${slot}: nothing open to pick`); continue; }
      await touch(pick);
      await play(page, 0.5);
      const d = (await page.evaluate(() => __lt.decor())).find((x) => x.slot === slot);
      picks[slot] = pick.id;
      if (d.choice !== pick.id) problems.push(`${slot}: ${d.choice} is up, wanted ${pick.id}`);
      if (d.shown.some((x) => !x)) problems.push(`${slot}: ${pick.id} is not showing`);
      if (d.hidden.some((x) => !x)) problems.push(`${slot}: what ${pick.id} replaces is still showing`);
      if (d.tinted === false) problems.push(`${slot}: the bed cover is not recoloured`);
    }
    problems.push(...reachProblems);
    await play(page, 0.6);
    await pic(page, 'w-decorate-after');
    problems.push(...(await leave('decorate')));
    await reload();
    const after = await page.evaluate(() => __lt.decor());
    for (const d of after) {
      if (picks[d.slot] && d.choice !== picks[d.slot]) problems.push(`after a reload ${d.slot} is ${d.choice}, not ${picks[d.slot]}`);
      if (d.shown.some((x) => !x) || d.hidden.some((x) => !x)) problems.push(`after a reload ${d.slot} is not fully up`);
    }
  }
  check('(w) each decoration slot changes the room with a tap (buttons reachable) and survives a reload', !problems.length, problems.slice(0, 5).join(' | ') || JSON.stringify(picks));

  // ---- with a hat on she still sleeps and sits in the car seat pose (the hat comes off lying down)
  problems = [];
  {
    const w0 = await page.evaluate(() => __lt.wearing());
    if (w0?.look?.head !== 'head_bow') problems.push(`she is not wearing the bow (${JSON.stringify(w0?.look)})`);
    for (const [clip, head, back] of [['sleep', false, false], ['drive', true, false], ['sit', true, false], ['walk', true, true]]) {
      const r = await page.evaluate((clip) => {
        const a = __lt.scene.player.actor;
        a.rest = clip;
        a.play(clip, 1, 0);
        for (let i = 0; i < 10; i++) __lt.tick(1 / 30, false);
        const w = __lt.wearing();
        a.rest = 'idle';
        a.play('idle', 1, 0);
        return { clip: a.has(clip), shown: w.shown };
      }, clip);
      if (!r.clip) continue;
      if (r.shown.head !== head) problems.push(`${clip}: hat ${r.shown.head ? 'shows' : 'hidden'}`);
      if (r.shown.back !== null && r.shown.back !== back) problems.push(`${clip}: back item ${r.shown.back ? 'shows' : 'hidden'}`);
    }
    // good night still works with the hat on
    const s0 = await st(page);
    const bed = await page.evaluate(() => __lt.house().spawns.bed);
    await page.evaluate(() => { __lt.scene.findElf(); });
    await play(page, 2);
    await page.evaluate(([x, z]) => __lt.teleport(x, z), [bed[0], bed[2]]);
    await play(page, 0.3);
    const night = await page.evaluate(() => __lt.press('goodnight'));
    await waitSwitch(page);
    const s1 = await st(page);
    if (!night || s1.day !== s0.day + 1) problems.push(`good night with a hat: pressed ${night}, day ${s0.day} -> ${s1.day}`);
    const w1 = await page.evaluate(() => __lt.wearing());
    if (w1?.look?.head !== 'head_bow') problems.push('the next morning the hat is gone');
  }
  check('(w) with a hat on she still sleeps (hat off lying down) and sits in the car seat pose', !problems.length, problems.join(' | ') || 'sleep: off, drive/sit: on, good night ok');

  const errs = realErrors(log).filter((e) => !/GL Driver|GPU stall/.test(e) && !e.includes('[art]'));
  check('(w) no console errors in the wardrobe and decorate views', !errs.length, errs.slice(0, 3).join(' | '));
  await page.close();
}

if (only.includes('x')) {
  // Gumdrop never sits in front of a station's target: for every elf spot (every elf day is one spot) in a station's room within 2.2 m of its work,
  // that station is run with real touches and every step's target must be in plain view and tappable
  // (the elf steps out of the picture for a close-up, like the family; the tree on day 2 had the elf's body over step 6)
  const probe = await fresh('nosave=1');
  const spots = await probe.page.evaluate(() => __lt.house().elfSpots.map((e) => ({ id: e.id, room: e.room, x: e.pos[0], z: e.pos[2] })));
  const stations = await probe.page.evaluate(() => __lt.stations().map((s) => ({ id: s.id, room: s.room, x: s.focus[0], z: s.focus[2] })));
  await probe.page.close();
  const near = [];
  for (const sp of spots) for (const stn of stations) if (sp.room === stn.room && Math.hypot(sp.x - stn.x, sp.z - stn.z) < 2.2) near.push([sp.id, stn.id]);
  check('(x) there are elf spots near stations to test (tree, tidy, piano, ...)', near.length >= 3 && near.some(([, id]) => id === 'tree'), near.map((n) => n.join('@')).join(', '));
  for (const [spot, id] of near) {
    const { page, log } = await fresh(`nosave=1&day=2&elf=${spot}`);
    const here = await st(page);
    const r = await fingerRun(page, id, 'phone');
    check(`(x) elf at ${spot}, station ${id}: every step's target is in plain view and tappable`, here.elf.spot === spot && !r.problems.length && r.ended,
      `${r.steps} steps, ${r.gestures} gestures${r.problems.length ? ' | ' + r.problems.slice(0, 4).join(' | ') : ''}`);
    const errs = realErrors(log).filter((e) => !/GL Driver|GPU stall/.test(e) && !e.includes('[art]'));
    if (errs.length) check(`(x) elf at ${spot}, station ${id}: no console errors`, false, errs.slice(0, 3).join(' | '));
    await page.close();
  }
}

if (only.includes('y')) {
  // Baxter the tutorial and guide, the shimmer (docs/INTERACTION.md). The hook-driven suites switch these off;
  // here they are on (?assist=1). Smoke checks only.
  // (1) the shimmer: on a chore not done today; gone once it is done; back the next day
  {
    const { page } = await fresh('nosave=1');
    const sh = () => page.evaluate(() => __lt.shimmer().filter((x) => x.on).map((x) => x.id));
    await tick(page, 0.5);
    const s0 = await sh();
    await page.evaluate(() => __lt.startStation('bed'));
    for (let i = 0; i < 80; i++) {
      await tick(page, 0.4);
      const a = await active(page);
      if (!a || a.phase === 'free') break;
      if (a.phase === 'steps') await page.evaluate(() => __lt.stationStep());
    }
    await page.evaluate(() => __lt.press('back'));
    await tick(page, 3);
    const s1 = await sh();
    await playDay(page);
    await tick(page, 1);
    const s2 = await sh();
    check('(y) the shimmer: on "Make the bed" before, gone once the bed is made, back the next day', s0.includes('st:bed') && !s1.includes('st:bed') && s2.includes('st:bed'), `before ${s0.includes('st:bed')}, after ${s1.includes('st:bed')}, next day ${s2.includes('st:bed')} (${s0.length} sparkles)`);
    await page.close();
  }
  // (2) the tutorial: starts on the first Play, a real tap on Skip ends it, and it is never shown again (reload)
  {
    const { page, log } = await openGame(browser, base, { query: 'assist=1' });
    await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
    let t = null;
    for (let i = 0; i < 60; i++) { await tick(page, 0.25); t = await page.evaluate(() => __lt.tutorial()); if (t.step !== 'done' && t.skip) break; }
    const started = t.step !== 'done' && !!t.skip && !t.done;
    if (t.skip) {
      // Skip sits in the top band (top right, where the jobs pill is when no tutorial is on): in the band, 56 px+, not covered
      const lay = await layout(page);
      const c = toClient(lay, t.skip.x + t.skip.w / 2, t.skip.y + t.skip.h / 2);
      const b = t.skip, tb = lay.topBand;
      const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.tut-skip'), [c.x, c.y]);
      const inBand = b.x >= tb.x - 0.5 && b.y >= tb.y - 0.5 && b.x + b.w <= tb.x + tb.w + 0.5 && b.y + b.h <= tb.y + tb.h + 0.5;
      check('(y) the tutorial Skip button is in the top band, 56 px+, not covered', inBand && Math.min(b.w, b.h) >= 56 && hit, `skip ${JSON.stringify(b)}, band ${JSON.stringify(tb)}, hit ${hit}`);
      await page.mouse.click(c.x, c.y);
    }
    await tick(page, 0.5);
    const t1 = await page.evaluate(() => __lt.tutorial());
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('little-town-save-v1') ?? '{}').tutorialDone === true);
    check('(y) the tutorial starts on the first Play (Baxter, a Skip button) and a real tap on Skip ends it, saved', started && t1.step === 'done' && t1.done && !t1.skip && saved, `${JSON.stringify(t)} -> ${JSON.stringify(t1)}, saved ${saved}`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__lt);
    await page.evaluate(() => __lt.ready);
    await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
    await tick(page, 4);
    const t2 = await page.evaluate(() => __lt.tutorial());
    check('(y) after a reload the tutorial is not shown again', t2.step === 'done' && !t2.skip && !(t2.log ?? []).length, JSON.stringify(t2));
    // (3) the guide, on the cookie quest at "Bake new cookies" (after a reload; the shoe quest has Baxter acting
    // guilty by Babcia instead, and quest acting comes first): he heads for the stove, paw prints lie on his way and
    // clear, a tap on the strip calls him
    await page.evaluate(() => __lt.setQuests({ active: { id: 'cookies', step: 2, got: [], replay: false, day: 1 } }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__lt);
    await page.evaluate(() => __lt.ready);
    await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
    await tick(page, 1);
    await page.evaluate(() => __lt.teleport(-5.3, -3.4));   // the bedroom, far from the kitchen
    // following him is optional (docs/INTERACTION.md "Tap Baxter for help"): he does not lead by himself; a real tap
    // on him opens his card, and a real tap on "Show me!" sets him off
    await tick(page, 3);
    const gIdle = await page.evaluate(() => __lt.guide());
    let hb = null;
    for (let i = 0; i < 10 && !hb; i++) { hb = (await page.evaluate(() => __lt.help())).baxter; if (!hb) await tick(page, 0.5); }
    if (hb) { const lay = await layout(page); const c = toClient(lay, hb.x + hb.w / 2, hb.y + hb.h / 2); await page.mouse.click(c.x, c.y); }
    await tick(page, 0.3);
    await page.waitForTimeout(450);   // the card's pop-in (CSS, real time)
    const h1 = await page.evaluate(() => __lt.help());
    const show = await page.evaluate(() => { const r = document.querySelector('.bx-help .show')?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; });
    if (show) await page.mouse.click(show.x, show.y);
    await tick(page, 0.2);
    const h2 = await page.evaluate(() => __lt.help());
    check('(y) Baxter does not lead by himself; a real tap on him opens his help card (what is next), "Show me!" sets him off',
      gIdle.asked === 'no' && gIdle.mode !== 'lead' && h1.open && !!h1.text && !!show && show.h >= 56 && !h2.open && h2.last === 'show' && (await page.evaluate(() => __lt.guide())).asked === 'show',
      `before ${gIdle.mode}/${gIdle.asked}, box ${JSON.stringify(hb)}, card ${JSON.stringify(h1)}, show ${JSON.stringify(show)}, after ${JSON.stringify(h2)}`);
    let g0 = null;
    for (let i = 0; i < 20; i++) { await tick(page, 0.5); g0 = await page.evaluate(() => __lt.guide()); if (g0.target && g0.mode === 'lead') break; }
    const tgt = g0.target;
    const d = (g) => (tgt ? Math.hypot(g.dog.x - tgt.x, g.dog.z - tgt.z) : Infinity);
    let g1 = g0, maxPrints = 0;
    for (let i = 0; i < 40 && g1.mode !== 'sit'; i++) {
      // she follows him
      const p = (await st(page)).player;
      const dx = g1.dog.x - p.x, dz = g1.dog.z - p.z, l = Math.hypot(dx, dz) || 1;
      await page.evaluate(([x, y]) => __lt.stick(x, y), l > 1.2 ? [dx / l, -dz / l] : [0, 0]);
      await tick(page, 0.5);
      g1 = await page.evaluate(() => __lt.guide());
      maxPrints = Math.max(maxPrints, g1.prints);
    }
    await page.evaluate(() => __lt.stick(0, 0));
    check('(y) the guide: Baxter leads her to the quest\'s next thing (the stove) and sits there', !!tgt && tgt.name.startsWith('station:cook') && d(g1) < d(g0) && d(g1) < 2.6 && g1.mode === 'sit', `target ${JSON.stringify(tgt)}, ${d(g0).toFixed(1)} -> ${d(g1).toFixed(1)} m, mode ${g0.mode} -> ${g1.mode}`);
    await tick(page, 12);
    const g2 = await page.evaluate(() => __lt.guide());
    check('(y) the guide: paw prints lie on his way and fade once he sits', maxPrints >= 3 && g2.prints <= 2, `max ${maxPrints}, 12 s later ${g2.prints}`);
    // the strip: a real tap calls him
    await page.waitForTimeout(500);   // the strip's pop-in (CSS, real time)
    const q = await page.evaluate(() => __lt.quests().home);
    if (q?.stripBox) {
      const lay = await layout(page);
      const c = toClient(lay, q.stripBox.x + q.stripBox.w / 2, q.stripBox.y + q.stripBox.h / 2);
      await page.mouse.click(c.x, c.y);
      await tick(page, 0.3);
    }
    const ev = (await page.evaluate(() => __lt.quests().home))?.events ?? [];
    check('(y) a real tap on the quest strip calls Baxter (whistle)', ev.includes('whistle'), `strip ${JSON.stringify(q?.stripBox)}, events ${ev.slice(-4)}`);
    const errs = realErrors(log).filter((e) => !/GL Driver|GPU stall/.test(e) && !e.includes('[art]'));
    check('(y) no console errors in the tutorial and the guide', !errs.length, errs.slice(0, 3).join(' | '));
    await page.close();
  }
  // (4) starting over (docs/INTERACTION.md "Play again and Start over"): a real tap on a finished quest's "Play again"
  // on the jobs card restarts it at step 1 as a replay; the title's Start over wipes the game only after a 2 s hold
  {
    const { page, log } = await openGame(browser, base, { query: '' });
    const tapSel = async (sel) => { const b = await page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel); if (b) await page.mouse.click(b.x, b.y); return !!b; };
    await page.evaluate(() => { __lt.setQuests({ done: ['pierogi', 'shoe', 'cookies'], times: { pierogi: 1, shoe: 1, cookies: 1 }, keepsakes: ['keep_pierogi', 'keep_shoe', 'keep_cookie'], active: null }); __lt.setStars(7); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__lt);
    await page.evaluate(() => __lt.ready);
    await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
    await tick(page, 2);
    await page.evaluate(() => __lt.press('jobs'));
    await page.waitForTimeout(450);   // the card's 0.4 s "drop" entrance (real time): measure the button where it ends up
    const tapped = await tapSel('.qgrid [data-quest="cookies"][data-what="again"]');
    await tick(page, 1);
    const q = await page.evaluate(() => __lt.quests());
    check('(y) a real tap on "Play again" (jobs card) restarts the finished cookie quest at its first step, as a replay',
      tapped && q.active?.id === 'cookies' && q.active.step === 0 && q.active.replay === true, `tapped ${tapped}, active ${JSON.stringify(q.active)}`);
    // Start over: open the card on the title, a 1 s hold does nothing, a 2 s hold clears the save (day 1, tutorial again)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__lt);
    await page.evaluate(() => __lt.ready);
    await tapSel('.title-reset');
    const w = await page.evaluate(() => { const r = document.querySelector('.reset-card .wipe')?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    let short = null, wiped = null;
    if (w) {
      await page.mouse.move(w.x, w.y);
      await page.mouse.down();
      await page.waitForTimeout(1000);
      await page.mouse.up();
      short = await page.evaluate(() => ({ card: __lt.resetCard(), saved: !!localStorage.getItem('little-town-save-v1') }));
      await page.mouse.down();
      const nav = page.waitForNavigation({ timeout: 20000 }).catch(() => null);
      await page.waitForTimeout(2600);
      await nav;
      await page.waitForFunction(() => window.__lt);
      await page.evaluate(() => __lt.ready);
      wiped = await page.evaluate(() => ({ save: localStorage.getItem('little-town-save-v1'), day: __lt.state().day, stars: __lt.state().stars }));
    }
    check('(y) Start over (title): a 1 s hold keeps the game; a 2 s hold clears the save and starts day 1 with 0 stars',
      !!short && short.card.open && short.saved && !!wiped && wiped.save === null && wiped.day === 1 && wiped.stars === 0, `card ${!!w}, 1 s ${JSON.stringify(short)}, 2 s ${JSON.stringify(wiped)}`);
    const errs = realErrors(log).filter((e) => !/GL Driver|GPU stall/.test(e) && !e.includes('[art]'));
    check('(y) no console errors in Play again and Start over', !errs.length, errs.slice(0, 3).join(' | '));
    await page.close();
  }
}

await browser.close();
srv?.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
