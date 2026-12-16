// Bag time's combinations (docs/DOJO_COMBOS.md sections 4 and 5): the moves, their pads and pictures, and what
// each class calls. A class is a short ladder: it starts with one strike and grows to real combinations, a new
// move comes in on its own first ("New!") and then inside a combo, and each combo is called a little faster.
// Boxing numbers: 1 jab, 2 cross, 3 lead hook. Pure data and rules (no three.js, no DOM): the scene plays it.

export type MoveId = 'jab' | 'cross' | 'hook' | 'kick' | 'front' | 'block';
/** The pads: the two kicks share the Kick pad (it shows which kick is called). */
export type PadId = 'jab' | 'cross' | 'hook' | 'kick' | 'block';

export interface Move {
  id: MoveId;
  /** The pack clip she throws. */
  clip: string;
  pad: PadId;
  /** The word on the pad and the coach's call. */
  name: string;
  /** Boxing number ('' for kicks and the block). */
  num: string;
  color: string;
}

export const MOVES: Record<MoveId, Move> = {
  jab: { id: 'jab', clip: 'jab', pad: 'jab', name: 'Jab', num: '1', color: '#3d9bff' },
  cross: { id: 'cross', clip: 'cross', pad: 'cross', name: 'Cross', num: '2', color: '#ff5c8d' },
  hook: { id: 'hook', clip: 'hook', pad: 'hook', name: 'Hook', num: '3', color: '#9a6bff' },
  kick: { id: 'kick', clip: 'kick_round', pad: 'kick', name: 'Kick', num: '', color: '#ff8a1f' },
  front: { id: 'front', clip: 'kick_front', pad: 'kick', name: 'Front kick', num: '', color: '#ff8a1f' },
  block: { id: 'block', clip: 'block_high', pad: 'block', name: 'Block', num: '', color: '#2fb35a' },
};

/** Where each pad sits in the thumb zone, laid out like her body: hands on top (jab left, cross right, hook between), legs and the block below. */
export const PAD_SLOT: Record<PadId, { row: 0 | 1; col: 'left' | 'mid' | 'right' }> = {
  jab: { row: 0, col: 'left' },
  hook: { row: 0, col: 'mid' },
  cross: { row: 0, col: 'right' },
  kick: { row: 1, col: 'left' },
  block: { row: 1, col: 'right' },
};

// ------------------------------------------------------------------ pictures (one look for all: a plum outline, the move's colour)
const svg = (inner: string) =>
  `<svg class="mv" viewBox="0 0 64 64" aria-hidden="true"><g stroke="#4a2f3c" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>`;
/** A boxing glove seen from the side, pointing right, in a colour. */
const glove = (c: string, x = 0, y = 0) =>
  `<g transform="translate(${x} ${y})"><path d="M14 26 Q14 14 28 14 L40 14 Q52 14 52 28 Q52 42 40 42 L28 42 Q22 42 20 38 L14 38 Z" fill="${c}"/>` +
  `<path d="M22 22 Q30 20 36 24" fill="none" stroke="#fff" stroke-opacity="0.75" stroke-width="3"/><rect x="6" y="26" width="10" height="14" rx="3" fill="#fff"/></g>`;
