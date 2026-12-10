// The characters of the home scene, with the contract's heights and clip names. Speeds here are
// only defaults: a model's sidecar json wins.
import type { ClipInfo } from '../core/models';
import { Actor } from './actor';
import { LOOKS, makeDog, makePerson } from './placeholder';

const PERSON_CLIPS = ['idle', 'walk', 'run', 'cheer', 'wave', 'sit', 'look_around', 'pickup', 'sleep', 'drive'];
export const ELF_POSES = ['pose_sit', 'pose_hang', 'pose_lie', 'pose_peek', 'pose_handstand', 'pose_wave'];
const DOG_CLIPS = ['idle', 'walk', 'run', 'sit', 'bark', 'sniff', 'jump', 'sleep'];

function clips(names: string[], speeds: Record<string, number>): Record<string, ClipInfo> {
  const out: Record<string, ClipInfo> = {};
  for (const n of names) out[n] = speeds[n] !== undefined ? { speed: speeds[n] } : {};
  return out;
}

export const HEIGHT = { arianna: 1.2, gumdrop: 0.36, baxter: 0.42 };

export const makeArianna = () =>
  Actor.create('arianna', HEIGHT.arianna, () => makePerson(LOOKS.arianna, HEIGHT.arianna), clips(PERSON_CLIPS, { walk: 1.15, run: 2.6 }));

export const makeGumdrop = () =>
  Actor.create('gumdrop', HEIGHT.gumdrop, () => makePerson(LOOKS.gumdrop, HEIGHT.gumdrop, true), clips([...PERSON_CLIPS, ...ELF_POSES, 'caught'], { walk: 0.4, run: 0.9 }));

export const makeBaxter = () =>
  Actor.create('baxter', HEIGHT.baxter, () => makeDog(HEIGHT.baxter), clips(DOG_CLIPS, { walk: 0.9, run: 2.8 }));
