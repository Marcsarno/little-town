// Contact sheets of pack clips, drawn by the game itself (three.js, the game's light and skinning,
// the runtime retargeting of src/game/clip-pack.ts) in the clip viewer place.
//
//   node blender/people/anim/sheet.mjs --url http://127.0.0.1:5199/ | --dist DIR
//        [--clips a,b,...] [--people arianna,dad] [--views side,q] [--n 10] [--out art/review/anim]
//        [--game a,b,...]   (also a game-camera strip of these clips on Arianna: art/review/anim/game_<clip>.png)
//
// One PNG per clip: rows = person x view, columns = n frames over the clip (event frames marked).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const require = createRequire(path.join(ROOT, 'tools', 'lib.mjs'));
const { chromium } = require('playwright');
const { serveDist, GL_ARGS } = await import(path.join(ROOT, 'tools', 'lib.mjs'));

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const out = path.resolve(opt('--out', path.join(ROOT, 'art', 'review', 'anim')));
const people = opt('--people', 'arianna,dad').split(',');
const views = opt('--views', 'side,q').split(',');
const n = Number(opt('--n', 10));
const tmp = '/tmp/claude-0/s/015063221998/scratchpad/anim/frames';
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(tmp, { recursive: true });

let url = opt('--url', null), srv = null;
if (!url) { srv = await serveDist({ dir: opt('--dist', null) }); url = srv.url; }
const browser = await chromium.launch({ args: GL_ARGS });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()); });
await page.goto(url + '?place=clips&nosave=1&scale=1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
await page.evaluate(() => window.__lt.ready);
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); for (let i = 0; i < 40; i++) __lt.tick(1 / 30, false); });
await page.waitForFunction(() => window.__clips, null, { timeout: 120000 });
// hide the DOM so only the 3D view is in the picture
await page.addStyleTag({ content: '.pl-clips, .hud { display: none !important; }' });
const list = await page.evaluate(() => __clips.list());
const clips = opt('--clips', 'all') === 'all' ? list.pack : opt('--clips').split(',');
const lay = await page.evaluate(() => __lt.layout());
const pr = lay.playRect;

async function frame(person, clip, t, view, file, clipRect = pr) {
  await page.evaluate(([p, c, t, v]) => __clips.pose(p, c, t, v), [person, clip, t, view]);
  await page.screenshot({ path: file, clip: { x: lay.column.x + clipRect.x, y: lay.column.y + clipRect.y, width: clipRect.w, height: clipRect.h } });
}

for (const clip of clips) {
  const info = list.info[clip];
  if (!info) { console.log('no clip', clip); continue; }
  const dur = info.length;
  const ts = [...Array(n).keys()].map((i) => (info.loop ? (dur * i) / n : (dur * i) / (n - 1)));
  // put the events on the strip too (replacing the nearest frame)
  const marks = {};
  for (const [k, t] of Object.entries(info.events ?? {})) {
    let best = 0;
    ts.forEach((x, i) => { if (Math.abs(x - t) < Math.abs(ts[best] - t)) best = i; });
    ts[best] = t; marks[best] = k;
  }
  const cells = [];
  for (const person of people) {
    for (const view of views) {
      const row = [];
      for (const [i, t] of ts.entries()) {
        const f = `${tmp}/${clip}_${person}_${view}_${i}.png`;
        await frame(person, clip, t, view, f);
        row.push(`${t.toFixed(2)}s${marks[i] ? ' ' + marks[i] : ''}`, f);
      }
      cells.push(`${person} ${view}`, ...row);
    }
  }
  const file = path.join(out, `${clip}.png`);
  execFileSync('python3', [path.join(HERE, 'compose_sheet.py'), file, `${clip}  (${dur}s, ${info.loop ? 'loop' : 'once'})`, String(n), ...cells], { stdio: 'inherit' });
}

const game = opt('--game', '');
if (game) {
  for (const clip of game.split(',')) {
    const info = list.info[clip];
    const dur = info.length;
    const ts = [...Array(6).keys()].map((i) => (dur * i) / (info.loop ? 6 : 5));
    for (const t of Object.values(info.events ?? {})) ts[3] = t;
    ts.sort((x, y) => x - y);
    const cells = [];
    // the game camera's picture, cropped round her (about 110 px tall, as in the house)
    const box = { x: Math.round(pr.w / 2 - 95), y: Math.round(pr.y + pr.h / 2 - 110), w: 190, h: 190 };
    const row = [];
    for (const [i, t] of ts.entries()) {
      const f = `${tmp}/game_${clip}_${i}.png`;
      await frame('arianna', clip, t, 'game', f, box);
      row.push(`${t.toFixed(2)}s`, f);
    }
    cells.push('game cam', ...row);
    execFileSync('python3', [path.join(HERE, 'compose_sheet.py'), path.join(out, `game_${clip}.png`), `${clip} from the game camera (Arianna, about 110 px tall)`, '6', ...cells], { stdio: 'inherit' });
  }
}
await browser.close();
srv?.close();
