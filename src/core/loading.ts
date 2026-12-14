// The loading cover (index.html #loading, src/ui/loading.css) and the byte counting behind its bar.
//
//   loading.begin(kind, id)  a screen starts loading (first start, or a place being entered)
//   loading.track(file)      models.ts reports every file of that screen: size, bytes, parsed
//   loading.finish()         the scene is ready: bar to 100 %, the cover fades out
//
// The bar is driven by real bytes: Content-Length when the response has one that matches the bytes
// we read (not when the transfer is compressed, then each finished file counts the same), and each
// file's parse time is part of its share. It never goes backwards. If a download stalls or fails
// (after two automatic retries) the cover shows a big "Try again" button instead of hanging.
// A place that loads quickly never shows the cover at all (only after SHOW_AFTER ms).

export type LoadKind = 'start' | 'place';

const SHOW_AFTER = 250;      // ms before a place switch shows the cover
const FADE_MS = 380;
const DEFAULT_STALL = 12000; // ms without a byte before "Try again" appears
/** Share of the bar that bytes can fill; the rest is for building the scene (it jumps to 100 % at the end). */
const BYTES_SHARE = 0.92;
/** Home family and the clip pack are not needed for the first frame: they load after it. */
const LATER_AT_HOME = new Set(['mom', 'dad', 'lilah', 'djadju', 'babcia', 'anim_people']);
const LATER_MAX_WAIT = 20000;
const LATER_GRACE = 300;     // ms with every counted file fetched before the family may start

const CAPTION: Record<string, string> = {
  start: 'Getting the house ready',
  home: 'Heading home',
  town: 'Driving into town',
  school: 'Off to school',
  dojo: 'Off to jiu-jitsu',
  tennis: 'Off to tennis',
  squishy_shop: 'Off to the squishy shop',
  clips: 'Getting the clips ready',
};

interface FileState {
  file: string;
  total: number;
  loaded: number;
  fetched: boolean;
  parsed: boolean;
}

export interface FileTrack {
  /** Size in bytes from the response (0 when it cannot be trusted). */
  total(n: number): void;
  /** Bytes read so far. */
  bytes(n: number): void;
  fetched(): void;
  parsed(): void;
}

interface Run {
  kind: LoadKind;
  id: string;
  files: FileState[];
  shown: boolean;
  shownAt: number;
  showTimer: number;
  value: number;
  error: boolean;
  done: boolean;
}

interface Flight {
  file: string;
  last: number;
  abort: () => void;
}

const stallMs = (() => {
  const v = Number(new URLSearchParams(location.search).get('stall'));
  return Number.isFinite(v) && v > 0 ? v * 1000 : DEFAULT_STALL;
})();
const automated = typeof navigator !== 'undefined' && navigator.webdriver === true;

let run: Run | null = null;
const flights = new Set<Flight>();
let retryWaiters: Array<() => void> = [];
let watchdog = 0;
let stuck = false;   // the stall button is up
let laterWaiters: Array<() => void> = [];

// ---- the cover (markup lives in index.html so it paints before any script runs)
const el = (s: string) => document.querySelector(`#loading ${s}`) as HTMLElement | null;
const cover = () => document.getElementById('loading');

function paint(value: number) {
  const bar = el('.loading-bar');
  const fill = el('.loading-bar i');
  if (!bar || !fill) return;
  fill.style.transform = `scaleX(${value.toFixed(4)})`;
  bar.setAttribute('aria-valuenow', String(Math.round(value * 100)));
}

function caption(text: string) {
  const n = el('.loading-note');
  if (n) n.textContent = text;
}

function showRetry(on: boolean, text?: string) {
  const b = el('.loading-retry') as HTMLButtonElement | null;
  const c = cover();
  if (!b || !c) return;
  b.hidden = !on;
  c.classList.toggle('stuck', on);
  if (on) caption(text ?? 'The internet is a bit slow');
  else if (run) caption(CAPTION[run.id] ?? CAPTION.start);
}

