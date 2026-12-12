// The renderer, the portrait column (docs/PORTRAIT.md) and the automatic render-scale guard.
// The game always draws in an upright column: the whole window on an upright phone; on a window
// wider than 3:4 the column is as tall as the window, `height x 0.75` wide and centred, with a soft
// plain background at the sides. All game px are column px; toGame() converts pointer positions.
import * as THREE from 'three';
import { params } from './params';

const MAX_RATIO = 2.5;
const MIN_RATIO = 1;
const STEP = 0.25;
/** Widest column, as width / height. */
export const COLUMN_ASPECT = 0.75;
/** Height of the top band (pills, jobs button) below the top safe area, column px. */
export const TOP_BAND = 64;
/** Share of the column (above the bottom safe area) that is the thumb zone. */
export const THUMB_SHARE = 0.28;

/** A rectangle in column px. */
export interface Rect { x: number; y: number; w: number; h: number }

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  /** Column size in CSS px (portrait). */
  width = 1;
  height = 1;
  /** Where the column's top-left corner is in the window (client px). */
  left = 0;
  top = 0;
  /** Safe-area insets inside the column (CSS px; ?safe=top,bottom simulates a notched phone). */
  safe = { top: 0, bottom: 0, left: 0, right: 0 };
  /** Current pixel ratio (render scale). */
  ratio: number;
  private ceiling: number;
  private failures = new Map<number, number>();
  private win = { t: 0, n: 0, low: 0, high: 0 };
  private probe: HTMLDivElement;
  fps = 60;

  constructor(readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral keeps the baked vertex colours close to the Blender renders (ACES washed them out)
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.45;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    // reads env(safe-area-inset-*) as px
    this.probe = document.createElement('div');
    this.probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
      + 'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.appendChild(this.probe);
    this.ceiling = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
    this.ratio = params.scale ?? this.ceiling;
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** The game never turns itself any more (kept for code that still asks). */
  get rotated() {
    return false;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const colW = w / h > COLUMN_ASPECT ? Math.round(h * COLUMN_ASPECT) : w;
    this.width = colW;
    this.height = h;
    this.left = Math.round((w - colW) / 2);
    this.top = 0;
    const st = this.container.style;
    st.left = this.left + 'px';
    st.top = this.top + 'px';
    st.width = this.width + 'px';
    st.height = this.height + 'px';
    st.transform = '';
    this.container.classList.toggle('framed', colW < w);

    const cs = getComputedStyle(this.probe);
    const env = { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0, right: parseFloat(cs.paddingRight) || 0 };
    const sim = params.safe;
    this.safe = {
      top: Math.max(env.top, sim?.[0] ?? 0),
      bottom: Math.max(env.bottom, sim?.[1] ?? 0),
      // a side inset only matters where the column reaches the window edge
      left: Math.max(0, env.left - this.left),
      right: Math.max(0, env.right - (w - this.left - colW)),
    };
    const root = document.documentElement.style;
    root.setProperty('--safe-t', this.safe.top + 'px');
    root.setProperty('--safe-b', this.safe.bottom + 'px');
    root.setProperty('--safe-l', this.safe.left + 'px');
    root.setProperty('--safe-r', this.safe.right + 'px');
    // one CSS unit for the HUD: 8 px on the reference phone (390 x 844) and on 600 x 800; never
    // under 6 px, so a phone held sideways still has readable pills
    root.setProperty('--u', Math.max(6, Math.min(this.width / 48.75, this.height / 100)) + 'px');
    const z = this.thumbZone(), p = this.playRect();
    root.setProperty('--band-top', this.safe.top + 'px');
    root.setProperty('--band-h', TOP_BAND + 'px');
    root.setProperty('--play-top', p.y + 'px');
    root.setProperty('--play-bottom', this.height - (p.y + p.h) + 'px');
    root.setProperty('--thumb-h', z.h + 'px');

    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.width, this.height);
  }

  /** The top band (pills, jobs button), column px. */
  topBand(): Rect {
    return { x: 0, y: this.safe.top, w: this.width, h: TOP_BAND };
  }

  /** The bottom thumb zone (joystick, the context button), above the bottom safe area, column px. */
  thumbZone(): Rect {
    const h = Math.round((this.height - this.safe.bottom) * THUMB_SHARE);
    return { x: 0, y: this.height - this.safe.bottom - h, w: this.width, h };
  }

  /** Where everything she must tap, drag or swipe goes: between the top band and the thumb zone. */
  playRect(): Rect {
    const y = this.safe.top + TOP_BAND;
    return { x: 0, y, w: this.width, h: this.thumbZone().y - y };
  }

  /** Client (screen) coordinates -> column px. */
  toGame(x: number, y: number) {
    return { x: x - this.left, y: y - this.top };
  }

  /** Column px -> client (screen) coordinates (what a real pointer needs). */
  toClient(x: number, y: number) {
    return { x: x + this.left, y: y + this.top };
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
