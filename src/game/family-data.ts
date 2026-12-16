// The family at home: who is where, what they say, what the one warm thing to do with each is.
// Everything a parent might want to change is in this file: the lines (LINES), the days the
// grandparents visit (visitDay), where each person lives in the house (SPOTS) and how near she has
// to be before they say hello (NOTICE) or the button shows (REACH).
// Coordinates are house.json metres (x east, z south); yaw 0 = facing south (+Z, toward the camera).

export type FamilyId = 'mom' | 'dad' | 'lilah' | 'djadju' | 'babcia';

/** The five of them, in the order they are loaded (the ones at home every day first). */
export const FAMILY_IDS: FamilyId[] = ['mom', 'dad', 'lilah', 'djadju', 'babcia'];

/** Heights in metres (docs/CONTRACTS.md); the model's own json wins when it has one. */
export const FAMILY_HEIGHT: Record<FamilyId, number> = { mom: 1.55, dad: 1.65, lilah: 0.82, djadju: 1.58, babcia: 1.5 };

/** Who they are, for the test hook and the line table. */
export const FAMILY_NAME: Record<FamilyId, string> = { mom: 'Mom', dad: 'Dad', lilah: 'Lilah', djadju: 'Djadju', babcia: 'Babcia' };

/**
 * The grandparents come on day 2 (so a new player meets them soon) and then every third day
 * (5, 8, 11...). Change this one function to change the days.
 */
export const visitDay = (day: number) => day % 3 === 2;

/** She is this close (metres, floor distance) and they turn, wave and say one line. Then a rest. */
export const NOTICE = 2.0;
/** A station close-up: family members this close (m, along the floor) to the work step out of the picture until it is over. */
export const CLOSEUP_AWAY = 3.2;
/** ... and anyone this close (m) to the line of sight from the camera to the work. */
export const CLOSEUP_LINE = 1.6;
/** How long before the same person greets her again (seconds). */
export const GREET_COOLDOWN = 40;
/** The button for the thing to do together shows this close (metres). A person in an armchair is farther
 *  from where she can stand, so the numbers differ. */
export const REACH: Record<FamilyId, number> = { mom: 1.5, dad: 1.7, lilah: 1.5, djadju: 1.5, babcia: 1.5 };

/** What the person says (one short line at a time, 18 px or bigger). A line is picked in turn. */
export const LINES: Record<FamilyId, { greet: string[]; done: string }> = {
  mom: { greet: ['Hi sweetie!', 'There is my girl!'], done: 'I love you, Ari!' },
  dad: { greet: ['Hey, kiddo!', 'Hi Ari!'], done: 'Nice one!' },
  lilah: { greet: ['Ari! Ari!', 'Play with me!'], done: 'Yay! Again!' },
  djadju: { greet: ['Hello, Ari!', 'Come here, my star!'], done: 'My favorite girl!' },
  babcia: { greet: ['My sweet Ari!', 'Hello, darling!'], done: 'So much love!' },
};

/** The one thing to do together: the button's picture and word. */
export const ACTIONS: Record<FamilyId, { icon: string; label: string }> = {
  mom: { icon: '\u{1F917}', label: 'Hug' },
  dad: { icon: '\u{1F64C}', label: 'High five' },
  lilah: { icon: '\u{1F9F8}', label: 'Play' },
  djadju: { icon: '\u{1F917}', label: 'Hug' },
  babcia: { icon: '\u{1F917}', label: 'Hug' },
};

/** A place to stand (or sit): x, z, yaw, and for a seat (a beanbag) the height of its top, which is also the floor she stands on there. */
export interface Spot { x: number; z: number; yaw: number; seat?: number }

/**
 * Where each person lives. Chosen to be off every station spot and elf hiding place (at least 0.6 m),
 * out of doorways and out of the way she walks between rooms.
 *  - mom: the kitchen counter next to the stove, back to the room until she turns to say hello
 *  - dad: the yellow armchair in the living room. The chair is turned 205 degrees in blender (rooms_north.py), so its seat
 *    faces north-north-west, away from the camera (yaw -2.705): he sits on the cushion facing the way it faces, with his
 *    back to the chair back (it was yaw -0.72 before, which put him through the back)
 *  - lilah: the playroom: two beanbags and the floor between them
 *  - djadju, babcia: standing on the living-room floor north of the coffee table, talking
 */
export const SPOTS = {
  mom: { x: 7.5, z: -4.95, yaw: Math.PI },
  dad: { x: 1.54, z: -2.32, yaw: -2.705, seat: 0.45 } as Spot,
  lilah: [
    { x: 0.05, z: 4.75, yaw: 0.35, seat: 0.37 },
    { x: 1.0, z: 4.2, yaw: 0 },
    { x: 1.85, z: 4.05, yaw: -0.2 },
    { x: 2.45, z: 4.85, yaw: -0.35, seat: 0.37 },
  ] as Spot[],
  djadju: { x: -1.5, z: -4.4, yaw: 1.15 },
  babcia: { x: -0.5, z: -4.4, yaw: -1.15 },
};

/**
 * How Dad gets out of his chair for the high five. The chair faces north-north-west, so its front is the narrow strip
 * between it and the north furniture (it used to be (1.15, -1.0): BEHIND the chair, so he walked through it). He
 * steps out over the front of the seat (the first point), follows that strip round the chair's right front corner
 * (the second), and stands on the open floor east of the chair (DAD_STEP_TO), where she can reach him from the south
 * and stand beside him. After the slap he walks the same way back. All points are clear of the chair, the sofa and the
 * north furniture for a body of radius 0.25.
 */
export const DAD_STEP_VIA = [{ x: 1.2, z: -3.1 }, { x: 1.95, z: -3.2 }];
export const DAD_STEP_TO = { x: 2.6, z: -2.3 };

/**
 * The height (m above the soles) of the underside of a seated person's bottom and thighs in the seated clips, measured
 * on the model itself (lowest skinned vertex under the hips, soles at 0). The clip pack's own `seat` (leg length x
 * Arianna's) is 0.52 for Dad's new, taller body, which sank him 7 cm into the cushion with his feet through the
 * floor; this is where his body really sits. `SPOTS.dad.seat` is then the height of the top of the cushion's plush.
 */
export const SEAT_UNDER: Partial<Record<FamilyId, number>> = { dad: 0.381 };

/** How far down to her hand Dad bends for the high five: 1 = hands at one height (a deep bow), less looks softer.
 *  (0.65 left the hands 0.30 m apart at the slap, his 0.27 m above hers; 0.85 brings them together.) */
export const DAD_BEND = 0.85;
/** ... and he stands this much (m) farther from her than where the hands meet, so the two faces stay apart in the picture. */
export const DAD_BACK = 0.07;
