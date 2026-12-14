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