const arrow = (d: string) => `<path d="${d}" fill="none" stroke="#4a2f3c" stroke-width="4.5"/>`;
/** The move pictures (pads, tiles, the coach's call). */
export const MOVE_PIC: Record<MoveId, string> = {
  // a glove punching straight out, a short straight streak
  jab: svg(`${arrow('M2 50 H24 M18 44 L24 50 L18 56')}${glove('#3d9bff', 6, 4)}`),
  // a glove with a longer streak (the rear hand goes further)
  cross: svg(`${arrow('M2 52 H34 M28 46 L34 52 L28 58')}${glove('#ff5c8d', 6, 2)}`),
  // a glove on a curved swoop
  hook: svg(`${arrow('M6 56 Q4 36 22 30')}${glove('#9a6bff', 8, 4)}`),
  // a bare foot swinging round (sole and toes), a round swoosh behind it
  kick: svg(`${arrow('M8 58 Q4 30 26 14')}<path d="M20 50 Q14 36 26 30 L46 22 Q58 18 60 28 Q60 36 50 38 L34 44 Q30 56 20 50 Z" fill="#ffd6b0"/>` +
    `<circle cx="56" cy="20" r="3.2" fill="#ffd6b0"/><circle cx="50" cy="17" r="3" fill="#ffd6b0"/><circle cx="44" cy="17.5" r="2.8" fill="#ffd6b0"/>` +
    `<path d="M14 62 Q16 52 22 50" fill="none" stroke="#ff8a1f" stroke-width="9"/>`),
  // a bare foot pushing straight out, ball of the foot first, a straight streak
  front: svg(`${arrow('M2 34 H16 M10 28 L16 34 L10 40')}<path d="M18 44 Q16 30 30 30 L50 30 Q60 30 60 38 Q60 46 50 46 L30 46 Q22 52 18 44 Z" fill="#ffd6b0"/>` +
    `<circle cx="58" cy="26" r="3" fill="#ffd6b0"/><circle cx="52" cy="24.5" r="2.8" fill="#ffd6b0"/>` +
    `<path d="M10 62 Q12 52 20 48" fill="none" stroke="#ff8a1f" stroke-width="9"/>`),
  // a shield (what a block is), a little burst where a hit bounces off it
  block: svg(`<path d="M32 10 L52 18 Q52 44 32 58 Q12 44 12 18 Z" fill="#2fb35a"/><path d="M32 18 L44 23 Q44 40 32 50 Z" fill="#fff" fill-opacity="0.45" stroke="none"/>` +
    `<path d="M6 6 L12 12 M2 16 L9 17 M14 2 L15 9" fill="none" stroke="#ffb020" stroke-width="4"/>`),
};

// ------------------------------------------------------------------ the classes
export interface ClassPlan {
  /** The combos called in order (each 1 to 6 moves). */
  combos: MoveId[][];
  /** Seconds between two called moves at the start of the class (each combo is called a little faster). */
  beat: number;
  /** After the call the pictures turn into "?" and she plays it from memory (from class 7; the hint still helps). */
  memory: boolean;
}

const J: MoveId = 'jab', X: MoveId = 'cross', H: MoveId = 'hook', K: MoveId = 'kick', F: MoveId = 'front', B: MoveId = 'block';

/**
 * Class by class (section 5, with the moves coming one at a time inside the class so the first class already
 * has a kick and a block, the user's two favourites): every class ends on its hardest combo.
 */
const LADDERS: MoveId[][][] = [
  // 1: jab, cross, then the kick, then the block
  [[J], [X], [J, X], [J, J, X], [K], [J, X, K], [B], [J, X, B, X]],
  // 2: the hook
  [[J, X], [J, J, X], [J, X, K], [H], [J, X, H], [B, X], [J, X, B], [J, X, H, K]],
  // 3: the front kick
  [[J, X, H], [F], [F, J, X], [J, X, K], [J, X, B, X], [J, X, H, X], [J, X, K, J, X, K]],
  // 4: longer
  [[J, X, K], [B, X, H], [F, J, X], [J, X, H, K], [J, X, B, X], [J, X, H, X, K], [J, J, X, B, X, K]],
];
/** From class 5 on: a mix of these, longest last. */
const POOL: MoveId[][] = [
  [J, X, H, K], [F, J, X, K], [J, X, B, X, K], [J, X, H, X, K], [B, X, H, K], [J, J, X, B, X, K], [J, X, K, J, X, K], [J, X, H, B, H, K],
];

export function classPlan(classNo: number, rnd: () => number = Math.random): ClassPlan {
  const i = Math.max(1, Math.floor(classNo)) - 1;
  const beat = Math.max(0.36, 0.56 - i * 0.03);
  if (i < LADDERS.length) return { combos: LADDERS[i].map((c) => [...c]), beat, memory: false };
  const pool = POOL.map((c) => [...c]);
  for (let k = pool.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
  const combos = [[J, X], ...pool.slice(0, 6)].sort((a, b) => a.length - b.length);
  return { combos, beat, memory: i >= 6 };
}

/** The moves she knows before this class starts (their pads are there from the start). */
export function knownBefore(classNo: number): Set<MoveId> {
  const s = new Set<MoveId>();
  for (let c = 1; c < classNo; c++) for (const combo of classPlan(c, () => 0.5).combos) for (const m of combo) s.add(m);
  return s;
}

/** The pads for a set of moves (both kicks use the Kick pad). */
export const padsOf = (moves: Iterable<MoveId>) => new Set([...moves].map((m) => MOVES[m].pad));

/** Does this pad throw this move? */
export const padFits = (pad: PadId, m: MoveId) => MOVES[m].pad === pad;
