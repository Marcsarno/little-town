// Tests for Arianna's iPad, the game's menu in first person (docs/IPAD.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/ipad.mjs --dist <dir> [--shots <dir>]
// a: 390x844 phone, a fresh save at home: the button (place, size, badge, the message's arrival), lift and put away
//    (times, her body, the prop, the HUD, the camera), the page screen over the 3D screen, every app and the Home dot,
//    the messages over the quests, game time standing still, fifty fast open/close, a reply leading Baxter to Babcia,
//    the button hidden in a station step
// b: the map's trip home -> tennis club (out by the garage, auto-drive, in), hidden in the rally; in the car in town;
//    the trip on to the shoe store, the squishy shop and the park (on foot), each opened and closed there; home again
// c: 600x800 and 844x390: the whole case and the screen inside the page, the screen on the 3D screen
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, SIDEWAYS, WIDE } from '../layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const dist = opt('--dist', null);
const shots = opt('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
  return ok;
};
const errorsOf = (log) => realErrors(log).filter((e) => !e.includes('[art]') && !e.includes('GL Driver Message'));

const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();
let shotN = 0;
const shot = async (page, name) => {
  if (!shots) return;
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
};
const tick = (page, s, draw = false) => page.evaluate(async ([s, draw]) => { const h = Math.min(1 / 30, s); for (let t = 0; t < s - 1e-9; t += h) { __lt.tick(h, false); await null; } if (draw) __lt.tick(0, true); }, [s, draw]);
const S = (page) => page.evaluate(() => __lt.ipad.state());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inside = (a, b, pad = 0.5) => !!a && !!b && a.x >= b.x - pad && a.y >= b.y - pad && a.x + a.w <= b.x + b.w + pad && a.y + a.h <= b.y + b.h + pad;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const px = (b) => (b ? `${b.w.toFixed(0)}x${b.h.toFixed(0)} at ${b.x.toFixed(0)},${b.y.toFixed(0)}` : 'none');

/** A fresh game at home, past the title and Baxter's tutorial, the iPad loaded. */
async function openHome(vp = PHONE, assist = false) {
  const g = await openGame(browser, srv.url, { query: `nosave=1&scale=1${assist ? '&assist=1' : ''}`, width: vp.width, height: vp.height, scale: 1 });
  const { page } = g;
  await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); __lt.tick(0.3, false); __lt.tutorial('skip'); });
  // the iPad's models load a few seconds after the start (real time): keep the game going meanwhile
  for (let i = 0; i < 300 && !(await S(page)).ready; i++) { await tick(page, 1 / 30); await sleep(40); }
  await tick(page, 1.5);
  return g;
}

/** Tick until fn(state) or maxS game seconds; returns [ok, seconds]. */
async function until(page, fn, maxS, step = 1 / 30, real = 0) {
  let t = 0;
  while (t < maxS) {
    if (await page.evaluate(fn)) return [true, t];
    await tick(page, step);
    t += step;
    if (real) await sleep(real);
  }
  return [!!(await page.evaluate(fn)), t];
}

/** Open (the hook: as the button does), tick until up; seconds it took. */
async function lift(page) {
  const ok = await page.evaluate(() => __lt.ipad.open());
  if (!ok) return { ok: false, t: 0 };
  const [up, t] = await until(page, () => __lt.ipad.state().state === 'up', 3, 1 / 60);
  await tick(page, 0.05, true);
  return { ok: up, t };
}
async function lower(page) {
  const ok = await page.evaluate(() => __lt.ipad.close());
  const [done, t] = await until(page, () => __lt.ipad.state().state === 'closed', 3, 1 / 60);
  return { ok: ok && done, t };
}
/** A real finger tap at column px. */
async function tapAt(page, x, y) {
  const lay = await page.evaluate(() => __lt.layout());
  await page.mouse.click(x + lay.column.x, y + lay.column.y);
}

