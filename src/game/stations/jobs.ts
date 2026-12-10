// "Today's little jobs": three stations a day, seeded by the day so a reload shows the same three,
// from three different rooms when possible, and never the same three two days running.
import { seeded, shuffle } from '../../core/rng';

export interface JobCandidate { id: string; room: string }

const PER_DAY = 3;

function pick(list: JobCandidate[], day: number, attempt: number): string[] {
  const rng = seeded(0x10b5 + day * 7919 + attempt * 104729);
  const order = shuffle(list, rng);
  const out: JobCandidate[] = [];
  for (const c of order) if (out.length < PER_DAY && !out.some((o) => o.room === c.room)) out.push(c);
  for (const c of order) if (out.length < PER_DAY && !out.includes(c)) out.push(c);   // fewer rooms than jobs
  return out.map((c) => c.id);
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** The jobs of a day (1-based). */
export function jobsForDay(list: JobCandidate[], day: number): string[] {
  const sorted = list.slice().sort((a, b) => a.id.localeCompare(b.id));
  if (sorted.length <= PER_DAY) return sorted.map((c) => c.id);
  let prev: string[] = [];
  let cur: string[] = [];
  for (let d = 1; d <= day; d++) {
    let attempt = 0;
    do cur = pick(sorted, d, attempt++);
    while (same(cur, prev) && attempt < 20);
    prev = cur;
  }
  return cur;
}
