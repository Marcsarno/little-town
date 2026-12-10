// The school question bank: 2nd-grade reading and math (US, Common Core in spirit), every item
// kind, short and about her world (Baxter, Lilah, Gumdrop, squishies, tennis, jiu-jitsu).
//   - Hand-written rows (sight words, phonics, context clues, stories, measuring and shape facts,
//     time and money facts, two-step word problems).
//   - Data tables that become questions (rhyme families, syllables, compound words, prefixes and
//     suffixes, synonym / antonym groups, parts of speech, plurals, past tense, contractions,
//     sentences to fix or build, ABC order). The validator re-derives these answers from the tables.
//   - Math templates with fresh numbers (math-gen.ts).
// The first option of a hand-written row is the right one; the card shuffles what it shows.
// Ids are stable (append new rows at the END of a list so old ids keep their meaning).
import { seeded, type Rng } from '../../core/rng';
import { GENERATORS, pick, shuffled } from './math-gen';
import { MATH_SKILLS, READING_SKILLS, type Choice, type Level, type Question, type SkillId } from './types';

type Row = [prompt: string, options: string[], hint: string, why: string];

const counters: Record<string, number> = {};
const nextId = (skill: string) => `${skill}:h${(counters[skill] = (counters[skill] ?? 0) + 1)}`;

/** A blank "___" filled with the answer (for the "why" of fill-in sentences). */
export const fill = (s: string, w: string) => s.replace('___', w);

function rows(skill: SkillId, level: Level, list: Row[], extra: Partial<Question> = {}): Question[] {
  return list.map(([prompt, opts, hint, why]) => ({
    id: nextId(skill), skill, level, kind: 'choice', prompt, choices: opts.map((text) => ({ text })), answer: 0, hint, why, ...extra,
  }));
}

/** Choices from a right answer and a pool of wrong ones (a fixed seed per question: the same every time). */
function mcFrom(seed: string, right: string, wrongPool: string[], n = 3): { choices: Choice[]; answer: number } {
  const rng = seeded(hash(seed));
  const wrongs = shuffled(rng, Array.from(new Set(wrongPool.filter((w) => w !== right)))).slice(0, n - 1);
  return { choices: [right, ...wrongs].map((text) => ({ text })), answer: 0 };
}

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// =================================================================== READING
// ------------------------------------------------------------------ sight words (Dolch 1st-2nd grade)
const SIGHT_ROWS: [Level, string, string[]][] = [
  [1, 'We stayed inside ___ it was raining.', ['because', 'which', 'those']],
  [1, 'Baxter ___ sleeps on my bed.', ['always', 'those', 'which']],
  [1, 'Please ___ your hands before dinner.', ['wash', 'wish', 'which']],
  [1, 'Lilah made a ___ and blew out the candles.', ['wish', 'wash', 'which']],
  [1, 'Will you ___ me a story?', ['tell', 'pull', 'green']],
  [1, 'I put on ___ of my shoes.', ['both', 'upon', 'why']],
  [1, 'This is the ___ day ever!', ['best', 'both', 'does']],
  [2, 'Where ___ Baxter hide his bone?', ['does', 'goes', 'very']],
  [1, 'Lilah ___ to bed at seven.', ['goes', 'does', 'found']],
  [1, 'Arianna ___ a squishy under the couch.', ['found', 'sing', 'those']],
  [1, 'Gumdrop ___ me a little note.', ['gave', 'goes', 'its']],
  [3, 'The dog wagged ___ tail.', ['its', "it's", 'us']],
  [2, "I don't know ___ squishy to pick.", ['which', 'wish', 'wash']],
  [1, '___ are you sad?', ['Why', 'Very', 'Upon']],
  [2, 'Once ___ a time, there was a tiny elf.', ['upon', 'very', 'pull']],
  [1, 'Thank you ___ much!', ['very', 'many', 'off']],
  [1, 'How ___ dumplings did you eat?', ['many', 'very', 'off']],
  [2, 'Turn ___ the light, please.', ['off', 'of', 'or']],
  [2, 'Do you want milk ___ juice?', ['or', 'off', 'our']],
  [1, 'It is ___ outside, so wear a coat.', ['cold', 'call', 'could']],
  [1, 'Please ___ me when you get home.', ['call', 'cold', 'sing']],
  [1, 'Arianna is a ___ runner.', ['fast', 'four', 'found']],
  [1, 'Who wants to go ___?', ['first', 'found', 'these']],
  [3, 'I ___ my name at the top of the page.', ['write', 'right', 'ride']],
  [3, 'Turn ___ at the big tree.', ['right', 'write', 'ride']],
  [2, '___ crayons are mine, and those are yours.', ['These', 'Upon', 'Does']],
  [3, 'The girls put on ___ coats.', ['their', 'there', "they're"]],
  [2, "Let's walk ___ the block.", ['around', 'always', 'those']],
  [1, 'Baxter, ___ the rope!', ['pull', 'full', 'sit']],
  [3, 'Mom will ___ a new ball for me.', ['buy', 'by', 'bye']],
  [1, 'Can you ___ a song with me?', ['sing', 'sit', 'sleep']],
  [2, 'We ___ go to school on Monday.', ['always', 'around', 'upon']],
  [2, 'I ___ like to play tennis today.', ['would', 'work', 'why']],
  [2, 'Dad goes to ___ in the morning.', ['work', 'would', 'which']],
  [3, 'Is that ball ___ or mine?', ['yours', 'your', "you're"]],
  [1, 'Baxter ran ___ fast!', ['very', 'upon', 'those']],
];
const sight: Question[] = SIGHT_ROWS.map(([level, prompt, opts]) => ({
  id: nextId('sight'), skill: 'sight', level, kind: 'choice', prompt, choices: opts.map((text) => ({ text })), answer: 0,
  hint: 'Read the sentence with each word. Which one makes sense?', why: fill(prompt, opts[0]),
}));

