// Fixed data of the jiu-jitsu gym: belts, the moves of a class, who is in it and how they look.
import type { PersonLook } from '../../game/placeholder';

export interface Belt { id: string; name: string; color: number; bar: number }

/** Kids' belts in the order she earns them (her academy goes white -> yellow), then on. */
export const BELTS: Belt[] = [
  { id: 'white', name: 'White', color: 0xf7f4ee, bar: 0x2a2328 },
  { id: 'yellow', name: 'Yellow', color: 0xffd23a, bar: 0x2a2328 },
  { id: 'orange', name: 'Orange', color: 0xff8a2a, bar: 0x2a2328 },
  { id: 'green', name: 'Green', color: 0x4cb95a, bar: 0x2a2328 },
  { id: 'blue', name: 'Blue', color: 0x3c6fd8, bar: 0x2a2328 },
  { id: 'purple', name: 'Purple', color: 0x8a4fc8, bar: 0x2a2328 },
  { id: 'brown', name: 'Brown', color: 0x7a4a2a, bar: 0x2a2328 },
  { id: 'black', name: 'Black', color: 0x262126, bar: 0xd8283a },
];
/** Shown on the wall rack (grey is part of the kids' system even if she skips it). */
export const RACK = ['white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black'];
export const GREY = 0xa8a4a8;

export const belt = (id: string) => BELTS.find((b) => b.id === id) ?? BELTS[0];
export const beltRank = (id: string) => Math.max(0, BELTS.findIndex((b) => b.id === id));
export const nextBelt = (id: string) => BELTS[beltRank(id) + 1] ?? null;
export const beltColor = (id: string) => (id === 'grey' ? GREY : belt(id).color);

export const STRIPES_PER_BELT = 4;
export const CLASSES_PER_STRIPE = 3;

// ------------------------------------------------------------------------- moves
export type MoveId = 'shrimp' | 'bear' | 'roll' | 'breakfall' | 'standup' | 'mount_escape' | 'guard' | 'sweep' | 'side_escape' | 'tails';

export interface MoveInfo {
  id: MoveId;
  name: string;      // the coach calls it (2nd-grade words)
  how: string;       // what to do, a few words
  icon: string;      // emoji on the class plan
  /** The belt that unlocks it. */
  from: string;
}

export const MOVES: Record<MoveId, MoveInfo> = {
  shrimp: { id: 'shrimp', name: 'Shrimp!', how: 'Swipe side to side', icon: '🦐', from: 'white' },
  bear: { id: 'bear', name: 'Bear crawl race!', how: 'Tap left, right, left, right', icon: '🐻', from: 'white' },
  roll: { id: 'roll', name: 'Forward roll!', how: 'Swipe down, then up', icon: '🔄', from: 'white' },
  breakfall: { id: 'breakfall', name: 'Break-fall!', how: 'Tap when the ring is small', icon: '💥', from: 'white' },
  standup: { id: 'standup', name: 'Stand up!', how: 'Hold, let go in the green', icon: '🧍', from: 'white' },
  mount_escape: { id: 'mount_escape', name: 'Mount escape!', how: 'Trap the arm, then bridge', icon: '🌉', from: 'white' },
  guard: { id: 'guard', name: 'Keep your guard!', how: 'Slide to stay in the green', icon: '🛡️', from: 'white' },
  sweep: { id: 'sweep', name: 'Scissor sweep!', how: 'Pull, then swipe', icon: '✂️', from: 'yellow' },
  side_escape: { id: 'side_escape', name: 'Side escape!', how: 'Shrimp away, knee in', icon: '↩️', from: 'yellow' },
  tails: { id: 'tails', name: 'Tail tag!', how: 'Tap friends to grab tails', icon: '🎀', from: 'white' },
};

