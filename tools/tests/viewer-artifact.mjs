// Test of the artifact builds of the viewer (node tools/build-viewer-artifact.mjs --out <dir> [--plain]).
//   node tools/tests/viewer-artifact.mjs --optimized <dir> --plain <dir> [--shots <dir>] [--only optimized,plain]
//     [--diary <diary folder whose viewer/ is the optimized build> --diary-plain <the same with the plain viewer/>]   (also through the diary page)
// Each folder is served from a deep sub-path (http://127.0.0.1:PORT/some/deep/path/) as a claude.ai artifact host would,
// with a strict Content-Security-Policy and inside <iframe sandbox="allow-scripts"> (an opaque origin: no localStorage),
// at 390 x 844, once with WebAssembly allowed ('wasm-unsafe-eval' added to the policy) and once exactly as the strict policy is
// (no wasm permission: Chromium then refuses to compile any WebAssembly module). Models are served as application/octet-stream
// (the worst plausible type) and with Access-Control-Allow-Origin: * (a sandboxed frame has no origin of its own, so its fetches of
// its own files are cross-origin: a host that serves the page this way must send that header).
// Checks per run: all 23 characters load and show, a clip plays, an outfit goes on (Arianna), no console error or warning, no failed
// request, every request stays inside the folder, no read of the game's save, no sound. Where WebAssembly is blocked the optimized
// page must say "could not unpack its models here" (not a blank view) and the plain page must still work.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch } from '../lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const dirs = { optimized: opt('--optimized'), plain: opt('--plain') };
const shots = opt('--shots');
const only = opt('--only', 'optimized,plain,diary').split(',');
const diaryDirs = { optimized: opt('--diary'), plain: opt('--diary-plain') };
if (shots) fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'application/octet-stream' };
const BASE = '/some/deep/path/';
// (the diary page itself loads its web font from Google Fonts: for the diary entry the policy also lets style-src / font-src reach those two hosts)
const csp = (wasm, fonts = false) => `default-src 'self'; script-src 'self' 'unsafe-inline'${wasm ? " 'wasm-unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'${fonts ? ' https://fonts.googleapis.com' : ''}; ${fonts ? "font-src 'self' https://fonts.gstatic.com; " : ''}img-src data: blob: 'self'; connect-src 'self'`;

function serve(dir, wasm, cors, fonts = false) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    seen.push(p);
    if (p === '/frame.html') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<!doctype html><body style="margin:0"><iframe id="f" sandbox="allow-scripts" src="${BASE}index.html" style="border:0;width:390px;height:844px;display:block"></iframe></body>`);
      return;
    }
    const file = p.startsWith(BASE) ? path.join(dir, p.slice(BASE.length) || 'index.html') : null;
    if (file && file.startsWith(path.resolve(dir)) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const h = { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'content-security-policy': csp(wasm, fonts) };
      if (cors) h['access-control-allow-origin'] = '*';
      res.writeHead(200, h);
      fs.createReadStream(file).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, seen, url: `http://127.0.0.1:${server.address().port}` })));
}

const WATCH = () => {
  window.__touched = { save: [], audio: 0 };
  try {
    for (const m of ['getItem', 'setItem', 'removeItem']) {
      const orig = Storage.prototype[m];
      Storage.prototype[m] = function (k, ...rest) { if (k === 'little-town-save-v1') window.__touched.save.push(m); return orig.call(this, k, ...rest); };
    }
  } catch { /* none */ }
  for (const n of ['AudioContext', 'webkitAudioContext']) { const A = window[n]; if (A) window[n] = function (...a) { window.__touched.audio++; return new A(...a); }; }
};

const browser = await launch();

