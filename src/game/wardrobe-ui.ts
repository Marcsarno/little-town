// "Make it yours" in Arianna's bedroom (docs/WARDROBE.md): two things to do that are not chores, so
// they live beside the stations instead of inside them (no steps, no star for doing them):
//   - the wardrobe: she stands in close-up in front of it, turns when dragged, and big picture
//     buttons in the thumb zone change her outfit colours, what is on her head and an extra;
//   - the easel: the camera pulls back over the whole room and five slot buttons decorate it
//     (src/game/decor-ui.ts).
// Both open from the home's context button at their spot and close with their own back button.
// The look is worn everywhere she appears in everyday clothes (src/game/look.ts via cast.ts).
import * as THREE from 'three';
import { audio } from '../core/audio';
import type { Input } from '../core/input';
import { save } from '../core/save';
import { totalStars } from './stars';
import type { Stage } from '../core/stage';
import { clock, damp } from '../core/tween';
import type { ActionLook, Hud } from '../ui/hud';
import '../ui/wardrobe.css';
import type { Baxter } from './baxter';
import type { World } from './collision';
import type { RoomDecor } from './decor';
import { DecorView } from './decor-ui';
import type { FollowCamera } from './follow-camera';
import type { CloseUp } from './occluders';
import { starTexture } from './fx';
import type { HouseData } from './house-data';
import { lookOf, savedLook, shownOf, swatchOf, wearLook } from './look';
import type { Player } from './player';
import { fitShot, type Rect } from './stations/frame';
import { catalogue, choose, isOpen, markSeen, newSince, TABS, wornOn, type Choice, type Tab } from './wardrobe';

export interface ViewDeps {
  stage: Stage;
  input: Input;
  hud: Hud;
  follow: FollowCamera;
  player: Player;
  baxter: Baxter;
  world: World;
  scene: THREE.Scene;
  house: THREE.Object3D;
  data: HouseData;
  burst(at: THREE.Vector3, color: number, n?: number): void;
  /** The HUD counters changed (stars set by a test hook). */
  counts(): void;
}

/** A spot in the room where one of the views opens. */
export interface Spot { id: 'wardrobe' | 'decorate'; pos: [number, number]; yaw: number; radius: number; icon: string; label: string; focus: THREE.Vector3 }

const EASE = 0.6;
const BTN = 64;       // px: every button in the panels (the button map's rule is 64)
const GAP = 10;       // px between buttons
const ROWS = 2;
/** The bottom row of the thumb zone is the button map's (docs/INTERACTION.md 0): "✕ Stop" and the tabs beside it. */
const DOCK_B = 122;

/** Shared by both views: two rows of buttons above the thumb zone's bottom row (the way out and the tabs). */
export function panelTop(stage: Stage) {
  return stage.height - stage.safe.bottom - DOCK_B - ROWS * BTN - (ROWS - 1) * GAP;
}

/** A view the room can open (the dress-up view, the decorate view). */
export interface RoomView {
  readonly id: Spot['id'];
  /** Build the panel, frame the camera. */
  enter(): void;
  update(dt: number): void;
  /** Take the panel away. */
  leave(): void;
  /** The camera shot for the current screen. */
  shot(): { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  /** Where she stands and faces while it is open (world xz, yaw). */
  stand(): { x: number; z: number; yaw: number };
  describe(): Record<string, unknown>;
  /** Points that must stay in sight (what stands in front of them is hidden). */
  work(): THREE.Vector3[];
  capture: { down(id: number, x: number, y: number): void; move(id: number, x: number, y: number): void; up(id: number, x: number, y: number): void } | null;
}

/** Both views and their spots; the home scene asks it for its button and hands it the frame. */
export class RoomViews {
  readonly spots: Spot[] = [];
  view: RoomView | null = null;
  phase: 'closed' | 'opening' | 'open' | 'closing' = 'closed';
  private markers = new Map<string, THREE.Sprite>();
  private fitKey = '';
  private onBack = () => this.close();

