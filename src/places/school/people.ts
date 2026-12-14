// The people at school: Arianna, Ms. Nora (the teacher) and her classmates Maya and Jo, from their
// real models when they are there (the placeholder figure in their colours when not), with the
// shared clip pack's school and playground moves. Sitting: a seated clip is made for a seat at the
// person's own height (`seat_height` for `sit`, the pack's fitted `seat` for the others), so the
// person is lifted (or lowered) by the difference to the real chair or swing seat.
import * as THREE from 'three';
import type { ClipInfo } from '../../core/models';
import { Actor } from '../../game/actor';
import { makeArianna } from '../../game/cast';
import { addPackClips, packFit } from '../../game/clip-pack';
import { makePerson, type PersonLook } from '../../game/placeholder';
import { attachProps } from '../clips/props';

const CONTRACT = ['idle', 'walk', 'run', 'cheer', 'wave', 'sit', 'look_around', 'pickup', 'sleep', 'drive'];
const KID_PACK = ['hand_up', 'read_sit', 'clap', 'jump', 'high_five', 'tag_run', 'swing_sit', 'slide_sit', 'kick_ball', 'catch', 'nod'];
const TEACHER_PACK = ['talk', 'nod', 'clap'];

export const SEATED = new Set(['sit', 'hand_up', 'read_sit', 'swing_sit']);

function contractClips(walk: number, run: number): Record<string, ClipInfo> {
  const out: Record<string, ClipInfo> = {};
  for (const n of CONTRACT) out[n] = n === 'walk' ? { speed: walk } : n === 'run' ? { speed: run } : {};
  return out;
}

export interface Person {
  id: string;
  actor: Actor;
  height: number;
  /** The real model (not the placeholder figure). */
  real: boolean;
  /** The pack's clips could be fitted. */
  pack: boolean;
  /** Height of the surface the person sits on now (null: standing on the floor). */
  seatTop: number | null;
  book: THREE.Object3D[];
}

const LOOKS: Record<string, PersonLook> = {
  teacher: { skin: 0xe9b998, hair: 0x3b2a2a, top: 0x7aa7e0, bottom: 0x4a3f63, shoes: 0x4a2f3c },
  classmate_maya: { skin: 0xc98f6b, hair: 0x2a1c18, top: 0xf5c453, bottom: 0x3f6fb5, shoes: 0xffffff },
  classmate_jo: { skin: 0xf3cfb0, hair: 0xd9a24a, top: 0x7fc8a9, bottom: 0x6a5acd, shoes: 0xe0566b },
};
const HEIGHT: Record<string, number> = { teacher: 1.55, classmate_maya: 1.18, classmate_jo: 1.22 };

async function dress(id: string, actor: Actor, names: string[]): Promise<Person> {
  const got = await addPackClips(actor, names);
  const real = actor.model.getObjectByName('head') !== undefined && actor.model.getObjectByName('hips') !== undefined;
  return { id, actor, height: actor.sidecar.height ?? HEIGHT[id] ?? 1.2, real, pack: got.length > 0, seatTop: null, book: [] };
}

export async function loadPeople() {
  const [girl, teacher, maya, jo] = await Promise.all([
    makeArianna().then((a) => dress('arianna', a, KID_PACK)),
    ...(['teacher', 'classmate_maya', 'classmate_jo'] as const).map(async (id) => {
      const h = HEIGHT[id];
      const a = await Actor.create(id, h, () => makePerson(LOOKS[id], h), contractClips(id === 'teacher' ? 0.9 : 1.1, id === 'teacher' ? 2.4 : 2.6));
      return dress(id, a, id === 'teacher' ? TEACHER_PACK : KID_PACK);
    }),
  ]);
  return { girl, teacher, maya, jo };
}

/** Seat height a clip is made for on this person (m above the floor it stands on). */
export function seatOf(p: Person, clip: string): number {
  const a = p.actor;
  if (clip === 'sit' || !a.has(clip)) return a.sidecar.seat_height ?? 0.2 * p.height;
  return packFit(a, clip)?.seat ?? a.sidecar.seat_height ?? 0.2 * p.height;
}

/** The current clip's name when it is played (the placeholder falls back to idle/sit). */
const playable = (p: Person, clip: string) => (p.actor.has(clip) ? clip : SEATED.has(clip) ? 'sit' : 'idle');

/**
 * Sit the person on a surface `top` m high at (x, z), facing `yaw`, playing a seated clip. The
 * person's origin goes to top - (the clip's seat height), so the seat of the pants is on the chair.
 */
export function sitOn(p: Person, x: number, z: number, top: number, yaw: number, clip = 'sit') {
  p.seatTop = top;
  const c = playable(p, clip);
  p.actor.object.position.set(x, top - seatOf(p, c), z);
  p.actor.yaw = yaw;
  p.actor.rest = c;
  p.actor.play(c, 1, 0.25);
  showBook(p, c === 'read_sit');
}

/** Change the seated clip (keeps the seat): lifts or lowers by the clip's own seat height. */
export function seatedClip(p: Person, clip: string, once = false) {
  if (p.seatTop === null) return Promise.resolve();
  const c = playable(p, clip);
  p.actor.object.position.y = p.seatTop - seatOf(p, c);
  showBook(p, c === 'read_sit');
  if (once) {
    return p.actor.playOnce(c).then(() => {
      if (p.seatTop !== null) {
        p.actor.object.position.y = p.seatTop - seatOf(p, p.actor.rest);
        showBook(p, p.actor.rest === 'read_sit');
      }
    });
  }
  p.actor.rest = c;
  p.actor.play(c, 1, 0.25);
  return Promise.resolve();
}

/** Stand up on the floor at the person's spot. */
export function standUp(p: Person) {
  p.seatTop = null;
  p.actor.object.position.y = 0;
  p.actor.rest = 'idle';
  p.actor.play('idle', 1, 0.2);
  showBook(p, false);
}

function showBook(p: Person, on: boolean) {
  if (on && !p.book.length) p.book = attachProps(p.actor.model, { L: 'book' }, p.height);
  for (const b of p.book) b.visible = on;
}

/** Where the seat of the pants is (y of the surface the clip is made for, from the person's origin). */
export function seatErr(p: Person): number | null {
  if (p.seatTop === null) return null;
  const c = p.actor.current;
  return p.actor.object.position.y + seatOf(p, c) - p.seatTop;
}
