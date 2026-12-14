// The characters of the home scene, with the contract's heights and clip names. Speeds here are
// only defaults: a model's sidecar json wins.
import { loadModel, type ClipInfo } from '../core/models';
import { Actor } from './actor';
import { FAMILY_HEIGHT, type FamilyId } from './family-data';
import { ELF_POSES } from './house-data';
import { wearSavedLook } from './look';
import { LOOKS, makeDog, makePerson } from './placeholder';

const PERSON_CLIPS = ['idle', 'walk', 'run', 'cheer', 'wave', 'sit', 'look_around', 'pickup', 'sleep', 'drive'];
const DOG_CLIPS = ['idle', 'walk', 'run', 'sit', 'bark', 'sniff', 'jump', 'sleep'];

function clips(names: string[], speeds: Record<string, number>): Record<string, ClipInfo> {
  const out: Record<string, ClipInfo> = {};
  for (const n of names) out[n] = speeds[n] !== undefined ? { speed: speeds[n] } : {};
  return out;
}

export const HEIGHT = { arianna: 1.2, gumdrop: 0.36, baxter: 0.42 };

/** Arianna in her everyday clothes, dressed in the look she chose at her wardrobe (src/game/look.ts). */
export const makeArianna = () =>
  Actor.create('arianna', HEIGHT.arianna, () => makePerson(LOOKS.arianna, HEIGHT.arianna), clips(PERSON_CLIPS, { walk: 1.15, run: 2.6 })).then(wearSavedLook);

export const makeGumdrop = () =>
  Actor.create('gumdrop', HEIGHT.gumdrop, () => makePerson(LOOKS.gumdrop, HEIGHT.gumdrop, true), clips([...PERSON_CLIPS, ...ELF_POSES, 'caught'], { walk: 0.4, run: 0.9 }));

export const makeBaxter = () =>
  Actor.create('baxter', HEIGHT.baxter, () => makeDog(HEIGHT.baxter), clips(DOG_CLIPS, { walk: 0.9, run: 2.8 }));

/**
 * A family member (Mom, Dad, Lilah, Djadju, Babcia) from its real model, or null when the model is not
 * there: the home never shows a placeholder stand-in for a person who is part of the family.
 */
export async function makeFamily(id: FamilyId): Promise<Actor | null> {
  if (!(await loadModel(id))) return null;
  return Actor.create(id, FAMILY_HEIGHT[id], () => makePerson(LOOKS.arianna, FAMILY_HEIGHT[id]), clips(PERSON_CLIPS, { walk: 0.8, run: 2.2 }));
}
