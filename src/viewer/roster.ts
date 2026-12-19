// The twenty-two characters of the game, in the order the viewer's strip shows them. Names come from the game's
// own data where it has them (family-data, park-data, the dojo's data); the rest from the places' own notes
// (Ms. Nora and Jo at school: src/places/school/people.ts, Pippa: src/places/squishy_shop/pippa.ts).
import { FAMILY_NAME } from '../game/family-data';
import { COACH, KIDS } from '../places/dojo/data';
import { FRIEND_NAME } from '../places/town/park-data';

export interface Character {
  id: string;
  name: string;
  group: string;
  /** Two letters on the strip's badge. */
  badge: string;
  /** Badge colour (hue, degrees). */
  hue: number;
  /** A dog has its own skeleton: the people's clip pack does not play on it. */
  dog?: boolean;
}

const kid = (id: string) => KIDS.find((k) => k.model === id)?.name ?? id;

export const ROSTER: Character[] = [
  { id: 'arianna', name: 'Arianna', group: 'Family', badge: 'Ar', hue: 8 },
  { id: 'arianna_new', name: 'Arianna (new model, on trial)', group: 'Family', badge: 'An', hue: 14 },
  { id: 'mom', name: FAMILY_NAME.mom, group: 'Family', badge: 'Mo', hue: 330 },
  { id: 'dad', name: FAMILY_NAME.dad, group: 'Family', badge: 'Da', hue: 215 },
  { id: 'lilah', name: FAMILY_NAME.lilah, group: 'Family', badge: 'Li', hue: 285 },
  { id: 'babcia', name: FAMILY_NAME.babcia, group: 'Family', badge: 'Ba', hue: 30 },
  { id: 'djadju', name: FAMILY_NAME.djadju, group: 'Family', badge: 'Dj', hue: 160 },
  { id: 'baxter', name: 'Baxter', group: 'Pets', badge: 'Bx', hue: 40, dog: true },
  { id: 'gumdrop', name: 'Gumdrop', group: 'Pets', badge: 'Gu', hue: 120 },
  { id: 'harper', name: FRIEND_NAME.harper, group: 'Park friends', badge: 'Ha', hue: 340 },
  { id: 'kayla', name: FRIEND_NAME.kayla, group: 'Park friends', badge: 'Ka', hue: 190 },
  { id: 'chris', name: FRIEND_NAME.chris, group: 'Park friends', badge: 'Ch', hue: 100 },
  { id: 'teacher', name: 'Ms. Nora', group: 'School', badge: 'Mn', hue: 235 },
  { id: 'classmate_jo', name: 'Jo', group: 'School', badge: 'Jo', hue: 150 },
  { id: 'classmate_maya', name: 'Maya', group: 'School', badge: 'My', hue: 45 },
  { id: 'clerk', name: 'Pippa (shop)', group: 'Squishy shop', badge: 'Pi', hue: 5 },
  { id: 'coach_tennis', name: 'Tennis coach', group: 'Tennis', badge: 'Tc', hue: 195 },
  { id: 'arianna_gi', name: 'Arianna (gi)', group: 'Jiu-jitsu', badge: 'Ag', hue: 20 },
  { id: 'coach_dojo', name: COACH.name, group: 'Jiu-jitsu', badge: 'Ra', hue: 255 },
  { id: 'leo_gi', name: kid('leo_gi'), group: 'Jiu-jitsu', badge: 'Le', hue: 25 },
  { id: 'zoe_gi', name: kid('zoe_gi'), group: 'Jiu-jitsu', badge: 'Zo', hue: 300 },
  { id: 'sam_gi', name: kid('sam_gi'), group: 'Jiu-jitsu', badge: 'Sa', hue: 70 },
  { id: 'maya_gi', name: kid('maya_gi') + ' (gi)', group: 'Jiu-jitsu', badge: 'Mg', hue: 50 },
];