  constructor(readonly d: ViewDeps, readonly decor: RoomDecor | null) {
    const w = wardrobeSpot(d);
    if (w) this.spots.push(w);
    else console.warn('[art] house has no `wardrobe` object: no dress-up spot');
    if (decor) {
      const s = decor.json.station;
      const free = d.world.nearestFree(s.pos[0], s.pos[1]);
      this.spots.push({ id: 'decorate', pos: [free.x, free.z], yaw: s.yaw, radius: s.radius, icon: '🎨', label: 'Decorate', focus: new THREE.Vector3(...s.focus) });
    }
    const tex = starTexture();
    for (const s of this.spots) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffd75e, transparent: true, depthWrite: false, toneMapped: false }));
      m.renderOrder = 4;
      m.visible = false;
      d.scene.add(m);
      this.markers.set(s.id, m);
    }
    void this.refreshMarkers();
  }

  get busy() {
    return this.phase !== 'closed';
  }

  /** The spot she is standing at, if any. */
  near(p: THREE.Vector3): Spot | null {
    if (this.busy) return null;
    let best: Spot | null = null, bd = Infinity;
    for (const s of this.spots) {
      const dd = Math.hypot(p.x - s.pos[0], p.z - s.pos[1]);
      if (dd < s.radius && dd < bd) { bd = dd; best = s; }
    }
    return best;
  }

  /** Every spot she is near, with how deep in its range (0 at it, 1 at its radius, up to `keep`). */
  inReach(p: THREE.Vector3, keep = 1.3): { spot: Spot; depth: number }[] {
    if (this.busy) return [];
    return this.spots.map((spot) => ({ spot, depth: Math.hypot(p.x - spot.pos[0], p.z - spot.pos[1]) / spot.radius })).filter((x) => x.depth <= keep);
  }

  look(s: Spot): ActionLook {
    return { icon: s.icon, label: s.label, kind: 'station' };
  }

  /** The point a close-up looks at (the family steps out of the picture). */
  focus(): THREE.Vector3 | null {
    if (!this.view) return null;
    return this.spots.find((s) => s.id === this.view!.id)?.focus ?? null;
  }

  private newCount = { wardrobe: 0, decorate: 0 };
  /** Sparkle over a spot while something there is newly open. */
  async refreshMarkers() {
    const list = await catalogue();
    this.newCount.wardrobe = newSince(list, save.look.seen).length;
    this.newCount.decorate = this.decor ? this.decor.slots.flatMap((s) => s.choices).filter((c) => c.stars > save.decor.seen && c.stars <= totalStars()).length : 0;
  }

  /** Open a view (she walks to the spot first). */
  async open(id: Spot['id']) {
    const spot = this.spots.find((s) => s.id === id);
    if (!spot || this.busy) return false;
    const d = this.d;
    this.phase = 'opening';
    this.view = id === 'wardrobe' ? new WardrobeView(d, spot, await catalogue()) : new DecorView(d, spot, this.decor!);
    const v = this.view;
    d.hud.setAction(null);
    d.hud.setCalm(true);
    d.player.scripted = true;
    d.input.release();
    d.input.capture = { down: (i, x, y) => v.capture?.down(i, x, y), move: (i, x, y) => v.capture?.move(i, x, y), up: (i, x, y) => v.capture?.up(i, x, y) };
    this.fitKey = '';
    this.frame();
    const f = d.follow;
    f.shotPos.copy(this.want.pos);
    f.shotLook.copy(this.want.look);
    f.shotFov = this.want.fov;
    void clock.tween(EASE, (k) => { if (this.view === v) f.shotBlend = k * k * (3 - 2 * k); });
    // she walks to her spot and turns round
    const a = d.player.actor;
    const st = v.stand();
    if (Math.hypot(a.object.position.x - st.x, a.object.position.z - st.z) > 0.06) {
      await Promise.race([a.moveTo(st.x, st.z, d.player.walkSpeed, d.world), new Promise<void>((res) => void clock.tween(2.5, () => {}).then(res))]);
      a.stop();
    }
    if (this.view !== v) return false;
    a.object.position.set(st.x, 0, st.z);
    v.enter();
    this.phase = 'open';
    (v as { onBack?: () => void }).onBack = this.onBack;
    return true;
  }

  /** Leave the view: back to the normal home buttons. */
  async close() {
    const v = this.view;
    if (!v || this.phase === 'closing') return;
    const d = this.d;
    this.phase = 'closing';
    v.leave();
    d.input.capture = null;
    d.hud.setCalm(false);
    const from = d.follow.shotBlend;
    await clock.tween(EASE, (k) => (d.follow.shotBlend = from * (1 - k)));
    d.follow.shotBlend = 0;
    d.player.scripted = false;
    d.player.actor.stop();
    d.baxter.follow = true;
    d.baxter.actor.rest = 'idle';
    this.view = null;
    this.phase = 'closed';
    void this.refreshMarkers();
  }

  /** Hide the house in front of the view while it is open (as a station's close-up does). */
  closeUp(): CloseUp | null {
    const v = this.view;
    if (!v || this.d.follow.shotBlend < 0.5) return null;
    const cam = this.d.follow.camera;
    cam.updateMatrixWorld();
    const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const s = this.d.stage;
    const top = s.safe.top + 8, bottom = panelTop(s);
    const rays: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 9; j++) {
      const x = (s.width * i) / 6, y = top + ((bottom - top) * j) / 9;
      rays.push(new THREE.Vector3((x / s.width) * 2 - 1, 1 - (y / s.height) * 2, 0.5).unproject(cam).sub(eye).normalize());
    }
    const work = v.work();
    for (const p of work) rays.push(p.clone().sub(eye).normalize());
    return { cam: eye, forward, rays, work };
  }

  /** The scene is going away: take the panel down at once. */
  abort() {
    const v = this.view;
    if (!v) return;
    v.leave();
    this.d.input.capture = null;
    this.d.hud.setCalm(false);
    this.d.follow.shotBlend = 0;
    this.d.player.scripted = false;
    this.view = null;
    this.phase = 'closed';
  }

  private want = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40 };
  /** Fit the view's shot to the screen (again when the screen changes). */
  private frame() {
    const s = this.d.stage;
    const key = `${s.width}x${s.height}:${s.safe.top}:${s.safe.bottom}`;
    if (key === this.fitKey || !this.view) return;
    this.fitKey = key;
    const shot = this.view.shot();
    this.want.pos.copy(shot.pos);
    this.want.look.copy(shot.look);
    this.want.fov = shot.fov;
  }

  update(dt: number) {
    const t = performance.now() / 1000;
    for (const s of this.spots) {
      const m = this.markers.get(s.id)!;
      m.visible = !this.busy && this.newCount[s.id] > 0;
      const k = 0.3 * (1 + Math.sin(t * 3) * 0.08);
      m.scale.set(k, k, k);
      m.position.set(s.focus.x, s.focus.y + 0.75 + Math.sin(t * 2) * 0.06, s.focus.z);
    }
    const v = this.view;
    if (!v) return;
    this.frame();
    const f = this.d.follow;
    f.shotPos.lerp(this.want.pos, damp(6, dt));
    f.shotLook.lerp(this.want.look, damp(6, dt));
    f.shotFov = this.want.fov;
    if (this.phase === 'open') v.update(dt);
    f.refresh();
  }

  /** For the tests: what is open, what she wears, the buttons on screen (column px). */
  describe() {
    const a = this.d.player.actor;
    return {
      phase: this.phase,
      view: this.view?.id ?? null,
      spots: this.spots.map((s) => ({ id: s.id, pos: s.pos, radius: s.radius, isNew: this.newCount[s.id] })),
      look: lookOf(a) ?? savedLook(),
      saved: { ...save.look },
      shown: shownOf(a),
      ...(this.view && this.phase === 'open' ? this.view.describe() : {}),
    };
  }
}

