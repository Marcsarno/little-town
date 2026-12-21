// Progress in localStorage. One small JSON object; unknown or broken data falls back to a fresh start.
// Older saves (round 1: day, stars, squishies, elf and squishies of today) load as they are; the
// station fields start empty.
import { params } from './params';

const KEY = 'little-town-save-v1';
export const PLANTS = 4;

export interface SaveData {
  day: number;              // 1-based
  stars: number;
  squishies: number;
  elfFoundToday: boolean;
  squishiesToday: string[]; // squishy spot ids already collected today
  stationsToday: string[];  // station ids finished today (one star each)
  playT: number;            // game seconds played in all (the chores' "done for now" clock: docs/INTERACTION.md 0)
  choreAt: Record<string, number>;  // station id -> playT when a chore was last finished (cleared when she sleeps)
  stationTotals: Record<string, number>; // times each station was finished (replays included)
  plants: number[];         // growth stage 0..2 of each garden plant (station "water")
  wateredDay: number;       // the day the plants were last watered (0 = never)
  jobsBonusToday: boolean;  // today's three little jobs all done and the bonus given
  visitedToday: string[];   // places visited today (the day card ticks the outing)
  outingDoneToday: boolean; // she went out and came home today: evening light, good night offered
  places: Record<string, Record<string, unknown>>; // one free-form slice per place (see placeSave)
  /** What Arianna wears (src/game/wardrobe.ts ids) and the star total when she last opened the wardrobe. */
  look: { outfit: string; head: string; extra: string; seen: number };
  /** Her room's decorations: slot id -> choice id (src/game/decor.ts), and the star total at the last visit. */
  decor: { choices: Record<string, string>; seen: number };
  /** Quests (src/game/quests, docs/QUESTS.md): added Dec 14, 2026; an older save starts with none done. */
  quests: QuestSave;
  /** Baxter's tutorial (src/game/tutorial.ts) was finished or skipped: it never shows again. Added Dec 15, 2026. */
  tutorialDone: boolean;
  /** Times the big button was coached (a pop and a hand) when the guide brought her to a thing. Added Dec 16, 2026. */
  coached: number;
}

/** The active quest: its id, the step she is on, the things found in that step, and whether it is a replay. */
export interface ActiveQuest {
  id: string; step: number; got: string[]; replay: boolean; day: number;
  /** A match with Gregory she chose at the tennis club (QuestManager.friendly): the quest that was on waits in `resume`. */
  friendly?: boolean;
  resume?: ActiveQuest | null;
}

export interface QuestSave {
  done: string[];                 // quest ids finished at least once, in the order she did them
  times: Record<string, number>;  // times each quest was finished (replays included)
  active: ActiveQuest | null;
  keepsakes: string[];            // keepsake ids on her shelf
  /** 2: Pierogi with Babcia begins with washing hands (Dec 21; a step more than before). */
  v?: number;
  replayDay: number;              // the day a replay was last finished (one replay a day; 0 = never)
}

export const freshQuests = (): QuestSave => ({ done: [], times: {}, active: null, keepsakes: [], replayDay: 0, v: 2 });

const fresh = (): SaveData => ({
  day: 1, stars: 0, squishies: 0, elfFoundToday: false, squishiesToday: [],
  stationsToday: [], playT: 0, choreAt: {}, stationTotals: {}, plants: new Array(PLANTS).fill(0), wateredDay: 0, jobsBonusToday: false, visitedToday: [], outingDoneToday: false, places: {},
  look: { outfit: 'original', head: 'none', extra: 'none', seen: 0 }, decor: { choices: {}, seen: 0 },
  quests: freshQuests(),
  tutorialDone: false,
  coached: 0,
});

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null);

/**
 * ?nosave=1&quest=<id>: a fresh game with that quest already on at its first step and the first-minutes guide done (a
 * look at one quest, e.g. the whole pierogi session; with nosave her real save is never read or written).
 */
function withQuest(d: SaveData): SaveData {
  const id = params.raw.get('quest');
  if (!id || !/^[a-z_]+$/.test(id)) return d;
  d.tutorialDone = true;
  d.quests.active = { id, step: 0, got: [], replay: false, day: d.day };
  return d;
}

