// Fixed data of the jiu-jitsu gym (docs/places/dojo.md, PLAN.md 4.3): the belts, the class plan (warm-up
// moves and partner drills, picked by class number), the real cast with their models, and the coach's lines.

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

/** One stripe per class; four stripes, then the next class is the graduation. */
export const STRIPES_PER_BELT = 4;

// ------------------------------------------------------------------------- the warm-up (rhythm)
export type WarmId = 'breakfall' | 'roll' | 'shrimp' | 'bridge' | 'standup';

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

export const WARMUPS: Record<WarmId, WarmMove> = {
  breakfall: { id: 'breakfall', clip: 'breakfall_back', name: 'Break-fall', icon: '🛬', show: 'Sit back, hands slap the mat!', praise: ['Big slap!', 'Soft landing!', 'Nice break-fall!'], lying: false, turn: false },
  roll: { id: 'roll', clip: 'roll_forward', name: 'Forward roll', icon: '🔄', show: 'Tuck your chin and roll!', praise: ['Round like a ball!', 'Nice roll!', 'Wheee!'], lying: false, turn: true },
  shrimp: { id: 'shrimp', clip: 'shrimp', name: 'Shrimp', icon: '🦐', show: 'Push your hips away!', praise: ['Nice shrimp!', 'Wiggle wiggle!', 'Super shrimp!'], lying: true, turn: false },
  bridge: { id: 'bridge', clip: 'bridge', name: 'Bridge', icon: '🌉', show: 'Hips up high!', praise: ['Big bridge!', 'So high!', 'Strong hips!'], lying: true, turn: false },
  standup: { id: 'standup', clip: 'technical_standup', name: 'Stand-up', icon: '🧍', show: 'Post your hand, stand up!', praise: ['Up you go!', 'Great stand-up!', 'Nice and safe!'], lying: false, turn: false },
};
/** The order she meets them across the game. */
export const WARM_ORDER: WarmId[] = ['breakfall', 'roll', 'shrimp', 'bridge', 'standup'];
/** Three moves per class, a window that slides one move each class, so every move comes round. */
export const warmupsFor = (classNo: number): WarmId[] => [0, 1, 2].map((i) => WARM_ORDER[(classNo + i) % WARM_ORDER.length]);
export const REPS = 4;

// ------------------------------------------------------------------------- the move of the day (pairs)
export type DrillId = 'grip_pull' | 'sweep' | 'escape';
export type SwipeDir = 'down' | 'right' | 'up';

export interface Drill {
  id: DrillId;
  /** Pack clips: `<clip>_a` does the move, `<clip>_b` is the partner. */
  clip: string;
  name: string;
  icon: string;
  /** Her swipe: pull = toward herself (down), sweep = sideways, escape = up. */
  dir: SwipeDir;
  word: string;
  show: string;
  praise: string[];
  /** The partner (`_b`) ends on her back and gets up with a technical stand-up. */
  down: boolean;
  /** b starts behind a (a bear hug), facing the same way. */
  behind: boolean;
}

export const DRILLS: Record<DrillId, Drill> = {
  grip_pull: { id: 'grip_pull', clip: 'jj_grip_pull', name: 'Grip and pull', icon: '🤝', dir: 'down', word: 'Pull!', show: 'Grab the sleeves and pull!', praise: ['Good grip!', 'Strong pull!', 'Nice!'], down: false, behind: false },
  sweep: { id: 'sweep', clip: 'jj_sweep', name: 'Sweep', icon: '🧹', dir: 'right', word: 'Sweep!', show: 'Pull and sweep the foot!', praise: ['Sweep!', 'Soft landing!', 'Wow, nice sweep!'], down: true, behind: false },
  escape: { id: 'escape', clip: 'jj_escape', name: 'Bear hug escape', icon: '🐻', dir: 'up', word: 'Escape!', show: 'Hands up and slip out!', praise: ['You escaped!', 'So sneaky!', 'Great escape!'], down: false, behind: true },
};
export const DRILL_ORDER: DrillId[] = ['grip_pull', 'sweep', 'escape'];
export const drillFor = (classNo: number): DrillId => DRILL_ORDER[classNo % DRILL_ORDER.length];
export const DRILL_REPS = 3;
/** Swipes that fill the teamwork meter in the friendly roll. */
export const ROLL_MOVES = 6;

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
  /** Her best friend and drill partner (brown skin, dark puffs). */
  { id: 'maya', model: 'maya_gi', name: 'Maya', belt: 'white', H: 1.18 },
];
export const PARTNER = 'maya';
/** The kid the coach shows the move of the day with. */
export const DEMO_KID = 'leo';

export const COACH = { id: 'coach', model: 'coach_dojo', name: 'Coach Rafa', H: 1.68 };
export const ARIANNA_H = 1.2;

/** Family on the bench at a graduation (loaded only then), and the seat each takes (bench_seat_<n>). */
export const FAMILY: { id: string; H: number; seat: number }[] = [
  { id: 'djadju', H: 1.58, seat: 0 },
  { id: 'babcia', H: 1.5, seat: 1 },
  { id: 'dad', H: 1.65, seat: 2 },
  { id: 'lilah', H: 0.82, seat: 3 },
  { id: 'mom', H: 1.55, seat: 4 },
];

// ------------------------------------------------------------------------- the coach's lines
export const LINES = {
  hello: ['Hi friends! Welcome to class!', 'Hello, ninjas! Ready to roll?', 'Hi everyone! Big smiles today!'],
  bow: 'Let\'s bow in!',
  warm: 'Warm-up time!',
  again: ['Ready... and...', 'Let\'s try again...', 'Here we go...'],
  go: 'Let\'s go!',
  drill: 'Move of the day!',
  watch: 'Watch me and Leo!',
  yourTurn: 'Your turn, Arianna and Maya!',
  roll: 'Friendly roll! Be a team!',
  bowOut: 'Great class! Line up!',
  stripe: 'You earned a stripe!',
  gradHello: 'Today is a special day!',
  gradShow: 'Show your family!',
  gradBelt: 'Arianna, come here!',
  gradDone: 'Yellow belt! So proud of you!',
};
