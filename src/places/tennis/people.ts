// Arianna and her coach on the court: loaded the way the rest of the game loads people, given the
// shared clip pack's tennis moves, a racket in the hand socket, and measured once: where the middle of
// the strings is at each stroke's `contact` event, where the left hand is at the serve's `toss`, and
// where the throwing hand is at the coach's `release`. The ball is timed to those measured points, so
// it meets the racket whatever the person's size (the pack is fitted to each skeleton).
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadJson, loadModel, type ClipInfo, type Sidecar } from '../../core/models';
import { Actor } from '../../game/actor';
import { makeArianna } from '../../game/cast';
import { addPackClips, loadClipPack, packEvent } from '../../game/clip-pack';
import { makePerson, type PersonLook } from '../../game/placeholder';
import { holdRacket, STRINGS } from './strokes';

export const STROKES = ['tennis_forehand', 'tennis_backhand', 'tennis_volley', 'tennis_serve'] as const;
export type Stroke = (typeof STROKES)[number];
const PACK = ['tennis_ready', 'tennis_shuffle', ...STROKES, 'clap', 'high_five', 'talk', 'throw', 'nod', 'jump'];
const CONTRACT = ['idle', 'walk', 'run', 'cheer', 'wave', 'sit', 'look_around', 'pickup', 'sleep', 'drive'];

/** Only if the clip pack is missing (the placeholder figures): the events as docs/CONTRACTS.md lists them. */
const DOC_EVENTS: Record<string, Record<string, number>> = {
  tennis_forehand: { contact: 0.44 }, tennis_backhand: { contact: 0.46 }, tennis_volley: { contact: 0.26 },
  tennis_serve: { toss: 0.5, contact: 0.98 }, throw: { release: 0.62 }, high_five: { slap: 0.58 },
};
const eventOf = (clip: string, ev: string) => packEvent(clip, ev) ?? DOC_EVENTS[clip]?.[ev] ?? 0.4;

const COACH_LOOK: PersonLook = { skin: 0xd9a27e, hair: 0x2a1c18, top: 0x46b3d0, bottom: 0xffffff, shoes: 0xffffff };

export interface Person {
  actor: Actor;
  racket: THREE.Object3D;
  height: number;
  /** The pack's clips could be fitted to this model. */
  pack: boolean;
  /** Middle of the strings at each stroke's contact, in the person's own frame (facing +Z). */
  contact: Record<Stroke, THREE.Vector3>;
  /** Seconds into each stroke clip of its contact event. */
  contactT: Record<Stroke, number>;
  /** The serve: seconds to the toss and the left hand there (own frame). */
  tossT: number;
  tossHand: THREE.Vector3;
  /** The feed: seconds to the release of `throw` and the right hand there (own frame). */
  releaseT: number;
  releaseHand: THREE.Vector3;
  slapT: number;
}

function contractClips(walk: number, run: number): Record<string, ClipInfo> {
  const out: Record<string, ClipInfo> = {};
  for (const n of CONTRACT) out[n] = n === 'walk' ? { speed: walk } : n === 'run' ? { speed: run } : {};
  return out;
}

/** Pose a copy of the model at `t` s into a pack clip and read points off it (own frame). */
async function measure(actor: Actor, height: number, clip: string, t: number, read: (copy: THREE.Object3D) => THREE.Vector3[]) {
  const pack = await loadClipPack();
  const c = pack?.clipsFor(actor.model, height, actor.name, [clip])?.[0];
  if (!c) return null;
  const holder = new THREE.Group();
  const copy = SkeletonUtils.clone(actor.model);
  holder.add(copy);
  const mixer = new THREE.AnimationMixer(copy);
  const a = mixer.clipAction(c);
  a.play();
  a.time = t;
  mixer.update(0);
  holder.updateMatrixWorld(true);
  return read(copy);
}

const stringsOf = (copy: THREE.Object3D) => {
  const r = copy.getObjectByName('racket');
  return r ? r.localToWorld(STRINGS.clone()) : null;
};
const socketOf = (copy: THREE.Object3D, s: 'L' | 'R') => {
  const o = copy.getObjectByName('socket_hand_' + s) ?? copy.getObjectByName('hand' + s);
  return o ? o.getWorldPosition(new THREE.Vector3()) : null;
};

