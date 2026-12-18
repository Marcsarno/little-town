// Her tennis progress: the `tennis` slice of the shared save (placeSave, the same key and pattern as
// school and squishy_shop). A lesson can never be failed, so there is nothing to rank her by: the
// slice only remembers how many lessons she has had, her best streak of balls over the net, the
// stars the lessons gave and the stickers she collected (one per lesson).
import { placeSave, writeSave } from '../../core/save';

export interface TennisSave extends Record<string, unknown> {
  /** Lessons finished. */
  lessons: number;
  /** Most balls in a row she hit over the net (any lesson). */
  bestStreak: number;
  /** Stars the lessons gave (all visits). */
  stars: number;
  /** Stickers collected (one per lesson; the card shows the next one). */
  stickers: number;
}

const fresh = (): TennisSave => ({ lessons: 0, bestStreak: 0, stars: 0, stickers: 0 });
const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);

/** The slice, checked and repaired (bad values go back to 0). */
export function loadProgress(): TennisSave {
  const s = placeSave<TennisSave>('tennis', fresh());
  s.lessons = count(s.lessons);
  s.bestStreak = count(s.bestStreak);
  s.stars = count(s.stars);
  s.stickers = count(s.stickers);
  return s;
}

/** Bank a finished lesson. Returns whether the streak is a new best. */
export function finishLesson(s: TennisSave, r: { stars: number; bestStreak: number }) {
  const newBest = r.bestStreak > s.bestStreak;
  s.lessons++;
  s.stickers++;
  s.stars += r.stars;
  s.bestStreak = Math.max(s.bestStreak, r.bestStreak);
  writeSave();
  return { newBest };
}

/** The sticker for the n-th lesson (1-based), a cycle of pictures. */
export const STICKERS = ['🎾', '🏆', '⭐', '🌈', '🦄', '🐶', '🍩', '🚀', '🌸', '🐬'];
export const stickerFor = (n: number) => STICKERS[(Math.max(1, n) - 1) % STICKERS.length];

// ------------------------------------------------------------------ the match against Gregory (quest 21, match.ts)
/** Her matches against Gregory: how many, how many she won, how the last one ended (the quest's reward reads it). */
export interface MatchRecord { played: number; won: number; last: 'won' | 'lost' | null }

export function matchRecord(): MatchRecord {
  const s = placeSave<Record<string, unknown>>('tennis', {});
  const m = (s.match ?? {}) as Partial<MatchRecord>;
  return { played: count(m.played), won: count(m.won), last: m.last === 'won' || m.last === 'lost' ? m.last : null };
}

/** Bank a match (before the quest's step is done, so the reward sees it). */
export function finishMatch(won: boolean) {
  const s = placeSave<Record<string, unknown>>('tennis', {});
  const m = matchRecord();
  s.match = { played: m.played + 1, won: m.won + (won ? 1 : 0), last: won ? 'won' : 'lost' };
  writeSave();
  return s.match as MatchRecord;
}
