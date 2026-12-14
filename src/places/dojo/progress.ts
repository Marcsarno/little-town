// Her jiu-jitsu progress: the `dojo` slice of the shared save (placeSave, the same key and pattern as
// tennis and school). Every class gives a stripe; after four stripes the next class is the graduation to
// the next belt in BELTS, which starts again at no stripes, so the gym never runs out.
// Debug (URL only): ?stripes=N[&belt=yellow] jump ahead.
import { params } from '../../core/params';
import { placeSave, writeSave } from '../../core/save';
import { BELTS, STRIPES_PER_BELT, beltRank, nextBelt } from './data';

export interface DojoSave extends Record<string, unknown> {
  /** Classes finished (graduations included). */
  classes: number;
  /** Stripes on the belt she wears (0..4). */
  stripes: number;
  /** The belt she wears. */
  belt: string;
  /** Most warm-up taps in a row on the beat (any class). */
  bestStreak: number;
  /** Belts earned at a graduation, in order. */
  graduations: string[];
  /** Stars the classes gave (all visits). */
  stars: number;
}

const fresh = (): DojoSave => ({ classes: 0, stripes: 0, belt: 'white', bestStreak: 0, graduations: [], stars: 0 });
const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

/** The slice, checked and repaired (bad values go back to a fresh start). */
export function loadProgress(): DojoSave {
  const s = placeSave<DojoSave>('dojo', fresh());
  s.classes = count(s.classes);
  s.stripes = Math.min(STRIPES_PER_BELT, count(s.stripes));
  if (typeof s.belt !== 'string' || !BELTS.some((b) => b.id === s.belt)) s.belt = 'white';
  s.bestStreak = count(s.bestStreak);
  s.graduations = strs(s.graduations);
  s.stars = count(s.stars);
  const q = params.raw;
  const qb = q.get('belt');
  if (qb && BELTS.some((b) => b.id === qb)) {
    s.belt = qb;
    s.graduations = BELTS.slice(1, beltRank(qb) + 1).map((b) => b.id);
  }
  const qs = q.get('stripes');
  if (qs !== null && Number.isFinite(Number(qs))) s.stripes = Math.max(0, Math.min(STRIPES_PER_BELT, Math.floor(Number(qs))));
  return s;
}

/** The next class is a graduation: four stripes and a belt above hers. */
export const graduationDue = (s: DojoSave) => s.stripes >= STRIPES_PER_BELT && nextBelt(s.belt) !== null;

/** Set stripes / belt directly (the test hook). */
export function setProgress(s: DojoSave, p: { stripes?: number; belt?: string }) {
  if (p.belt && BELTS.some((b) => b.id === p.belt)) s.belt = p.belt;
  if (typeof p.stripes === 'number') s.stripes = Math.max(0, Math.min(STRIPES_PER_BELT, Math.floor(p.stripes)));
  writeSave();
}

/** Bank a normal class: one more stripe (up to four; at the top belt they just stay full). */
export function finishClass(s: DojoSave, r: { stars: number; streak: number }) {
  s.classes++;
  s.stripes = Math.min(STRIPES_PER_BELT, s.stripes + 1);
  s.stars += r.stars;
  const newBest = r.streak > s.bestStreak;
  s.bestStreak = Math.max(s.bestStreak, r.streak);
  writeSave();
  return { newBest };
}

/** Bank a graduation: wear the next belt, stripes back to 0. Returns the new belt id. */
export function graduate(s: DojoSave, r: { stars: number; streak: number }) {
  const nb = nextBelt(s.belt);
  s.classes++;
  s.stars += r.stars;
  s.bestStreak = Math.max(s.bestStreak, r.streak);
  if (nb) {
    s.belt = nb.id;
    s.stripes = 0;
    if (!s.graduations.includes(nb.id)) s.graduations.push(nb.id);
  }
  writeSave();
  return s.belt;
}
