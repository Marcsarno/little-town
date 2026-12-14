// Shot rules for the lesson: what a swipe means and how forgiving the timing is. Ideas carried over
// from the tennis game's swipe resolver (kids-tennis, Godot): the swipe's angle picks the lane, its
// speed adds a little power, an early swipe is held until the ball arrives. Changes for an
// 8-year-old on a phone: a tap is a soft swing too, nothing goes out, nothing is ever "wrong".

export interface Swipe {
  /** -1 (left) .. 1 (right) from her view, continuous. */
  aim: number;
  /** -1 left, 0 middle, 1 right. */
  lane: -1 | 0 | 1;
  /** 0..1 from the swipe's speed. */
  power: number;
  /** A touch that hardly moved (a soft swing in the middle). */
  tap: boolean;
}

/** A swipe from (x0, y0) to (x1, y1) column px over `ms` milliseconds. */
export function classifySwipe(x0: number, y0: number, x1: number, y1: number, ms: number): Swipe {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 24) return { aim: 0, lane: 0, power: 0, tap: true };
  // the angle from straight up; a swipe that goes down still swings (its sideways part aims)
  const up = Math.max(Math.abs(dy) * 0.6, -dy);
  const ang = Math.atan2(dx, Math.max(up, 1));                // radians, + to the right
  const aim = Math.max(-1, Math.min(1, ang / (Math.PI / 4)));  // 45 degrees = all the way
  const lane = aim < -0.35 ? -1 : aim > 0.35 ? 1 : 0;
  const speed = len / Math.max(ms / 1000, 0.03);               // px/s
  const power = Math.max(0, Math.min(1, (speed - 500) / 1500));
  return { aim, lane, power, tap: false };
}

/**
 * How forgiving the swing is, in seconds from the ideal moment (the ball at the racket). Any swipe
 * from the coach's feed until LATE_MAX after it hits the ball: CLEAN_EARLY..CLEAN_LATE is a clean hit;
 * earlier (held until the ball arrives) or later (a quicker, shorter swing) is a softer one.
 */
export const CLEAN_EARLY = 0.8;
export const CLEAN_LATE = 0.22;
export const LATE_MAX = 0.42;
/** After a ball she did not swing at, the next one gives her this much more time on both sides. */
export const EASY_WIDEN = 1.35;

export type Timing = 'clean' | 'early' | 'late' | 'miss';

/** `dt` = swipe time minus the ideal contact time (negative = early). */
export function timingOf(dt: number, widen = 1): Timing {
  if (dt > LATE_MAX * widen) return 'miss';
  if (dt >= -CLEAN_EARLY * widen && dt <= CLEAN_LATE * widen) return 'clean';
  return dt < 0 ? 'early' : 'late';
}

/** What the coach says after a hit (short, spoken style, a 2nd grader can read it). */
export const PRAISE = ['Nice one!', 'Great shot!', 'Super!', 'Wow!', 'Yes!', 'Awesome!', 'Good job!'];
export const SOFT_EARLY = ['Good! Wait a bit more.', 'Nice! A little later.'];
export const SOFT_LATE = ['Good! Swipe a bit sooner.', 'Nice! A little sooner.'];
export const MISSED = ['Swipe up when the ball bounces!', "That's OK! Here comes another."];