export const WARMUPS: MoveId[] = ['shrimp', 'bear', 'roll', 'breakfall', 'standup'];
/** Three warm-ups per class, rotating so every move comes round. */
const WARMUP_SETS: MoveId[][] = [
  ['shrimp', 'bear', 'roll'],
  ['breakfall', 'standup', 'bear'],
  ['roll', 'shrimp', 'breakfall'],
  ['standup', 'bear', 'shrimp'],
  ['roll', 'breakfall', 'standup'],
];
export const warmupsFor = (classNo: number) => WARMUP_SETS[classNo % WARMUP_SETS.length];

export const TECHNIQUES: MoveId[] = ['mount_escape', 'guard', 'sweep', 'side_escape'];
export const unlockedFor = (beltId: string): MoveId[] =>
  (Object.values(MOVES) as MoveInfo[]).filter((m) => beltRank(m.from) <= beltRank(beltId)).map((m) => m.id);

/** The technique of the day: a newly unlocked one first, then round the list. */
export function techniqueFor(classNo: number, unlocked: MoveId[], fresh: MoveId[]): MoveId {
  if (fresh.length) return fresh[0];
  const list = TECHNIQUES.filter((t) => unlocked.includes(t));
  return list[classNo % list.length];
}

// ------------------------------------------------------------------------- people
export const GI_WHITE = 0xfbf8f2;
export const GI_NAVY = 0x2c3a66;

export interface Kid { name: string; belt: string; stripes: number; H: number; look: PersonLook }

const kidLook = (skin: number, hair: number): PersonLook => ({ skin, hair, top: GI_WHITE, bottom: GI_WHITE, shoes: skin });

/** Her classmates (invented friends; real ones wait for concept art). Ordered by rank, highest first. */
export const KIDS: Kid[] = [
  { name: 'Leo', belt: 'orange', stripes: 1, H: 1.3, look: kidLook(0xe0ac88, 0x2a1d18) },
  { name: 'Zoe', belt: 'yellow', stripes: 2, H: 1.22, look: kidLook(0xf5d2b8, 0xd9a441) },
  { name: 'Sam', belt: 'yellow', stripes: 0, H: 1.18, look: kidLook(0x9c6a48, 0x1d1410) },
  { name: 'Maya', belt: 'white', stripes: 2, H: 1.16, look: kidLook(0xf0c6a4, 0x8a4a2a) },
  { name: 'Ben', belt: 'white', stripes: 0, H: 1.12, look: kidLook(0xf7d9c4, 0xe6c88a) },
];
/** Her drill partner. */
export const PARTNER = 3;

export const COACH = { H: 1.68, look: { skin: 0xd9a07a, hair: 0x2a2024, top: GI_NAVY, bottom: GI_NAVY, shoes: 0xd9a07a } as PersonLook };

/** Family on the bench at the graduation (placeholders tinted from the user's sheets until their models exist). */
export const FAMILY: { id: string; H: number; look: PersonLook }[] = [
  { id: 'mom', H: 1.55, look: { skin: 0xf3c7a6, hair: 0xb07c45, top: 0x5d7896, bottom: 0x6e7146, shoes: 0x7a5233 } },
  { id: 'dad', H: 1.65, look: { skin: 0xeab48e, hair: 0x3c3a40, top: 0x7a7d4e, bottom: 0x7a5a3e, shoes: 0x5a3d2a } },
  { id: 'lilah', H: 0.82, look: { skin: 0xf6d3bb, hair: 0xf0cf7a, top: 0xa9c29b, bottom: 0xc4a6d8, shoes: 0xf2a0b8 } },
  { id: 'djadju', H: 1.58, look: { skin: 0xf2b98f, hair: 0xc9ad8c, top: 0x3046a8, bottom: 0x2c3160, shoes: 0x9e2a3a } },
  { id: 'babcia', H: 1.5, look: { skin: 0xf2c09a, hair: 0xa5552e, top: 0xf3e2cf, bottom: 0xcc2d4e, shoes: 0x2f2c4a } },
];

export const ARIANNA_H = 1.2;
export const ARIANNA_GI: PersonLook = { skin: 0xf5cfb4, hair: 0x6b4128, top: GI_WHITE, bottom: GI_WHITE, shoes: 0xf5cfb4 };