/** The dress-up spot: in front of the house's wardrobe, facing it (the house has no station empty for it). */
function wardrobeSpot(d: ViewDeps): Spot | null {
  const w = d.house.getObjectByName('wardrobe');
  if (!w) return null;
  const box = new THREE.Box3().setFromObject(w);
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  // its front is the long side that faces the middle of its room
  const room = d.data.rooms.find((r) => c.x >= r.rect[0] && c.x <= r.rect[2] && c.z >= r.rect[1] && c.z <= r.rect[3]);
  const mid = room ? new THREE.Vector3((room.rect[0] + room.rect[2]) / 2, 0, (room.rect[1] + room.rect[3]) / 2) : new THREE.Vector3();
  const alongX = size.x < size.z;   // thin along x: the front faces east or west
  const sx = alongX ? Math.sign(mid.x - c.x) || 1 : 0, sz = alongX ? 0 : Math.sign(mid.z - c.z) || 1;
  const front = new THREE.Vector3(sx, 0, sz);
  const edge = alongX ? size.x / 2 : size.z / 2;
  const p = c.clone().addScaledVector(front, edge + 0.6);
  const free = d.world.nearestFree(p.x, p.z);
  return {
    id: 'wardrobe', pos: [free.x, free.z], yaw: Math.atan2(-front.x, -front.z), radius: 0.75, icon: '👗', label: 'Dress up',
    focus: new THREE.Vector3(c.x + front.x * edge, 1.0, c.z + front.z * edge),
  };
}

