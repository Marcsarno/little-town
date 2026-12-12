// End-to-end flow in the FULL game (no ?place=), real models, real taps, on the reference phone (390x844 @2x, safe areas
// 47/34). Every button she taps is checked with assertReachable first (docs/PORTRAIT.md section 4). Exit code 1 on any failure.
//   npm run build && node tools/tests/flow.mjs --dist dist [--shots <dir>]
// a: title -> Play -> walk to the garage door -> "Drive out" -> pick the jeep -> town
// b: drive to the squishy shop, tap "Go in", the free go, "Bye!" -> back in the town at its parking spot
// c: drive to the school, "Go in", play the lesson with real taps, Done -> next 'home' (records where she ends up)
// d: no console errors anywhere
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, assertReachable, layout, toClient } from '../layout.mjs';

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

/** Column px box -> real pointer click at its centre. */
async function tapBox(page, b) {
  const lay = await layout(page);
  const c = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.click(c.x, c.y);
}
/** Boxes (column px) of the visible elements matching a selector. */
const boxesOf = (page, sel) => page.evaluate((sel) => {
  const col = __lt.layout().column;
  return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { name: (e.dataset.id || e.dataset.act || e.dataset.i || e.dataset.car || e.dataset.where || e.className || e.tagName).toString().trim().split(' ')[0], x: r.left - col.x, y: r.top - col.y, w: r.width, h: r.height }; });
}, sel);
/** Portrait contract for the buttons on this screen (reachable: zone, >= 56 px, not covered). Recorded as one check. */
async function reach(page, label, boxes, opts = {}) {
  if (!boxes.length) { check(`${label}: buttons reachable`, false, 'no buttons found'); return; }
  const r = await assertReachable(page, boxes, label, { throws: false, ...opts });
  check(`${label}: ${boxes.map((b) => b.name).join(', ')} reachable (zone, >= 56 px, not covered)`, r.ok, r.problems.join('; '));
}
/** The Bye button lives in the top band: same checks, band instead of play rect / thumb zone. */
async function reachTop(page, label, b, el) {
  const lay = await layout(page);
  const c = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
  const hit = await page.evaluate(([x, y, sel]) => document.elementFromPoint(x, y)?.closest(sel) ? 'ok' : (document.elementFromPoint(x, y)?.className ?? 'nothing'), [c.x, c.y, el]);
  const t = lay.topBand;
  const inside = b.x >= t.x - 0.5 && b.y >= t.y - 0.5 && b.x + b.w <= t.x + t.w + 0.5 && b.y + b.h <= t.y + t.h + 0.5;
  check(`${label}: Bye reachable (top band, >= 56 px, not covered)`, inside && Math.min(b.w, b.h) >= 56 && hit === 'ok', `box ${JSON.stringify(b)}, band ${JSON.stringify(t)}, hit ${hit}`);
}
const placeBtn = (page, id) => page.evaluate((id) => __town.boxes().places.find((p) => p.id === id), id);

/** Arrive at a place by the real where-to sheet (taps) and the road, then tap the real "Go in" button. */
async function goIn(page, id) {
  // where to? button -> sheet -> the place
  const wb = await page.evaluate(() => __town.boxes().where);
  await reach(page, `where-to button (${id})`, [{ name: 'where-to', ...wb }], { button: true, el: '.pl-town' });
  await tapBox(page, wb);
  await tick(page, 0.3);
  const sheet = await page.evaluate(() => __town.boxes());
  await reach(page, `where-to sheet (${id})`, sheet.places.map((p) => ({ ...p, name: p.id })), { el: '.pl-town' });
  await shot(page, 'where-to-sheet-' + id);
  await tapBox(page, sheet.places.find((p) => p.id === id));
  await tick(page, 0.3);
  const guide = (await st(page)).guide;
  const r = await driveTo(page, id);
  await tick(page, 1.5);
  const s = await st(page);
  await shot(page, 'arrived-' + id);
  const ab = await page.evaluate(() => __town.boxes().action);
  await reach(page, `"Go in" at ${id}`, [{ name: 'Go in', ...ab }], { button: true, el: '.pl-town' });
  await tapBox(page, ab);
  await tick(page, 3);
  const ok = await waitSwitch(page);
  return { r, s, ok, guide, w: await where(page), place: await dataPlace(page) };
}
const clickShop = async (page, name) => { const p = await page.evaluate((n) => __squishy_shop.at(n), name); await page.mouse.click(p.x, p.y); };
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

