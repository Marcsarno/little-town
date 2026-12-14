// The wardrobe's catalogue and rules (docs/WARDROBE.md): three tabs of choices, each available once
// her star total reaches its number (stars are never spent), what she wears now, and what is new
// since she last opened the wardrobe. The view is src/game/wardrobe-ui.ts; wearing is src/game/look.ts.
import { save, writeSave } from '../core/save';
import { totalStars } from './stars';
import { OUTFITS, wardrobeKit, type Look } from './look';

export type Tab = 'outfit' | 'head' | 'extra';
export const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'outfit', icon: '👗', label: 'Outfit colours' },
  { id: 'head', icon: '🎀', label: 'On her head' },
  { id: 'extra', icon: '🎒', label: 'Extras' },
];

export interface Choice { id: string; tab: Tab; stars: number; label: string; icon: string }

const NONE = (tab: Tab): Choice => ({ id: 'none', tab, stars: 0, label: 'Just me', icon: '👧' });

/** Every choice of every tab, in the order they are shown (unlock order within a tab). */
export async function catalogue(): Promise<Choice[]> {
  const kit = await wardrobeKit();
  const out: Choice[] = OUTFITS.map((o) => ({ id: o.id, tab: 'outfit' as Tab, stars: o.stars, label: o.label, icon: '' }));
  for (const tab of ['head', 'extra'] as const) {
    out.push(NONE(tab));
    const items = (kit?.items ?? []).filter((i) => i.tab === tab).sort((a, b) => a.stars - b.stars);
    for (const i of items) out.push({ id: i.id, tab, stars: i.stars, label: i.label, icon: i.icon });
  }
  return out;
}

export const isOpen = (c: { stars: number }, stars = totalStars()) => stars >= c.stars;

/** The id worn on a tab now. */
export const wornOn = (tab: Tab) => (tab === 'outfit' ? save.look.outfit : tab === 'head' ? save.look.head : save.look.extra);

/** Wear a choice (saved at once). Returns the new look, or null if it is still locked. */
export function choose(c: Choice): Look | null {
  if (!isOpen(c)) return null;
  if (c.tab === 'outfit') save.look.outfit = c.id;
  else if (c.tab === 'head') save.look.head = c.id;
  else save.look.extra = c.id;
  writeSave();
  return { outfit: save.look.outfit, head: save.look.head, extra: save.look.extra };
}

/** Choices that opened since the last visit (stars above the total she had then). */
export const newSince = (list: Choice[], seen: number, stars = totalStars()) => list.filter((c) => c.stars > seen && c.stars <= stars).map((c) => c.id + '@' + c.tab);

/** Remember the star total at this visit: what is open now is no longer new next time. */
export function markSeen() {
  save.look.seen = totalStars();
  writeSave();
}
