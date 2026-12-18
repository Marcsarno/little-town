// Boot: stage, input, HUD, the scene manager and the frame loop. Game logic always advances in
// steps of at most 50 ms, so a slow frame never makes anyone walk through a wall.
import { audio } from './core/audio';
import { Input } from './core/input';
import { loading } from './core/loading';
import { forgetUnused } from './core/models';
import { params } from './core/params';
import { save } from './core/save';
import { collect, releaseScene, type Resources } from './core/release';
import { Stage } from './core/stage';
import { clock } from './core/tween';
import type { SceneContext } from './game/home-scene';
import { Router } from './game/router';
import { prefetchPlaces } from './places/registry';
import { SceneManager, type GameScene } from './game/scene-manager';
import { installHooks } from './hooks';
import { Hud } from './ui/hud';
import { questSceneFor } from './game/quests/adapters';
import { quests } from './game/quests/manager';
import { Ipad } from './game/ipad/ipad';

const MAX_STEP = 0.05;

const container = document.getElementById('game')!;
const stage = new Stage(container);
const input = new Input(stage);
const hud = new Hud(container);
// a finger that slides off the action button walks (docs/INTERACTION.md)
hud.toStick = (id, x, y) => input.adopt(id, x, y);
/** While the loading cover hid the switch, the scene fades in from the cover, not from black (see `coverOffWhenEntered`). */
let fadeUnderCover = false;
const manager = new SceneManager((k) => hud.setFade(fadeUnderCover ? 0 : k));
/**
 * The loading cover goes the moment the scene is playable: right when the manager enters it, not after its
 * fade-in (which is game time and can take seconds on a slow phone, with the car picker or a place's buttons
 * already there and tappable behind the cover). The scene's own fade is skipped when the cover covered the switch.
 */
function coverOffWhenEntered(scene: GameScene) {
  const enter = scene.enter.bind(scene);
  scene.enter = () => {
    enter();
    questsIn(scene);
    fadeUnderCover = loading.covering;
    if (fadeUnderCover) hud.setFade(0);
    void loading.finish();
  };
}
/** The town and the places run the active quest through their adapter (the home attaches its own). */
function questsIn(scene: GameScene) {
  if (scene.id === 'home') return;
  const sc = questSceneFor(scene);
  quests.attach(sc);
  const exit = scene.exit.bind(scene);
  scene.exit = () => { quests.detach(sc); exit(); };
}
/**
 * She has left a place (its own dispose() ran): give back what it put on the graphics card, and forget the
 * models that only it used. The home stays as it is (she is back there all the time); what the new scene
 * uses is never touched. `window.__released` says what went, for the tests.
 */
function leftPlace(old: GameScene, held: Resources, next: GameScene) {
  const keep = releaseScene(held, next.scene);
  const models = forgetUnused(keep, next.id === 'home');
  const w = window as unknown as { __released?: unknown[] };
  (w.__released ??= []).push({ from: old.id, to: next.id, models });
}
/** Every scene switch (entering a place, coming home) goes through the loading cover: it shows if loading takes a moment. */
async function switchTo(next: Parameters<SceneManager['go']>[0]) {
  if (manager.busy) return;   // the manager ignores a second switch while one is running
  loading.begin('place', next.id);
  const old = manager.current;
  coverOffWhenEntered(next);
  // what the place held, collected just before its own dispose() (which takes actors out of the scene)
  let held: Resources | null = null;
  if (old && old.id !== 'home') {
    const dispose = old.dispose.bind(old);
    old.dispose = () => { held = collect(old.scene); dispose(); };
  }
  try {
    await manager.go(next);
    fadeUnderCover = false;
    if (old && held && old !== next && manager.current === next) leftPlace(old, held, next);
  } catch (e) {
    fadeUnderCover = false;
    loading.fail(String((e as Error)?.message ?? e));
    throw e;
  }
  void loading.finish();
}
const ctx: SceneContext = { stage, input, hud, switchTo };
/** Arianna's iPad, the game's menu (docs/IPAD.md): while it is out the game is held (no scene step, no timers). */
const ipad = new Ipad({ stage, hud, container, scene: () => manager.current, switching: () => manager.busy || router.pending > 0 });

hud.on('play', () => {
  audio.unlock();
  hud.hideTitle();
});

/** Advance the game by dt seconds (cut into steps of at most 50 ms). */
function step(dt: number) {
  let left = Math.max(0, dt);
  while (left > 1e-6) {
    const h = Math.min(left, MAX_STEP);
    if (!ipad.holding) {
      save.playT += h;   // game time played (a chore's "done for now" clock)
      clock.step(h);
      manager.update(h);
      hud.update(h);
    }
    ipad.update(h);
    left -= h;
  }
}

function draw() {
  const s = manager.current;
  if (s && !ipad.render()) stage.render(s.scene, s.camera);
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
// a place's code is fetched when she first goes there: the loading cover starts with that fetch
router.onPending = (on, id, ok) => {
  if (on) loading.begin('place', id);
  else if (!ok) void loading.finish();
};

// the first screen: the loading cover (index.html) is already up; it fades out when the scene is ready
loading.begin('start', params.place ?? 'home');
const ready = router.first().then((s) => { coverOffWhenEntered(s); return manager.go(s); }).then(() => {
  fadeUnderCover = false;
  hud.ready();
  draw();
  void loading.finish();
  // the places' code (about 0.5 MB) was not needed for the first frame: fetch it quietly now, one at a time
  window.setTimeout(() => void prefetchPlaces(), 1500);
  // the iPad's two models are not needed to play: fetched after the start is over
  window.setTimeout(() => void ipad.load(), 3500);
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
  // `switching` also covers the moment a place's code is being fetched, before the manager starts the switch
  manager: Object.create(manager, { busy: { get: () => manager.busy || router.pending > 0 } }),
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
(window as unknown as { __lt: Record<string, unknown> }).__lt.ipad = ipad.hooks();
