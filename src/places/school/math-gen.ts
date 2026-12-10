// Math question templates: numbers are made fresh from a seeded random generator, three levels per
// skill. Every question carries a `check` (the operands or the fact behind it) so the validator can
// work the answer out again on its own. Pure TS: also runs in node for the bank validator.
import type { Rng } from '../../core/rng';
import { ITEM_WORD, type Check, type Choice, type Coin, type Item, type Level, type MathSkill, type Pic, type Question, type ShapeName, COIN_CENTS, COIN_NAME } from './types';

export const ri = (rng: Rng, a: number, b: number) => a + Math.floor(rng() * (b - a + 1));
export const pick = <T>(rng: Rng, a: readonly T[]): T => a[Math.floor(rng() * a.length)];
export function shuffled<T>(rng: Rng, a: readonly T[]): T[] {
  const out = a.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const MINUS = '−';

/** Right answer + distractors (first ones that are new, valid and different) -> shuffled choices. */
function options<T>(rng: Rng, right: T, wrongs: T[], n: number, key: (v: T) => string, ok: (v: T) => boolean = () => true) {
  const seen = new Set([key(right)]);
  const picked: T[] = [];
  for (const w of wrongs) {
    if (picked.length >= n - 1) break;
    const k = key(w);
    if (seen.has(k) || !ok(w)) continue;
    seen.add(k);
    picked.push(w);
  }
  const all = shuffled(rng, [right, ...picked]);
  return { all, answer: all.findIndex((v) => key(v) === key(right)) };
}

function numQ(rng: Rng, base: Omit<Question, 'choices' | 'answer' | 'kind'>, right: number, wrongs: number[], fmt = (v: number) => String(v), n = 3): Question {
  const { all, answer } = options(rng, right, wrongs, n, String, (v) => Number.isInteger(v) && v >= 0);
  return { ...base, kind: 'choice', choices: all.map((v) => ({ text: fmt(v) })), answer };
}

// ------------------------------------------------------------------ add / subtract within 20
function add20(rng: Rng, level: Level): Question {
  let a: number, b: number;
  if (level === 1) { a = ri(rng, 1, 8); b = ri(rng, 1, 10 - a); }
  else if (level === 2) {
    if (rng() < 0.4) { a = ri(rng, 2, 9); b = a; }                // doubles
    else { a = ri(rng, 10, 16); b = ri(rng, 1, 19 - a); if ((a % 10) + b > 9) b = 9 - (a % 10) || 1; }
  } else { a = ri(rng, 5, 9); b = ri(rng, 11 - a, 9); }           // crosses ten
  if (level === 3 && rng() < 0.5) [a, b] = [b, a];
  const s = a + b;
  const big = Math.max(a, b), small = Math.min(a, b);
  const hint = level === 3 ? `Make a ten first: ${big} + ${10 - big} = 10.` : level === 2 && a === b ? `It is a double! ${a} and ${a} more.` : `Start at ${big} and count up ${small}.`;
  const why = level === 3 ? `${big} + ${10 - big} = 10, and ${small - (10 - big)} more makes ${s}.` : `${a} + ${b} = ${s}.`;
  return numQ(rng, { id: `add20:${a}+${b}`, skill: 'add20', level, prompt: `${a} + ${b} = ?`, hint, why, check: { t: 'expr', a, op: '+', b } },
    s, [s + 1, s - 1, s + 2, s - 2, s + 10]);
}

function sub20(rng: Rng, level: Level): Question {
  let a: number, b: number;
  if (level === 1) { a = ri(rng, 3, 10); b = ri(rng, 1, a - 1); }
  else if (level === 2) { a = ri(rng, 12, 19); b = ri(rng, 1, a % 10); }
  else { a = ri(rng, 11, 17); b = ri(rng, (a % 10) + 1, 9); }
  const d = a - b;
  const hint = level === 3 ? `Take away ${a - 10} to get to 10 first.` : level === 2 ? `Only the ones change: ${a % 10} ${MINUS} ${b}.` : `Start at ${a} and count back ${b}.`;
  const why = level === 3 ? `${a} ${MINUS} ${a - 10} = 10, and 10 ${MINUS} ${b - (a - 10)} = ${d}.` : `${a} ${MINUS} ${b} = ${d}.`;
  return numQ(rng, { id: `sub20:${a}-${b}`, skill: 'sub20', level, prompt: `${a} ${MINUS} ${b} = ?`, hint, why, check: { t: 'expr', a, op: '-', b } },
    d, [d + 1, d - 1, d + 2, a + b, d - 2]);
}

// ------------------------------------------------------------------ add / subtract within 100
function add100(rng: Rng, level: Level): Question {
  let a: number, b: number;
  if (level === 1) {
    if (rng() < 0.5) { a = ri(rng, 1, 6) * 10; b = ri(rng, 1, 9 - a / 10) * 10; }
    else { a = ri(rng, 2, 8) * 10 + ri(rng, 0, 5); b = ri(rng, 1, 9 - (a % 10)); }
  } else if (level === 2) {
    const ta = ri(rng, 1, 7), tb = ri(rng, 1, 8 - ta);
    const oa = ri(rng, 0, 8), ob = ri(rng, 0, 9 - oa);
    a = ta * 10 + oa; b = tb * 10 + ob;
  } else {
    const ta = ri(rng, 1, 6), tb = ri(rng, 1, 8 - ta);
    const oa = ri(rng, 2, 9), ob = ri(rng, 11 - oa, 9);
    a = ta * 10 + oa; b = tb * 10 + ob;
  }
  const s = a + b;
  const tens = Math.floor(a / 10) * 10 + Math.floor(b / 10) * 10, ones = (a % 10) + (b % 10);
  const noCarry = tens + (ones % 10);
  const hint = level === 3 ? `Add the ones first: ${a % 10} + ${b % 10} makes a new ten!` : 'Add the tens, then add the ones.';
  const why = b < 10 ? `${a} + ${b} = ${s}.` : `${tens} + ${ones} = ${s}.`;
  return numQ(rng, { id: `add100:${a}+${b}`, skill: 'add100', level, prompt: `${a} + ${b} = ?`, hint, why, check: { t: 'expr', a, op: '+', b } },
    s, [level === 3 ? noCarry : s + 10, s - 10, s + 1, s - 1, s + 10]);
}

function sub100(rng: Rng, level: Level): Question {
  let a: number, b: number;
  if (level === 1) {
    if (rng() < 0.5) { a = ri(rng, 3, 9) * 10; b = ri(rng, 1, a / 10 - 1) * 10; }
    else { a = ri(rng, 2, 9) * 10 + ri(rng, 3, 9); b = ri(rng, 1, a % 10); }
  } else if (level === 2) {
    const ta = ri(rng, 3, 9), tb = ri(rng, 1, ta - 1);
    const oa = ri(rng, 2, 9), ob = ri(rng, 0, oa);
    a = ta * 10 + oa; b = tb * 10 + ob;
  } else {
    const ta = ri(rng, 3, 9), tb = ri(rng, 1, ta - 1);
    const oa = ri(rng, 0, 7), ob = ri(rng, oa + 1, 9);
    a = ta * 10 + oa; b = tb * 10 + ob;
  }
  const d = a - b;
  const flip = (Math.floor(a / 10) - Math.floor(b / 10)) * 10 + Math.abs((a % 10) - (b % 10));   // forgot to regroup
  const hint = level === 3 ? `There are not enough ones. Break a ten into 10 ones.` : 'Take away the tens, then the ones.';
  const tb = Math.floor(b / 10) * 10, ob = b % 10;
  const why = b < 10 || ob === 0 ? `${a} ${MINUS} ${b} = ${d}.` : `${a} ${MINUS} ${tb} = ${a - tb}, then ${MINUS} ${ob} = ${d}.`;
  return numQ(rng, { id: `sub100:${a}-${b}`, skill: 'sub100', level, prompt: `${a} ${MINUS} ${b} = ?`, hint, why, check: { t: 'expr', a, op: '-', b } },
    d, [level === 3 ? flip : d + 10, d - 10, d + 1, d - 1, d + 10]);
}

// ------------------------------------------------------------------ skip counting
function skip(rng: Rng, level: Level): Question {
  let step: number, start: number, dir = 1;
  if (level === 1) { step = pick(rng, [2, 5, 10]); start = step * ri(rng, 0, step === 2 ? 10 : step === 5 ? 8 : 6); }
  else if (level === 2) {
    step = pick(rng, [5, 10, 10, 2]);
    start = step === 10 ? ri(rng, 1, 9) + 10 * ri(rng, 0, 5) : step === 5 ? 5 * ri(rng, 6, 15) : 2 * ri(rng, 20, 45);
  } else {
    step = pick(rng, [100, 100, 10, 5]);
    if (step === 100) start = rng() < 0.5 ? 100 * ri(rng, 1, 5) : 100 * ri(rng, 1, 5) + 10 * ri(rng, 1, 9);
    else { dir = -1; start = step === 10 ? 10 * ri(rng, 6, 10) + (rng() < 0.5 ? 0 : ri(rng, 1, 9)) : 5 * ri(rng, 10, 20); }
  }
  const seq = [0, 1, 2, 3].map((k) => start + dir * k * step);
  const blank = level === 1 ? 3 : ri(rng, 1, 3);
  const right = seq[blank];
  const shown = seq.map((v, k) => (k === blank ? '__' : String(v))).join(', ');
  const word = dir > 0 ? `Count by ${step}s` : `Count back by ${step}s`;
  const near = step === 100 ? [right + 10, right - 10, right + 1, right + 50] : [right + 1, right - 1, right + step * 2, right + 10, right - 10];
  return numQ(rng, {
    id: `skip:${start}:${dir * step}:${blank}`, skill: 'skip', level, prompt: `${word}: ${shown}`,
    hint: dir > 0 ? `Each number is ${step} more.` : `Each number is ${step} less.`,
    why: `${seq.join(', ')}: ${dir > 0 ? 'up' : 'down'} by ${step} each time.`,
    check: { t: 'seq', v: seq, blank },
  }, right, near.filter((v) => !seq.includes(v)));
}

// ------------------------------------------------------------------ place value
function place(rng: Rng, level: Level): Question {
  if (level === 1) {
    const t = ri(rng, 1, 9), o = ri(rng, 1, 9), n = t * 10 + o;
    const mode = ri(rng, 0, 2);
    if (mode === 2) {
      const pic: Pic = { t: 'blocks', h: 0, tens: t, ones: o };
      return numQ(rng, { id: `place:b${n}`, skill: 'place', level, prompt: 'What number do the blocks show?', pic, hint: 'Each long stick is 10. Each little cube is 1.', why: `${t} tens and ${o} ones make ${n}.`, check: { t: 'blocks' } },
        n, [o * 10 + t, n + 10, n - 1, t + o].filter((v) => v !== n));
    }
    const tensQ = mode === 0;
    const right = tensQ ? t : o;
    return numQ(rng, {
      id: `place:${tensQ ? 't' : 'o'}${n}`, skill: 'place', level, prompt: `How many ${tensQ ? 'tens' : 'ones'} are in ${n}?`,
      hint: tensQ ? 'The tens digit is the first one.' : 'The ones digit is the last one.',
      why: `${n} is ${t} tens and ${o} ones.`, check: { t: 'digit', n, place: tensQ ? 10 : 1, value: false },
    }, right, [tensQ ? o : t, right * 10, right + 1].filter((v) => v !== right));
  }
  if (level === 2) {
    let h = ri(rng, 1, 9), t = ri(rng, 1, 9), o = ri(rng, 1, 9);
    while (h === t || t === o || h === o) { t = ri(rng, 1, 9); o = ri(rng, 1, 9); }
    const n = h * 100 + t * 10 + o;
    if (rng() < 0.5) {
      const which = pick(rng, [100, 10, 1] as const);
      const d = which === 100 ? h : which === 10 ? t : o;
      return numQ(rng, {
        id: `place:v${n}:${which}`, skill: 'place', level, prompt: `What is the value of the ${d} in ${n}?`,
        hint: 'Is it in the hundreds, tens or ones place?',
        why: `The ${d} is in the ${which === 100 ? 'hundreds' : which === 10 ? 'tens' : 'ones'} place, so it is ${d * which}.`,
        check: { t: 'digit', n, place: which, value: true },
      }, d * which, [d, d * 10, d * 100, d * 1000].filter((v) => v !== d * which));
    }
    return numQ(rng, {
      id: `place:w${n}`, skill: 'place', level, prompt: `Which number has ${h} hundreds, ${t} tens and ${o} ones?`,
      hint: 'Hundreds first, then tens, then ones.', why: `${h} hundreds, ${t} tens, ${o} ones: ${n}.`,
      check: { t: 'parts', h, tens: t, ones: o },
    }, n, [o * 100 + t * 10 + h, t * 100 + h * 10 + o, h * 100 + o * 10 + t]);
  }
  const h = ri(rng, 1, 9), t = rng() < 0.3 ? 0 : ri(rng, 1, 9), o = ri(rng, 0, 9);
  const n = h * 100 + t * 10 + o;
  if (rng() < 0.4) {
    const pic: Pic = { t: 'blocks', h: Math.min(h, 4), tens: t, ones: o };
    const m = pic.h * 100 + t * 10 + o;
    return numQ(rng, { id: `place:B${m}`, skill: 'place', level, prompt: 'What number do the blocks show?', pic, hint: 'A big square is 100. A stick is 10. A cube is 1.', why: `${pic.h} hundreds, ${t} tens and ${o} ones make ${m}.`, check: { t: 'blocks' } },
      m, [pic.h * 100 + o * 10 + t, pic.h * 10 + t + o, m + 100, m + 10]);
  }
  const parts = [h * 100, t * 10, o].filter((v) => v > 0);
  return numQ(rng, {
    id: `place:e${n}`, skill: 'place', level, prompt: `${parts.join(' + ')} = ?`,
    hint: t === 0 ? 'There are no tens: put a 0 in the tens place.' : 'Put the hundreds, tens and ones together.',
    why: `${parts.join(' + ')} = ${n}.`, check: { t: 'sum', v: parts },
  }, n, [h * 10 + t + o, h * 100 + o * 10 + t, h * 10 + o, n + 100, n + 10].filter((v) => v !== n));
}

// ------------------------------------------------------------------ compare
function compare(rng: Rng, level: Level): Question {
  let a: number, b: number, left: string, right: string;
  if (level === 3) {
    const x = ri(rng, 1, 8) * 10, y = ri(rng, 1, 9);
    a = x + y;
    b = rng() < 0.35 ? a : rng() < 0.5 ? y * 10 + x / 10 : a + pick(rng, [-10, 10, -1, 1]);
    left = `${x} + ${y}`; right = String(b);
  } else {
    const lo = level === 1 ? 10 : 100, hi = level === 1 ? 99 : 999;
    a = ri(rng, lo, hi);
    const r = rng();
    if (r < 0.15) b = a;
    else if (r < 0.55 && a % 10 !== Math.floor(a / 10) % 10 && level === 1) b = (a % 10) * 10 + Math.floor(a / 10);   // swapped digits
    else b = Math.min(hi, Math.max(lo, a + pick(rng, level === 1 ? [-1, 1, -10, 10, -5, 7] : [-100, 100, -10, 10, -1, 1])));
    if (b < lo) b = a;
    left = String(a); right = String(b);
  }
  const sign = a > b ? '>' : a < b ? '<' : '=';
  const words = a > b ? 'is greater than' : a < b ? 'is less than' : 'is equal to';
  const choices: Choice[] = [{ text: '>' }, { text: '<' }, { text: '=' }];
  return {
    id: `compare:${left}?${right}`, skill: 'compare', level, kind: 'choice',
    prompt: `Which sign goes in the box?  ${left} ☐ ${right}`,
    choices, answer: choices.findIndex((c) => c.text === sign),
    hint: level === 3 ? `First work out ${left}.` : 'Look at the biggest place first. The open side faces the bigger number.',
    why: `${level === 3 ? `${left} = ${a}, and ` : ''}${a} ${words} ${b}.`,
    check: { t: 'cmp', a, b },
  };
}

// ------------------------------------------------------------------ even / odd
function evenodd(rng: Rng, level: Level): Question {
  const eo = (n: number) => (n % 2 === 0 ? 'even' : 'odd');
  const choices: Choice[] = [{ text: 'even' }, { text: 'odd' }];
  if (level === 1) {
    const n = ri(rng, 2, 16);
    return {
      id: `evenodd:p${n}`, skill: 'evenodd', level, kind: 'choice', prompt: `Are there an even or odd number of dots?`, pic: { t: 'pairs', n },
      choices, answer: n % 2, hint: 'Look at the pairs. Is one dot left over?',
      why: n % 2 ? `${n} dots: one dot has no partner, so ${n} is odd.` : `${n} dots: every dot has a partner, so ${n} is even.`, check: { t: 'parity', n },
    };
  }
  if (level === 2) {
    const n = ri(rng, 11, 99);
    return {
      id: `evenodd:n${n}`, skill: 'evenodd', level, kind: 'choice', prompt: `Is ${n} even or odd?`, choices, answer: n % 2,
      hint: 'Look at the ones digit. 0, 2, 4, 6, 8 are even.', why: `${n} ends in ${n % 10}, so it is ${eo(n)}.`, check: { t: 'parity', n },
    };
  }
  if (rng() < 0.5) {
    const k = ri(rng, 3, 9);
    return {
      id: `evenodd:d${k}`, skill: 'evenodd', level, kind: 'choice', prompt: `${k} + ${k} = ${k * 2}. Is ${k * 2} even or odd?`, choices, answer: 0,
      hint: 'A double is two equal groups.', why: `${k * 2} is two groups of ${k}, so it is even.`, check: { t: 'parity', n: k * 2 },
    };
  }
  const even = rng() < 0.5;
  const nums = new Set<number>();
  const right = 2 * ri(rng, 6, 49) + (even ? 0 : 1);
  while (nums.size < 2) { const v = 2 * ri(rng, 6, 49) + (even ? 1 : 0); if (v !== right) nums.add(v); }
  const all = shuffled(rng, [right, ...nums]);
  return {
    id: `evenodd:w${even ? 'e' : 'o'}${all.join(',')}`, skill: 'evenodd', level, kind: 'choice', prompt: `Which number is ${even ? 'even' : 'odd'}?`,
    choices: all.map((v) => ({ text: String(v) })), answer: all.indexOf(right),
    hint: 'Look at the last digit of each number.', why: `${right} ends in ${right % 10}, so it is ${even ? 'even' : 'odd'}.`,
    check: { t: 'whichParity', even },
  };
}

// ------------------------------------------------------------------ time
export const fmtTime = (h: number, m: number) => `${h}:${String(m).padStart(2, '0')}`;
function swapped(h: number, m: number) {
  const nh = m === 0 ? 12 : m / 5;
  const nm = (h % 12) * 5;
  return { h: nh, m: nm };
}
function time(rng: Rng, level: Level): Question {
  const h = ri(rng, 1, 12);
  const m = level === 1 ? pick(rng, [0, 0, 30]) : level === 2 ? pick(rng, [15, 45, 5, 10, 20, 25, 35, 40, 50, 55, 30]) : 5 * ri(rng, 1, 11);
  const right = { h, m };
  const sw = swapped(h, m);
  const wrongs = [sw, { h: h === 12 ? 1 : h + 1, m }, { h, m: (m + 30) % 60 }, { h: h === 1 ? 12 : h - 1, m }, { h, m: (m + 5) % 60 }];
  const key = (t: { h: number; m: number }) => fmtTime(t.h, t.m);
  const hint = m === 0 ? 'The long hand on 12 means o\'clock.' : 'The short hand shows the hour. Count by 5s for the long hand.';
  const why = `The short hand is ${m >= 30 ? `past the ${h}` : m === 0 ? `on the ${h}` : `just past the ${h}`} and the long hand is on the ${m === 0 ? 12 : m / 5}: ${fmtTime(h, m)}.`;
  if (level === 3 && rng() < 0.6) {
    const { all, answer } = options(rng, right, wrongs, 3, key);
    return {
      id: `time:tap${key(right)}`, skill: 'time', level, kind: 'picture', prompt: `Tap the clock that shows ${key(right)}.`,
      choices: all.map((t) => ({ pic: { t: 'clock', h: t.h, m: t.m } as Pic })), answer, hint, why, check: { t: 'time', h, m },
    };
  }
  const { all, answer } = options(rng, right, wrongs, 3, key);
  return {
    id: `time:read${key(right)}`, skill: 'time', level, kind: 'choice', prompt: 'What time does the clock show?', pic: { t: 'clock', h, m },
    choices: all.map((t) => ({ text: key(t) })), answer, hint, why, check: { t: 'time', h, m },
  };
}

// ------------------------------------------------------------------ coins
export const cents = (c: Coin[]) => c.reduce((s, k) => s + COIN_CENTS[k], 0);
const ORDER: Coin[] = ['q', 'd', 'n', 'p'];
const sortCoins = (c: Coin[]) => c.slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
function randomCoins(rng: Rng, kinds: Coin[], n: number, max: number): Coin[] {
  for (let tries = 0; tries < 50; tries++) {
    const c = sortCoins(Array.from({ length: n }, () => pick(rng, kinds)));
    if (cents(c) <= max && new Set(c).size > 1) return c;
  }
  return sortCoins(['d', 'n', 'p'].slice(0, Math.min(3, n)) as Coin[]);
}
function coins(rng: Rng, level: Level): Question {
  if (level === 3 && rng() < 0.5) {
    const target = 5 * ri(rng, 3, 19) + pick(rng, [0, 0, 1, 2]);
    return {
      id: `coins:make${target}`, skill: 'coins', level, kind: 'coins', prompt: `Tap coins to make ${target}¢.`,
      choices: (['q', 'd', 'n', 'p'] as Coin[]).map((c) => ({ pic: { t: 'coins', c: [c] } as Pic, text: COIN_NAME[c] })), answer: 0, target,
      hint: 'Start with the biggest coins that fit.', why: `You made ${target}¢!`, check: { t: 'cents', v: target },
    };
  }
  if (level === 3) {
    const right = randomCoins(rng, ['q', 'd', 'n', 'p'], ri(rng, 3, 5), 99);
    const v = cents(right);
    const wrongs: Coin[][] = [];
    for (let k = 0; k < 20 && wrongs.length < 6; k++) {
      const w = randomCoins(rng, ['q', 'd', 'n', 'p'], ri(rng, 3, 5), 99);
      if (cents(w) !== v) wrongs.push(w);
    }
    const { all, answer } = options(rng, right, wrongs, 3, (c) => c.join(''), (c) => cents(c) !== v);
    return {
      id: `coins:which${right.join('')}`, skill: 'coins', level, kind: 'picture', prompt: `Which coins make ${v}¢?`,
      choices: all.map((c) => ({ pic: { t: 'coins', c } as Pic })), answer,
      hint: 'Count each set: quarters 25, dimes 10, nickels 5, pennies 1.', why: `${right.map((k) => COIN_CENTS[k]).join(' + ')} = ${v}¢.`,
      check: { t: 'cents', v },
    };
  }
  const c = level === 1 ? randomCoins(rng, ['d', 'n', 'p'], ri(rng, 3, 5), 50) : randomCoins(rng, ['q', 'd', 'n', 'p'], ri(rng, 3, 6), 100);
  const v = cents(c);
  const steps: number[] = [];
  c.reduce((s, k) => { steps.push(s + COIN_CENTS[k]); return s + COIN_CENTS[k]; }, 0);
  return numQ(rng, {
    id: `coins:count${c.join('')}`, skill: 'coins', level, prompt: 'How much money is this?', pic: { t: 'coins', c },
    hint: 'Start with the biggest coin and count on.', why: `Count on: ${steps.map((s) => s + '¢').join(', ')}.`, check: { t: 'cents', v },
  }, v, [v + 5, v - 5, v + 10, v - 1, c.length, v + 1], (n) => `${n}¢`);
}

// ------------------------------------------------------------------ measuring (lengths on a grid)
const BAR_COLORS: [string, string][] = [['red', '#ef6a6a'], ['blue', '#5aa0ea'], ['green', '#5cbf6e'], ['purple', '#a77fe0'], ['orange', '#f4a340']];
const THINGS = ['crayon', 'ribbon', 'pencil'];
function measure(rng: Rng, level: Level): Question {
  const unit = level === 1 ? 'cm' : pick(rng, ['in', 'cm'] as const);
  const thing = pick(rng, THINGS);
  const max = unit === 'in' ? 9 : 12;
  const cols = shuffled(rng, BAR_COLORS).slice(0, level === 2 ? 1 : level === 1 ? 3 : 2);
  const lens = shuffled(rng, Array.from({ length: max - 2 }, (_, k) => k + 3)).slice(0, cols.length);
  const bars = cols.map(([label, color], k) => ({ label, color, len: lens[k] }));
  const pic: Pic = { t: 'lengths', unit, bars };
  const u = unit === 'in' ? 'inches' : 'centimeters';
  if (level === 1) {
    const longest = rng() < 0.5;
    const target = bars.reduce((b, x) => ((longest ? x.len > b.len : x.len < b.len) ? x : b));
    const choices = bars.map((b) => ({ text: b.label }));
    return {
      id: `measure:${longest ? 'L' : 'S'}${bars.map((b) => b.label + b.len).join('')}`, skill: 'measure', level, kind: 'choice',
      prompt: `Which ${thing} is the ${longest ? 'longest' : 'shortest'}?`, pic, choices, answer: bars.indexOf(target),
      hint: 'Look at where each one ends.', why: `The ${target.label} ${thing} is ${target.len} ${u}: the ${longest ? 'longest' : 'shortest'}.`,
      check: { t: 'len', which: longest ? 'longest' : 'shortest' },
    };
  }
  const fmt = (n: number) => `${n} ${unit === 'in' ? 'inches' : 'cm'}`;
  if (level === 2) {
    const b = bars[0];
    return numQ(rng, {
      id: `measure:${unit}${b.len}`, skill: 'measure', level, prompt: `How long is the ${b.label} ${thing}?`, pic,
      hint: 'It starts at 0. Read the number where it ends.', why: `It ends at ${b.len}, so it is ${b.len} ${u} long.`,
      check: { t: 'len', which: 'one' },
    }, b.len, [b.len + 1, b.len - 1, b.len + 2], fmt);
  }
  const [x, y] = bars[0].len > bars[1].len ? [bars[0], bars[1]] : [bars[1], bars[0]];
  return numQ(rng, {
    id: `measure:${unit}${x.len}-${y.len}`, skill: 'measure', level, prompt: `How much longer is the ${x.label} ${thing} than the ${y.label} one?`, pic,
    hint: `Take the short one away from the long one.`, why: `${x.len} ${MINUS} ${y.len} = ${x.len - y.len} ${u}.`,
    check: { t: 'len', which: 'diff' },
  }, x.len - y.len, [x.len + y.len, x.len - y.len + 1, x.len - y.len - 1, x.len], fmt);
}

// ------------------------------------------------------------------ shapes
export const SHAPES: Record<ShapeName, { sides: number; corners: number; quad: boolean }> = {
  circle: { sides: 0, corners: 0, quad: false }, triangle: { sides: 3, corners: 3, quad: false },
  square: { sides: 4, corners: 4, quad: true }, rectangle: { sides: 4, corners: 4, quad: true },
  rhombus: { sides: 4, corners: 4, quad: true }, trapezoid: { sides: 4, corners: 4, quad: true },
  pentagon: { sides: 5, corners: 5, quad: false }, hexagon: { sides: 6, corners: 6, quad: false },
  octagon: { sides: 8, corners: 8, quad: false }, cube: { sides: 0, corners: 8, quad: false },
};
const FLAT: ShapeName[] = ['circle', 'triangle', 'square', 'rectangle', 'pentagon', 'hexagon', 'octagon', 'trapezoid', 'rhombus'];
function shapes(rng: Rng, level: Level): Question {
  if (level === 1) {
    const s = pick(rng, ['circle', 'triangle', 'square', 'rectangle', 'hexagon', 'pentagon'] as ShapeName[]);
    // a square is also a rectangle (and a rhombus): never put two four-sided shapes side by side here
    const pool = FLAT.filter((x) => x !== s && !(SHAPES[s].quad && SHAPES[x].quad));
    const { all, answer } = options(rng, s, shuffled(rng, pool), 3, String);
    return {
      id: `shapes:tap${s}${all.join('')}`, skill: 'shapes', level, kind: 'picture', prompt: `Tap the ${s}.`,
      choices: all.map((x) => ({ pic: { t: 'shape', s: x } as Pic })), answer,
      hint: s === 'circle' ? 'It is round, with no corners.' : `Count the sides: a ${s} has ${SHAPES[s].sides}.`,
      why: s === 'circle' ? 'A circle is round all the way.' : `A ${s} has ${SHAPES[s].sides} sides.`, check: { t: 'shape', s },
    };
  }
  const s = pick(rng, (level === 2 ? ['triangle', 'square', 'rectangle', 'pentagon', 'hexagon'] : ['pentagon', 'hexagon', 'octagon', 'trapezoid', 'rhombus']) as ShapeName[]);
  const n = SHAPES[s].sides;
  if (level === 3 && rng() < 0.4) {
    const pool = FLAT.filter((x) => SHAPES[x].sides !== n);
    const { all, answer } = options(rng, s, shuffled(rng, pool), 3, String);
    return {
      id: `shapes:sides${n}${all.join('')}`, skill: 'shapes', level, kind: 'picture', prompt: `Tap the shape with ${n} sides.`,
      choices: all.map((x) => ({ pic: { t: 'shape', s: x } as Pic })), answer, hint: 'Count the sides of each shape.',
      why: `A ${s} has ${n} sides.`, check: { t: 'sides', n },
    };
  }
  const corners = level === 3 && rng() < 0.5;
  return numQ(rng, {
    id: `shapes:${corners ? 'c' : 's'}${s}`, skill: 'shapes', level, prompt: `How many ${corners ? 'corners' : 'sides'} does this ${s} have?`, pic: { t: 'shape', s },
    hint: corners ? 'Put a finger on each pointy corner and count.' : 'Count each straight side once.',
    why: `A ${s} has ${n} ${corners ? 'corners' : 'sides'}.`, check: { t: 'count', of: corners ? 'corners' : 'sides' },
  }, n, [n + 1, n - 1, n + 2]);
}

// ------------------------------------------------------------------ equal shares
const FRAC: Record<number, [string, string]> = { 2: ['half', 'halves'], 3: ['third', 'thirds'], 4: ['fourth', 'fourths'] };
const NUM = ['zero', 'one', 'two', 'three', 'four'];
export const fracWords = (k: number, n: number) => `${NUM[k]} ${k === 1 ? FRAC[n][0] : FRAC[n][1]}`;
function shares(rng: Rng, level: Level): Question {
  const sh = pick(rng, ['circle', 'rect', 'square'] as const);
  if (level === 1) {
    const n = pick(rng, [2, 3, 4]);
    const opts: Pic[] = [
      { t: 'share', s: sh, parts: n, shaded: 0 },
      { t: 'share', s: pick(rng, ['circle', 'rect', 'square'] as const), parts: n, shaded: 0, unequal: true },
      { t: 'share', s: pick(rng, ['circle', 'rect', 'square'] as const), parts: n === 2 ? 3 : n === 3 ? 4 : 2, shaded: 0 },
    ];
    const all = shuffled(rng, opts);
    return {
      id: `shares:cut${n}${all.map((p) => (p as { s: string }).s).join('')}${all.findIndex((p) => p === opts[0])}`, skill: 'shares', level, kind: 'picture',
      prompt: `Which one is cut into ${FRAC[n][1]}?`, choices: all.map((p) => ({ pic: p })), answer: all.indexOf(opts[0]),
      hint: `${FRAC[n][1][0].toUpperCase() + FRAC[n][1].slice(1)} means ${NUM[n]} pieces that are the same size.`,
      why: `It has ${NUM[n]} equal pieces: ${FRAC[n][1]}.`, check: { t: 'cut', n },
    };
  }
  if (level === 2) {
    const n = pick(rng, [2, 3, 4]);
    const right = fracWords(1, n);
    const all = shuffled(rng, [2, 3, 4].map((k) => fracWords(1, k)));
    return {
      id: `shares:one${n}${sh}`, skill: 'shares', level, kind: 'choice', prompt: 'How much is colored in?', pic: { t: 'share', s: sh, parts: n, shaded: 1 },
      choices: all.map((text) => ({ text })), answer: all.indexOf(right),
      hint: 'Count all the equal pieces.', why: `1 piece of ${n} equal pieces is ${right}.`, check: { t: 'shaded' },
    };
  }
  if (rng() < 0.35) {
    const n = pick(rng, [2, 3, 4]);
    return numQ(rng, {
      id: `shares:whole${n}`, skill: 'shares', level, prompt: `How many ${FRAC[n][1]} make one whole?`, pic: { t: 'share', s: sh, parts: n, shaded: n },
      hint: 'Count the pieces in the whole shape.', why: `${NUM[n][0].toUpperCase() + NUM[n].slice(1)} ${FRAC[n][1]} make one whole.`,
      check: { t: 'num', v: n },
    }, n, [2, 3, 4, 1].filter((v) => v !== n));
  }
  const n = pick(rng, [3, 4]), k = ri(rng, 2, n - 1);
  const right = fracWords(k, n);
  const wrongs = [fracWords(1, n), fracWords(n - k, n), fracWords(k, n === 3 ? 4 : 3), fracWords(1, 2)].filter((w) => w !== right);
  const { all, answer } = options(rng, right, wrongs, 3, String);
  return {
    id: `shares:${k}of${n}${sh}`, skill: 'shares', level, kind: 'choice', prompt: 'How much is colored in?', pic: { t: 'share', s: sh, parts: n, shaded: k },
    choices: all.map((text) => ({ text })), answer, hint: 'Count the colored pieces, then all the pieces.',
    why: `${k} of ${n} equal pieces: ${right}.`, check: { t: 'shaded' },
  };
}

// ------------------------------------------------------------------ picture graphs
const GRAPH_SETS: { title: string; rows: [string, Item][] }[] = [
  { title: 'Squishies in the class box', rows: [['Dumplings', 'dumpling'], ['Squishy balls', 'squishy'], ['Stars', 'star'], ['Hearts', 'heart']] },
  { title: "Baxter's toys and treats", rows: [['Balls', 'ball'], ['Treats', 'treat'], ['Stars', 'star']] },
  { title: 'Our class snack', rows: [['Apples', 'apple'], ['Dumplings', 'dumpling'], ['Hearts', 'heart']] },
  { title: 'Things in the garden', rows: [['Flowers', 'flower'], ['Apples', 'apple'], ['Balls', 'ball']] },
];
function graph(rng: Rng, level: Level): Question {
  const set = pick(rng, GRAPH_SETS);
  const rowsN = level === 1 ? 3 : Math.min(set.rows.length, pick(rng, [3, 4]));
  const counts = shuffled(rng, [1, 2, 3, 4, 5, 6, 7]).slice(0, rowsN);
  const rows = set.rows.slice(0, rowsN).map(([label, item], k) => ({ label, item, n: counts[k] }));
  const pic: Pic = { t: 'graph', title: set.title, rows };
  const low = (l: string) => l.toLowerCase();
  const id = `graph:${rows.map((r) => r.label[0] + r.n).join('')}`;
  if (level === 1) {
    const r = pick(rng, rows);
    return numQ(rng, { id: `${id}:n${r.label}`, skill: 'graph', level, prompt: `How many ${low(r.label)} are there?`, pic, hint: `Count the pictures in the ${low(r.label)} row.`, why: `The ${low(r.label)} row has ${r.n}.`, check: { t: 'graph', q: 'count', a: r.label } },
      r.n, [r.n + 1, r.n - 1, ...rows.map((x) => x.n)]);
  }
  if (level === 2) {
    const most = rng() < 0.6;
    const r = rows.reduce((b, x) => ((most ? x.n > b.n : x.n < b.n) ? x : b));
    const all = shuffled(rng, rows);
    return {
      id: `${id}:${most ? 'most' : 'fewest'}`, skill: 'graph', level, kind: 'choice', prompt: `Which row has the ${most ? 'most' : 'fewest'}?`, pic,
      choices: all.map((x) => ({ text: x.label })), answer: all.indexOf(r),
      hint: most ? 'Find the longest row.' : 'Find the shortest row.', why: `${r.label}: ${r.n}. That is the ${most ? 'most' : 'fewest'}.`,
      check: { t: 'graph', q: most ? 'most' : 'fewest' },
    };
  }
  const [a, b] = shuffled(rng, rows).slice(0, 2).sort((x, y) => y.n - x.n);
  if (rng() < 0.5) {
    return numQ(rng, { id: `${id}:more${a.label}${b.label}`, skill: 'graph', level, prompt: `How many more ${low(a.label)} than ${low(b.label)}?`, pic, hint: `Count both rows. Then take away.`, why: `${a.n} ${MINUS} ${b.n} = ${a.n - b.n}.`, check: { t: 'graph', q: 'more', a: a.label, b: b.label } },
      a.n - b.n, [a.n + b.n, a.n - b.n + 1, a.n, b.n, a.n - b.n - 1]);
  }
  return numQ(rng, { id: `${id}:total${a.label}${b.label}`, skill: 'graph', level, prompt: `How many ${low(a.label)} and ${low(b.label)} in all?`, pic, hint: 'Count both rows, then add.', why: `${a.n} + ${b.n} = ${a.n + b.n}.`, check: { t: 'graph', q: 'total', a: a.label, b: b.label } },
    a.n + b.n, [a.n - b.n, a.n + b.n + 1, a.n + b.n - 1, a.n]);
}

// ------------------------------------------------------------------ arrays
const ARRAY_ITEMS: Item[] = ['ball', 'dumpling', 'star', 'apple', 'squishy', 'heart', 'flower'];
function arrays(rng: Rng, level: Level): Question {
  const item = pick(rng, ARRAY_ITEMS);
  const rows = ri(rng, 2, level === 1 ? 3 : 5), cols = ri(rng, 2, level === 1 ? 4 : 5);
  const pic: Pic = { t: 'array', item, rows, cols };
  const total = rows * cols;
  const plural = ITEM_WORD[item][1];
  const id = `arrays:${item}${rows}x${cols}`;
  if (level === 1) {
    const askRows = rng() < 0.5;
    const right = askRows ? rows : cols;
    return numQ(rng, { id: `${id}:${askRows ? 'r' : 'c'}`, skill: 'arrays', level, prompt: askRows ? 'How many rows are there?' : 'How many are in each row?', pic,
      hint: askRows ? 'Rows go across, from left to right.' : 'Count one row, from left to right.', why: `There are ${rows} rows with ${cols} in each row.`,
      check: { t: 'array', q: askRows ? 'rows' : 'cols' } }, right, [askRows ? cols : rows, right + 1, total, right - 1]);
  }
  if (level === 2) {
    const sum = (n: number, k: number) => Array(k).fill(n).join(' + ');
    const right = sum(cols, rows);
    const wrongs = [sum(cols, rows + 1), sum(cols, rows - 1), sum(cols + 1, rows), sum(rows + 1, cols), `${rows} + ${cols}`]
      .filter((w) => w.split(' + ').reduce((s, v) => s + Number(v), 0) !== total);
    const { all, answer } = options(rng, right, wrongs, 3, String);
    return {
      id: `${id}:add`, skill: 'arrays', level, kind: 'choice', prompt: 'Which addition matches the picture?', pic, choices: all.map((text) => ({ text })), answer,
      hint: `Each row has ${cols}. How many rows?`, why: `${rows} rows of ${cols}: ${right} = ${total}.`, check: { t: 'array', q: 'add' },
    };
  }
  return numQ(rng, { id: `${id}:total`, skill: 'arrays', level, prompt: `How many ${plural} in all?`, pic, hint: `Add the rows: ${Array(rows).fill(cols).join(' + ')}.`,
    why: `${Array(rows).fill(cols).join(' + ')} = ${total}.`, check: { t: 'array', q: 'total' } }, total, [total + 1, total - 1, rows + cols, total + cols, total - cols]);
}

// ------------------------------------------------------------------ word problems (her world)
interface Story { op: '+' | '-'; text: (a: number, b: number) => string; unit: string }
const STORIES: Story[] = [
  { op: '+', unit: 'treats', text: (a, b) => `Baxter has ${a} treats. Dad gives him ${b} more. How many treats does Baxter have now?` },
  { op: '+', unit: 'dumplings', text: (a, b) => `Mom made ${a} dumplings. Dad made ${b}. How many dumplings did they make in all?` },
  { op: '+', unit: 'squishies', text: (a, b) => `Arianna has ${a} squishies. She finds ${b} more under the couch. How many does she have now?` },
  { op: '+', unit: 'balls', text: (a, b) => `Arianna hit ${a} tennis balls. Then she hit ${b} more. How many did she hit in all?` },
  { op: '+', unit: 'stickers', text: (a, b) => `Lilah has ${a} stickers. Arianna gives her ${b} more. How many stickers does Lilah have now?` },
  { op: '+', unit: 'rolls', text: (a, b) => `At jiu-jitsu, Arianna did ${a} forward rolls and ${b} back rolls. How many rolls in all?` },
  { op: '-', unit: 'squishies', text: (a, b) => `Arianna has ${a} squishies. She gives ${b} to Lilah. How many squishies does Arianna have left?` },
  { op: '-', unit: 'balls', text: (a, b) => `The coach has ${a} balls in the basket. Arianna hits ${b} over the net. How many balls are still in the basket?` },
  { op: '-', unit: 'treats', text: (a, b) => `There are ${a} treats in the jar. Baxter eats ${b}. How many treats are left?` },
  { op: '-', unit: 'canes', text: (a, b) => `Gumdrop hid ${a} candy canes. Arianna found ${b}. How many are still hidden?` },
  { op: '-', unit: 'dumplings', text: (a, b) => `There were ${a} dumplings on the plate. The family ate ${b}. How many are left?` },
  { op: '-', unit: 'more', text: (a, b) => `Arianna hit ${a} balls. Lilah hit ${b}. How many more balls did Arianna hit than Lilah?` },
  { op: '-', unit: 'more', text: (a, b) => `Arianna has ${a} stickers. Lilah has ${b}. How many more stickers does Arianna have?` },
];
function word(rng: Rng, level: Level): Question {
  const story = pick(rng, STORIES);
  let a: number, b: number;
  if (story.op === '+') {
    if (level === 1) { a = ri(rng, 2, 9); b = ri(rng, 1, Math.min(9, 10 - a)); }
    else if (level === 2) { a = ri(rng, 5, 9); b = ri(rng, 11 - a, 9); }
    else { a = ri(rng, 15, 58); b = ri(rng, 12, 39); if ((a % 10) + (b % 10) < 10) b += 10 - ((a % 10) + (b % 10)); if (a + b > 99) b = 99 - a; }
  } else {
    if (level === 1) { a = ri(rng, 5, 10); b = ri(rng, 1, a - 2); }
    else if (level === 2) { a = ri(rng, 11, 18); b = ri(rng, (a % 10) + 1, 9); }
    else { a = ri(rng, 41, 95); b = ri(rng, 12, a - 11); }
  }
  const v = story.op === '+' ? a + b : a - b;
  const op = story.op === '+' ? '+' : MINUS;
  const hint = story.unit === 'more' ? 'Compare: take the smaller number from the bigger one.' : story.op === '+' ? 'Is it more or less at the end? Add to find more.' : 'Some went away. Take them away.';
  return numQ(rng, {
    id: `word:${STORIES.indexOf(story)}:${a}:${b}`, skill: 'word', level, prompt: story.text(a, b),
    hint, why: `${a} ${op} ${b} = ${v}.`, check: { t: 'expr', a, op: story.op, b },
  }, v, [story.op === '+' ? Math.abs(a - b) : a + b, v + 1, v - 1, v + 10, v - 10]);
}

export const GENERATORS: Partial<Record<MathSkill, (rng: Rng, level: Level) => Question>> = {
  add20, sub20, add100, sub100, skip, place, compare, evenodd, time, coins, measure, shapes, shares, graph, arrays, word,
};

export type { Check };