// ------------------------------------------------------------------ phonics
const phonics: Question[] = [
  ...rows('phonics', 1, [
    ['Which word has the same vowel sound as RAIN?', ['play', 'ran', 'ring'], 'Say RAIN slowly. Listen to the middle.', 'RAIN and PLAY both have the long a sound.'],
    ['Which word has the same vowel sound as TREE?', ['seat', 'ten', 'tip'], 'TREE has a long e, like "eee".', 'TREE and SEAT both say "eee".'],
    ['Which word has the same vowel sound as BOAT?', ['snow', 'bat', 'but'], 'BOAT says its long o.', 'BOAT and SNOW both have the long o sound.'],
    ['Which word has the same vowel sound as MOON?', ['spoon', 'man', 'mine'], 'MOON says "oo".', 'MOON and SPOON both say "oo".'],
    ['Which word has the same vowel sound as NIGHT?', ['pie', 'net', 'nut'], 'NIGHT has a long i.', 'NIGHT and PIE both have the long i sound.'],
    ['Which word has the long a sound?', ['cake', 'cat', 'cut'], 'Long a says its name: "ay".', 'CAKE says "ay". The silent e makes the a long.'],
    ['Which word has the long i sound?', ['kite', 'kit', 'cut'], 'Long i says its name: "eye".', 'KITE says "eye". The silent e makes the i long.'],
    ['Which word has the long o sound?', ['goat', 'got', 'gum'], 'Long o says its name.', 'In GOAT, the o and a work together to say long o.'],
    ['Which word has the short e sound?', ['bed', 'bead', 'bike'], 'Short e sounds like "eh".', 'BED has the short e sound, "eh".'],
    ['Which word starts like SHIP?', ['shoe', 'sip', 'chip'], 'Listen for "sh" at the start.', 'SHIP and SHOE both start with "sh".'],
    ['Which word starts like CHIN?', ['chair', 'car', 'sheep'], 'Listen for "ch" at the start.', 'CHIN and CHAIR both start with "ch".'],
    ['Which word starts with the letters TH?', ['think', 'tank', 'sink'], 'Look at the first two letters.', 'THINK starts with t and h.'],
    ['Which word starts with the letters WH?', ['when', 'wet', 'hen'], 'Look at the first two letters.', 'WHEN starts with w and h.'],
    ['Which word ends like DUCK?', ['sock', 'dug', 'sun'], 'DUCK ends with "ck".', 'DUCK and SOCK both end with "ck".'],
    ['Which word ends with SH?', ['fish', 'fist', 'fits'], 'Look at the last two letters.', 'FISH ends with s and h.'],
    ['Which word has a silent e at the end?', ['bike', 'bed', 'bus'], 'Look for an e you cannot hear.', 'BIKE ends in an e you do not say.'],
    ['Which word has a silent e?', ['home', 'hot', 'hen'], 'Look for an e at the very end.', 'HOME ends in a silent e. It makes the o long.'],
  ]),
  ...rows('phonics', 2, [
    ['Which word has two vowels together that make one sound?', ['boat', 'bat', 'bed'], 'Look for two vowels side by side.', 'In BOAT, o and a team up to say long o.'],
    ['Which word has the long u sound?', ['cube', 'cub', 'cab'], 'Long u says its name: "you".', 'CUBE says "you". The silent e makes the u long.'],
    ['Which word has the short o sound?', ['sock', 'soak', 'sake'], 'Short o sounds like "ah".', 'SOCK has the short o sound.'],
    ['Which word ends like SING?', ['king', 'kin', 'kit'], 'SING ends with "ng".', 'SING and KING both end with "ng".'],
    ['Which word ends with CH?', ['lunch', 'lump', 'luck'], 'Look at the last two letters.', 'LUNCH ends with c and h.'],
    ['A big boat on the sea is a ___ip. Which letters go in the blank?', ['sh', 'ch', 'wh'], 'Say the word: a big boat.', 'S-H makes SHIP.'],
    ['Baxter wants some ___eese. Which letters go in the blank?', ['ch', 'sh', 'th'], 'It is a yummy snack.', 'C-H makes CHEESE.'],
    ['Baxter takes a ba___ in the tub. Which letters go in the blank?', ['th', 'sh', 'ch'], 'You wash in it.', 'T-H makes BATH.'],
    ['Lilah ate her lun___. Which letters go in the blank?', ['ch', 'sh', 'th'], 'It is the meal in the middle of the day.', 'C-H makes LUNCH.'],
    ['Which word starts with the same sounds as FROG?', ['fruit', 'fog', 'rug'], 'Listen for "fr".', 'FROG and FRUIT both start with "fr".'],
    ['Which word starts with the same sounds as STAR?', ['stop', 'sap', 'tar'], 'Listen for "st".', 'STAR and STOP both start with "st".'],
    ['Which word starts with the same sounds as PLAY?', ['plum', 'pay', 'lay'], 'Listen for "pl".', 'PLAY and PLUM both start with "pl".'],
    ['Which word starts with the same sounds as SNOW?', ['snack', 'sock', 'nap'], 'Listen for "sn".', 'SNOW and SNACK both start with "sn".'],
    ['Which word starts with the same sounds as GRASS?', ['green', 'gas', 'rug'], 'Listen for "gr".', 'GRASS and GREEN both start with "gr".'],
    ['Which word starts with the same sounds as BLUE?', ['block', 'boat', 'log'], 'Listen for "bl".', 'BLUE and BLOCK both start with "bl".'],
    ['Which word starts with the same sounds as SLIDE?', ['sled', 'side', 'lid'], 'Listen for "sl".', 'SLIDE and SLED both start with "sl".'],
    ['Which word starts with the same sounds as DRUM?', ['dress', 'dog', 'run'], 'Listen for "dr".', 'DRUM and DRESS both start with "dr".'],
    ['Which word ends with the same sounds as JUMP?', ['lamp', 'jam', 'cap'], 'Listen for "mp" at the end.', 'JUMP and LAMP both end with "mp".'],
    ['Which word ends with the same sounds as NEST?', ['fast', 'net', 'fan'], 'Listen for "st" at the end.', 'NEST and FAST both end with "st".'],
    ['Which word ends with the same sounds as HAND?', ['pond', 'hat', 'pod'], 'Listen for "nd" at the end.', 'HAND and POND both end with "nd".'],
    ['Add an e to the end of HOP. What word do you make?', ['hope', 'hoop', 'hip'], 'The e makes the o say its name.', 'HOP + e = HOPE.'],
    ['Add an e to the end of KIT. What word do you make?', ['kite', 'kitten', 'kick'], 'The e makes the i say its name.', 'KIT + e = KITE.'],
    ['Add an e to the end of CAP. What word do you make?', ['cape', 'cop', 'cup'], 'The e makes the a say its name.', 'CAP + e = CAPE.'],
    ['Add an e to the end of TUB. What word do you make?', ['tube', 'tab', 'tug'], 'The e makes the u say its name.', 'TUB + e = TUBE.'],
    ['Add an e to the end of PIN. What word do you make?', ['pine', 'pan', 'pen'], 'The e makes the i say its name.', 'PIN + e = PINE.'],
    ['Which word has a silent e?', ['cute', 'cut', 'cup'], 'Look for an e at the very end.', 'CUTE ends in a silent e.'],
  ]),
  ...rows('phonics', 3, [
    ['Take away the e from NOTE. What word is left?', ['not', 'nut', 'net'], 'Without the e, the o is short.', 'NOTE without the e is NOT.'],
    ['Take away the e from SLIDE. What word is left?', ['slid', 'sled', 'sold'], 'Without the e, the i is short.', 'SLIDE without the e is SLID.'],
    ['Which word has the same vowel sound as CAR?', ['star', 'cat', 'cut'], 'Listen for "ar".', 'CAR and STAR both have the "ar" sound.'],
    ['Which word has the same vowel sound as BIRD?', ['her', 'bad', 'bud'], 'Listen for "er".', 'BIRD and HER both make the "er" sound.'],
    ['Which word has the same vowel sound as FORK?', ['corn', 'fox', 'fan'], 'Listen for "or".', 'FORK and CORN both have the "or" sound.'],
    ['Which word is spelled right?', ['train', 'trane', 'trayn'], 'The long a in the middle is spelled ai.', 'TRAIN is spelled t-r-a-i-n.'],
    ['Which word is spelled right?', ['green', 'grean', 'grene'], 'The long e is spelled ee.', 'GREEN is spelled g-r-e-e-n.'],
    ['Which word is spelled right?', ['light', 'lite', 'lihgt'], 'The long i is spelled igh.', 'LIGHT is spelled l-i-g-h-t.'],
    ['Which word is spelled right?', ['play', 'plai', 'plae'], 'At the end of a word, long a is often ay.', 'PLAY is spelled p-l-a-y.'],
    ['Which word is spelled right?', ['boat', 'bote', 'boht'], 'The long o here is spelled oa.', 'BOAT is spelled b-o-a-t.'],
    ['Which word is spelled right?', ['snow', 'sno', 'snoa'], 'The long o at the end is spelled ow.', 'SNOW is spelled s-n-o-w.'],
  ]),
];

// ------------------------------------------------------------------ rhymes (families that sound alike; level 3 has different spellings)
export const RHYME_FAMILIES: [Level, string[]][] = [
  [1, ['cat', 'hat', 'bat', 'mat', 'sat']],
  [1, ['dog', 'log', 'frog', 'jog']],
  [1, ['bug', 'rug', 'hug', 'mug']],
  [1, ['hen', 'ten', 'pen', 'men']],
  [1, ['top', 'hop', 'mop', 'pop']],
  [1, ['pin', 'fin', 'win', 'chin']],
  [2, ['cake', 'lake', 'bake', 'snake', 'rake']],
  [2, ['ring', 'sing', 'king', 'wing', 'swing']],
  [2, ['bell', 'shell', 'well', 'yell']],
  [2, ['tail', 'mail', 'nail', 'sail', 'snail']],
  [2, ['sock', 'rock', 'clock', 'lock', 'block']],
  [2, ['jump', 'bump', 'lump', 'pump']],
  [3, ['night', 'light', 'kite', 'bite', 'white']],
  [3, ['blue', 'shoe', 'two', 'zoo', 'glue']],
  [3, ['tree', 'sea', 'key', 'bee', 'me']],
  [3, ['chair', 'bear', 'pear', 'hair']],
  [3, ['snow', 'toe', 'go', 'grow']],
  [3, ['rain', 'plane', 'train', 'cane']],
];
const rhyme: Question[] = [];
RHYME_FAMILIES.forEach(([level, fam], fi) => {
  fam.forEach((w, k) => {
    const right = fam[(k + 1 + (hash(w) % (fam.length - 1))) % fam.length];
    const others = RHYME_FAMILIES.filter((_, j) => j !== fi).flatMap(([, f]) => f);
    const { choices, answer } = mcFrom('rhyme' + w, right, others);
    rhyme.push({
      id: `rhyme:${w}`, skill: 'rhyme', level, kind: 'choice', prompt: `Which word rhymes with ${w.toUpperCase()}?`, choices, answer,
      hint: 'Rhymes sound the same at the end. Say each one with ' + w.toUpperCase() + '.',
      why: `${w.toUpperCase()} and ${right.toUpperCase()} sound the same at the end.`,
    });
  });
});

// ------------------------------------------------------------------ syllables (hyphens mark the claps)
export const SYLLABLE_WORDS = [
  'dog', 'ball', 'jump', 'school', 'friend', 'tree', 'cake', 'shoe', 'frog', 'play', 'bike', 'sun',
  'Bax-ter', 'ten-nis', 'pup-py', 'rab-bit', 'pen-cil', 'gar-den', 'sis-ter', 'hap-py', 'win-dow', 'kit-ten', 'mon-key',
  'piz-za', 'dump-ling', 'cup-cake', 're-cess', 'teach-er', 'squish-y',
  'ba-na-na', 'el-e-phant', 'but-ter-fly', 'to-ma-to', 'oc-to-pus', 'di-no-saur', 'um-brel-la', 'ham-bur-ger',
  'kan-ga-roo', 'bi-cy-cle', 'Sat-ur-day', 'won-der-ful', 'la-dy-bug', 'com-put-er', 'De-cem-ber', 'gin-ger-bread',
  'wa-ter-mel-on', 'cat-er-pil-lar', 'al-li-ga-tor', 'hel-i-cop-ter', 'A-ri-an-na', 'mac-a-ro-ni', 'kin-der-gar-ten', 'av-o-ca-do',
];
const syllables: Question[] = SYLLABLE_WORDS.map((h) => {
  const word = h.replace(/-/g, '');
  const n = h.split('-').length;
  const level: Level = n <= 2 ? 1 : n === 3 ? 2 : 3;
  const opts = [n, n === 1 ? 2 : n - 1, n === 4 ? 2 : n + 1].map(String);
  if (n === 1) opts[2] = '3';
  return {
    id: `syllables:${word.toLowerCase()}`, skill: 'syllables', level, kind: 'choice', prompt: `How many syllables (claps) are in ${word.toUpperCase()}?`,
    choices: opts.map((text) => ({ text })), answer: 0, hint: 'Clap as you say the word slowly.', why: `${h}: ${n} clap${n > 1 ? 's' : ''}.`,
  };
});

