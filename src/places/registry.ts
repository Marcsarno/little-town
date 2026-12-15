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

/**
 * The places the home and the day card offer, with their names, known without loading any place code (each
 * place is its own chunk: ~460 KB of script that the first frame does not need). Keep in step with each
 * place's `title`; loadPlace warns if they differ. A place that is not listed here (the clips viewer, which
 * only exists on ?place=clips) is never offered; it can still be opened by id.
 */
export const PLACE_TITLES: Readonly<Record<string, string>> = {
  dojo: 'Jiu-Jitsu Gym',
  school: 'School',
  shoe_store: 'Shoe Store',
  squishy_shop: 'Squishy Shop',
  tennis: 'Tennis Club',
  town: 'Town',
};

/** The listed places that exist as folders, sorted by id (what `available` was, without loading them). */
export const listedPlaces = () => placeIds().filter((id) => id in PLACE_TITLES).map((id) => ({ id, title: PLACE_TITLES[id] }));

export async function loadPlace(id: string): Promise<PlaceDef | null> {
  const m = mods[`./${id}/index.ts`];
  const def = m ? (await m()).default : null;
  if (def && PLACE_TITLES[id] && def.title !== PLACE_TITLES[id]) console.warn(`[places] ${id}: title "${def.title}" differs from PLACE_TITLES "${PLACE_TITLES[id]}"`);
  return def;
}

/** Fetch the other places' code in the background (after the first playable frame), one at a time, so entering one is quick. */
export async function prefetchPlaces(stop: () => boolean = () => false) {
  // the town first (every outing goes through it), then the rest; the clips viewer is not offered, so not fetched
  const ids = listedPlaces().map((p) => p.id).sort((a, b) => Number(b === 'town') - Number(a === 'town'));
  for (const id of ids) {
    if (stop()) return;
    try {
      await loadPlace(id);
    } catch { /* offline: entering the place tries again */ }
    await new Promise((r) => setTimeout(r, 400));
  }
}
