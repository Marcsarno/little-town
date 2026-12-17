// School: the shapes of questions, pictures and skills. Pure data (no DOM, no three.js) so the
// question bank, the validator and the adaptive picker also run in node (tools/tests/school.mjs).

export type Subject = 'math' | 'reading';
export type Level = 1 | 2 | 3;

export type Coin = 'q' | 'd' | 'n' | 'p';
export const COIN_CENTS: Record<Coin, number> = { q: 25, d: 10, n: 5, p: 1 };
export const COIN_NAME: Record<Coin, string> = { q: 'quarter', d: 'dime', n: 'nickel', p: 'penny' };

/** Things drawn for counting, arrays and graphs (all drawn in SVG by pictures.ts). */
export type Item = 'ball' | 'treat' | 'dumpling' | 'star' | 'squishy' | 'apple' | 'heart' | 'flower';
export const ITEM_WORD: Record<Item, [string, string]> = {
  ball: ['tennis ball', 'tennis balls'],
  treat: ['dog treat', 'dog treats'],
  dumpling: ['dumpling', 'dumplings'],
  star: ['star', 'stars'],
  squishy: ['squishy', 'squishies'],
  apple: ['apple', 'apples'],
  heart: ['heart', 'hearts'],
  flower: ['flower', 'flowers'],
};

export type ShapeName = 'circle' | 'triangle' | 'square' | 'rectangle' | 'pentagon' | 'hexagon' | 'octagon' | 'trapezoid' | 'rhombus' | 'cube';

/** A picture: shown with a question, or as one of the answers. */
export type Pic =
  | { t: 'clock'; h: number; m: number }
  | { t: 'coins'; c: Coin[] }
  | { t: 'shape'; s: ShapeName }
  | { t: 'count'; item: Item; n: number }
  | { t: 'array'; item: Item; rows: number; cols: number }
  /** a shape cut into `parts` pieces (equal unless `unequal`), `shaded` of them coloured */
  | { t: 'share'; s: 'circle' | 'rect' | 'square'; parts: number; shaded: number; unequal?: boolean }
  /** place-value blocks: hundreds flats, tens rods, ones cubes */
  | { t: 'blocks'; h: number; tens: number; ones: number }
  /** a picture graph: one row per thing, `n` pictures each */
  | { t: 'graph'; title: string; rows: { label: string; item: Item; n: number }[] }
  /** bars lying on an inch / centimetre grid starting at 0 */
  | { t: 'lengths'; unit: 'in' | 'cm'; bars: { label: string; len: number; color: string }[] }
  /** dots in pairs, for even and odd */
  | { t: 'pairs'; n: number };

export interface Choice {
  text?: string;
  pic?: Pic;
}

/**
 * How a question is answered:
 *  - choice:  tap one of 2-4 big word / number buttons
 *  - picture: tap one of 2-4 pictures (clocks, shapes, coins, shares...)
 *  - order:   drag (or tap) word tiles into the right order; `choices` hold the words in the RIGHT order
 *  - coins:   tap coins from a tray to make `target` cents; `choices` hold the coin kinds on the tray
 */
export type Kind = 'choice' | 'picture' | 'order' | 'coins';

