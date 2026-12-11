// One go on the surprise machine, with the kind trade-in: when she holds enough duplicates the
// machine swaps them for a squishy she does not have yet (so the set can always be finished
// without any menu). Pure: used by the scene and by the 60-day check in the tests.
import type { Rng } from '../../core/rng';
import { machineGo, missing, RULES, swap, type DrawResult, type FairState, type Item } from './fair';

export interface GoResult { draw: DrawResult; trade: string | null }

export function goWithTrade(items: Item[], st: FairState, rng: Rng): GoResult {
  const draw = machineGo(items, st, rng);
  let trade: string | null = null;
  const miss = missing(items, st);
  if (st.tokens >= RULES.TOKENS_PER_SWAP && miss.length) {
    // the best one she is missing goes first: golden, then sparkly, then common
    const best = Math.max(...miss.map((i) => i.rarity));
    const pool = miss.filter((i) => i.rarity === best);
    const pick = pool[Math.floor(rng() * pool.length)];
    if (swap(st, pick.id)) trade = pick.id;
  }
  return { draw, trade };
}
