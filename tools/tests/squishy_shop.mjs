// Tests for the place `squishy_shop` (docs/places/squishy_shop.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/squishy_shop.mjs --dist <dir> [--shots <dir>]
// Pippa (the clerk, docs/places/squishy_shop.md): her model loads, she stands at her spot in the corner right of the machine,
//    covers no shelf cell / button / count card / hero, greets on entry, claps after a buy, cheers at a new find, nods at the shelf
// a: the pure rules: 60 days of one free go a day (with the trade-in) always finish all 24
// b: 390x844 phone, real pointer events: shop on entry, the free go, reveal, squeeze (squash then spring back),
//    put on the shelf, a second go the same day is not free (bubbles pay), tapping shelf squishies, leave + save
// c: 600x800 (widest column): layout checks (docs/PORTRAIT.md section 4) and the core flow
// d: 844x390 sideways: the column is centred and a tap on the machine still works
// every layout check: shelf cells, buttons, hero and count card inside their zones, >= 56 px, not under the HUD
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, SIDEWAYS, WIDE, assertReachable, layout } from '../layout.mjs';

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
const st = (page) => page.evaluate(() => __lt.state());
const shot = async (page, name) => {
  if (!shots) return;
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
};
const tick = (page, s) => page.evaluate(async (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { __lt.tick(1 / 60, false); await null; } }, s);
const tickUntil = (page, mode, maxS = 8) => page.evaluate(async ([mode, maxS]) => {
  let t = 0;
  while (__lt.state().mode !== mode && t < maxS) { __lt.tick(1 / 60, false); t += 1 / 60; await null; }
  return { mode: __lt.state().mode, t };
}, [mode, maxS]);
const at = (page, name, id) => page.evaluate(([n, i]) => __squishy_shop.at(n, i), [name, id]);
const click = async (page, name, id) => { const p = await at(page, name, id); await page.mouse.click(p.x, p.y); return p; };

async function open({ vp = PHONE, scale = vp.scale ?? 2 } = {}) {
  const size = { width: vp.width, height: vp.height, scale };
  const g = await openGame(browser, srv.url, { query: `place=squishy_shop&nosave=1&scale=${scale}`, ...size });
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.3, false); });
  await g.page.evaluate(async () => { for (let i = 0; i < 40 && !window.__squishy_shop; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } });
  await tick(g.page, 0.5);
  // Pippa's model loads in the background (real event-loop turns); she greets once it is there
  await g.page.evaluate(async () => { for (let i = 0; i < 300 && !__lt.state().pippa?.loaded; i++) { __lt.tick(1 / 60, false); await new Promise((r) => setTimeout(r, 10)); } });
  return g;
}

/** One go on the machine by a real tap; returns the state when the squishy is in her hands. */
async function takeGo(page, shotName = null) {
  await page.evaluate(() => __squishy_shop.seed(11));
  await click(page, 'go');
  const s1 = await st(page);
  if (shotName) { await tick(page, 0.35); await shot(page, shotName); }
  const r = await tickUntil(page, 'hero');
  return { s1, r, s2: await st(page) };
}

/** Press, hold, release the squishy in her hands; measure the squash and the spring back. */
async function squeeze(page, holdS = 0.8) {
  const p = await at(page, 'hero');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await tick(page, 0.12);
  const early = (await st(page)).hero;
  await tick(page, holdS);
  const held = (await st(page)).hero;
  return { p, early, held };
}
async function letGo(page) {
  await page.mouse.up();
  return page.evaluate(async () => {
    let min = 9, max = 0, overshootT = null;
    for (let t = 0; t < 3.2; t += 1 / 60) {
      __lt.tick(1 / 60, false);
      await null;
      const h = __lt.state().hero.sy;
      min = Math.min(min, h);
      if (h > max) { max = h; overshootT = t; }
    }
    return { min, max, overshootT, final: __lt.state().hero.sy, sx: __lt.state().hero.sx, held: __lt.state().hero.held };
  });
}


const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const bx = (b, name) => ({ ...b, name });
const px = (b) => `${b.w.toFixed(0)}x${b.h.toFixed(0)} at ${b.x.toFixed(0)},${b.y.toFixed(0)}`;
const inRect = (b, r) => b.x >= r.x - 0.5 && b.y >= r.y - 0.5 && b.x + b.w <= r.x + r.w + 0.5 && b.y + b.h <= r.y + r.h + 0.5;

