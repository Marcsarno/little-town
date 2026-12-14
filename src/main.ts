// Boot: stage, input, HUD, the scene manager and the frame loop. Game logic always advances in
// steps of at most 50 ms, so a slow frame never makes anyone walk through a wall.
import { audio } from './core/audio';
import { Input } from './core/input';
import { loading } from './core/loading';
import { params } from './core/params';
import { Stage } from './core/stage';
import { clock } from './core/tween';
import type { SceneContext } from './game/home-scene';
import { Router } from './game/router';
import { SceneManager } from './game/scene-manager';
import { installHooks } from './hooks';
import { Hud } from './ui/hud';

const MAX_STEP = 0.05;

const container = document.getElementById('game')!;
const stage = new Stage(container);
const input = new Input(stage);
const hud = new Hud(container);
const manager = new SceneManager((k) => hud.setFade(k));
/** Every scene switch (entering a place, coming home) goes through the loading cover: it shows if loading takes a moment. */
async function switchTo(next: Parameters<SceneManager['go']>[0]) {
  if (manager.busy) return;   // the manager ignores a second switch while one is running
  loading.begin('place', next.id);
  try {
    await manager.go(next);
  } catch (e) {
    loading.fail(String((e as Error)?.message ?? e));
    throw e;
  }
  void loading.finish();
}
const ctx: SceneContext = { stage, input, hud, switchTo };

hud.on('play', () => {
  audio.unlock();
  hud.hideTitle();
});

/** Advance the game by dt seconds (cut into steps of at most 50 ms). */
function step(dt: number) {
  let left = Math.max(0, dt);
  while (left > 1e-6) {
    const h = Math.min(left, MAX_STEP);
    clock.step(h);
    manager.update(h);
    hud.update(h);
    left -= h;
  }
}

function draw() {
  const s = manager.current;
  if (s) stage.render(s.scene, s.camera);
}

let manual = false;
let last = performance.now();
function frame(now: number) {
  if (manual) return;
  const raw = (now - last) / 1000;
  last = now;
  step(Math.min(raw, MAX_STEP));
  draw();
  stage.measure(raw);
  if (params.fps) hud.showFps(`${stage.fps.toFixed(0)} fps  x${stage.ratio.toFixed(2)}`);
  requestAnimationFrame(frame);
}

/** Home and the places: one router for the normal game and for ?place=<id> on its own. */
const router = new Router(ctx, container);

// the first screen: the loading cover (index.html) is already up; it fades out when the scene is ready
loading.begin('start', params.place ?? 'home');
const ready = router.first().then((s) => manager.go(s)).then(() => {
  hud.ready();
  draw();
  void loading.finish();
});
ready.catch((e) => {
  console.error(e);
  loading.fail(`Little Town could not start: ${String(e?.message ?? e)}`);
});
requestAnimationFrame(frame);

// keep audio alive: if the browser suspended it (app switch, screen lock), the next touch wakes it
for (const ev of ['pointerup', 'touchend']) window.addEventListener(ev, () => audio.resume(), { passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) audio.suspend();
  last = performance.now();
});

installHooks({
  ready,
  router,
  stage,
  input,
  hud,
  manager,
  step,
  draw,
  setManual: (on) => {
    const was = manual;
    manual = on;
    if (was && !on) {
      last = performance.now();
      requestAnimationFrame(frame);
    }
  },
});
