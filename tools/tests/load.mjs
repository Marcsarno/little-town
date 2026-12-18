// The loading cover and what the game downloads, at 390 x 844, in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/optimize-models.mjs --dir <dir>/models
//   node tools/tests/load.mjs --dist <dir> [--shots <folder>] [--mbps 24]
// The page is served by this file's own server (real Content-Length, a bandwidth limit, so the bar has
// time to move). Checks:
// a: at start the cover shows (title, bar, no spinner-only screen), the bar moves up (never down) while the
//    models arrive, the cover goes away, and the first playable frame is there (Play works)
// b: the cover looks right and nothing sticks out at 390 x 844 and 844 x 390 (inside the screen, text readable)
// c: entering a place from home shows the cover (the place's name, a bar that moves) and it goes away
// d: with a model request blocked (house.glb) the cover does not hang: "Try again" shows, is a real 56 px+
//    button inside the screen and not covered; with the block lifted, pressing it finishes the load
// e: a model request that never answers: the same, after the stall time (?stall=2 here)
// g: models sent compressed (gzip, Content-Length is the compressed size): the bar still moves and the game loads
// h: the game's own script never arrives (the page's JS is blocked): after 30 s the cover offers "Try again" (a reload) instead of hanging
// i: after every transition (home -> town -> school -> town -> home) the loading cover must not be over the screen
//    once the new scene is the current one: nothing of #loading sits at the centre of the screen or over any button
//    (also with a slow CPU, where a scene's fade-in takes a second or more)
// j: real taps, no test hooks for the taps (a touch tap at the button's centre, in real time, the way a phone gets it), once
//    at full speed and once with the CPU throttled 4x: Play on the title; at the garage door (placed by the hook) the real
//    "Drive out" tap; a real tap on a car in the picker (nothing of the loading cover is over it, the picker closes, she
//    drives); a real tap on the where-to button and on one choice in the sheet (the town guides her there)
// f: downloaded bytes before the first playable frame and until 3 s after it stay under the budget (only for a build
//    that went through tools/optimize-models.mjs)
// --shots saves pictures of the cover (about 40 %, a place, the Try again state).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT, launch } from '../lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const dist = path.resolve(opt('--dist', path.join(ROOT, 'dist')));
const shots = opt('--shots', null);
const only = opt('--only', 'a,b,c,d,e,f,g,h,i,j').split(',');
const mbps = Number(opt('--mbps', 24));
if (shots) fs.mkdirSync(shots, { recursive: true });
const optimized = fs.existsSync(path.join(dist, 'models', 'optimized.json'));
/** Budgets, MB (measured on the optimized build: ~8.6 MB in all for the home, models ~7.3 MB). */
// (homeModels 9.0 MB: the new run clips for Arianna and the cast took the home models from 8.5 to 8.74 MB.)
const BUDGET = { homeAll: 10.5, homeModels: 9.0 };

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
/** dist/ with a bandwidth limit on models/ and a Content-Length on everything. */
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.join(dist, rel);
    if (!file.startsWith(dist) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    let buf = fs.readFileSync(file);
    const headers = { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' };
    if (compress && rel.startsWith('models/') && /\.glb$/.test(rel)) {
      // a compressed transfer: Content-Length is the compressed size, the bytes the page reads are the real ones
      buf = zlib.gzipSync(buf);
      headers['content-encoding'] = 'gzip';
    }
    res.writeHead(200, { ...headers, 'content-length': buf.length });
    if (!rel.startsWith('models/') || buf.length < 20000) {
      res.end(buf);
      return;
    }
    const chunk = Math.round((rate * 125000) / 50);   // 50 pieces a second
    let at = 0;
    const timer = setInterval(() => {
      if (res.destroyed) return clearInterval(timer);
      res.write(buf.subarray(at, at + chunk));
      at += chunk;
      if (at >= buf.length) {
        clearInterval(timer);
        res.end();
      }
    }, 20);
    res.on('close', () => clearInterval(timer));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })));
}

let compress = false;
let rate = mbps;   // Mbit/s for models/ (section c slows it down: the bar needs time to be seen while the page is busy)
const srv = await serve();
const browser = await launch();

async function open(query = 'nosave=1', size = { width: 390, height: 844 }, setup = null) {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 2, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let bytes = 0, modelBytes = 0;
  page.on('requestfinished', async (r) => {
    try {
      const n = (await r.sizes()).responseBodySize;
      bytes += n;
      if (r.url().includes('/models/')) modelBytes += n;
    } catch { /* page closed */ }
  });
  if (setup) await setup(page);
  const t0 = Date.now();
  await page.goto(srv.url + '?' + query, { waitUntil: 'commit', timeout: 120000 });
  return { page, errors, t0, bytes: () => bytes, modelBytes: () => modelBytes };
}

