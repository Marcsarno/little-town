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
/** The camera this near her eyes: her body is hidden (it would fill the screen from inside). */
const HIDE_NEAR = 0.9;

// timelines (seconds): standing (she takes it out) and seated (the camera only)
const OPEN_STAND = { glide0: 0.16, glide1: 0.8, raise: 0.68 };
const OPEN_SEAT = { glide0: 0, glide1: 0.5, raise: 0.38 };
const RAISE = 0.5, LOWER = 0.4;
const CLOSE_STAND = { away: 0.12, glide0: 0.2, glide1: 0.8, end: 0.92 };
const CLOSE_SEAT = { glide0: 0.2, glide1: 0.7, end: 0.7 };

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
  /** Where the glide camera is now (0 = the scene's camera, 1 = her eyes). */
  u: number;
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
      squishies: () => { this.wantThumbs(); return this.thumbs; },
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

    this.fpScene.add(new THREE.HemisphereLight(0xfff6ee, 0x9a8f88, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-0.6, 1.2, 0.9);
    this.fpScene.add(key);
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
    this.fpMixer = new THREE.AnimationMixer(root);
    for (const c of fp.animations) {
      const a = this.fpMixer.clipAction(c);
      if (c.name !== 'hold') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.fpActs[c.name] = a;
    }
    this.fpPose('hold', 0);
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
    this.showButton(show, host);
    if (host) {
      const b = host.body();
      if (b && !this.fitted.has(b.actor)) {
        this.fitted.add(b.actor);
        if (!b.actor.has('ipad_out')) void addPackClips(b.actor, ['ipad_out', 'ipad_hold', 'ipad_away']);
      }
    }
    if (show) this.arrive();
    this.hintStep(h, show);
    if (this.wiggleT > 0) this.wiggleT -= h;
    this.tripStep(h);
  }

  private showButton(on: boolean, host: IpadHost | null) {
    if (on !== this.btnShown) {
      this.btnShown = on;
      this.btn.hidden = !on;
    }
    if (!on) return;
    const st = this.d.stage, p = st.playRect();
    const size = st.height < 560 ? 64 : 72;
    // below the quest strip and its bubbles, never in the lower 45% of the screen (her thumbs' half)
    const want = host?.buttonTop?.() ?? null;
    const top = Math.round(Math.max(p.y + 6, Math.min(want ?? p.y + 140, Math.floor(st.height * 0.55 - size))));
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
    const fwd = new THREE.Vector3(Math.sin(yaw1), 0, Math.cos(yaw1));
    const eyePos = headPos.clone().addScaledVector(fwd, EYE_FWD);
    eyePos.y += EYE_UP;
    const eyeQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(EYE_PITCH, yaw1 + Math.PI, 0, 'YXZ'));
    // the glide bends through a point behind and above her eyes (it comes down over her shoulder, not through her)
    const back = Math.min(1.3, from.pos.distanceTo(eyePos) * 0.32);
    const ctrl = eyePos.clone().addScaledVector(fwd, -back);
    ctrl.y += clamp((from.pos.y - eyePos.y) * 0.2, 0.15, 0.6);

    this.run = {
      scene: s, host, actor, stands, t: 0, from, eye: { pos: eyePos, quat: eyeQuat, fwd }, ctrl, yaw0, yaw1,
      bodyHidden: false, k: 0, moved: true, fpOn: false, raised: false, closeAsked: false, after: null, awayPlayed: false, u: 0,
    };
    this.state = 'opening';
    this.screen.show('home');
    this.paint();
    this.fitCamera();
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
      this.fpRoot!.visible = true;
      this.fpPose('raise', 0);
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
    if (r.t >= T.raise + RAISE) {
      this.state = 'up';
      r.k = 1;
      this.screen.el.hidden = false;
      this.screen.render(true);
      this.placeScreen();
      void this.screen.el.offsetWidth;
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
    this.screen.el.classList.remove('shown');
    this.paint();
    this.fpPose('lower', 0);
    this.catcher.hidden = true;
    audio.whoosh(0.9);
    return true;
  }

  private closing(r: Run, _h: number) {
    if (r.t > 0.12) this.screen.el.hidden = true;
    const T = r.stands ? CLOSE_STAND : CLOSE_SEAT;
    if (r.stands && r.actor && !r.awayPlayed && r.t >= CLOSE_STAND.away) {
      r.awayPlayed = true;
      void r.actor.playOnce('ipad_away');
      this.prop(r.actor, true);
    }
    if (r.stands && r.actor && r.awayPlayed && r.t >= CLOSE_STAND.away + (packEvent('ipad_away', 'hide') ?? 0.604)) this.prop(r.actor, false);
    const g = clamp((r.t - T.glide0) / (T.glide1 - T.glide0));
    this.placeCam(1 - ease(g));
    r.moved = true;
    r.k = 1 - smooth(0, LOWER * 0.9, r.t);
    if (r.t >= LOWER || r.bodyHidden === false) {
      if (r.fpOn) { r.fpOn = false; this.fpRoot!.visible = false; }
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
    if (this.fpRoot) this.fpRoot.visible = false;
    this.fpPose('hold', 0);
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
    this.fpCam.fov = this.eyeFov();
    this.fpCam.aspect = st.width / st.height;
    this.fpCam.updateProjectionMatrix();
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
    c.fov = f.fov + (this.eyeFov() - f.fov) * smooth(0.2, 1, u);
    c.near = Math.max(0.03, Math.min(f.near, 0.05 + 0.5 * (1 - u)));
    c.far = Math.max(60, f.far);
    c.aspect = st.width / st.height;
    const shift = f.shift * (1 - smooth(0, 0.8, u));
    if (Math.abs(shift) > 1e-4) c.setViewOffset(st.width, st.height, 0, shift * st.height, st.width, st.height);
    else c.clearViewOffset();
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // her body goes as the camera reaches her (and comes back as it leaves)
    const near = c.position.distanceTo(head) < HIDE_NEAR && u > 0.3;
    if (r.actor && near !== r.bodyHidden) {
      r.bodyHidden = near;
      r.actor.object.visible = !near;
    }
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
    const r = this.run;
    if (!r || this.state === 'closed') return false;
    const rd = this.d.stage.renderer;
    this.makeThumbs(rd);
    const st = this.d.stage;
    if (this.cam.aspect !== st.width / st.height) { this.placeCam(r.u); this.fitCamera(); this.soft.fresh = false; }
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

  /** The page screen over the 3D screen: its four corners through the first-person camera. */
  private placeScreen() {
    if (!this.fpScreen || !this.corners.length || !this.run?.fpOn) { this.rect = null; return; }
    const st = this.d.stage;
    this.fpScene.updateMatrixWorld();
    const pts = this.corners.map((c) => {
      const v = c.clone().applyMatrix4(this.fpScreen!.matrixWorld).project(this.fpCam);
      return { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height };
    });
    const [tl, tr, bl] = pts;
    const a = (tr.x - tl.x) / W0, b = (tr.y - tl.y) / W0, c = (bl.x - tl.x) / H0, d = (bl.y - tl.y) / H0;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    this.rect = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), a: [a, b, c, d, tl.x, tl.y] };
    if (!this.screen.el.hidden) this.screen.el.style.transform = `matrix(${a.toFixed(5)},${b.toFixed(5)},${c.toFixed(5)},${d.toFixed(5)},${tl.x.toFixed(2)},${tl.y.toFixed(2)})`;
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
      this.thumbsWanted = true;
    })().catch(() => { this.thumbsLoading = false; });
  }

  private thumbMesh: ((id: string, h: number) => THREE.Mesh) | null = null;
  private thumbList: { id: string; name: string }[] = [];
  private thumbOwned = new Set<string>();

  /** Draw each squishy once into a small picture (on the game canvas, just before the frame is drawn over it). */
  private makeThumbs(r: THREE.WebGLRenderer) {
    if (!this.thumbsWanted || !this.thumbMesh) return;
    this.thumbsWanted = false;
    const pics = new Map<string, string>();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc0b0b0, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(1.5, 3, 3);
    scene.add(sun);
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
    cam.position.set(0, 1.0, 3.2);
    cam.lookAt(0, 0.48, 0);
    const W = r.domElement.width, H = r.domElement.height, pr = r.getPixelRatio();
    const side = Math.min(W, 192) / pr;
    for (const q of this.thumbList) {
      const m = this.thumbMesh(q.id, 1);
      m.rotation.y = -0.35;
      scene.add(m);
      try {
        r.setViewport(0, 0, side, side);
        r.render(scene, cam);
        const c = document.createElement('canvas');
        c.width = c.height = 96;
        c.getContext('2d')!.drawImage(r.domElement, 0, H - side * pr, side * pr, side * pr, 0, 0, 96, 96);
        pics.set(q.id, c.toDataURL('image/png'));
      } catch { /* no picture: the cell shows a bear */ }
      scene.remove(m);
    }
    r.setViewport(0, 0, W / pr, H / pr);
    this.thumbs = { list: this.thumbList, owned: this.thumbOwned, pics };
    if (this.screen.app === 'squishies') this.screen.render(true);
  }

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
