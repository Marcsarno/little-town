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

/** What the runner offers a step's own touch handling. */
export interface TouchApi {
  /** Screen distance (game px) from (x, y) to an object, or null if it is out of reach. */
  hit(o: THREE.Object3D, x: number, y: number, pad?: number): number | null;
  /** Count this step as done. */
  done(): void;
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
  /** Custom tap handling (the piano plays any key); return true when the touch was used. */
  touch?(x: number, y: number, api: TouchApi): boolean;
  /** Finishes by itself after this many seconds (no gesture needed). */
  auto?: number;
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
  /** Point the close-up camera somewhere else (swing, fetch); null = back to the station focus. */
  look(at: THREE.Vector3 | null): void;
}

export interface Activity {
  id: StationId;
  /** The verb on the button ("Make pancakes"). */
  label: string;
  /** Emoji picture for the button and the jobs card. */
  icon: string;
  /** Room used when the house gives no entry. */
  room: string;
  /** Height in metres the close-up shows (bigger for the yard games). */
  view: number;
  /** Close-up camera: degrees round from straight behind her (90 = from her side), and pitch. */
  side?: number;
  pitch?: number;
  /** Aim between the work (0) and her face (1), for activities about her (teeth). */
  lookGirl?: number;
  /** Keep her solid in the close-up even when she is in front of the work (she is the show). */
  showGirl?: boolean;
  parts(): PartSpec[];
  /** Set the house to how it looks today (done = finished today). Called after parts are reset. */
  prepare?(c: ActivityCtx, done: boolean): void;
  steps(c: ActivityCtx): Step[];
  /** After the celebration (still in the close-up): free play until "back" (piano). */
  freePlay?: boolean;
  /** After the celebration, before the camera eases back (the swing slows down). */
  finish?(c: ActivityCtx): Promise<void>;
  /** Once control is back (Baxter goes to eat). */
  after?(c: ActivityCtx): void;
}
