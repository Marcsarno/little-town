// Boot: stage, input, HUD, the scene manager and the frame loop. Game logic always advances in
// steps of at most 50 ms, so a slow frame never makes anyone walk through a wall.
import { audio } from './core/audio';
import { Input } from './core/input';
import { params } from './core/params';
import { Stage } from './core/stage';
import { clock } from './core/tween';
import { save, writeSave } from './core/save';
import { HomeScene, type SceneContext } from './game/home-scene';
import type { GameScene } from './game/scene-manager';
import { loadPlace, placeIds, type PlaceContext } from './places/registry';
import { SceneManager } from './game/scene-manager';
import { installHooks } from './hooks';
import { Hud } from './ui/hud';

const MAX_STEP = 0.05;

const container = document.getElementById('game')!;
const stage = new Stage(container);
const input = new Input(stage);
const hud = new Hud(container);
const manager = new SceneManager((k) => hud.setFade(k));
const ctx: SceneContext = { stage, input, hud, switchTo: (next) => manager.go(next) };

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

/** ?place=<id>: open one place on its own. Leaving it banks its stars and opens it again. */
async function firstScene(): Promise<GameScene> {
  if (!params.place) return new HomeScene(ctx);
  const def = await loadPlace(params.place);
  if (!def) throw new Error(`no place "${params.place}" (there are: ${placeIds().join(', ') || 'none yet'})`);
  container.dataset.place = def.id;
  const open = (): GameScene => {
    let left = false;
    const pctx: PlaceContext = {
      ...ctx,
      opts: {},
      leave: (result) => {
        if (left) return;
        left = true;
        save.stars += Math.max(0, Math.floor(result.stars || 0));
        writeSave();
        (window as unknown as { __placeLeft?: unknown[] }).__placeLeft = [
          ...((window as unknown as { __placeLeft?: unknown[] }).__placeLeft ?? []), result];
        void manager.go(open());
      },
    };
    return def.create(pctx);
  };
  return open();
}

const ready = firstScene().then((s) => manager.go(s)).then(() => {
  hud.ready();
  draw();
});
ready.catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;inset:0;margin:0;padding:16px;background:#fff4e0;color:#4a2f3c;z-index:99;white-space:pre-wrap">Little Town could not start: ${String(e?.message ?? e)}</pre>`);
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
