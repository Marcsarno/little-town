// Where she is: the home or one of the places (src/places/<id>). Opens places, banks what a visit
// earned, and follows `leave({ stars, next })`: 'home' brings her home at the door she went out
// by, another place id opens that place (if it exists, else the town), and no `next` goes back to
// where she came from. `?place=<id>` (a place on its own, for the place helpers' tests) uses the
// same code; there leaving banks the stars and opens the place again.
import { params } from '../core/params';
import { save, writeSave } from '../core/save';
import { listedPlaces, loadPlace, placeIds, type PlaceContext, type PlaceDef, type PlaceResult } from '../places/registry';
import type { GameScene } from './scene-manager';
import { HomeScene, type SceneContext } from './home-scene';

export type HomeDoor = 'front' | 'garage_door';

/** Emoji pictures for places (buttons, the day card). */
export const PLACE_ICON: Record<string, string> = {
  town: '🚗', school: '🏫', dojo: '🥋', tennis: '🎾', squishy_shop: '🧸', park: '🌳', home: '🏠',
};

export interface RouterState {
  at: string;              // 'home' or a place id
  from: string | null;     // where she came from into the current place
  door: HomeDoor;          // the door she left the house by
  left: PlaceResult[];     // every leave() result so far (also on window.__placeLeft)
}

export class Router {
  readonly state: RouterState = { at: 'home', from: null, door: 'front', left: [] };
  private current: PlaceContext | null = null;
  private defs = new Map<string, PlaceDef | null>();
  /** Places whose code is being fetched because she is going there (the switch has not started yet). */
  pending = 0;
  /** Told when that starts (`on`) and ends (`ok` false: the place could not be loaded, nothing will switch). */
  onPending: (on: boolean, id: string, ok: boolean) => void = () => {};

  constructor(private ctx: SceneContext, private container: HTMLElement) {}

  /**
   * The places she can be offered (ids and names, sorted), without loading any place code: that happens
   * when one is entered (and quietly after the first frame, see main.ts). Nothing here can tell that a
   * place's code is broken; opening such a place falls back to the town or home (`after`, `goOut`).
   */
  available(): { id: string; title: string }[] {
    return listedPlaces();
  }

  /** `def`, for a place she is going to: a first-time fetch of its code counts as part of the switch (loading cover, `pending`). */
  private async defForVisit(id: string): Promise<PlaceDef | null> {
    if (this.defs.has(id)) return this.def(id);
    this.pending++;
    this.onPending(true, id, true);
    let d: PlaceDef | null = null;
    try {
      d = await this.def(id);
    } finally {
      this.pending--;
      this.onPending(false, id, !!d);
    }
    return d;
  }

  async def(id: string): Promise<PlaceDef | null> {
    if (!this.defs.has(id)) {
      let d: PlaceDef | null = null;
      try {
        d = await loadPlace(id);
      } catch (e) {
        console.warn(`place "${id}" could not be loaded`, e);
      }
      this.defs.set(id, d && typeof d.create === 'function' ? d : null);
    }
    return this.defs.get(id) ?? null;
  }

  /** The first scene: the home, or the ?place= place on its own. */
  async first(): Promise<GameScene> {
    if (!params.place) return this.homeScene(null);
    const def = await this.def(params.place);
    if (!def) throw new Error(`no place "${params.place}" (there are: ${placeIds().join(', ') || 'none yet'})`);
    return this.placeScene(def, {}, null);
  }

  /** Go out of the house by a door: the town (if there is one). */
  async goOut(door: HomeDoor, opts: Record<string, unknown> = {}) {
    const def = await this.defForVisit('town');
    if (!def) return false;
    this.state.door = door;
    await this.ctx.switchTo(this.placeScene(def, { from: 'home', door, ...(door === 'garage_door' ? { drive: true } : {}), ...opts }, 'home'));
    return true;
  }

  /** Open a place by id (false if it does not exist). */
  async open(id: string, from: string | null, opts: Record<string, unknown> = {}) {
    if (id === 'home') {
      await this.ctx.switchTo(this.homeScene(this.state.door));
      return true;
    }
    const def = await this.defForVisit(id);
    if (!def) return false;
    await this.ctx.switchTo(this.placeScene(def, { from, ...opts }, from));
    return true;
  }

  /** End the current place as if it called leave() (test hook). */
  leaveCurrent(result: PlaceResult) {
    if (!this.current) return false;
    this.current.leave(result);
    return true;
  }

  private homeScene(door: HomeDoor | null): GameScene {
    delete this.container.dataset.place;
    this.state.at = 'home';
    this.state.from = null;
    this.current = null;
    return new HomeScene(this.ctx, { router: this, arriveAt: door });
  }

  private placeScene(def: PlaceDef, opts: Record<string, unknown>, from: string | null): GameScene {
    this.container.dataset.place = def.id;
    this.state.at = def.id;
    this.state.from = from;
    if (!save.visitedToday.includes(def.id)) save.visitedToday.push(def.id);
    writeSave();
    let done = false;
    const pctx: PlaceContext = {
      ...this.ctx,
      opts,
      leave: (result) => {
        if (done) return;
        done = true;
        save.stars += Math.max(0, Math.floor(result?.stars || 0));
        writeSave();
        this.state.left.push(result);
        const w = window as unknown as { __placeLeft?: unknown[] };
        w.__placeLeft = [...(w.__placeLeft ?? []), result];
        void this.after(def, result, from, opts);
      },
    };
    this.current = pctx;
    return def.create(pctx);
  }

  private async after(def: PlaceDef, result: PlaceResult, from: string | null, opts: Record<string, unknown>) {
    if (params.place && this.state.at === params.place && !from) {
      // a place on its own: open it again
      await this.ctx.switchTo(this.placeScene(def, opts, null));
      return;
    }
    const next = result?.next ?? from ?? 'home';
    if (next === 'home') {
      save.outingDoneToday = true;
      writeSave();
      await this.ctx.switchTo(this.homeScene(this.state.door));
      return;
    }
    if (await this.open(next, def.id)) return;
    if (next !== 'town' && (await this.open('town', def.id))) return;
    await this.ctx.switchTo(this.homeScene(this.state.door));
  }
}