// ------------------------------------------------------------------ compound words
export const COMPOUNDS: [string, string][] = [
  ['sun', 'flower'], ['rain', 'bow'], ['foot', 'ball'], ['cup', 'cake'], ['butter', 'fly'], ['snow', 'man'], ['bed', 'room'],
  ['back', 'pack'], ['pan', 'cake'], ['star', 'fish'], ['tooth', 'brush'], ['play', 'ground'], ['class', 'room'], ['dog', 'house'],
  ['sea', 'shell'], ['gold', 'fish'], ['bath', 'tub'], ['lady', 'bug'], ['air', 'plane'], ['home', 'work'], ['jelly', 'fish'],
  ['pop', 'corn'], ['note', 'book'], ['mail', 'box'], ['door', 'bell'], ['hair', 'brush'], ['sand', 'box'], ['rain', 'coat'],
  ['fire', 'fly'], ['sun', 'shine'], ['snow', 'ball'], ['bed', 'time'], ['birth', 'day'],
];
export const NOT_COMPOUND = ['happy', 'puppy', 'purple', 'little', 'apple', 'tiger', 'yellow', 'sister', 'tennis', 'music', 'lemon', 'zebra', 'spider', 'bubble', 'giant', 'monster'];
const compound: Question[] = [];
COMPOUNDS.forEach(([a, b]) => {
  const w = a + b;
  const share = COMPOUNDS.filter(([x, y]) => (x === a || y === b || x === b || y === a) && x + y !== w).map(([x, y]) => x + y);
  const pool = [...share, ...share, ...COMPOUNDS.map(([x, y]) => x + y)];
  const rng = seeded(hash('cmp' + w));
  const wrongs = Array.from(new Set(pool.filter((x) => x !== w))).slice(0, 4);
  const two = shuffled(rng, wrongs).slice(0, 2);
  compound.push({
    id: `compound:join:${w}`, skill: 'compound', level: 1, kind: 'choice', prompt: `${a} + ${b} = ?`,
    choices: [w, ...two].map((text) => ({ text })), answer: 0, hint: `Put ${a.toUpperCase()} and ${b.toUpperCase()} together.`, why: `${a} + ${b} makes ${w}.`,
  });
  const { choices, answer } = mcFrom('cmp2' + w, w, NOT_COMPOUND);
  compound.push({
    id: `compound:find:${w}`, skill: 'compound', level: 2, kind: 'choice', prompt: 'Which word is made of two smaller words?', choices, answer,
    hint: 'Look for a word you can cut into two real words.', why: `${w.toUpperCase()} is ${a} + ${b}.`,
  });
});

// ------------------------------------------------------------------ prefixes and suffixes
export const AFFIXES: { part: 'un' | 're' | 'ful' | 'less'; bases: string[] }[] = [
  { part: 'un', bases: ['happy', 'kind', 'safe', 'fair', 'even', 'lucky', 'tidy', 'true'] },
  { part: 're', bases: ['play', 'read', 'fill', 'build', 'tell', 'write', 'use', 'paint'] },
  { part: 'ful', bases: ['help', 'care', 'joy', 'color', 'play', 'thank', 'hope', 'cheer'] },
  { part: 'less', bases: ['care', 'fear', 'end', 'sleep', 'spot', 'harm'] },
];
export const affixWord = (part: string, base: string) => (part === 'un' || part === 're' ? part + base : base + part);
export const affixMeaning = (part: string, base: string) =>
  part === 'un' ? `not ${base}` : part === 're' ? `${base} again` : part === 'ful' ? `full of ${base}` : `without ${base}`;
const AFFIX_WRONG: Record<string, (b: string) => string[]> = {
  un: (b) => [`very ${b}`, `${b} again`],
  re: (b) => [`not ${b}`, `${b} one time`],
  ful: (b) => [`without ${b}`, `${b} again`],
  less: (b) => [`full of ${b}`, `${b} again`],
};
const affix: Question[] = [];
for (const { part, bases } of AFFIXES) {
  for (const base of bases) {
    const w = affixWord(part, base), m = affixMeaning(part, base);
    const p = part === 'un' || part === 're' ? `${part}-` : `-${part}`;
    affix.push({
      id: `affix:mean:${w}`, skill: 'affix', level: part === 'un' || part === 're' ? 1 : 2, kind: 'choice', prompt: `What does ${w.toUpperCase()} mean?`,
      choices: [m, ...AFFIX_WRONG[part](base)].map((text) => ({ text })), answer: 0,
      hint: `${p} means "${affixMeaning(part, 'something').replace('something', '...')}".`, why: `${w} = ${part === 'un' || part === 're' ? `${part} + ${base}` : `${base} + ${part}`}: ${m}.`,
    });
  }
  for (const base of bases.slice(0, 4)) {
    const w = affixWord(part, base);
    const others = bases.filter((b) => b !== base).map((b) => affixWord(part, b));
    const { choices, answer } = mcFrom('aff2' + w, w, others);
    affix.push({
      id: `affix:find:${w}`, skill: 'affix', level: 3, kind: 'choice', prompt: `Which word means "${affixMeaning(part, base)}"?`, choices, answer,
      hint: `Look for the word ${base.toUpperCase()} inside.`, why: `${w} means ${affixMeaning(part, base)}.`,
    });
  }
}

// ------------------------------------------------------------------ synonyms and antonyms
export const WORD_GROUPS: Record<string, string[]> = {
  big: ['big', 'large', 'huge'], small: ['small', 'little', 'tiny'], happy: ['happy', 'glad', 'cheerful'], sad: ['sad', 'unhappy'],
  fast: ['fast', 'quick'], slow: ['slow'], start: ['start', 'begin'], end: ['end', 'finish'], shut: ['shut', 'close'], open: ['open'],
  loud: ['loud', 'noisy'], quiet: ['quiet', 'silent'], scared: ['scared', 'afraid'], brave: ['brave', 'bold'], tired: ['tired', 'sleepy'],
  awake: ['awake'], tidy: ['tidy', 'neat'], messy: ['messy'], wet: ['wet', 'soaked'], dry: ['dry'], full: ['full'], empty: ['empty'],
  hot: ['hot'], cold: ['cold', 'chilly'], laugh: ['laugh', 'giggle'], cry: ['cry', 'sob'], smile: ['smile', 'grin'], gift: ['gift', 'present'],
  throw: ['throw', 'toss'], jump: ['jump', 'hop', 'leap'], shout: ['shout', 'yell'], smart: ['smart', 'clever'], kind: ['kind', 'nice', 'friendly'],
  rock: ['rock', 'stone'], pick: ['pick', 'choose'], push: ['push'], pull: ['pull'], top: ['top'], bottom: ['bottom'], day: ['day'],
  night: ['night'], up: ['up'], down: ['down'], first: ['first'], last: ['last'], early: ['early'], late: ['late'], give: ['give'], take: ['take'],
};
export const OPPOSITES: [string, string][] = [
  ['big', 'small'], ['happy', 'sad'], ['fast', 'slow'], ['start', 'end'], ['shut', 'open'], ['loud', 'quiet'], ['scared', 'brave'],
  ['tired', 'awake'], ['tidy', 'messy'], ['wet', 'dry'], ['full', 'empty'], ['hot', 'cold'], ['laugh', 'cry'], ['push', 'pull'],
  ['top', 'bottom'], ['day', 'night'], ['up', 'down'], ['first', 'last'], ['early', 'late'], ['give', 'take'],
];
export const groupOf = (w: string) => Object.keys(WORD_GROUPS).find((g) => WORD_GROUPS[g].includes(w))!;
const oppositeGroup = (g: string) => OPPOSITES.find(([a, b]) => a === g || b === g)?.find((x) => x !== g) ?? null;
const synant: Question[] = [];
for (const [g, words] of Object.entries(WORD_GROUPS)) {
  const opp = oppositeGroup(g);
  const unrelated = Object.keys(WORD_GROUPS).filter((x) => x !== g && x !== opp).flatMap((x) => WORD_GROUPS[x]);
  for (const w of words) {
    if (words.length > 1) {
      const right = words.filter((x) => x !== w)[hash(w) % (words.length - 1)];
      const { choices, answer } = mcFrom('syn' + w, right, unrelated);
      synant.push({
        id: `synant:syn:${w}`, skill: 'synant', level: 2, kind: 'choice', prompt: `Which word means the same as ${w.toUpperCase()}?`, choices, answer,
        hint: 'Words that mean the same are synonyms. Try each one in place of ' + w.toUpperCase() + '.', why: `${w.toUpperCase()} and ${right.toUpperCase()} mean the same thing.`,
      });
    }
    if (opp) {
      const ow = WORD_GROUPS[opp];
      const right = ow[hash(w + 'o') % ow.length];
      const sameAs = words.filter((x) => x !== w);
      const tricky = sameAs.length > 0;
      const rng = seeded(hash('ant' + w));
      const wrongs = tricky ? [pick(rng, sameAs), pick(rng, unrelated)] : shuffled(rng, unrelated).slice(0, 2);
      synant.push({
        id: `synant:ant:${w}`, skill: 'synant', level: tricky ? 3 : 1, kind: 'choice', prompt: `Which word is the opposite of ${w.toUpperCase()}?`,
        choices: [right, ...wrongs].map((text) => ({ text })), answer: 0,
        hint: 'Opposites are as different as can be, like up and down.', why: `${w.toUpperCase()} and ${right.toUpperCase()} are opposites.`,
      });
    }
  }
}