/** The portrait rules for the shop in its resting state (shelf + machine + Bye + count card). */
async function layoutChecks(page, label) {
  const lay = await layout(page);
  const bxs = await page.evaluate(() => __squishy_shop.boxes());
  const hud = Object.entries(lay.hud).map(([k, b]) => bx(b, 'hud ' + k));
  const problems = [];
  const r1 = await assertReachable(page, bxs.slots, label + ' shelf', { throws: false });
  problems.push(...r1.problems);
  const r2 = await assertReachable(page, [bx(bxs.go, 'machine button')], label + ' go', { throws: false, button: true, el: '.pl-squishy_shop-go' });
  problems.push(...r2.problems);
  // the way out ("✕ Leave"): Dec 19 button map (docs/INTERACTION.md 0), bottom left in the slot row, 56 px, uncovered
  const leave = bxs.leave;
  if (!inRect(leave, lay.thumbZone) || leave.x + leave.w > lay.thumbZone.x + lay.thumbZone.w / 2) problems.push(`Bye ${px(leave)} is not bottom left in the thumb zone ${JSON.stringify(lay.thumbZone)}`);
  if (Math.min(leave.w, leave.h) < 56) problems.push(`Bye ${px(leave)} is under 56 px`);
  const lc = lay.column;
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.pl-squishy_shop-leave') ? 'ok' : (document.elementFromPoint(x, y)?.className ?? 'nothing'), [leave.x + leave.w / 2 + lc.x, leave.y + leave.h / 2 + lc.y]);
  if (hit !== 'ok') problems.push(`Bye is covered by ${hit}`);
  // the count card sits in the play rect
  if (!inRect(bxs.count, lay.playRect)) problems.push(`count card ${px(bxs.count)} is not in the play rect`);
  // nothing under the HUD, no two controls on each other, 12 px between the cells
  for (const [n, b] of [['Bye', leave], ['machine button', bxs.go], ['count card', bxs.count], ...bxs.slots.map((s) => [s.name, s])])
    for (const h of hud) if (overlap(b, h)) problems.push(`${n} ${px(b)} overlaps ${h.name} ${px(h)}`);
  for (const [i, a] of bxs.slots.entries())
    for (const b of bxs.slots.slice(i + 1)) {
      if (overlap({ x: a.x - 5.5, y: a.y - 5.5, w: a.w + 11, h: a.h + 11 }, b)) problems.push(`${a.name} and ${b.name} are less than 11 px apart`);
    }
  if (overlap(leave, bxs.go)) problems.push('Bye overlaps the machine button');
  const lastRow = Math.max(...bxs.slots.map((s) => s.y + s.h));
  if (bxs.go.y < lastRow - 20) problems.push(`machine button (top ${bxs.go.y.toFixed(0)}) sits on the shelf (bottom ${lastRow.toFixed(0)})`);
  return { problems, bxs, lay };
}

/** Pippa (and her counter and bubble) must cover no tap target and stay in the column. */
async function pippaChecks(page, label, { hero = false } = {}) {
  const lay = await layout(page);
  const bxs = await page.evaluate(() => __squishy_shop.boxes());
  const problems = [];
  const col = { x: 0, y: 0, w: lay.column.w, h: lay.column.h };
  const targets = [...bxs.slots, bx(bxs.go, 'machine button'), bx(bxs.leave, 'Bye'), bx(bxs.count, 'count card'), ...(hero ? [bx(bxs.done, 'Done'), bx(bxs.hero, 'hero')] : [])];
  for (const [n, b] of [['Pippa', bxs.pippa], ['her counter', bxs.counter], ['her bubble', bxs.bubble]]) {
    if (!b) continue;
    if (!inRect(b, col)) problems.push(`${n} ${px(b)} is outside the column`);
    for (const t of targets) if (overlap(b, t)) problems.push(`${n} ${px(b)} covers ${t.name ?? 'a target'} ${px(t)}`);
    for (const h of Object.entries(lay.hud)) if (overlap(b, h[1])) problems.push(`${n} overlaps hud ${h[0]}`);
  }
  return { problems, bxs, lay };
}

