// The Squishy Shop: the surprise machine, the collection shelf and squeezing a squishy.
// One fixed, nearly flat camera looks straight at the shop wall, so every squishy has a big,
// predictable tap target. Everything she can press is either a DOM button or a shelf slot found
// by projecting it to the screen (no raycasts). See docs/places/squishy_shop.md.
import './style.css';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { audio } from '../../core/audio';
import type { Capture } from '../../core/input';
import { seeded, type Rng } from '../../core/rng';
import { save, writeSave } from '../../core/save';
import { clamp, damp, lerp, Spring } from '../../core/tween';
import { starTexture } from '../../game/fx';
import type { GameScene } from '../../game/scene-manager';
import type { PlaceContext } from '../registry';
import { byId, collection, FAMILIES, loadCollection, type SquishyDef } from './collection';
import { RULES, has, missing, type Item } from './fair';
import { loadSquishyModels, makeSquishyMesh, squishyGeometry, usingGlb } from './mesh';
import { goWithTrade } from './play';
import { bubbles, freeGoToday, shopSave, spendBubbles, type ShopSlice } from './state';

type Mode = 'shop' | 'rattle' | 'capsule' | 'in' | 'hero' | 'out' | 'left';
type Kind = 'new' | 'again' | 'swap';

const D = 24;                 // camera distance: a long lens, nearly flat
const SLOT_H = 0.95;          // a squishy on the shelf, in world units
const HERO_H = 2.8;           // a squishy in her hands
const HERO_POS = new THREE.Vector3(0, -1.05, 2.5);
const SHELF_Z = 0.25;
const MACHINE_X = -3.4;
const COLS_W = 6.0;
const IN_T = 0.45;
const OUT_T = 0.4;
const RATTLE_T = 1.4;
const CAPSULE_T = 0.85;

const PAIRS: [number, number][] = [
  [0xff7fa8, 0xfff2f6], [0x7fd0ff, 0xf2fbff], [0xffd34d, 0xfff9e0], [0x9be88f, 0xf4fff0], [0xc59bff, 0xf8f2ff], [0xff9a6b, 0xfff3ec],
];

interface Slot {
  def: SquishyDef;
  h: number;
  x: number;
  y: number;
  mesh: THREE.Mesh;
  shake: number;
  hidden: boolean;
}

interface Hero {
  slot: Slot | null;
  h: number;
  id: string;
  mesh: THREE.Mesh;
  t: number;
  from: THREE.Vector3;
  fromH: number;
  to: THREE.Vector3;
  toH: number;
  sy: Spring;
  held: boolean;
  holdT: number;
  lean: number;
  pointer: number | null;
  depth: number;
  squeezes: number;
}

interface Spark { s: THREE.Sprite; v: THREE.Vector3; life: number; max: number }
interface Piece { m: THREE.Mesh; v: THREE.Vector3; w: number; life: number }

/** Height that keeps a squishy of this id no wider than maxW (some dumplings are wide). */
function fitHeight(id: string, h: number, maxW: number) {
  const g = squishyGeometry(id);
  if (!g.boundingBox) g.computeBoundingBox();
  const w = g.boundingBox!.max.x - g.boundingBox!.min.x || 1;
  return Math.min(h, maxW / w);
}