// ====================================================================== the dress-up view

const OUTFIT_SVG = (c: { top: string; denim: string; shoe: string; cuff: string; gold: string }) => `
<svg viewBox="0 0 48 48" class="wr-outfit"><path d="M9 14c3-4 8-5 15-5s12 1 15 5l3 9-6 2-2-5v5H14v-5l-2 5-6-2z" fill="${c.top}" stroke="rgba(74,47,60,.25)" stroke-width="1"/>
<path d="M15 18h4v4h10v-4h4v12l-2 12h-6l-1-8-1 8h-6l-2-12z" fill="${c.denim}" stroke="rgba(74,47,60,.25)" stroke-width="1"/>
<rect x="15" y="38" width="8" height="3.5" rx="1.5" fill="${c.cuff}"/><rect x="25" y="38" width="8" height="3.5" rx="1.5" fill="${c.cuff}"/>
<circle cx="17" cy="20" r="1.6" fill="${c.gold}"/><circle cx="31" cy="20" r="1.6" fill="${c.gold}"/>
<ellipse cx="18.5" cy="44.5" rx="5" ry="2.6" fill="${c.shoe}"/><ellipse cx="29.5" cy="44.5" rx="5" ry="2.6" fill="${c.shoe}"/></svg>`;

const starsLeft = (n: number) => (n === 1 ? '1 more star!' : `${n} more stars!`);

/** The panel's DOM helpers, shared with the decorate view. */
export class Panel {
  readonly el: HTMLDivElement;
  private bubble: HTMLDivElement;
  private bubbleTimer = 0;
  readonly starPill: HTMLDivElement;

  constructor(stage: Stage, kind: string, onBack: () => void) {
    const el = (this.el = document.createElement('div'));
    el.className = 'wr-panel';
    el.dataset.view = kind;
    el.innerHTML = `<div class="wr-stars"><i class="emo">⭐</i><b>${totalStars()}</b></div>
      <div class="wr-bubble" hidden></div>
      <div class="wr-dock"><div class="wr-row wr-r3"></div><div class="wr-row wr-r2"></div>
      <div class="wr-row wr-r1"></div></div>
      <button class="wr-btn wr-back lt-exit" data-id="back" aria-label="Stop"><i class="x">✕</i><span>Stop</span></button>`;
    stage.container.appendChild(el);
    this.bubble = el.querySelector('.wr-bubble')!;
    this.starPill = el.querySelector('.wr-stars')!;
    const back = el.querySelector('.wr-back') as HTMLButtonElement;
    tapOn(back, onBack);
    // no touch on the panel's buttons reaches the 3D view
    el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  }

  row(n: 1 | 2 | 3) {
    return this.el.querySelector(`.wr-r${n}`) as HTMLDivElement;
  }

  /** A friendly line above the panel ("3 more stars!"). */
  say(text: string, seconds = 2.2) {
    this.bubble.textContent = text;
    this.bubble.hidden = false;
    restart(this.bubble, 'pop');
    this.bubbleTimer = seconds;
  }

  get said() {
    return this.bubble.hidden ? null : this.bubble.textContent;
  }

  update(dt: number) {
    if (this.bubbleTimer > 0) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) this.bubble.hidden = true;
    }
    const v = String(totalStars());
    const b = this.starPill.querySelector('b')!;
    if (b.textContent !== v) b.textContent = v;
  }

  remove() {
    this.el.remove();
  }

  /** Every button's box in column px (tests). */
  boxes(sel = 'button') {
    const root = this.el.parentElement!.getBoundingClientRect();
    return [...this.el.querySelectorAll<HTMLElement>(sel)].map((b) => {
      const r = b.getBoundingClientRect();
      return { x: r.left - root.left, y: r.top - root.top, w: r.width, h: r.height, id: b.dataset.id ?? '', tab: b.dataset.tab ?? '', locked: b.classList.contains('locked'), on: b.classList.contains('on'), isNew: b.classList.contains('new') };
    });
  }
}

