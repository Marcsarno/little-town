// Sound test: the music, the ambience and the title-screen switch (docs/SOUND.md).
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/sound.mjs --dist <dir> [--out <dir>]
// 1. nothing plays before the first touch; a tap on the title starts the title tune; Play -> home;
//    each ?place= gives its scene; in the full game: drive out -> town, on foot in the park -> park,
//    school lesson -> school, recess -> recess; evening at home -> the night tune
// 2. the switch: three states, saved under little-town-sound, survives a reload, nothing is scheduled
//    with the music off, effects are silent only in the last state; hiding the page stops scheduling
// 3. at most 12 voices at once over 60 simulated seconds of every tune
// 4. "listening by numbers": every tune is rendered for 30 s with an OfflineAudioContext through the
//    same master chain; peak, RMS, silent share and where the energy sits are checked and printed;
//    a WAV of each goes to <out>/<scene>.wav (mono, 22 kHz)
// 5. a picture of the title screen with the switch at 390x844 and 844x390 -> <out>/title-*.png
import fs from 'node:fs';
import path from 'node:path';
import { launch, openGame, serveDist } from '../lib.mjs';
import { openFlowGame } from './flow-lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const dist = opt('--dist', null);
const out = opt('--out', '/tmp/claude-0/s/015063221998/scratchpad/sound');
const only = opt('--only', 'scenes,voices,pictures').split(',');   // scenes | voices (includes the numbers) | pictures
const run = (k) => only.includes(k);
const onlyPlace = opt('--place', null);   // rerun a single ?place= check
fs.mkdirSync(out, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};

const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ helpers
const ms = (page) => page.evaluate(() => window.__music.state());
async function waitScene(page, scene, timeout = 20000) {
  try {
    await page.waitForFunction((s) => { const m = window.__music.state(); return m.scene === s && m.playing; }, scene, { timeout, polling: 100 });
    return true;
  } catch { return false; }
}
const sceneNow = async (page) => { const s = await ms(page); return `${s.scene}${s.night ? '(night)' : ''}/${s.tune} playing=${s.playing}`; };
const tickGame = (page, s) => page.evaluate(async (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) { window.__lt.tick(1 / 60, false); await null; } }, s);
const click = (page, sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel).then((p) => page.mouse.click(p.x, p.y));

