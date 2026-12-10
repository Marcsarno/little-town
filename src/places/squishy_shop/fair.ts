// The surprise machine's rules, as pure functions (unit-tested over many simulated days).
// Fair by design, no stakes: every go gives a squishy; new ones are favoured; at least every third
// go is a new one until the set is complete ("lucky lights"); a missing golden one comes after at
// most RARE_EVERY goes; every duplicate becomes a trade token and TOKENS_PER_SWAP tokens swap for
// any squishy she chooses. So the whole set can always be finished.
import { seeded, type Rng } from '../../core/rng';

export interface Item { id: string; rarity: 1 | 2 | 3 }

export interface FairState {
  owned: Record<string, number>;
  tokens: number;
  /** Machine goes since the last new squishy from the machine (0..PITY-1). */
  goesSinceNew: number;
  /** Machine goes since the last golden (rarity 3) one from the machine. */
  goesSinceRare: number;
  /** Machine goes in total. */
  goes: number;
}

export const RULES = {
  /** A new one at least every PITY goes (until the set is complete). */
  PITY: 3,
  /** While a golden one is missing, one comes after at most RARE_EVERY goes. */
  RARE_EVERY: 6,
  /** A missing squishy is this many times as likely as one she has. */
  NEW_WEIGHT: 4,
  /** How likely each rarity is in a plain draw. */
  RARITY_WEIGHT: { 1: 1, 2: 0.6, 3: 0.3 } as Record<1 | 2 | 3, number>,
  TOKENS_PER_SWAP: 2,
  /** An extra machine go, in bubbles (save.squishies). One go a day is free. */
  GO_PRICE: 3,
  /** Shelf prices in bubbles, by rarity. */
  PRICE: { 1: 3, 2: 4, 3: 5 } as Record<1 | 2 | 3, number>,
  STOCK: 3,
};

export const freshFair = (): FairState => ({ owned: {}, tokens: 0, goesSinceNew: 0, goesSinceRare: 0, goes: 0 });

export const has = (st: FairState, id: string) => (st.owned[id] ?? 0) > 0;
export const missing = (items: Item[], st: FairState) => items.filter((i) => !has(st, i.id));
export const complete = (items: Item[], st: FairState) => missing(items, st).length === 0;

function pickWeighted<T>(list: T[], weight: (t: T) => number, rng: Rng): T {
  const total = list.reduce((s, t) => s + weight(t), 0);
  let r = rng() * total;
  for (const t of list) {
    r -= weight(t);
    if (r < 0) return t;
  }
  return list[list.length - 1];
}

export type DrawReason = 'luck' | 'lucky_lights' | 'golden' | 'complete';

export interface DrawResult { id: string; isNew: boolean; token: boolean; reason: DrawReason }

/** Which squishy the next machine go gives (does not change the state). */
export function chooseDraw(items: Item[], st: FairState, rng: Rng): { id: string; reason: DrawReason } {
  const miss = missing(items, st);
  if (!miss.length) return { id: items[Math.floor(rng() * items.length)].id, reason: 'complete' };
  const rareMiss = miss.filter((i) => i.rarity === 3);
  if (rareMiss.length && st.goesSinceRare >= RULES.RARE_EVERY - 1)
    return { id: rareMiss[Math.floor(rng() * rareMiss.length)].id, reason: 'golden' };
  if (st.goesSinceNew >= RULES.PITY - 1)
    return { id: pickWeighted(miss, (i) => RULES.RARITY_WEIGHT[i.rarity], rng).id, reason: 'lucky_lights' };
  const w = (i: Item) => RULES.RARITY_WEIGHT[i.rarity] * (has(st, i.id) ? 1 : RULES.NEW_WEIGHT);
  return { id: pickWeighted(items, w, rng).id, reason: 'luck' };
}

/** One machine go: choose, then give it (a duplicate becomes a token). Mutates st. */
export function machineGo(items: Item[], st: FairState, rng: Rng): DrawResult {
  const { id, reason } = chooseDraw(items, st, rng);
  const item = items.find((i) => i.id === id)!;
  const isNew = !has(st, id);
  st.owned[id] = (st.owned[id] ?? 0) + 1;
  st.goes++;
  if (isNew) st.goesSinceNew = 0;
  else {
    st.tokens++;
    st.goesSinceNew = Math.min(RULES.PITY - 1, st.goesSinceNew + 1);
  }
  st.goesSinceRare = item.rarity === 3 && isNew ? 0 : st.goesSinceRare + 1;
  if (!items.some((i) => i.rarity === 3 && !has(st, i.id))) st.goesSinceRare = 0;
  if (complete(items, st)) st.goesSinceNew = 0;
  return { id, isNew, token: !isNew, reason };
}

/** Swap tokens for any squishy. Returns false (and changes nothing) without enough tokens. */
export function swap(st: FairState, id: string): boolean {
  if (st.tokens < RULES.TOKENS_PER_SWAP) return false;
  st.tokens -= RULES.TOKENS_PER_SWAP;
  st.owned[id] = (st.owned[id] ?? 0) + 1;
  return true;
}

/** The lucky lights lit on the machine (0..PITY-1); all lit = the next go is a new one. */
export const luckyLights = (items: Item[], st: FairState) => (complete(items, st) ? 0 : st.goesSinceNew);

/**
 * Today's shelf: STOCK different squishies, seeded by the day. Up to two she does not have yet
 * (when there are any), the rest from the whole set.
 */
export function stockForDay(items: Item[], st: FairState, day: number): string[] {
  const rng = seeded(0x5a11 + day * 7919);
  const pool = items.slice().sort((a, b) => a.id.localeCompare(b.id));
  const out: string[] = [];
  const take = (list: Item[]) => {
    const left = list.filter((i) => !out.includes(i.id));
    if (left.length) out.push(pickWeighted(left, (i) => RULES.RARITY_WEIGHT[i.rarity] + 0.4, rng).id);
  };
  for (let k = 0; k < 2; k++) take(pool.filter((i) => !has(st, i.id)));
  while (out.length < Math.min(RULES.STOCK, pool.length)) take(pool);
  return out;
}

/** Worst case goes to finish the set when tokens are swapped as soon as there are enough. */
export const worstGoesWithSwaps = (n: number) => Math.ceil((n * RULES.PITY) / (1 + (RULES.PITY - 1) / RULES.TOKENS_PER_SWAP));
