// Quests (docs/QUESTS.md): the data shapes and the scene adapter interface.
// A quest is a list of steps; a step is one kind of thing to do (go somewhere, find things, do a
// station, give something to someone, press the quest button, or a custom bit) in one scene. Scenes
// (the home now; the town and each place later) adapt the steps to what they have.
import type * as THREE from 'three';
import type { Line } from './text';

/** Who can talk or be a giver. */
export type Who = 'mom' | 'dad' | 'lilah' | 'djadju' | 'babcia' | 'gumdrop' | 'baxter' | 'arianna'
  /** People out in the town and the places: Kayla and Harper (the park), Coach Theo (tennis), the shoe store's clerk,
   *  Ms. Nora (school) and Coach Rafa (the jiu-jitsu gym); Pippa (the squishy shop, out at its door in the town for
   *  quest 16) and Maya and Jo (her classmates, quest 17); Gregory (her tennis friend at the club, quest 21). */
  | 'kayla' | 'harper' | 'theo' | 'clerk' | 'nora' | 'rafa' | 'pippa' | 'maya' | 'jo' | 'gregory';

/**
 * A thing a step points at. The scene the step is in turns it into a place in its world.
 *   person: someone of the family, Gumdrop or Baxter
 *   station: a station spot (src/game/stations)
 *   spot: a named spot the scene knows (home: a house door id, or any named node of house.glb)
 */
export type Ref = { person: Who } | { station: string } | { spot: string };

export type StepKind =
  /** Walk to `to` (within `radius`). */
  | 'goto'
  /** Find `count` hidden things of the set `find` (tap one, or walk into it). */
  | 'find'
  /** Do station `station` (optionally a quest version of it, `variant`); counts when it is finished. */
  | 'station'
  /** Walk up to `to` holding `carry`: it is handed over. */
  | 'give'
  /** Near `to`, the quest button (`button`) shows; pressing it runs the step's custom bit. */
  | 'act'
  /** The one special bit of a quest, written in code (`custom` names it). */
  | 'custom'
  /** Town and places (later builders): drive to a place, collect while driving, lead followers. */
  | 'place' | 'collect' | 'lead';

export interface StepDef {
  /** Short id, unique in the quest (tests and the save use the step's index). */
  id: string;
  kind: StepKind;
  /** The scene the step happens in: 'home' (default), 'town' or a place id. */
  where?: string;
  /** Icon of the strip (emoji). */
  icon: string;
  /** What the strip says (from text.ts). */
  strip: string;
  to?: Ref;
  radius?: number;
  station?: string;
  /** A quest version of a station (cook: 'cookies', 'pierogi'). */
  variant?: string;
  /** The station button's words while this step is on (from text.ts). */
  button?: string;
  /** find: the set of hidden things and how many. */
  find?: string;
  count?: number;
  /** What she holds while the step is on (a prop name). Both-arms things use the `carry` clip. */
  carry?: string;
  /** custom / act: the hook name (the scene adapter runs it). */
  custom?: string;
  say?: Line[];
  after?: Line[];
}

export interface QuestDef {
  id: string;
  /** Order in docs/QUESTS.md section 3 (1..10; 0 is the opening pierogi quest). */
  n: number;
  title: string;
  giver: Who;
  stars: number;
  bubbles: number;
  keepsake: string;
  /** Keepsake's name on the card, and its emoji for the card. */
  keepName: string;
  keepIcon: string;
  /** People who must be at home while the quest is offered or on (the grandparents come to visit for it). */
  cast?: Who[];
  /**
   * Where the giver waits with the "!" when it is not the home: 'town' (Kayla by the road) or a place id
   * ('tennis'). Anywhere else the strip says `call` and the way there shows (the guide, the "!" on a door).
   */
  giverAt?: string;
  /** The strip that calls her to a giver somewhere else ("Kayla wants you by the park"). */
  call?: string;
  callIcon?: string;
  intro: Line[];
  steps: StepDef[];
  /**
   * The reward may depend on how it went (quest 21, the match: a win gives the keepsake, a first loss a smaller
   * reward). Called by the manager with the usual reward; `owned`: the keepsake is already on the shelf.
   */
  reward?: (base: Reward, info: { fresh: boolean; owned: boolean }) => Reward;
}

/**
 * What a scene offers the quests. The home builds a full one (home.ts); the town and the places get a
 * minimal one (adapters.ts) that later builders fill in. A scene creates its adapter when it is entered
 * and calls `quests.attach(adapter)`; `quests.detach(adapter)` when it is left.
 */
export interface QuestScene {
  /** 'home', 'town' or the place id. */
  readonly where: string;
  /**
   * Run step `index` of quest `def` here; resolve when it is done. Return null when this scene cannot run
   * it (it is somewhere else): the manager then shows the way with `wayTo`.
   */
  runStep(def: QuestDef, index: number): Promise<void> | null;
  /** Show the way to another scene (home: an edge pointer to the door; town: the where-to guide). */
  wayTo(where: string | null): void;
  /** Show the "!" bubble over the giver of the quest on offer (null: none); resolves when she taps it. */
  offer(def: QuestDef | null): Promise<void> | null;
  /** Say lines (speech bubbles, one tap each). */
  talk(lines: Line[]): Promise<void>;
  /** The end of a quest: the reward card (and the keepsake flying to the shelf at home). */
  reward(def: QuestDef, r: Reward): Promise<void>;
  /** Show or hide the quest strip (the manager says what it shows). */
  strip(text: string | null, icon?: string): void;
  /** Called every frame by the scene. */
  update(dt: number): void;
  dispose(): void;
}

export interface Reward { stars: number; bubbles: number; keepsake: string | null; replay: boolean }

/** Where a thing is, for the guide (world point to put the arrow over, floor point to walk to). */
export interface Place3 { at: THREE.Vector3; floor: { x: number; z: number }; name: string }
