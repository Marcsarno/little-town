// End-to-end flow in the FULL game (no ?place=), real models, real taps. Exit code 1 on any failure.
//   npm run build && node tools/tests/flow.mjs --dist dist [--shots <dir>]
// a: home -> play -> out by the garage door -> pick the jeep -> town
// b: drive to the squishy shop, tap "Go in", the free go, "Bye!" -> back in the town at its parking spot
// c: drive to the school, "Go in", play the lesson with real taps, Done -> next 'home' (records where she ends up)
// d: no console errors anywhere
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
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
const shot = async (page, name) => {
  if (!shots) return;
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
};
const st = (page) => page.evaluate(() => __lt.state());
const where = (page) => page.evaluate(() => __lt.where());
const dataPlace = (page) => page.evaluate(() => document.querySelector('#game').dataset.place ?? null);
const tick = (page, s) => page.evaluate(async (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { __lt.tick(1 / 60, false); await null; } }, s);
async function waitSwitch(page) {
  return page.evaluate(async () => {
    for (let i = 0; i < 40 && !__lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 1500 && __lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 20; i++) __lt.tick(1 / 60, false);
    return !__lt.state().switching;
  });
}
const driveTo = (page, id, maxS = 150) => page.evaluate(([id, maxS]) => {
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
/** Arrive at a place, tap the real "Go in" button, wait for the switch. */
async function goIn(page, id) {
  const r = await driveTo(page, id);
  await tick(page, 1.5);
  const s = await st(page);
  await shot(page, 'arrived-' + id);
  const at = await page.evaluate(() => __town.actionAt());
  await page.mouse.click(at.x, at.y);
  await tick(page, 3);
  const ok = await waitSwitch(page);
  return { r, s, ok, w: await where(page), place: await dataPlace(page) };
}
const click = async (page, name, id) => { const p = await page.evaluate(([n, i]) => __squishy_shop.at(n, i), [name, id]); await page.mouse.click(p.x, p.y); };
const tickUntil = (page, mode, maxS = 8) => page.evaluate(async ([mode, maxS]) => {
  let t = 0;
  while (__lt.state().mode !== mode && t < maxS) { __lt.tick(1 / 60, false); t += 1 / 60; await null; }
  return { mode: __lt.state().mode, t };
}, [mode, maxS]);
async function tap(page, selector) {
  const p = await page.evaluate((s) => __school.at(s), selector);
  if (!p) throw new Error('nothing to tap: ' + selector);
  await page.mouse.click(p.x, p.y);
  await tick(page, 0.35);
}

const { page, log } = await openGame(browser, srv.url, { query: 'nosave=1&scale=2', scale: 2 });
const rec = {};
try {
  // ---------------------------------------------------------------- (a) home -> town
  await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.5, false); });
  const h0 = await st(page);
  const w0 = await where(page);
  await shot(page, 'home-start');
  await page.evaluate(() => { void __lt.goOut('garage_door', true); });
  await waitSwitch(page);
  await tick(page, 0.3);
  const picker = await st(page);
  await page.evaluate(() => __town.pickCar('jeep'));
  await tick(page, 1);
  const t0 = await st(page);
  const w1 = await where(page);
  await shot(page, 'town-after-jeep');
  check('(a) home -> garage door -> jeep -> town (data-place town, jeep, driving)',
    w0.at === 'home' && w1.at === 'town' && w1.from === 'home' && w1.door === 'garage_door' && (await dataPlace(page)) === 'town' && picker.picker === true && t0.car?.id === 'jeep' && t0.mode === 'drive',
    `home ${w0.at}, now ${JSON.stringify(w1)}, picker ${picker.picker}, car ${t0.car?.id}, mode ${t0.mode}`);

  // ---------------------------------------------------------------- (b) squishy shop
  const starsHome0 = h0.stars, sqHome0 = h0.squishies;
  const gi = await goIn(page, 'squishy_shop');
  check('(b) drove to the squishy shop and arrived with "Go in"', gi.s.at === 'squishy_shop' && gi.s.mode === 'out' && gi.s.action === 'goin', `at ${gi.s.at}, mode ${gi.s.mode}, action ${gi.s.action}, drive ${gi.r.t.toFixed(1)} s`);
  await page.evaluate(async () => { for (let i = 0; i < 80 && !window.__squishy_shop; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } });
  await tick(page, 0.5);
  const sq0 = await st(page);
  await shot(page, 'squishy-shop-open');
  check('(b) real tap on "Go in": squishy shop is open (data-place squishy_shop, snapshot in state)',
    gi.ok && gi.place === 'squishy_shop' && gi.w.at === 'squishy_shop' && gi.w.from === 'town' && sq0.mode === 'shop' && sq0.total === 24,
    `data-place ${gi.place}, where ${JSON.stringify(gi.w)}, mode ${sq0.mode}, total ${sq0.total}, owned ${sq0.owned}, free ${sq0.freeToday}`);
  await page.evaluate(() => __squishy_shop.seed(11));
  await click(page, 'go');
  const g = await tickUntil(page, 'hero');
  const sq1 = await st(page);
  await shot(page, 'squishy-got-one');
  await click(page, 'done');
  await tickUntil(page, 'shop');
  const sq2 = await st(page);
  check('(b) the free go by a real tap gives a squishy and it goes on the shelf', g.mode === 'hero' && sq1.owned === 1 && sq2.mode === 'shop' && sq2.owned === 1 && !sq2.freeToday,
    `got ${sq1.hero?.id}, owned ${sq2.owned}, free ${sq2.freeToday}`);
  const nLeft0 = (await page.evaluate(() => window.__placeLeft ?? [])).length;
  await click(page, 'leave');
  await tick(page, 0.5);
  const okB = await waitSwitch(page);
  await tick(page, 1.5);
  const t1 = await st(page);
  const w2 = await where(page);
  const leftB = await page.evaluate(() => window.__placeLeft ?? []);
  const park = (await page.evaluate(() => __town.data().places)).find((p) => p.id === 'squishy_shop').park;
  const dPark = Math.hypot(t1.car.x - park[0], t1.car.z - park[1]);
  await shot(page, 'town-after-squishy-bye');
  rec.b = { where: w2, dataPlace: await dataPlace(page), carToParkM: +dPark.toFixed(2), mode: t1.mode, left: leftB.slice(nLeft0), shopOwned: sq2.owned };
  check('(b) "Bye!" by a real tap: back in the town at the squishy shop parking spot; leave({stars:1,next:town}) once',
    okB && w2.at === 'town' && (await dataPlace(page)) === 'town' && dPark < 1.5 && leftB.length === nLeft0 + 1 && leftB[leftB.length - 1].stars === 1 && leftB[leftB.length - 1].next === 'town',
    JSON.stringify(rec.b));

  // ---------------------------------------------------------------- (c) school
  // make sure she is driving again before heading off
  if (t1.mode !== 'drive') { await tick(page, 4); }
  const gs = await goIn(page, 'school');
  check('(c) drove to the school and arrived with "Go in"', gs.s.at === 'school' && gs.s.mode === 'out' && gs.s.action === 'goin', `at ${gs.s.at}, mode ${gs.s.mode}, action ${gs.s.action}`);
  await page.evaluate(async () => { for (let i = 0; i < 80 && !window.__school; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } });
  await tick(page, 0.8);
  const sc0 = await st(page);
  await shot(page, 'school-open');
  check('(c) real tap on "Go in": school is open (data-place school)', gs.ok && gs.place === 'school' && gs.w.at === 'school' && sc0.stage === 'asking', `data-place ${gs.place}, where ${JSON.stringify(gs.w)}, stage ${sc0.stage}`);
  let wrongSeen = false;
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(450);
    const cur = await page.evaluate(() => __school.current());
    if (!cur) break;
    if (i === 1) {
      const wrong = cur.buttons.findIndex((_, k) => k !== cur.rightIndex);
      await tap(page, `[data-i="${wrong}"]`);
      wrongSeen = (await st(page)).ui.noteKind === 'hint';
    }
    await tap(page, `[data-i="${cur.rightIndex}"]`);
    await tap(page, '[data-act="next"]');
  }
  await page.waitForTimeout(1500);
  const sc1 = await st(page);
  await shot(page, 'school-end-stars');
  check('(c) the lesson ends with 1-3 stars (a wrong tap showed the hint on the way)', sc1.stage === 'end' && sc1.stars >= 1 && sc1.stars <= 3 && wrongSeen, `stage ${sc1.stage}, stars ${sc1.stars}, hint ${wrongSeen}`);
  const nLeft1 = (await page.evaluate(() => window.__placeLeft ?? [])).length;
  await tap(page, '[data-act="done"]');
  const okC = await waitSwitch(page);
  await tick(page, 1);
  const h1 = await st(page);
  const w3 = await where(page);
  const leftC = await page.evaluate(() => window.__placeLeft ?? []);
  await shot(page, 'home-after-school');
  const lastC = leftC[leftC.length - 1];
  rec.c = {
    where: w3, dataPlace: await dataPlace(page), leaveResult: lastC,
    home: { scene: h1.scene, room: h1.room, player: h1.player && { x: h1.player.x, z: h1.player.z }, evening: h1.evening, action: h1.action, stars: h1.stars, squishies: h1.squishies },
    starsAtStart: starsHome0, squishiesAtStart: sqHome0,
  };
  console.log('  RECORD ' + JSON.stringify(rec));
  check('(c) Done leaves once with next home; she is back in the home, evening light, stars banked',
    okC && leftC.length === nLeft1 + 1 && lastC.next === 'home' && w3.at === 'home' && (await dataPlace(page)) === null && h1.evening === true
      && h1.stars === starsHome0 + leftC.reduce((a, r) => a + (r.stars || 0), 0),
    `where ${JSON.stringify(w3)}, room ${h1.room}, at ${h1.player.x},${h1.player.z}, evening ${h1.evening}, stars ${starsHome0} -> ${h1.stars} (every leave() banked: ${JSON.stringify(leftC)}), squishies ${h1.squishies}`);
} catch (e) {
  check('flow ran to the end without a test exception', false, String(e && e.stack || e).split('\n').slice(0, 3).join(' | '));
}
const errs = errorsOf(log);
check('(d) no console errors anywhere in the flow', errs.length === 0, errs.slice(0, 3).join(' | '));
await page.close();
await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
