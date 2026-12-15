// Quest adapters for the scenes that are not the home: the town and each place. QuietScene runs nothing (a
// quest whose step is somewhere else waits). A scene with quest steps registers its own adapter, mostly on top
// of AwayQuests (away.ts): the town (src/places/town/quest.ts: givers by the road, the duck parade, ball
// pickups, the way to a place), the shoe store (src/places/shoe_store/quest.ts), the tennis club
// (src/places/tennis/quest.ts) and the squishy shop (src/places/squishy_shop/quest.ts).
// Register with registerQuestScene(id, factory); main.ts attaches it when the scene is entered (the home makes
// its own, src/game/quests/home.ts).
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
