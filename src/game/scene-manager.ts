// Scenes (Home now; Town, Dojo, Tennis, School later) plug in through GameScene. The manager owns
// the switch: fade out, throw the old scene away, load and enter the new one, fade back in.
import type * as THREE from 'three';
import { tween } from '../core/tween';

export interface GameScene {
  readonly id: string;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** Fetch models and build everything (may take a while; the screen is faded out). */
  load(): Promise<void>;
  /** Called once, right before the fade-in. */
  enter(): void;
  /** One fixed-size step of game time (seconds). */
  update(dt: number): void;
  /** Called right before dispose, while the screen is faded out. */
  exit(): void;
  dispose(): void;
  /** JSON-safe state for the test hooks. */
  snapshot(): Record<string, unknown>;
}

const FADE = 0.35;

export class SceneManager {
  current: GameScene | null = null;
  private switching = false;
  private fadeK = 0;

  /** setFade(0 = clear .. 1 = covered) draws the fade (a DOM overlay). */
  constructor(private setFade: (k: number) => void) {}

  get busy() {
    return this.switching;
  }

  /** Cover the screen (game time); resolves when fully covered. */
  private fadeOut() {
    const from = this.fadeK;
    return tween(FADE * (1 - from), (k) => this.fade(from + (1 - from) * k));
  }

  private fadeIn() {
    const from = this.fadeK;
    return tween(FADE * from, (k) => this.fade(from * (1 - k)));
  }

  private fade(k: number) {
    this.fadeK = k;
    this.setFade(k);
  }

  /** Switch to a scene. `next.load()` may run while the old scene is still showing. */
  async go(next: GameScene) {
    if (this.switching) return;
    this.switching = true;
    try {
      const loading = next.load();
      if (this.current) await this.fadeOut();
      else this.fade(1);
      await loading;
      if (this.current) {
        this.current.exit();
        this.current.dispose();
      }
      this.current = next;
      next.enter();
      await this.fadeIn();
    } finally {
      this.switching = false;
    }
  }

  update(dt: number) {
    this.current?.update(dt);
  }
}