/** The map: pick `to`, Go here!; then tick (picking a car if asked) until she is there. */
async function trip(page, to, maxS = 260) {
  await until(page, () => !!__lt.ipad.state().button, 20, 0.1);
  await lift(page);
  await page.evaluate(() => __lt.ipad.tap('app:map'));
  await page.evaluate((to) => __lt.ipad.tap('pin:' + to), to);
  const act = await page.evaluate((to) => __lt.ipad.tap('go:' + to), to);
  let t = 0, picked = false;
  while (t < maxS) {
    const w = await page.evaluate(() => ({ at: __lt.where().at, sw: __lt.state().switching, mode: __lt.state().mode, here: __lt.ipad.state().here }));
    if (!w.sw && (w.at === to || w.here === to) && t > 1) break;
    if (!w.sw && w.mode === 'pick' && !picked) {
      picked = await page.evaluate(() => { const c = [...document.querySelectorAll('[data-car]')].find((e) => e.offsetParent); return c ? __town.scene.pickCar(c.dataset.car) : false; });
    }
    await tick(page, 0.5);
    await sleep(w.sw ? 60 : 5);
    t += 0.5;
  }
  await tick(page, 1.0);
  const s = await S(page);
  return { act, t, here: s.here, trip: s.trip };
}

// ======================================================================== (a) home, 390x844
{
  const { page, log } = await openHome(PHONE);
  const s0 = await S(page);
  const lay = await page.evaluate(() => __lt.layout());
  const b = s0.button;
  check('(a) the iPad loads after the start and its button shows at home', s0.ready && !!b, JSON.stringify(s0).slice(0, 160));
  check('(a) button: round, >= 64 px, at the right edge, above the lower 45% of the screen',
    !!b && b.w >= 64 && b.h >= 64 && b.x + b.w >= lay.width - 24 && b.y + b.h <= lay.height * 0.55, px(b));
  const hudHits = Object.entries(lay.hud).filter(([, h]) => b && overlap(b, h)).map(([k]) => k);
  const domHits = await page.evaluate((b) => {
    const out = [];
    const c = document.querySelector('#game').getBoundingClientRect();
    for (const e of document.querySelectorAll('#game .hud *, #game .q-strip, #game .q-say, #game .counters')) {
      if (e.closest('.ipad-layer') || e.offsetParent === null || e.hidden) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || (r.width > c.width * 0.9 && r.height > c.height * 0.9)) continue;   // (the fade curtain covers all)
      const q = { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
      if (q.x < b.x + b.w && b.x < q.x + q.w && q.y < b.y + b.h && b.y < q.y + q.h) out.push(String(e.className).slice(0, 20));
    }
    return out;
  }, b);
  check('(a) the button covers no HUD piece (counters, jobs, strip, bubbles, action button)', b && hudHits.length === 0 && domHits.length === 0, [...hudHits, ...domHits].join(', '));
  check("(a) Babcia's message arrived: the red badge says 1, the save remembers it", s0.unread === 1
    && (await page.evaluate(() => document.querySelector('.ipad-badge')?.textContent)) === '1');
  const msgs = await page.evaluate(() => __lt.ipad.messages());
  check('(a) messages are the quests: the offered pierogi quest (the opening one) is a new message from Babcia with her face', msgs[0]?.id === 'pierogi' && msgs[0]?.who === 'babcia' && msgs[0]?.state === 'new' && !!msgs[0]?.face, JSON.stringify(msgs[0]));
  await shot(page, 'home-button');

  // ---- lift (a real tap on the button)
  const before = await page.evaluate(() => ({ cam: __lt.state().camera, player: __lt.state().player, baxter: __lt.state().baxter }));
  await tapAt(page, b.x + b.w / 2, b.y + b.h / 2);
  const s1 = await S(page);
  check('(a) a tap on the button starts the lift: she stands and takes it out (ipad_out), the HUD fades', s1.state === 'opening' && s1.stands === true && s1.hud, JSON.stringify(s1).slice(0, 160));
  let propSeen = false, tUp = 0;
  for (let i = 0; i < 120; i++) {
    await tick(page, 1 / 60);
    const s = await S(page);
    if (s.prop) propSeen = true;
    if (s.state === 'up') { tUp = (i + 1) / 60; break; }
  }
  await tick(page, 0.1, true);
  const s2 = await S(page);
  check('(a) up in under 1.45 s (with the ease in up close); the iPad showed in her hand on the way; her body is hidden at her eyes', s2.state === 'up' && tUp > 0 && tUp < 1.45 && propSeen && s2.bodyHidden === true, `up after ${tUp.toFixed(2)} s, prop ${propSeen}, body hidden ${s2.bodyHidden}`);
  const r = await page.evaluate(() => __lt.ipad.rects());
  check('(a) the page screen lies on the 3D screen (within 2 px), all of it inside the page; the case\'s top and bottom in view with the world above and below',
    !!r.screen && !!r.dom && Math.abs(r.dom.x - r.screen.x) < 2 && Math.abs(r.dom.y - r.screen.y) < 2 && Math.abs(r.dom.w - r.screen.w) < 2 && Math.abs(r.dom.h - r.screen.h) < 2
    && inside(r.screen, { x: 0, y: 0, w: lay.width, h: lay.height }) && r.case.y > 20 && r.case.y + r.case.h < lay.height - 20, `screen ${px(r.screen)}, dom ${px(r.dom)}, case ${px(r.case)}`);
  check('(a) up close the screen is about 94% of the page width', !!r.screen && r.screen.w / lay.width > 0.91 && r.screen.w / lay.width < 0.97, `${(r.screen?.w / lay.width * 100).toFixed(1)}%`);
  const home = await page.evaluate(() => __lt.ipad.describe());
  const tiles = home.acts.filter((a) => a.act.startsWith('app:'));
  check('(a) home screen: five tiles, each >= 100 px, no scrolling', tiles.length === 5 && tiles.every((t) => Math.min(t.w, t.h) >= 100), tiles.map((t) => `${t.act} ${t.w}x${t.h}`).join(', '));
  const fonts = await page.evaluate(() => [...document.querySelectorAll('.ipad-screen *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize)));
  check('(a) text on the home screen is at least 17 px', fonts.length > 0 && Math.min(...fonts) >= 17, `min ${Math.min(...fonts)}`);
  await shot(page, 'home-screen');

  // ---- game time stands still while it is up
  const q0 = await page.evaluate(() => ({ bx: __lt.state().baxter, quest: JSON.stringify(__lt.quests?.() ?? null).length }));
  await tick(page, 3);
  const q1 = await page.evaluate(() => ({ bx: __lt.state().baxter, quest: JSON.stringify(__lt.quests?.() ?? null).length }));
  check('(a) game time stands still while the iPad is up (Baxter has not moved in 3 s)', q0.bx.x === q1.bx.x && q0.bx.z === q1.bx.z, `${JSON.stringify(q0.bx)} -> ${JSON.stringify(q1.bx)}`);

  // ---- every app, and the Home dot back
  const apps = [];
  for (const app of ['messages', 'todo', 'map', 'squishies', 'shelf']) {
    const a1 = await page.evaluate((a) => __lt.ipad.tap('app:' + a), app);
    await tick(page, 0.3, true);
    const d = await page.evaluate(() => __lt.ipad.describe());
    const homeDot = d.acts.find((x) => x.act === 'home');
    await shot(page, 'app-' + app);
    const a2 = await page.evaluate(() => __lt.ipad.tap('home'));
    const back = (await page.evaluate(() => __lt.ipad.describe())).app;
    apps.push({ app, ok: a1 === 'app:' + app && d.app === app && !!homeDot && homeDot.w >= 56 && a2 === 'home' && back === 'home' });
  }
  check('(a) every tile opens its app and the round Home dot (>= 56 px) brings back the home screen', apps.every((a) => a.ok), JSON.stringify(apps));
  await page.evaluate(() => __lt.ipad.tap('app:messages'));
  const rows = (await page.evaluate(() => __lt.ipad.describe())).acts.filter((a) => a.act.startsWith('thread:'));
  check('(a) Messages: one row per person, >= 64 px tall', rows.length >= 1 && rows.every((x) => x.h >= 64), rows.map((x) => `${x.act} ${x.h}`).join(', '));
  await page.evaluate(() => __lt.ipad.tap('thread:babcia'));
  const th = await page.evaluate(() => __lt.ipad.describe());
  check("(a) Babcia's thread: her message and a big reply button; reading it clears the badge", th.thread === 'babcia' && th.acts.some((a) => a.act === 'reply:pierogi' && a.h >= 56) && (await S(page)).unread === 0, JSON.stringify(th.acts.map((a) => a.act)));
  await page.evaluate(() => __lt.ipad.tap('home'));
  await page.evaluate(() => __lt.ipad.tap('app:todo'));
  const td = await page.evaluate(() => __lt.ipad.describe());
  check('(a) To do: "People who need you" holds the pierogi offer (tap = reply)', td.acts.some((a) => a.act === 'reply:pierogi'), JSON.stringify(td.acts.map((a) => a.act)));
  await page.evaluate(() => __lt.ipad.tap('home'));
  await page.evaluate(() => __lt.ipad.tap('app:map'));
  const mp = await page.evaluate(() => __lt.ipad.describe());
  const pins = mp.acts.filter((a) => a.act.startsWith('pin:'));
  const bang = await page.evaluate(() => !!document.querySelector('.ipd-pin .bang'));
  const names = await page.evaluate(() => [...document.querySelectorAll('.ipd-pin .nm')].map((e) => e.textContent));
  check('(a) Map: seven big pins (>= 64 px) with their names under them, "You are here", the "!" where Babcia waits', pins.length === 7 && pins.every((p) => p.w >= 64) && names.length === 7 && names.every((n) => n.length > 1) && bang && (await page.evaluate(() => !!document.querySelector('.ipd-youre') && !!document.querySelector('.ipd-here'))), pins.map((p) => `${p.act} ${p.w}`).join(' ') + ' | ' + names.join(','));
  // put away from the map: the screen shows the map all the way down
  await page.evaluate(() => __lt.ipad.close());
  let mapDown = 0, mapGone = false;
  for (let i = 0; i < 30; i++) {
    await tick(page, 1 / 30);
    const v = await page.evaluate(() => ({ st: __lt.ipad.state().state, fp: __lt.ipad.state().fp, map: !!document.querySelector('.ipad-screen:not([hidden]) .ipd-map'), dom: __lt.ipad.rects().dom }));
    if (v.st !== 'closing') break;
    if (v.fp) { if (v.map && v.dom) mapDown++; else mapGone = true; }
  }
  check('(a) put away from the Map: while it goes down the screen still shows the map (no blank picture)', mapDown >= 5 && !mapGone, `${mapDown} frames with the map, gone ${mapGone}`);
  await tick(page, 1.0, true);
  await lift(page);
  await tick(page, 0.1, true);
  await page.evaluate(() => __lt.ipad.tap('home'));

  // ---- put away by a real tap outside the iPad
  await tapAt(page, lay.width / 2, 70);
  let tDown = 0, propBack = false;
  for (let i = 0; i < 90; i++) {
    await tick(page, 1 / 60);
    const s = await S(page);
    if (s.prop) propBack = true;
    if (s.state === 'closed') { tDown = (i + 1) / 60; break; }
  }
  await tick(page, 0.05, true);
  const s3 = await S(page);
  const after = await page.evaluate(() => ({ cam: __lt.state().camera, vis: __lt.scene.player.actor.object.visible, hud: document.querySelector('#game').classList.contains('ipad-on') }));
  check('(a) a tap outside puts it away in under 1.0 s: she puts it back (ipad_away), body, HUD, camera as before', s3.state === 'closed' && tDown > 0 && tDown <= 1.0 && propBack && after.vis && !after.hud && JSON.stringify(after.cam) === JSON.stringify(before.cam) && !!s3.button,
    `closed after ${tDown.toFixed(2)} s, prop ${propBack}, visible ${after.vis}, cam ${JSON.stringify(before.cam)} -> ${JSON.stringify(after.cam)}`);
  await page.evaluate(() => __lt.stick(1, 0));
  await tick(page, 0.6);
  await page.evaluate(() => __lt.stick(0, 0));
  const moved = await page.evaluate(() => __lt.state().player);
  check('(a) she walks again afterwards (the stick works)', moved.speed > 0.5 && Math.hypot(moved.x - before.player.x, moved.z - before.player.z) > 0.1, `${JSON.stringify(before.player)} -> ${JSON.stringify(moved)}`);

  // ---- fifty fast open/close, taps in the middle of moves
  await tick(page, 4);   // (the camera settles behind her after the walk)
  const camRef = (await page.evaluate(() => __lt.state().camera));
  let odd = [];
  for (let i = 0; i < 50; i++) {
    await page.evaluate(() => __lt.ipad.open());
    await tick(page, (i % 7) * 0.09);
    if (i % 3 === 0) await page.evaluate(() => __lt.ipad.open());   // a second tap while it moves: ignored
    await page.evaluate(() => __lt.ipad.close());                     // while it comes up: waits until it is up
    await tick(page, (i % 5) * 0.12);
    if (i % 4 === 0) await page.evaluate(() => __lt.ipad.close());
  }
  await tick(page, 3, true);
  const s4 = await S(page);
  const end = await page.evaluate(() => ({ cam: __lt.state().camera, vis: __lt.scene.player.actor.object.visible, hud: document.querySelector('#game').classList.contains('ipad-on'), screen: !document.querySelector('.ipad-screen').hidden, catcher: !document.querySelector('.ipad-catch').hidden, prop: !!__lt.scene.player.actor.model.getObjectByName('ipad_prop')?.visible }));
  if (s4.state !== 'closed') odd.push('state ' + s4.state);
  if (!end.vis) odd.push('body hidden');
  if (end.hud) odd.push('HUD hidden');
  if (end.screen || end.catcher) odd.push('screen or catcher left');
  if (end.prop) odd.push('prop left in her hand');
  if (JSON.stringify(end.cam) !== JSON.stringify(camRef)) odd.push('camera moved');
  if (!s4.button) odd.push('no button');
  check('(a) fifty fast open/close (taps mid-move ignored or queued) leave camera, body, prop, HUD and input right', odd.length === 0, odd.join(', '));

  // ---- a reply: it goes away and Baxter leads to Babcia
  await page.evaluate(() => __lt.assist(true));
  await lift(page);
  await page.evaluate(() => __lt.ipad.tap('app:messages'));
  await page.evaluate(() => __lt.ipad.tap('thread:babcia'));
  const rep = await page.evaluate(() => __lt.ipad.tap('reply'));
  await until(page, () => __lt.ipad.state().state === 'closed', 2, 1 / 60);
  await tick(page, 1.0, true);
  const gd = await page.evaluate(() => __lt.guide());
  check('(a) "On my way!" puts it away and Baxter leads to Babcia (his way on the floor)', rep === 'reply:pierogi' && gd.showing && gd.target?.name === 'babcia', `${rep}; guide ${JSON.stringify({ showing: gd.showing, target: gd.target, mode: gd.mode })}`);
  await shot(page, 'reply-guide');
  await page.evaluate(() => __lt.assist(false));

  // ---- the button waits during a station step
  const st = await page.evaluate(() => __lt.stations().find((x) => !x.provisional)?.id ?? __lt.stations()[0]?.id);
  const started = await page.evaluate((id) => __lt.startStation(id), st);
  await tick(page, 1.5);
  const s5 = await S(page);
  check('(a) the button hides while a home station step runs', started && !s5.button && (await page.evaluate(() => __lt.ipad.open())) === false, `station ${st} started ${started}, button ${px(s5.button)}`);
  const errs = errorsOf(log);
  check('(a) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ======================================================================== (b) the map's trips
{
  const { page, log } = await openHome(PHONE);
  const t1 = await trip(page, 'tennis');
  check('(b) Map > Tennis > Go here! from home: out by the garage, the car drives itself, in at the club', t1.act === 'go:tennis' && t1.here === 'tennis' && !t1.trip, JSON.stringify(t1));
  const [rally] = await until(page, () => __lt.state().phase === 'play', 40, 0.1);
  const sr = await S(page);
  check('(b) tennis: the button hides during the rally', rally && !sr.button && sr.free === false, `phase play ${rally}, button ${px(sr.button)}`);
  // back to town (as the lesson's end does), in the car parked by the club
  await page.evaluate(() => __lt.leavePlace({ stars: 0, next: 'town' }));
  await until(page, () => !__lt.state().switching && !!window.__town && __lt.where().at === 'town', 60, 0.1, 30);
  await tick(page, 2);
  const [carFree] = await until(page, () => !!__lt.ipad.state().button, 10, 0.1);
  const c1 = await lift(page);
  const cs = await S(page);
  await shot(page, 'car-up');
  const c2 = await lower(page);
  check('(b) town, in the car: the button shows while it stands; first person only (no lift), up and away again', carFree && c1.ok && cs.stands === false && cs.bodyHidden === true && c2.ok && c1.t < 1.45 && c2.t <= 1.0, `free ${carFree}, up ${c1.t.toFixed(2)} s, away ${c2.t.toFixed(2)} s, ${JSON.stringify(cs).slice(0, 120)}`);
  // a moving car hides it
  await page.evaluate(() => __lt.stick(0, 1));
  await tick(page, 1.0);
  const mv = await S(page);
  await page.evaluate(() => __lt.stick(0, 0));
  await tick(page, 3);
  check('(b) town: the button hides while the car moves', !mv.button, px(mv.button));

  const t2 = await trip(page, 'shoe_store');
  await until(page, () => __lt.state().mode === 'shop', 20, 0.1);
  const [shoeFree] = await until(page, () => !!__lt.ipad.state().button, 10, 0.1);
  const o2 = await lift(page);
  await shot(page, 'shoe-up');
  const d2 = await lower(page);
  check('(b) town > shoe store by the map; in the store: up and away again', t2.here === 'shoe_store' && shoeFree && o2.ok && d2.ok, `${JSON.stringify(t2)}; up ${o2.t.toFixed(2)} away ${d2.t.toFixed(2)}`);

  const t3 = await trip(page, 'squishy_shop');
  await until(page, () => __lt.state().mode === 'shop', 20, 0.1);
  const [sqFree] = await until(page, () => !!__lt.ipad.state().button, 10, 0.1);
  const sb = (await S(page)).button;
  const shelf = await page.evaluate(() => (window.__squishy_shop ? __squishy_shop.boxes().slots : []));
  const covers = shelf.filter((c) => sb && overlap(sb, c)).length;
  const o3 = await lift(page);
  await page.evaluate(() => __lt.ipad.tap('app:squishies'));
  for (let i = 0; i < 60 && !(await page.evaluate(() => document.querySelectorAll('.ipd-cell img').length)); i++) { await tick(page, 0.05, true); await sleep(30); }
  const cells = await page.evaluate(() => ({ n: document.querySelectorAll('.ipd-cell').length, img: document.querySelectorAll('.ipd-cell img').length }));
  await shot(page, 'squishy-album');
  const d3 = await lower(page);
  check('(b) leave the shoe store by the map > squishy shop; there the button covers no shelf cell; up (no body: the camera) and away', t3.here === 'squishy_shop' && sqFree && covers === 0 && o3.ok && d3.ok, `${JSON.stringify(t3)}; button ${px(sb)} covers ${covers} cells`);
  check('(b) Squishies: the album has a picture for every squishy', cells.n >= 20 && cells.img === cells.n, JSON.stringify(cells));

  const t4 = await trip(page, 'park');
  await tick(page, 1);
  const [footFree] = await until(page, () => !!__lt.ipad.state().button && __lt.state().mode === 'foot', 15, 0.1);
  const o4 = await lift(page);
  const fs4 = await S(page);
  await shot(page, 'park-up');
  const d4 = await lower(page);
  check('(b) squishy shop > the park by the map: she gets out; on foot she lifts it (stands) and puts it away', t4.here === 'park' && footFree && o4.ok && fs4.stands === true && d4.ok, `${JSON.stringify(t4)}; stands ${fs4.stands}`);

  const t5 = await trip(page, 'home', 300);
  check('(b) the park > home by the map: back to the car on foot, the car drives home, in', t5.here === 'home', JSON.stringify(t5));
  const errs = errorsOf(log);
  check('(b) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ======================================================================== (c) other screen sizes
for (const [tag, vp] of [['600x800', WIDE], ['844x390', SIDEWAYS]]) {
  const { page, log } = await openHome(vp);
  const lay = await page.evaluate(() => __lt.layout());
  const s = await S(page);
  const o = await lift(page);
  await tick(page, 0.2, true);
  const r = await page.evaluate(() => __lt.ipad.rects());
  const col = { x: 0, y: 0, w: lay.width, h: lay.height };
  await shot(page, 'size-' + tag);
  check(`(c) ${tag}: the button above the lower 45%, the case's top and bottom and the whole screen inside the page, the page screen on the 3D screen`,
    !!s.button && s.button.y + s.button.h <= lay.height * 0.55 + 0.5 && o.ok && r.case.y >= 0 && r.case.y + r.case.h <= lay.height && inside(r.screen, col) && inside(r.dom, col)
    && Math.abs(r.dom.x - r.screen.x) < 2 && Math.abs(r.dom.y - r.screen.y) < 2 && Math.abs(r.dom.w - r.screen.w) < 2,
    `lift ${JSON.stringify(o)}, button ${px(s.button)}, case ${px(r.case)}, screen ${px(r.screen)}, dom ${px(r.dom)} in ${lay.width}x${lay.height}`);
  const tiles = (await page.evaluate(() => __lt.ipad.describe())).acts.filter((a) => a.act.startsWith('app:'));
  const all = await page.evaluate(() => {
    const scr = document.querySelector('.ipad-screen').getBoundingClientRect();
    return [...document.querySelectorAll('.ipad-screen [data-act]')].every((e) => { const q = e.getBoundingClientRect(); return q.left >= scr.left - 1 && q.right <= scr.right + 1 && q.top >= scr.top - 1 && q.bottom <= scr.bottom + 1; });
  });
  check(`(c) ${tag}: every tile is on the screen, nothing cut off`, tiles.length === 5 && all);
  const d = await lower(page);
  check(`(c) ${tag}: put away again`, d.ok);
  const errs = errorsOf(log);
  check(`(c) ${tag}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
srv.close?.();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