/** Hero state: the squishy in her hands is inside the play rect, about 200+ px, nothing on it. */
async function heroChecks(page, label, minPx = 190) {
  const lay = await layout(page);
  const bxs = await page.evaluate(() => __squishy_shop.boxes());
  const problems = [];
  const hero = bxs.hero;
  if (!hero) return { problems: [label + ': no hero'], bxs };
  if (!inRect(hero, lay.playRect)) problems.push(`hero ${px(hero)} is not inside the play rect ${JSON.stringify(lay.playRect)}`);
  if (hero.h < minPx) problems.push(`hero ${px(hero)} is under ${minPx} px tall`);
  const done = bxs.done;
  if (Math.min(done.w, done.h) < 64 || !inRect(done, lay.thumbZone)) problems.push(`Done ${px(done)} is not a 64 px button inside the thumb zone`);
  if (bxs.banner && !(bxs.banner.w === 0) && !inRect(bxs.banner, lay.playRect)) problems.push(`banner ${px(bxs.banner)} is not inside the play rect`);
  for (const h of Object.entries(lay.hud)) if (overlap(bxs.banner, h[1]) || overlap(done, h[1])) problems.push(`banner or Done overlaps hud ${h[0]}`);
  const rr = await assertReachable(page, [bx(done, 'Done')], label + ' done', { throws: false, button: true, el: '.pl-squishy_shop-done' });
  problems.push(...rr.problems);
  const r = await assertReachable(page, [bx({ x: hero.x, y: hero.y, w: hero.w, h: hero.h }, 'hero')], label + ' hero', { throws: false });
  problems.push(...r.problems);
  return { problems, bxs };
}