/** Act the moment the finger lands (as the HUD's buttons do). */
export function tapOn(b: HTMLElement, f: () => void) {
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    f();
  });
}

export function restart(el: HTMLElement, cls: string) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/** A swatch button: picture, a star badge when locked, a "New!" tag when it just opened. */
export function swatch(inner: string, opts: { id: string; tab: string; locked: boolean; stars: number; isNew: boolean; on: boolean; label: string }) {
  const b = document.createElement('button');
  b.className = 'wr-btn wr-sw' + (opts.locked ? ' locked' : '') + (opts.isNew ? ' new' : '') + (opts.on ? ' on' : '');
  b.dataset.id = opts.id;
  b.dataset.tab = opts.tab;
  b.setAttribute('aria-label', opts.label);
  b.innerHTML = `<span class="wr-pic">${inner}</span>${opts.locked ? `<span class="wr-lock"><i class="emo">⭐</i>${opts.stars}</span>` : ''}${opts.isNew ? '<span class="wr-new">New!</span>' : ''}`;
  return b;
}

class WardrobeView implements RoomView {
  readonly id = 'wardrobe' as const;
  onBack: () => void = () => {};
  private panel: Panel | null = null;
  private tab: Tab = 'outfit';
  private news: Set<string>;
  private turn = 0;          // her yaw away from facing the camera
  private idle = 0;
  private spin = 0;          // twirl progress (0 = none)
  private drag: { id: number; x: number } | null = null;
  private faceYaw: number;
  private standAt: THREE.Vector3;

  constructor(private d: ViewDeps, spot: Spot, private list: Choice[]) {
    this.news = new Set(newSince(list, save.look.seen));
    // she stands at her spot facing out into the room (toward the camera), the wardrobe behind her
    this.faceYaw = spot.yaw + Math.PI;
    this.standAt = new THREE.Vector3(spot.pos[0], 0, spot.pos[1]);
  }

  stand() {
    return { x: this.standAt.x, z: this.standAt.z, yaw: this.faceYaw };
  }

  /** In front of her, a little to her left and a little above: she fills the picture above the panel. */
  shot() {
    const s = this.d.stage;
    const fov = 40;
    const dir = new THREE.Vector3(Math.sin(this.faceYaw + 0.18), 0, Math.cos(this.faceYaw + 0.18));
    const pitch = THREE.MathUtils.degToRad(11);
    const back = new THREE.Vector3(dir.x * Math.cos(pitch), Math.sin(pitch), dir.z * Math.cos(pitch));
    const top = s.safe.top + 8, bottom = panelTop(s) - 10;
    const rect: Rect = { x: 24, y: top, w: s.width - 48, h: bottom - top };
    const pts: THREE.Vector3[] = [];
    const p = this.standAt;
    for (const y of [0, 1.42]) for (const dx of [-0.28, 0.28]) for (const dz of [-0.28, 0.28]) pts.push(new THREE.Vector3(p.x + dx, y, p.z + dz));
    const shot = fitShot(back, fov, s.width, s.height, pts.map((q) => ({ p: q, rect })));
    return { pos: shot.pos, look: shot.look, fov };
  }

  enter() {
    const d = this.d;
    markSeen();
    // Baxter sits beside her, out of the way
    const side = new THREE.Vector3(Math.sin(this.faceYaw - Math.PI / 2), 0, Math.cos(this.faceYaw - Math.PI / 2));
    const bp = d.world.nearestFree(this.standAt.x + side.x * 0.9 + Math.sin(this.faceYaw) * 0.25, this.standAt.z + side.z * 0.9 + Math.cos(this.faceYaw) * 0.25);
    d.baxter.follow = false;
    void d.baxter.actor.moveTo(bp.x, bp.z, 1.2, d.world).then(() => {
      if (d.baxter.follow) return;
      d.baxter.actor.rest = 'sit';
      d.baxter.actor.yaw = this.faceYaw;
      d.baxter.actor.stop();
    });
    const panel = (this.panel = new Panel(d.stage, 'wardrobe', () => this.onBack()));
    const r1 = panel.row(1);
    for (const t of TABS) {
      const b = document.createElement('button');
      b.className = 'wr-btn wr-tab' + (t.id === this.tab ? ' on' : '');
      b.dataset.id = 'tab-' + t.id;
      b.dataset.tab = t.id;
      b.setAttribute('aria-label', t.label);
      const n = this.list.filter((c) => c.tab === t.id && this.news.has(c.id + '@' + c.tab)).length;
      b.innerHTML = `<i class="emo">${t.icon}</i>${n ? '<span class="wr-dot"></span>' : ''}`;
      tapOn(b, () => this.setTab(t.id));
      r1.appendChild(b);
    }
    this.fill();
    audio.sparkle(0.08);
  }

