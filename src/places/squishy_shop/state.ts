// The shop's slice of the save (placeSave('squishy_shop')) and the one place where bubbles are spent.
// Bubbles are `save.squishies`: the squishy bubbles she picks up around the house and town. The
// home scene awards them; the shop only ever spends them, through spendBubbles() below.
import { placeSave, save, writeSave } from '../../core/save';
import { stockForDay, type FairState, type Item } from './fair';

export interface ShopSlice extends FairState {
  [k: string]: unknown;
  /** The day the free machine go was used (0 = never). */
  freeDay: number;
  /** Today's shelf: the day it was made for, the three ids, the ones bought today. */
  stock: { day: number; ids: string[]; sold: string[] };
  /** Families whose ribbon has been celebrated, and the trophy. */
  ribbons: string[];
  trophy: boolean;
}

const fresh = (): ShopSlice => ({
  owned: {}, tokens: 0, goesSinceNew: 0, goesSinceRare: 0, goes: 0, freeDay: 0,
  stock: { day: 0, ids: [], sold: [] }, ribbons: [], trophy: false,
});

const int = (v: unknown, min = 0) => (Number.isInteger(v) && (v as number) >= min ? (v as number) : null);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

/** The slice, checked (broken values fall back to fresh ones; unknown squishy ids are kept). */
export function shopSave(): ShopSlice {
  const s = placeSave<ShopSlice>('squishy_shop', fresh());
  const f = fresh();
  const owned: Record<string, number> = {};
  if (s.owned && typeof s.owned === 'object' && !Array.isArray(s.owned))
    for (const [k, v] of Object.entries(s.owned)) { const n = int(v, 1); if (n) owned[k] = n; }
  s.owned = owned;
  s.tokens = int(s.tokens) ?? f.tokens;
  s.goesSinceNew = Math.min(2, int(s.goesSinceNew) ?? 0);
  s.goesSinceRare = int(s.goesSinceRare) ?? 0;
  s.goes = int(s.goes) ?? 0;
  s.freeDay = int(s.freeDay) ?? 0;
  const st = s.stock as Partial<ShopSlice['stock']> | undefined;
  s.stock = st && typeof st === 'object' ? { day: int(st.day) ?? 0, ids: strs(st.ids), sold: strs(st.sold) } : f.stock;
  s.ribbons = strs(s.ribbons);
  s.trophy = s.trophy === true;
  return s;
}

/** Make sure the shelf holds today's three (made once per day, seeded by the day). */
export function ensureStock(s: ShopSlice, items: Item[]) {
  const known = new Set(items.map((i) => i.id));
  if (s.stock.day !== save.day || s.stock.ids.some((id) => !known.has(id)) || !s.stock.ids.length) {
    s.stock = { day: save.day, ids: stockForDay(items, s, save.day), sold: [] };
    writeSave();
  }
  return s.stock;
}

export const freeGoToday = (s: ShopSlice) => s.freeDay !== save.day;

/** Bubbles she has to spend. */
export const bubbles = () => save.squishies;

/** Spend bubbles; false (and nothing spent) if she does not have enough. Never goes below zero. */
export function spendBubbles(n: number): boolean {
  n = Math.max(0, Math.floor(n));
  if (save.squishies < n) return false;
  save.squishies -= n;
  writeSave();
  return true;
}
