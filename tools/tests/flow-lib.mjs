// Helpers for tools/tests/flow.mjs (the whole day in the full game). Pure helpers: they take a Playwright page
// and return data; flow.mjs owns the checks and the results list.
import fs from 'node:fs';
import { PHONE, layout, toClient } from '../layout.mjs';

export const PLACE_IDS = ['town', 'school', 'tennis', 'dojo', 'squishy_shop', 'clips'];

/** Runs before the game's own scripts: counts live intervals and audio nodes that were started and never stopped. */
const PROBE = () => {
  const iv = new Map();
  const si = window.setInterval.bind(window), ci = window.clearInterval.bind(window);
  window.setInterval = (f, ms, ...a) => { const id = si(f, ms, ...a); iv.set(id, ms); return id; };
  window.clearInterval = (id) => { iv.delete(id); ci(id); };
  const live = new Set();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    for (const [fn, kind] of [['createBufferSource', 'buffer'], ['createOscillator', 'osc']]) {
      const orig = AC.prototype[fn];
      AC.prototype[fn] = function (...a) {
        const n = orig.apply(this, a);
        const start = n.start.bind(n), stop = n.stop.bind(n);
        // a one-shot buffer source ends by itself; only loops and oscillators count as "left running"
        n.start = (...b) => { if (kind === 'osc' || n.loop) live.add(n); return start(...b); };
        n.stop = (...b) => { live.delete(n); return stop(...b); };
        n.addEventListener('ended', () => live.delete(n));
        return n;
      };
    }
  }
  window.__probe = { intervals: () => iv.size, audioLive: () => live.size, intervalMs: () => [...iv.values()] };
};

/** Like tools/lib.mjs openGame, but with the probe installed first, a fresh save (new context) and request logging. */
export async function openFlowGame(browser, baseUrl, { query = '', width = PHONE.width, height = PHONE.height, scale = PHONE.scale } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(PROBE);
  const log = { errors: [], missing: [], failed: [], requests: [] };
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) log.missing.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  page.on('requestfailed', (r) => log.failed.push(`${new URL(r.url()).pathname} ${r.failure()?.errorText ?? ''}`));
  page.on('request', (r) => { const p = new URL(r.url()).pathname; if (p.includes('/models/')) log.requests.push({ t: Date.now(), file: p.replace(/^.*\/models\//, '') }); });
  const safe = width === PHONE.width && height === PHONE.height ? '47,34' : '';
  if (safe && !/(^|&)safe=/.test(query)) query = query ? `${query}&safe=${safe}` : `safe=${safe}`;
  await page.goto(baseUrl + (query ? '?' + query : ''), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
  await page.evaluate(() => window.__lt.ready);
  return { page, log, ctx };
}

/** Reload the page (the save stays in localStorage) and wait until the game is ready again. */
export async function reloadGame(page) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
  await page.evaluate(() => window.__lt.ready);
}

/** The save as the game wrote it (localStorage), parsed, or null. */
export const savedGame = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('little-town-save-v1') || 'null'); } catch { return null; } });

/** The numbers in the HUD chips. */
export const hudNumbers = (page) => page.evaluate(() => {
  const n = (k) => Number(document.querySelector(`.hud [data-c="${k}"] span`)?.textContent ?? NaN);
  return { stars: n('stars'), squishies: n('squishies'), day: n('day') };
});

/** What the HUD must show for the save: in the town the stars waiting to be banked count too (scene.ts refreshHud). */
export async function expectedHud(page) {
  const s = await savedGame(page);
  const at = await page.evaluate(() => window.__lt.where().at);
  if (!s) return { at, stars: 0, squishies: 0, day: 1, pending: 0 };   // nothing written yet: a fresh game
  // the star chip is the same total everywhere: banked + the ones still waiting in the town (docs/BUGS.md B2; zero in the other places, they are banked on leaving)
  const pending = Number(s.places?.town?.pending ?? 0);
  return { at, stars: s.stars + pending, squishies: s.squishies, day: s.day, pending };
}

/** Elements of other places left in the game, by class prefix `pl-<id>`. `keep` is the place that is open now. */
export const leftovers = (page, keep) => page.evaluate(([ids, keep]) => {
  const out = [];
  for (const e of document.querySelectorAll('#game [class*="pl-"]')) {
    const cls = String(e.className?.baseVal ?? e.className);
    for (const id of ids) {
      if (id === keep) continue;
      if (new RegExp(`(^|\\s)pl-${id}(-|\\s|$)`).test(cls)) out.push(`${id}: <${e.tagName.toLowerCase()} class="${cls.split(' ').slice(0, 3).join(' ')}">`);
    }
  }
  const hud = document.querySelector('#game .hud');
  const vis = (s) => { const e = hud?.querySelector(s); return !!e && !e.hidden && e.offsetParent !== null; };
  const keepHud = keep === 'home';
  if (!keepHud) for (const s of ['.back', '.task', '.hand', '.note', '.station2']) if (vis(s)) out.push(`hud ${s} is showing`);
  const canvases = document.querySelectorAll('#game canvas:not([class*="pl-"])').length;   // a place's own overlay canvas (tennis trail) is its own
  if (canvases !== 1) out.push(`${canvases} canvases in #game`);
  return out;
}, [PLACE_IDS, keep]);

