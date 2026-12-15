// Quest adapters for the scenes that are not the home: the town and each place. QuietScene runs nothing (a
// quest whose step is somewhere else waits); the town shows the strip and sets its where-to guide; a place with
// quest steps registers its own adapter (the squishy shop: src/places/squishy_shop/quest.ts). Still to come:
//   - town: runStep for 'place' (set the where-to guide), 'collect' (things to drive over), 'lead'
//     (followers behind the car); wayTo(where) sets the town's own where-to guide to that place.
//   - a place (shoe_store, squishy_shop, school, dojo, tennis...): runStep for its own part of a quest.
// Register a fuller adapter with registerQuestScene(id, factory); main.ts attaches it when the scene is
// entered (the home makes its own, src/game/quests/home.ts).
import type { Stage } from '../../core/stage';
import type { GameScene } from '../scene-manager';
import { QuestUi } from './ui';
import type { Line } from './text';
import type { QuestDef, QuestScene, Reward } from './types';

export type QuestSceneFactory = (scene: GameScene) => QuestScene;

const factories = new Map<string, QuestSceneFactory>();

/** A place (or the town) offers its own quest adapter. */
export function registerQuestScene(where: string, make: QuestSceneFactory) {
  factories.set(where, make);
}

/** The adapter for a scene that is not the home: a registered one, else the minimal one. */
export function questSceneFor(scene: GameScene): QuestScene {
  const make = factories.get(scene.id);
  return make ? make(scene) : new QuietScene(scene.id);
}

/**
 * Runs nothing and shows nothing: the active quest stays as it is (in the save) until she is back where its
 * step happens. A later builder replaces this per place with a real adapter.
 */
export class QuietScene implements QuestScene {
  constructor(readonly where: string) {}
  runStep(_def: QuestDef, _index: number): Promise<void> | null {
    return null;
  }
  wayTo(_where: string | null) {}
  offer(_def: QuestDef | null): Promise<void> | null {
    return null;
  }
  talk(_lines: Line[]) {
    return Promise.resolve();
  }
  reward(_def: QuestDef, _r: Reward) {
    return Promise.resolve();
  }
  strip(_text: string | null, _icon?: string) {}
  update(_dt: number) {}
  dispose() {}
}

// the town: registered here as the minimal adapter so later builders only fill in TownQuests
registerQuestScene('town', (scene) => new TownQuests(scene));

/**
 * The town's adapter: the strip under the top band ("Drive to the squishy shop", "Go home") and the way there,
 * which is the town's own where-to guide (the arrows on the road) set to that place. No town steps yet (a later
 * builder adds 'place', 'collect' and 'lead'). It reads the town scene's stage and where-to sheet without
 * changing the town's code (both are private there, so they are looked up by name here).
 */
export class TownQuests extends QuietScene {
  private ui: QuestUi | null = null;
  private town: { ctx?: { stage?: Stage }; ui?: { selected: string | null; toggleWhere(id: string | null): void } };
  /** Where the guide was set to by the quest (tests). */
  guideTo: string | null = null;

  constructor(readonly scene: GameScene) {
    super('town');
    this.town = scene as unknown as TownQuests['town'];
    const stage = this.town.ctx?.stage;
    if (stage) this.ui = new QuestUi(stage);
  }

  strip(text: string | null, icon = '') {
    this.ui?.setStrip(text, icon);
  }

  wayTo(where: string | null) {
    const ui = this.town.ui;
    if (!ui || !where || where === 'town') return;
    this.guideTo = where;
    if (ui.selected !== where) ui.toggleWhere(where);
  }

  describe() {
    const ui = this.ui, st = this.town.ctx?.stage;
    let stripBox = null;
    if (ui && st && !ui.strip.hidden) {
      const r = ui.strip.getBoundingClientRect(), c = st.container.getBoundingClientRect();
      stripBox = { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
    }
    return { where: 'town', strip: ui?.stripText ?? null, stripBox, guide: this.town.ui?.selected ?? null, guideTo: this.guideTo };
  }

  dispose() {
    this.ui?.dispose();
    this.ui = null;
  }
}
