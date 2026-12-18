// Arianna's iPad: the game's menu, seen through her eyes (docs/IPAD.md).
// One controller for every scene: the round button in the HUD (with the red count of new messages), lifting the iPad
// (she takes it out with both hands, the camera glides into her eyes, her first-person hands raise it), the soft world
// behind it, the apps on its screen (apps.ts) and putting it away again (the same, backwards). While it is out, game
// time stands still: the scene is not updated, nothing arrives, no timer runs. A scene joins with `ipadHost()`.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { cloneModel, loadModel, setResident, type ModelAsset } from '../../core/models';
import { writeSave } from '../../core/save';
import type { Stage } from '../../core/stage';
import { angleDelta, clamp } from '../../core/tween';
import type { Hud } from '../../ui/hud';
import type { Actor } from '../actor';
import { addPackClips, packEvent } from '../clip-pack';
import { assist } from '../quests/guide';
import type { GameScene } from '../scene-manager';
import { IpadScreen, H0, W0, type AppId } from './apps';
import { ipadSave, messages, offerKey, unread, type Msg } from './data';
import type { IpadHost } from './host';
import { SoftWorld } from './soft';
import './ipad.css';

export type IpadState = 'closed' | 'opening' | 'up' | 'closing';

export interface IpadDeps {
  stage: Stage;
  hud: Hud;
  container: HTMLElement;
  /** The scene on screen (null before the first). */
  scene(): GameScene | null;
  /** A scene switch is running (or a place's code is being fetched). */
  switching(): boolean;
}

/** The scene's host, if it joins the iPad. */
export function hostOf(s: GameScene | null): IpadHost | null {
  const f = (s as unknown as { ipadHost?: () => IpadHost | null } | null)?.ipadHost;
  return typeof f === 'function' ? f.call(s) : null;
}

// ---- the iPad held in first person (ipad_fp.json): case 0.2 x 0.27 m, 0.527 m from her eyes
const CASE_W = 0.2, CASE_D = 0.527;
/** Share of the screen width the case fills. */
const FILL_W = 0.88;
/**
 * The least view height at the case (m): the case with its bumper is about 0.29 m tall seen from her eyes and sits
 * 3 cm below the middle, so this keeps all of it on a short, wide screen (600 x 800, a phone held sideways).
 */
const FIT_H = 0.37;
/** Her eyes: above and in front of the head bone; she looks this much down. */
const EYE_UP = 0.06, EYE_FWD = 0.07, EYE_PITCH = -0.1;
/** She turns at most this far from the camera's way so the camera never swings round more. */
const TURN_MAX = (55 * Math.PI) / 180;
/**
 * The camera this near her hair (the middle of her head, 10 cm above the head bone): her body is hidden (it would
 * fill the screen from inside; nearer than this the glide would brush her hair).
 */
const HIDE_NEAR = 1.3, HAIR_UP = 0.1;
/** Up close (after the raise): the screen's share of the page width, and the most of the page height the case may take. */
const ZOOM_W = 0.94, ZOOM_CASE_H = 0.9;
/** Things nearer her eyes than this (in front) are put out of sight while the iPad is up; she turns from big ones. */
const NEAR_CLEAR = 0.75;

// timelines (seconds): standing (she takes it out) and seated (the camera only); ZOOM: the camera eases in after the raise
const OPEN_STAND = { glide0: 0.16, glide1: 0.8, raise: 0.64 };
const OPEN_SEAT = { glide0: 0, glide1: 0.5, raise: 0.36 };
const RAISE = 0.5, LOWER = 0.4, ZOOM = 0.25, ZOOM_LEAD = 0.1;
const CLOSE_STAND = { lower: 0.14, away: 0.26, glide0: 0.34, glide1: 0.92, end: 0.96 };
const CLOSE_SEAT = { lower: 0.14, glide0: 0.3, glide1: 0.78, end: 0.78 };
/** Names of the places' markers, hints and pointers that are put away while the iPad is up. */
const MARKER = /beacon|paw_prints|quest_arrow|shimmer|marker|hint|sparkle|^ring_/i;

const BUTTON_SVG = '<svg viewBox="0 0 40 48"><rect x="3" y="3" width="34" height="42" rx="7" fill="#ff8fb1" stroke="#fff" stroke-width="3"/><rect x="8" y="8" width="24" height="29" rx="2.5" fill="#e9f4ff"/>'
  + '<rect x="11" y="11" width="8" height="7" rx="2" fill="#4cc98a"/><rect x="21" y="11" width="8" height="7" rx="2" fill="#ffad3b"/><rect x="11" y="20" width="18" height="6" rx="2" fill="#4aa8ff"/>'
  + '<rect x="11" y="28" width="8" height="6" rx="2" fill="#ff7fa8"/><rect x="21" y="28" width="8" height="6" rx="2" fill="#a87bff"/><circle cx="20" cy="41" r="2.2" fill="#fff"/></svg>';

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));

interface Run {
  scene: GameScene;
  host: IpadHost;
  actor: Actor | null;
  stands: boolean;
  t: number;
  /** The scene camera when it started (world), its lens and its lens shift (share of the height). */
  from: { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number; shift: number; near: number; far: number };
  /** Her eyes (world) and the way they look. */
  eye: { pos: THREE.Vector3; quat: THREE.Quaternion; fwd: THREE.Vector3 };
  /** The bend of the glide (behind and above her eyes). */
  ctrl: THREE.Vector3;
  /** Her yaw when it started and the yaw she turns to. */
  yaw0: number;
  yaw1: number;
  bodyHidden: boolean;
  /** How soft the world is now (0..1), and whether the camera moved this frame. */
  k: number;
  moved: boolean;
  fpOn: boolean;
  raised: boolean;
  closeAsked: boolean;
  after: (() => void) | null;
  awayPlayed: boolean;
  /** The first-person hands have started lowering it (closing). */
  lowered?: boolean;
  /** Where the glide camera is now (0 = the scene's camera, 1 = her eyes). */
  u: number;
  /** How far the camera has eased in to the screen (0..1). */
  zoom: number;
  /** Things put out of sight while the camera is at her eyes (markers, near things), with how they were. */
  hidden: THREE.Object3D[] | null;
  near: THREE.Object3D[];
}

export class Ipad {
  state: IpadState = 'closed';
  ready = false;
  private layer: HTMLDivElement;
  private btn: HTMLButtonElement;
  private badge: HTMLSpanElement;
  private catcher: HTMLDivElement;
  readonly screen: IpadScreen;
  private btnShown = false;
  private hintT = 0;
  private wiggleT = 0;

