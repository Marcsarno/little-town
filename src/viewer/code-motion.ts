// Movement the game makes with code instead of stored clips. Found by reading src/ (grep for actor.object
// rotation / position / scale writes, Wobbler, Actor.locomote, bone writes). The viewer plays the ones it can through
// the game's own functions ("play"); the rest are listed with where to see them ("list"). The list was made by
// reading, so a motion that no file mentions in a way grep finds could be missing: docs/VIEWER.md says so.

export interface CodeMotion {
  id: string;
  name: string;
  /** play: the viewer can run it on the character; list: only described; always: already part of every clip. */
  mode: 'play' | 'list' | 'always';
  /** What it does, one short sentence. */
  what: string;
  /** Where the game does it, for "see it in the game at ...". */
  where: string;
  /** play: how it is run. */
  run?: { kind: 'locomote'; speed: 'walk' | 'run' | number } | { kind: 'poke' };
}

export const CODE_MOTIONS: CodeMotion[] = [
  {
    id: 'locomote_walk', name: 'Walk at her speed', mode: 'play', run: { kind: 'locomote', speed: 'walk' },
    what: 'Actor.locomote picks walk and sets its playback rate from the ground speed, so feet do not slide.',
    where: 'everywhere people walk (src/game/actor.ts)',
  },
  {
    id: 'locomote_slow', name: 'Walk slowly (0.5 m/s)', mode: 'play', run: { kind: 'locomote', speed: 0.5 },
    what: 'The same code at a low speed: the walk clip slows down to match.',
    where: 'when someone starts or stops moving (src/game/actor.ts)',
  },
  {
    id: 'locomote_run', name: 'Run at her speed', mode: 'play', run: { kind: 'locomote', speed: 'run' },
    what: 'Actor.locomote switches to the run clip above the middle of walk and run speed.',
    where: 'everywhere people run (src/game/actor.ts)',
  },
  {
    id: 'poke', name: 'Poke wobble', mode: 'play', run: { kind: 'poke' },
    what: 'Wobbler.poke: a squash and a springy wobble back. The game uses it on room things she taps; here it is on the character.',
    where: 'home: tapped furniture and toys (src/game/wobble.ts, home-scene.ts)',
  },
  {
    id: 'chin_up', name: 'Chin tip for the camera', mode: 'always',
    what: 'Actor.update tips every person\'s head up 15 degrees after the clip, so the face shows from the high camera (not Baxter, Gumdrop or lying clips). Already on in every clip here.',
    where: 'every place (src/game/actor.ts)',
  },
  {
    id: 'hat_rules', name: 'Hats and back items hide', mode: 'always',
    what: 'look.ts hides head items while she lies down, back items while her back is against something, and shows the wand only when her hands are free. Already on here.',
    where: 'home wardrobe, every place (src/game/look.ts)',
  },
  {
    id: 'pop_in', name: 'Soft pop-in', mode: 'list',
    what: 'A person grows from nothing with a little overshoot when they appear (family at home, friends at the park).',
    where: 'home: the family arriving; the park: friends arriving (src/game/family.ts, src/places/town/park.ts)',
  },
  {
    id: 'dad_bend', name: 'Dad bends for the high five', mode: 'list',
    what: 'Dad\'s waist bones bend after the clip so his hand meets a small hand.',
    where: 'home: high five with Dad (src/game/family.ts, bendWaist)',
  },
  {
    id: 'swing', name: 'Swing seat and body tilt', mode: 'list',
    what: 'The swing seat and her body pitch back and forth on a sine, plus a hop on and a hop off.',
    where: 'home: the swing job in the backyard (src/game/stations/fun.ts)',
  },
  {
    id: 'hops', name: 'Hop arcs between spots', mode: 'list',
    what: 'A person hops along a sine arc between two spots (hopscotch squares, the slide landing, getting into or out of the car).',
    where: 'school: playground; town: the car (src/places/school/activities.ts, src/places/town/scene.ts)',
  },
  {
    id: 'catch_lean', name: 'Side step and lean to catch', mode: 'list',
    what: 'Jo steps sideways and leans over while the ball flies.',
    where: 'school: playground ball game (src/places/school/activities.ts)',
  },
  {
    id: 'tag_circle', name: 'Tag run in a circle', mode: 'list',
    what: 'Friends run round a painted circle, turning to face the way they run.',
    where: 'school: recess (src/places/school/recess.ts)',
  },
  {
    id: 'twirl', name: 'Dress-up twirl and drag turn', mode: 'list',
    what: 'She turns to face the screen, spins when something new goes on, and follows a finger drag.',
    where: 'home: wardrobe (src/game/wardrobe-ui.ts)',
  },
  {
    id: 'baxter_ai', name: 'Baxter follows, sits and barks', mode: 'list',
    what: 'Baxter keeps about a metre from her, runs to catch up, sits after 3 s of her standing still, and barks every 7 to 15 s. It needs the house\'s floor plan, so it cannot run here.',
    where: 'home and the park (src/game/baxter.ts)',
  },
];