function present() {
  const c = cover();
  if (!c || !run) return;
  run.shown = true;
  run.shownAt = performance.now();
  c.classList.remove('gone', 'fade', 'done');
  c.classList.add('showing');
}

function fraction(files: FileState[]): number {
  if (!files.length) return 0;
  const known = files.filter((f) => f.total > 0);
  const avg = known.length ? known.reduce((n, f) => n + f.total, 0) / known.length : 1;
  let have = 0, all = 0;
  for (const f of files) {
    const w = f.total > 0 ? f.total : avg;
    // bytes are 85 % of a file's share, turning it into a scene (parse) the rest
    const part = f.parsed ? 1 : (f.fetched ? 0.85 : f.total > 0 ? 0.85 * Math.min(1, f.loaded / f.total) : 0);
    have += w * part;
    all += w;
  }
  return all > 0 ? have / all : 0;
}

/** The family waits for the bytes of the first frame, not for its scene building (that is CPU time, the network is idle then). */
let laterTimer = 0;
function releaseLater(force = false) {
  window.clearTimeout(laterTimer);
  const w = laterWaiters;
  if (!w.length) return;
  const idle = !!run && run.files.length > 0 && run.files.every((f) => f.fetched);
  if (!force && !idle) return;
  laterTimer = window.setTimeout(() => {
    if (force || (run && run.files.every((f) => f.fetched))) {
      const now = laterWaiters;
      laterWaiters = [];
      for (const f of now) f();
    }
  }, force ? 0 : LATER_GRACE);
}

function update() {
  if (!run || run.error) return;
  const v = Math.max(run.value, BYTES_SHARE * fraction(run.files));
  if (v !== run.value) {
    run.value = v;
    paint(v);
  }
}

function startWatchdog() {
  if (watchdog) return;
  watchdog = window.setInterval(() => {
    if (!run || !flights.size) return;
    const now = performance.now();
    for (const f of flights) {
      if (now - f.last > stallMs) {
        // too long without a byte: show the button (a place that was hiding the cover shows it now)
        if (stuck) return;
        stuck = true;
        if (!run.shown) present();
        showRetry(true);
        retryWaiters.push(() => { stuck = false; for (const g of flights) if (performance.now() - g.last > stallMs) g.abort(); });
        return;
      }
    }
  }, 1000);
}

function stopWatchdog() {
  window.clearInterval(watchdog);
  watchdog = 0;
}

function hide() {
  const c = cover();
  if (!c) return;
  c.classList.remove('showing', 'stuck', 'first');
  showRetry(false);
  if (automated) {
    c.classList.add('gone');
    return;
  }
  c.classList.add('fade');
  window.setTimeout(() => {
    if (!run || !run.shown) c.classList.add('gone');
  }, FADE_MS + 40);
}