async function run(variant, wasm, cors = true) {
  const dir = path.resolve(dirs[variant]);
  const tag = `${variant}, ${wasm ? 'wasm allowed' : 'no wasm permission'}${cors ? '' : ', no CORS header'}`;
  const files = fs.readdirSync(path.join(dir, 'models'));
  const { server, seen, url } = await serve(dir, wasm, cors);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: false });
  const errors = [], failed = [];
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) errors.push(`${m.type()}: ${m.text().slice(0, 220)}`); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 220)));
  page.on('requestfailed', (r) => failed.push(`failed ${new URL(r.url()).pathname}`));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.addInitScript(WATCH);
  await page.goto(url + '/frame.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#f');
  let frame = null;
  for (let i = 0; i < 100 && !frame; i++) { frame = page.frames().find((f) => f.url().includes(BASE)); if (!frame) await new Promise((r) => setTimeout(r, 100)); }
  if (!frame) { check(`${tag}: the page loads in the sandboxed frame`, false, 'frame not found'); await page.close(); server.close(); return; }

  const blockedWasm = variant === 'optimized' && !wasm;
  if (blockedWasm) {
    await frame.waitForFunction(() => /could not unpack/.test(document.getElementById('msg').textContent), null, { timeout: 30000 }).catch(() => {});
    const m = await frame.evaluate(() => ({ msg: document.getElementById('msg').textContent, hidden: document.getElementById('msg').hidden, err: document.getElementById('msg').classList.contains('error'), viewer: typeof window.__viewer, chips: document.querySelectorAll('#who .chip').length }));
    const modelReqs = seen.filter((p) => p.includes('/models/'));
    check(`${tag}: WebAssembly blocked -> the page says "could not unpack its models here" (not a blank view) and starts no model download`, /could not unpack its models here/.test(m.msg) && !m.hidden && m.err && modelReqs.length === 0, JSON.stringify({ ...m, modelRequests: modelReqs.length }));
    check(`${tag}: ... and no uncaught error`, !errors.some((e) => e.startsWith('pageerror')), errors.join(' | ') || 'no console error either');
    if (errors.length) console.log(`  console while blocked: ${errors.join(' | ')}`);
    if (shots) await page.screenshot({ path: path.join(shots, `artifact-${variant}-nowasm.png`) });
    await page.close(); server.close();
    return;
  }

  await frame.waitForFunction(() => window.__viewer && __viewer.state().id === 'arianna' && __viewer.state().clip === 'idle', null, { timeout: 180000 }).catch(() => {});
  const first = await frame.evaluate(() => ({ id: window.__viewer ? __viewer.state().id : null, msg: document.getElementById('msg').textContent, hidden: document.getElementById('msg').hidden, nChips: document.querySelectorAll('#who .chip').length })).catch((e) => ({ id: null, msg: String(e) }));
  check(`${tag}: the page starts in the sandboxed frame (23 chips, Arianna shown, no message)`, first.id === 'arianna' && first.nChips === 23 && first.hidden === true, JSON.stringify(first));
  if (first.id !== 'arianna') { console.log('  errors: ' + errors.join(' | ')); await page.close(); server.close(); return; }
  const storage = await frame.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(window, 'localStorage');
    return { guarded: !!d && 'value' in d, nosave: new URLSearchParams(location.search).has('nosave'), search: location.search };
  });
  const ids = await frame.evaluate(() => __viewer.ids);
  const bad = [];
  for (const id of ids) {
    await frame.click(`#who .chip[data-id="${id}"]`, { timeout: 20000 });
    try { await frame.waitForFunction((want) => __viewer.state().id === want && __viewer.state().clip === 'idle' && document.getElementById('msg').hidden, id, { timeout: 60000 }); }
    catch { bad.push(`${id}: ${await frame.evaluate(() => document.getElementById('msg').textContent)}`); continue; }
    await frame.evaluate(() => __viewer.draw());
    const b = await frame.evaluate(() => __viewer.screenBox());
    const s = await frame.evaluate(() => __viewer.state());
    const inside = b.x0 >= 0 && b.x1 <= b.w && b.y0 >= 0 && b.y1 <= b.h && b.y1 - b.y0 > 0.3 * b.h;
    const rows = await frame.evaluate(() => document.querySelectorAll('#list .row[data-kind="clip"]').length);
    if (!inside || s.shown.length !== 1 || s.shown[0] !== id || rows < 9) bad.push(`${id}: box ${JSON.stringify([b.x0 | 0, b.x1 | 0, b.y0 | 0, b.y1 | 0, b.w, b.h])} shown ${s.shown} rows ${rows}`);
    if (shots && (id === 'arianna' || id === 'baxter' || id === 'gumdrop')) await page.screenshot({ path: path.join(shots, `artifact-${variant}-${wasm ? 'wasm' : 'nowasm'}-${id}.png`) });
  }
  check(`${tag}: all ${ids.length} characters load and show fully inside the 3D view with their clip lists`, bad.length === 0, bad.slice(0, 4).join(' | '));
  // a clip plays: the bones move in real time
  await frame.click('#who .chip[data-id="arianna"]');
  await frame.waitForFunction(() => __viewer.state().id === 'arianna' && document.getElementById('msg').hidden, null, { timeout: 60000 });
  await frame.evaluate(() => __viewer.manual(true));      // the clock is moved by hand: no dependence on the software renderer's frame rate
  await frame.click('#list .row[data-name="walk"] .pick');
  const b0 = await frame.evaluate(() => __viewer.bones());
  await frame.evaluate(() => __viewer.step(0.4, true));
  const b1 = await frame.evaluate(() => __viewer.bones());
  const t = await frame.evaluate(() => __viewer.state());
  let move = 0;
  for (const k of Object.keys(b0)) if (b1[k]) move = Math.max(move, Math.hypot(b0[k][0] - b1[k][0], b0[k][1] - b1[k][1], b0[k][2] - b1[k][2]));
  check(`${tag}: a tapped clip (walk) plays: the clock runs and the bones move`, t.clip === 'walk' && t.t > 0 && move > 0.01, `clip ${t.clip}, t ${t.t.toFixed(2)} s, bones moved ${move.toFixed(3)} m`);
  // an outfit and a hat (the wardrobe file)
  await frame.click('#t-outfit');
  await frame.click('#outfits .opt[data-tab="outfit"][data-id="mint"]').catch(async () => { const first = await frame.evaluate(() => document.querySelector('#outfits .opt[data-tab="outfit"]:not([aria-pressed="true"])').dataset.id); await frame.click(`#outfits .opt[data-tab="outfit"][data-id="${first}"]`); });
  await frame.click('#outfits .opt[data-tab="head"][data-id="head_bow"]');
  await frame.waitForFunction(() => __viewer.worn()?.look?.head === 'head_bow', null, { timeout: 30000 });
  await frame.evaluate(() => __viewer.draw());
  const w = await frame.evaluate(() => __viewer.worn());
  check(`${tag}: an outfit and a hat go on (wardrobe_items.glb loads)`, !!w.found.look_head_bow && w.found.look_head_bow.visible && w.found.look_head_bow.meshes > 0, JSON.stringify({ look: w.look, hat: !!w.found.look_head_bow }));
  if (shots) await page.screenshot({ path: path.join(shots, `artifact-${variant}-${wasm ? 'wasm' : 'nowasm'}-outfit.png`) });
  const touched = await frame.evaluate(() => window.__touched);
  check(`${tag}: no console error or warning, no failed request`, errors.length === 0 && failed.length === 0, [...errors, ...failed].slice(0, 4).join(' | '));
  const outside = seen.filter((p) => p !== '/frame.html' && !p.startsWith(BASE));
  const models = seen.filter((p) => p.startsWith(BASE + 'models/')).map((p) => p.slice((BASE + 'models/').length));
  check(`${tag}: every request stays inside the folder (${seen.length} requests, ${new Set(models).size} model files, all present in models/, none a .glb)`, outside.length === 0 && models.every((m) => files.includes(m) && !m.endsWith('.glb')), outside.slice(0, 3).join(', ') || `models fetched: ${[...new Set(models)].length} of ${files.length} files`);
  check(`${tag}: the game save is never touched, no sound, no query string added (guarded storage: ${storage.guarded})`, touched.save.length === 0 && touched.audio === 0 && storage.search === '', JSON.stringify({ touched, storage }));
  await page.close();
  server.close();
}