  private propAsset: ModelAsset | null = null;
  private fpScene = new THREE.Scene();
  private fpCam = new THREE.PerspectiveCamera(50, 390 / 844, 0.05, 5);
  private fpRoot: THREE.Object3D | null = null;
  private fpMixer: THREE.AnimationMixer | null = null;
  private fpActs: Record<string, THREE.AnimationAction> = {};
  private fpScreen: THREE.Mesh | null = null;
  private fpCase: THREE.Mesh | null = null;
  /** The screen's corners in its own frame: top left, top right, bottom left, bottom right. */
  private corners: THREE.Vector3[] = [];
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private screenMat: THREE.MeshBasicMaterial;
  private soft = new SoftWorld();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.05, 400);
  private run: Run | null = null;
  /** The iPad in her right hand (third person), per actor. */
  private props = new WeakMap<Actor, THREE.Object3D>();
  private fitted = new WeakSet<Actor>();
  /** A trip from the map: where to, the scene that did its part, seconds in it. */
  trip: { to: string; scene: GameScene | null; t: number } | null = null;
  /** The screen rect (column px) of the DOM screen when shown. */
  private rect: { x: number; y: number; w: number; h: number; a: number[] } | null = null;
  private thumbs: { list: { id: string; name: string }[]; owned: Set<string>; pics: Map<string, string> } | null = null;
  private thumbsWanted = false;
  private thumbsLoading = false;
  private sizeKey = '';
  private tmp = new THREE.Vector3();
  /** In the rest pose, in the first-person camera's frame: the case's box corners and the screen's corners. */
  private restCase: THREE.Vector3[] = [];
  private restScreen: THREE.Vector3[] = [];
  /** Up close: how much the camera zooms in and how far the case's middle is below the frame's (NDC). */
  private zoomTo = { s: 1, c: 0 };
  /** Game seconds since the iPad was ready (the album pictures are made a while after). */
  private idleT = 0;
  private thumbNext = 0;

  constructor(private d: IpadDeps) {
    const layer = (this.layer = document.createElement('div'));
    layer.className = 'ipad-layer';
    d.container.appendChild(layer);
    const catcher = (this.catcher = document.createElement('div'));
    catcher.className = 'ipad-catch';
    catcher.hidden = true;
    layer.appendChild(catcher);
    // a tap anywhere but the screen (the case, the world) puts it away
    catcher.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.close(); });
    const btn = (this.btn = document.createElement('button'));
    btn.className = 'ipad-btn';
    btn.setAttribute('aria-label', 'iPad');
    btn.innerHTML = BUTTON_SVG + '<span class="ipad-badge" hidden></span>';
    btn.hidden = true;
    layer.appendChild(btn);
    this.badge = btn.querySelector('.ipad-badge')!;
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
    btn.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); this.open(); });
    btn.addEventListener('animationend', () => btn.classList.remove('wiggle'));

    this.screen = new IpadScreen(layer, {
      here: () => this.run?.host.here() ?? 'home',
      spot: () => this.run?.host.spot?.() ?? null,
      canLeave: () => this.run?.host.canLeave?.() ?? true,
      replayHere: () => !!this.run?.host.again,
      reply: (m) => this.reply(m),
      go: (to) => this.goTo(to),
      again: (id) => this.again(id),
      squishies: () => { this.wantThumbs(); return this.thumbsWanted ? null : this.thumbs; },   // (all made, or none shown yet)
      click: () => audio.pop(1.5, 0.14),
    });

    this.canvas.width = W0 * 2;
    this.canvas.height = H0 * 2;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.flipY = false;
    this.tex.anisotropy = 4;
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    this.paint();

    this.fpScene.add(new THREE.HemisphereLight(0xfff6ee, 0x8a7f78, 1.7));
    // the key light from up left and in front: it gives the case its roundness
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(-0.32, 0.42, 0.25);
    key.target.position.set(0, -0.03, -0.53);
    this.fpScene.add(key, key.target);
  }

  // ------------------------------------------------------------------ loading (after the first playable frame)
  /** Fetch the two iPad models (called a few seconds after the game is playable: not part of the start). */
  async load() {
    const [prop, fp] = await Promise.all([loadModel('ipad'), loadModel('ipad_fp')]);
    if (!fp) return;   // no first-person model: no iPad (the game is as it was)
    setResident('ipad', true);
    setResident('ipad_fp', true);
    this.propAsset = prop;
    const root = cloneModel(fp);
    const camNode = root.getObjectByName('ipad_fp') ?? root;
    // the camera sits on the rig's root: the rig is drawn exactly as built
    camNode.add(this.fpCam);
    this.fpCam.position.set(0, 0, 0);
    this.fpCam.quaternion.identity();
    this.fpScene.add(root);
    this.fpRoot = root;
    root.visible = false;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      if (m.name === 'ipad_screen') { m.material = this.screenMat; this.fpScreen = m; }
      if (m.name === 'ipad') this.fpCase = m;
    });
    if (this.fpScreen) this.corners = screenCorners(this.fpScreen.geometry);
    // no first-person hands: only the case and the screen are drawn (the menu's own button is at the bottom of the screen)
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name !== 'ipad' && m.name !== 'ipad_screen') m.visible = false; });
    this.fpMixer = new THREE.AnimationMixer(root);
    for (const c of fp.animations) {
      const a = this.fpMixer.clipAction(c);
      if (c.name !== 'hold') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.fpActs[c.name] = a;
    }
    this.fpPose('hold', 0);
    // the rest pose's case and screen, in the camera's frame (for the zoom up close)
    root.updateMatrixWorld(true);
    const inv = this.fpCam.matrixWorldInverse.copy(this.fpCam.matrixWorld).invert();
    if (this.fpCase) {
      const g = this.fpCase.geometry;
      g.computeBoundingBox();
      const bb = g.boundingBox!;
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
        this.restCase.push(new THREE.Vector3(x, y, z).applyMatrix4(this.fpCase.matrixWorld).applyMatrix4(inv));
      }
    }
    if (this.fpScreen) this.restScreen = this.corners.map((c) => c.clone().applyMatrix4(this.fpScreen!.matrixWorld).applyMatrix4(inv));
    this.ready = true;
  }

  /** Put the rig in a clip's pose at time t (and stop the others). */
  private fpPose(name: string, t: number) {
    const m = this.fpMixer;
    if (!m) return;
    for (const [n, a] of Object.entries(this.fpActs)) {
      if (n === name) { a.reset(); a.play(); a.time = t; a.weight = 1; } else a.stop();
    }
    m.update(0);
  }

  // ------------------------------------------------------------------ every step
  /** True while the iPad holds the game (the scene is not updated this step). */
  get holding() {
    return this.state !== 'closed';
  }

  update(h: number) {
    if (this.state === 'closed') return this.closedStep(h);
    const r = this.run!;
    if (this.d.scene() !== r.scene) { this.finish(); return; }
    r.t += h;
    if (this.state === 'opening') this.opening(r, h);
    else if (this.state === 'closing') this.closing(r, h);
    else {
      if (r.closeAsked) this.close();
    }
    if (r.actor && r.stands) r.actor.update(h);
    this.fpMixer?.update(h);
  }

  private closedStep(h: number) {
    const s = this.d.scene();
    const host = this.ready && !this.d.switching() ? hostOf(s) : null;
    const show = !!host && !this.d.hud.titleOpen && host.free();
    this.showButton(show, host, h);
    if (host) {
      const b = host.body();
      if (b && !this.fitted.has(b.actor)) {
        this.fitted.add(b.actor);
        if (!b.actor.has('ipad_out')) void addPackClips(b.actor, ['ipad_out', 'ipad_hold', 'ipad_away']);
      }
    }
    if (this.btnShown) this.arrive();
    this.hintStep(h, this.btnShown);
    // a while after it is ready (game time), the squishy album's pictures are made, one a frame (render())
    if (this.ready && !this.thumbs && !this.thumbsLoading) {
      this.idleT += h;
      if (this.idleT > 4) this.wantThumbs();
    }
    if (this.wiggleT > 0) this.wiggleT -= h;
    this.tripStep(h);
  }

  private showButton(want: boolean, host: IpadHost | null, h: number) {
    const st = this.d.stage, p = st.playRect();
    const size = st.height < 560 ? 64 : 72;
    // below the quest strip and its bubbles, never in the lower 45% of the screen (her thumbs' half), and never over
    // anything else she can tap (a quest "!", a place's button): then the next free place on the right edge, or none
    let top: number | null = null;
    if (want) {
      const lo = Math.round(p.y + 6), hi = Math.floor(st.height * 0.55 - size);
      const pref = host?.buttonTop?.() ?? null;
      const top0 = Math.round(Math.max(lo, Math.min(pref ?? p.y + 140, hi)));
      this.lookT -= h;
      if (this.lookT <= 0 || !this.btnShown) { this.lookT = 0.1; this.blockers = this.tapTargets(); }
      top = this.freeSlot(top0, lo, hi, size);
    }
    const on = top !== null;
    if (on !== this.btnShown) {
      this.btnShown = on;
      this.btn.hidden = !on;
    }
    if (top === null) return;
    const key = `${top}:${size}`;
    if (key !== this.sizeKey) {
      this.sizeKey = key;
      this.btn.style.top = top + 'px';
      this.btn.style.width = this.btn.style.height = size + 'px';
    }
    const n = unread();
    const txt = n ? String(n) : '';
    if (this.badge.textContent !== txt) this.badge.textContent = txt;
    this.badge.hidden = !n;
  }

  /** Seconds (game time) to the next look at what else can be tapped, and what that was (layer px). */
  private lookT = 0;
  private blockers: { x: number; y: number; w: number; h: number }[] = [];

  /** Everything else on screen she can tap now: the quest "!", buttons, the places' tap targets (layer px). */
  private tapTargets() {
    const lr = this.layer.getBoundingClientRect();
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (const e of this.d.container.querySelectorAll<HTMLElement>('.q-bang, .tap, button, [role="button"], [data-act]')) {
      if (this.layer.contains(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || Number(cs.opacity) < 0.05) continue;
      out.push({ x: r.left - lr.left, y: r.top - lr.top, w: r.width, h: r.height });
    }
    return out;
  }

  /** The top for the button nearest `top0` (down first, then up) whose box plus 12 px covers nothing; null if none. */
  private freeSlot(top0: number, lo: number, hi: number, size: number): number | null {
    const right = parseFloat(getComputedStyle(this.btn).right) || 10;
    const x = this.layer.clientWidth - right - size;
    const clear = (t: number) => !this.blockers.some((b) => b.x < x + size + 12 && b.x + b.w > x - 12 && b.y < t + size + 12 && b.y + b.h > t - 12);
    for (let t = top0; t <= hi; t += 8) if (clear(t)) return t;
    for (let t = top0 - 8; t >= lo; t -= 8) if (clear(t)) return t;
    if (hi >= lo && clear(hi)) return hi;
    return null;
  }

  /** A new offer: its message arrives now (the ding, the wiggle, the badge), once. */
  private arrive() {
    const key = offerKey();
    if (!key) return;
    const s = ipadSave();
    if (s.delivered.includes(key)) return;
    s.delivered.push(key);
    writeSave();
    audio.ding(1.5);
    this.btn.classList.remove('wiggle');
    void this.btn.offsetWidth;
    this.btn.classList.add('wiggle');
    this.wiggleT = 1.8;
  }

  /** The first time the button shows (with the guide on): the hint hand taps on it for a few seconds, once. */
  private hintStep(h: number, show: boolean) {
    const hud = this.d.hud;
    if (this.hintT > 0) {
      this.hintT -= h;
      if (this.hintT <= 0 || !show) { this.hintT = 0; hud.hand(null); }
      return;
    }
    if (!show || !assist.on || hud.handShown) return;
    const s = ipadSave();
    if (s.hinted) return;
    s.hinted = true;
    writeSave();
    this.hintT = 3.5;
    const b = this.buttonBox();
    if (b) hud.hand({ x: b.x + b.w * 0.5, y: b.y + b.h * 0.62 }, 'tap');
  }

  /** The button's box (column px), or null while hidden. */
  buttonBox() {
    if (this.btn.hidden) return null;
    return { x: this.btn.offsetLeft, y: this.btn.offsetTop, w: this.btn.offsetWidth, h: this.btn.offsetHeight };
  }

  // ------------------------------------------------------------------ trips from the map
  private tripStep(h: number) {
    const tr = this.trip;
    if (!tr) return;
    tr.t += h;
    if (this.d.switching()) return;
    const s = this.d.scene();
    const host = hostOf(s);
    if (!host || !s) { if (tr.t > 30) this.trip = null; return; }
    if (host.here() === tr.to) { this.trip = null; return; }
    if (tr.scene !== s) {
      const r = host.go(tr.to);
      if (r === 'ok') { tr.scene = s; tr.t = 0; }
      else if (r === 'no' || tr.t > 40) this.trip = null;
    } else if (host.going ? !host.going() : tr.t > 20) {
      this.trip = null;
    }
  }

  // ------------------------------------------------------------------ open
  /** Lift the iPad (the button). False if it cannot now. */
  open(): boolean {
    if (this.state !== 'closed' || !this.btnShown || !this.ready) return false;
    const s = this.d.scene(), host = hostOf(s);
    if (!s || !host || !host.free()) return false;
    if (this.hintT > 0) { this.hintT = 0; this.d.hud.hand(null); }
    const s0 = ipadSave();
    if (!s0.hinted) { s0.hinted = true; writeSave(); }

    // where the camera starts: the scene's own camera as it is now
    const sc = s.camera;
    sc.updateMatrixWorld();
    const from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: sc.fov, shift: 0, near: sc.near, far: sc.far };
    sc.matrixWorld.decompose(from.pos, from.quat, this.tmp);
    if (sc.view?.enabled) from.shift = sc.view.offsetY / sc.view.fullHeight;
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(from.quat);

    // her body, her eyes
    const body = host.body();
    const actor = body?.actor ?? null;
    const stands = !!body && body.stands && actor!.object.visible && actor!.has('ipad_out') && actor!.has('ipad_away') && actor!.speed < 0.05 && !actor!.moving
      && /idle|stand|ready/.test(actor!.current);
    let headPos: THREE.Vector3, yaw0: number, yaw1: number;
    const head = actor?.model.getObjectByName('head') ?? null;
    if (actor && head) {
      actor.object.updateWorldMatrix(true, true);
      headPos = head.getWorldPosition(new THREE.Vector3());
      const q = actor.object.getWorldQuaternion(new THREE.Quaternion());
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      yaw0 = Math.atan2(f.x, f.z);
      yaw1 = yaw0;
      if (stands) {
        // she turns (a little) away from the camera, so it comes in behind her and never swings far
        const yc = Math.atan2(camFwd.x, camFwd.z);
        const dd = angleDelta(yc, yaw0);
        if (Math.hypot(camFwd.x, camFwd.z) > 0.05) yaw1 = yc + clamp(dd, -TURN_MAX, TURN_MAX);
      }
    } else if (host.eye) {
      const e = host.eye();
      headPos = e.pos.clone().addScaledVector(new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw)), -EYE_FWD).setY(e.pos.y - EYE_UP);
      yaw0 = yaw1 = e.yaw;
    } else {
      headPos = from.pos.clone().addScaledVector(camFwd, 1);
      yaw0 = yaw1 = Math.atan2(camFwd.x, camFwd.z);
    }
    // nothing big right in front of her eyes (a wall, a cupboard): she looks the clearest way
    const scene3 = s.scene;
    const near = nearThings(scene3, headPos, [actor?.object ?? null, host.keep?.() ?? null]);
    const yawFree = clearestYaw(near.big, near.folk, headPos, yaw1);
    if (yawFree !== yaw1) yaw1 = yawFree;
    const fwd = new THREE.Vector3(Math.sin(yaw1), 0, Math.cos(yaw1));
    const eyePos = headPos.clone().addScaledVector(fwd, EYE_FWD);
    eyePos.y += EYE_UP;
    const eyeQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(EYE_PITCH, yaw1 + Math.PI, 0, 'YXZ'));
    // the glide bends through a point behind and above her eyes (it comes down over her shoulder, not through her)
    const back = Math.min(1.3, from.pos.distanceTo(eyePos) * 0.32);
    let ctrl = eyePos.clone().addScaledVector(fwd, -back);
    ctrl.y += clamp((from.pos.y - eyePos.y) * 0.2, 0.15, 0.6);
    // a wall in the way of that curve: come down from straight above her instead
    if (!glideClear(from.pos, ctrl, eyePos, near.big)) {
      const up = eyePos.clone();
      up.y += clamp(from.pos.y - eyePos.y, 0.8, 2.5);
      const over = up.clone().lerp(new THREE.Vector3(from.pos.x, up.y, from.pos.z), 0.25);
      ctrl = glideClear(from.pos, over, eyePos, near.big) ? over : up;
    }

    this.run = {
      scene: s, host, actor, stands, t: 0, from, eye: { pos: eyePos, quat: eyeQuat, fwd }, ctrl, yaw0, yaw1,
      bodyHidden: false, k: 0, moved: true, fpOn: false, raised: false, closeAsked: false, after: null, awayPlayed: false, u: 0,
      zoom: 0, hidden: null, near: near.small.filter((o) => inFront(o, eyePos, fwd)),
    };
    this.state = 'opening';
    this.screen.show('home');
    this.paint();
    this.fitCamera();
    this.applyZoom(0);
    this.placeCam(0);
    this.d.container.classList.add('ipad-on');
    this.layer.classList.add('on');
    this.btn.hidden = true;
    this.btnShown = false;
    this.catcher.hidden = false;
    if (stands && actor) {
      host.hold?.(true);
      void actor.playOnce('ipad_out');
      this.prop(actor, false);
    }
    audio.whoosh(1.5);
    return true;
  }

  private opening(r: Run, h: number) {
    const T = r.stands ? OPEN_STAND : OPEN_SEAT;
    // she turns while she takes it out
    if (r.stands && r.actor) {
      r.actor.yaw = r.yaw0 + angleDelta(r.yaw0, r.yaw1) * smooth(0, 0.35, r.t);
      if (r.t >= (packEvent('ipad_out', 'show') ?? 0.22)) this.prop(r.actor, true);
      if (r.t > 0.86 && r.actor.current !== 'ipad_hold') r.actor.play('ipad_hold', 1, 0.08);
    }
    const g = clamp((r.t - T.glide0) / (T.glide1 - T.glide0));
    this.placeCam(ease(g));
    r.moved = r.t <= T.glide1 + h;
    if (r.t >= T.raise && !r.fpOn) {
      r.fpOn = true;
      this.fitCamera();
      this.applyZoom(0);
      this.fpRoot!.visible = true;
      this.fpPose('raise', 0);
      // the page screen rides on the 3D screen from now on (render() places it every frame), not tappable yet
      this.screen.el.hidden = false;
    }
    if (r.fpOn && !r.raised && r.t >= T.raise + RAISE) {
      r.raised = true;
      const hold = this.fpActs.hold, raise = this.fpActs.raise;
      if (hold) {
        hold.reset().play();
        if (raise) raise.crossFadeTo(hold, 0.15, false);
      }
    }
    r.k = smooth(T.raise, T.raise + RAISE * 0.9, r.t);
    // then the camera eases in until the screen is nearly the page's width
    const z0 = T.raise + RAISE - ZOOM_LEAD;
    this.applyZoom(ease((r.t - z0) / ZOOM));
    if (r.t >= z0 + ZOOM) {
      this.state = 'up';
      r.k = 1;
      this.applyZoom(1);
      this.screen.render(true);
      this.placeScreen();
      this.screen.el.classList.add('shown');
      if (r.closeAsked) this.close();
    }
  }

  // ------------------------------------------------------------------ close
  /** Put it away (a tap outside the screen, a reply, "Go here!"). A tap while it comes up waits until it is up. */
  close(after: (() => void) | null = null): boolean {
    const r = this.run;
    if (!r) return false;
    if (after) r.after = after;
    if (this.state === 'opening') { r.closeAsked = true; return true; }
    if (this.state !== 'up') return false;
    this.state = 'closing';
    r.t = 0;
    r.closeAsked = false;
    r.lowered = false;
    this.screen.el.classList.remove('shown');
    this.paint();
    this.catcher.hidden = true;
    audio.whoosh(0.9);
    return true;
  }

  private closing(r: Run, _h: number) {
    const T = r.stands ? CLOSE_STAND : CLOSE_SEAT;
    // the camera eases back out, then her hands lower it (the screen still shows what she was looking at)
    this.applyZoom(1 - ease(r.t / (T.lower + 0.06)));
    if (!r.lowered && r.t >= T.lower) { r.lowered = true; this.fpPose('lower', 0); }
    if (r.stands && r.actor && !r.awayPlayed && r.t >= CLOSE_STAND.away) {
      r.awayPlayed = true;
      void r.actor.playOnce('ipad_away');
      this.prop(r.actor, true);
    }
    if (r.stands && r.actor && r.awayPlayed && r.t >= CLOSE_STAND.away + (packEvent('ipad_away', 'hide') ?? 0.604)) this.prop(r.actor, false);
    const g = clamp((r.t - T.glide0) / (T.glide1 - T.glide0));
    this.placeCam(1 - ease(g));
    r.moved = true;
    r.k = 1 - smooth(T.lower, T.lower + LOWER * 0.9, r.t);
    if (r.fpOn && r.t >= T.lower + LOWER) {
      r.fpOn = false;
      this.fpRoot!.visible = false;
      this.screen.el.hidden = true;
    }
    if (r.t >= T.end) this.finish();
  }

  /** Everything back as it was: the scene's camera, her body, the HUD; then what the close was for. */
  private finish() {
    const r = this.run;
    this.run = null;
    this.state = 'closed';
    if (r?.actor) {
      r.actor.object.visible = true;
      if (r.stands) { this.prop(r.actor, false); r.host.hold?.(false); }
    }
    if (r) this.showThings(r, true);
    if (this.fpRoot) this.fpRoot.visible = false;
    this.fpPose('hold', 0);
    this.applyZoom(0);
    this.screen.el.hidden = true;
    this.screen.el.classList.remove('shown');
    this.catcher.hidden = true;
    this.layer.classList.remove('on');
    this.d.container.classList.remove('ipad-on');
    this.soft.fresh = false;
    this.rect = null;
    const after = r?.after;
    if (after) after();
  }

  // ------------------------------------------------------------------ what the apps ask for
  private reply(m: Msg) {
    this.close(() => {
      const host = hostOf(this.d.scene());
      host?.guide?.();
    });
    void m;
  }

  private goTo(to: string) {
    this.close(() => { this.trip = { to, scene: null, t: 0 }; });
  }

  private again(id: string) {
    this.close(() => { hostOf(this.d.scene())?.again?.(id); });
  }

  // ------------------------------------------------------------------ camera
  /** The lens for her eyes: the case fills 88% of the width (or all of it fits the height, whichever is tighter). */
  private eyeFov() {
    const st = this.d.stage;
    const aspect = st.width / st.height;
    const visW = CASE_W / FILL_W;
    const visH = Math.max(visW / aspect, FIT_H);
    return (2 * Math.atan(visH / 2 / CASE_D) * 180) / Math.PI;
  }

  private fitCamera() {
    const st = this.d.stage;
    const c = this.fpCam;
    c.fov = this.eyeFov();
    c.aspect = st.width / st.height;
    c.zoom = 1;
    c.clearViewOffset();
    c.updateProjectionMatrix();
    // up close: the screen ZOOM_W of the page's width, unless the case would then be taller than ZOOM_CASE_H of the
    // page (a short, wide page: then it fits by height); the case's middle comes to the frame's middle
    const ndc = (p: THREE.Vector3) => p.clone().applyMatrix4(c.projectionMatrix);
    const sx = this.restScreen.map((p) => ndc(p).x);
    const cy = this.restCase.map((p) => ndc(p).y);
    if (!sx.length || !cy.length) { this.zoomTo = { s: 1, c: 0 }; return; }
    const fw = (Math.max(...sx) - Math.min(...sx)) / 2;
    const top = Math.max(...cy), bot = Math.min(...cy);
    const s = Math.max(1, Math.min(ZOOM_W / fw, (ZOOM_CASE_H * 2) / (top - bot)));
    this.zoomTo = { s, c: (top + bot) / 2 };
  }

  /** The first-person camera eased in by z (0 = as built, 1 = up close): a narrower lens and a lens shift. */
  private applyZoom(z: number) {
    const c = this.fpCam, st = this.d.stage;
    z = clamp(z);
    if (this.run) this.run.zoom = z;
    const k = 1 + (this.zoomTo.s - 1) * z;
    c.zoom = k;
    const off = -z * k * this.zoomTo.c * st.height / 2;
    if (Math.abs(off) > 0.01) c.setViewOffset(st.width, st.height, 0, off, st.width, st.height);
    else c.clearViewOffset();
    c.updateProjectionMatrix();
  }

  /** The glide camera at u (0 = the scene's camera, 1 = her eyes). Hides her body as it gets close. */
  private placeCam(u: number) {
    const r = this.run!;
    r.u = u;
    const st = this.d.stage;
    const c = this.cam, f = r.from, e = r.eye;
    const a = 1 - u;
    // quadratic Bezier through ctrl
    c.position.set(0, 0, 0)
      .addScaledVector(f.pos, a * a)
      .addScaledVector(r.ctrl, 2 * a * u)
      .addScaledVector(e.pos, u * u);
    // the way it looks: from the scene's view to her head, then out through her eyes
    const head = e.pos.clone().addScaledVector(e.fwd, -EYE_FWD);
    const m = new THREE.Matrix4().lookAt(c.position, head, new THREE.Vector3(0, 1, 0));
    const atHead = new THREE.Quaternion().setFromRotationMatrix(m);
    const q = f.quat.clone().slerp(atHead, smooth(0, 0.4, u) * (c.position.distanceTo(head) > 0.3 ? 1 : 0.6));
    q.slerp(e.quat, smooth(0.5, 1, u));
    c.quaternion.copy(q);
    // the lens widens early, so her head never fills the picture on the way in
    c.fov = f.fov + (this.eyeFov() - f.fov) * smooth(0.05, 0.7, u);
    c.near = Math.max(0.03, Math.min(f.near, 0.05 + 0.5 * (1 - u)));
    c.far = Math.max(60, f.far);
    c.aspect = st.width / st.height;
    const shift = f.shift * (1 - smooth(0, 0.8, u));
    if (Math.abs(shift) > 1e-4) c.setViewOffset(st.width, st.height, 0, shift * st.height, st.width, st.height);
    else c.clearViewOffset();
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // her body goes as the camera reaches her (and comes back as it leaves); measured to her hair, so the glide
    // never brushes it
    const hair = head.clone();
    hair.y += HAIR_UP - EYE_UP;
    const near = c.position.distanceTo(hair) < HIDE_NEAR && u > 0.3;
    if (r.actor && near !== r.bodyHidden) {
      r.bodyHidden = near;
      r.actor.object.visible = !near;
    }
    // at her eyes the markers, hints and anything right in front of her face are out of sight
    this.showThings(r, !(near || u > 0.6));
  }

  /** Put the markers and near things out of sight (false) or back as they were (true). */
  private showThings(r: Run, on: boolean) {
    if (on) {
      if (!r.hidden) return;
      for (const o of r.hidden) o.visible = true;
      r.hidden = null;
      return;
    }
    if (r.hidden) return;
    const list: THREE.Object3D[] = [];
    r.scene.scene.traverseVisible((o) => {
      if (r.actor && o === r.actor.object) return;
      if ((o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (o.name && MARKER.test(o.name))) list.push(o);
    });
    for (const o of r.near) if (o.visible) list.push(o);
    const out = [...new Set(list)].filter((o) => o.visible);
    for (const o of out) o.visible = false;
    r.hidden = out;
  }

  // ------------------------------------------------------------------ the prop in her hand
  private prop(actor: Actor, on: boolean) {
    let p = this.props.get(actor);
    if (!p && on && this.propAsset) {
      const sock = actor.model.getObjectByName('socket_hand_R');
      if (!sock) return;
      p = cloneModel(this.propAsset);
      p.name = 'ipad_prop';
      const k = (actor.sidecar.height ?? 1.2) / 1.2;
      p.position.set(0.1262, -0.0663, 0.0077).multiplyScalar(k);
      p.quaternion.set(0.14505, 0.36485, 0.89161, 0.22554).normalize();
      sock.add(p);
      sock.updateWorldMatrix(true, false);
      const ws = sock.getWorldScale(new THREE.Vector3());
      const as = actor.object.getWorldScale(new THREE.Vector3());
      p.scale.setScalar(as.x / (ws.x || 1));
      p.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.castShadow = true; if (m.name === 'ipad_screen') m.material = this.screenMat; }
      });
      this.props.set(actor, p);
    }
    if (p) p.visible = on;
  }

  // ------------------------------------------------------------------ drawing
  /** Draw the frame while the iPad is out (true), or leave it to the scene (false). */
  render(): boolean {
    const rd = this.d.stage.renderer;
    this.makeThumbs(rd);
    const r = this.run;
    if (!r || this.state === 'closed') return false;
    const st = this.d.stage;
    if (this.cam.aspect !== st.width / st.height) { this.placeCam(r.u); this.fitCamera(); this.applyZoom(r.zoom); this.soft.fresh = false; }
    if (r.k <= 0.002) {
      rd.render(r.scene.scene, this.cam);
      this.soft.fresh = false;
    } else {
      this.soft.render(rd, r.scene.scene, this.cam, r.k, r.moved);
      r.moved = false;
    }
    if (r.fpOn && this.fpRoot) {
      this.fpScene.updateMatrixWorld();
      rd.autoClear = false;
      rd.clearDepth();
      rd.render(this.fpScene, this.fpCam);
      rd.autoClear = true;
    }
    this.placeScreen();
    return true;
  }

  /**
   * The page screen on the 3D screen: its four corners through the first-person camera, and the perspective map
   * (a CSS matrix3d) from the page screen's rectangle onto them; every frame, also while it comes up and goes down.
   */
  private placeScreen() {
    const el = this.screen.el;
    if (!this.fpScreen || !this.corners.length || !this.run?.fpOn) { this.rect = null; return; }
    const st = this.d.stage;
    this.fpScene.updateMatrixWorld();
    this.fpCam.updateMatrixWorld();
    let behind = false;
    const pts = this.corners.map((c) => {
      const v = c.clone().applyMatrix4(this.fpScreen!.matrixWorld).project(this.fpCam);
      if (v.z > 1 || v.z < -1) behind = true;
      return { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height };
    });
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const m = behind ? null : quadMatrix(pts[0], pts[1], pts[2], pts[3], W0, H0);
    this.rect = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), a: m ?? [] };
    if (!m) { el.style.visibility = 'hidden'; return; }
    el.style.visibility = '';
    el.style.transform = `matrix3d(${m.map((x) => +x.toFixed(7)).join(',')})`;
  }

  /** The picture on the 3D screen (the home screen, or the app she was in). */
  private paint() {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    this.screen.paint(g, this.canvas.width / W0);
    this.tex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ squishy album pictures
  private wantThumbs() {
    if (this.thumbs || this.thumbsLoading) return;
    this.thumbsLoading = true;
    void (async () => {
      const [{ loadCollection }, mesh, { shopSave }] = await Promise.all([
        import('../../places/squishy_shop/collection'), import('../../places/squishy_shop/mesh'), import('../../places/squishy_shop/state'),
      ]);
      const [list] = await Promise.all([loadCollection(), mesh.loadSquishyModels()]);
      this.thumbMesh = mesh.makeSquishyMesh;
      this.thumbList = list.map((q) => ({ id: q.id, name: q.name }));
      this.thumbOwned = new Set(Object.keys(shopSave().owned));
      this.thumbNext = 0;
      this.thumbsWanted = true;
    })().catch(() => { this.thumbsLoading = false; });
  }

  private thumbMesh: ((id: string, h: number) => THREE.Mesh) | null = null;
  private thumbList: { id: string; name: string }[] = [];
  private thumbOwned = new Set<string>();

  /**
   * Draw the squishies into small pictures, one a frame (on the game canvas, just before the frame is drawn over it),
   * a while after the start: the album is ready before she first opens it.
   */
  private makeThumbs(r: THREE.WebGLRenderer) {
    if (!this.thumbsWanted || !this.thumbMesh) return;
    if (!this.thumbs) this.thumbs = { list: this.thumbList, owned: this.thumbOwned, pics: new Map() };
    // three a frame; all that are left at once if the album is on screen
    const open = this.screen.app === 'squishies' && !this.screen.el.hidden;
    for (let n = open ? this.thumbList.length : 3; n > 0 && this.thumbsWanted; n--) this.makeThumb(r);
  }

  private makeThumb(r: THREE.WebGLRenderer) {
    const q = this.thumbList[this.thumbNext++];
    if (!q || !this.thumbs || !this.thumbMesh) {
      this.thumbsWanted = false;
      if (this.screen.app === 'squishies' && !this.screen.el.hidden) this.screen.render(true);
      return;
    }
    const scene = (this.thumbScene ??= (() => {
      const sc = new THREE.Scene();
      sc.background = new THREE.Color(0xffffff);
      sc.add(new THREE.HemisphereLight(0xffffff, 0xc0b0b0, 2.4));
      const sun = new THREE.DirectionalLight(0xffffff, 1.8);
      sun.position.set(1.5, 3, 3);
      sc.add(sun);
      return sc;
    })());
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
    cam.position.set(0, 1.0, 3.2);
    cam.lookAt(0, 0.48, 0);
    const W = r.domElement.width, H = r.domElement.height, pr = r.getPixelRatio();
    const side = Math.min(W, 192) / pr;
    const mesh = this.thumbMesh(q.id, 1);
    mesh.rotation.y = -0.35;
    scene.add(mesh);
    try {
      r.setViewport(0, 0, side, side);
      r.render(scene, cam);
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      c.getContext('2d')!.drawImage(r.domElement, 0, H - side * pr, side * pr, side * pr, 0, 0, 96, 96);
      this.thumbs.pics.set(q.id, c.toDataURL('image/png'));
    } catch { /* no picture: the cell shows a bear */ }
    scene.remove(mesh);
    r.setViewport(0, 0, W / pr, H / pr);
  }

  private thumbScene: THREE.Scene | null = null;

  // ------------------------------------------------------------------ test hooks (window.__lt.ipad)
  hooks() {
    const self = this;
    const caseRect = () => {
      if (!self.fpCase || !self.run?.fpOn) return null;
      const st = self.d.stage;
      self.fpScene.updateMatrixWorld();
      const g = self.fpCase.geometry;
      g.computeBoundingBox();
      const bb = g.boundingBox!;
      const xs: number[] = [], ys: number[] = [];
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
        const v = new THREE.Vector3(x, y, z).applyMatrix4(self.fpCase.matrixWorld).project(self.fpCam);
        xs.push(((v.x + 1) / 2) * st.width);
        ys.push(((1 - v.y) / 2) * st.height);
      }
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    };
    const domRect = () => {
      if (self.screen.el.hidden) return null;
      const r = self.screen.el.getBoundingClientRect(), c = self.d.container.getBoundingClientRect();
      return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
    };
    return {
      /** Everything about the iPad now. */
      state() {
        const r = self.run;
        return {
          ready: self.ready, state: self.state, app: self.screen.app, button: self.buttonBox(), unread: unread(),
          trip: self.trip ? { to: self.trip.to, scene: self.trip.scene?.id ?? null } : null,
          stands: r?.stands ?? null, bodyHidden: r?.bodyHidden ?? null, k: r ? +r.k.toFixed(3) : 0, fp: !!r?.fpOn,
          here: hostOf(self.d.scene())?.here() ?? null, free: hostOf(self.d.scene())?.free() ?? null,
          hud: self.d.container.classList.contains('ipad-on'), hint: self.hintT > 0, catcher: !self.catcher.hidden,
          shown: self.screen.el.classList.contains('shown') && !self.screen.el.hidden,
          prop: r?.actor ? self.props.get(r.actor)?.visible ?? false : null,
          cam: r ? { x: +self.cam.position.x.toFixed(3), y: +self.cam.position.y.toFixed(3), z: +self.cam.position.z.toFixed(3), fov: +self.cam.fov.toFixed(2) } : null,
        };
      },
      /** Tap the button (as a finger would). */
      open: () => self.open(),
      close: () => self.close(),
      /** The 3D screen (projected), the page screen and the case, column px. */
      rects: () => ({ screen: self.rect ? { x: self.rect.x, y: self.rect.y, w: self.rect.w, h: self.rect.h } : null, dom: domRect(), case: caseRect() }),
      /** What the screen shows: the app, the thread, the pin and every tap target (design px). */
      describe: () => self.screen.describe(),
      messages: () => messages(),
      /**
       * Tap something on the screen by its action (`app:map`, `reply:shoe`, `pin:tennis`, `go:tennis`, `home`), by its
       * words ("Messages", "Go here!") or `reply` (the reply button on screen). Returns the action, or null.
       */
      tap(name: string) {
        if (self.state !== 'up') return null;
        const acts = [...self.screen.el.querySelectorAll<HTMLElement>('[data-act]')];
        const low = name.toLowerCase();
        const el = acts.find((e) => e.dataset.act === name)
          ?? (name === 'reply' ? acts.find((e) => e.dataset.act!.startsWith('reply:')) : undefined)
          ?? acts.find((e) => (e.textContent ?? '').trim().toLowerCase() === low)
          ?? acts.find((e) => (e.textContent ?? '').trim().toLowerCase().includes(low) || (e.getAttribute('aria-label') ?? '').toLowerCase() === low);
        if (!el) return null;
        const act = el.dataset.act!;
        return self.screen.act(act) ? act : null;
      },
      /** Show an app at once (tests). */
      app: (id: AppId) => { if (self.state === 'up') self.screen.show(id); return self.screen.app; },
    };
  }
}

