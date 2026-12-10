// Her tennis progress: the save slice, the adaptive difficulty and the tennis ladder.
// Difficulty moves the way the Godot ladder did (small steps, easier after a poor result, game.gd
// LADDER_STEP / LOSS_EASE), but per lesson: a good lesson nudges `skill` up, a poor one down.
import { params } from '../../core/params';
import { placeSave, writeSave } from '../../core/save';

export const DRILLS = ['targets', 'fhbh', 'volley', 'serve', 'cleanup'] as const;
export type DrillId = (typeof DRILLS)[number];

/** The tennis ladder: real kids' tennis balls, slow and bouncy first. `pace` stretches flight times. */
export const LADDER = [
  { id: 'red', name: 'Red ball', color: 0xe8453c, seam: 0xffd9a0, pace: 1.15 },
  { id: 'orange', name: 'Orange ball', color: 0xff9a3c, seam: 0xfff1c8, pace: 1.08 },
  { id: 'green', name: 'Green ball', color: 0xc8e65a, seam: 0x4f9a3a, pace: 1.03 },
  { id: 'yellow', name: 'Yellow ball', color: 0xe9f24a, seam: 0xffffff, pace: 1.0 },
];
/** Stars (1-3 a lesson) collected at a ladder step to move up to the next ball. */
export const STARS_PER_STEP = 8;

export const SKILL_MAX = 2;
export const SKILL_UP = 0.15;
export const SKILL_DOWN = 0.12;
export const GOOD_LESSON = 0.7;
export const POOR_LESSON = 0.35;

export interface TennisSave extends Record<string, unknown> {
  lessons: number;
  ladder: number;        // 0 red .. 3 yellow
  ladderStars: number;   // stars collected toward the next ball
  stickers: number[];    // star count (1..3) of every lesson's sticker, newest last
  bestRally: number;
  skill: number;         // 0 .. SKILL_MAX, blends the Godot difficulty rows
  drills: Record<string, number>; // 0..1 per drill (moving average of her results)
  lastDrills: string[];
}

const fresh = (): TennisSave => ({ lessons: 0, ladder: 0, ladderStars: 0, stickers: [], bestRally: 0, skill: 0, drills: {}, lastDrills: [] });

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);

/** The slice, checked and repaired (bad values go back to the fresh ones). */
export function loadProgress(): TennisSave {
  const s = placeSave('tennis', fresh());
  s.lessons = Math.floor(num(s.lessons, 0, 1e6, 0));
  s.ladder = Math.floor(num(s.ladder, 0, LADDER.length - 1, 0));
  s.ladderStars = Math.floor(num(s.ladderStars, 0, 1e6, 0));
  s.stickers = Array.isArray(s.stickers) ? s.stickers.filter((v) => typeof v === 'number').slice(-60) : [];
  s.bestRally = Math.floor(num(s.bestRally, 0, 1e6, 0));
  s.skill = num(s.skill, 0, SKILL_MAX, 0);
  if (!s.drills || typeof s.drills !== 'object' || Array.isArray(s.drills)) s.drills = {};
  for (const k of Object.keys(s.drills)) s.drills[k] = num(s.drills[k], 0, 1, 0);
  s.lastDrills = Array.isArray(s.lastDrills) ? s.lastDrills.filter((v) => typeof v === 'string') : [];
  // debug switches (URL only)
  const sk = params.raw.get('skill');
  if (sk !== null && Number.isFinite(Number(sk))) s.skill = num(Number(sk), 0, SKILL_MAX, 0);
  const ld = params.raw.get('ladder');
  if (ld !== null && Number.isFinite(Number(ld))) s.ladder = Math.floor(num(Number(ld), 0, LADDER.length - 1, 0));
  return s;
}

export interface LessonResult {
  points: number;
  possible: number;
  bestRally: number;
  drills: { id: string; points: number; possible: number }[];
}

export function starsFor(r: LessonResult) {
  const share = r.possible > 0 ? r.points / r.possible : 0;
  return share >= GOOD_LESSON ? 3 : share >= 0.4 ? 2 : 1;
}

/** Bank a finished lesson; returns what changed (for the tally screen). */
export function finishLesson(s: TennisSave, r: LessonResult) {
  const stars = starsFor(r);
  const share = r.possible > 0 ? r.points / r.possible : 0;
  const skillBefore = s.skill;
  if (share >= GOOD_LESSON) s.skill = Math.min(SKILL_MAX, s.skill + SKILL_UP);
  else if (share <= POOR_LESSON) s.skill = Math.max(0, s.skill - SKILL_DOWN);
  for (const d of r.drills) {
    const k = d.possible > 0 ? d.points / d.possible : 0;
    s.drills[d.id] = s.drills[d.id] === undefined ? k : s.drills[d.id] * 0.6 + k * 0.4;
  }
  s.lessons++;
  s.bestRally = Math.max(s.bestRally, r.bestRally);
  s.stickers.push(stars);
  if (s.stickers.length > 60) s.stickers.shift();
  const ladderBefore = s.ladder;
  s.ladderStars += stars;
  let levelUp = false;
  if (s.ladder < LADDER.length - 1 && s.ladderStars >= STARS_PER_STEP) {
    s.ladder++;
    s.ladderStars -= STARS_PER_STEP;
    levelUp = true;
  }
  if (s.ladder === LADDER.length - 1) s.ladderStars = Math.min(s.ladderStars, STARS_PER_STEP);
  writeSave();
  return { stars, share, skillBefore, skillAfter: s.skill, ladderBefore, levelUp };
}
