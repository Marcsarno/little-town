// window.__lt: test hooks for the headless tools (tools/test.mjs, tools/shot.mjs).
// Not a settings menu: nothing here is reachable by touch.
import type { Input } from './core/input';
import { modelStatus } from './core/models';
import type { Stage } from './core/stage';
import { HomeScene } from './game/home-scene';
import type { SceneManager } from './game/scene-manager';
import type { Hud } from './ui/hud';

interface Deps {
  ready: Promise<void>;
  stage: Stage;
  input: Input;
  hud: Hud;
  manager: SceneManager;
  step: (dt: number) => void;
  draw: () => void;
  setManual: (on: boolean) => void;
}

export function installHooks(d: Deps) {
  const home = () => {
    const s = d.manager.current;
    if (!(s instanceof HomeScene)) throw new Error('not in the home scene');
    return s;
  };
  const api = {
    ready: d.ready,
    /** Stop (true) or restart (false) the requestAnimationFrame loop. */
    setManual: d.setManual,
    /** Advance the game by dt seconds and (by default) render one frame. */
    tick(dt: number, draw = true) {
      d.step(dt);
      if (draw) d.draw();
    },
    /** JSON-safe snapshot of the game. */
    state() {
      return {
        ...(d.manager.current?.snapshot() ?? {}),
        title: d.hud.titleOpen,
        switching: d.manager.busy,
        rotated: d.stage.rotated,
        size: { w: d.stage.width, h: d.stage.height, ratio: d.stage.ratio },
        models: { ...modelStatus },
      };
    },
    /** Move Arianna (to the nearest free spot); returns where she is. */
    teleport: (x: number, z: number) => home().teleport(x, z),
    /** Hold the joystick at (x, y), each -1..1, y up = north; stick(0, 0) lets go. */
    stick(x: number, y: number) {
      d.input.simulated = x || y ? { x, y } : null;
    },
    /** Press a HUD button by id ('play', 'found', 'goodnight'); false if it is not showing. */
    press: (id: string) => d.hud.press(id),
    /** The current GameScene object. */
    get scene() {
      return d.manager.current;
    },
    get renderer() {
      return d.stage.renderer;
    },
    /** The house sidecar in use (house.json or the grey-box one). */
    house: () => home().data,
    /** Measured heights of the characters (bounding box, current pose). */
    heights() {
      const h = home();
      return {
        arianna: h.player.actor.measureHeight(),
        baxter: h.baxter.actor.measureHeight(),
        gumdrop: h.elf.measureHeight(),
      };
    },
  };
  (window as unknown as { __lt: typeof api }).__lt = api;
}
