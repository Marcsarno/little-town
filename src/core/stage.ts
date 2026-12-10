// The renderer, the landscape layout and the automatic render-scale guard.
// An upright phone gets the whole game turned 90 degrees (container rotated with CSS), so the game
// always works in landscape "game pixels"; toGame() converts touch coordinates back.
import * as THREE from 'three';
import { params } from './params';

const MAX_RATIO = 2.5;
const MIN_RATIO = 1;
const STEP = 0.25;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  /** Game size in CSS px (landscape). */
  width = 1;
  height = 1;
  /** True when the phone is upright and the game is turned. */
  rotated = false;
  /** Current pixel ratio (render scale). */
  ratio: number;
  private ceiling: number;
  private failures = new Map<number, number>();
  private win = { t: 0, n: 0, low: 0, high: 0 };
  fps = 60;
  private resizeHandlers: (() => void)[] = [];

  constructor(readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.ceiling = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
    this.ratio = params.scale ?? this.ceiling;
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  onResize(f: () => void) {
    this.resizeHandlers.push(f);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.rotated = h > w * 1.05;
    this.width = this.rotated ? h : w;
    this.height = this.rotated ? w : h;
    const st = this.container.style;
    st.width = this.width + 'px';
    st.height = this.height + 'px';
    st.transform = this.rotated ? `translate(${w}px, 0) rotate(90deg)` : '';
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.width, this.height);
    // one CSS unit that scales the HUD with the short side of the landscape screen
    document.documentElement.style.setProperty('--u', Math.min(this.width / 100, this.height / 46) + 'px');
    for (const f of this.resizeHandlers) f();
  }

  /** Client (screen) coordinates -> game px (handles the turned portrait layout). */
  toGame(x: number, y: number) {
    return this.rotated ? { x: y, y: window.innerWidth - x } : { x, y };
  }

  /** Game px -> client coordinates (the inverse of toGame). */
  toClient(x: number, y: number) {
    return this.rotated ? { x: window.innerWidth - y, y: x } : { x, y };
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const aspect = this.width / this.height;
    if (camera.aspect !== aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    this.renderer.render(scene, camera);
  }

  /**
   * Feed real frame times from the animation loop. If the frame rate stays under 50 for two
   * 2-second windows the pixel ratio steps down; after 8 s with headroom it steps back up, but
   * a level that was too slow twice is never tried again.
   */
  measure(realDt: number) {
    const w = this.win;
    w.t += realDt;
    w.n++;
    if (w.t < 2) return;
    this.fps = w.n / w.t;
    w.t = 0;
    w.n = 0;
    if (params.scale !== null || document.hidden) return;
    w.low = this.fps < 50 ? w.low + 1 : 0;
    w.high = this.fps >= 58 ? w.high + 1 : 0;
    if (w.low >= 2 && this.ratio > MIN_RATIO) {
      const n = (this.failures.get(this.ratio) ?? 0) + 1;
      this.failures.set(this.ratio, n);
      if (n >= 2) this.ceiling = Math.min(this.ceiling, this.ratio - STEP);
      this.setRatio(this.ratio - STEP);
    } else if (w.high >= 4 && this.ratio + STEP <= this.ceiling) {
      this.setRatio(this.ratio + STEP);
    }
  }

  private setRatio(r: number) {
    this.ratio = Math.max(MIN_RATIO, Math.min(MAX_RATIO, r));
    this.win.low = this.win.high = 0;
    this.resize();
  }
}
