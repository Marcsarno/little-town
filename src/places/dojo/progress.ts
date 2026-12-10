// Her jiu-jitsu progress: the dojo's slice of the save. Every class fills the stripe meter; every
// third class earns a stripe; after four stripes the next visit is the belt graduation.
// Debug (URL only): ?stripes=N&classes=N[&belt=yellow] jump ahead.
import { params } from '../../core/params';
import { placeSave, writeSave } from '../../core/save';
import { BELTS, CLASSES_PER_STRIPE, STRIPES_PER_BELT, beltRank, nextBelt, unlockedFor, type MoveId } from './data';

export interface DojoSave extends Record<string, unknown> {
  classes: number;        // classes taken, all belts
  meter: number;          // classes towards the next stripe (0..2)
  stripes: number;        // stripes on the belt she wears (0..4)
  belt: string;           // the belt she wears
  moves: string[];        // moves unlocked
  seen: string[];         // unlocked moves she has already been taught (new ones come first)
  graduations: string[];  // belts earned at a graduation, in order
  photos: string[];       // belts whose graduation photo is framed for her room
}

const fresh = (): DojoSave => ({
  classes: 0, meter: 0, stripes: 0, belt: 'white', moves: unlockedFor('white'), seen: [], graduations: [], photos: [],
});

const int = (v: unknown, lo: number, hi: number, d: number) => (Number.isInteger(v) ? Math.max(lo, Math.min(hi, v as number)) : d);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

export class Progress {
  readonly s: DojoSave;

  constructor() {
    const s = placeSave('dojo', fresh());
    // validate what came from storage
    s.classes = int(s.classes, 0, 1e6, 0);
    s.meter = int(s.meter, 0, CLASSES_PER_STRIPE - 1, 0);
    s.stripes = int(s.stripes, 0, STRIPES_PER_BELT, 0);
    if (typeof s.belt !== 'string' || !BELTS.some((b) => b.id === s.belt)) s.belt = 'white';
    s.seen = strs(s.seen);
    s.graduations = strs(s.graduations);
    s.photos = strs(s.photos);
    // debug jumps
    const q = params.raw;
    const num = (k: string) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Math.floor(Number(q.get(k))) : null);
    const qb = q.get('belt');
    if (qb && BELTS.some((b) => b.id === qb)) {
      s.belt = qb;
      s.graduations = BELTS.slice(1, beltRank(qb) + 1).map((b) => b.id);
    }
    const qs = num('stripes'), qc = num('classes');
    if (qs !== null) s.stripes = Math.max(0, Math.min(STRIPES_PER_BELT, qs));
    if (qc !== null) {
      s.classes = Math.max(0, qc);
      s.meter = s.classes % CLASSES_PER_STRIPE;
    }
    s.moves = unlockedFor(s.belt);
    this.s = s;
    if (qb || qs !== null || qc !== null) writeSave();
  }

  /** The next visit is a graduation: four stripes and a belt above hers. */
  get graduationDue() {
    return this.s.stripes >= STRIPES_PER_BELT && nextBelt(this.s.belt) !== null;
  }

  /** Moves unlocked but not yet taught. */
  get freshMoves(): MoveId[] {
    return (this.s.moves as MoveId[]).filter((m) => !this.s.seen.includes(m) && unlockedFor('white').indexOf(m) < 0);
  }

  markSeen(m: MoveId) {
    if (!this.s.seen.includes(m)) this.s.seen.push(m);
    writeSave();
  }

  /** A class is over. Returns true when it earned a stripe (the ceremony follows). */
  classDone(): boolean {
    const s = this.s;
    s.classes++;
    let stripe = false;
    if (s.stripes < STRIPES_PER_BELT) {
      s.meter++;
      if (s.meter >= CLASSES_PER_STRIPE) {
        s.meter = 0;
        s.stripes++;
        stripe = true;
      }
    } else s.meter = 0;   // full belt, waiting for the graduation (or the top belt)
    writeSave();
    return stripe;
  }

  /** The belt ceremony is over: wear the next belt. */
  graduate(): string {
    const s = this.s;
    const nb = nextBelt(s.belt);
    if (!nb) return s.belt;
    s.belt = nb.id;
    s.stripes = 0;
    s.meter = 0;
    if (!s.graduations.includes(nb.id)) s.graduations.push(nb.id);
    s.moves = unlockedFor(nb.id);
    writeSave();
    return nb.id;
  }

  savePhoto(beltId: string) {
    if (!this.s.photos.includes(beltId)) this.s.photos.push(beltId);
    writeSave();
  }

  snapshot() {
    const s = this.s;
    return { classes: s.classes, meter: s.meter, stripes: s.stripes, belt: s.belt, moves: [...s.moves], graduations: [...s.graduations], photos: [...s.photos], graduationDue: this.graduationDue };
  }
}