/** The four corners of a screen rectangle by its UVs (0, 0 the top left): TL, TR, BL, BR, in its own frame. */
function screenCorners(g: THREE.BufferGeometry): THREE.Vector3[] {
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  if (!pos || !uv) {
    g.computeBoundingBox();
    const b = g.boundingBox!;
    return [new THREE.Vector3(b.min.x, b.max.y, b.max.z), new THREE.Vector3(b.max.x, b.max.y, b.max.z), new THREE.Vector3(b.min.x, b.min.y, b.max.z), new THREE.Vector3(b.max.x, b.min.y, b.max.z)];
  }
  const best = [Infinity, -Infinity, -Infinity, -Infinity];
  const out = [0, 0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const score = [u + v, u - v, v - u, u + v];
    if (score[0] < best[0]) { best[0] = score[0]; out[0] = i; }
    for (let j = 1; j < 4; j++) if (score[j] > best[j]) { best[j] = score[j]; out[j] = i; }
  }
  return out.map((i) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
}

/**
 * The perspective map (CSS matrix3d, column-major) from a w x h rectangle at the origin onto a quad: top left, top
 * right, bottom left, bottom right (Heckbert's square-to-quad).
 */
function quadMatrix(tl: P2, tr: P2, bl: P2, br: P2, w: number, h: number): number[] | null {
  const dx1 = tr.x - br.x, dx2 = bl.x - br.x, dx3 = tl.x - tr.x + br.x - bl.x;
  const dy1 = tr.y - br.y, dy2 = bl.y - br.y, dy3 = tl.y - tr.y + br.y - bl.y;
  const den = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(den) < 1e-9) return null;
  const g = (dx3 * dy2 - dx2 * dy3) / den, hh = (dx1 * dy3 - dx3 * dy1) / den;
  const a = tr.x - tl.x + g * tr.x, b = bl.x - tl.x + hh * bl.x, c = tl.x;
  const d = tr.y - tl.y + g * tr.y, e = bl.y - tl.y + hh * bl.y, f = tl.y;
  return [a / w, d / w, 0, g / w, b / h, e / h, 0, hh / h, 0, 0, 1, 0, c, f, 0, 1];
}
type P2 = { x: number; y: number };