export const loading = {
  /** A screen starts loading. `id` is a place id (or 'home'); the first start passes kind 'start'. */
  begin(kind: LoadKind, id: string) {
    window.clearTimeout(run?.showTimer);
    // a place's code being fetched (router.onPending) began this screen already: carry the cover over if it is up
    const carried = kind === 'place' && !!run && run.shown && !run.done;
    run = { kind, id: kind === 'start' ? (id === 'home' ? 'start' : id) : id, files: [], shown: carried, shownAt: carried ? run!.shownAt : 0, showTimer: 0, value: 0, error: false, done: false };
    caption(CAPTION[run.id] ?? CAPTION.start);
    showRetry(false);
    paint(0);
    startWatchdog();
    if (kind === 'start') {
      // the cover is already up (index.html)
      const c = cover();
      c?.classList.remove('gone', 'fade', 'done');
      c?.classList.add('showing');
      run.shown = true;
      run.shownAt = performance.now();
    } else if (!carried) {
      run.showTimer = window.setTimeout(present, SHOW_AFTER);
    }
  },

  /**
   * The scene is playable (it has been entered): finish the bar and take the cover away at once. It stops
   * taking taps this very moment (class `done`) and fades out, so nothing under it (the car picker, the
   * buttons of a place) is ever behind it while she can use it.
   */
  finish(): Promise<void> {
    const r = run;
    if (!r || r.done) return Promise.resolve();
    window.clearTimeout(r.showTimer);
    r.done = true;
    r.value = 1;
    run = null;
    stopWatchdog();
    if (r.shown) {
      paint(1);
      cover()?.classList.add('done');
      hide();
    }
    // whatever waited for "after the first frame" may start now
    releaseLater(true);
    return Promise.resolve();
  },

  /** True while the cover is up for the screen being loaded (it was shown and the scene is not playable yet). */
  get covering() {
    return !!run && run.shown && !run.done;
  },

  /** Loading went wrong for good (not a missing model): say so with a "Try again" that reloads. */
  fail(message: string) {
    const r = run;
    if (r) {
      window.clearTimeout(r.showTimer);
      r.error = true;
      if (!r.shown) present();
    }
    stopWatchdog();
    const c = cover();
    c?.classList.remove('gone', 'fade', 'done');
    c?.classList.add('showing');
    showRetry(true, 'Oops, Little Town did not start');
    const b = el('.loading-retry');
    if (b) b.dataset.reload = '1';
    const detail = el('.loading-detail');
    if (detail) detail.textContent = message;
  },

  /** True while a screen's loading cover has been asked for (shown or about to show). */
  get active() {
    return run !== null;
  },

  /** Count one file of this screen; null when nothing is counting (after the first frame, or a later file). */
  track(file: string): FileTrack | null {
    const r = run;
    if (!r || r.done) return null;
    const f: FileState = { file, total: 0, loaded: 0, fetched: false, parsed: false };
    r.files.push(f);
    return {
      total: (n) => { f.total = n; update(); },
      bytes: (n) => { f.loaded = n; update(); },
      fetched: () => { f.fetched = true; f.loaded = f.total || f.loaded; update(); releaseLater(); },
      parsed: () => { f.parsed = true; update(); },
    };
  },

  /**
   * Home family and the clip pack are not part of the first frame (also when she comes home from a place): while the home loads they wait until
   * the bytes of the first frame are in (so the house and Arianna get all the bandwidth; the scene is then
   * built while these download), at most LATER_MAX_WAIT ms.
   */
  later(file: string): Promise<void> {
    const name = file.replace(/\.(glb|json)$/, '');
    // the home's first start, and coming home from a place (the family is cached once it has loaded, so this
    // only matters when she left before they arrived, or started on a place of its own)
    const atHome = run && ((run.kind === 'start' && run.id === 'start') || (run.kind === 'place' && run.id === 'home'));
    if (!atHome || !LATER_AT_HOME.has(name)) return Promise.resolve();
    return new Promise((resolve) => {
      const go = () => { window.clearTimeout(t); resolve(); };
      const t = window.setTimeout(go, LATER_MAX_WAIT);
      laterWaiters.push(go);
      releaseLater();
    });
  },

  /** A download is in flight: the watchdog calls `abort` when it stalls and the user presses "Try again". */
  flight(file: string, abort: () => void) {
    const f: Flight = { file, last: performance.now(), abort };
    flights.add(f);
    return { touch: () => { f.last = performance.now(); }, done: () => { flights.delete(f); } };
  },

  /**
   * A download failed after its automatic retries. While a cover is up: show "Try again" and wait for
   * the press (true). Otherwise (the game is already playing) false: the caller uses its placeholder.
   */
  waitRetry(): Promise<boolean> {
    if (!run) return Promise.resolve(false);
    if (!run.shown) present();
    showRetry(true, 'Cannot reach the internet');
    return new Promise((resolve) => retryWaiters.push(() => resolve(true)));
  },
};

// the button on the cover
const retryButton = el('.loading-retry') as HTMLButtonElement | null;
retryButton?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  if (retryButton.dataset.reload) {
    location.reload();
    return;
  }
  stuck = false;
  const w = retryWaiters;
  retryWaiters = [];
  for (const f of w) f();
  for (const f of flights) f.last = performance.now();
  showRetry(false);
});

