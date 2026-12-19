// Screenshots of the home scene on the reference phone (390 x 844 at 2x, upright; docs/PORTRAIT.md).
//   npx vite build --outDir <dir> && node tools/shot.mjs <outdir> [--dist <dir>] [--url http://localhost:5190/] [--day 3] [--no-art]
// Saves: title, wake-up, standing in each room and the yard, walking, the jobs card open, the
// context button by the front door, the joystick under a thumb, next to the elf, the found moment,
// the hint trail after 45 s, and the living room on a 600 x 800 window and a sideways phone.
// Prints Arianna's on-screen box for each picture (her height `tall` should be 100-130 px).
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from './lib.mjs';
import { SIDEWAYS, WIDE } from './layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const out = args[0] && !args[0].startsWith('--') ? args[0] : '.work/shots';
const day = opt('--day', '1');
fs.mkdirSync(out, { recursive: true });

const srv = opt('--url', null) ? null : await serveDist({ art: !args.includes('--no-art'), dir: opt('--dist', null) });
const base = opt('--url', null) ?? srv.url;
const browser = await launch();
const query = `nosave=1&scale=2&day=${day}${opt('--q', null) ? '&' + opt('--q', null) : ''}`;   // --q k=v: more URL settings (e.g. arianna=new)
let n = 0;
const shot = async (page, name) => {
  const file = `${out}/${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  let box = '';
  try {
    const b = await page.evaluate(() => (__lt.state().title ? null : { b: __lt.playerBox(), v: __lt.visibility(), p: __lt.layout().playRect }));
    if (b) box = `  her box x ${b.b.x} y ${b.b.y} w ${b.b.w} h ${b.b.h}, tall ${b.b.tall} px, middle at ${((b.b.midY - b.p.y) / b.p.h * 100).toFixed(0)}% of the play rect, visible ${b.v.toFixed(2)}`;
  } catch { /* not in the home */ }
  console.log('  ' + file + box);
};
const tick = (page, s) => page.evaluate((s) => {
  for (let t = 0; t < s - 1e-9; t += 1 / 30) __lt.tick(1 / 30, false);
  __lt.tick(0, true);
}, s);
const centre = (r) => [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2];

const { page, log } = await openGame(browser, base, { query });
await page.evaluate(() => __lt.setManual(true));
await page.evaluate(() => __lt.tick(0.5, true));
await shot(page, 'title');
const heights = await page.evaluate(() => __lt.heights());   // standing still, before anything happens
await page.evaluate(() => __lt.press('play'));
await tick(page, 1.5);
await shot(page, 'wake-up');

const rooms = await page.evaluate(() => __lt.house().rooms);
for (const r of rooms) {
  await page.evaluate(([x, z]) => __lt.teleport(x, z), centre(r));
  await tick(page, 2.5);
  await shot(page, 'room-' + r.id);
}

// walking north through the living room (the stick held up)
const living = rooms.find((r) => r.id === 'living') ?? rooms[0];
await page.evaluate(([x, z]) => __lt.teleport(x, z + 1.5), centre(living));
await page.evaluate(() => __lt.stick(0.25, 1));
await tick(page, 1.2);
await shot(page, 'walking');
await page.evaluate(() => __lt.stick(0, 0));

// the jobs card
await page.evaluate(() => __lt.press('jobs'));
await tick(page, 0.6);
await shot(page, 'jobs-card');
await page.evaluate(() => __lt.press('jobs'));

// by the front door: the context button
const door = await page.evaluate(() => (__lt.house().doors ?? []).find((d) => d.id === 'front'));
if (door) {
  await page.evaluate(([x, z]) => __lt.teleport(x, z - 0.5), door.pos);
  await tick(page, 1.2);
  await shot(page, 'context-button-front-door');
}

// a real thumb on the joystick (lower half), held while the picture is taken
await page.evaluate(([x, z]) => __lt.teleport(x, z), centre(living));
await tick(page, 0.5);
const lay = await page.evaluate(() => __lt.layout());
const sx = lay.column.x + lay.width * 0.3, sy = lay.column.y + lay.height * 0.78;
await page.mouse.move(sx, sy);
await page.mouse.down();
await page.mouse.move(sx + 30, sy - 45, { steps: 5 });
await tick(page, 0.8);
await shot(page, 'joystick-drag');
await page.mouse.up();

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
const p2 = await openGame(browser, base, { query: `nosave=1&scale=2&day=${Number(day) + 1}` });
await p2.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
await tick(p2.page, 46);
await shot(p2.page, 'hint-trail-46s');

// the living room on a 3:4 window and on a phone held sideways (centred column)
const others = [];
for (const [name, vp] of [['wide-600x800', WIDE], ['sideways-844x390', SIDEWAYS]]) {
  const g = await openGame(browser, base, { query, ...vp, scale: 2 });
  others.push(g.log);
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
  await g.page.evaluate(([x, z]) => __lt.teleport(x, z), centre(living));
  await tick(g.page, 2);
  await shot(g.page, name + '-living');
}

const errs = [log, p2.log, ...others].flatMap((l) => realErrors(l)).filter((e) => !/GL Driver Message/.test(e));
console.log('models:', JSON.stringify(models));
console.log('measured heights (m):', JSON.stringify(Object.fromEntries(Object.entries(heights).map(([k, v]) => [k, +v.toFixed(3)]))));
console.log(errs.length ? 'console problems:\n  ' + [...new Set(errs)].join('\n  ') : 'console: clean');
await browser.close();
srv?.close();
