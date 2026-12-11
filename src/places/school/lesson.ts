// A school visit is one short lesson: six questions, three reading and three math, picked from the
// question bank. Pure data (no DOM, no three.js) so the test and the node tools can use it too.
// This round only the questions that can be answered by tapping one of 2-4 words or numbers are used
// (pictures, coins and word tiles need the picture renderer: a next step, see docs/places/school.md).
import type { Rng } from '../../core/rng';
import { generate, hasTemplate, staticFor } from './questions';
import { shuffled } from './math-gen';
import { subjectOf, type Level, type Question, type SkillId, type Subject } from './types';

export const READING_POOL: SkillId[] = ['sight', 'phonics', 'rhyme', 'syllables', 'compound', 'affix', 'synant', 'parts', 'plural', 'past', 'contract', 'fix', 'context'];
export const MATH_POOL: SkillId[] = ['add20', 'sub20', 'add100', 'sub100', 'skip', 'compare', 'evenodd', 'place', 'word'];
export const LESSON_LENGTH = 6;

/** A question she can answer with a tap on a word or a number (no picture needed). */
export const isTappable = (q: Question | null): q is Question =>
  !!q && q.kind === 'choice' && !q.pic && q.choices.length >= 2 && q.choices.every((c) => c.text !== undefined && !c.pic);

/** One fresh question of a skill, at about this level, that she has not seen lately. */
export function pickQuestion(skill: SkillId, level: Level, seen: ReadonlySet<string>, rng: Rng): Question | null {
  const order: Level[] = [level, ...([1, 2, 3] as Level[]).filter((l) => l !== level)];
  for (const l of order) {
    const pool = staticFor(skill, l).filter((q) => isTappable(q) && !seen.has(q.id));
    const pools = [pool];
    if (hasTemplate(skill)) {
      const fresh: Question[] = [];
      for (let i = 0; i < 6; i++) {
        const q = generate(skill, l, rng);
        if (isTappable(q) && !seen.has(q.id)) fresh.push(q);
      }
      // templates make new numbers every time, so they come first
      pools.unshift(fresh);
    }
    for (const p of pools) if (p.length) return p[Math.floor(rng() * p.length)];
  }
  // everything of this skill has been seen: let her see an old one again
  const any = staticFor(skill, level).filter(isTappable);
  return any.length ? any[Math.floor(rng() * any.length)] : null;
}

export interface LessonLevels {
  reading: Level;
  math: Level;
}

/** Six questions: reading, math, reading, math, a short story, math. */
export function buildLesson(levels: LessonLevels, seen: ReadonlySet<string>, rng: Rng): Question[] {
  const reading = shuffled(rng, READING_POOL);
  const math = shuffled(rng, MATH_POOL);
  const plan: [Subject | 'story', number][] = [['reading', 0], ['math', 0], ['reading', 1], ['math', 1], ['story', 0], ['math', 2]];
  const out: Question[] = [];
  for (const [what, i] of plan) {
    const skill: SkillId = what === 'story' ? 'passage' : what === 'reading' ? reading[i] : math[i];
    const q = pickQuestion(skill, subjectOf(skill) === 'math' ? levels.math : levels.reading, seen, rng);
    if (q) out.push(q);
  }
  // a skill with nothing usable would leave the lesson short: top it up from the other skills
  for (const skill of [...reading, ...math]) {
    if (out.length >= LESSON_LENGTH) break;
    const q = pickQuestion(skill, levels.reading, seen, rng);
    if (q && !out.some((o) => o.id === q.id)) out.push(q);
  }
  return out.slice(0, LESSON_LENGTH);
}

/** Stars for a lesson: 3 for nearly all right at the first try, 2 for about half, 1 for finishing. */
export function starsFor(firstTry: number, total = LESSON_LENGTH): 1 | 2 | 3 {
  const k = total ? firstTry / total : 1;
  return k >= 0.8 ? 3 : k >= 0.5 ? 2 : 1;
}

/** Her level in a subject after a lesson: up after all right at the first try, down after one or none. */
export function nextLevel(level: Level, firstTry: number, of: number): Level {
  if (of > 0 && firstTry >= of) return Math.min(3, level + 1) as Level;
  if (of > 0 && firstTry <= 1) return Math.max(1, level - 1) as Level;
  return level;
}
