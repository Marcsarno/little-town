// scratch (deleted after use): what happens in the fetch station after one real swipe
import { launch, openGame, serveDist } from '../lib.mjs';
import { PHONE, layout, toClient } from '../layout.mjs';
const args = process.argv.slice(2); const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const srv = await serveDist({ art: true, dir: opt('--dist', null) });
const browser = await launch();
const g = await openGame(browser, srv.url, { query: 'nosave=1', ...PHONE });
const page = g.page;
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.5, false); });
const play = (s) => page.evaluate(async (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { __lt.tick(1 / 60, true); if ((Math.round(t * 60) % 6) === 0) await new Promise((r) => setTimeout(r, 0)); } }, s);
const spot = await page.evaluate(() => __lt.stations().find((x) => x.id === 'fetch').pos);
await page.evaluate(([x, z]) => __lt.teleport(x, z), spot);
await play(0.3);
const lay = await layout(page);
const btn = await page.evaluate(() => { const e = document.querySelector('.action:not(.station2)'); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await page.mouse.click(btn.x, btn.y);
await play(2.5);
const snap = () => page.evaluate(() => {
  const sc = __lt.scene; const t = __lt.stationTarget(); const a = __lt.state().stations.active;
  const ball = sc.stations?.get('fetch')?.part?.('ball'); const wp = ball ? ball.getWorldPosition(ball.position.clone()) : null;
  const fam = __lt.family ? __lt.family(false).map((m) => m.id + ':' + m.room) : null;
  return { a, t: t && { index: t.index, kind: t.kind, boxes: t.boxes, x: t.x, y: t.y }, ball: wp && [wp.x, wp.y, wp.z].map((v) => +v.toFixed(2)), parent: ball?.parent?.name, girl: __lt.state().player ?? null, fam };
});
console.log('start', JSON.stringify(await snap()));
const t = await page.evaluate(() => __lt.stationTarget());
const b0 = t.boxes[0]; const p = toClient(lay, b0.x + b0.w / 2, b0.y + b0.h / 2), q = toClient(lay, b0.x + b0.w / 2, b0.y + b0.h / 2 - 60);
await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up();
for (let i = 0; i < 16; i++) { await play(0.75); console.log(((i + 1) * 0.75).toFixed(2), JSON.stringify(await snap())); }
await browser.close(); srv.close?.();