const outBack = (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

function textTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const BUBBLE_SVG = `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="#e6f7ff" stroke="#fff" stroke-width="3"/><ellipse cx="11.5" cy="11" rx="4" ry="2.6" fill="#fff" transform="rotate(-35 11.5 11)"/></svg>`;
const CHECK_SVG = `<svg viewBox="0 0 32 32"><path d="M7 17l6 6 12-13" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export class ShopScene implements GameScene {
  readonly id = 'squishy_shop';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(14, 2, 1, 80);
  mode: Mode = 'shop';
  private items: SquishyDef[] = [];
  private slice!: ShopSlice;
  private slots: Slot[] = [];
  private hero: Hero | null = null;
  private queue: { id: string; kind: Kind }[] = [];
  private current: { id: string; kind: Kind } | null = null;
  private modeT = 0;
  private time = 0;
  private left = false;
  private newThisVisit = 0;
  private rng: Rng = seeded((Math.random() * 2 ** 31) | 0);
  private H = 6;
  private k = 65;          // px per world unit at the shelf
  private size = '';
  private fade!: THREE.Mesh;
  private fadeK = 0;
  private machine = new THREE.Group();
  private pile: { g: THREE.Group; base: THREE.Vector3; seed: number }[] = [];
  private shake = 0;
  private capsule: { g: THREE.Group; top: THREE.Mesh; bot: THREE.Mesh } | null = null;
  private pieces: Piece[] = [];
  private sparks: Spark[] = [];
  private sparkTex!: THREE.Texture;
  private pad!: THREE.Mesh;
  private padK = 0;
  private bits: { dispose(): void }[] = [];
  private root = document.createElement('div');
  private goBtn!: HTMLButtonElement;
  private doneBtn!: HTMLButtonElement;
  private leaveBtn!: HTMLButtonElement;
  private countEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private proj = new THREE.Vector3();
  private lastGo: { id: string; isNew: boolean; reason: string; trade: string | null } | null = null;

  constructor(private ctx: PlaceContext) {}

  // ------------------------------------------------------------------ load
  async load() {
    await Promise.all([loadCollection(), loadSquishyModels()]);
    this.items = collection();
    this.slice = shopSave();
    this.scene.background = new THREE.Color(0xffd9e6);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xffd0e0, 1.5));
    const sun = new THREE.DirectionalLight(0xfff4e6, 2.1);
    sun.position.set(-4, 6, 12);
    this.scene.add(sun);
    this.camera.position.set(0, 0, D);
    this.sparkTex = starTexture();
    this.buildWall();
    this.buildShelf();
    this.buildMachine();
    this.buildFade();
    this.buildUi();
    this.layout(true);
  }

  enter() {
    this.ctx.input.capture = this.capture;
    this.ctx.hud.setAction(null);
    this.ctx.hud.showBack(false);
    this.syncCounts();
    const w = window as unknown as { __squishy_shop?: unknown };
    w.__squishy_shop = this.hooks();
  }

  exit() {
    if (this.ctx.input.capture === this.capture) this.ctx.input.capture = null;
    this.ctx.input.release();
  }

  dispose() {
    this.root.remove();
    for (const b of this.bits) b.dispose();
    const w = window as unknown as { __squishy_shop?: { scene: unknown } };
    if (w.__squishy_shop?.scene === this) delete w.__squishy_shop;
  }

  // ------------------------------------------------------------------ building the room
  private track<T extends { dispose(): void }>(o: T): T {
    this.bits.push(o);
    return o;
  }

  private mat(color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
    return this.track(new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra }));
  }

  private buildWall() {
    const tex = textTexture(128, 128, (g) => {
      g.fillStyle = '#ffd3e3';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#ffe6ef';
      g.fillRect(0, 0, 64, 128);
      g.fillStyle = 'rgba(255,255,255,0.8)';
      for (const [x, y] of [[32, 32], [96, 96]]) { g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 5);
    this.track(tex);
    const wall = new THREE.Mesh(this.track(new THREE.PlaneGeometry(40, 20)), this.track(new THREE.MeshBasicMaterial({ map: tex })));
    wall.position.z = -1.2;
    this.scene.add(wall);
    // a soft floor strip along the bottom
    const floor = new THREE.Mesh(this.track(new THREE.PlaneGeometry(40, 1.6)), this.mat(0xffe9c8));
    floor.position.set(0, -3.55, -1.0);
    this.scene.add(floor);
  }

  private buildShelf() {
    const fams = FAMILIES.map((f) => ({ ...f, list: this.items.filter((d) => d.family === f.id) })).filter((f) => f.list.length);
    const cols = Math.max(1, ...fams.map((f) => f.list.length));
    const sp = Math.min(1.0, COLS_W / cols);
    const rowStep = 1.2;
    const width = cols * sp + 0.5;
    this.shelfCX = 1.95;
    const top = 0.85;
    const panel = new THREE.Mesh(this.track(new RoundedBoxGeometry(width + 0.3, fams.length * rowStep + 0.25, 0.3, 3, 0.12)), this.mat(0xfff0dc, { roughness: 0.9 }));
    panel.position.set(this.shelfCX, top - (fams.length * rowStep) / 2 + 0.78 - 0.25, -0.2);
    this.scene.add(panel);
    const silhouette = this.track(new THREE.MeshBasicMaterial({ color: 0xe0cdef }));
    this.silhouette = silhouette;
    fams.forEach((f, r) => {
      const base = top - r * rowStep;
      const board = new THREE.Mesh(this.track(new RoundedBoxGeometry(width, 0.16, 0.8, 3, 0.07)), this.mat(new THREE.Color(f.color).getHex(), { roughness: 0.55 }));
      board.position.set(this.shelfCX, base - 0.08, SHELF_Z);
      this.scene.add(board);
      f.list.forEach((def, c) => {
        const x = this.shelfCX + (c - (f.list.length - 1) / 2) * sp;
        const slot: Slot = { def, h: fitHeight(def.id, SLOT_H, 0.9), x, y: base, mesh: null as unknown as THREE.Mesh, shake: 0, hidden: false };
        this.slots.push(slot);
        this.refreshSlot(slot);
      });
    });
  }
  private shelfCX = 0;
  private silhouette!: THREE.Material;

  /** (Re)build a slot's mesh: the real squishy when she has it, a soft silhouette when not. */
  private refreshSlot(s: Slot) {
    if (s.mesh) this.scene.remove(s.mesh);
    const own = has(this.slice, s.def.id);
    const m = makeSquishyMesh(s.def, s.h);
    if (!own) m.material = this.silhouette;
    m.castShadow = false;
    m.receiveShadow = false;
    m.position.set(s.x, s.y, SHELF_Z);
    m.visible = !s.hidden;
    s.mesh = m;
    this.scene.add(m);
  }

  private capsuleMeshes(pair: [number, number], r: number) {
    const geoT = this.capGeo.top, geoB = this.capGeo.bot;
    const g = new THREE.Group();
    const top = new THREE.Mesh(geoT, this.capMat(pair[0]));
    const bot = new THREE.Mesh(geoB, this.capMat(pair[1]));
    g.add(top, bot);
    g.scale.setScalar(r);
    return { g, top, bot };
  }
  private capGeo!: { top: THREE.BufferGeometry; bot: THREE.BufferGeometry };
  private capMats = new Map<number, THREE.Material>();
  private capMat(c: number) {
    let m = this.capMats.get(c);
    if (!m) {
      m = this.track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, side: THREE.DoubleSide }));
      this.capMats.set(c, m);
    }
    return m;
  }

  private buildMachine() {
    const m = this.machine;
    m.position.set(MACHINE_X + 0.25, 0, 0.3);
    this.capGeo = {
      top: this.track(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)),
      bot: this.track(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)),
    };
    const body = new THREE.Mesh(this.track(new RoundedBoxGeometry(2.9, 2.0, 1.5, 4, 0.25)), this.mat(0xff7fb0, { roughness: 0.45 }));
    body.position.y = -1.95;
    const foot = new THREE.Mesh(this.track(new RoundedBoxGeometry(3.1, 0.3, 1.6, 3, 0.1)), this.mat(0xffb0cf));
    foot.position.y = -2.9;
    const cap = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.24, 16, 12)), this.mat(0xffd34d, { roughness: 0.3, metalness: 0.2 }));
    cap.position.y = 0.72;
    const ring = new THREE.Mesh(this.track(new THREE.TorusGeometry(1.32, 0.1, 10, 40)), this.mat(0xffd34d, { roughness: 0.3, metalness: 0.2 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.95;
    const dome = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(1.3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)),
      this.track(new THREE.MeshStandardMaterial({ color: 0xcfeaff, roughness: 0.1, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })),
    );
    dome.scale.y = 1.3;
    dome.position.y = -0.95;
    dome.renderOrder = 2;
    const label = new THREE.Mesh(this.track(new THREE.PlaneGeometry(2.5, 0.55)), this.track(new THREE.MeshBasicMaterial({
      transparent: true,
      map: this.track(textTexture(512, 112, (g) => {
        g.fillStyle = '#fff6d8';
        g.beginPath();
        g.roundRect(4, 4, 504, 104, 40);
        g.fill();
        g.fillStyle = '#ff5c93';
        g.font = '900 78px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('SURPRISE!', 256, 60);
      })),
    })));
    label.position.set(0, -1.25, 0.77);
    m.add(foot, body, label, ring, dome, cap);
    const rng = seeded(7);
    const rows = [[6, -0.72], [5, -0.34], [4, 0.04], [2, 0.42]] as const;
    let n = 0;
    for (const [count, y] of rows) {
      for (let c = 0; c < count; c++) {
        const x = (c - (count - 1) / 2) * 0.46 + (rng() - 0.5) * 0.08;
        const cm = this.capsuleMeshes(PAIRS[n % PAIRS.length], 0.25);
        cm.g.position.set(x, y, (rng() - 0.5) * 0.4);
        cm.g.rotation.set(rng() * 3, rng() * 3, rng() * 3);
        m.add(cm.g);
        this.pile.push({ g: cm.g, base: cm.g.position.clone(), seed: rng() * 10 });
        n++;
      }
    }
    this.scene.add(m);
  }

  private buildFade() {
    this.fade = new THREE.Mesh(this.track(new THREE.PlaneGeometry(60, 40)), this.track(new THREE.MeshBasicMaterial({ color: 0xfff1f6, transparent: true, opacity: 0, depthWrite: false })));
    this.fade.position.z = 1.9;
    this.fade.renderOrder = 5;
    this.fade.visible = false;
    this.scene.add(this.fade);
    // the soft round cushion a squishy sits on in her hands
    this.pad = new THREE.Mesh(this.track(new THREE.CylinderGeometry(1.5, 1.6, 0.3, 40)), this.mat(0xffb0cf, { roughness: 0.8 }));
    this.pad.position.set(HERO_POS.x, HERO_POS.y - 0.15, HERO_POS.z - 0.1);
    this.pad.visible = false;
    this.scene.add(this.pad);
  }

  // ------------------------------------------------------------------ DOM
  private buildUi() {
    const r = this.root;
    r.className = 'pl-squishy_shop';
    r.innerHTML = `
      <div class="pl-squishy_shop-count"><i>🧸</i><span></span></div>
      <button class="pl-squishy_shop-leave" aria-label="Leave"><i>🚪</i><span>Bye!</span></button>
      <button class="pl-squishy_shop-go" aria-label="Surprise machine"></button>
      <div class="pl-squishy_shop-banner" hidden></div>
      <button class="pl-squishy_shop-done" hidden aria-label="Done">${CHECK_SVG}<span>Done</span></button>`;
    const hud = this.ctx.stage.container.querySelector('.hud');
    this.ctx.stage.container.insertBefore(r, hud);
    const q = <T extends HTMLElement>(s: string) => r.querySelector(s) as T;
    this.goBtn = q('.pl-squishy_shop-go');
    this.doneBtn = q('.pl-squishy_shop-done');
    this.leaveBtn = q('.pl-squishy_shop-leave');
    this.countEl = q('.pl-squishy_shop-count span');
    this.bannerEl = q('.pl-squishy_shop-banner');
    const tap = (el: Element, f: () => void) => el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      f();
    });
    tap(this.goBtn, () => this.pressGo());
    tap(this.doneBtn, () => this.putBack());
    tap(this.leaveBtn, () => this.leaveShop());
    this.syncUi();
  }

  private syncCounts() {
    this.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
  }

  private ownedCount() {
    return this.items.filter((d) => has(this.slice, d.id)).length;
  }

  private syncUi() {
    this.countEl.textContent = `${this.ownedCount()} / ${this.items.length}`;
    const free = freeGoToday(this.slice);
    const afford = bubbles() >= RULES.GO_PRICE;
    this.goBtn.className = 'pl-squishy_shop-go ' + (free ? 'free' : 'price' + (afford ? '' : ' no'));
    this.goBtn.innerHTML = free ? 'FREE!' : `${BUBBLE_SVG}<span>${RULES.GO_PRICE}</span>`;
    const busy = this.mode !== 'shop';
    this.goBtn.classList.toggle('busy', busy);
    this.doneBtn.hidden = !(this.mode === 'in' || this.mode === 'hero');
    this.countEl.parentElement!.hidden = this.mode !== 'shop' && this.mode !== 'rattle' && this.mode !== 'left';
  }

  // ------------------------------------------------------------------ layout
  private layout(force = false) {
    const { width: w, height: h } = this.ctx.stage;
    const key = `${w}x${h}`;
    if (!force && key === this.size) return;
    this.size = key;
    const aspect = w / h;
    this.H = Math.max(6, 11.2 / aspect);
    this.camera.aspect = aspect;
    this.camera.fov = (2 * Math.atan(this.H / 2 / D) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.k = h / this.H;
    // the whole shop sits in the middle of wider screens
    const shift = 0;
    this.scene.position.x = shift;
    // the machine's big button sits on its front
    const p = this.px(this.machine.position.x, -2.0, 1.1);
    const bw = this.k * 2.3, bh = this.k * 0.95;
    const st = this.goBtn.style;
    st.left = `${p.x - bw / 2}px`;
    st.top = `${p.y - bh / 2}px`;
    st.width = `${bw}px`;
    st.height = `${bh}px`;
    st.fontSize = `${bh * 0.5}px`;
  }

  /** World point -> game px (landscape, even when the phone is upright). */
  private px(x: number, y: number, z = 0) {
    this.proj.set(x, y, z).project(this.camera);
    return { x: ((this.proj.x + 1) / 2) * this.ctx.stage.width, y: ((1 - this.proj.y) / 2) * this.ctx.stage.height };
  }

  /** Game px -> client px (what a real pointer needs). */
  private client(g: { x: number; y: number }) {
    return this.ctx.stage.rotated ? { x: window.innerWidth - g.y, y: g.x } : { x: g.x, y: g.y };
  }

  // ------------------------------------------------------------------ input
  private capture: Capture = {
    down: (id, x, y) => this.down(id, x, y),
    move: (id, x) => this.move(id, x),
    up: (id) => this.up(id),
  };

  private slotAt(x: number, y: number) {
    let best: Slot | null = null, bd = 1e9;
    for (const s of this.slots) {
      const c = this.px(s.x, s.y + SLOT_H / 2, SHELF_Z);
      const dx = Math.abs(x - c.x), dy = Math.abs(y - c.y);
      if (dx < this.k * 0.52 && dy < this.k * 0.66 && dx + dy < bd) { best = s; bd = dx + dy; }
    }
    return best;
  }

  private down(id: number, x: number, y: number) {
    if (this.left) return;
    if (this.mode === 'shop') {
      const s = this.slotAt(x, y);
      if (s) {
        if (has(this.slice, s.def.id)) this.pickUp(s);
        else { s.shake = 1; audio.pop(0.7, 0.12); }
        return;
      }
      const m = this.px(this.machine.position.x, -0.9, 0.3);
      if (Math.abs(x - m.x) < this.k * 1.5 && Math.abs(y - m.y) < this.k * 2) this.pressGo();
      return;
    }
    const h = this.hero;
    if (this.mode === 'hero' && h && h.pointer === null) {
      h.pointer = id;
      h.held = true;
      h.holdT = 0;
      h.lean = clamp((x - this.px(HERO_POS.x, 0, HERO_POS.z).x) / (this.k * 2), -1, 1);
      audio.pop(0.75, 0.16);
    }
  }

  private move(id: number, x: number) {
    const h = this.hero;
    if (h && h.pointer === id && h.held) h.lean = clamp((x - this.px(HERO_POS.x, 0, HERO_POS.z).x) / (this.k * 2), -1, 1);
  }

  private up(id: number) {
    const h = this.hero;
    if (!h || h.pointer !== id) return;
    h.pointer = null;
    this.release(h);
  }

  private release(h: Hero) {
    if (!h.held) return;
    h.held = false;
    h.squeezes++;
    h.sy.v = 0;
    audio.boing(clamp((1 - h.sy.x) * 1.6, 0.2, 0.8));
  }

  // ------------------------------------------------------------------ the machine
  private pressGo() {
    if (this.mode !== 'shop' || this.left) return;
    const free = freeGoToday(this.slice);
    if (!free) {
      if (bubbles() < RULES.GO_PRICE) {
        this.goBtn.classList.remove('shake');
        void this.goBtn.offsetWidth;
        this.goBtn.classList.add('shake');
        audio.pop(0.6, 0.12);
        return;
      }
      spendBubbles(RULES.GO_PRICE);
      this.syncCounts();
    } else {
      this.slice.freeDay = save.day;
    }
    const { draw, trade } = goWithTrade(this.items as Item[], this.slice, this.rng);
    this.lastGo = { id: draw.id, isNew: draw.isNew, reason: draw.reason, trade };
    writeSave();
    this.queue = [{ id: draw.id, kind: draw.isNew ? 'new' : 'again' }];
    if (trade) this.queue.push({ id: trade, kind: 'swap' });
    this.startReveal();
  }

  private startReveal() {
    const next = this.queue.shift();
    if (!next) {
      this.setMode('shop');
      return;
    }
    this.current = next;
    audio.rattle();
    if (next.kind === 'swap') this.startCapsule();
    else this.setMode('rattle');
  }

  private startCapsule() {
    const pair = PAIRS[Math.floor(this.rng() * PAIRS.length)];
    const cm = this.capsuleMeshes(pair, 0.5);
    cm.g.position.set(this.machine.position.x, -0.2, 2.6);
    cm.g.scale.setScalar(0.2);
    this.scene.add(cm.g);
    this.capsule = cm;
    this.setMode('capsule');
    audio.whoosh(1.1);
  }

  private openCapsule() {
    const c = this.capsule!;
    this.capsule = null;
    const at = c.g.position.clone();
    for (const [m, vx, vy, w] of [[c.top, -2.6, 4.2, 5], [c.bot, 2.6, 2.2, -5]] as const) {
      const wp = new THREE.Vector3();
      m.getWorldPosition(wp);
      c.g.remove(m);
      m.position.copy(wp);
      m.scale.setScalar(c.g.scale.x);
      this.scene.add(m);
      this.pieces.push({ m, v: new THREE.Vector3(vx, vy, 0), w, life: 0.8 });
    }
    this.scene.remove(c.g);
    this.sparkle(at, 36, 4.5);
    audio.sparkle(0.12);
    if (this.current?.kind !== 'again') audio.jingle();
    else audio.ding(1.2);
    const id = this.current!.id;
    const slot = this.slots.find((s) => s.def.id === id) ?? null;
    if (slot && this.current!.kind !== 'again') {
      this.newThisVisit++;
      slot.hidden = true;
      this.refreshSlot(slot);
    } else if (slot) slot.hidden = true;
    if (slot) slot.mesh.visible = false;
    this.makeHero(id, slot, at, 0.4);
  }

  // ------------------------------------------------------------------ squishy in her hands
  private makeHero(id: string, slot: Slot | null, from: THREE.Vector3, fromH: number) {
    const mesh = makeSquishyMesh(id, 1);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.scale.setScalar(fromH);
    mesh.position.copy(from);
    this.scene.add(mesh);
    const hh = fitHeight(id, HERO_H, 3.6);
    this.hero = {
      slot, h: hh, id, mesh, t: 0, from: from.clone(), fromH, to: HERO_POS.clone(), toH: hh,
      sy: new Spring(1, 2.6, 0.17), held: false, holdT: 0, lean: 0, pointer: null, depth: 1, squeezes: 0,
    };
    this.setMode('in');
    this.showBanner();
  }

  private pickUp(s: Slot) {
    s.hidden = true;
    s.mesh.visible = false;
    this.current = null;
    audio.pop(1.1, 0.2);
    this.makeHero(s.def.id, s, new THREE.Vector3(s.x, s.y, SHELF_Z), s.h);
  }

  private putBack() {
    const h = this.hero;
    if (!h || (this.mode !== 'hero' && this.mode !== 'in') || this.left) return;
    h.held = false;
    h.pointer = null;
    h.from.copy(h.mesh.position);
    h.fromH = h.mesh.scale.y;
    h.t = 0;
    if (h.slot) {
      h.to.set(h.slot.x, h.slot.y, SHELF_Z);
      h.toH = h.slot.h;
    }
    this.setMode('out');
    this.bannerEl.hidden = true;
    audio.pop(0.9, 0.15);
  }

  private showBanner() {
    const h = this.hero!;
    const def = byId(h.id);
    const kind = this.current?.kind ?? null;
    const tag = kind === 'new' ? '<i>NEW!</i>' : kind === 'swap' ? '<i>Swap: NEW!</i>' : kind === 'again' ? '<i class="again">Again!</i>' : '';
    this.bannerEl.innerHTML = `${tag}<b>${def?.name ?? h.id}</b>`;
    this.bannerEl.hidden = false;
    // restart the pop animation
    this.bannerEl.style.animation = 'none';
    void this.bannerEl.offsetWidth;
    this.bannerEl.style.animation = '';
  }

  private setMode(m: Mode) {
    this.mode = m;
    this.modeT = 0;
    this.syncUi();
  }

  private leaveShop() {
    if (this.left) return;
    this.left = true;
    this.mode = 'left';
    this.ctx.input.release();
    writeSave();
    this.ctx.leave({ stars: this.newThisVisit > 0 ? 1 : 0, next: 'town' });
  }

  // ------------------------------------------------------------------ sparkles
  private sparkle(at: THREE.Vector3, n: number, speed: number) {
    const colors = [0xffd34d, 0xff7fa8, 0x7fd0ff, 0x9be88f, 0xffffff, 0xc59bff];
    for (let i = 0; i < n; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.sparkTex, color: colors[i % colors.length], transparent: true, depthWrite: false, toneMapped: false });
      const s = new THREE.Sprite(mat);
      s.position.copy(at);
      s.scale.setScalar(0.22 + this.rng() * 0.28);
      s.renderOrder = 8;
      this.scene.add(s);
      const a = this.rng() * Math.PI * 2, sp = speed * (0.35 + this.rng() * 0.65);
      this.sparks.push({ s, v: new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp + 1.2, 0), life: 0, max: 0.7 + this.rng() * 0.5 });
    }
  }

  // ------------------------------------------------------------------ the loop
  update(dt: number) {
    if (this.left) return;
    this.time += dt;
    this.modeT += dt;
    this.layout();
    this.updateMachine(dt);
    this.updateSlots(dt);
    const fadeTarget = this.mode === 'capsule' || this.mode === 'in' || this.mode === 'hero' ? 0.9 : 0;
    this.fadeK += (fadeTarget - this.fadeK) * damp(9, dt);
    const m = this.fade.material as THREE.MeshBasicMaterial;
    m.opacity = this.fadeK;
    this.fade.visible = this.fadeK > 0.01;
    const padTarget = this.hero && this.mode !== 'out' ? 1 : 0;
    this.padK += (padTarget - this.padK) * damp(12, dt);
    this.pad.visible = this.padK > 0.02;
    this.pad.scale.set(this.padK, this.padK, this.padK);

    if (this.mode === 'rattle' && this.modeT >= RATTLE_T) this.startCapsule();
    if (this.mode === 'capsule') this.updateCapsule();
    if (this.hero) this.updateHero(dt);
    this.updateBits(dt);
    this.syncUiLight();
  }

  private lastKey = '';
  private syncUiLight() {
    const key = `${this.mode}|${freeGoToday(this.slice)}|${bubbles() >= RULES.GO_PRICE}|${this.ownedCount()}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.syncUi();
    }
  }

  private updateMachine(dt: number) {
    const rattling = this.mode === 'rattle';
    this.shake += ((rattling ? 1 : 0) - this.shake) * damp(14, dt);
    const m = this.machine;
    m.rotation.z = Math.sin(this.time * 46) * 0.035 * this.shake;
    m.position.y = Math.abs(Math.sin(this.time * 31)) * 0.05 * this.shake;
    for (const p of this.pile) {
      const j = 0.02 + 0.2 * this.shake;
      p.g.position.set(
        p.base.x + Math.sin(this.time * 9 + p.seed) * j,
        p.base.y + Math.abs(Math.sin(this.time * 17 + p.seed * 3)) * (0.04 + 0.5 * this.shake),
        p.base.z,
      );
      p.g.rotation.z += dt * (0.4 + 6 * this.shake) * (p.seed > 5 ? 1 : -1);
    }
  }

  private updateSlots(dt: number) {
    for (const [i, s] of this.slots.entries()) {
      if (s.hidden) continue;
      const own = has(this.slice, s.def.id);
      const b = own ? 1 + Math.sin(this.time * 2.1 + i * 0.9) * 0.02 : 1;
      s.shake = Math.max(0, s.shake - dt * 2.4);
      s.mesh.scale.set(s.h / b, s.h * b, s.h / b);
      s.mesh.rotation.z = Math.sin(this.time * 38) * 0.22 * s.shake * s.shake;
    }
  }

  private updateCapsule() {
    const c = this.capsule!;
    const p = clamp(this.modeT / CAPSULE_T);
    const e = inOut(p);
    const from = new THREE.Vector3(this.machine.position.x, -0.2, 2.6);
    c.g.position.lerpVectors(from, new THREE.Vector3(HERO_POS.x, 0.1, 2.6), e);
    c.g.position.y += Math.sin(Math.PI * p) * 1.1;
    c.g.scale.setScalar(lerp(0.2, 0.62, e));
    c.g.rotation.z = p * 9;
    if (p >= 1) this.openCapsule();
  }

  private updateHero(dt: number) {
    const h = this.hero!;
    if (this.mode === 'in' || this.mode === 'out') {
      h.t += dt;
      const dur = this.mode === 'in' ? IN_T : OUT_T;
      const p = clamp(h.t / dur);
      const e = this.mode === 'in' ? outBack(p) : inOut(p);
      h.mesh.position.lerpVectors(h.from, h.to, clamp(this.mode === 'in' ? inOut(p) : e, 0, 1.2));
      const hh = lerp(h.fromH, h.toH, e);
      const arc = this.mode === 'out' ? Math.sin(Math.PI * p) * 0.5 : 0;
      h.mesh.position.y += arc;
      h.mesh.scale.set(hh, hh, hh);
      if (p >= 1) {
        if (this.mode === 'in') {
          this.setMode('hero');
          if (this.current?.kind === 'again') this.sparkle(h.mesh.position.clone().setY(0), 6, 2);
          else this.sparkle(h.mesh.position.clone().setY(0.3), 18, 3);
        } else this.finishOut();
      }
      return;
    }
    // squeezing: press and hold squashes (deeper the longer she holds), let go springs back
    if (h.held) {
      h.holdT += dt;
      const target = lerp(0.62, 0.42, clamp(h.holdT / 1.6));
      h.sy.x += (target - h.sy.x) * damp(15, dt);
      h.sy.v = 0;
    } else {
      h.sy.step(dt);
    }
    h.depth = h.sy.x;
    const sy = clamp(h.sy.x, 0.3, 1.7);
    const sx = clamp(1 / Math.sqrt(sy), 0.7, 1.55);
    h.mesh.scale.set(h.h * sx, h.h * sy, h.h * sx);
    const lean = h.held ? h.lean * 0.12 * (1 - sy) * 4 : Math.sin(this.time * 14) * 0.02 * Math.abs(1 - sy) * 4;
    h.mesh.rotation.z += (lean - h.mesh.rotation.z) * damp(18, dt);
    h.mesh.rotation.y = -0.25 + (sx - 1) * 0.0;
    h.mesh.position.copy(HERO_POS);
  }

  private finishOut() {
    const h = this.hero!;
    this.scene.remove(h.mesh);
    if (h.slot) {
      h.slot.hidden = false;
      this.refreshSlot(h.slot);
      this.sparkle(new THREE.Vector3(h.slot.x, h.slot.y + 0.5, SHELF_Z + 0.5), 8, 1.8);
    }
    this.hero = null;
    this.current = null;
    this.syncUi();
    if (this.queue.length) this.startReveal();
    else this.setMode('shop');
  }

  private updateBits(dt: number) {
    for (const p of this.pieces) {
      p.life -= dt;
      p.v.y -= 12 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.z += p.w * dt;
      p.m.scale.multiplyScalar(Math.max(0, 1 - dt * 1.4));
      if (p.life <= 0) this.scene.remove(p.m);
    }
    this.pieces = this.pieces.filter((p) => p.life > 0);
    for (const s of this.sparks) {
      s.life += dt;
      s.v.y -= 3 * dt;
      s.s.position.addScaledVector(s.v, dt);
      const k = s.life / s.max;
      (s.s.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - k * k);
      if (k >= 1) {
        this.scene.remove(s.s);
        (s.s.material as THREE.Material).dispose();
      }
    }
    this.sparks = this.sparks.filter((s) => s.life < s.max);
  }

  // ------------------------------------------------------------------ test hooks + snapshot
  snapshot() {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const h = this.hero;
    return {
      scene: this.id,
      mode: this.mode,
      usingGlb: usingGlb(),
      owned: this.ownedCount(),
      total: this.items.length,
      ownedIds: this.items.filter((d) => has(this.slice, d.id)).map((d) => d.id),
      missing: missing(this.items as Item[], this.slice).length,
      freeToday: freeGoToday(this.slice),
      goes: this.slice.goes,
      tokens: this.slice.tokens,
      day: save.day,
      bubbles: save.squishies,
      newThisVisit: this.newThisVisit,
      lastGo: this.lastGo,
      shelf: this.slots.map((q) => ({ id: q.def.id, own: has(this.slice, q.def.id), shown: q.mesh.visible && !q.hidden, silhouette: q.mesh.material === this.silhouette })),
      queue: this.queue.length,
      reveal: this.current,
      hero: h ? { id: h.id, sy: r3(h.sy.x), sx: r3(h.mesh.scale.x / h.h), held: h.held, squeezes: h.squeezes } : null,
      banner: this.bannerEl.hidden ? null : this.bannerEl.textContent,
      slice: JSON.parse(JSON.stringify(this.slice)),
    };
  }

  private hooks() {
    const hit = (name: string, id?: string) => {
      if (name === 'slot') {
        const s = this.slots.find((q) => q.def.id === id);
        return s ? this.client(this.px(s.x, s.y + SLOT_H / 2, SHELF_Z)) : null;
      }
      if (name === 'hero') return this.client(this.px(HERO_POS.x, HERO_POS.y + HERO_H / 2, HERO_POS.z));
      const el = name === 'go' ? this.goBtn : name === 'done' ? this.doneBtn : name === 'leave' ? this.leaveBtn : null;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    return {
      scene: this,
      /** Client coordinates of 'go' | 'done' | 'leave' | 'hero' | 'slot' (with an id). */
      at: hit,
      /** Hit areas in game px (to check nothing is tiny). */
      slotSize: () => ({ w: this.k * 1.04, h: this.k * 1.32 }),
      /** Test only: seed the machine, make owned squishies, go to the next day, give bubbles. */
      seed: (n: number) => { this.rng = seeded(n); },
      own: (ids: string[]) => {
        for (const id of ids) this.slice.owned[id] = (this.slice.owned[id] ?? 0) + 1;
        for (const s of this.slots) if (!s.hidden) this.refreshSlot(s);
        this.syncUi();
      },
      nextDay: () => { save.day++; this.syncUi(); this.syncCounts(); },
      giveBubbles: (n: number) => { save.squishies += n; this.syncUi(); this.syncCounts(); },
      /** The pure rules over many days: one free go a day, with the trade-in (same code as the machine). */
      sim: (days: number, seeds: number) => {
        let worst = 0, failed = 0;
        for (let s = 1; s <= seeds; s++) {
          const st = { owned: {} as Record<string, number>, tokens: 0, goesSinceNew: 0, goesSinceRare: 0, goes: 0 };
          const rng = seeded(s * 7919);
          let done = 0;
          for (let d = 1; d <= days; d++) {
            goWithTrade(this.items as Item[], st, rng);
            if (!done && missing(this.items as Item[], st).length === 0) done = d;
          }
          if (!done || missing(this.items as Item[], st).length) failed++;
          worst = Math.max(worst, done);
        }
        return { failed, worstDay: worst, seeds };
      },
    };
  }
}