// ------------------------------------------------------------------ nouns, verbs, adjectives
/** [sentence, a noun, the verb, the adjective] - each word appears once in its sentence. */
export const POS_SENTENCES: [string, string, string, string][] = [
  ['Baxter ran to the big park.', 'park', 'ran', 'big'],
  ['Lilah hugs her soft squishy.', 'squishy', 'hugs', 'soft'],
  ['The tall coach throws the ball.', 'coach', 'throws', 'tall'],
  ['Arianna ate a warm dumpling.', 'dumpling', 'ate', 'warm'],
  ['The tiny elf hides in a box.', 'box', 'hides', 'tiny'],
  ['A happy dog wags its tail.', 'dog', 'wags', 'happy'],
  ['Mom bakes yummy cookies.', 'cookies', 'bakes', 'yummy'],
  ['The red bird sings in a tree.', 'bird', 'sings', 'red'],
  ['Dad reads a funny book.', 'book', 'reads', 'funny'],
  ['The little hamster sleeps in the hay.', 'hamster', 'sleeps', 'little'],
  ['Arianna kicks the blue ball.', 'ball', 'kicks', 'blue'],
  ['The cold wind blew the leaves.', 'wind', 'blew', 'cold'],
  ['Lilah paints a pretty flower.', 'flower', 'paints', 'pretty'],
  ['The fast rabbit hops away.', 'rabbit', 'hops', 'fast'],
  ['Baxter chews a long stick.', 'stick', 'chews', 'long'],
  ['The teacher writes on the white board.', 'teacher', 'writes', 'white'],
  ['The silly girls jump over the rope.', 'rope', 'jump', 'silly'],
  ['A shiny star sits on the tree.', 'star', 'sits', 'shiny'],
  ['Gumdrop wears a pointy hat.', 'hat', 'wears', 'pointy'],
  ['The sleepy baby yawns.', 'baby', 'yawns', 'sleepy'],
  ['We swim in the cool pool.', 'pool', 'swim', 'cool'],
  ['The brave girl climbs the ladder.', 'ladder', 'climbs', 'brave'],
  ['Grandma knits a cozy hat.', 'Grandma', 'knits', 'cozy'],
  ['The noisy truck stops at our house.', 'truck', 'stops', 'noisy'],
];
const POS_ASK = [
  { role: 1, level: 1 as Level, prompt: 'Which word is a noun (a person, place or thing)?', name: 'noun', hint: 'A noun is a person, place or thing.' },
  { role: 2, level: 2 as Level, prompt: 'Which word is a verb (an action word)?', name: 'verb', hint: 'A verb is something you can do.' },
  { role: 3, level: 3 as Level, prompt: 'Which word is an adjective (it tells about a noun)?', name: 'adjective', hint: 'An adjective tells what something is like.' },
];
const parts: Question[] = [];
POS_SENTENCES.forEach((row, i) => {
  for (const a of POS_ASK) {
    const right = row[a.role];
    parts.push({
      id: `parts:${i}:${a.name}`, skill: 'parts', level: a.level, kind: 'choice', prompt: a.prompt, passage: row[0],
      choices: [right, ...[1, 2, 3].filter((r) => r !== a.role).map((r) => row[r])].map((text) => ({ text })), answer: 0,
      hint: a.hint, why: `"${right}" is ${a.name === 'adjective' ? 'an' : 'a'} ${a.name}.`,
    });
  }
});

// ------------------------------------------------------------------ plurals
export const PLURALS: [string, string, string, string, 's' | 'es' | 'ies' | 'odd'][] = [
  ['dog', 'dogs', 'doges', 'dogies', 's'], ['cat', 'cats', 'cates', 'caties', 's'], ['ball', 'balls', 'balles', 'ballies', 's'],
  ['star', 'stars', 'stares', 'staries', 's'], ['frog', 'frogs', 'froges', 'frogies', 's'], ['sock', 'socks', 'sockes', 'sockies', 's'],
  ['box', 'boxes', 'boxs', 'boxies', 'es'], ['bus', 'buses', 'buss', 'busies', 'es'], ['dish', 'dishes', 'dishs', 'dishies', 'es'],
  ['fox', 'foxes', 'foxs', 'foxies', 'es'], ['lunch', 'lunches', 'lunchs', 'lunchies', 'es'], ['peach', 'peaches', 'peachs', 'peachies', 'es'],
  ['baby', 'babies', 'babys', 'babyes', 'ies'], ['puppy', 'puppies', 'puppys', 'puppyes', 'ies'], ['bunny', 'bunnies', 'bunnys', 'bunnyes', 'ies'],
  ['berry', 'berries', 'berrys', 'berryes', 'ies'], ['story', 'stories', 'storys', 'storyes', 'ies'], ['penny', 'pennies', 'pennys', 'pennyes', 'ies'],
  ['mouse', 'mice', 'mouses', 'mices', 'odd'], ['foot', 'feet', 'foots', 'feets', 'odd'], ['tooth', 'teeth', 'tooths', 'teeths', 'odd'],
  ['child', 'children', 'childs', 'childrens', 'odd'], ['man', 'men', 'mans', 'mens', 'odd'], ['goose', 'geese', 'gooses', 'geeses', 'odd'],
  ['sheep', 'sheep', 'sheeps', 'sheepies', 'odd'], ['leaf', 'leaves', 'leafs', 'leafes', 'odd'],
];
const PLURAL_HINT = {
  s: 'Most words just add s.', es: 'Words that end in x, s, sh or ch add es.',
  ies: 'If a word ends in a consonant and y, change the y to i and add es.', odd: 'This word changes in a special way. Which one sounds right?',
};
const plural: Question[] = PLURALS.map(([one, many, w1, w2, rule]) => ({
  id: `plural:${one}`, skill: 'plural', level: rule === 's' ? 1 : rule === 'odd' ? 3 : 2, kind: 'choice',
  prompt: `One ${one}, two ___.`, choices: [many, w1, w2].map((text) => ({ text })), answer: 0,
  hint: PLURAL_HINT[rule], why: `One ${one}, two ${many}.`,
}));

// ------------------------------------------------------------------ past tense
const PAST_ROWS: [Level, string, string, string, string][] = [
  [1, 'Yesterday, Arianna ___ rope at recess.', 'jumped', 'jumps', 'jumping'],
  [1, 'Last night, Lilah ___ with her blocks.', 'played', 'plays', 'playing'],
  [1, 'Yesterday, Baxter ___ at the mail truck.', 'barked', 'barks', 'barking'],
  [1, 'Last week, we ___ a big cake.', 'baked', 'bakes', 'baking'],
  [1, 'Yesterday, Dad ___ the car.', 'washed', 'washes', 'washing'],
  [1, 'This morning, the kids ___ to the bus.', 'walked', 'walks', 'walking'],
  [2, 'Yesterday, the bunny ___ over the log.', 'hopped', 'hoped', 'hops'],
  [2, 'Last night, Lilah ___ because she was tired.', 'cried', 'cryed', 'cries'],
  [2, 'Yesterday, Baxter ___ the ball to me.', 'carried', 'carryed', 'carries'],
  [2, 'At the show, the class ___ for us.', 'clapped', 'claped', 'claps'],
  [2, 'This morning, Arianna ___ her spoon.', 'dropped', 'droped', 'drops'],
  [2, 'Yesterday, we ___ goodbye to Grandma.', 'waved', 'waveed', 'waves'],
  [3, 'Yesterday, Baxter ___ in the park.', 'ran', 'runned', 'runs'],
  [3, 'Last night, we ___ dumplings.', 'ate', 'eated', 'eats'],
  [3, 'Yesterday, Arianna ___ a squishy at the store.', 'saw', 'seen', 'sees'],
  [3, 'Last week, Lilah ___ to the zoo.', 'went', 'goed', 'goes'],
  [3, 'Yesterday, I ___ in the pool.', 'swam', 'swimmed', 'swims'],
  [3, 'Last night, Gumdrop ___ a note.', 'wrote', 'writed', 'writes'],
  [3, 'Yesterday, the girls ___ a song.', 'sang', 'singed', 'sings'],
  [3, 'This morning, I ___ my lost sock.', 'found', 'finded', 'finds'],
  [3, 'Yesterday, Baxter ___ the ball.', 'caught', 'catched', 'catches'],
  [3, 'Last week, Arianna ___ her bike.', 'rode', 'rided', 'rides'],
  [3, 'Yesterday, Mom ___ me a hug.', 'gave', 'gived', 'gives'],
  [3, 'Last night, Lilah ___ a cat.', 'drew', 'drawed', 'draws'],
  [3, 'Yesterday, we ___ at the big table.', 'sat', 'sitted', 'sits'],
];
const past: Question[] = PAST_ROWS.map(([level, prompt, a, b, c], i) => ({
  id: `past:${i}`, skill: 'past', level, kind: 'choice', prompt, choices: [a, b, c].map((text) => ({ text })), answer: 0,
  hint: level === 1 ? 'It already happened. Many words add -ed.' : level === 2 ? 'Watch the spelling when you add -ed.' : 'This word changes in a special way. Which one sounds right?',
  why: fill(prompt, a),
}));