/** A fact the validator can recompute on its own (so a template can never mark a wrong answer right). */
export type Check =
  | { t: 'num'; v: number }                // the right choice's text is this number (other choices are other numbers)
  | { t: 'expr'; a: number; op: '+' | '-'; b: number }   // the answer is a op b
  | { t: 'seq'; v: number[]; blank: number } // skip counting: v must step evenly; the answer is v[blank]
  | { t: 'cents'; v: number }              // the right choice is v cents (text "45¢" or a coins picture)
  | { t: 'time'; h: number; m: number }    // the right choice shows / says this time
  | { t: 'cmp'; a: number; b: number }     // choices are > < =
  | { t: 'parity'; n: number }             // choices "even" / "odd"
  | { t: 'whichParity'; even: boolean }    // exactly one number choice is even (odd)
  | { t: 'blocks' }                        // answer = the number the blocks picture shows
  | { t: 'digit'; n: number; place: 1 | 10 | 100; value: boolean }  // the digit (or its value) in that place
  | { t: 'parts'; h: number; tens: number; ones: number }
  | { t: 'sum'; v: number[] }
  | { t: 'len'; which: 'longest' | 'shortest' | 'one' | 'diff' }      // from the lengths picture
  | { t: 'shape'; s: ShapeName }           // exactly one choice picture is this shape
  | { t: 'sides'; n: number }              // exactly one choice picture has n sides
  | { t: 'count'; of: 'sides' | 'corners' } // of the shape picture
  | { t: 'cut'; n: number }                // exactly one choice picture is cut into n equal parts
  | { t: 'shaded' }                        // the text answer names the shaded share of the picture
  | { t: 'graph'; q: 'count' | 'most' | 'fewest' | 'more' | 'total'; a?: string; b?: string }
  | { t: 'array'; q: 'rows' | 'cols' | 'add' | 'total' }
  | { t: 'abc' };                          // order question: the words are in ABC order

export interface Question {
  /** Stable id (hand-written: skill + number; templates: skill + their numbers), used for "seen this week". */
  id: string;
  skill: SkillId;
  level: Level;
  kind: Kind;
  prompt: string;
  /** A short story to read first (reading passages). */
  passage?: string;
  pic?: Pic;
  choices: Choice[];
  /** Index of the right choice (choice / picture). 0 for order and coins. */
  answer: number;
  /** coins: the amount to make, in cents */
  target?: number;
  hint: string;
  why: string;
  check?: Check;
}

export const MATH_SKILLS = [
  'add20', 'sub20', 'add100', 'sub100', 'skip', 'place', 'compare', 'evenodd',
  'time', 'coins', 'measure', 'shapes', 'shares', 'graph', 'arrays', 'word',
] as const;
export const READING_SKILLS = [
  'sight', 'phonics', 'rhyme', 'syllables', 'compound', 'affix', 'synant', 'parts',
  'plural', 'past', 'contract', 'fix', 'abc', 'build', 'context', 'passage',
] as const;
export type MathSkill = (typeof MATH_SKILLS)[number];
export type ReadingSkill = (typeof READING_SKILLS)[number];
export type SkillId = MathSkill | ReadingSkill;

export const subjectOf = (s: SkillId): Subject => ((MATH_SKILLS as readonly string[]).includes(s) ? 'math' : 'reading');

/** Friendly names (the parent's view in docs and the sticker screen). */
export const SKILL_NAME: Record<SkillId, string> = {
  add20: 'Adding within 20', sub20: 'Taking away within 20', add100: 'Adding within 100', sub100: 'Taking away within 100',
  skip: 'Skip counting', place: 'Place value', compare: 'Comparing numbers', evenodd: 'Even and odd',
  time: 'Telling time', coins: 'Counting coins', measure: 'Measuring', shapes: 'Shapes',
  shares: 'Equal shares', graph: 'Picture graphs', arrays: 'Arrays', word: 'Word problems',
  sight: 'Sight words', phonics: 'Phonics', rhyme: 'Rhymes', syllables: 'Syllables', compound: 'Compound words',
  affix: 'Prefixes and suffixes', synant: 'Synonyms and antonyms', parts: 'Nouns, verbs, adjectives',
  plural: 'Plurals', past: 'Past tense', contract: 'Contractions', fix: 'Fix the sentence', abc: 'ABC order',
  build: 'Build a sentence', context: 'Context clues', passage: 'Reading a story',
};

/**
 * How dark the screen goes in a fade between two pictures (recess, the class, a quest scene): never fully, so no
 * frame is ever a blank purple rectangle (the swap happens under a dim picture, not under nothing).
 */
export const FADE_PEAK = 0.85;
