// Progress in localStorage. One small JSON object; unknown or broken data falls back to a fresh start.
import { params } from './params';

const KEY = 'little-town-save-v1';

export interface SaveData {
  day: number;              // 1-based
  stars: number;
  squishies: number;
  elfFoundToday: boolean;
  squishiesToday: string[]; // squishy spot ids already collected today
}

const fresh = (): SaveData => ({ day: 1, stars: 0, squishies: 0, elfFoundToday: false, squishiesToday: [] });

function read(): SaveData {
  if (params.nosave) return fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return fresh();
    const d = fresh();
    if (Number.isInteger(raw.day) && raw.day >= 1) d.day = raw.day;
    if (Number.isInteger(raw.stars) && raw.stars >= 0) d.stars = raw.stars;
    if (Number.isInteger(raw.squishies) && raw.squishies >= 0) d.squishies = raw.squishies;
    d.elfFoundToday = raw.elfFoundToday === true;
    if (Array.isArray(raw.squishiesToday)) d.squishiesToday = raw.squishiesToday.filter((s: unknown) => typeof s === 'string');
    return d;
  } catch {
    return fresh();
  }
}

export const save: SaveData = read();

if (params.day !== null && params.day >= 1 && params.day !== save.day) {
  save.day = Math.floor(params.day);
  save.elfFoundToday = false;
  save.squishiesToday = [];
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
  save.elfFoundToday = false;
  save.squishiesToday = [];
  writeSave();
}