/**
 * ALLOWED EXCEPTION (docs/PORTRAIT.md 2, "quiz answer lists"): a quiz's answer buttons (`[data-i]`, the school lesson) may be
 * up to four stacked full-width buttons in the thumb zone; they do not count toward the "two buttons at most" rule.
 */
export const QUIZ_ANSWER_SELECTOR = '[data-i]';
export const QUIZ_ANSWER_MAX = 4;

/** Visible buttons whose centre is in the thumb zone (column px); the curtain and hidden things do not count. */
export const thumbButtons = (page) => page.evaluate((sel) => {
  const lay = __lt.layout(), col = lay.column, tz = lay.thumbZone;
  const out = [];
  for (const e of document.querySelectorAll('#game button, #game [role="button"]')) {
    if (e.offsetParent === null || e.hidden) continue;
    if (e.matches(sel)) continue;   // the quiz answer list exception (QUIZ_ANSWER_SELECTOR above)
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || Number(cs.opacity) < 0.3) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    const b = { x: r.left - col.x, y: r.top - col.y, w: r.width, h: r.height };
    if (b.x + b.w < 0 || b.x > col.w || b.y > col.h) continue;
    const cy = b.y + b.h / 2;
    if (cy < tz.y || cy > tz.y + tz.h + 40) continue;
    out.push({ name: (e.dataset.id || e.dataset.act || e.dataset.where || e.dataset.car || String(e.className).split(' ')[0] || 'button').toString(), ...b });
  }
  return out;
}, QUIZ_ANSWER_SELECTOR);

/** How many quiz answer buttons show right now (the exception allows QUIZ_ANSWER_MAX). */
export const quizAnswerCount = (page) => page.evaluate((sel) => Array.from(document.querySelectorAll('#game ' + sel)).filter((e) => e.offsetParent !== null && !e.hidden).length, QUIZ_ANSWER_SELECTOR);

/** Is the loop alive: a drawn tick bumps the renderer's frame counter and the snapshot is still readable. */
export async function loopAlive(page) {
  return page.evaluate(() => {
    const r = __lt.renderer, f0 = r.info.render.frame;
    __lt.tick(1 / 60, true);
    __lt.tick(1 / 60, true);
    return { frames: r.info.render.frame - f0, snapshot: !!__lt.state().scene };
  });
}

/** Live intervals and audio nodes that were started and never stopped. */
export const probe = (page) => page.evaluate(() => { const m = __lt.renderer.info.memory; return { intervals: __probe.intervals(), audio: __probe.audioLive(), geometries: m.geometries, textures: m.textures }; });

/** Wall-clock and model-file log, one entry per transition, written to <shots>/flow-timings.json. */
export class Timings {
  constructor(log) { this.log = log; this.list = []; }
  /** Run fn and record how long it took and which model files were requested while it ran. */
  async measure(name, fn) {
    const t0 = Date.now(), r0 = this.log.requests.length;
    const out = await fn();
    const files = [...new Set(this.log.requests.slice(r0).map((r) => r.file))];
    this.list.push({ transition: name, ms: Date.now() - t0, files: files.length, models: files });
    return out;
  }
  save(file) { fs.writeFileSync(file, JSON.stringify({ when: new Date().toISOString(), transitions: this.list }, null, 2)); }
  slowest(n = 3) { return [...this.list].sort((a, b) => b.ms - a.ms).slice(0, n); }
}

/** A real finger through CDP (touchStart / touchMove / touchEnd) at column px. */
export class Finger {
  constructor(page, cdp) { this.page = page; this.cdp = cdp; }
  async tap(x, y, id = 5) {
    const c = toClient(await layout(this.page), x, y);
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id }] });
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  /** A swipe from (x, y) by (dx, dy) column px in 5 moves. */
  async swipe(x, y, dx, dy, id = 6) {
    const lay = await layout(this.page);
    const a = toClient(lay, x, y);
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id }] });
    for (let i = 1; i <= 5; i++) {
      const p = toClient(lay, x + (dx * i) / 5, y + (dy * i) / 5);
      await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id }] });
    }
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
}

export const inside = (b, r, m = 0.5) => !!b && b.x >= r.x - m && b.y >= r.y - m && b.x + b.w <= r.x + r.w + m && b.y + b.h <= r.y + r.h + m;
export const overlap = (a, b) => !!a && !!b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const fmtBox = (b) => (b ? `{x ${b.x.toFixed(0)}, y ${b.y.toFixed(0)}, w ${b.w.toFixed(0)}, h ${b.h.toFixed(0)}}` : 'null');