// ------------------------------------------------------------------ contractions
export const CONTRACTIONS: [string, string, string][] = [
  ['do not', "don't", "do'nt"], ['can not', "can't", "ca'nt"], ['is not', "isn't", "is'nt"], ['I am', "I'm", "Im'"],
  ['it is', "it's", 'its'], ['she is', "she's", "shes'"], ['we are', "we're", 'were'], ['they are', "they're", 'their'],
  ['you are', "you're", 'your'], ['let us', "let's", "lets'"], ['I will', "I'll", "Il'l"], ['we will', "we'll", 'well'],
  ['did not', "didn't", "did'nt"], ['was not', "wasn't", "was'nt"], ['have not', "haven't", "have'nt"], ['are not', "aren't", "are'nt"],
  ['I have', "I've", "Iv'e"], ['that is', "that's", "thats'"], ['does not', "doesn't", "does'nt"], ['he is', "he's", "hes'"],
];
const contract: Question[] = [];
CONTRACTIONS.forEach(([long, short, bad], i) => {
  const otherShort = CONTRACTIONS[(i + 3) % CONTRACTIONS.length][1];
  contract.push({
    id: `contract:short:${long}`, skill: 'contract', level: 2, kind: 'choice', prompt: `What is the short way to write ${long.toUpperCase()}?`,
    choices: [short, bad, otherShort].map((text) => ({ text })), answer: 0,
    hint: 'The apostrophe takes the place of the missing letters.', why: `${long} = ${short}.`,
  });
  const { choices, answer } = mcFrom('con' + long, long, CONTRACTIONS.map((r) => r[0]));
  contract.push({
    id: `contract:long:${long}`, skill: 'contract', level: 1, kind: 'choice', prompt: `${short.toUpperCase()} is a short way to write:`, choices, answer,
    hint: 'Put the missing letters back.', why: `${short} = ${long}.`,
  });
});

// ------------------------------------------------------------------ fix the sentence (capitals, end marks, names)
export const NAMES = ['Arianna', 'Lilah', 'Baxter', 'Gumdrop', 'Mom', 'Dad', 'Grandma', 'Monday', 'Friday', 'Saturday', 'Peanut', 'Maya'];
export const FIX_SENTENCES = [
  'Baxter likes to chew sticks.', 'Where is my tennis racket?', 'Lilah and I built a fort.', 'Can we go to the park?',
  'Arianna has a white belt.', 'Gumdrop hid in the cookie jar.', 'Do you want to play tag?', 'My teacher read us a book.',
  'Is it time for recess?', 'We had dumplings for dinner.', 'I lost my first tooth.', 'What is your best squishy?',
  'Mom and Dad came to my class.', 'Baxter barks at the mail truck.', 'Who wants to jump rope?', 'On Monday we go to the library.',
  'Arianna hit the ball over the net.', 'How many stripes do you have?', 'The hamster runs on his wheel.', 'Why is the sky blue?',
  'I can tie my own shoes.', 'Lilah likes pink shoes.', 'Are you coming to my party?', 'Grandma makes the best soup.',
];
/** Does a sentence start with a capital, end with the right mark and keep names (and I) capitalised? */
export function wellWritten(s: string, question: boolean) {
  if (!/^[A-Z]/.test(s)) return false;
  if (!s.endsWith(question ? '?' : '.')) return false;
  const words = s.replace(/[.?!,]/g, '').split(' ');
  if (words.some((w) => w === 'i')) return false;
  return !words.some((w) => NAMES.some((n) => n.toLowerCase() === w));
}
const fix: Question[] = FIX_SENTENCES.map((s, i) => {
  const q = s.endsWith('?');
  const body = s.slice(0, -1);
  const variants: { text: string; why: string }[] = [];
  variants.push({ text: s[0].toLowerCase() + s.slice(1), why: 'a capital letter at the start' });
  variants.push({ text: body, why: 'an end mark' });
  variants.push({ text: body + (q ? '.' : '?'), why: q ? 'a question mark' : 'a period' });
  const inner = body.split(' ').slice(1).find((w) => NAMES.includes(w) || w === 'I');
  if (inner) variants.push({ text: s.replace(' ' + inner + ' ', ' ' + inner.toLowerCase() + ' ').replace(' ' + inner + (q ? '?' : '.'), ' ' + inner.toLowerCase() + (q ? '?' : '.')), why: 'capital letters for names' });
  const rng = seeded(hash('fix' + s));
  const two = shuffled(rng, variants.filter((v) => v.text !== s)).slice(0, 2);
  return {
    id: `fix:${i}`, skill: 'fix', level: inner ? 3 : q ? 2 : 1, kind: 'choice', prompt: 'Which sentence is written the right way?',
    choices: [s, ...two.map((v) => v.text)].map((text) => ({ text })), answer: 0,
    hint: q ? 'Check the capital letter at the start. Is it asking something?' : 'Check the capital letter at the start and the mark at the end.',
    why: q ? 'It starts with a capital and asks a question, so it ends with a question mark.' : 'It starts with a capital letter and ends with a period.',
  };
});

// ------------------------------------------------------------------ ABC order (drag the words)
export const ABC_WORDS = ['apple', 'ball', 'cake', 'dog', 'egg', 'frog', 'goat', 'hat', 'ice', 'jam', 'kite', 'lamp', 'moon', 'nest', 'owl',
  'pig', 'queen', 'rug', 'sun', 'tree', 'van', 'web', 'yarn', 'zoo'];
const ABC_SAME: string[][] = [
  ['bag', 'bed', 'bike', 'box', 'bus'], ['cat', 'city', 'clock', 'cup', 'crab'], ['sock', 'star', 'sun', 'sled', 'swing'],
  ['tree', 'toy', 'tent', 'tiger', 'tub'], ['map', 'milk', 'moon', 'mud', 'mess'], ['pen', 'pig', 'pot', 'puppy', 'plum'],
];
const abc: Question[] = [];
for (const level of [1, 2, 3] as Level[]) {
  const rng = seeded(1000 + level);
  for (let k = 0; k < 12; k++) {
    let words: string[];
    if (level < 3) words = shuffled(rng, ABC_WORDS).slice(0, level === 1 ? 3 : 4);
    else {
      const g = ABC_SAME[k % ABC_SAME.length];
      words = shuffled(rng, g).slice(0, k < 6 ? 3 : 2);
      if (words.length === 2) words.push(pick(rng, ABC_WORDS.filter((w) => w[0] !== g[0][0])));
    }
    const sorted = words.slice().sort();
    const id = `abc:${sorted.join('-')}`;
    if (abc.some((q) => q.id === id)) continue;
    abc.push({
      id, skill: 'abc', level, kind: 'order', prompt: 'Put the words in ABC order.', choices: sorted.map((text) => ({ text })), answer: 0,
      hint: level === 3 ? 'Two words start the same. Look at their second letter.' : 'Look at the first letter of each word. Which comes first in the ABCs?',
      why: `${sorted.join(', ')}.`, check: { t: 'abc' },
    });
  }
}

// ------------------------------------------------------------------ build a sentence (drag the words)
export const BUILD_SENTENCES: [Level, string][] = [
  [1, 'Baxter likes to dig.'], [1, 'I can hit the ball.'], [1, 'Lilah has a pink squishy.'], [1, 'The elf is in the box.'],
  [1, 'My dog can run fast.'], [1, 'We play at recess.'], [1, 'Mom made hot soup.'], [2, 'Arianna has a yellow belt.'],
  [2, 'Can you see the bird?'], [2, 'The cat sat on the mat.'], [2, 'Gumdrop hid in a shoe.'], [2, 'Dad reads me a story.'],
  [2, 'Baxter naps in the sun.'], [2, 'I love my little sister.'], [3, 'The bell rang at noon.'], [3, 'She tied her own shoes.'],
  [3, 'Where is my red ball?'], [3, 'We ate dumplings for lunch.'], [3, 'The coach throws the ball.'], [3, 'Do you like to swim?'],
  [3, 'Arianna and Baxter play fetch.'], [3, 'The hamster eats seeds.'],
];
const build: Question[] = BUILD_SENTENCES.map(([level, s], i) => ({
  id: `build:${i}`, skill: 'build', level, kind: 'order', prompt: 'Put the words in order to make a sentence.',
  choices: s.split(' ').map((text) => ({ text })), answer: 0,
  hint: 'The word with a capital letter goes first. The word with the end mark goes last.', why: s,
}));

// ------------------------------------------------------------------ context clues
const CONTEXT_ROWS: [Level, string, string, string[]][] = [
  [2, 'Baxter was famished, so he ate his whole bowl of food very fast.', 'famished', ['very hungry', 'very tired', 'very wet']],
  [1, 'Lilah was drowsy, and her eyes kept closing.', 'drowsy', ['sleepy', 'hungry', 'silly']],
  [1, 'The squishy is enormous. It is bigger than Arianna\'s head!', 'enormous', ['very big', 'very soft', 'very old']],
  [2, 'Arianna was cautious on the wet steps. She walked slowly and held the rail.', 'cautious', ['careful', 'fast', 'angry']],
  [1, 'The coach was delighted. He smiled and gave a big cheer.', 'delighted', ['very happy', 'very sad', 'very cold']],
  [3, 'Gumdrop is mischievous. He loves to play tricks!', 'mischievous', ['playful and tricky', 'very quiet', 'very sleepy']],
  [1, 'The room was silent. No one made a sound.', 'silent', ['quiet', 'loud', 'dark']],
  [1, "Lilah's shoes were soaked after she jumped in the puddle.", 'soaked', ['very wet', 'very dry', 'very new']],
  [2, 'Arianna was furious when Baxter chewed her new shoe. She stomped her feet.', 'furious', ['very angry', 'very happy', 'very tired']],
  [2, 'The kitten was timid. It hid under the bed when people came in.', 'timid', ['shy', 'loud', 'big']],
  [3, 'Dad said the soup was scalding, so we waited for it to cool.', 'scalding', ['very hot', 'very cold', 'very sweet']],
  [2, 'The puppy was so frisky that it jumped and ran all day.', 'frisky', ['full of energy', 'very sleepy', 'very sad']],
  [2, 'Arianna peered through the window to see if it was raining.', 'peered', ['looked closely', 'ran fast', 'sang softly']],
  [3, 'The old bridge was fragile, so only one person could cross at a time.', 'fragile', ['easy to break', 'very long', 'brand new']],
  [1, 'Lilah giggled when Baxter licked her toes.', 'giggled', ['laughed', 'cried', 'yelled']],
  [3, 'The lake water was frigid, so we did not swim.', 'frigid', ['very cold', 'very hot', 'very blue']],
  [2, 'Arianna was exhausted after tennis and jiu-jitsu on the same day.', 'exhausted', ['very tired', 'very hungry', 'very loud']],
  [3, 'Baxter devoured the treat in one gulp.', 'devoured', ['ate quickly', 'dropped', 'buried']],
  [1, 'Mom asked us to tidy our rooms, so we put away every toy.', 'tidy', ['clean up', 'mess up', 'paint']],
  [3, 'The tiny seed will sprout soon, and a green leaf will pop up.', 'sprout', ['start to grow', 'fall down', 'turn blue']],
  [2, 'Peanut the hamster nibbled the seed, taking tiny bites.', 'nibbled', ['ate in small bites', 'threw away', 'hid']],
];
/** Hard words that context-clue questions teach on purpose (the reading-level check allows them). */
export const CONTEXT_WORDS = CONTEXT_ROWS.map((r) => r[2]);
const context: Question[] = CONTEXT_ROWS.map(([level, sentence, word, opts]) => ({
  id: nextId('context'), skill: 'context', level, kind: 'choice', passage: sentence, prompt: `What does ${word.toUpperCase()} mean?`,
  choices: opts.map((text) => ({ text })), answer: 0, hint: 'Read the whole sentence. The other words give you a clue.',
  why: `${word.charAt(0).toUpperCase() + word.slice(1)} means ${opts[0]}.`,
}));

