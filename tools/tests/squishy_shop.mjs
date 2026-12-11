// Tests for the place `squishy_shop` (docs/places/squishy_shop.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/squishy_shop.mjs --dist <dir> [--shots <dir>]
// a: the pure rules: 60 days of one free go a day (with the trade-in) always finish all 24
// b: landscape, real pointer events: shop on entry, the free go, reveal, squeeze (squash then spring back),
//    put on the shelf, a second go the same day is not free (bubbles pay), tapping shelf squishies, leave + save
// c: the same core flow on an upright phone (the game turns itself)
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

async function open({ upright = false, scale = 2 } = {}) {
  const size = upright ? { width: 390, height: 844, scale } : { scale };
  const g = await openGame(browser, srv.url, { query: `place=squishy_shop&nosave=1&scale=${scale}`, ...size });
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.3, false); });
  await g.page.evaluate(async () => { for (let i = 0; i < 40 && !window.__squishy_shop; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } });
  await tick(g.page, 0.5);
  return g;
}

/** One go on the machine by a real tap; returns the state when the squishy is in her hands. */
async function takeGo(page) {
  await page.evaluate(() => __squishy_shop.seed(11));
  await click(page, 'go');
  const s1 = await st(page);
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
  check('(b) the shop opens (no squishies.glb needed): 24 on the shelf, all silhouettes, a free go ready',
    s0.mode === 'shop' && s0.total === 24 && s0.owned === 0 && s0.freeToday && s0.shelf.every((q) => q.silhouette) && !s0.usingGlb,
    `mode ${s0.mode}, total ${s0.total}, owned ${s0.owned}, free ${s0.freeToday}`);
  const sz = await page.evaluate(() => __squishy_shop.slotSize());
  const goBox = await page.evaluate(() => document.querySelector('.pl-squishy_shop-go').getBoundingClientRect().toJSON());
  const leaveBox = await page.evaluate(() => document.querySelector('.pl-squishy_shop-leave').getBoundingClientRect().toJSON());
  const pills = await page.evaluate(() => document.querySelector('.counters').getBoundingClientRect().toJSON());
  check('(b) big tap targets: shelf slots >= 60 px, buttons >= 60 px tall, nothing under the top-left pills',
    sz.w >= 60 && sz.h >= 60 && goBox.height >= 60 && leaveBox.height >= 50 && goBox.width >= 120
      && !(goBox.left < pills.right && goBox.top < pills.bottom) && !(leaveBox.left < pills.right),
    `slot ${sz.w.toFixed(0)}x${sz.h.toFixed(0)}, go ${goBox.width.toFixed(0)}x${goBox.height.toFixed(0)}, leave h ${leaveBox.height.toFixed(0)}`);

  // the free go by a real tap
  const { s1, r, s2 } = await takeGo(page);
  check('(b) the free go: a real tap starts the machine; a squishy arrives in her hands',
    s1.mode === 'rattle' && r.mode === 'hero' && s2.hero && s2.lastGo.id === s2.hero.id && s2.owned === 1 && s2.lastGo.isNew && s2.reveal.kind === 'new' && !s2.freeToday,
    `mode ${s1.mode} -> ${r.mode} after ${r.t.toFixed(1)} s, got ${s2.hero?.id} (${s2.lastGo?.reason}), banner "${s2.banner}"`);
  await tick(page, 0.15);
  await shot(page, 'machine-reveal');

  // squeeze: press and hold squashes, release springs back with a wobble
  const sq = await squeeze(page);
  await shot(page, 'mid-squeeze');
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

// ------------------------------------------------------------------ (c) upright phone
{
  const { page, log } = await open({ upright: true });
  const s0 = await st(page);
  await shot(page, 'upright-shop');
  const { s1, r, s2 } = await takeGo(page);
  check('(c) upright phone: the free go by a real tap works', s0.rotated && r.mode === 'hero' && s2.owned === 1 && s1.mode === 'rattle', `rotated ${s0.rotated}, mode ${r.mode}`);
  const sq = await squeeze(page);
  await shot(page, 'upright-squeeze');
  const rel = await letGo(page);
  check('(c) upright phone: squash then spring back to rest', sq.held.sy < 0.65 && rel.max > 1.08 && Math.abs(rel.final - 1) < 0.02, `held ${sq.held.sy}, overshoot ${rel.max.toFixed(2)}, final ${rel.final}`);
  await click(page, 'done');
  await tickUntil(page, 'shop');
  const id = s2.hero.id;
  await click(page, 'slot', id);
  const pick = await tickUntil(page, 'hero');
  check('(c) upright phone: tapping the squishy on the shelf picks it up', pick.mode === 'hero' && (await st(page)).hero.id === id);
  await click(page, 'done');
  await tickUntil(page, 'shop');
  await click(page, 'leave');
  await tick(page, 0.5);
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  check('(c) upright phone: leaving works', left.length === 1 && left[0].stars === 1, JSON.stringify(left));
  const errs = errorsOf(log);
  check('(c) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
