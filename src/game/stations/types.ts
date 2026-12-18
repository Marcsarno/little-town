// Stations: places in the house where Arianna does something (docs/CONTRACTS.md, "Stations").
// A station is a spot, a facing, a close-up camera focus and an activity: a list of steps, each one
// gesture (tap, rub, swipe, hold) plus what moves in response. Nothing can be failed.
import type * as THREE from 'three';
import type { Fx } from '../fx';
import type { Player } from '../player';
import type { Baxter } from '../baxter';
import type { World } from '../collision';
import type { HouseData } from '../house-data';

export const STATION_IDS = ['cook', 'dishes', 'feed', 'bed', 'tidy', 'teeth', 'bath', 'mop', 'tree', 'piano', 'water', 'swing', 'fetch'] as const;
export type StationId = (typeof STATION_IDS)[number];

/** A house.json `stations` entry. */
export interface StationEntry {
  id: string;
  room: string;
  pos: [number, number];
  yaw: number;
  focus: [number, number, number];
  radius: number;
}

export type SwipeDir = 'up' | 'down' | 'left' | 'right' | 'any';

export type Gesture =
  | { kind: 'tap' }
  | { kind: 'rub'; amount: number }        // game px of finger travel over the target
  | { kind: 'swipe'; dir: SwipeDir | THREE.Vector3 }   // screen direction, or a world direction
  | { kind: 'hold'; seconds: number };

/** A box on screen in column px (y down). */
export interface ScreenBox { x: number; y: number; w: number; h: number; name?: string }

/** What the runner offers a step's own touch handling. */
export interface TouchApi {
  /** Distance (column px) from (x, y) to an object's touch box (0 inside), or null if it is out of reach. */
  hit(o: THREE.Object3D, x: number, y: number, pad?: number): number | null;
  /** Count this step as done. */
  done(): void;
  /** An object's touch box on screen (its projected box, at least 64 px a side). */
  box(o: THREE.Object3D): ScreenBox;
  /** The world point on the level y = `height` under a screen point (column px), or null. */
  floor(x: number, y: number, height?: number): THREE.Vector3 | null;
  /** The world point on a plane under a screen point, or null. */
  plane(x: number, y: number, normal: THREE.Vector3, point: THREE.Vector3): THREE.Vector3 | null;
  /** A world point on screen (column px). */
  screen(v: THREE.Vector3): { x: number; y: number };
  /** Tell the runner the touch made progress (holds the hint back). */
  progress(): void;
  /** A right touch landed (sparkles at x, y; default: on the thing), with an optional rising word or number. */
  good(x?: number, y?: number, label?: string): void;
}

export interface Step {
  gesture: Gesture;
  /** What to touch (null: anywhere). The hand hint points at it. */
  target: THREE.Object3D | null;
  /** Called when the step becomes the current one (glow the next key, show a slot...). */
  begin?(): void;
  /** Rub / hold progress 0..1 while the finger works. */
  progress?(k: number): void;
  /** Swipe: the direction actually swiped (screen, unit vector, y down). */
  swiped?(dx: number, dy: number): void;
  /** Custom touch handling (the piano plays any key); return true when the touch was used. */
  touch?(x: number, y: number, api: TouchApi): boolean;
  /** With `touch`: the finger moves (drag, wipe) and lifts. */
  move?(x: number, y: number, api: TouchApi): void;
  up?(x: number, y: number, api: TouchApi): void;
  /** Every thing a touch is accepted on right now (default: [target]); tests check each is reachable. */
  targets?(): THREE.Object3D[];
  /** A gesture area instead of objects (a surface to wipe), column px. */
  area?(api: TouchApi): ScreenBox;
  /** Where the hint hand points (default: the first target, or the middle of the area). */
  aim?(api: TouchApi): { x: number; y: number } | null;
  /** Finishes by itself after this many seconds (no gesture needed). */
  auto?: number;
  /** At most four words beside the hint ring (src/game/hint.ts); default: the gesture's verb. */
  caption?: string;
  /**
   * The picture on the big button while this step is on (default: the activity's). The button's word is always the
   * caption, so the button and the ring never say two different things.
   */
  icon?: string;
  /**
   * 'button': the ring, the caption and the ghost hand go on the big button (press and hold it), not on the thing; for
   * a step whose thing is on her face (the brush at her mouth), so nothing covers her face.
   */
  hintOn?: 'button';
  /** How far a wipe is (0..1, its own finish at 1), for the big meter; rub and hold steps have one by default. */
  meter?(): number;
  /** The house reacts after the gesture; the next step waits for it. */
  react?(): Promise<void>;
}

/** A placeholder part: built only when the house has no `st_<id>_<name>`. */
export interface PartSpec {
  name: string;
  /** Station-local position: x to her right, y up from the floor, z forward (toward what she faces). */
  at: [number, number, number];
  /** Turn about y (relative to the station's facing). */
  rotY?: number;
  /** Parent part (name) for children such as dirt on a plate or plant stages. */
  parent?: string;
  hidden?: boolean;
  /** Made in code on purpose (a small handheld prop with no house model yet): not reported as a missing placeholder. */
  code?: boolean;
  make(): THREE.Object3D;
}

