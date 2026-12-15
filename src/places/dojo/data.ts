// Fixed data of the gym (docs/places/dojo.md, docs/DOJO_COMBOS.md): the belts, the class plan (warm-up moves
// picked by class number, then Bag time), the real cast with their models, and the coach's lines.

export interface Belt { id: string; name: string; color: number; bar: number }

/** Kids' belts in the order she earns them (her academy goes white -> yellow -> orange ...). */
export const BELTS: Belt[] = [
  { id: 'white', name: 'White', color: 0xf7f4ee, bar: 0x2a2328 },
  { id: 'yellow', name: 'Yellow', color: 0xffcf2e, bar: 0x2a2328 },
  { id: 'orange', name: 'Orange', color: 0xff8a2a, bar: 0x2a2328 },
  { id: 'green', name: 'Green', color: 0x4cb95a, bar: 0x2a2328 },
  { id: 'blue', name: 'Blue', color: 0x3c6fd8, bar: 0x2a2328 },
  { id: 'purple', name: 'Purple', color: 0x8a4fc8, bar: 0x2a2328 },
  { id: 'brown', name: 'Brown', color: 0x7a4a2a, bar: 0x2a2328 },
  { id: 'black', name: 'Black', color: 0x262126, bar: 0xd8283a },
];
/** The belts on the wall rack (`belt_<id>` in dojo.glb; grey is part of the kids' system even if she skips it). */
export const RACK = ['white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black'];
export const GREY = 0xa8a4a8;

export const belt = (id: string) => BELTS.find((b) => b.id === id) ?? BELTS[0];
export const beltRank = (id: string) => Math.max(0, BELTS.findIndex((b) => b.id === id));
export const nextBelt = (id: string) => BELTS[beltRank(id) + 1] ?? null;
export const beltColor = (id: string) => (id === 'grey' ? GREY : belt(id).color);
export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

/** One stripe per class; with four stripes, the next class ends with the next belt instead. */
export const STRIPES_PER_BELT = 4;

// ------------------------------------------------------------------------- the warm-up (rhythm)
export type WarmId = 'breakfall' | 'roll' | 'shrimp' | 'bridge';

export interface WarmMove {
  id: WarmId;
  /** The pack clip (docs/CONTRACTS.md, clip pack). */
  clip: string;
  name: string;
  icon: string;
  /** The coach's line when he shows it, and his praise words. */
  show: string;
  praise: string[];
  /** Lies on the mat from start to end (the next rep starts straight away, no getting up). */
  lying: boolean;
  /** Rolls travel forward: turn round between reps so the class stays on the mat. */
  turn: boolean;
}

/** A small drawn pictogram of a move (side view, a stick child on the mat): the same look for every move. */
const pic = (body: string, marks = '') =>
  `<svg class="pic" viewBox="0 0 48 48" aria-hidden="true"><path d="M2 44 H46" stroke="#d9a066" stroke-width="3" stroke-linecap="round"/>` +
  `<g fill="none" stroke="#4a2f3c" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${body}</g>` +
  (marks ? `<g fill="none" stroke="#ff5c8d" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${marks}</g>` : '') + `</svg>`;
