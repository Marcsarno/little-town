// Shot rules, ported from the tennis game (Godot): kids-tennis/project/core/hit_resolver.gd
// (timing quality, the timing words, shot intent -> target / flight / spin, the serve), core/tactics.gd
// (her stroke from the swipe and her timing), match/swipe_detector.gd (classify) and the tuning rows
// of autoload/game.gd (DIFFICULTY, CONTACT_LEAD, LATE_MARGIN, late_window). Changes for a lesson that
// cannot be failed are marked "lesson:".
import { CourtSpec, type V3, v3 } from './physics';

export const FLAT = 0, TOPSPIN = 1, SLICE = 2, DROP = 3, LOB = 4;
export const Q_OK = 0, Q_GOOD = 1, Q_PERFECT = 2;

/** hit_resolver.gd: PERFECT is rare enough to feel special (about 1 hit in 7 for a typical child). */
export const PERFECT_T = 0.036;
export const GOOD_T = 0.16;

export function qualityFor(dt: number, widen = 1) {
  const a = Math.abs(dt);
  if (a <= PERFECT_T * widen) return Q_PERFECT;
  if (a <= GOOD_T * widen) return Q_GOOD;
  return Q_OK;
}

/** The word for a swipe made `dt` s after the ideal moment (same rule as qualityFor). */
export function timingLabel(dt: number, early: number, late: number, qscale = 1) {
  if (dt < -early) return 'too early';
  if (dt > late) return 'too late';
  const q = qualityFor(dt, qscale);
  if (q === Q_PERFECT) return 'perfect';
  if (q === Q_GOOD) return 'good';
  return dt < 0 ? 'early' : 'late';
}

// ------------------------------------------------------------------ game.gd tuning
/** game.gd DIFFICULTY rows (only the columns a lesson uses): her timing window and the ball's pace. */
export const DIFFICULTY = [
  { name: 'Easy', pace: 1.22, early: 0.60, late: 0.45, qscale: 1.4, width: 0.6 },
  { name: 'Medium', pace: 1.08, early: 0.44, late: 0.30, qscale: 1.15, width: 0.85 },
  { name: 'Hard', pace: 1.0, early: 0.31, late: 0.20, qscale: 1.0, width: 1.0 },
];
export type DiffRow = (typeof DIFFICULTY)[number];

/** game.gd set_level: anything between two rows blends them. */
export function diffAt(level: number): DiffRow {
  const l = Math.max(0, Math.min(DIFFICULTY.length - 1, level));
  const i = Math.min(DIFFICULTY.length - 2, Math.floor(l));
  const k = l - i, a = DIFFICULTY[i], b = DIFFICULTY[i + 1];
  const mix = (x: number, y: number) => x + (y - x) * k;
  return { name: k < 0.5 ? a.name : b.name, pace: mix(a.pace, b.pace), early: mix(a.early, b.early), late: mix(a.late, b.late), qscale: mix(a.qscale, b.qscale), width: mix(a.width, b.width) };
}

/** An early swipe is held until the ball is this close (s) to the ideal moment. */
export const CONTACT_LEAD = 0.03;
/** The late window shuts this long before the ball's second bounce. */
export const LATE_MARGIN = 0.15;
/** game.gd input_lag: a phone's touch + screen delay taken off every swipe's time. */
export const INPUT_LAG = 0.05;
/** A slow swipe begun inside the window still counts this long after it shuts (match.gd). */
export const LATE_GRACE = 0.2;
/** After two misses in a row the window widens by this much, up to WIDEN_MAX (match.gd). */
export const WIDEN_STEP = 0.3;
export const WIDEN_MAX = 1.6;
/** How far from the ball a player can be and still reach it (game.gd REACH_HUMAN). */
export const REACH_HUMAN = 1.7;

export function lateWindow(late: number, hitT: number, secondT: number, extra = 0) {
  let l = late;
  if (secondT > hitT) l = Math.min(l, secondT - hitT - LATE_MARGIN - extra);
  return Math.max(l, 0);
}

// ------------------------------------------------------------------ swipe_detector.gd classify
export interface Swipe {
  tap: boolean;
  /** -1 left (backhand), 1 right (forehand), 0 up (straight) */
  side: number;
  power: number;
  len: number;
}

/** 30 degrees from straight up: past it a swipe is sideways (swipe_detector.gd SLAM_ANGLE). */
export const SIDE_ANGLE = 0.5236;

/**
 * lesson: points are landscape game px. Below `minLen` it is a tap. A sideways swipe (more than 30
 * degrees from straight up, either way, or any swipe that goes more sideways than down) picks the
 * side; straight up or down is "straight". No drop shots or lobs in a lesson.
 */
export function classifySwipe(pts: { x: number; y: number }[], viewH: number, minLen = 24): Swipe {
  const a = pts[0], b = pts[pts.length - 1];
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < minLen) return { tap: true, side: 0, power: 0, len };
  let side = 0;
  if (dy <= 0) { if (Math.atan2(Math.abs(dx), -dy) > SIDE_ANGLE) side = dx < 0 ? -1 : 1; }
  else if (Math.abs(dx) > dy * 0.58) side = dx < 0 ? -1 : 1;
  const power = Math.max(0, Math.min(1, (len - minLen) / (viewH * 0.3 - minLen)));
  return { tap: false, side, power, len };
}