  private setTab(t: Tab) {
    if (!this.panel) return;
    this.tab = t;
    audio.pop(1.2);
    for (const b of this.panel.el.querySelectorAll<HTMLElement>('.wr-tab')) b.classList.toggle('on', b.dataset.tab === t);
    this.fill();
  }

  /** The swatches of the open tab: two rows of five. */
  private fill() {
    const p = this.panel!;
    const rows = [p.row(3), p.row(2)];
    for (const r of rows) r.innerHTML = '';
    const items = this.list.filter((c) => c.tab === this.tab);
    items.forEach((c, i) => {
      const inner = c.tab === 'outfit' ? OUTFIT_SVG(swatchOf(c.id)) : `<i class="emo">${c.icon}</i>`;
      const b = swatch(inner, { id: c.id, tab: c.tab, locked: !isOpen(c), stars: c.stars, isNew: this.news.has(c.id + '@' + c.tab), on: wornOn(c.tab) === c.id, label: c.label });
      tapOn(b, () => this.pick(c, b));
      rows[Math.min(1, Math.floor(i / 5))].appendChild(b);
    });
  }

  private pick(c: Choice, b: HTMLElement) {
    const p = this.panel!;
    if (!isOpen(c)) {
      restart(b, 'wiggle');
      p.say(starsLeft(c.stars - totalStars()));
      audio.pop(0.7);
      return;
    }
    if (wornOn(c.tab) === c.id) {
      restart(b, 'wiggle');
      this.cheer(false);
      return;
    }
    const look = choose(c);
    if (!look) return;
    for (const x of p.el.querySelectorAll<HTMLElement>('.wr-sw')) x.classList.toggle('on', x.dataset.id === c.id && x.dataset.tab === c.tab);
    restart(b, 'chosen');
    void wearLook(this.d.player.actor, look).then(() => this.cheer(true));
  }

  /** A twirl and a cheer when something new goes on. */
  private cheer(twirl: boolean) {
    const d = this.d;
    if (twirl) this.spin = 0.0001;
    void d.player.actor.playOnce('cheer');
    audio.sparkle(0.12);
    audio.ding(1.1);
    d.burst(this.standAt.clone().setY(1.1), 0xfff2a8, 22);
    d.burst(this.standAt.clone().setY(0.6), 0xffb3d1, 12);
  }

  capture = {
    down: (id: number, x: number, y: number) => {
      if (y > panelTop(this.d.stage) - 4) return;
      this.drag = { id, x };
      this.idle = 0;
    },
    move: (id: number, x: number) => {
      if (!this.drag || this.drag.id !== id) return;
      this.turn += (x - this.drag.x) * 0.012;
      this.drag.x = x;
      this.idle = 0;
    },
    up: (id: number) => {
      if (this.drag?.id === id) this.drag = null;
    },
  };

  update(dt: number) {
    const a = this.d.player.actor;
    this.panel?.update(dt);
    if (!this.drag) this.idle += dt;
    // after a while without a finger she turns back to face you
    if (this.idle > 2.5) this.turn += (Math.round(this.turn / (2 * Math.PI)) * 2 * Math.PI - this.turn) * damp(1.5, dt);
    let spinOff = 0;
    if (this.spin > 0) {
      this.spin += dt / 0.9;
      const k = Math.min(1, this.spin);
      spinOff = 2 * Math.PI * k * k * (3 - 2 * k);
      if (k >= 1) this.spin = 0;
    }
    a.yaw = this.faceYaw + this.turn + spinOff;
  }

  leave() {
    this.panel?.remove();
    this.panel = null;
  }

  work() {
    const p = this.standAt;
    return [0.1, 0.7, 1.3].map((y) => new THREE.Vector3(p.x, y, p.z));
  }

  describe() {
    return {
      tab: this.tab,
      turn: Math.round(this.turn * 100) / 100,
      said: this.panel?.said ?? null,
      panelTop: panelTop(this.d.stage),
      buttons: this.panel?.boxes() ?? [],
      news: [...this.news],
    };
  }
}