const head = (x: number, y: number, r = 5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#4a2f3c" stroke="none"/>`;
export const MOVE_ICONS: Record<WarmId, string> = {
  // rocked back, legs up, the arm slaps the mat
  breakfall: pic(`${head(10, 27)}<path d="M26 38 L16 32 M16 32 L6 42 M26 38 L34 27 L42 31"/>`, `<path d="M2 37 L5 40 M8 35 L9 39"/>`),
  // curled into a ball, an arrow over the top
  roll: pic(`<circle cx="23" cy="33" r="9"/>${head(30, 29, 4.5)}`, `<path d="M8 22 A17 17 0 0 1 38 15 M38 15 L37 7 M38 15 L30 16"/>`),
  // on the back, hips push away
  shrimp: pic(`${head(8, 37)}<path d="M13 39 Q21 31 28 36 L36 29 L42 38"/>`, `<path d="M22 22 H36 M32 18 L36 22 L32 26"/>`),
  // shoulders down, hips high
  bridge: pic(`${head(8, 39, 4.5)}<path d="M13 41 Q17 25 26 26 L34 31 L36 42"/>`, `<path d="M24 19 V6 M19 11 L24 6 L29 11"/>`),
};

export const WARMUPS: Record<WarmId, WarmMove> = {
  breakfall: { id: 'breakfall', clip: 'breakfall_back', name: 'Break-fall', icon: MOVE_ICONS.breakfall, show: 'Sit back, hands slap the mat!', praise: ['Big slap!', 'Soft landing!', 'Nice break-fall!'], lying: false, turn: false },
  roll: { id: 'roll', clip: 'roll_forward', name: 'Forward roll', icon: MOVE_ICONS.roll, show: 'Tuck your chin and roll!', praise: ['Round like a ball!', 'Nice roll!', 'Wheee!'], lying: false, turn: true },
  shrimp: { id: 'shrimp', clip: 'shrimp', name: 'Shrimp', icon: MOVE_ICONS.shrimp, show: 'Push your hips away!', praise: ['Nice shrimp!', 'Wiggle wiggle!', 'Super shrimp!'], lying: true, turn: false },
  bridge: { id: 'bridge', clip: 'bridge', name: 'Bridge', icon: MOVE_ICONS.bridge, show: 'Hips up high!', praise: ['Big bridge!', 'So high!', 'Strong hips!'], lying: true, turn: false },
};
/** The order she meets them across the game. */
export const WARM_ORDER: WarmId[] = ['breakfall', 'roll', 'shrimp', 'bridge'];
/** Two moves per class, a window that slides one move each class, so every move comes round. */
export const warmupsFor = (classNo: number): WarmId[] => [0, 1].map((i) => WARM_ORDER[(classNo + i) % WARM_ORDER.length]);
/** The kid who shows the forward roll (the coach talks it through: it is a child's roll). */
export const ROLL_KID = 'leo';
export const REPS = 4;

// ------------------------------------------------------------------------- bag time (the stand-in)
// The real mini-game (pads, called combos, the noodle: docs/DOJO_COMBOS.md sections 4 and 5) is built on top
// of this: for now every tap throws one jab-cross at the bag, a few rounds, and nothing can go wrong.
/** Strike clips of the pack: each starts and ends in `guard` and has a `contact` event and a fitted reach. */
export const STRIKES = ['jab', 'cross', 'hook', 'kick_round', 'kick_front'] as const;
/** What one tap throws in the stand-in, and how many taps the step asks for. */
export const BAG_COMBO = ['jab', 'cross'];
export const BAG_ROUNDS = 5;
/** How hard each strike rocks the bag (0..1). */
export const BAG_PUSH: Record<string, number> = { jab: 0.4, cross: 0.7, hook: 0.65, kick_round: 1, kick_front: 0.9 };
/** In a chain the next strike starts this long before the last one ends, cross-fading (both are near the guard there). */
export const CHAIN_OVERLAP = 0.12;
export const CHAIN_FADE = 0.1;

// ------------------------------------------------------------------------- people
export interface Kid {
  id: string;
  /** Model id in public/models (`<id>.glb` + `.json`, shared skeleton, a material named `belt`). */
  model: string;
  name: string;
  belt: string;
  H: number;
}

/** Her classmates (real models, white gis), highest belt first, as they line up from the west end. */
export const KIDS: Kid[] = [
  { id: 'leo', model: 'leo_gi', name: 'Leo', belt: 'orange', H: 1.3 },
  { id: 'zoe', model: 'zoe_gi', name: 'Zoe', belt: 'yellow', H: 1.22 },
  { id: 'sam', model: 'sam_gi', name: 'Sam', belt: 'yellow', H: 1.18 },
  /** Her best friend (brown skin, dark puffs). */
  { id: 'maya', model: 'maya_gi', name: 'Maya', belt: 'white', H: 1.18 },
];
export const PARTNER = 'maya';

export const COACH = { id: 'coach', model: 'coach_dojo', name: 'Coach Rafa', H: 1.68 };
export const ARIANNA_H = 1.2;

// ------------------------------------------------------------------------- the coach's lines
export const LINES = {
  hello: ['Hi friends! Welcome to class!', 'Hello, ninjas! Ready to roll?', 'Hi everyone! Big smiles today!'],
  bow: 'Let\'s bow in!',
  warm: 'Warm-up time!',
  again: ['Ready... and...', 'Let\'s try again...', 'Here we go...'],
  go: 'Let\'s go!',
  bag: 'Bag time! Hands up!',
  bagShow: 'Jab, cross! Tap to hit the bag!',
  bagPraise: ['Pow!', 'Nice one!', 'Great hands!', 'Boom!', 'So fast!'],
  bagDone: 'Awesome! Hands down.',
  bowOut: 'Great class! Line up!',
  stripe: 'You earned a stripe!',
  belt: 'You earned a new belt!',
};
