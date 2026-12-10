// Screenshots of the home scene at phone size (844x390 at 2x, like an iPhone held sideways).
//   npm run build && node tools/shot.mjs <outdir> [--url http://localhost:5190/] [--day 3] [--no-art]
// Saves: title, one picture standing in each room, next to the elf, the found moment, the hint
// trail after 45 s, and an upright (portrait) phone.
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const out = args[0] && !args[0].startsWith('--') ? args[0] : '.work/shots';
const day = opt('--day', '1');
fs.mkdirSync(out, { recursive: true });

const srv = opt('--url', null) ? null : await serveDist({ art: !args.includes('--no-art') });
const base = opt('--url', null) ?? srv.url;
const browser = await launch();
const query = `nosave=1&scale=2&day=${day}`;
let n = 0;
const shot = async (page, name) => {
  const file = `${out}/${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  ' + file);
};
const tick = (page, s) => page.evaluate((s) => {
  for (let t = 0; t < s - 1e-9; t += 1 / 30) __lt.tick(1 / 30, false);
  __lt.tick(0, true);
}, s);

const { page, log } = await openGame(browser, base, { query, scale: 2 });
await page.evaluate(() => __lt.setManual(true));
await page.evaluate(() => __lt.tick(0.5, true));
await shot(page, 'title');
const heights = await page.evaluate(() => __lt.heights());   // standing still, before anything happens
await page.evaluate(() => __lt.press('play'));
await tick(page, 1.5);
await shot(page, 'wake-up');

const rooms = await page.evaluate(() => __lt.house().rooms);
for (const r of rooms) {
  await page.evaluate(([x, z]) => __lt.teleport(x, z), [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2]);
  await tick(page, 2.5);
  await shot(page, 'room-' + r.id);
}

// next to Gumdrop, beside him (not in front, where she would hide him from the camera)
const elf = (await page.evaluate(() => __lt.state())).elf;
await page.evaluate(([x, z]) => {
  for (const [dx, dz] of [[-0.9, 0.3], [0.9, 0.3], [0, 0.9]]) {
    const p = __lt.teleport(x + dx, z + dz);
    if (Math.hypot(p.x - x, p.z - z) < 1.2) return;
  }
}, [elf.x, elf.z]);
await tick(page, 2);
await shot(page, `elf-${elf.spot}`);
await page.evaluate(() => __lt.press('found'));
await tick(page, 0.7);
await shot(page, 'elf-found');
await tick(page, 2);
await shot(page, 'elf-found-after');
const models = (await page.evaluate(() => __lt.state())).models;

// the hint trail: a slow morning on the next day
const p2 = await openGame(browser, base, { query: `nosave=1&scale=2&day=${Number(day) + 1}`, scale: 2 });
await p2.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
await tick(p2.page, 46);
await shot(p2.page, 'hint-trail-46s');

// upright phone: the game turns itself
const p3 = await openGame(browser, base, { query, width: 390, height: 844, scale: 2 });
await p3.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
await tick(p3.page, 1.5);
await shot(p3.page, 'portrait');

const errs = [log, p2.log, p3.log].flatMap((l) => realErrors(l)).filter((e) => !/GL Driver Message/.test(e));
console.log('models:', JSON.stringify(models));
console.log('measured heights (m):', JSON.stringify(Object.fromEntries(Object.entries(heights).map(([k, v]) => [k, +v.toFixed(3)]))));
console.log(errs.length ? 'console problems:\n  ' + [...new Set(errs)].join('\n  ') : 'console: clean');
await browser.close();
srv?.close();