// ------------------------------------------------------------------ tactics.gd her_intent
export const FH = 0, BH = 1, STRAIGHT = 2, WRONG = 3;

export interface Intent {
  type: number;
  aim: number;     // -1 left .. 1 right, from the hitter's view
  power: number;   // 0..1
  weak?: boolean;
}

/**
 * Her shot from her stroke and timing (tactics.gd her_intent): the right way PERFECT goes deep to
 * the open side, GOOD toward it, OK a slower ball near the middle; the wrong way comes off the frame,
 * slow and loopy. lesson: a straight swipe is a plain good stroke (the Godot SLAM went long or wide
 * on OK timing; nothing here goes out).
 */
export function herIntent(stroke: number, q: number, open: number): Intent {
  if (stroke === WRONG) return { type: FLAT, aim: open * 0.1, power: 0, weak: true };
  return { type: FLAT, aim: open * [0.25, 0.68, 0.95][q], power: [0.38, 0.7, 0.92][q], weak: q === Q_OK };
}

/** ai_controller.gd make_intent(friendly): the gentle feed the practice rally used. */
export function feedIntent(rng: () => number, court: CourtSpec, oppX: number, side = 1): Intent {
  const xmax = court.halfW - 0.7;
  const wx = Math.max(-xmax, Math.min(xmax, oppX * 0.6 + (rng() * 1.6 - 0.8)));
  return { type: FLAT, aim: (wx / xmax) * CourtSpec.sideSign(side), power: 0.35 + rng() * 0.25 };
}

// ------------------------------------------------------------------ hit_resolver.gd resolve
export interface ShotSpec { target: V3; flight: number; spin: number; type: number }

/**
 * Intent + timing quality -> target, flight time, spin (hit_resolver.gd resolve, with the character
 * stats at Arianna's: power 2, control 4, spin 3). `assist` >= 0.5 keeps the ball inside the lines.
 */
export function resolve(it: Intent, q: number, court: CourtSpec, side: number, rng: () => number, assist: number, errRadius: number, pace: number): ShotSpec {
  const sgn = CourtSpec.sideSign(side);
  const aim = Math.max(-1, Math.min(1, it.aim));
  const power = Math.max(0, Math.min(1, it.power));
  let depth = 0.45 + (0.86 - 0.45) * power;
  let flight = 1.12 + (0.72 - 1.12) * power;
  let spin = 10;
  let arc = false;
  if (it.type === TOPSPIN) { spin = 55; flight *= 1.05; }
  if (it.weak && power <= 0.01) { depth = 0.5; flight = 1.35; spin = 5; arc = true; }
  const P = 2, C = 4, S = 3;
  if (!arc) flight *= [1.12, 1.0, 0.9][q] / (0.85 + 0.3 * ((P - 1) / 4));
  flight *= pace;
  spin *= 0.6 + 0.8 * ((S - 1) / 4);
  const target = v3(aim * (court.halfW - 0.7) * sgn, 0, -sgn * depth * court.halfLen);
  const r = errRadius * (1.6 + (0.5 - 1.6) * ((C - 1) / 4)) * [1.6, 1.0, 0.35][q];
  const a = rng() * Math.PI * 2, m = Math.sqrt(rng()) * r;
  target.x += Math.cos(a) * m;
  target.z += Math.sin(a) * m;
  if (assist >= 0.5) {
    target.x = Math.max(-(court.halfW - 0.25), Math.min(court.halfW - 0.25, target.x));
    target.z = -sgn * Math.max(1.0, Math.min(court.halfLen - 0.25, Math.abs(target.z)));
  }
  return { target, flight, spin, type: it.type };
}

/** hit_resolver.gd resolve_serve: aimed into the box; high assist always lands it in. */
export function resolveServe(aim: number, q: number, box: [number, number, number, number], side: number, rng: () => number, assist: number, errRadius: number, second: boolean): ShotSpec {
  const sgn = CourtSpec.sideSign(side);
  const cx = (box[0] + box[2]) / 2, hx = (box[2] - box[0]) / 2;
  const target = v3(cx + aim * sgn * hx * 0.8, 0, (box[1] + box[3]) / 2 - sgn * 0.7);
  const C = 4, P = 2;
  let r = errRadius * (1.6 + (0.5 - 1.6) * ((C - 1) / 4)) * [1.6, 1.0, 0.35][q];
  if (second) r *= 0.5;
  const a = rng() * Math.PI * 2, m = Math.sqrt(rng()) * r;
  target.x += Math.cos(a) * m;
  target.z += Math.sin(a) * m;
  if (assist >= 0.85 || (second && assist >= 0.4)) {
    target.x = Math.max(box[0] + 0.25, Math.min(box[2] - 0.25, target.x));
    target.z = Math.max(box[1] + 0.3, Math.min(box[3] - 0.3, target.z));
  }
  let flight = [0.95, 0.85, 0.72][q] / (0.9 + 0.2 * ((P - 1) / 4));
  if (second) flight *= 1.1;
  return { target, flight, spin: 15, type: FLAT };
}