// ------------------------------------------------------------------ short stories
interface Story { title: string; text: string; qs: [Level, string, string[], string, string][] }
export const STORIES: Story[] = [
  { title: "Baxter's Ball", text: 'Baxter has a red ball. He likes to chase it in the yard. One day the ball rolled under the fence. Arianna found a long stick and pulled it back. Baxter wagged his tail and licked her hand.', qs: [
    [1, 'What color is Baxter\'s ball?', ['red', 'blue', 'green'], 'Look at the first sentence.', 'The story says Baxter has a red ball.'],
    [1, 'Who found a stick?', ['Arianna', 'Baxter', 'Lilah'], 'Look at sentence four.', 'Arianna found a long stick.'],
    [2, 'Where did the ball roll?', ['under the fence', 'into the pond', 'up a tree'], 'Look at sentence three.', 'The ball rolled under the fence.'],
    [3, 'Why did Baxter wag his tail?', ['He was happy to get his ball', 'He was cold', 'He was sleepy'], 'How does a dog act when it is happy?', 'Arianna got his ball back, so he was happy.']] },
  { title: "Gumdrop's Hiding Spot", text: 'Every night, Gumdrop the elf finds a new place to hide. Last night he hid in the cereal box. Arianna laughed when she saw his red hat sticking out. Lilah wanted to touch him. Arianna said, "No touching, or he loses his magic!"', qs: [
    [1, 'Where did Gumdrop hide last night?', ['in the cereal box', 'under the bed', 'in the car'], 'Look at sentence two.', 'He hid in the cereal box.'],
    [2, 'What did Arianna see sticking out?', ['his red hat', 'his green shoe', 'his long beard'], 'Look at sentence three.', 'She saw his red hat sticking out.'],
    [3, 'Why should Lilah not touch Gumdrop?', ['so he keeps his magic', 'because he is hot', 'because he is asleep'], 'Read what Arianna said.', 'If you touch him, he loses his magic.']] },
  { title: 'Tennis Day', text: 'On Saturday, Arianna went to her tennis lesson. The coach tossed her ten balls. She hit the first ball into the net. She kept trying, and soon the balls flew over. The coach gave her a high five.', qs: [
    [1, 'When did Arianna go to tennis?', ['on Saturday', 'on Monday', 'at night'], 'Look at the first sentence.', 'She went on Saturday.'],
    [1, 'Who gave her a high five?', ['the coach', 'Lilah', 'Dad'], 'Look at the last sentence.', 'The coach gave her a high five.'],
    [2, 'Where did the first ball go?', ['into the net', 'over the fence', 'into the pond'], 'Look at sentence three.', 'Her first ball went into the net.'],
    [3, 'What is this story mostly about?', ['Arianna keeps trying at tennis', 'A coach loses a ball', 'Baxter digs a hole'], 'What happens in most of the sentences?', 'She missed at first, kept trying, and got better.']] },
  { title: 'The Yellow Belt', text: 'Arianna goes to jiu-jitsu two times a week. She has a white belt with four stripes. Today her coach called her to the front of the mat. He tied a yellow belt around her waist. Everyone clapped and cheered.', qs: [
    [1, 'What color belt did she get today?', ['yellow', 'white', 'black'], 'Look at sentence four.', 'The coach tied a yellow belt on her.'],
    [2, 'How many stripes were on her white belt?', ['four', 'two', 'ten'], 'Look at sentence two.', 'Her white belt had four stripes.'],
    [3, 'How do you think Arianna felt?', ['proud', 'bored', 'angry'], 'Everyone clapped for her. How would you feel?', 'She got a new belt and everyone cheered, so she felt proud.']] },
  { title: "Lilah's Squishy", text: 'Lilah has a pink squishy shaped like a dumpling. She squeezes it when she feels upset. One day she could not find it. Arianna looked under the couch and found it. Lilah gave her a big hug.', qs: [
    [1, 'What shape is Lilah\'s squishy?', ['a dumpling', 'a star', 'a cat'], 'Look at the first sentence.', 'It is shaped like a dumpling.'],
    [2, 'Where was the squishy?', ['under the couch', 'in the bath', 'at school'], 'Look at sentence four.', 'Arianna found it under the couch.'],
    [3, 'Why did Lilah hug Arianna?', ['Arianna found her squishy', 'Arianna gave her a cookie', 'It was her birthday'], 'What did Arianna do just before the hug?', 'Arianna found the lost squishy.']] },
  { title: 'Rainy Day', text: 'It rained all day on Sunday. Arianna and Lilah could not play outside. They built a fort with blankets and pillows. Baxter crawled inside and fell asleep. The girls read books with a flashlight.', qs: [
    [1, 'What did the girls build?', ['a fort', 'a snowman', 'a car'], 'Look at sentence three.', 'They built a fort with blankets and pillows.'],
    [2, 'Why did the girls stay inside?', ['It was raining', 'It was too hot', 'They were sick'], 'Look at the first sentence.', 'It rained all day.'],
    [2, 'What did Baxter do in the fort?', ['fell asleep', 'ate a book', 'barked at the rain'], 'Look at sentence four.', 'Baxter crawled inside and fell asleep.'],
    [3, 'What is this story mostly about?', ['fun inside on a rainy day', 'a trip to the beach', 'a lost dog'], 'Think about the whole story.', 'The girls had fun inside while it rained.']] },
  { title: 'The Class Hamster', text: 'Our class has a hamster named Peanut. Peanut lives in a cage by the window. Each week, one student gets to feed him. This week it is Arianna\'s turn. She gives Peanut seeds and fresh water.', qs: [
    [1, 'What kind of pet is Peanut?', ['a hamster', 'a fish', 'a bird'], 'Look at the first sentence.', 'Peanut is a hamster.'],
    [1, 'Whose turn is it to feed Peanut?', ['Arianna\'s', 'the teacher\'s', 'Lilah\'s'], 'Look at sentence four.', 'This week it is Arianna\'s turn.'],
    [2, 'Where is the cage?', ['by the window', 'in the hall', 'on the bus'], 'Look at sentence two.', 'The cage is by the window.'],
    [2, 'What does Arianna give Peanut?', ['seeds and water', 'cake and milk', 'a ball'], 'Look at the last sentence.', 'She gives him seeds and fresh water.']] },
  { title: "Baxter's Bath", text: 'Baxter rolled in the mud at the park. He was brown from his nose to his tail! At home, Arianna filled the tub with warm water. Baxter did not like the bubbles, but he liked the towel. When he was dry, he ran around the house.', qs: [
    [1, 'Why did Baxter need a bath?', ['He rolled in mud', 'He ate a cake', 'He was too hot'], 'Look at the first sentence.', 'He rolled in the mud.'],
    [2, 'What did Baxter like?', ['the towel', 'the bubbles', 'the cold water'], 'Look at sentence four.', 'He did not like the bubbles, but he liked the towel.'],
    [2, 'What did he do when he was dry?', ['ran around the house', 'went to sleep', 'rolled in the mud'], 'Look at the last sentence.', 'He ran around the house.']] },
  { title: 'Making Dumplings', text: 'Grandma came over to make dumplings. She showed Arianna how to fold the dough. Arianna\'s first dumpling looked like a lumpy ball. Grandma said, "Mine looked like that at first too!" By the end, Arianna could make them all by herself.', qs: [
    [1, 'Who showed Arianna how to make dumplings?', ['Grandma', 'Lilah', 'the coach'], 'Look at sentence two.', 'Grandma showed her how.'],
    [2, 'What did her first dumpling look like?', ['a lumpy ball', 'a star', 'a flat pancake'], 'Look at sentence three.', 'It looked like a lumpy ball.'],
    [3, 'What is this story mostly about?', ['Arianna learns to make dumplings', 'Grandma goes shopping', 'Baxter eats the dough'], 'Think about the beginning and the end.', 'Grandma teaches her, and she learns to make them.']] },
  { title: 'A Note from Gumdrop', text: 'One morning, Arianna found a tiny note on the table. It was from Gumdrop. The note said, "Look in the place where you brush your teeth." Arianna ran to the bathroom. Gumdrop was sitting in her toothbrush cup!', qs: [
    [1, 'Who wrote the note?', ['Gumdrop', 'Mom', 'Lilah'], 'Look at sentence two.', 'The note was from Gumdrop.'],
    [2, 'Where was Gumdrop?', ['in her toothbrush cup', 'in the fridge', 'on the roof'], 'Look at the last sentence.', 'He was sitting in her toothbrush cup.'],
    [3, 'Why did Arianna run to the bathroom?', ['The note gave her a clue', 'She was late for school', 'Baxter was barking'], 'What did the note say?', 'You brush your teeth in the bathroom: the note was a clue.']] },
  { title: 'Recess', text: 'At recess, Arianna\'s class went to the playground. Some kids went down the slide. Arianna and her friend played jump rope. They counted every jump out loud. They got to twenty before the bell rang.', qs: [
    [1, 'Where did the class go?', ['to the playground', 'to the library', 'home'], 'Look at the first sentence.', 'They went to the playground.'],
    [1, 'What did Arianna play?', ['jump rope', 'tag', 'soccer'], 'Look at sentence three.', 'She played jump rope.'],
    [2, 'How many jumps did they count?', ['twenty', 'ten', 'five'], 'Look at the last sentence.', 'They got to twenty.']] },
  { title: 'Lilah Learns to Ride', text: 'Lilah got a new bike with training wheels. She was scared to try it. Arianna held the back of the seat and walked next to her. Soon Lilah was riding on her own. "I did it!" she shouted.', qs: [
    [1, 'What did Lilah get?', ['a new bike', 'a puppy', 'a squishy'], 'Look at the first sentence.', 'She got a new bike.'],
    [2, 'How did Arianna help?', ['She held the seat', 'She rode the bike', 'She called Dad'], 'Look at sentence three.', 'Arianna held the back of the seat.'],
    [3, 'How did Lilah feel at the end?', ['happy and proud', 'sad', 'sleepy'], 'Read what she shouted.', 'She shouted "I did it!", so she felt happy and proud.']] },
  { title: 'Baxter and the Mail', text: 'Every day at noon, the mail truck comes down our street. Baxter hears it before anyone else. He runs to the window and wags his tail. The mail carrier waves to him. Baxter thinks she is his best friend.', qs: [
    [1, 'When does the mail truck come?', ['at noon', 'at bedtime', 'on Sunday night'], 'Look at the first sentence.', 'It comes every day at noon.'],
    [2, 'Where does Baxter run?', ['to the window', 'to his bed', 'to the car'], 'Look at sentence three.', 'He runs to the window.'],
    [2, 'Who waves to Baxter?', ['the mail carrier', 'the teacher', 'Grandma'], 'Look at sentence four.', 'The mail carrier waves to him.']] },
  { title: 'The Lost Tooth', text: 'Arianna\'s front tooth was very wiggly. She bit into a crunchy apple at lunch. Out came the tooth! She put it in a little box to keep it safe. That night, she put the box under her pillow.', qs: [
    [1, 'Where did she put the box that night?', ['under her pillow', 'in her backpack', 'in the yard'], 'Look at the last sentence.', 'She put it under her pillow.'],
    [2, 'What made the tooth come out?', ['a crunchy apple', 'a soft cookie', 'a tennis ball'], 'Look at sentence two.', 'She bit into a crunchy apple.'],
    [3, 'Why did she put the tooth in a box?', ['to keep it safe', 'to give it to Baxter', 'to paint it'], 'Look at sentence four.', 'She wanted to keep it safe.']] },
  { title: 'Christmas Lights', text: 'Dad got out the long ladder. He hung bright lights on the roof. Arianna handed him the clips, one by one. When it got dark, they turned the lights on. The whole house glowed red and green.', qs: [
    [1, 'What did Dad hang on the roof?', ['lights', 'a swing', 'a flag'], 'Look at sentence two.', 'He hung bright lights.'],
    [2, 'How did Arianna help?', ['She handed him clips', 'She climbed the roof', 'She cooked dinner'], 'Look at sentence three.', 'She handed him the clips.'],
    [2, 'What colors did the house glow?', ['red and green', 'blue and white', 'pink and purple'], 'Look at the last sentence.', 'The house glowed red and green.']] },
  { title: 'The Garden', text: 'Arianna planted three seeds in a pot. She watered them every morning. After one week, tiny green leaves popped up. Lilah asked, "When will we see flowers?" Arianna said, "We have to be patient."', qs: [
    [1, 'How many seeds did she plant?', ['three', 'one', 'ten'], 'Look at the first sentence.', 'She planted three seeds.'],
    [2, 'What did she do every morning?', ['watered the seeds', 'dug them up', 'picked flowers'], 'Look at sentence two.', 'She watered them every morning.'],
    [3, 'What does "patient" mean here?', ['able to wait', 'very fast', 'very loud'], 'The flowers will take a long time.', 'Patient means you can wait calmly.']] },
  { title: 'The Library', text: 'On Fridays, Arianna\'s class visits the school library. First, Mr. Bell reads them a story. Then each child picks one book to take home. Arianna always looks for books about dogs. This week she found one about a Jack Russell, just like Baxter!', qs: [
    [1, 'When does the class go to the library?', ['on Fridays', 'on Mondays', 'every night'], 'Look at the first sentence.', 'They go on Fridays.'],
    [2, 'What books does Arianna look for?', ['books about dogs', 'books about cars', 'books about space'], 'Look at sentence four.', 'She looks for books about dogs.'],
    [3, 'Why did she like this week\'s book?', ['It was about a dog like Baxter', 'It had no words', 'It was very short'], 'Look at the last sentence.', 'It was about a Jack Russell, just like Baxter.']] },
  { title: 'Squishy Swap', text: 'Arianna brought her squishies to school for show and tell. Her friend Maya had a squishy shaped like a frog. Arianna had two dumpling squishies. They traded one dumpling for the frog. Both girls were happy with the trade.', qs: [
    [1, 'What was Maya\'s squishy?', ['a frog', 'a cat', 'a dumpling'], 'Look at sentence two.', 'Maya had a frog squishy.'],
    [2, 'What did Arianna trade?', ['a dumpling squishy', 'her lunch', 'a tennis ball'], 'Look at sentence four.', 'She traded one dumpling for the frog.'],
    [3, 'What is this story mostly about?', ['Two friends trade squishies', 'A frog jumps in a pond', 'Arianna loses her squishies'], 'Think about the whole story.', 'Arianna and Maya trade squishies, and both are happy.']] },
  { title: 'Morning Rush', text: 'Arianna woke up late! She brushed her teeth fast and put on her shoes. Mom handed her a banana for breakfast. Baxter barked goodbye at the door. Arianna got to the bus just in time.', qs: [
    [1, 'What did she eat for breakfast?', ['a banana', 'pancakes', 'a dumpling'], 'Look at sentence three.', 'Mom handed her a banana.'],
    [2, 'Why did Arianna have to hurry?', ['She woke up late', 'It was raining', 'Baxter ran away'], 'Look at the first sentence.', 'She woke up late.'],
    [3, 'Did she make it to the bus?', ['yes, just in time', 'no, she missed it', 'she rode her bike'], 'Look at the last sentence.', 'She got to the bus just in time.']] },
  { title: 'A Forward Roll', text: 'Arianna showed Lilah a forward roll on the soft rug. "Tuck your chin and roll like a ball," she said. Lilah tried, but she fell to the side. She tried again and again. On the third try, she rolled straight!', qs: [
    [1, 'Where did they practice?', ['on the soft rug', 'on the table', 'in the street'], 'Look at the first sentence.', 'They practiced on the soft rug.'],
    [2, 'What tip did Arianna give?', ['tuck your chin', 'close your eyes', 'jump high'], 'Read what Arianna said.', 'She said to tuck your chin and roll like a ball.'],
    [3, 'On which try did Lilah roll straight?', ['the third try', 'the first try', 'the tenth try'], 'Look at the last sentence.', 'She rolled straight on the third try.']] },
];
const passage: Question[] = STORIES.flatMap((st, si) => st.qs.map(([level, prompt, opts, hint, why], qi) => ({
  id: `passage:${si}:${qi}`, skill: 'passage' as const, level, kind: 'choice' as const, passage: st.text, prompt,
  choices: opts.map((text) => ({ text })), answer: 0, hint, why,
})));

