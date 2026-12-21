// In-game check for the polish pass (blender/polish/README.md): the home on the reference phone, once with the
// shipped models and once with ?polish=1 (the new versions in models/polish/), Arianna walked up to each family
// member in turn; saves the whole screen and a crop round each of them, at the phone's real pixels.
//   npx vite build --outDir <dir> && node tools/polish-check.mjs <outdir> --dist <dir> [--day 2] [--at 0.6,0.5]
// Writes <outdir>/<who>_{before,after}.png (crops), <outdir>/<who>_{before,after}_screen.png, boxes.json, and
// house_<thing>_{before,after}_screen.png standing at the house things of round 3 (--no-house: skip those),
// and with --chores chore_<id>_{before,after}_screen.png in the close camera of each home chore (--no-family: skip people).
import fs from 'node:fs';
import { launch, openGame, serveDist } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const out = args[0] && !args[0].startsWith('--') ? args[0] : '.work/polish-check';
const day = opt('--day', '2');
const [DX, DZ] = (opt('--at', '0.6,0.5')).split(',').map(Number);   // where she stands from each of them (m)
fs.mkdirSync(out, { recursive: true });
const srv = await serveDist({ art: true, dir: opt('--dist', null) });
const browser = await launch();
const tick = (page, s) => page.evaluate((s) => {
  for (let t = 0; t < s - 1e-9; t += 1 / 30) __lt.tick(1 / 30, false);
  __lt.tick(0, true);
}, s);
const boxes = {};
// where she stands for the house pictures (game x, z): the stations of house.json, the sofa from the south
const HOUSE_SPOTS = args.includes('--no-house') ? [] : [['bed', -5.3, -3.75], ['toybox', -3.95, -2.45], ['tree', 2.0, -3.25],
  ['kitchen', 5.6, -4.75], ['teeth', -7.05, 3.25], ['bath', -6.75, 1.45], ['sofa', -0.75, -1.0], ['piano', 2.35, 3.1]];

const CHORES = args.includes('--chores') ? ['bed', 'tidy', 'tree', 'dishes', 'teeth', 'piano'] : [];

for (const [tag, extra] of [['before', ''], ['after', '&polish=1']]) {
  const { page } = await openGame(browser, srv.url, { query: `nosave=1&scale=2&day=${day}${extra}` });
  await page.evaluate(() => __lt.setManual(true));
  await page.evaluate(() => __lt.tick(0.5, true));
  await page.evaluate(() => __lt.press('play'));
  await tick(page, 2);
  await page.evaluate(() => __lt.tutorial('skip'));
  await tick(page, 1);
  // the grandparents load after the ones at home every day: wait for all of them (up to 40 s)
  await page.waitForFunction(() => __lt.family(false).every((m) => m.loaded), null, { timeout: 40000 }).catch(() => {});
  await tick(page, 0.5);
  const fam = await page.evaluate(() => __lt.family(false));
  const who = fam.filter((m) => m.loaded).map((m) => ({ id: m.id, x: m.x, z: m.z }));
  const her = await page.evaluate(() => { const b = __lt.playerBox(); return b; });
  // Arianna and Baxter first (where she wakes up), then each family member with her standing just south of them
  const visits = args.includes('--no-family') ? [] : [{ id: 'arianna', x: null, z: null }, ...who];
  for (const v of visits) {
    if (v.x !== null) {
      await page.evaluate(([x, z]) => __lt.teleport(x, z), [v.x + DX, v.z + DZ]);
      await tick(page, 2.5);
    }
    const lay = await page.evaluate(() => __lt.layout().column);
    let box;
    if (v.id === 'arianna') {
      const b = await page.evaluate(() => __lt.playerBox());
      const bx = await page.evaluate(() => __lt.help().baxter);
      box = { x: b.x, y: b.y, w: b.w, h: b.h };
      if (bx) boxes[tag + ':baxter'] = bx;
    } else {
      const m = (await page.evaluate(() => __lt.family(true))).find((m) => m.id === v.id);
      if (!m?.visible || !m.box) continue;
      box = m.box;
    }
    boxes[tag + ':' + v.id] = box;
    const pad = Math.max(box.w, box.h) * 0.35;
    const clip = { x: lay.x + box.x - pad, y: lay.y + box.y - pad, width: box.w + 2 * pad, height: box.h + 2 * pad };
    await page.screenshot({ path: `${out}/${v.id}_${tag}_screen.png` });
    await page.screenshot({ path: `${out}/${v.id}_${tag}.png`, clip });
    console.log(tag, v.id, JSON.stringify(box));
    if (v.id === 'arianna' && boxes[tag + ':baxter']) {
      const b = boxes[tag + ':baxter'];
      const p2 = Math.max(b.w, b.h) * 0.5;
      await page.screenshot({ path: `${out}/baxter_${tag}.png`, clip: { x: lay.x + b.x - p2, y: lay.y + b.y - p2, width: b.w + 2 * p2, height: b.h + 2 * p2 } });
    }
  }
  void her;
  // the house things (round 3): she stands at each station (the sofa: just south of it); whole screens
  for (const [id, x, z] of HOUSE_SPOTS) {
    await page.evaluate(([x, z]) => __lt.teleport(x, z), [x, z]);
    await tick(page, 2.5);
    await page.screenshot({ path: `${out}/house_${id}_${tag}_screen.png` });
    console.log(tag, 'house', id);
  }
  // --chores: the close camera of each home chore that shows one of the round 3 things (first step, nothing done)
  for (const id of CHORES) {
    const ok = await page.evaluate((id) => __lt.startStation(id), id);
    await tick(page, 3);
    await page.screenshot({ path: `${out}/chore_${id}_${tag}_screen.png` });
    console.log(tag, 'chore', id, ok);
    await page.evaluate(() => __lt.press('back'));
    await tick(page, 2);
  }
  await page.close();
}
fs.writeFileSync(`${out}/boxes.json`, JSON.stringify(boxes, null, 1));
await browser.close();
srv.close?.();
