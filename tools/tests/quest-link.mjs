// The test link ?nosave=1&quest=<id> (core/save.ts): a fresh game opens with that quest on at its first step, the
// first-minutes guide done, and nothing is written to the save. Checks it for the opening quest (Babcia comes home,
// the quest is pierogi step 0) and that localStorage stays empty.
//   node tools/tests/quest-link.mjs --dist <dir> [--shot file.png]
//   --url URL: the live build at that link in place of a local one (also checks ?arianna=new loads arianna_new.glb)
import { launch, serveDist } from '../lib.mjs';
import { openFlowGame } from './flow-lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const liveUrl = opt('--url', null);
const srv = liveUrl ? { url: liveUrl.replace(/\/$/, ''), close() {} } : await serveDist({ art: true, dir: opt('--dist', null) });
const browser = await launch();
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };
const { page, log } = await openFlowGame(browser, srv.url, { query: 'nosave=1&quest=pierogi' });
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
const tick = (s) => page.evaluate(async (s) => { for (let t = 0; t < s; t += 1 / 30) { __lt.tick(1 / 30, false); await null; } }, s);
let fam = [];
for (let i = 0; i < 60; i++) {
  await tick(0.5); await page.waitForTimeout(20);
  fam = await page.evaluate(() => (__lt.state().scene === 'home' ? __lt.family(false) : []));
  if (fam.some((m) => m.id === 'babcia') && fam.every((m) => m.loaded)) break;
}
const q = await page.evaluate(() => __lt.quests());
check('the pierogi quest is on', q.active?.id === 'pierogi', JSON.stringify(q.active));
check('at its first step', q.active?.step === 0, JSON.stringify(q.active));
check('Babcia is home', fam.some((m) => m.id === 'babcia'), fam.map((m) => m.id).join(','));
await tick(2);
const shot = opt('--shot', null);
if (shot) { await page.evaluate(() => __lt.tick(0, true)); await page.screenshot({ path: shot }); }
const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /save|little/i.test(k)));
check('nothing written to the save', !stored.length, stored.join(','));
const errs = log.errors.filter((e) => !e.includes('GL Driver Message') && !/status of 404/.test(e));
check('no errors', !errs.length, errs.slice(0, 3).join(' | '));
if (liveUrl) {
  // the new Arianna on trial: ?arianna=new fetches arianna_new.glb (and not arianna.glb)
  const n = await openFlowGame(browser, srv.url, { query: 'nosave=1&arianna=new' });
  await n.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
  for (let i = 0; i < 40; i++) { await n.page.evaluate(() => __lt.tick(1 / 30, true)); await n.page.waitForTimeout(150); }
  const files = n.log.requests.map((r) => r.file);
  check('?arianna=new loads the new Arianna (arianna_new.glb, not arianna.glb)', files.some((f) => f.startsWith('arianna_new')) && !files.some((f) => /^arianna\.glb/.test(f)), files.filter((f) => f.startsWith('arianna')).join(','));
  if (shot) await n.page.screenshot({ path: shot.replace(/\.png$/, '-new-arianna.png') });
}
await browser.close(); srv.close?.();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