/** Everything an activity may touch while it runs. */
export interface ActivityCtx {
  id: StationId;
  entry: StationEntry;
  /** A part by name (real or placeholder; always there). */
  part(name: string): THREE.Object3D;
  /** True when the part came from the house model. */
  isReal(name: string): boolean;
  /** Station-local point (see PartSpec.at) in world space. */
  local(x: number, y: number, z: number): THREE.Vector3;
  /** Facing direction (unit, world xz). */
  forward: THREE.Vector3;
  right: THREE.Vector3;
  focus: THREE.Vector3;
  scene: THREE.Scene;
  house: THREE.Object3D;
  data: HouseData;
  world: World;
  fx: Fx;
  player: Player;
  baxter: Baxter;
  /** A tween on game time that stops moving things if the activity is left. */
  tween(dur: number, fn: (k: number) => void): Promise<void>;
  wait(seconds: number): Promise<void>;
  /** Run fn every frame while the activity runs. */
  every(fn: (dt: number) => void): void;
  /** False once the player has left with the back button. */
  readonly live: boolean;
  /** Point the close-up camera somewhere else (swing, fetch); null = back to the framed working area. */
  look(at: THREE.Vector3 | null): void;
  /** Unit vector from the work toward the close-up camera (to turn a plate to face her). */
  toCamera(): THREE.Vector3;
  /**
   * A new close-up mid-activity (a long quest station with chapters, each from its own angle): degrees round from
   * behind her and pitch as Activity.side / pitch, the field of view, the working area to fit (girl: her figure in
   * it too, where she stands now). The camera swings there smoothly (`cut`: at once); `at` (station-local x, z)
   * turns the angle about another facing than the station's (a chapter at the stove).
   */
  reframe(o: { side: number; pitch: number; fov?: number; frame: (THREE.Object3D | THREE.Vector3)[]; girl?: boolean; cut?: boolean; facing?: THREE.Vector3 }): void;
  /** Run fn when the activity ends, finished or left mid-way (take away things it added to the scene). */
  cleanup(fn: () => void): void;
}

export interface Activity {
  id: StationId;
  /** The verb on the button ("Make pancakes"). */
  label: string;
  /** Emoji picture for the button and the jobs card. */
  icon: string;
  /** Room used when the house gives no entry. */
  room: string;
  /** Rough size in metres of the working area (documentation; the close-up is fitted to `frame`). */
  view: number;
  /**
   * The working area the close-up frames into the play rect (docs/PORTRAIT.md 3): every target of
   * every step plus her hands or the tool. Default: every part plus her hands.
   */
  frame?(c: ActivityCtx): (THREE.Object3D | THREE.Vector3)[];
  /** Close-up camera: degrees round from straight behind her (90 = from her side), and pitch. */
  side?: number;
  pitch?: number;
  /** Px between the working area and the play rect's edges (default 24; the piano's keys use the room). */
  margin?: number;
  /** Close-up field of view in degrees (default 40; wider brings the camera in, e.g. inside a small bathroom). */
  fov?: number;
  /**
   * A hard cut to the close-up once she is at her spot and in her pose (`settle`), instead of the camera easing in
   * while she walks (a close-up that passes through a wall on the way, like the sink's).
   */
  cut?: boolean;
  /** With `cut`: put her in her pose at the spot before the cut (step onto the stool). */
  settle?(c: ActivityCtx): Promise<void> | void;
  /**
   * Where she stands for the close-up (world point on the floor) and what she faces; default: the
   * station's spot, facing the station's way. Chosen so that she covers no target from the camera.
   */
  stand?(c: ActivityCtx): { at: THREE.Vector3; face?: THREE.Vector3 };
  /**
   * Her whole figure is part of the close-up's working area (default true), so she is never cut by
   * the edge; false when the activity frames her itself or keeps her out of the picture.
   */
  girlInFrame?: boolean;
  /** Baxter takes part (bath, fetch); otherwise he lies down out of the picture while it lasts. */
  dog?: boolean;
  /** Things besides a target that may sit in front of it (its own prop: the bubbles on Baxter). */
  props?(c: ActivityCtx): THREE.Object3D[];
  parts(): PartSpec[];
  /** Set the house to how it looks today (done = finished today). Called after parts are reset. */
  prepare?(c: ActivityCtx, done: boolean): void;
  steps(c: ActivityCtx): Step[];
  /**
   * The task's count for the big progress row (src/game/hint.ts): `of` pictures of `icon`, `done()` filled in.
   * Default: one star per step.
   */
  tally?(c: ActivityCtx): { icon: string; of: number; done(): number };
  /** After the celebration (still in the close-up): free play until "back" (piano). */
  freePlay?: boolean;
  /** After the celebration, before the camera eases back (the swing slows down). */
  finish?(c: ActivityCtx): Promise<void>;
  /** Once control is back (Baxter goes to eat). */
  after?(c: ActivityCtx): void;
  /**
   * A quest version of the activity (src/game/quests: the cook station bakes 'cookies' or 'pierogi'):
   * change how parts look for this run only, undoing it with c.cleanup().
   */
  variant?(c: ActivityCtx, name: string): void;
}
