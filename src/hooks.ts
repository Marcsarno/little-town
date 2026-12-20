// window.__lt: test hooks for the headless tools (tools/test.mjs, tools/shot.mjs).
// Not a settings menu: nothing here is reachable by touch.
import type { Input } from './core/input';
import { modelStatus } from './core/models';
import type { Stage } from './core/stage';
import type { FamilyId } from './game/family-data';
import { HomeScene } from './game/home-scene';
import type { SceneManager } from './game/scene-manager';
import type { HomeDoor, Router } from './game/router';
import { freshQuests, save, writeSave, type QuestSave } from './core/save';
import { quests } from './game/quests/manager';
import { dressedLast, lookOf, savedLook, shownOf, wearLook } from './game/look';
import type { PlaceResult } from './places/registry';
import type { Hud } from './ui/hud';
import { assist } from './game/quests/guide';
import { params } from './core/params';

interface Deps {
  ready: Promise<void>;
  router: Router;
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
    /**
     * Stop (true) or restart (false) the requestAnimationFrame loop. A game driven by the hooks has Baxter's guide
     * and tutorial off (they would move Baxter under every older check) unless the URL has ?assist=1 or
     * `assist(true)` is called (docs/INTERACTION.md).
     */
    setManual(on: boolean) {
      if (on && params.raw.get('assist') !== '1') assist.on = false;
      d.setManual(on);
    },
    /** Baxter's guide and tutorial on or off (the game has them on). */
    assist(on: boolean) {
      assist.on = on;
      return assist.on;
    },
    /** The one action button: the thing it offers (key), and the candidates' look. */
    action() {
      const s = d.manager.current;
      return { id: d.hud.currentAction, label: d.hud.currentLabel, key: s instanceof HomeScene ? s.snapshot().actionKey : null, box: d.hud.boxes().action ?? null };
    },
    /** The shimmer at home: every sparkling thing (id, kind, on, fade, where). */
    shimmer: () => home().shimmer.describe(),
    /** Baxter the guide: mode, target, door, paw prints, the badge over his head. */
    guide: () => home().guide.describe(),
    /** Baxter's tutorial: step, done, his line, the Skip button's box. `tutorial('start' | 'skip')` drives it. */
    tutorial(what?: 'start' | 'skip') {
      const h = home();
      if (what === 'start') h.tutorial.start();
      if (what === 'skip') h.tutorial.skip();
      return h.tutorial.describe();
    },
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
    /**
     * The portrait screen (docs/PORTRAIT.md): column size, its place in the window (client px), the
     * safe-area insets, and the zones in column px. Add `column.x/y` to turn column px into client px.
     */
    layout() {
      const s = d.stage;
      return {
        width: s.width,
        height: s.height,
        column: { x: s.left, y: s.top, w: s.width, h: s.height },
        safe: { ...s.safe },
        topBand: s.topBand(),
        playRect: s.playRect(),
        thumbZone: s.thumbZone(),
        hud: d.hud.boxes(),
        stick: d.input.stickAt,
      };
    },
    /** Arianna's on-screen box in column px ({x, y, w, h}, her height `tall`, her middle `midY}). */
    playerBox: () => home().playerBox(),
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
    /** Look straight down on [x0, z0, x1, z1] (null: back to the game camera). */
    topView(rect: [number, number, number, number] | null) {
      const h = home();
      h.topRect = rect;
      if (rect) h.placeTopCamera();
      d.draw();
    },
    /** Share of Arianna the camera can see (0..1; walls and furniture in the way lower it). */
    visibility: () => home().visibleShare(),
    /** Where she is: 'home' or a place id, where she came from, the door she went out by. */
    where: () => ({ at: d.router.state.at, from: d.router.state.from, door: d.router.state.door, left: d.router.state.left.length }),
    /** Go out by a house door ('front' or 'garage_door'), as the button does; pickCar opens the car picker. */
    goOut: (door: HomeDoor, pickCar = false) => home().goOut(door, pickCar),
    /** End the open place as if it called leave({ stars, next }). */
    leavePlace: (result: PlaceResult) => d.router.leaveCurrent(result),
    /** Every station: spot, room, today's state, whether it is one of today's jobs, provisional / missing parts. */
    stations: () => home().stations.describe(),
    /** Put Arianna next to a station and start it (she walks the last bit); false if it cannot start. */
    startStation(id: string) {
      const h = home();
      const st = h.stations.get(id);
      if (!st || h.stations.busy) return false;
      h.teleport(st.entry.pos[0] - st.forward.x * 0.3, st.entry.pos[1] - st.forward.z * 0.3);
      void h.stations.start(id, h.quest?.stationQuest(id) ?? {});   // a quest's cook step bakes its own thing
      return true;
    },
    /** Complete the current step as if the right gesture was made; returns the step state or null. */
    stationStep() {
      const h = home();
      const ok = h.stations.complete();
      return ok ? h.stations.snapshot().active : null;
    },
    /** Where the current step wants a touch (game px), the gesture and the swipe direction. */
    stationTarget: () => home().stations.targetOnScreen(),
    /** A world point on screen (game px), for tests that drag from one thing to another. */
    stationScreen: (x: number, y: number, z: number) => home().stations.screenAt(x, y, z),
    /** The task hint (src/game/hint.ts): ring, ghost hand, caption, count, meter, answers given. */
    hint: () => home().stations.hint.describe(),
    /**
     * The big button in a task (docs/INTERACTION.md "The big button does the step"): its look now ({icon, label,
     * kind: 'step' | 'hold' | 'wait'} or null) and what its finger is doing.
     */
    stepButton: () => ({ look: home().stations.stepAction(), ghost: home().stations.ghostState(), label: d.hud.currentLabel, kind: d.hud.currentKind, id: d.hud.currentAction }),
    /** Hold (true) or let go of (false) a task step's big button, as a finger would. */
    holdButton: (on: boolean) => d.hud.hold(on),
    /** Baxter's help card (open, tip, last button, text, box) and his touch box on screen (stage px). */
    help: () => ({ ...home().help.describe(), baxter: home().baxterBox() }),
    /** Today's little jobs. */
    jobs: () => home().stations.snapshot(),
    /** The family at home: each person's id, room, place, state, clip, whether loaded, on-screen box and bubble. */
    family: (box = true) => home().family?.describe(box) ?? [],
    /** Do the together-action (Hug, High five, Play) with one of them now; false if it cannot start. */
    familyDo: (id: string) => home().family?.act(id as FamilyId, true) ?? false,
    /** Set her star total (saved); the home's counters and "New!" marks follow. */
    setStars(n: number) {
      save.stars = n;
      writeSave();
      const s = d.manager.current;
      if (s instanceof HomeScene) {
        s.refreshHud();
        void s.views.refreshMarkers();
      }
      return save.stars;
    },
    /** The wardrobe and easel views: phase, open view, spots, her look, buttons on screen (column px). */
    views: () => home().views.describe(),
    /** Open the dress-up ('wardrobe') or decorate view as the button does (she walks there first). */
    openView: (id: 'wardrobe' | 'decorate') => home().views.open(id),
    /** Her room's decorations: slot -> choice, shown / hidden / tinted state. */
    decor: () => home().decor?.describe() ?? null,
    /** Save a look ({ outfit, head, extra } ids) and dress the Arianna on screen in it. */
    async wear(look: { outfit?: string; head?: string; extra?: string }) {
      Object.assign(save.look, look);
      writeSave();
      const a = dressedLast();
      if (a) await wearLook(a, savedLook());
      return a ? lookOf(a) : null;
    },
    /** What the Arianna on screen wears (any place) and which accessories show now. */
    wearing() {
      const a = dressedLast();
      return a ? { look: lookOf(a), shown: shownOf(a), clip: a.current, saved: { ...save.look } } : null;
    },
    /**
     * The quests (docs/QUESTS_CODE.md): the save slice, what the "!" offers, the step log, and at home the strip,
     * "!", speech bubble, arrow / edge pointer, hidden things, crumbs, card and keepsake shelf (column px).
     */
    quests() {
      const s = d.manager.current;
      const at = quests.attached as unknown as { describe?: () => unknown } | null;
      return { ...quests.describe(), home: s instanceof HomeScene ? s.quest?.describe() ?? null : null, place: !(s instanceof HomeScene) && at?.describe ? at.describe() : null };
    },
    /** Move the speech on to the next line (as a tap does); false if no line is waiting for a tap. */
    questNext: () => home().quest?.next() ?? false,
    /** "Play again" / "Start this quest over" as the jobs card's buttons do; false if it cannot now. */
    questAgain: (id: string, what: 'again' | 'restart' = 'again') => home().questAgain(id, what),
    /** The title's Start over card: open, the hold ring (0..1). */
    resetCard: () => d.hud.resetState(),
    /** Replace the quests part of the save (tests: start mid-way, or as an old save without it). */
    setQuests(slice: Partial<QuestSave> | null) {
      if (slice === null) {
        save.quests = freshQuests();
      } else Object.assign(save.quests, slice);
      writeSave();
      return quests.describe();
    },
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