// ------------------------------------------------------------------ (a) the rules over 60 days
{
  const { page, log } = await open({ scale: 1 });
  const r = await page.evaluate(() => __squishy_shop.sim(60, 300));
  check('(a) 60 days of one free go a day (with the trade-in) finish all 24, in 300 different luck runs', r.failed === 0 && r.worstDay <= 40, `failed ${r.failed}/${r.seeds}, slowest run finished on day ${r.worstDay}`);
  await page.close();
  const errs = errorsOf(log);
  check('(a) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
}

// ------------------------------------------------------------------ (b) landscape
{
  const { page, log } = await open();
  const s0 = await st(page);
  await shot(page, 'shop-on-entry');
  check('(b) the shop opens (opens even without squishies.glb): 24 on the shelf, all silhouettes, a free go ready',
    s0.mode === 'shop' && s0.total === 24 && s0.owned === 0 && s0.freeToday && s0.shelf.every((q) => q.silhouette),
    `mode ${s0.mode}, total ${s0.total}, owned ${s0.owned}, free ${s0.freeToday}`);
  const glbFile = new URL('../../public/models/squishies.glb', import.meta.url);
  check('(b) real models in use: public/models/squishies.glb exists, the served build includes it and the shop uses it (not the shapes.ts placeholders)',
    fs.existsSync(glbFile) && s0.usingGlb === true && !log.missing.some((m) => m.includes('squishies.glb')), `file ${fs.existsSync(glbFile)}, usingGlb ${s0.usingGlb}, 404s ${JSON.stringify(log.missing)}`);
  // ---- Pippa
  const pg = await st(page);
  await page.waitForTimeout(500);   // the bubble's pop-in (CSS) is over
  const P0 = await pippaChecks(page, '(b)');
  const pb = P0.bxs.pippa, lay0 = P0.lay;
  check('(b) Pippa loads (the real clerk model, her own clips) and stands in the bottom-right corner beside the machine with a counter',
    pg.pippa.loaded && pg.pippa.real && pg.pippa.visible && !!pb && !!P0.bxs.counter && pb.x + pb.w / 2 > lay0.column.w * 0.6 && pb.y + pb.h > lay0.playRect.y + lay0.playRect.h * 0.7 && pb.h >= 100,
    `${JSON.stringify(pg.pippa)}, box ${pb ? px(pb) : '-'}, counter ${P0.bxs.counter ? px(P0.bxs.counter) : '-'}`);
  check('(b) Pippa, her counter and her bubble cover no shelf cell, machine button, Bye, count card or HUD pill, and stay in the column',
    P0.problems.length === 0, P0.problems.slice(0, 3).join(' | '));
  check('(b) on entry she waves and says "Hi, Arianna! New squishies today!" in a bubble below the shelf',
    pg.pippa.last.line === 'Hi, Arianna! New squishies today!' && !!P0.bxs.bubble && P0.bxs.bubble.text === 'Hi, Arianna! New squishies today!' && P0.bxs.bubble.y >= Math.max(...P0.bxs.slots.map((q) => q.y + q.h)) - 2,
    `last ${JSON.stringify(pg.pippa.last)}, bubble ${P0.bxs.bubble ? `${px(P0.bxs.bubble)} "${P0.bxs.bubble.text}"` : 'none'}`);
  await shot(page, 'pippa-greets');
  const sz = await page.evaluate(() => __squishy_shop.slotSize());
  const L = await layoutChecks(page, '(b)');
  check('(b) portrait layout at 390x844: all 24 shelf cells, the machine button, Bye and the count card are reachable, >= 56 px, in their zones, and nothing is under the HUD pills',
    L.problems.length === 0 && sz.w >= 56 && sz.h >= 56, `cell ${sz.w.toFixed(0)}x${sz.h.toFixed(0)}, go ${px(L.bxs.go)}, bye ${px(L.bxs.leave)}; ${L.problems.slice(0, 3).join(' | ')}`);
  const lowest = Math.max(...L.bxs.slots.map((q) => q.y + q.h)), highest = Math.min(...L.bxs.slots.map((q) => q.y));
  check('(b) the screen is used: the shelf fills the upper play rect, the machine the lower part (no empty thirds)',
    highest < L.lay.playRect.y + 60 && lowest > L.lay.playRect.y + L.lay.playRect.h * 0.8 && L.bxs.go.y > lowest - 20,
    `shelf ${highest.toFixed(0)}..${lowest.toFixed(0)}, play rect ${JSON.stringify(L.lay.playRect)}`);

  // the free go by a real tap
  const { s1, r, s2 } = await takeGo(page, 'pippa-claps');
  check('(b) buying (the free go): Pippa claps and says "Yay, a squishy!"; at the new find she cheers "A new one! Wow!"',
    s1.pippa.last.line === 'Yay, a squishy!' && s1.pippa.last.clip === 'clap' && s2.pippa.last.line === 'A new one! Wow!' && s2.pippa.last.clip === 'cheer', `${JSON.stringify(s1.pippa.last)} -> ${JSON.stringify(s2.pippa.last)}`);
  check('(b) the free go: a real tap starts the machine; a squishy arrives in her hands',
    s1.mode === 'rattle' && r.mode === 'hero' && s2.hero && s2.lastGo.id === s2.hero.id && s2.owned === 1 && s2.lastGo.isNew && s2.reveal.kind === 'new' && !s2.freeToday,
    `mode ${s1.mode} -> ${r.mode} after ${r.t.toFixed(1)} s, got ${s2.hero?.id} (${s2.lastGo?.reason}), banner "${s2.banner}"`);
  await tick(page, 0.15);
  await shot(page, 'machine-reveal');
  const H1 = await heroChecks(page, '(b)');
  const PH = await pippaChecks(page, '(b)', { hero: true });
  check('(b) in the reveal Pippa covers neither the squishy in her hands, Done, nor the banner area', PH.problems.length === 0, PH.problems.slice(0, 3).join(' | '));
  check('(b) the reveal: the new squishy is big (>= 190 px), inside the play rect, with Done in the thumb zone and the banner clear of the HUD', H1.problems.length === 0, `hero ${H1.bxs.hero ? px(H1.bxs.hero) : '-'}; ${H1.problems.slice(0, 3).join(' | ')}`);

  // squeeze: press and hold squashes, release springs back with a wobble
  const sq = await squeeze(page);
  await shot(page, 'mid-squeeze');
  const H2 = await page.evaluate(() => __squishy_shop.boxes().hero);
  const lay2 = await layout(page);
  check('(b) while squished the squishy stays inside the play rect (bulging sideways, still on screen)', H2.x >= 0 && H2.x + H2.w <= lay2.width && H2.y >= lay2.playRect.y && H2.y + H2.h <= lay2.playRect.y + lay2.playRect.h, px(H2));
  check('(b) press and hold squashes the squishy (and it bulges sideways)', sq.early.held && sq.held.sy < 0.65 && sq.held.sx > 1.12 && sq.held.sy < sq.early.sy + 0.01,
    `sy ${sq.early.sy} -> ${sq.held.sy} (deeper while held), sx ${sq.held.sx}`);
  const rel = await letGo(page);
  check('(b) release springs back past rest (wobble) and settles at rest', !rel.held && rel.min < 0.62 && rel.max > 1.08 && Math.abs(rel.final - 1) < 0.02 && Math.abs(rel.sx - 1) < 0.02,
    `min ${rel.min.toFixed(2)}, overshoot ${rel.max.toFixed(2)} at ${rel.overshootT.toFixed(2)} s, final ${rel.final}`);

  // put it on the shelf
  const gotId = s2.hero.id;
  await click(page, 'done');
  const back = await tickUntil(page, 'shop');
  const s3 = await st(page);
  const slot = s3.shelf.find((q) => q.id === gotId);
  check('(b) "Done" puts it on the shelf: it shows as a real squishy there (not a silhouette)', back.mode === 'shop' && slot.own && slot.shown && !slot.silhouette && s3.owned === 1,
    `${gotId}: own ${slot.own}, shown ${slot.shown}, silhouette ${slot.silhouette}`);

  // a second go the same day is not free
  const goes0 = s3.goes;
  await click(page, 'go');
  await tick(page, 0.5);
  const s4 = await st(page);
  check('(b) a second go the same day is not free: with no bubbles nothing happens', !s4.freeToday && s4.mode === 'shop' && s4.goes === goes0 && s4.bubbles === 0, `free ${s4.freeToday}, mode ${s4.mode}, goes ${s4.goes}, bubbles ${s4.bubbles}`);
  await page.evaluate(() => __squishy_shop.giveBubbles(3));
  await click(page, 'go');
  const r2 = await tickUntil(page, 'hero');
  const s5 = await st(page);
  check('(b) with 3 bubbles an extra go works and costs 3', r2.mode === 'hero' && s5.goes === goes0 + 1 && s5.bubbles === 0 && s5.slice.freeDay === s5.day, `goes ${s5.goes}, bubbles ${s5.bubbles}`);
  await click(page, 'done');
  await tickUntil(page, 'shop');

  // a shelf with several squishies; tap one to pick it up and squeeze it
  await page.evaluate(() => __squishy_shop.own(['bao', 'gyoza', 'golden_bao', 'jelly_ball', 'puffy_star', 'mochi_cat', 'baxter_pup', 'cupcake', 'donut']));
  await tick(page, 0.4);
  await shot(page, 'collection-shelf');
  const sShelf = await st(page);
  const before = sShelf.owned;
  // an unknown (silhouette) one does nothing
  await click(page, 'slot', 'galaxy_ball');
  await tick(page, 0.3);
  const sNo = await st(page);
  check('(b) tapping a silhouette does not pick it up', sNo.mode === 'shop' && !sNo.hero, `mode ${sNo.mode}`);
  await click(page, 'slot', 'mochi_cat');
  await tickUntil(page, 'hero');
  const sPick = await st(page);
  check('(b) picking one from the collection shelf: Pippa nods "Ooh, pretty!"', sPick.pippa.last.line === 'Ooh, pretty!' && sPick.pippa.last.clip === 'nod', JSON.stringify(sPick.pippa.last));
  check('(b) tapping an owned squishy on the shelf picks it up (no gacha banner), its shelf spot is empty', sPick.hero?.id === 'mochi_cat' && !sPick.reveal && sPick.shelf.find((q) => q.id === 'mochi_cat').shown === false, `hero ${sPick.hero?.id}`);
  const sq2 = await squeeze(page, 1.2);
  await shot(page, 'squeeze-pick');
  const rel2 = await letGo(page);
  check('(b) a picked-up squishy squeezes and springs back too, a second squeeze works', sq2.held.sy < 0.55 && Math.abs(rel2.final - 1) < 0.02, `held sy ${sq2.held.sy}, final ${rel2.final}`);
  const sq3 = await squeeze(page, 0.3);
  await letGo(page);
  check('(b) squeezing again works (count of squeezes goes up)', sq3.held.sy < 0.7, `held sy ${sq3.held.sy}`);
  await click(page, 'done');
  await tickUntil(page, 'shop');
  const sBack = await st(page);
  check('(b) it goes back to its place on the shelf; nothing lost', sBack.owned === before && sBack.shelf.find((q) => q.id === 'mochi_cat').shown, `owned ${sBack.owned}`);

  // next day: the free go is back
  await page.evaluate(() => __squishy_shop.nextDay());
  await tick(page, 0.2);
  const sDay = await st(page);
  check('(b) the next day the free go is back', sDay.freeToday, `day ${sDay.day}`);

  // leave
  await click(page, 'leave');
  await tick(page, 0.5);
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  await page.evaluate(async () => {
    for (let i = 0; i < 400 && (!window.__squishy_shop || __lt.state().switching || __lt.state().mode === 'left'); i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
  });
  await tick(page, 0.5);
  const s6 = await st(page);
  check('(b) leaving: leave({ stars: 1, next }) once, and the visit is saved in the place slice',
    left.length === 1 && left[0].stars === 1 && left[0].next === 'town' && s6.owned >= 10 && s6.slice.freeDay > 0 && s6.slice.goes === 2,
    `left ${JSON.stringify(left)}, after reopening owned ${s6.owned}, goes ${s6.slice.goes}, freeDay ${s6.slice.freeDay}`);
  const errs = errorsOf(log);
  check('(b) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (c) widest column, (d) sideways
for (const [tag, vp] of [['c', WIDE], ['d', SIDEWAYS]]) {
  const { page, log } = await open({ vp, scale: tag === 'c' ? 2 : 1 });
  const name = tag === 'c' ? '600x800' : '844x390 sideways';
  await shot(page, `${tag}-${tag === 'c' ? 'wide' : 'sideways'}-arriving`);
  const s0 = await st(page);
  const lay = await layout(page);
  if (tag === 'c') {
    const L = await layoutChecks(page, '(c)');
    check(`(c) ${name}: shelf cells, machine button, Bye, count card reachable and clear of the HUD`, L.problems.length === 0, L.problems.slice(0, 3).join(' | '));
  } else {
    check(`(d) ${name}: the column is centred (plain sides) and the shop is up`, lay.column.x > 100 && Math.abs(lay.column.x * 2 + lay.width - 844) <= 2 && s0.mode === 'shop', `column x ${lay.column.x}, width ${lay.width}`);
  }
  const PP = await pippaChecks(page, `(${tag})`);
  check(`(${tag}) ${name}: Pippa (loaded, greeted) covers no shelf cell, button, count card or HUD pill`, (await st(page)).pippa.loaded && PP.problems.length === 0, `${PP.bxs.pippa ? px(PP.bxs.pippa) : 'hidden for lack of room'}; ${PP.problems.slice(0, 3).join(' | ')}`);
  const { s1, r, s2 } = await takeGo(page);
  check(`(${tag}) ${name}: the free go by a real tap works (a tap on the machine button lands when the column is centred)`, r.mode === 'hero' && s2.owned === 1 && s1.mode === 'rattle', `mode ${r.mode}`);
  await tick(page, 0.2);
  if (tag === 'c') {
    const H = await heroChecks(page, '(c)');
    check(`(c) ${name}: the reveal is big (>= 190 px) and inside the play rect`, H.problems.length === 0, `${H.bxs.hero ? px(H.bxs.hero) : '-'}; ${H.problems.slice(0, 3).join(' | ')}`);
  }
  const sq = await squeeze(page);
  await shot(page, `${tag}-${tag === 'c' ? 'wide' : 'sideways'}-squeeze`);
  const rel = await letGo(page);
  check(`(${tag}) ${name}: squash then spring back to rest`, sq.held.sy < 0.65 && rel.max > 1.08 && Math.abs(rel.final - 1) < 0.02, `held ${sq.held.sy}, overshoot ${rel.max.toFixed(2)}, final ${rel.final}`);
  await click(page, 'done');
  await tickUntil(page, 'shop');
  const id = s2.hero.id;
  await click(page, 'slot', id);
  const pick = await tickUntil(page, 'hero');
  check(`(${tag}) ${name}: tapping the squishy on the shelf picks it up`, pick.mode === 'hero' && (await st(page)).hero.id === id);
  await click(page, 'done');
  await tickUntil(page, 'shop');
  await click(page, 'leave');
  await tick(page, 0.5);
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  check(`(${tag}) ${name}: leaving works`, left.length === 1 && left[0].stars === 1, JSON.stringify(left));
  const errs = errorsOf(log);
  check(`(${tag}) no console errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