// =================================================================== MATH (hand-written facts and stories)
const mathHand: Question[] = [
  ...rows('measure', 1, [
    ['What tool do you use to measure how long something is?', ['a ruler', 'a clock', 'a cup'], 'It has numbers in a line.', 'A ruler measures length.'],
    ['Which is longer: 1 foot or 1 inch?', ['1 foot', '1 inch', 'they are the same'], 'A foot is as long as 12 inches.', '1 foot = 12 inches, so 1 foot is longer.'],
    ['A paper clip is about how long?', ['3 centimeters', '3 meters', '30 meters'], 'A paper clip is very small.', 'A paper clip is about 3 centimeters long.'],
  ]),
  ...rows('measure', 2, [
    ['Which is the best unit to measure a pencil?', ['inches', 'miles', 'yards'], 'A pencil fits in your hand.', 'A pencil is about 7 inches long.'],
    ['About how long is a kid\'s tennis racket?', ['2 feet', '2 inches', '20 feet'], 'It is about as long as your arm.', 'A kid\'s racket is about 2 feet long.'],
    ['About how tall is a door?', ['2 meters', '2 centimeters', '20 meters'], 'A door is a bit taller than a grown-up.', 'A door is about 2 meters tall.'],
    ['How many inches are in 1 foot?', ['12', '10', '100'], 'A ruler is often 1 foot long. Count its inches.', '12 inches make 1 foot.'],
    ['How many centimeters are in 1 meter?', ['100', '10', '12'], 'Centimeters are tiny. It takes a lot of them.', '100 centimeters make 1 meter.'],
    ['Which is the best unit to measure the playground?', ['meters', 'centimeters', 'inches'], 'The playground is big.', 'Big places are measured in meters.'],
  ]),
  ...rows('measure', 3, [
    ['Which is longer: 1 meter or 1 foot?', ['1 meter', '1 foot', 'they are the same'], 'A meter is about as long as a big step.', '1 meter is about 3 feet, so it is longer.'],
    ['Arianna\'s jump rope is 6 feet long. Lilah\'s is 4 feet long. How much longer is Arianna\'s?', ['2 feet', '10 feet', '4 feet'], 'Take the short one from the long one.', '6 − 4 = 2 feet.'],
    ['A ribbon is 15 inches long. Mom cuts off 6 inches. How long is it now?', ['9 inches', '21 inches', '8 inches'], 'Cutting off makes it shorter.', '15 − 6 = 9 inches.'],
    ['Baxter\'s leash is 3 feet long. Dad adds 2 more feet. How long is it now?', ['5 feet', '1 foot', '6 feet'], 'Adding makes it longer.', '3 + 2 = 5 feet.'],
  ]),
  ...rows('shapes', 1, [
    ['Which shape has no corners?', ['circle', 'square', 'triangle'], 'It is round.', 'A circle is round, with no corners.'],
    ['Which shape has 3 sides?', ['triangle', 'square', 'hexagon'], 'Tri means three.', 'A triangle has 3 sides.'],
    ['Which shape is round like a ball?', ['sphere', 'cube', 'cone'], 'A ball rolls every way.', 'A ball is a sphere.'],
  ]),
  ...rows('shapes', 2, [
    ['A stop sign is an octagon. How many sides does it have?', ['8', '6', '5'], 'Octo means eight, like an octopus.', 'An octagon has 8 sides.'],
    ['A square has how many corners?', ['4', '3', '5'], 'Point to each corner of a square.', 'A square has 4 corners.'],
    ['What shape has 6 sides, like a honeycomb?', ['hexagon', 'pentagon', 'octagon'], 'Hex means six.', 'A hexagon has 6 sides.'],
    ['Which has more sides: a pentagon or a square?', ['a pentagon', 'a square', 'they are the same'], 'A pentagon has 5 sides.', 'A pentagon has 5 sides and a square has 4.'],
  ]),
  ...rows('shapes', 3, [
    ['How many faces does a cube have?', ['6', '4', '8'], 'Think of a dice: count its sides.', 'A cube has 6 flat faces.'],
    ['How many corners does a cube have?', ['8', '6', '4'], '4 corners on top and 4 on the bottom.', 'A cube has 8 corners.'],
    ['A squishy box is a cube. What shape is each face?', ['square', 'circle', 'triangle'], 'Each face of a cube is flat with 4 equal sides.', 'Every face of a cube is a square.'],
    ['How many sides do 2 triangles have in all?', ['6', '3', '5'], 'Each triangle has 3 sides.', '3 + 3 = 6 sides.'],
  ]),
  ...rows('time', 2, [
    ['How many minutes are in one hour?', ['60', '100', '30'], 'The long hand goes all the way around.', 'One hour is 60 minutes.'],
    ['Half past 3 is the same as:', ['3:30', '3:00', '6:15'], 'Half an hour is 30 minutes.', 'Half past 3 is 3:30.'],
    ['Quarter past 2 is the same as:', ['2:15', '2:45', '3:15'], 'A quarter hour is 15 minutes.', 'Quarter past 2 is 2:15.'],
    ['Arianna eats breakfast at 7:30 in the morning. Is that a.m. or p.m.?', ['a.m.', 'p.m.'], 'Morning times are a.m.', 'Times in the morning are a.m.'],
    ['Bedtime is 8:00 at night. Is that a.m. or p.m.?', ['p.m.', 'a.m.'], 'After noon, times are p.m.', 'Times after noon are p.m.'],
  ]),
  ...rows('time', 3, [
    ['Recess starts at 10:00 and lasts 30 minutes. When does it end?', ['10:30', '11:00', '10:15'], 'Count 30 minutes on from 10:00.', '10:00 + 30 minutes = 10:30.'],
    ['Tennis starts at 4:00. It is 3:30 now. How long until tennis?', ['30 minutes', '1 hour', '4 minutes'], 'Count from 3:30 up to 4:00.', 'From 3:30 to 4:00 is 30 minutes.'],
    ['The long hand points to 6. How many minutes past the hour is it?', ['30', '6', '60'], 'Count by 5s: each number is 5 minutes.', '6 fives are 30 minutes.'],
  ]),
  ...rows('coins', 1, [
    ['How many pennies make a nickel?', ['5', '10', '1'], 'A nickel is worth 5 cents.', '5 pennies = 1 nickel.'],
    ['Which coin is worth 10¢?', ['dime', 'nickel', 'penny'], 'It is the smallest silver coin.', 'A dime is worth 10¢.'],
    ['Lilah has 3 dimes. How much money is that?', ['30¢', '3¢', '13¢'], 'Count by 10s.', '10, 20, 30: 30¢.'],
  ]),
  ...rows('coins', 2, [
    ['How many nickels make a dime?', ['2', '5', '10'], '5 + 5 = ?', '2 nickels = 10¢ = 1 dime.'],
    ['How many quarters make one dollar?', ['4', '10', '5'], 'A dollar is 100¢. Count by 25s.', '25, 50, 75, 100: 4 quarters.'],
    ['Which coin is worth the most?', ['quarter', 'dime', 'nickel'], 'It is the biggest coin.', 'A quarter is 25¢, the most of these.'],
  ]),
  ...rows('coins', 3, [
    ['A squishy costs 35¢. Arianna has a quarter and a dime. Does she have enough?', ['yes, exactly 35¢', 'no, she needs 5¢ more', 'no, she needs 10¢ more'], 'Add 25¢ and 10¢.', '25¢ + 10¢ = 35¢. Just right!'],
    ['A dog toy costs 50¢. Arianna pays with 3 quarters. How much change does she get?', ['25¢', '75¢', '50¢'], '3 quarters is 75¢.', '75¢ − 50¢ = 25¢.'],
    ['Arianna has 1 dollar. Can she buy a 60¢ ball and a 50¢ treat?', ['no, she needs 10¢ more', 'yes, with 40¢ left', 'yes, exactly'], 'Add the prices. A dollar is 100¢.', '60¢ + 50¢ = 110¢. That is 10¢ more than a dollar.'],
  ]),
  ...rows('word', 3, [
    ['Arianna has 12 squishies. She gets 5 more, then gives 3 to Lilah. How many does she have now?', ['14', '20', '10'], 'First add, then take away.', '12 + 5 = 17, and 17 − 3 = 14.'],
    ['Baxter had 10 treats. He ate 2 in the morning and 3 at night. How many are left?', ['5', '7', '15'], 'Take away both.', '10 − 2 = 8, and 8 − 3 = 5.'],
    ['Each belt has 4 stripes. How many stripes are on 2 belts?', ['8', '6', '4'], 'Add 4 two times.', '4 + 4 = 8.'],
    ['Mom made 20 dumplings. The family ate 8. Grandma brought 5 more. How many are there now?', ['17', '7', '33'], 'First take away, then add.', '20 − 8 = 12, and 12 + 5 = 17.'],
    ['A can holds 3 tennis balls. How many balls are in 3 cans?', ['9', '6', '12'], 'Add 3 three times.', '3 + 3 + 3 = 9.'],
    ['Arianna read 15 pages on Monday and 20 on Tuesday. How many pages in all?', ['35', '5', '25'], 'In all means add.', '15 + 20 = 35.'],
    ['There are 24 kids in class. 11 go to the library. How many stay in class?', ['13', '35', '14'], 'Some kids leave. Take them away.', '24 − 11 = 13.'],
  ]),
];

