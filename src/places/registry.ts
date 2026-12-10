// Places (boss-owned file). A place is anything she can visit outside the home scene: the town,
// school, the jiu-jitsu gym, the tennis club, the squishy shop... Each one lives in its own folder
// src/places/<id>/ and default-exports a PlaceDef from src/places/<id>/index.ts. Nothing else has
// to be edited to add one: this file finds them by folder.
//   Play one on its own:  ?place=<id>   (add &nosave=1 in tests)
import type { SceneContext } from '../game/home-scene';
import type { GameScene } from '../game/scene-manager';

/** What a visit earned. `stars` are added to the save by the caller, not by the place. */
export interface PlaceResult {
  stars: number;
  /** Where she wants to go next, if the place has an exit to somewhere (e.g. 'home', 'town'). */
  next?: string;
}

export interface PlaceContext extends SceneContext {
  /** End the visit. The place must stop taking input after calling this. */
  leave(result: PlaceResult): void;
  /** Free-form options from whoever opened the place (the town passes the door she came through). */
  opts: Record<string, unknown>;
}

export interface PlaceDef {
  id: string;
  /** Short name for buttons and signs, e.g. "School". */
  title: string;
  create(ctx: PlaceContext): GameScene;
}

const mods = import.meta.glob<{ default: PlaceDef }>('./*/index.ts');

export const placeIds = () => Object.keys(mods).map((p) => p.split('/')[1]).sort();

export async function loadPlace(id: string): Promise<PlaceDef | null> {
  const m = mods[`./${id}/index.ts`];
  return m ? (await m()).default : null;
}