// ------------------------------------------------------------------ 1. scenes
if (run('scenes')) {
  const { page, log } = await openFlowGame(browser, srv.url, { query: 'scale=2' });
  await page.evaluate(() => __lt.setManual(true));
  await tickGame(page, 0.5);
  await sleep(600);
  let s = await ms(page);
  check('before the first touch nothing plays (no audio context, no timer)', s.ctx === 'none' && !s.playing && !s.scheduling && s.voices === 0, JSON.stringify(s));

  // a tap on the title (not on a button): the context unlocks and the title tune starts
  await page.mouse.click(195, 420);
  const okT = await waitScene(page, 'title');
  await sleep(1500);
  s = await ms(page);
  check('a tap on the title starts the title tune (scene title, scheduling, voices > 0)', okT && s.tune === 'title' && s.scheduling && s.voices > 0 && s.bpm === 72, `${await sceneNow(page)} voices ${s.voices} bpm ${s.bpm}`);

  // the switch: three states
  const mode = () => page.evaluate(() => ({ stored: localStorage.getItem('little-town-sound'), btn: document.querySelector('.lt-sound')?.dataset.mode, st: window.__music.state() }));
  await page.waitForSelector('.lt-sound', { state: 'attached', timeout: 30000 });
  check('the speaker switch is on the title screen', true);
  await click(page, '.lt-sound');
  await sleep(500);
  let m = await mode();
  check('switch 1st tap: music off, effects stay (setting fx, saved, scheduler stopped)', m.btn === 'fx' && m.stored === 'fx' && m.st.setting === 'fx' && !m.st.scheduling && !m.st.playing, JSON.stringify({ btn: m.btn, stored: m.stored, sched: m.st.scheduling, playing: m.st.playing }));
  const popAfter = async () => { const b64 = await page.evaluate(() => window.__music.render('fx:pop', 1.4)); const a = new Float32Array(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer); return Math.max(...a.subarray(22050).map(Math.abs)); };
  const popPeakFx = await popAfter();
  check('with music off the sound effects still sound (a pop rendered: peak > 0.05)', popPeakFx > 0.05, `peak ${popPeakFx.toFixed(3)}`);
  await click(page, '.lt-sound');
  await sleep(300);
  m = await mode();
  const popPeakOff = await popAfter();
  check('switch 2nd tap: all off (setting off, saved, scheduler stopped, effects silent)', m.btn === 'off' && m.stored === 'off' && !m.st.scheduling && !m.st.playing && popPeakOff === 0, JSON.stringify({ btn: m.btn, stored: m.stored, sched: m.st.scheduling, popPeakOff }));
  // reload: the setting survives (and nothing plays before a touch, still)
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
  await page.evaluate(() => window.__lt.ready);
  await page.waitForSelector('.lt-sound', { state: 'attached', timeout: 30000 });
  m = await mode();
  check('the setting survives a reload (switch shows off, nothing playing)', m.btn === 'off' && m.stored === 'off' && m.st.setting === 'off' && !m.st.playing, JSON.stringify({ btn: m.btn, setting: m.st.setting }));
  await click(page, '.lt-sound');   // third tap: all on again
  await sleep(300);
  m = await mode();
  const okBack = await waitScene(page, 'title');
  check('switch 3rd tap: all on again (music back on the title)', m.btn === 'all' && m.stored === 'all' && okBack, JSON.stringify({ btn: m.btn, stored: m.stored }));

  // hiding the page stops the scheduler; showing it starts again
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(300);
  s = await ms(page);
  check('hiding the page stops scheduling (no timer, not playing)', !s.scheduling && !s.playing, JSON.stringify({ sched: s.scheduling, playing: s.playing, hidden: s.hidden }));
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  const okShow = await waitScene(page, 'title');
  s = await ms(page);
  check('showing it again starts the music again', okShow && s.scheduling, JSON.stringify({ sched: s.scheduling, playing: s.playing }));

  // Play -> home
  const play = await page.evaluate(() => { const r = document.querySelector('.hud .play').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.click(play.x, play.y);
  await tickGame(page, 0.6);
  const okHome = await waitScene(page, 'home');
  s = await ms(page);
  check('Play: scene home (music box tune, 76 bpm)', okHome && s.tune === 'home' && s.bpm === 76, await sceneNow(page));
  check('the switch is gone with the title (not shown after Play)', await page.evaluate(() => { const b = document.querySelector('.lt-sound'); return !b || b.offsetParent === null; }));

  // the voice count in the real engine, sampled for a few seconds
  let peak = 0;
  for (let i = 0; i < 20; i++) { peak = Math.max(peak, (await ms(page)).voices); await sleep(150); }
  check('live voices at home never exceed 12', peak <= 12 && peak > 0, `peak ${peak}`);

  // out of the garage: town (driving)
  await page.evaluate(() => __lt.goOut('garage_door', true));
  await page.evaluate(async () => { for (let i = 0; i < 60 && !window.__town; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 40)); } });
  await page.evaluate(async () => { for (let i = 0; i < 1500 && __lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); } for (let i = 0; i < 30; i++) __lt.tick(1 / 60, false); });
  await sleep(300);
  const stT = await page.evaluate(() => __lt.state());
  if (stT.picker) { await page.evaluate(() => __town.pickCar('jeep')); await tickGame(page, 1); }
  const okTown = await waitScene(page, 'town');
  s = await ms(page);
  check('driving out of the garage: scene town (ukulele and marimba, 104 bpm)', okTown && s.tune === 'town' && s.bpm === 104, await sceneNow(page));

  // drive to the park, she hops out: park
  const driveTo = (id, maxS = 150) => page.evaluate(([id, maxS]) => {
    if (__lt.state().guide !== id) __town.where(id);
    const pts = __town.route(id);
    let k = 0, t = 0;
    while (t < maxS && __lt.state().mode === 'drive') {
      const c = __town.scene.driver;
      while (k < pts.length - 1 && Math.hypot(pts[k].x - c.x, pts[k].z - c.z) < 2.2) k++;
      const dx = pts[k].x - c.x, dz = pts[k].z - c.z, len = Math.hypot(dx, dz) || 1;
      __lt.stick(dx / len, -dz / len);
      for (let i = 0; i < 6; i++) __lt.tick(1 / 60, false);
      t += 0.1;
    }
    __lt.stick(0, 0);
    return { t, mode: __lt.state().mode };
  }, [id, maxS]);
  await driveTo('park');
  await tickGame(page, 2);
  // she arrives in the car: one big "Get out" button, then she walks (the real tap, as tools/tests/flow.mjs getOut() does)
  const getOutBox = await page.evaluate(() => __town.boxes().action);
  if (getOutBox) {
    const colG = await page.evaluate(() => __lt.layout().column);
    await page.mouse.click(colG.x + getOutBox.x + getOutBox.w / 2, colG.y + getOutBox.y + getOutBox.h / 2);
    await tickGame(page, 2.5);
  }
  const okPark = await waitScene(page, 'park');
  s = await ms(page);
  check('on foot in the park: scene park (the town tune thinned out, 96 bpm, bird ambience)', okPark && s.tune === 'park' && s.bpm === 96, await sceneNow(page) + ' mode ' + (await page.evaluate(() => __lt.state().mode)));

  // back into the car, then to school
  const car = await page.evaluate(() => __town.boxes().action);
  if (car) {
    const col = await page.evaluate(() => __lt.layout().column);
    await page.mouse.click(col.x + car.x + car.w / 2, col.y + car.y + car.h / 2);
    await tickGame(page, 5);
  }
  await sleep(300);
  const okBackTown = await waitScene(page, 'town');
  check('back in the car: scene town again', okBackTown, await sceneNow(page));
  await driveTo('school');
  await tickGame(page, 1.5);
  const ab = await page.evaluate(() => __town.boxes().action);
  const col2 = await page.evaluate(() => __lt.layout().column);
  if (ab) await page.mouse.click(col2.x + ab.x + ab.w / 2, col2.y + ab.y + ab.h / 2);
  await tickGame(page, 3);
  await page.evaluate(async () => { for (let i = 0; i < 1500 && (__lt.state().switching || !window.__school); i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); } for (let i = 0; i < 30; i++) __lt.tick(1 / 60, false); });
  const okSchool = await waitScene(page, 'school');
  s = await ms(page);
  check('school lesson: scene school (bright marimba, 92 bpm)', okSchool && s.tune === 'school' && s.bpm === 92, await sceneNow(page) + ' phase ' + (await page.evaluate(() => __lt.state().phase)));
  await page.evaluate(() => __school.startRecess());
  await tickGame(page, 1);
  const okRecess = await waitScene(page, 'recess');
  s = await ms(page);
  check('recess: scene recess (the playful tune with a shaker, 108 bpm)', okRecess && s.tune === 'recess' && s.bpm === 108, await sceneNow(page) + ' phase ' + (await page.evaluate(() => __lt.state().phase)));
  // crossfades keep the voice count down
  let pk2 = 0;
  for (let i = 0; i < 20; i++) { pk2 = Math.max(pk2, (await ms(page)).voices); await sleep(100); }
  check('live voices in recess never exceed 12', pk2 <= 12, `peak ${pk2}`);

  // finish card and bedtime marks (synthetic markers: the real cards use these class names)
  const f0 = await page.evaluate(() => window.__music.state().fanfares);
  await page.evaluate(() => { const d = document.createElement('div'); d.className = 'pl-xmas-card'; d.id = 'fake-card'; document.getElementById('game').appendChild(d); });
  await sleep(700);
  const f1 = await page.evaluate(() => window.__music.state().fanfares);
  await page.evaluate(() => document.getElementById('fake-card').remove());
  check('a finish card appearing plays the fanfare once', f1 === f0 + 1, `${f0} -> ${f1}`);
  const realErr = log.errors.filter((e) => !/Failed to load resource|GL Driver|\[art\]/.test(e));
  check('no console errors during all of this', realErr.length === 0, realErr.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ 1b. each ?place= on its own
for (const [place, tune, bpm] of !run('scenes') ? [] : [['town', 'town', 104], ['school', 'school', 92], ['tennis', 'tennis', 100], ['dojo', 'dojo', 70], ['squishy_shop', 'squishy_shop', 100]].filter(([p]) => !onlyPlace || p === onlyPlace)) {
  const { page } = await openFlowGame(browser, srv.url, { query: `place=${place}&nosave=1&scale=2` });
  await page.mouse.click(195, 420);
  const t = await waitScene(page, 'title');
  const p = await page.evaluate(() => { const r = document.querySelector('.hud .play').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.waitForFunction(() => !document.querySelector('.hud .play').disabled, null, { timeout: 60000 });
  await page.mouse.click(p.x, p.y);
  await page.evaluate(async () => { for (let i = 0; i < 100 && !!document.querySelector('.hud .title:not([hidden])'); i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 20)); } });
  const ok = await waitScene(page, place, 25000);
  const s = await ms(page);
  check(`?place=${place}: title first, then scene ${place} (${bpm} bpm)`, t && ok && s.tune === tune && s.bpm === bpm, await sceneNow(page));
  await page.close();
}

// ------------------------------------------------------------------ 1c. evening at home: Silent Night
if (run('scenes')) {
  const { page } = await openFlowGame(browser, srv.url, { query: 'scale=2' });
  // she has been out today: the save says so (the flag the evening light reads), then the game starts again
  await page.evaluate(() => localStorage.setItem('little-town-save-v1', JSON.stringify({ day: 2, outingDoneToday: true })));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
  await page.evaluate(() => window.__lt.ready);
  await page.mouse.click(195, 420);
  await waitScene(page, 'title');
  const p = await page.evaluate(() => { const r = document.querySelector('.hud .play').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.click(p.x, p.y);
  await page.evaluate(async () => { for (let i = 0; i < 30; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 20)); } });
  await page.waitForFunction(() => window.__music.state().tune === 'home_night', null, { timeout: 20000 }).catch(() => {});
  await waitScene(page, 'home', 20000);
  const s = await ms(page);
  check('home in the evening (she has been out today): the night tune (Silent Night / lullaby, 54 bpm)', s.tune === 'home_night' && s.bpm === 54 && s.playing, await sceneNow(page));
  // bedtime: a tap on "Good night" plays the lullaby flourish
  const l0 = await page.evaluate(() => window.__music.state().lullabies);
  await page.evaluate(() => { const b = document.createElement('button'); b.className = 'action'; b.dataset.id = 'goodnight'; b.id = 'fake-gn'; document.querySelector('#game .hud').appendChild(b); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });
  await sleep(300);
  const l1 = await page.evaluate(() => window.__music.state().lullabies);
  check('a tap on "Good night" plays the lullaby flourish', l1 === l0 + 1, `${l0} -> ${l1}`);
  await page.close();
}

// ------------------------------------------------------------------ 3. voices
if (run('voices')) {
  const { page } = await openFlowGame(browser, srv.url, { query: 'nosave=1&scale=2' });
  const tunes = await page.evaluate(() => window.__music.tunes());
  const rows = [];
  for (const id of tunes) for (const loop of [0, 1, 2, 3, 5]) rows.push(await page.evaluate(([id, loop]) => window.__music.simulate(id, 60, loop), [id, loop]));
  const worst = rows.reduce((a, r) => (r.maxVoices > a.maxVoices ? r : a), rows[0]);
  const AMB = ['chirp', 'gust', 'tick', 'hum'];
  const musicDropped = (r) => Object.entries(r.droppedBy).filter(([k]) => !AMB.includes(k)).reduce((a, [, n]) => a + n, 0);
  const lost = rows.reduce((a, r) => a + musicDropped(r), 0), ambLost = rows.reduce((a, r) => a + r.dropped - musicDropped(r), 0);
  check(`60 simulated seconds of every tune (${tunes.length} tunes x 5 loops): never more than 12 voices`, rows.every((r) => r.maxVoices <= 12), `most: ${worst.maxVoices} (${worst.tune})`);
  console.log('  voices per tune (max over the loops): ' + tunes.map((t) => `${t} ${Math.max(...rows.filter((r) => r.tune === t).map((r) => r.maxVoices))}`).join(', '));
  check('no music note is dropped for lack of voices (the tunes fit in the cap; only a bird or a tick may give way)', lost === 0, `${lost} music notes dropped, ${ambLost} ambience events gave way`);
  const amb = (id) => rows.filter((r) => r.tune === id).reduce((a, r) => a + r.ambient, 0);
  check('ambience: birds and breeze in town, park, recess and tennis; clock and hum at home; nothing in the dojo, school, shop or title', ['town', 'park', 'recess', 'tennis', 'home', 'home_night'].every((t) => amb(t) > 0) && ['dojo', 'school', 'squishy_shop', 'title'].every((t) => amb(t) === 0), tunes.map((t) => `${t} ${amb(t)}`).join(', '));

  // ---------------------------------------------------------------- 4. listening by numbers
  const sr = 22050, secs = 30;
  const decode = (b64) => new Float32Array(Uint8Array.from(Buffer.from(b64, 'base64')).buffer);
  const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = i + k + len / 2;
          const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  function analyse(x) {
    let peak = 0, sum = 0;
    for (const v of x) { const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; }
    const rms = Math.sqrt(sum / x.length);
    // silent share: 50 ms windows below -60 dBFS
    const w = Math.round(sr * 0.05);
    let quiet = 0, wins = 0;
    for (let i = 0; i + w <= x.length; i += w) { let s = 0; for (let k = 0; k < w; k++) s += x[i + k] * x[i + k]; wins++; if (Math.sqrt(s / w) < 0.001) quiet++; }
    // where the energy sits: averaged power spectrum
    const N = 4096, bins = new Float64Array(N / 2);
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i + N <= x.length; i += N) {
      for (let k = 0; k < N; k++) { re[k] = x[i + k] * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N)); im[k] = 0; }
      fft(re, im);
      for (let k = 0; k < N / 2; k++) bins[k] += re[k] * re[k] + im[k] * im[k];
    }
    const hz = (k) => (k * sr) / N;
    let lo = 0, mid = 0, hi = 0;
    for (let k = 1; k < N / 2; k++) { const f = hz(k); if (f < 200) lo += bins[k]; else if (f <= 4000) mid += bins[k]; else hi += bins[k]; }
    const tot = lo + mid + hi || 1;
    return { peakDb: db(peak), rmsDb: db(rms), silent: quiet / wins, lo: lo / tot, mid: mid / tot, hi: hi / tot };
  }
  function wav(x, file) {
    const buf = Buffer.alloc(44 + x.length * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + x.length * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(x.length * 2, 40);
    for (let i = 0; i < x.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
    fs.writeFileSync(file, buf);
  }
  fs.mkdirSync(path.join(out, 'wav-check'), { recursive: true });
  // a sound effect fires after a second of silence: its level in the real chain (peak and RMS over its first 150 ms)
  const fxLevel = async (name, under = null) => {
    const x = decode(await page.evaluate(([w, s, r, u]) => window.__music.render(w, s, r, 0, u), ['fx:' + name, 2, sr, under]));
    let p = 0, s = 0; const n = Math.round(sr * 0.15);
    for (let i = sr; i < sr + n; i++) { p = Math.max(p, Math.abs(x[i])); s += x[i] * x[i]; }
    return { peakDb: db(p), rmsDb: db(Math.sqrt(s / n)) };
  };
  const eff = await fxLevel('pop');
  const effRms = eff.rmsDb;
  console.log(`\nlistening by numbers (30 s each, mono ${sr} Hz, through the master chain):`);
  console.log('  scene            tune          peak dBFS  RMS dBFS  silent  <200Hz  200-4k  >4kHz');
  const jobs = [['title', 'title', 0], ['home', 'home', 0], ['home-carol', 'home', 1], ['home-deck', 'home', 3], ['home-night', 'home_night', 0], ['home-night-lullaby', 'home_night', 1], ['town', 'town', 0], ['park', 'park', 0], ['school', 'school', 0], ['recess', 'recess', 0], ['squishy_shop', 'squishy_shop', 0], ['tennis', 'tennis', 0], ['dojo', 'dojo', 0]];
  const table = [];
  for (const [name, id, loop] of jobs) {
    const x = decode(await page.evaluate(([w, s, r, l]) => window.__music.render(w, s, r, l), ['tune:' + id, secs, sr, loop]));
    const a = analyse(x);
    wav(x, path.join(out, `${name}.wav`));
    table.push({ name, id, ...a });
    console.log(`  ${name.padEnd(18)} ${id.padEnd(13)} ${a.peakDb.toFixed(1).padStart(8)}  ${a.rmsDb.toFixed(1).padStart(8)}  ${(a.silent * 100).toFixed(0).padStart(5)}%  ${(a.lo * 100).toFixed(0).padStart(5)}%  ${(a.mid * 100).toFixed(0).padStart(6)}%  ${(a.hi * 100).toFixed(1).padStart(5)}%`);
  }
  const others = [];
  for (const n of ['ding', 'squeak', 'boing', 'step']) { const l = await fxLevel(n); others.push(`${n} ${l.peakDb.toFixed(1)}/${l.rmsDb.toFixed(1)}`); }
  console.log(`  effects (peak/RMS over their first 150 ms, dBFS): pop ${eff.peakDb.toFixed(1)}/${eff.rmsDb.toFixed(1)}, ${others.join(', ')}`);
  // the same pop on top of the town tune: the music does not swallow it or change it much
  const under = await fxLevel('pop', 'town');
  console.log(`  pop on top of the town tune: peak ${under.peakDb.toFixed(1)} dBFS (alone ${eff.peakDb.toFixed(1)})`);
  check('a sound effect keeps its level on top of the music (pop within 3 dB of its level alone)', Math.abs(under.peakDb - eff.peakDb) <= 3, `${under.peakDb.toFixed(1)} vs ${eff.peakDb.toFixed(1)}`);
  check('every tune peaks under -12 dBFS (the brief asked for under -3; the pop effect itself peaks near -11)', table.every((r) => r.peakDb < -12), table.map((r) => `${r.name} ${r.peakDb.toFixed(1)}`).join(', '));
  const quiet = new Set(['tennis', 'dojo']);
  check('every music bed is around -33 to -24 dBFS RMS (tennis and dojo deliberately lower)', table.every((r) => r.rmsDb < -24 && r.rmsDb > (quiet.has(r.name) ? -35 : -31)), table.map((r) => `${r.name} ${r.rmsDb.toFixed(1)}`).join(', '));
  check('the music sits under a sound effect (the pop peaks at least 3 dB above the loudest tune peak)', table.every((r) => eff.peakDb - r.peakDb >= 3), `pop ${eff.peakDb.toFixed(1)} dBFS; ${table.map((r) => r.name + ' ' + r.peakDb.toFixed(1)).join(', ')}`);
  check('most energy is between 200 Hz and 4 kHz in every tune (>= 80%), little below 200 Hz (<= 15%) and above 4 kHz (<= 5%)', table.every((r) => r.mid >= 0.8 && r.lo <= 0.15 && r.hi <= 0.05), table.map((r) => `${r.name} ${(r.lo * 100).toFixed(0)}/${(r.mid * 100).toFixed(0)}/${(r.hi * 100).toFixed(1)}`).join(', '));
  check('no tune is silent for most of the time (silent share < 25%)', table.every((r) => r.silent < 0.25), table.map((r) => `${r.name} ${(r.silent * 100).toFixed(0)}%`).join(', '));
  fs.rmSync(path.join(out, 'wav-check'), { recursive: true, force: true });
  await page.close();
}

// ------------------------------------------------------------------ 5. pictures of the title screen
for (const [w, h, name] of run('pictures') ? [[390, 844, 'title-390x844'], [844, 390, 'title-844x390']] : []) {
  const { page } = await openGame(browser, srv.url, { width: w, height: h, query: 'nosave=1&scale=2' });
  await page.waitForSelector('.lt-sound', { state: 'attached', timeout: 30000 });
  await page.evaluate(() => __lt.tick(0, true));
  await sleep(300);
  const r = await page.evaluate(() => {
    const box = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    return { btn: box('.lt-sound'), play: box('.hud .play'), h1: box('.hud .title h1'), col: box('#game'), vw: innerWidth, vh: innerHeight, safeT: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-t')) || 0 };
  });
  const ov = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const b = r.btn;
  check(`title ${w}x${h}: the switch is a round button of at least 56 px in the top-right corner of the game column`, b && b.w >= 56 && b.h >= 56 && b.x + b.w <= r.col.x + r.col.w + 0.5 && b.x > r.col.x + r.col.w / 2 && b.y >= r.safeT && b.y + b.h <= r.safeT + 64 + 0.5, JSON.stringify({ btn: b, col: r.col, safeT: r.safeT }));
  check(`title ${w}x${h}: the switch does not overlap Play or the title`, !ov(b, r.play) && !ov(b, r.h1), JSON.stringify({ btn: b, play: r.play, h1: r.h1 }));
  const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e?.closest('.lt-sound'); }, [b.x + b.w / 2, b.y + b.h / 2]);
  check(`title ${w}x${h}: nothing covers the switch (a tap at its centre reaches it)`, hit);
  await page.screenshot({ path: path.join(out, name + '.png') });
  console.log('  shot ' + path.join(out, name + '.png'));
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