// =================================================================== the bank
/** Every hand-written and data-driven question (templates are made on demand by `generate`). */
export const STATIC_BANK: Question[] = [
  ...sight, ...phonics, ...rhyme, ...syllables, ...compound, ...affix, ...synant, ...parts, ...plural, ...past,
  ...contract, ...fix, ...abc, ...build, ...context, ...passage, ...mathHand,
];

const bySkillLevel = new Map<string, Question[]>();
for (const q of STATIC_BANK) {
  const k = `${q.skill}:${q.level}`;
  if (!bySkillLevel.has(k)) bySkillLevel.set(k, []);
  bySkillLevel.get(k)!.push(q);
}

/** Static questions of a skill at a level. */
export const staticFor = (skill: SkillId, level: Level) => bySkillLevel.get(`${skill}:${level}`) ?? [];

/** A fresh template question (null when the skill has no template). */
export function generate(skill: SkillId, level: Level, rng: Rng): Question | null {
  const g = GENERATORS[skill as keyof typeof GENERATORS];
  return g ? g(rng, level) : null;
}

export const hasTemplate = (skill: SkillId) => skill in GENERATORS;

/** Count per skill: static questions, and whether a template makes more. */
export function bankStats() {
  const out: Record<string, { static: number; levels: [number, number, number]; template: boolean }> = {};
  for (const s of [...MATH_SKILLS, ...READING_SKILLS]) {
    const lv = [1, 2, 3].map((l) => staticFor(s, l as Level).length) as [number, number, number];
    out[s] = { static: lv[0] + lv[1] + lv[2], levels: lv, template: hasTemplate(s) };
  }
  return out;
}