async function dress(actor: Actor, height: number): Promise<Person> {
  const names = await addPackClips(actor, PACK);
  const pack = names.includes('tennis_forehand');
  const racket = holdRacket(actor.model, height, 'R');
  actor.rest = pack ? 'tennis_ready' : 'idle';
  actor.play(actor.rest, 1, 0);
  const k = height / 1.2;
  // guesses for a figure without the pack (placeholder): model frame, right hand on -X
  const guess: Record<Stroke, THREE.Vector3> = {
    tennis_forehand: new THREE.Vector3(-0.55, 0.72, 0.35).multiplyScalar(k),
    tennis_backhand: new THREE.Vector3(0.5, 0.72, 0.35).multiplyScalar(k),
    tennis_volley: new THREE.Vector3(-0.4, 0.95, 0.45).multiplyScalar(k),
    tennis_serve: new THREE.Vector3(-0.15, 1.75, 0.3).multiplyScalar(k),
  };
  const contact = { ...guess };
  const contactT = {} as Record<Stroke, number>;
  for (const s of STROKES) {
    contactT[s] = eventOf(s, 'contact');
    if (pack) {
      const p = await measure(actor, height, s, contactT[s], (c) => [stringsOf(c) ?? guess[s]]);
      if (p) contact[s] = p[0];
    }
  }
  const tossT = eventOf('tennis_serve', 'toss');
  const releaseT = eventOf('throw', 'release');
  let tossHand = new THREE.Vector3(0.25, 1.0, 0.25).multiplyScalar(k);
  let releaseHand = new THREE.Vector3(-0.3, 1.45, 0.2).multiplyScalar(k);
  if (pack) {
    tossHand = (await measure(actor, height, 'tennis_serve', tossT, (c) => [socketOf(c, 'L') ?? tossHand]))?.[0] ?? tossHand;
    releaseHand = (await measure(actor, height, 'throw', releaseT, (c) => [socketOf(c, 'R') ?? releaseHand]))?.[0] ?? releaseHand;
  }
  return { actor, racket, height, pack, contact, contactT, tossT, tossHand, releaseT, releaseHand, slapT: eventOf('high_five', 'slap') };
}

export async function loadArianna(): Promise<Person> {
  const a = await makeArianna();
  return dress(a, a.sidecar.height ?? 1.2);
}

/**
 * The tennis coach: model `coach_tennis` when its files are there, else Dad's model (so the lesson
 * never waits for art). Chosen at run time; `usingCoachModel` says which.
 */
export async function loadCoach(): Promise<{ coach: Person; usingCoachModel: boolean; modelId: string }> {
  const real = await loadModel('coach_tennis');
  const modelId = real ? 'coach_tennis' : 'dad';
  const side = real?.sidecar ?? (await loadJson<Sidecar>('dad.json'));
  const h = side?.height ?? 1.65;
  const actor = await Actor.create(modelId, h, () => makePerson(COACH_LOOK, h), contractClips(0.9, 2.7));
  const coach = await dress(actor, actor.sidecar.height ?? h);
  return { coach, usingCoachModel: !!real, modelId };
}

const GREG_LOOK: PersonLook = { skin: 0xf2cfb4, hair: 0xa8784e, top: 0xff8a2a, bottom: 0x2a3a6a, shoes: 0xffffff };
/** Gregory's own moves from the pack (docs/CLIPS_HANDOFF.md 8.1): the hyper ones. */
export const GREG_MOVES = ['hyper_idle', 'fist_pump', 'flop', 'flop_up', 'zoomies'];

/**
 * Gregory, her tennis friend (quest 21, docs/IPAD_AND_MATCH.md 1): `gregory.glb` (1.10 m, his own bouncy run), the
 * same tennis dressing as everyone (the pack's strokes, a racket in the right hand, measured contact points), and his
 * hyper moves. Loaded with the club (never in the game's first load). A placeholder figure if the model is missing.
 */
export async function loadGregory(): Promise<Person> {
  const actor = await Actor.create('gregory', 1.1, () => makePerson(GREG_LOOK, 1.1), contractClips(0.886, 2.19));
  const p = await dress(actor, actor.sidecar.height ?? 1.1);
  const got = await addPackClips(actor, GREG_MOVES);
  if (got.includes('hyper_idle')) { actor.rest = 'hyper_idle'; actor.play('hyper_idle', 1, 0); }
  return p;
}

/** A point in a person's own frame -> world, for a person standing at `pos` turned by `yaw`. */
export function toWorld(local: THREE.Vector3, pos: THREE.Vector3, yaw: number) {
  return local.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(pos);
}
