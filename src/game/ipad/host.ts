// How a scene joins Arianna's iPad (docs/IPAD.md). Every scene (the home, the town, each place) has a method
// `ipadHost()` that returns this small object; the iPad (src/game/ipad/ipad.ts) does the rest the same way
// everywhere: the button, lifting it, the first-person view, the apps, putting it away.
import type * as THREE from 'three';
import type { Actor } from '../actor';

/** Her body for the lift: she plays `ipad_out` / `ipad_away` when she stands; seated (the car, a desk) the camera only. */
export interface IpadBody {
  actor: Actor;
  stands: boolean;
}

export interface IpadHost {
  /**
   * The button may show now: no mini-game step, lesson rally, quest camera beat, line, reward card or sheet on screen,
   * the car not moving, nothing being loaded. Asked every frame.
   */
  free(): boolean;
  /** Her body on screen, or null (a scene without her: the squishy shop). */
  body(): IpadBody | null;
  /** Where her eyes are and the way she looks (world, metres; yaw 0 = +Z), when there is no body to read them from. */
  eye?(): { pos: THREE.Vector3; yaw: number };
  /** What she sits in (the car): never put out of sight at her eyes, however near (the iPad hides near things). */
  keep?(): THREE.Object3D | null;
  /** Where she is, for the map: 'home', 'town' (driving), 'park', or a place id. */
  here(): string;
  /** In town: the car's (or her) floor position, for the map's "You are here". */
  spot?(): { x: number; z: number } | null;
  /**
   * Can the map send her somewhere from here now (a place that is in the middle of its lesson says no: "After the
   * lesson")? Default yes.
   */
  canLeave?(): boolean;
  /**
   * Start the next leg of a trip to `to` by the scene's own way (the town's auto-drive, the home's way out to the car,
   * a place's own leave). 'ok': this scene did its part; 'later': not now, ask again next frame; 'no': it cannot.
   */
  go(to: string): 'ok' | 'later' | 'no';
  /** The trip is still on its way in this scene (the car drives itself there); false once it stopped for good. */
  going?(): boolean;
  /** "Play again" for a finished quest works here (the home): start it again; false if it cannot now. */
  again?(id: string): boolean;
  /** The button's top (column px) when this scene needs it elsewhere than the usual spot; null: the usual spot. */
  buttonTop?(): number | null;
  /** The iPad comes out (true) or is away again (false): put down what is in her right hand (the racket). */
  hold?(on: boolean): void;
  /** After a reply to a message: show the way to the giver as the scene already does (Baxter, "Let's go!"). */
  guide?(): void;
}

/** A GameScene that joins the iPad. */
export interface IpadScene {
  ipadHost(): IpadHost | null;
}
