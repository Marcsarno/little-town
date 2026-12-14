// Quest adapters for the scenes that are not the home: the town and each place. These are the minimal
// versions (build-order step 1 of docs/QUESTS.md 7): they run no steps yet, so a quest whose step is in
// town or in a place waits, and its strip says where to go. Later builders fill them in:
//   - town: runStep for 'place' (set the where-to guide), 'collect' (things to drive over), 'lead'
//     (followers behind the car); wayTo(where) sets the town's own where-to guide to that place.
//   - a place (shoe_store, squishy_shop, school, dojo, tennis...): runStep for its own part of a quest.
// Register a fuller adapter with registerQuestScene(id, factory); main.ts attaches it when the scene is
// entered (the home makes its own, src/game/quests/home.ts).
import type { GameScene } from '../scene-manager';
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

/** The town's adapter (minimal for now: a later builder adds driving steps and the where-to guide). */
export class TownQuests extends QuietScene {
  constructor(readonly scene: GameScene) {
    super('town');
  }
}