/** The same page opened on its own (not in a frame): localStorage works there, so this proves the save is really left alone. */
async function runTop(variant) {
  const dir = path.resolve(dirs[variant]);
  const tag = `${variant}, on its own (storage available, a saved game present)`;
  const { server, seen, url } = await serve(dir, true, true);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) errors.push(`${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 200)));
  const SAVE = JSON.stringify({ day: 9, stars: 77, look: { outfit: 'mint', head: 'head_santa', extra: 'none', seen: 3 } });
  await page.addInitScript((save) => { if (!localStorage.getItem('little-town-save-v1')) localStorage.setItem('little-town-save-v1', save); }, SAVE);
  await page.addInitScript(WATCH);
  await page.goto(url + BASE + 'index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__viewer && __viewer.state().id === 'arianna' && __viewer.state().clip === 'idle', null, { timeout: 180000 });
  await page.click('#t-outfit');
  await page.click('#outfits .opt[data-tab="head"][data-id="head_bow"]');
  await page.waitForFunction(() => __viewer.worn()?.look?.head === 'head_bow', null, { timeout: 30000 });
  const r = await page.evaluate(() => { const touched = JSON.parse(JSON.stringify(window.__touched)); return { touched, save: localStorage.getItem('little-town-save-v1'), look: __viewer.worn().look, search: location.search }; });
  check(`${tag}: the saved game is not read (its look is not worn), not written, the address gets no query`, r.touched.save.length === 0 && r.save === SAVE && r.look.outfit === 'original' && r.search === '', JSON.stringify({ touched: r.touched, look: r.look, search: r.search, saveSame: r.save === SAVE }));
  check(`${tag}: no console error or warning`, errors.length === 0, errors.slice(0, 3).join(' | '));
  void seen;
  await page.close();
  server.close();
}
/** Through the diary page: card -> viewer in a full-screen frame -> a character, a clip -> close. The diary sits in a sandboxed frame
 *  (as on the host) and the viewer in a frame inside it. */
async function runDiary(variant, wasm) {
  const dir = path.resolve(diaryDirs[variant]);
  const tag = `diary page + ${variant} viewer, ${wasm ? 'wasm allowed' : 'no wasm permission'}`;
  const { server, seen, url } = await serve(dir, wasm, true, true);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = [], failed = [];
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) errors.push(`${m.type()}: ${m.text().slice(0, 220)}`); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 220)));
  page.on('requestfailed', (r) => failed.push(`failed ${new URL(r.url()).pathname}`));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  const outside = [];
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '/* no network in the test */' }));
  await page.addInitScript(WATCH);
  await page.goto(url + '/frame.html', { waitUntil: 'domcontentloaded' });
  let d = null;
  for (let i = 0; i < 100 && !d; i++) { d = page.frames().find((f) => f.url().endsWith(BASE + 'index.html')); if (!d) await new Promise((r) => setTimeout(r, 100)); }
  await d.waitForSelector('#viewer-open', { timeout: 30000 });
  const card = await d.evaluate(() => { const c = document.getElementById('viewer-sec'), b = c.getBoundingClientRect(); return { h: c.querySelector('h2').textContent, top: Math.round(b.top + scrollY), btn: document.getElementById('viewer-open').getBoundingClientRect().height, link: document.getElementById('viewer-link').getAttribute('href'), oldSection: !!document.getElementById('models-sec') }; });
  check(`${tag}: the diary shows a large "Characters and animations" card near the top, with a plain link as fallback, and no old 3D models section`, card.h === 'Characters and animations' && card.top < 700 && card.btn >= 44 && card.link === 'viewer/index.html' && !card.oldSection, JSON.stringify(card));
  if (shots) await page.screenshot({ path: path.join(shots, `diary-${variant}-${wasm ? 'wasm' : 'nowasm'}-card.png`) });
  await d.click('#viewer-open');
  let v = null;
  for (let i = 0; i < 100 && !v; i++) { v = page.frames().find((f) => f.url().endsWith('/viewer/index.html')); if (!v) await new Promise((r) => setTimeout(r, 100)); }
  const open = await d.evaluate(() => ({ shown: !document.getElementById('vbox').hidden, src: document.getElementById('vframe').getAttribute('src'), locked: document.body.style.overflow }));
  check(`${tag}: the card opens the viewer full screen in a frame`, !!v && open.shown && open.src === 'viewer/index.html' && open.locked === 'hidden', JSON.stringify(open));
  if (variant === 'optimized' && !wasm) {
    await v.waitForFunction(() => /could not unpack/.test(document.getElementById('msg').textContent), null, { timeout: 30000 }).catch(() => {});
    const msg = await v.evaluate(() => document.getElementById('msg').textContent);
    check(`${tag}: WebAssembly blocked -> the viewer inside the diary says it could not unpack its models`, /could not unpack its models here/.test(msg), msg);
    if (shots) await page.screenshot({ path: path.join(shots, 'diary-optimized-nowasm-viewer.png') });
  } else {
    await v.waitForFunction(() => window.__viewer && __viewer.state().id === 'arianna' && __viewer.state().clip === 'idle', null, { timeout: 180000 });
    await v.click('#who .chip[data-id="dad"]');
    await v.waitForFunction(() => __viewer.state().id === 'dad' && __viewer.state().clip === 'idle' && document.getElementById('msg').hidden, null, { timeout: 60000 });
    await v.evaluate(() => __viewer.manual(true));
    await v.click('#list .row[data-name="walk"] .pick');
    const b0 = await v.evaluate(() => __viewer.bones());
    await v.evaluate(() => __viewer.step(0.4, true));
    const b1 = await v.evaluate(() => __viewer.bones());
    let move = 0;
    for (const k of Object.keys(b0)) if (b1[k]) move = Math.max(move, Math.hypot(b0[k][0] - b1[k][0], b0[k][1] - b1[k][1], b0[k][2] - b1[k][2]));
    const st = await v.evaluate(() => __viewer.state());
    check(`${tag}: a character (Dad) loads in the viewer and a clip (walk) plays`, st.id === 'dad' && st.clip === 'walk' && move > 0.01, `bones moved ${move.toFixed(3)} m`);
    if (shots) await page.screenshot({ path: path.join(shots, `diary-${variant}-${wasm ? 'wasm' : 'nowasm'}-viewer.png`) });
  }
  await d.click('#vbox-x');
  const closed = await d.evaluate(() => ({ hidden: document.getElementById('vbox').hidden, src: document.getElementById('vframe').getAttribute('src'), locked: document.body.style.overflow, card: document.getElementById('viewer-open').getBoundingClientRect().height > 0 }));
  check(`${tag}: Close returns to the diary (overlay gone, the viewer's frame emptied, scrolling back)`, closed.hidden && closed.src === 'about:blank' && closed.locked === '' && closed.card, JSON.stringify(closed));
  const touched = await d.evaluate(() => window.__touched).catch(() => null);
  const strange = seen.filter((p) => p !== '/frame.html' && !p.startsWith(BASE));
  check(`${tag}: no console error or warning, no failed request, nothing requested outside the folder, no save access`, errors.length === 0 && failed.length === 0 && strange.length === 0 && (!touched || touched.save.length === 0), [...errors, ...failed, ...strange].slice(0, 4).join(' | ') + ` (${seen.length} requests)`);
  void outside;
  await page.close();
  server.close();
}
for (const variant of ['optimized', 'plain']) {
  if (!only.includes(variant) || !dirs[variant]) continue;
  await run(variant, true);
  await run(variant, false);
}
if (only.includes('cors') && dirs.plain) {
  // what a host without the CORS header would do to a sandboxed frame (information, not a requirement)
  await run('plain', true, false);
}
for (const variant of ['optimized', 'plain']) if (only.includes(variant) && dirs[variant]) await runTop(variant);
if (only.includes('diary')) for (const variant of ['optimized', 'plain']) if (diaryDirs[variant]) { await runDiary(variant, true); await runDiary(variant, false); }
await browser.close();
const failedAll = results.filter((r) => !r.ok);
console.log(`\n${results.length - failedAll.length} passed, ${failedAll.length} failed`);
for (const f of failedAll) console.log(`FAIL  ${f.name}  -- ${f.detail}`);
process.exit(failedAll.length ? 1 : 0);
