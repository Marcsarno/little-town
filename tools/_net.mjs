// scratch: requests per screen. node tools/_net.mjs <dist> [place]
import { launch, serveDist } from './lib.mjs';
import { PHONE } from './layout.mjs';
const dir = process.argv[2];
const srv = await serveDist({ art: true, dir });
const browser = await launch();
const screens = process.argv[3] ? [process.argv[3]] : ['home', 'town', 'school', 'tennis', 'dojo', 'squishy_shop'];
const fmt = (n) => (n / 1048576).toFixed(2);
for (const s of screens) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  const reqs = [];
  if (process.env.MBPS) { const c = await page.context().newCDPSession(page); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: Number(process.env.MBPS) * 125000, uploadThroughput: 1e6 }); }
  const t0 = Date.now();
  page.on('requestfinished', async (r) => {
    const sz = (await r.sizes()).responseBodySize;
    reqs.push({ url: new URL(r.url()).pathname, bytes: sz, t: Date.now() - t0 });
  });
  const q = (s === 'home' ? '' : `place=${s}&`) + 'nosave=1&safe=47,34';
  await page.goto(srv.url + '?' + q, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
  await page.evaluate(() => window.__lt.ready);
  const tReady = Date.now() - t0;
  const nReady = reqs.length;
  await page.waitForTimeout(4000);
  const sum = (l) => l.reduce((n, r) => n + r.bytes, 0);
  const models = reqs.filter((r) => r.url.includes('/models/'));
  const before = models.filter((r) => r.t <= tReady);
  console.log(`\n== ${s}: ready at ${tReady} ms; ${reqs.length} requests, total ${fmt(sum(reqs))} MB (models ${fmt(sum(models))} MB in ${models.length} files); before ready: ${fmt(sum(reqs.filter((r) => r.t <= tReady)))} MB, models ${before.length} files ${fmt(sum(before))} MB; after ready +${(models.length - before.length)} files ${fmt(sum(models) - sum(before))} MB`);
  for (const r of models) console.log(`   ${r.t <= tReady ? '   ' : 'late'} ${String(r.t).padStart(6)} ms  ${(r.bytes / 1024).toFixed(0).padStart(7)} KB  ${r.url.replace('/models/', '')}`);
  await page.close();
}
await browser.close();
srv.close();
