// Where things are on a given day. Seeded, so a day always looks the same (also after a reload).
// Gumdrop walks through every elf spot in a shuffled order before any spot comes round again.
import { seeded, shuffle } from '../core/rng';
import type { ElfSpot, SquishySpot } from './house-data';

const SQUISHIES_PER_DAY = 3;

/** The elf spot for a day (1-based). */
export function elfSpotForDay(spots: ElfSpot[], day: number): ElfSpot {
  const n = spots.length;
  const sorted = spots.slice().sort((a, b) => a.id.localeCompare(b.id));
  const order = (cycle: number) => shuffle(sorted, seeded(0xe1f + cycle * 7919));
  const i = (day - 1) % n;
  const cycle = Math.floor((day - 1) / n);
  const list = order(cycle);
  // no same spot two days running across the seam between two shuffles
  if (cycle > 0 && n > 1 && list[0].id === order(cycle - 1)[n - 1].id) [list[0], list[1]] = [list[1], list[0]];
  return list[i];
}

/** The squishy spots used on a day. */
export function squishySpotsForDay(spots: SquishySpot[], day: number): SquishySpot[] {
  const sorted = spots.slice().sort((a, b) => a.id.localeCompare(b.id));
  return shuffle(sorted, seeded(0x5915 + day * 104729)).slice(0, SQUISHIES_PER_DAY);
}
