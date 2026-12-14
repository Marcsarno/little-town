// The star total she sees everywhere: the stars in the save plus the ones still waiting in the town
// (`places.town.pending`, banked into `save.stars` when she leaves the town for a place or home). After a
// reload at home those waiting stars still count, so the chip, the wardrobe and the decorations all agree
// with the town's own chip.
import { save } from '../core/save';

export function waitingStars(): number {
  const p = save.places.town?.pending;
  return typeof p === 'number' && p > 0 ? Math.floor(p) : 0;
}

export const totalStars = () => save.stars + waitingStars();