/** What the cover looks like right now. */
const cover = (page) => page.evaluate(() => {
  const c = document.getElementById('loading');
  const cs = c ? getComputedStyle(c) : null;
  const bar = c?.querySelector('.loading-bar');
  const r = (e) => { const b = e?.getBoundingClientRect(); return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
  return {
    exists: !!c,
    visible: !!c && cs.display !== 'none' && Number(cs.opacity) > 0.05,
    gone: !c || cs.display === 'none' || (c.classList.contains('fade') && Number(cs.opacity) < 0.05),
    value: Number(bar?.getAttribute('aria-valuenow') ?? -1),
    note: c?.querySelector('.loading-note')?.textContent ?? '',
    title: c?.querySelector('h1')?.textContent ?? '',
    sub: c?.querySelector('.loading-sub')?.textContent ?? '',
    retry: (() => { const b = c?.querySelector('.loading-retry'); return b && !b.hidden ? r(b) : null; })(),
    box: r(c), barBox: r(bar), win: { w: innerWidth, h: innerHeight },
    scene: (window.__lt ? window.__lt.state().scene : null) ?? null,
  };
});

const ready = (page) => page.waitForFunction(() => window.__lt, null, { timeout: 120000 }).then(() => page.evaluate(() => window.__lt.ready));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- a
if (only.includes('a')) {
  const { page, errors, t0 } = await open();
  const samples = [];
  let shotAt = false;
  let done = false;
  const readyP = ready(page).then(() => { done = true; });
  while (!done) {
    const c = await cover(page).catch(() => null);
    if (c) {
      samples.push(c);
      if (shots && !shotAt && c.value >= 30 && c.value <= 55) {
        shotAt = true;
        await page.screenshot({ path: `${shots}/load-1-start-about-40-percent.png` });
        console.log(`  shot ${shots}/load-1-start-about-40-percent.png (bar at ${c.value} %)`);
      }
    }
    await sleep(60);
  }
  await readyP;
  const tReady = Date.now() - t0;
  const first = samples[0];
  check('a: the cover is up from the first moment, with the name and a bar', !!first && first.visible && /Little\s*Town/.test(first.title) && /Arianna/.test(first.sub) && first.value >= 0, JSON.stringify({ title: first?.title, sub: first?.sub, value: first?.value }));
  const values = samples.map((s) => s.value).filter((v) => v >= 0);
  const distinct = new Set(values).size;
  const monotone = values.every((v, i) => i === 0 || v >= values[i - 1]);
  check('a: the bar moves up (>= 4 steps) and never goes back', distinct >= 4 && monotone, `${distinct} values, ${values.filter((v, i) => i % Math.ceil(values.length / 12) === 0).join(' ')}`);
  // the cover finishes the moment the scene is entered (playable), so "ready" is when a scene is current
  const noScene = samples.filter((s) => !s.scene).map((s) => s.value);
  check('a: the bar is not full before there is a scene to play', noScene.length > 3 && Math.max(...noScene) < 100, `${noScene.length} samples, max ${Math.max(...noScene)}`);
  await sleep(700);
  const after = await cover(page);
  check('a: the cover goes away when the game is ready', after.gone, `gone ${after.gone}, ready after ${tReady} ms`);
  const playable = await page.evaluate(() => { const had = __lt.state().title; const ok = __lt.press('play'); return { had, ok, now: __lt.state().title, scene: __lt.state().id ?? null }; });
  check('a: the first playable frame: Play works and the title goes', playable.had && playable.ok && !playable.now, JSON.stringify(playable));
  check('a: no script errors', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ---------------------------------------------------------------- b
for (const [label, size] of only.includes('b') ? [['390 x 844', { width: 390, height: 844 }], ['844 x 390', { width: 844, height: 390 }]] : []) {
  const { page } = await open('nosave=1&safe=47,34', size);
  await page.waitForFunction(() => document.querySelector('#loading .loading-bar i'), null, { timeout: 60000 });
  await sleep(500);
  const c = await cover(page);
  const geo = await page.evaluate(() => {
    const c = document.getElementById('loading');
    const out = [];
    for (const e of c.querySelectorAll('h1, .loading-sub, .loading-bar, .loading-note, .loading-art')) {
      const b = e.getBoundingClientRect();
      out.push({ n: e.className || e.tagName, x: b.x, y: b.y, r: b.right, b: b.bottom, fs: parseFloat(getComputedStyle(e).fontSize) });
    }
    return out;
  });
  const W = c.win.w, H = c.win.h;
  const outside = geo.filter((g) => g.x < -0.5 || g.y < -0.5 || g.r > W + 0.5 || g.b > H + 0.5);
  check(`b: ${label}: everything is inside the screen`, outside.length === 0, outside.map((o) => `${o.n} ${o.x.toFixed(0)},${o.y.toFixed(0)}..${o.r.toFixed(0)},${o.b.toFixed(0)}`).join('; '));
  const note = geo.find((g) => g.n === 'loading-note');
  check(`b: ${label}: the line under the bar is at least 16 px`, note.fs >= 16, `${note.fs.toFixed(1)} px`);
  const bar = geo.find((g) => g.n === 'loading-bar');
  check(`b: ${label}: the bar is wide and tall enough to read`, bar.r - bar.x >= Math.min(W, H) * 0.5 && bar.b - bar.y >= 12, `${(bar.r - bar.x).toFixed(0)} x ${(bar.b - bar.y).toFixed(0)}`);
  if (shots) {
    await page.screenshot({ path: `${shots}/load-b-${size.width}x${size.height}.png` });
    console.log(`  shot ${shots}/load-b-${size.width}x${size.height}.png`);
  }
  await page.close();
}

// ---------------------------------------------------------------- c
if (only.includes('c')) {
  const { page } = await open('nosave=1');
  await ready(page);
  rate = 8;
  await page.evaluate(() => __lt.press('play'));
  await sleep(800);
  const gone = (await cover(page)).gone;
  // sample the cover from inside the page (the main thread is busy while a scene loads, so polling from here would miss it)
  await page.evaluate(() => {
    window.__cs = [];
    setInterval(() => {
      const c = document.getElementById('loading');
      const cs = getComputedStyle(c);
      window.__cs.push({
        visible: cs.display !== 'none' && Number(cs.opacity) > 0.05,
        gone: cs.display === 'none',
        value: Number(c.querySelector('.loading-bar').getAttribute('aria-valuenow')),
        note: c.querySelector('.loading-note').textContent,
        switching: __lt.state().switching,
      });
    }, 25);
    window.__went = Promise.resolve(__lt.goOut('front'));   // do not wait for the whole switch
  });
  let shot = false, sawSwitch = false, samples = [];
  for (let i = 0; i < 600; i++) {
    samples = await page.evaluate(() => window.__cs);
    sawSwitch = samples.some((s) => s.switching);
    const last = samples[samples.length - 1];
    if (shots && !shot && last?.visible && last.value >= 20) {
      shot = true;
      await page.screenshot({ path: `${shots}/load-2-place-town.png` });
      console.log(`  shot ${shots}/load-2-place-town.png (bar at ${last.value} %)`);
    }
    if (sawSwitch && last && !last.switching && last.gone) break;
    await sleep(100);
  }
  const went = await page.evaluate(() => window.__went);
  const shown = samples.filter((s) => s.visible);
  check('c: the first cover is gone before the outing starts', gone);
  check('c: going out starts the town', went !== false && (await page.evaluate(() => __lt.where().at)) === 'town', `at ${await page.evaluate(() => __lt.where().at)}`);
  check('c: entering the town shows the cover with its own line and a moving bar', shown.length > 3 && shown.some((s) => /town/i.test(s.note)) && new Set(shown.map((s) => s.value)).size >= 3, `${shown.length} samples, notes ${[...new Set(shown.map((s) => s.note))].join(' / ')}, values ${[...new Set(shown.map((s) => s.value))].slice(0, 8).join(' ')}`);
  check('c: the cover goes away when the town is ready', samples[samples.length - 1]?.gone);
  rate = mbps;
  await page.close();
}
if (only.includes('c')) {
  const { page, t0 } = await open('place=school&nosave=1');
  const c0 = await page.waitForFunction(() => /school/i.test(document.querySelector('#loading .loading-note')?.textContent ?? '') && document.querySelector('#loading .loading-note').textContent, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => 'no school line');
  await ready(page);
  check('c: ?place=school starts with the cover and its own line', /school/i.test(c0), c0);
  await page.close();
}

// ---------------------------------------------------------------- i
if (only.includes('i')) {
  // pretend to be a real browser (not automated), so the cover takes its real way out: a fade, not an instant removal
  const { page } = await open('nosave=1', { width: 390, height: 844 }, (p) => p.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })));
  await ready(page);
  check('i: (set-up) the page does not look automated, so the cover leaves by fading', (await page.evaluate(() => navigator.webdriver)) === false);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });   // a slow phone: a scene's fade-in takes a good while
  await page.evaluate(() => __lt.press('play'));
  await sleep(500);
  await page.evaluate(() => {
    window.__cov = [];
    setInterval(() => {
      const c = document.getElementById('loading');
      const cs = getComputedStyle(c);
      const hit = (x, y) => !!document.elementFromPoint(x, y)?.closest('#loading');
      const buttons = [...document.querySelectorAll('button, .btn, [role=button]')].filter((b) => !b.closest('#loading') && b.getClientRects().length);
      const covered = buttons.filter((b) => {
        const r = b.getBoundingClientRect();
        const st = getComputedStyle(b);
        if (r.width < 2 || r.height < 2 || st.visibility === 'hidden' || Number(st.opacity) < 0.05) return false;
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        return x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && hit(x, y);
      }).map((b) => b.className || b.id || b.textContent.trim().slice(0, 12));
      window.__cov.push({
        scene: __lt.state().scene,
        switching: __lt.state().switching,
        up: cs.display !== 'none' && Number(cs.opacity) > 0.05,
        centre: hit(innerWidth / 2, innerHeight / 2),
        covered,
      });
    }, 20);
  });
  const hop = async (label, start, target) => {
    await page.evaluate(() => { window.__cov.length = 0; });
    await page.evaluate(start);
    for (let i = 0; i < 900; i++) {   // up to 90 s
      const st = await page.evaluate(() => __lt.state());
      if (st.scene === target && !st.switching) break;
      await sleep(100);
    }
    await sleep(900);   // the fade out takes 0.4 s
    const cov = await page.evaluate(() => window.__cov);
    const inScene = cov.filter((c) => c.scene === target);
    const bad = inScene.filter((c) => c.centre || c.covered.length);
    check(`i: ${label}: once the ${target} is the current scene, nothing of the loading cover is over the centre or any button`,
      inScene.length > 3 && bad.length === 0, `${inScene.length} samples in the ${target}, ${bad.length} covered${bad[0] ? `, e.g. ${JSON.stringify(bad[0])}` : ''}`);
    const last = cov[cov.length - 1];
    check(`i: ${label}: a moment later the cover is not displayed at all`, !!last && !last.up, JSON.stringify(last));
  };
  await hop('home -> town', () => { window.__went = __lt.goOut('garage_door', true); }, 'town');
  await hop('town -> school', () => { __lt.leavePlace({ stars: 0, next: 'school' }); }, 'school');
  await hop('school -> town', () => { __lt.leavePlace({ stars: 0 }); }, 'town');
  await hop('town -> home', () => { __lt.leavePlace({ stars: 0, next: 'home' }); }, 'home');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.close();
}

