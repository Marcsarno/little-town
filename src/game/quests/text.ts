// Every word the quests say, in one place, so jokes can be changed without touching code
// (docs/QUESTS.md section 1: at most about 8 short words a bubble, second-grade words, funny first,
// never mean, nobody is told off; Baxter and Gumdrop are never in trouble, they are just silly).
//
// A line is [who, text]. who: mom, dad, lilah, djadju, babcia, gumdrop, baxter, arianna.
// `strip` is what the quest strip under the top band says for a step (3 to 6 words).
// `say` is said when the step begins (one tap each to go on), `after` when it is done.
// `quips` are little lines she says by herself while she does a step (they go away on their own).
import type { Who } from './types';

export type Line = [Who, string];

export const UI = {
  /** The reward card. */
  cardTitle: 'Quest done!',
  cardReplay: 'Done again!',
  cardStars: 'stars',
  cardBubbles: 'bubbles',
  cardKeepsake: 'New on your shelf!',
  cardTap: 'Tap to go on',
  /** The strip when the step is in another place: "Go to <place>". */
  goTo: 'Go to',
};

/** Who is talking: a small face in front of every bubble, for a reader who is just starting. */
export const FACE: Record<Who, string> = {
  mom: '👩', dad: '👨', lilah: '👧', djadju: '👴', babcia: '👵', gumdrop: '🧝', baxter: '🐶', arianna: '😊',
};

export const TEXT = {
  // ---------------------------------------------------------------- 1 shoe (later builder)
  shoe: { title: 'The Shoe Situation', keepsake: 'A tiny golden shoe' },

  // ---------------------------------------------------------------- 2 cookies
  cookies: {
    title: 'The Cookie Crumb Trail',
    keepsake: 'A cookie with one bite',
    intro: [
      ['dad', 'My cookies! They are gone!'],
      ['dad', 'Only crumbs are left. Hmm...'],
      ['arianna', 'I will find the cookie thief!'],
    ] as Line[],
    crumbs: {
      strip: 'Follow the crumbs',
      quips: [['arianna', 'Baxter! You are eating the clues!']] as Line[],
      after: [['arianna', 'The crumbs stop here!']] as Line[],
    },
    thief: {
      strip: 'Find the cookie thief',
      after: [
        ['gumdrop', 'Zzz... more cookies... zzz...'],
        ['arianna', 'Gumdrop! Your tummy is SO round!'],
        ['gumdrop', 'Oops! They were very yummy.'],
      ] as Line[],
    },
    bake: {
      strip: 'Bake new cookies',
      button: 'Bake cookies',
      after: [['arianna', 'Warm cookies! Mmm!']] as Line[],
    },
    give: {
      strip: 'Give Dad a cookie',
      after: [
        ['dad', 'Mmm! The best cookie ever!'],
        ['gumdrop', 'BURRRP!'],
        ['dad', 'Elf? What elf? I see no elf.'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 3 socks
  socks: {
    title: 'The Sock Thief',
    keepsake: 'A sock puppet',
    intro: [
      ['mom', 'Where do the socks go?'],
      ['mom', 'We all have one cold foot!'],
      ['arianna', 'I will find them, Mom!'],
    ] as Line[],
    find: {
      strip: 'Find 5 socks',
      // one quip per hiding place (the hiding places are in home.ts SOCK_SPOTS)
      piano: [['arianna', 'A sock in the piano!']] as Line[],
      fridge: [['arianna', 'A cold, cold sock!']] as Line[],
      tree: [['arianna', 'A sock on the tree!']] as Line[],
      plant: [['arianna', 'A sock flower! Silly!']] as Line[],
      head: [['arianna', 'Lilah! A sock on your head!']] as Line[],
    },
    give: {
      strip: 'Bring them to Mom',
      after: [
        ['mom', 'Five socks! You are a sock hero!'],
        ['baxter', 'Woof! Woof!'],
        ['mom', 'Baxter! That sock is MINE!'],
        ['arianna', 'Ha ha! Nice hat, Baxter!'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 4 snore
  snore: {
    title: "Djadju's Snore",
    keepsake: 'A smiling pierogi',
    intro: [
      ['djadju', 'SNNNORRRK... zzz...'],
      ['babcia', 'Lunch is soon, Ari.'],
      ['babcia', 'Wake up Djadju. Gently!'],
    ] as Line[],
    piano: {
      strip: 'Play him a song',
      after: [
        ['djadju', 'Zzz... la la la... zzz...'],
        ['arianna', 'He snores in tune!'],
      ] as Line[],
    },
    baxter: {
      strip: 'Ask Baxter to help',
      button: 'Baxter, go!',
      after: [
        ['djadju', 'Hee hee! That tickles... zzz...'],
        ['arianna', 'Still asleep! Wow.'],
      ] as Line[],
    },
    cook: {
      strip: 'Cook pierogi',
      button: 'Cook pierogi',
      say: [['babcia', 'The smell will wake him!']] as Line[],
    },
    give: {
      strip: 'Tell Djadju lunch is ready',
      after: [
        ['djadju', 'PIEROGI?!'],
        ['djadju', 'I was not asleep!'],
        ['babcia', 'Works every time!'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 5..10 (later builders)
  art: { title: "Lilah's Masterpiece", keepsake: "Lilah's scribble" },
  ducks: { title: 'The Duck Parade', keepsake: 'A rubber duck' },
  balls: { title: "Coach Theo's Runaway Balls", keepsake: 'A sparkly tennis ball' },
  gi: { title: 'Stinky Gi Day', keepsake: 'A bar of soap' },
  hamster: { title: 'Professor Nibbles Escapes', keepsake: 'A tiny hamster' },
  surprise: { title: "Mom's Surprise", keepsake: 'A party hat' },
};

/** Lines a replay starts with instead of the intro (the first time's intro would not make sense twice). */
export const REPLAY_INTRO: Partial<Record<string, Line[]>> = {
  cookies: [['dad', 'Oh no! My cookies AGAIN!'], ['arianna', 'I know who did it!']],
  socks: [['mom', 'The socks ran away again!'], ['arianna', 'Sock hunt time!']],
  snore: [['djadju', 'SNNNORRRK...'], ['babcia', 'Lunch again! Wake him, Ari!']],
};