function read(): SaveData {
  if (params.nosave) return withQuest(fresh());
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return fresh();
    const d = fresh();
    if (Number.isInteger(raw.day) && raw.day >= 1) d.day = raw.day;
    d.stars = count(raw.stars) ?? 0;
    d.squishies = count(raw.squishies) ?? 0;
    d.elfFoundToday = raw.elfFoundToday === true;
    d.squishiesToday = strings(raw.squishiesToday);
    d.stationsToday = strings(raw.stationsToday);
    d.playT = typeof raw.playT === 'number' && raw.playT >= 0 && Number.isFinite(raw.playT) ? raw.playT : 0;
    if (raw.choreAt && typeof raw.choreAt === 'object' && !Array.isArray(raw.choreAt))
      for (const [k, v] of Object.entries(raw.choreAt)) if (typeof v === 'number' && Number.isFinite(v)) d.choreAt[k] = v;
    if (raw.stationTotals && typeof raw.stationTotals === 'object')
      for (const [k, v] of Object.entries(raw.stationTotals)) if (count(v) !== null) d.stationTotals[k] = v as number;
    if (Array.isArray(raw.plants))
      d.plants = d.plants.map((_, i) => Math.min(2, count(raw.plants[i]) ?? 0));
    d.wateredDay = count(raw.wateredDay) ?? 0;
    d.jobsBonusToday = raw.jobsBonusToday === true;
    d.visitedToday = strings(raw.visitedToday);
    d.outingDoneToday = raw.outingDoneToday === true;
    if (raw.places && typeof raw.places === 'object' && !Array.isArray(raw.places))
      for (const [k, v] of Object.entries(raw.places)) if (v && typeof v === 'object' && !Array.isArray(v)) d.places[k] = v as Record<string, unknown>;
    // the look and the room (added Dec 14, 2026): ids are checked against the catalogues when used
    const id = (v: unknown, dflt: string) => (typeof v === 'string' && v.length < 40 ? v : dflt);
    if (raw.look && typeof raw.look === 'object')
      d.look = { outfit: id(raw.look.outfit, 'original'), head: id(raw.look.head, 'none'), extra: id(raw.look.extra, 'none'), seen: count(raw.look.seen) ?? 0 };
    if (raw.decor && typeof raw.decor === 'object') {
      if (raw.decor.choices && typeof raw.decor.choices === 'object' && !Array.isArray(raw.decor.choices))
        for (const [k, v] of Object.entries(raw.decor.choices)) if (typeof v === 'string' && v.length < 40) d.decor.choices[k] = v;
      d.decor.seen = count(raw.decor.seen) ?? 0;
    }
    if (raw.quests && typeof raw.quests === 'object' && !Array.isArray(raw.quests)) d.quests = readQuests(raw.quests);
    d.tutorialDone = raw.tutorialDone === true;
    d.coached = count(raw.coached) ?? 0;
    return d;
  } catch {
    return fresh();
  }
}

/** The quests slice, checked (ids are checked against the quest list when used). */
function readQuests(q: Record<string, unknown>): QuestSave {
  const out = freshQuests();
  const id = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length < 40;
  out.done = strings(q.done).filter(id);
  out.keepsakes = strings(q.keepsakes).filter(id);
  if (q.times && typeof q.times === 'object' && !Array.isArray(q.times))
    for (const [k, v] of Object.entries(q.times)) if (count(v) !== null) out.times[k] = v as number;
  out.replayDay = count(q.replayDay) ?? 0;
  const one = (v: unknown): ActiveQuest | null => {
    const a = v as Record<string, unknown> | null;
    if (!a || typeof a !== 'object' || !id(a.id) || count(a.step) === null) return null;
    return { id: a.id as string, step: a.step as number, got: strings(a.got), replay: a.replay === true, day: count(a.day) ?? 0 };
  };
  out.active = one(q.active);
  // an older save on the way to Djadju with the plate: that step is one further on now
  if ((count(q.v) ?? 1) < 2 && out.active?.id === 'pierogi' && out.active.step >= 1) out.active.step++;
  const fa = q.active as Record<string, unknown> | null;
  if (out.active && fa?.friendly === true) {
    out.active.friendly = true;
    const r = one(fa.resume);
    out.active.resume = r && r.id !== out.active.id ? r : null;
  }
  // Dec 20: Djadju's Snore gives his pillow (the smiling pierogi is the opening quest's now); a save from before
  // has the pierogi for the snore: it becomes the pillow, and the pierogi stays only if that quest is done too
  if (out.done.includes('snore') && !out.keepsakes.includes('keep_pillow')) {
    if (!out.done.includes('pierogi')) out.keepsakes = out.keepsakes.filter((k) => k !== 'keep_pierogi');
    out.keepsakes.push('keep_pillow');
  }
  return out;
}

export const save: SaveData = read();

function clearToday() {
  save.elfFoundToday = false;
  save.squishiesToday = [];
  save.stationsToday = [];
  save.choreAt = {};
  save.jobsBonusToday = false;
  save.visitedToday = [];
  save.outingDoneToday = false;
}

if (params.day !== null && params.day >= 1 && params.day !== save.day) {
  save.day = Math.floor(params.day);
  clearToday();
}

let wiped = false;

export function writeSave() {
  if (params.nosave || wiped) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch { /* private mode or full storage: the game still plays */ }
}

/**
 * Start over (the title's Start over card, held for 2 s): the whole save goes, the tutorial flag with it, and
 * nothing is written again before the page reloads into day 1.
 */
export function resetSave() {
  wiped = true;
  try {
    localStorage.removeItem(KEY);
  } catch { /* private mode: nothing was stored */ }
}

/** Start the next morning. */
export function nextDay() {
  save.day++;
  clearToday();
  writeSave();
}

/**
 * A place's own slice of the save (JSON-safe values only). Missing keys are filled from `fresh`;
 * the place validates its own values. Change the returned object, then call writeSave().
 */
export function placeSave<T extends Record<string, unknown>>(id: string, fresh: T): T {
  const cur = (save.places[id] ??= {});
  for (const [k, v] of Object.entries(fresh)) if (!(k in cur)) cur[k] = v;
  return cur as T;
}