/**
 * What is near her head: small things (a person, a shoe and its smell, a plant) that can be put out of sight, and big
 * ones (walls, cupboards) she should rather not look into. Her own body (and the car she sits in) is left out.
 */
function nearThings(scene: THREE.Scene, head: THREE.Vector3, keep: (THREE.Object3D | null)[]) {
  const small: THREE.Object3D[] = [], big: THREE.Mesh[] = [], folk = new Set<THREE.Object3D>();
  const sph = new THREE.Sphere();
  const skip = new Set<THREE.Object3D>();
  for (const k of keep) k?.traverse((o) => skip.add(o));
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (skip.has(o) || !(m.isMesh || (o as THREE.Points).isPoints) || !m.geometry) return;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    const bs = m.geometry.boundingSphere;
    if (!bs) return;
    sph.copy(bs).applyMatrix4(m.matrixWorld);
    const gap = sph.center.distanceTo(head) - sph.radius;
    if (gap > 1.6) return;
    if ((m as unknown as THREE.SkinnedMesh).isSkinnedMesh && gap < 1.2) folk.add(people(o));
    if (sph.radius < 1.1) { if (gap < NEAR_CLEAR + 0.25) small.push(people(o)); } else if (m.isMesh) big.push(m);
  });
  return { small: [...new Set(small)], big, folk: [...folk].map((f) => new THREE.Box3().setFromObject(f)) };
}

