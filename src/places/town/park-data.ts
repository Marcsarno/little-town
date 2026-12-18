// The park on foot (docs/places/town.md, "The park"): who is there, where they are, what they say and the
// things to do. Everything a parent might want to change is in this file. Coordinates are town metres
// (x east, z south, the camera always looks north); yaw 0 = facing south (toward the camera).
// The numbers match the real town model (blender/town/block_ne.py: the tree plaza at (12.5, -17), its
// three benches, the pond at (15.5, -24.6)); in the grey-box town every spot is nudged to free ground.

export type FriendId = 'harper' | 'kayla' | 'chris';
export type ToyId = 'fetch' | 'catch' | 'tag' | 'ducks' | 'pet' | 'lights';

/** Loaded in this order (Harper first: she is the one who runs over to say hello). */
export const FRIEND_IDS: FriendId[] = ['harper', 'kayla', 'chris'];
/** Heights in metres (docs/CONTRACTS.md); the model's own json wins. */
export const FRIEND_HEIGHT: Record<FriendId, number> = { harper: 0.95, kayla: 1.58, chris: 1.68 };
export const FRIEND_NAME: Record<FriendId, string> = { harper: 'Harper', kayla: 'Kayla', chris: 'Chris' };

/** Pack clips each person needs (besides the ten in their own model). */
export const FRIEND_PACK: Record<FriendId, string[]> = {
  harper: ['tag_run', 'jump', 'clap', 'high_five'],
  kayla: ['talk', 'nod', 'clap', 'hand_up'],
  chris: ['talk', 'nod', 'throw', 'catch', 'clap'],
};
/** Pack clips Arianna needs for the things to do. */
export const HER_PACK = ['throw', 'catch', 'kneel_pet', 'jump', 'high_five', 'tag_run'];

/** She is this close (m) and a friend turns, waves and says one line; then a rest. */
export const NOTICE = 2.5;
export const GREET_COOLDOWN = 30;
/** Baxter this close to Harper: "Doggy!" */
export const DOG_NOTICE = 2.5;

/** One short line at a time (taken in turn). First names only. */
export const LINES = {
  harper: { greet: ['Hi! Hi!', 'Play with me!'], dog: ['Doggy!', 'Hi, doggy!'] },
  kayla: { greet: ['Hi, Arianna!', 'Hello there!'] },
  chris: { greet: ['Hey, Arianna!', 'Nice day for it!'] },
  tag: { start: 'Catch me!', caught: 'You got me!', turn: 'My turn!', got: 'Got you!' },
  catch: { start: 'Ready? Catch!', cheer: ['Great catch!', 'Wow!', 'Super!'] },
};

/** The buttons: picture and one word. */
export const TOYS: Record<ToyId, { icon: string; label: string }> = {
  fetch: { icon: '\u{1F3BE}', label: 'Play fetch' },
  catch: { icon: '\u{1F94E}', label: 'Play catch' },
  tag: { icon: '\u{1F3C3}', label: 'Play tag' },
  ducks: { icon: '\u{1F986}', label: 'Feed ducks' },
  pet: { icon: '\u{1F436}', label: 'Pet Baxter' },
  lights: { icon: '\u{1F4A1}', label: 'Lights on!' },
};

export interface Spot { x: number; z: number; yaw: number }

/** The bench the grown-ups use (north-east of the tree, facing it) and where its seat top is. */
export const BENCH = { x: 15.736, z: -19.351, yaw: -0.9425, seatTop: 0.525 };
/** Kayla sits on the bench's left half (metres along her right, so negative); Chris stands in front of its
 *  other end, turned to her and three-quarters to the camera. */
export const KAYLA_SEAT_SIDE = -0.25;
export const CHRIS_HOME: Spot = { x: 14.57, z: -20.1, yaw: 1.1 };
/** The picnic blanket and basket on the grass east of the bench. */
export const BLANKET: Spot = { x: 18.45, z: -17.95, yaw: 0.25 };
export const BASKET_ON_BLANKET = { x: 0.45, z: -0.15 };

/** Harper's play spots on the east lawn (she toddles between them, jumps and claps); kept out of HIDDEN. */
export const HARPER_STOPS: Spot[] = [
  { x: 18.2, z: -15.4, yaw: -0.3 },
  { x: 17.5, z: -13.9, yaw: 0.3 },
  { x: 19.2, z: -16.6, yaw: -0.6 },
];

/** Ground the camera cannot see: just north of the park's trees their crowns hide a person (the town
 *  model has its trees merged, so they cannot fade). Harper keeps out of these while she plays tag. */
export const HIDDEN = [
  { x: 20.3, z: -14.3, r: 1.7 },
  { x: 18.5, z: -9.3, r: 1.6 },
  { x: 6.8, z: -9.8, r: 1.6 },
  { x: 6.8, z: -15.8, r: 1.6 },
];

/** Fetch: the ball rests on the lawn inside the gate (north of the flower border); she stands just south of it and throws north. */
export const FETCH = { ball: { x: 13.2, z: -9.4 }, stand: { x: 13.2, z: -9.0, yaw: Math.PI }, reach: 1.8, minThrow: 2.2, maxThrow: 4.0 };
/** Catch: Chris north, Arianna south, facing each other 2.4 m apart (both fit the play rect). */
export const CATCH = { chris: { x: 17.6, z: -16.6, yaw: 0 }, her: { x: 17.6, z: -14.2, yaw: Math.PI }, reach: 2.2 };
/** Tag: Harper runs about this circle; walking (running) farther than `leave` from its centre ends the game. */
export const TAG = { x: 18.0, z: -15.6, r: 2.1, leave: 6.0, reach: 2.2, tagAt: 0.6 };
/** The pond: an ellipse of water (centre, radii, water height) and where she stands to feed the ducks. */
export const POND = { x: 15.5, z: -24.6, rx: 3.6, rz: 2.2, y: 0.165 };
export const DUCKS = { reach: 1.8, count: 4, bag: { x: 16.35, z: -21.55 } };
/** Pet Baxter: anywhere, when she stands still and he is this close. */
export const PET = { reach: 2.4, stillFor: 0.5 };

/** Walking farther than this (m) from where a thing to do is going on ends it. */
export const LEAVE = 2.2;
/** At most this many stars from the park per visit (the first two different things played). */
export const STARS_PER_VISIT = 2;
/** Seconds without progress before the ghost hand shows again where to touch (it shows at once until her first touch). */
export const HINT_AFTER = 3;
/** Arianna's height on screen (column px) while walking and the least while doing something. */
export const HER_PX = 104;
export const HER_PX_MIN = 92;