const { page, log } = await openGame(browser, srv.url, { query: 'nosave=1&scale=2', scale: PHONE.scale, width: PHONE.width, height: PHONE.height });
const rec = {};
try {
  // ---------------------------------------------------------------- (0) title
  await page.evaluate(() => __lt.setManual(true));
  await tick(page, 0.5);
  await shot(page, 'title');
  const hb0 = await page.evaluate(() => __lt.layout().hud);
  await reach(page, '(0) title', [{ name: 'Play', ...hb0.play }], { button: true, el: '.play' });
  await tapBox(page, hb0.play);
  await tick(page, 0.8);
  check('(0) a real tap on Play closes the title', (await st(page)).title === false, `title ${(await st(page)).title}`);

  // ---------------------------------------------------------------- (a) home -> town
  const h0 = await st(page);
  const w0 = await where(page);
  await shot(page, 'home-start');
  // walk to the garage door (teleport next to it), then the real "Drive out" button
  const door = await page.evaluate(() => __lt.house().doors.find((d) => d.id === 'garage_door' || d.id.startsWith('garage')));
  await page.evaluate(([x, z]) => { __lt.teleport(x, z); }, [door.pos[0], door.pos[1]]);
  await tick(page, 0.5);
  const hb1 = await page.evaluate(() => __lt.layout().hud);
  const outLabel = await st(page);
  await shot(page, 'home-at-garage-door');
  await reach(page, '(a) home at the garage door', [{ name: 'Drive out', ...hb1.action }], { button: true, el: '.action' });
  await tapBox(page, hb1.action);
  await tick(page, 0.3);
  await waitSwitch(page);
  await tick(page, 0.3);
  const picker = await st(page);
  await shot(page, 'car-picker');
  const cards = (await boxesOf(page, '[data-car]'));
  await reach(page, '(a) car picker', cards, { el: '.pl-town-picker button' });
  const jeep = cards.find((c) => c.name === 'jeep');
  await tapBox(page, jeep);
  await tick(page, 1);
  const t0 = await st(page);
  const w1 = await where(page);
  await shot(page, 'town-after-jeep');
  check('(a) home -> "Drive out" by a real tap -> pick the jeep by a real tap -> town (data-place town, jeep, driving)',
    w0.at === 'home' && w1.at === 'town' && w1.from === 'home' && w1.door === 'garage_door' && (await dataPlace(page)) === 'town' && picker.picker === true && t0.car?.id === 'jeep' && t0.mode === 'drive',
    `home ${w0.at}, now ${JSON.stringify(w1)}, picker ${picker.picker}, car ${t0.car?.id}, mode ${t0.mode}, button was ${JSON.stringify(outLabel.action ?? null)}`);
  const horn = await page.evaluate(() => __town.boxes());
  await reach(page, '(a) town driving', [{ name: 'where-to', ...horn.where }, { name: 'horn', ...horn.horn }], { button: true, el: '.pl-town' });

  // ---------------------------------------------------------------- (b) squishy shop
  const starsHome0 = h0.stars, sqHome0 = h0.squishies;
  const gi = await goIn(page, 'squishy_shop');
  check('(b) where-to sheet pick + drove to the squishy shop and arrived with "Go in"', gi.guide === 'squishy_shop' && gi.s.at === 'squishy_shop' && gi.s.mode === 'out' && gi.s.action === 'goin', `guide ${gi.guide}, at ${gi.s.at}, mode ${gi.s.mode}, action ${gi.s.action}, drive ${gi.r.t.toFixed(1)} s`);
  await page.evaluate(async () => { for (let i = 0; i < 80 && !window.__squishy_shop; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } });
  await tick(page, 0.5);
  const sq0 = await st(page);
  await shot(page, 'squishy-shop-open');
  check('(b) real tap on "Go in": squishy shop is open (data-place squishy_shop, snapshot in state)',
    gi.ok && gi.place === 'squishy_shop' && gi.w.at === 'squishy_shop' && gi.w.from === 'town' && sq0.mode === 'shop' && sq0.total === 24,
    `data-place ${gi.place}, where ${JSON.stringify(gi.w)}, mode ${sq0.mode}, total ${sq0.total}, owned ${sq0.owned}, free ${sq0.freeToday}`);
  const sb0 = await page.evaluate(() => __squishy_shop.boxes());
  await reach(page, '(b) squishy shop', [{ name: 'machine button', ...sb0.go }], { button: true, el: '.pl-squishy_shop-go' });
  await reach(page, '(b) squishy shop shelf', sb0.slots, {});
  await reachTop(page, '(b) squishy shop', sb0.leave, '.pl-squishy_shop-leave');
  await page.evaluate(() => __squishy_shop.seed(11));
  await clickShop(page, 'go');
  const g = await tickUntil(page, 'hero');
  const sq1 = await st(page);
  await tick(page, 1.5);
  await shot(page, 'squishy-got-one');
  const sb1 = await page.evaluate(() => __squishy_shop.boxes());
  await reach(page, '(b) squishy in her hands', [{ name: 'Done', ...sb1.done }], { button: true, el: '.pl-squishy_shop-done' });
  await clickShop(page, 'done');
  await tickUntil(page, 'shop');
  const sq2 = await st(page);
  check('(b) the free go by a real tap gives a squishy and it goes on the shelf', g.mode === 'hero' && sq1.owned === 1 && sq2.mode === 'shop' && sq2.owned === 1 && !sq2.freeToday,
    `got ${sq1.hero?.id}, owned ${sq2.owned}, free ${sq2.freeToday}`);
  const nLeft0 = (await page.evaluate(() => window.__placeLeft ?? [])).length;
  await clickShop(page, 'leave');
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
  if (t1.mode !== 'drive') { await tick(page, 4); }
  const gs = await goIn(page, 'school');
  check('(c) where-to sheet pick + drove to the school and arrived with "Go in"', gs.guide === 'school' && gs.s.at === 'school' && gs.s.mode === 'out' && gs.s.action === 'goin', `guide ${gs.guide}, at ${gs.s.at}, mode ${gs.s.mode}, action ${gs.s.action}`);
  await page.evaluate(async () => { for (let i = 0; i < 80 && !window.__school; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } });
  await tick(page, 0.8);
  const sc0 = await st(page);
  await page.waitForTimeout(500);
  await shot(page, 'school-open');
  check('(c) real tap on "Go in": school is open (data-place school)', gs.ok && gs.place === 'school' && gs.w.at === 'school' && sc0.stage === 'asking', `data-place ${gs.place}, where ${JSON.stringify(gs.w)}, stage ${sc0.stage}`);
  let wrongSeen = false;
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(450);
    const cur = await page.evaluate(() => __school.current());
    if (!cur) break;
    const answers = await boxesOf(page, '.pl-school-panel [data-i]');
    await reach(page, `(c) school question ${i + 1}`, answers, { button: true, el: '.pl-school' });
    if (i === 0) await shot(page, 'school-question');
    if (i === 1) {
      const wrong = cur.buttons.findIndex((_, k) => k !== cur.rightIndex);
      await tap(page, `[data-i="${wrong}"]`);
      wrongSeen = (await st(page)).ui.noteKind === 'hint';
      await shot(page, 'school-wrong-hint');
    }
    await tap(page, `[data-i="${cur.rightIndex}"]`);
    if (i === 2) await shot(page, 'school-right');
    await page.waitForTimeout(350);
    const nb = await boxesOf(page, '.pl-school-panel [data-act="next"]');
    if (nb.length) await reach(page, `(c) school Next ${i + 1}`, nb, { button: true, el: '.pl-school' });
    await tap(page, '[data-act="next"]');
  }
  await page.waitForTimeout(1500);
  const sc1 = await st(page);
  await shot(page, 'school-end-stars');
  const db = await boxesOf(page, '[data-act="done"]');
  await reach(page, '(c) school end card', db, { button: true, el: '.pl-school' });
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
  const spawn = await page.evaluate(() => __lt.house().spawns.garage);
  const dDoor = Math.hypot(h1.player.x - spawn[0], h1.player.z - spawn[2]);
  rec.c = {
    where: w3, dataPlace: await dataPlace(page), leaveResult: lastC,
    home: { scene: h1.scene, room: h1.room, player: h1.player && { x: h1.player.x, z: h1.player.z }, evening: h1.evening, action: h1.action, stars: h1.stars, squishies: h1.squishies },
    starsAtStart: starsHome0, squishiesAtStart: sqHome0, metersFromGarageSpawn: +dDoor.toFixed(2),
  };
  console.log('  RECORD ' + JSON.stringify(rec));
  check('(c) Done leaves once with next home; she is back in the home, evening light, stars banked',
    okC && leftC.length === nLeft1 + 1 && lastC.next === 'home' && w3.at === 'home' && (await dataPlace(page)) === null && h1.evening === true
      && h1.stars === starsHome0 + leftC.reduce((a, r) => a + (r.stars || 0), 0),
    `where ${JSON.stringify(w3)}, room ${h1.room}, at ${h1.player.x},${h1.player.z}, evening ${h1.evening}, stars ${starsHome0} -> ${h1.stars} (every leave() banked: ${JSON.stringify(leftC)}), squishies ${h1.squishies}`);
  check('(c) she ends at home by the door she left by (garage door)', w3.door === 'garage_door' && dDoor < 1.5, `door ${w3.door}, ${dDoor.toFixed(2)} m from the garage spawn`);
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  console.log('  save keys: ' + saved.slice(0, 200));
} catch (e) {
  check('flow ran to the end without a test exception', false, String(e && e.stack || e).split('\n').slice(0, 3).join(' | '));
  try { await shot(page, 'FAILED'); } catch {}
}
const errs = errorsOf(log);
check('(d) no console errors anywhere in the flow', errs.length === 0, errs.slice(0, 3).join(' | '));
await page.close();
await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