/** A part of a person (or of a thing made of parts): the whole of it, so all of it goes out of sight together. */
function people(o: THREE.Object3D): THREE.Object3D {
  let p = o;
  while (p.parent && !(p.parent as THREE.Scene).isScene) {
    if ((p as THREE.SkinnedMesh).isSkinnedMesh || p.name === 'model') return p.parent!;
    p = p.parent;
  }
  return o;
}

/** Is it in front of her eyes (or right beside them) and near? */
function inFront(o: THREE.Object3D, eye: THREE.Vector3, fwd: THREE.Vector3) {
  const box = new THREE.Box3().setFromObject(o);
  if (box.isEmpty()) return false;
  const p = box.clampPoint(eye, new THREE.Vector3());
  const d = p.distanceTo(eye);
  if (d > NEAR_CLEAR) return false;
  return d < 0.2 || p.sub(eye).normalize().dot(fwd) > -0.2;
}

/**
 * The way to look nearest to `yaw` with nothing big within NEAR_CLEAR in front and no person within about a metre
 * (a person right behind the iPad fills the soft world), or the clearest there is.
 */
function clearestYaw(big: THREE.Mesh[], folk: THREE.Box3[], head: THREE.Vector3, yaw: number) {
  if (!big.length && !folk.length) return yaw;
  const ray = new THREE.Raycaster();
  ray.far = 2;
  const hitAt = new THREE.Vector3();
  const clear = (y: number) => {
    let best = Infinity;
    for (const dy of [0, -0.3, 0.3]) {
      const dir = new THREE.Vector3(Math.sin(y + dy), Math.sin(EYE_PITCH), Math.cos(y + dy)).normalize();
      ray.set(head, dir);
      const hit = big.length ? ray.intersectObjects(big, false)[0] : undefined;
      if (hit) best = Math.min(best, hit.distance);
      // a person counts as nearer than they are: she should not look at someone a metre away
      for (const b of folk) if (ray.ray.intersectBox(b, hitAt)) best = Math.min(best, hitAt.distanceTo(head) - 0.45);
    }
    return best;
  };
  let bestYaw = yaw, bestD = -1;
  for (const dy of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
    const d = clear(yaw + dy);
    if (d >= NEAR_CLEAR + EYE_FWD) return yaw + dy;
    if (d > bestD) { bestD = d; bestYaw = yaw + dy; }
  }
  return bestYaw;
}

/** Does the glide (a quadratic curve from the scene camera through ctrl to her eyes) keep out of the walls near her? */
function glideClear(a: THREE.Vector3, ctrl: THREE.Vector3, b: THREE.Vector3, big: THREE.Mesh[]) {
  if (!big.length) return true;
  const ray = new THREE.Raycaster();
  const at = (u: number) => new THREE.Vector3().addScaledVector(a, (1 - u) * (1 - u)).addScaledVector(ctrl, 2 * u * (1 - u)).addScaledVector(b, u * u);
  let p = at(0);
  for (let i = 1; i <= 10; i++) {
    const q = at(i / 10 * 0.92);
    const d = q.clone().sub(p);
    const len = d.length();
    if (len > 1e-4) {
      ray.set(p, d.normalize());
      ray.far = len;
      if (ray.intersectObjects(big, false).length) return false;
    }
    p = q;
  }
  return true;
}
