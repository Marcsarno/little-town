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
  stationTotals: Record<string, number>; // times each station was finished (replays included)
  plants: number[];         // growth stage 0..2 of each garden plant (station "water")
  wateredDay: number;       // the day the plants were last watered (0 = never)
  jobsBonusToday: boolean;  // today's three little jobs all done and the bonus given
  visitedToday: string[];   // places visited today (the day card ticks the outing)
  outingDoneToday: boolean; // she went out and came home today: evening light, good night offered
  places: Record<string, Record<string, unknown>>; // one free-form slice per place (see placeSave)
}

const fresh = (): SaveData => ({
  day: 1, stars: 0, squishies: 0, elfFoundToday: false, squishiesToday: [],
  stationsToday: [], stationTotals: {}, plants: new Array(PLANTS).fill(0), wateredDay: 0, jobsBonusToday: false, visitedToday: [], outingDoneToday: false, places: {},
});

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null);

function read(): SaveData {
  if (params.nosave) return fresh();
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
    return d;
  } catch {
    return fresh();
  }
}

export const save: SaveData = read();

function clearToday() {
  save.elfFoundToday = false;
  save.squishiesToday = [];
  save.stationsToday = [];
  save.jobsBonusToday = false;
  save.visitedToday = [];
  save.outingDoneToday = false;
}

if (params.day !== null && params.day >= 1 && params.day !== save.day) {
  save.day = Math.floor(params.day);
  clearToday();
}

export function writeSave() {
  if (params.nosave) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch { /* private mode or full storage: the game still plays */ }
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