// ---------------------------------------------------------------- j
if (only.includes('j')) {
  for (const rateCpu of [1, 4]) {
    const tag = `j (${rateCpu}x CPU)`;
    const { page, errors } = await open('nosave=1');
    await ready(page);
    const cdp = await page.context().newCDPSession(page);
    if (rateCpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: rateCpu });
    const lim = rateCpu * 30000;
    const until = async (fn, arg, ms = lim) => {
      const t0 = Date.now();
      for (;;) {
        const v = await page.evaluate(fn, arg).catch(() => null);
        if (v) return v;
        if (Date.now() - t0 > ms) return null;
        await sleep(100);
      }
    };
    /** A real touch tap at the centre of a box given in column px; says what was under the finger. */
    const tapColumn = async (b) => {
      const lay = await page.evaluate(() => __lt.layout());
      const x = lay.column.x + b.x + b.w / 2, y = lay.column.y + b.y + b.h / 2;
      const under = await page.evaluate(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return { cover: !!e?.closest('#loading'), tag: e ? `${e.tagName.toLowerCase()}${e.className ? '.' + String(e.className).split(' ').join('.') : ''}` : 'nothing' };
      }, [x, y]);
      await page.touchscreen.tap(x, y);
      return under;
    };
    // Play
    const hud0 = await until(() => { const h = __lt.layout().hud; return h && h.play ? h : null; });
    const u0 = hud0 ? await tapColumn(hud0.play) : { cover: true, tag: 'no Play button' };
    const titleGone = await until(() => __lt.state().title === false, null, 10000);
    check(`${tag}: a real tap on Play closes the title`, !!titleGone && !u0.cover, `under the finger: ${u0.tag}`);
    // Baxter's opening lesson runs after the first Play on a fresh save and hides "Drive out": skip it (the hook, as the
    // lesson's own Skip button does) before she is stood at the door
    await page.evaluate(() => { try { __lt.tutorial('skip'); } catch {} });
    // the garage door (hook: only to stand her there)
    await page.evaluate(() => {
      const d = __lt.house().doors.find((d) => d.id === 'garage_door' || d.id.startsWith('garage'));
      __lt.teleport(d.pos[0], d.pos[1]);
    });
    const act = await until(() => { const h = __lt.layout().hud; return h && h.action ? h.action : null; });
    check(`${tag}: at the garage door the "Drive out" button shows`, !!act, 'no action button');
    if (act) {
      // Dec 19 button map: a press within 0.4 s of the button's label appearing is taken as a walk (ARM_S); a person
      // reacts in about that time, so the real tap comes a moment after it shows
      await page.waitForTimeout(500);
      await until(() => document.querySelector('#game .lt-do[data-armed="1"]') ? true : null);
      const u1 = await tapColumn(act);
      check(`${tag}: the real tap on "Drive out" is not under the loading cover`, !u1.cover, `under the finger: ${u1.tag}`);
    }
    // the town and its car picker
    const picker = await until(() => (__lt.state().scene === 'town' && !__lt.state().switching && document.querySelector('[data-car]')?.offsetParent ? document.querySelectorAll('[data-car]').length : 0));
    check(`${tag}: the town opens with the car picker (3 cars)`, picker === 3, `cars ${picker}`);
    const gone = await until(() => { const c = document.getElementById('loading'); return !c || getComputedStyle(c).display === 'none' || Number(getComputedStyle(c).opacity) < 0.05; });
    check(`${tag}: the loading cover is gone before she picks`, !!gone);
    if (picker) {
      const card = await page.evaluate(() => {
        const lay = __lt.layout();
        const el = [...document.querySelectorAll('[data-car]')].find((e) => e.dataset.car === 'jeep') ?? document.querySelector('[data-car]');
        const r = el.getBoundingClientRect();
        return { x: r.left - lay.column.x, y: r.top - lay.column.y, w: r.width, h: r.height };
      });
      const u2 = await tapColumn(card);
      const picked = await until(() => { const s = __lt.state(); return s.scene === 'town' && s.picker === false && s.mode === 'drive'; }, null, lim);
      check(`${tag}: a real tap on a car closes the picker and she is driving`, !!picked && !u2.cover, `under the finger: ${u2.tag}, state ${JSON.stringify(await page.evaluate(() => { const s = __lt.state(); return { picker: s.picker, mode: s.mode }; }))}`);
    }
    // the where-to sheet
    const wb = await until(() => (window.__town ? __town.boxes().where : null));
    if (wb) {
      await tapColumn(wb);
      const sheet = await until(() => { const b = __town.boxes(); return b.places && b.places.length ? b.places : null; }, null, lim);
      check(`${tag}: a real tap on the where-to button opens the sheet`, !!sheet, 'no choices showed');
      if (sheet) {
        const pick = sheet.find((p) => p.id === 'school') ?? sheet[0];
        await tapColumn(pick);
        const guided = await until((id) => __lt.state().guide === id, pick.id, lim);
        check(`${tag}: a real tap on "${pick.id}" in the sheet sets the guide to it`, !!guided, `guide ${await page.evaluate(() => __lt.state().guide)}`);
      }
    } else check(`${tag}: the where-to button exists`, false);
    check(`${tag}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    if (rateCpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.close();
  }
}

// ---------------------------------------------------------------- d, e
async function tryAgain(kind) {
  const stall = kind === 'never answers';
  let blocked = true;
  const { page } = await open(stall ? 'nosave=1&stall=2' : 'nosave=1', { width: 390, height: 844 }, async (p) => {
    await p.route('**/models/house.glb*', (route) => (blocked ? (stall ? null : route.abort('failed')) : route.continue()));
  });
  let c = null;
  for (let i = 0; i < 300; i++) {
    c = await cover(page).catch(() => null);
    if (c?.retry) break;
    await sleep(100);
  }
  const btn = c?.retry;
  check(`${kind === 'never answers' ? 'e' : 'd'}: a model that ${kind}: "Try again" shows instead of hanging`, !!btn && c.visible, `note "${c?.note}"`);
  if (btn) {
    const reach = await page.evaluate(({ x, y, w, h }) => {
      const el = document.elementFromPoint(x + w / 2, y + h / 2);
      return { onButton: !!el?.closest('.loading-retry'), inside: x >= 0 && y >= 0 && x + w <= innerWidth && y + h <= innerHeight };
    }, btn);
    check(`${kind === 'never answers' ? 'e' : 'd'}: the button is at least 56 px tall, inside the screen, and not covered`, btn.h >= 56 && btn.w >= 56 && reach.inside && reach.onButton, `${btn.w.toFixed(0)} x ${btn.h.toFixed(0)} at ${btn.x.toFixed(0)},${btn.y.toFixed(0)}`);
    if (shots && !stall) {
      await page.screenshot({ path: `${shots}/load-3-try-again.png` });
      console.log(`  shot ${shots}/load-3-try-again.png`);
    }
    blocked = false;
    await page.mouse.click(btn.x + btn.w / 2, btn.y + btn.h / 2);
    const done = await Promise.race([ready(page).then(() => true), sleep(60000).then(() => false)]);
    check(`${kind === 'never answers' ? 'e' : 'd'}: pressing it with the block lifted finishes loading`, done);
    if (done) {
      await sleep(700);
      const modelOk = await page.evaluate(() => __lt.state().models.house);
      check(`${kind === 'never answers' ? 'e' : 'd'}: and the real house is in (not the grey box)`, modelOk === 'real', String(modelOk));
    }
  }
  await page.close();
}
if (only.includes('d')) await tryAgain('is blocked');
if (only.includes('e')) await tryAgain('never answers');

// ---------------------------------------------------------------- g
if (only.includes('g')) {
  compress = true;
  const { page, errors } = await open();
  const values = [];
  let done = false;
  const readyP = ready(page).then(() => { done = true; });
  while (!done) {
    const c = await cover(page).catch(() => null);
    if (c) values.push(c.value);
    await sleep(60);
  }
  await readyP;
  const real = await page.evaluate(() => __lt.state().models.house);
  const distinct = new Set(values.filter((v) => v >= 0)).size;
  check('g: gzip-compressed models (Content-Length would lie): the bar still moves (file by file), the game loads', distinct >= 3 && real === 'real' && errors.length === 0, `${distinct} bar values: ${[...new Set(values)].join(' ')}; house ${real}`);
  await page.close();
  compress = false;
}

// ---------------------------------------------------------------- h
if (only.includes('h')) {
  const { page } = await open('nosave=1', { width: 390, height: 844 }, async (p) => { await p.route('**/assets/*.js', (r) => r.abort('failed')); });
  await sleep(31000);
  const c = await cover(page);
  check('h: no game script (JS blocked): after 30 s "Try again" shows, 56 px+, on the cover', !!c.retry && c.retry.h >= 56 && c.visible, JSON.stringify(c.retry));
  await page.unroute('**/assets/*.js');
  if (c.retry) {
    await Promise.all([page.waitForNavigation(), page.mouse.click(c.retry.x + c.retry.w / 2, c.retry.y + c.retry.h / 2)]);
    const ok = await ready(page).then(() => true).catch(() => false);
    check('h: pressing it reloads the page and the game starts', ok);
  }
  await page.close();
}

// ---------------------------------------------------------------- f
if (!only.includes('f')) {
  /* not asked for */
} else if (!optimized) {
  console.log('SKIP  f: byte budget (this build has not been through tools/optimize-models.mjs)');
} else {
  const { page, t0, bytes, modelBytes } = await open('nosave=1');
  await ready(page);
  const tReady = Date.now() - t0;
  const atReady = bytes(), modelsAtReady = modelBytes();
  await sleep(3000);
  const all = bytes(), models = modelBytes();
  const mb = (n) => (n / 1048576).toFixed(2);
  check(`f: home, before the first playable frame: ${mb(atReady)} MB (models ${mb(modelsAtReady)} MB) in ${tReady} ms at ${mbps} Mbit/s`, atReady / 1048576 <= BUDGET.homeAll, `budget ${BUDGET.homeAll} MB`);
  check(`f: home, until 3 s after: ${mb(all)} MB, models ${mb(models)} MB`, all / 1048576 <= BUDGET.homeAll && models / 1048576 <= BUDGET.homeModels, `budget ${BUDGET.homeAll} / ${BUDGET.homeModels} MB`);
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
