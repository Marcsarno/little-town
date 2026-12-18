// The Squishy Shop: the surprise machine, the collection shelf and squeezing a squishy.
// Portrait column (docs/PORTRAIT.md): the shelf is a 4 x 6 grid across the top of the play rect (one
// column per family, every cell 56 px tall or more), the surprise machine stands below it with its
// big button in the thumb zone, and a squishy in her hands is about 230 px tall in the middle of the
// play rect. One fixed, nearly flat camera looks straight at the shop wall; everything is placed from
// stage.playRect() in column px (world = px / K), so there is no fixed aspect. Everything she can
// press is a DOM button or a shelf cell found by projecting it to the screen (no raycasts).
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
import { loadSquishyModels, makeSquishyMesh, releaseSquishyModels, squishyGeometry, usingGlb } from './mesh';
import { goWithTrade } from './play';
import { Pippa, PIPPA_Z } from './pippa';
import { bubbles, freeGoToday, shopSave, spendBubbles, type ShopSlice } from './state';
import './quest';
import { Shimmer } from '../../game/shimmer';
import { Cine } from '../tennis/cine';
import { PlaceHint } from '../tennis/place-hint';
import type { IpadHost } from '../../game/ipad/host';
import { awayBusy } from '../../game/ipad/data';

type Mode = 'shop' | 'rattle' | 'capsule' | 'in' | 'hero' | 'out' | 'left';
type Kind = 'new' | 'again' | 'swap';

const D = 24;                 // camera distance: a long lens, nearly flat
const K0 = 60;                // px per world unit at the shelf (on a full-size screen)
const CELL_H = 56;            // a shelf cell, px (tap box); the squishy in it is 54 px tall
const PITCH_Y = 68;           // row spacing: 12 px between cells
const HERO_Z = 2.5;
const SHELF_Z = 0.25;
const BTN_H = 68;             // the big buttons in the thumb zone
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
  /** The cell's centre in column px. */
  cx: number;
  cy: number;
  mesh: THREE.Mesh;
  tile: THREE.Mesh | null;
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
  private k = K0;          // px per world unit at the shelf
  private f = 1;           // shrink factor on very short windows (a phone held sideways)
  private cellW = 68;
  private cellH = CELL_H;
  private pitchX = 90;
  private slotH = 0.9;
  private heroPos = new THREE.Vector3(0, -1, HERO_Z);
  private heroH = 3.4;
  private ms = 1;           // machine scale
  private machineY = 0;
  private panel: THREE.Mesh | null = null;
  private floor!: THREE.Mesh;
  private tileMats = new Map<string, THREE.Material>();
  private tileGeo: THREE.BufferGeometry | null = null;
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
  private pippa!: Pippa;
  private entered = false;
  /** What to touch now (the machine's button, the squishy to squeeze, Done, an owned squishy on the shelf). */
  private hint!: PlaceHint;
  private hintKey = '';
  private shopIdle = 0;
  private shimmer!: Shimmer;
  /** The arrival (close on the surprise machine, back to the whole wall) and a little push at a new squishy. */
  private readonly cine = new Cine();
  private baseFov = 14;
  private lastGo: { id: string; isNew: boolean; reason: string; trade: string | null } | null = null;

  /** The quest adapter's frame step (quest.ts), when a quest is on here. */
  questTick: ((dt: number) => void) | null = null;

  constructor(private ctx: PlaceContext) {}

  /** For the quest adapter (quest.ts): the column, and Pippa. */
  get questStage() {
    return this.ctx.stage;
  }

  get questPippa() {
    return this.pippa;
  }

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
    this.pippa = new Pippa(this.scene, this.root);
    this.hint = new PlaceHint(this.ctx.stage.container);
    this.shimmer = new Shimmer(this.scene);
    this.layout(true);
    void this.pippa.load();   // the clerk pops in when her model is there
  }

  enter() {
    this.ctx.input.capture = this.capture;
    this.ctx.hud.setAction(null);
    this.ctx.hud.showBack(false);
    this.entered = true;
    this.syncCounts();
    // the arrival: close on the surprise machine, then back to the whole wall (a tap skips it)
    const mx = this.machine.position.x, my = this.machineY;
    // (Pippa stands right of the machine: the opening shot looks between the two and is not as close, so she is whole in it too)
    const pb = this.pippa.group.visible ? this.pippa.box() : null;
    const ax = pb ? this.wx((this.ctx.stage.width / 2 + pb.x + pb.w / 2) / 2 + 4, 0) : mx;
    this.cine.arrive({ pos: new THREE.Vector3(ax, my + 0.6, D * 0.55), look: new THREE.Vector3(ax, my + 0.2, 0), fov: this.baseFov }, 1.3);
    const w = window as unknown as { __squishy_shop?: unknown };
    w.__squishy_shop = this.hooks();
  }

  exit() {
    if (this.ctx.input.capture === this.capture) this.ctx.input.capture = null;
    this.ctx.input.release();
  }

  dispose() {
    this.hint?.dispose();
    this.shimmer?.dispose();
    this.pippa?.dispose();
    this.root.remove();
    releaseSquishyModels();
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
    // a soft floor strip along the bottom (placed in layout())
    this.floor = new THREE.Mesh(this.track(new THREE.PlaneGeometry(40, 4)), this.mat(0xffe9c8));
    this.scene.add(this.floor);
  }

  private buildShelf() {
    const fams = FAMILIES.map((f) => ({ ...f, list: this.items.filter((d) => d.family === f.id) })).filter((f) => f.list.length);
    this.silhouette = this.track(new THREE.MeshBasicMaterial({ color: 0xc9b2e6 }));
    // one column per family, the family's colour on a soft tile behind each cell
    fams.forEach((f, c) => {
      const tint = new THREE.Color(f.color).lerp(new THREE.Color(0xffffff), 0.45);
      const tileMat = this.mat(tint.getHex(), { roughness: 0.6 });
      this.tileMats.set(f.id, tileMat);
      f.list.forEach((def, r) => {
        const slot: Slot = { def, h: this.slotH, x: 0, y: 0, cx: 0, cy: 0, mesh: null as unknown as THREE.Mesh, tile: null, shake: 0, hidden: false };
        slot.tile = new THREE.Mesh(this.tileGeoFor(), tileMat);
        slot.tile.position.z = 0.05;
        this.scene.add(slot.tile);
        this.slots.push(slot);
        this.grid.push({ c, r });
        this.refreshSlot(slot);
      });
    });
    this.cols = fams.length;
    this.rows = Math.max(1, ...fams.map((f) => f.list.length));
  }
  private grid: { c: number; r: number }[] = [];
  private cols = 4;
  private rows = 6;
  private tileGeoFor() {
    if (!this.tileGeo) this.tileGeo = new RoundedBoxGeometry(1, 1, 0.2, 3, 0.1);
    return this.tileGeo;
  }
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
    m.position.z = 0.3;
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
    this.pad.visible = false;
    this.scene.add(this.pad);
  }

  // ------------------------------------------------------------------ DOM
  private buildUi() {
    const r = this.root;
    r.className = 'pl-squishy_shop';
    r.innerHTML = `
      <div class="pl-squishy_shop-count"><i>🧸</i><span></span></div>
      <button class="pl-squishy_shop-leave lt-exit" aria-label="Leave"><i class="x">✕</i><span>Leave</span></button>
      <button class="pl-squishy_shop-go lt-do" aria-label="Surprise machine"></button>
      <div class="pl-squishy_shop-banner" hidden></div>
      <button class="pl-squishy_shop-done lt-do" hidden aria-label="Keep it">${CHECK_SVG}<span>Keep it!</span></button>`;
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
    // the button map's action slot (docs/INTERACTION.md 0): a picture and what happens ("Turn it!"), the price below
    this.goBtn.className = 'pl-squishy_shop-go lt-do ' + (free ? 'free' : 'price' + (afford ? '' : ' no'));
    this.goBtn.innerHTML = free ? '<i class="emo">🎁</i><span>Turn it!<small>Free!</small></span>' : `${BUBBLE_SVG}<span>Turn it!<small>${RULES.GO_PRICE} bubbles</small></span>`;
    const busy = this.mode !== 'shop';
    this.goBtn.classList.toggle('busy', busy);
    this.doneBtn.hidden = !(this.mode === 'in' || this.mode === 'hero');
    this.countEl.parentElement!.hidden = this.mode !== 'shop' && this.mode !== 'rattle' && this.mode !== 'left';
  }

  // ------------------------------------------------------------------ layout
  /** World x / y of a column-px point on the plane at depth z (the camera looks at the middle of the column). */
  private wx(px: number, z = 0) { return ((px - this.ctx.stage.width / 2) / this.k) * ((D - z) / D); }
  private wy(py: number, z = 0) { return ((this.ctx.stage.height / 2 - py) / this.k) * ((D - z) / D); }

  /** Everything is placed from the play rect, thumb zone and top band (column px). */
  private layout(force = false) {
    const stage = this.ctx.stage;
    const { width: w, height: h } = stage;
    const key = `${w}x${h}|${stage.safe.top}|${stage.safe.bottom}`;
    if (!force && key === this.size) return;
    this.size = key;
    const play = stage.playRect(), thumb = stage.thumbZone();
    // a window much shorter than a phone (held sideways) shrinks everything a little
    const f = (this.f = clamp(h / 740, 0.5, 1));
    const k = (this.k = K0 * f);
    this.H = h / k;
    this.camera.aspect = w / h;
    this.camera.fov = (2 * Math.atan(this.H / 2 / D) * 180) / Math.PI;
    this.baseFov = this.camera.fov;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    // --- the shelf: columns = families, rows = the six in each family
    // (a column on the right is kept free for her iPad's button: src/game/ipad, docs/IPAD.md)
    const ipadCol = (h < 560 ? 64 : 72) + 16 + stage.safe.right;
    this.pitchX = Math.min(130, (w - 12 - ipadCol) / this.cols);
    this.cellW = this.pitchX - 12 * f;
    this.cellH = CELL_H * f;
    const pitchY = PITCH_Y * f;
    const total = this.pitchX * this.cols;
    const left = Math.max(12 * f, (w - ipadCol - total) / 2);
    const shelfTop = play.y + 38 * f;
    const shelfH = (this.rows - 1) * pitchY + this.cellH;
    this.slotH = (this.cellH - 2 * f) / k;
    this.tileGeo?.dispose();
    this.tileGeo = new RoundedBoxGeometry(this.cellW / k, this.cellH / k, 0.2, 3, Math.min(0.12, this.cellH / k / 4));
    for (const [i, s] of this.slots.entries()) {
      const g = this.grid[i];
      s.cx = left + this.pitchX * (g.c + 0.5);
      s.cy = shelfTop + this.cellH / 2 + g.r * pitchY;
      s.x = this.wx(s.cx, SHELF_Z);
      s.y = this.wy(s.cy + this.slotH * k / 2, SHELF_Z);
      s.h = fitHeight(s.def.id, this.slotH, (this.cellW * 0.86) / k);
      if (s.tile) {
        s.tile.geometry = this.tileGeo;
        s.tile.position.set(this.wx(s.cx, 0.05), this.wy(s.cy, 0.05), 0.05);
      }
      if (s.mesh && !this.hero?.slot) s.mesh.position.set(s.x, s.y, SHELF_Z);
    }
    this.panel?.geometry.dispose();
    if (!this.panel) {
      this.panel = new THREE.Mesh(undefined, this.mat(0xfff0dc, { roughness: 0.9 }));
      this.scene.add(this.panel);
    }
    this.panel.geometry = new RoundedBoxGeometry((total - 2) / k, (shelfH + 16 * f) / k, 0.2, 3, 0.16);
    this.panel.position.set(this.wx(left + total / 2, -0.2), this.wy(shelfTop + shelfH / 2, -0.2), -0.2);

    // --- the machine: below the shelf, its foot on the floor at the bottom of the screen
    const bottomPx = h - stage.safe.bottom - 4;
    const topPx = shelfTop + shelfH + 14 * f;
    const zf = D / (D - 0.3);
    this.ms = clamp((bottomPx - topPx) / (4.01 * k * zf), 0.3, 1.3);
    const m = this.machine;
    m.scale.setScalar(this.ms);
    m.position.x = this.wx(w / 2, 0.3);
    this.machineY = this.wy(bottomPx, 0.3) + 3.05 * this.ms;
    m.position.y = this.machineY;
    this.floor.position.set(0, this.wy(bottomPx - 18 * f, -1) - 2, -1);
    // its big button sits on the front, and always inside the thumb zone
    const p = this.px(m.position.x, this.machineY - 2.0 * this.ms, 1.1);
    const bw = Math.min(170, Math.max(130, 2.3 * this.ms * k)), bh = BTN_H;
    const by = clamp(p.y - bh / 2, thumb.y + 4, thumb.y + thumb.h - bh - 4);
    // (the big button is in the button map's action slot, bottom right: src/ui/style.css)
    void bw; void by;

    // --- Pippa and her counter: in the free corner right of the machine's foot (nothing to tap there)
    const mRight = w / 2 + 1.55 * this.ms * k * zf;
    const space = w - mRight - 8;
    this.pippa.setMinBubbleY(shelfTop + shelfH + 6);
    // (her counter stands on the slot row's top edge, so the action button in the bottom-right slot never covers her)
    const floorY = Math.min(bottomPx - 8 * f, thumb.y + thumb.h - 22 - 96 - 10);
    const headRoom = floorY - (shelfTop + shelfH + 4);   // she never reaches up into the shelf (a short column: she is smaller, or not there)
    const pippaPx = Math.min(180 * f, space * 2, headRoom);
    if (space >= 56 && pippaPx >= 96) {
      const counterW = Math.min(space - 14, 110 * f + 10);
      this.pippa.layout({ cx: mRight + 6 + 4 + counterW / 2, floorY, heightPx: pippaPx, counterW, maxRight: w - 6 }, (x, y, z) => new THREE.Vector3(this.wx(x, z), this.wy(y, z), z));
      this.pippa.group.visible = true;
    } else this.pippa.group.visible = false;

    // --- the squishy in her hands: in the middle of the play rect, about 230 px tall
    const heroPx = Math.min(240, play.h * 0.55);
    const zh = D / (D - HERO_Z);
    this.heroH = heroPx / (k * zh);
    const midY = play.y + play.h / 2;
    this.heroPos.set(this.wx(w / 2, HERO_Z), this.wy(midY + heroPx / 2, HERO_Z), HERO_Z);
    this.pad.position.set(this.heroPos.x, this.heroPos.y - 0.15, HERO_Z - 0.1);
    this.pad.scale.setScalar(1);
    this.padBase = Math.min(1, (w - 40) / (3.2 * k * zh));

    // --- buttons and cards
    // "✕ Leave" and the action button: the button map's two slots (src/ui/style.css), not placed here
    this.place(this.countEl.parentElement!, w / 2 - 70, play.y + 2 * f, 140, 32 * f);
    const bst = this.bannerEl.style;
    bst.top = `${play.y + 6}px`;
    bst.maxWidth = `${w - 24}px`;
  }
  private padBase = 1;

  private place(el: HTMLElement, x: number, y: number, w: number, h: number) {
    const st = el.style;
    st.left = `${x}px`;
    st.top = `${y}px`;
    st.width = `${w}px`;
    st.height = `${h}px`;
  }

  /** World point -> column px. */
  private px(x: number, y: number, z = 0) {
    this.proj.set(x, y, z).project(this.camera);
    return { x: ((this.proj.x + 1) / 2) * this.ctx.stage.width, y: ((1 - this.proj.y) / 2) * this.ctx.stage.height };
  }

  /** A little burst where she touched (so every touch shows something). */
  private tapFx(x: number, y: number) {
    this.sparkle(new THREE.Vector3(this.wx(x, 1.5), this.wy(y, 1.5), 1.5), 7, 2.2);
    audio.pop(0.8, 0.12);
  }

  // ------------------------------------------------------------------ input
  private capture: Capture = {
    down: (id, x, y) => this.down(id, x, y),
    move: (id, x) => this.move(id, x),
    up: (id) => this.up(id),
  };

  /** The shelf cell under a point (the whole shelf block counts, so a touch between cells still picks the nearest). */
  private slotAt(x: number, y: number) {
    let best: Slot | null = null, bd = 1e9;
    const py = PITCH_Y * this.f;
    for (const s of this.slots) {
      const dx = Math.abs(x - s.cx), dy = Math.abs(y - s.cy);
      if (dx < this.pitchX / 2 && dy < py / 2 && dx + dy < bd) { best = s; bd = dx + dy; }
    }
    return best;
  }

  private down(id: number, x: number, y: number) {
    if (this.left) return;
    if (this.cine.arriving) { this.cine.skip(); return; }
    this.hint.done();
    this.shopIdle = 0;
    if (this.mode === 'shop') {
      const s = this.slotAt(x, y);
      if (s) {
        if (has(this.slice, s.def.id)) this.pickUp(s);
        else { s.shake = 1; audio.pop(0.7, 0.12); }
        return;
      }
      const pb = this.pippa.box();
      if (pb && this.pippa.group.visible && x > pb.x && x < pb.x + pb.w && y > pb.y && y < pb.y + pb.h) { this.pippa.tapped(); this.tapFx(x, y); return; }
      const m = this.px(this.machine.position.x, this.machineY - 1.0 * this.ms, 0.3);
      if (Math.abs(x - m.x) < this.k * 1.5 * this.ms && Math.abs(y - m.y) < this.k * 2.1 * this.ms) this.pressGo();
      else this.tapFx(x, y);
      return;
    }
    const h = this.hero;
    if (this.mode === 'hero' && h && h.pointer === null) {
      h.pointer = id;
      h.held = true;
      h.holdT = 0;
      h.lean = clamp((x - this.px(this.heroPos.x, 0, HERO_Z).x) / (this.k * 2), -1, 1);
      audio.pop(0.75, 0.16);
    } else if (this.mode !== 'hero') this.tapFx(x, y);
  }

  private move(id: number, x: number) {
    const h = this.hero;
    if (h && h.pointer === id && h.held) h.lean = clamp((x - this.px(this.heroPos.x, 0, HERO_Z).x) / (this.k * 2), -1, 1);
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
    const c = this.px(this.heroPos.x, this.heroPos.y + this.heroH * 0.75, HERO_Z);
    this.hint.good(c.x, c.y, h.squeezes === 1 ? 'Squish!' : h.squeezes % 3 === 0 ? 'So soft!' : '');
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
    this.pippa.bought();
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
    cm.g.position.set(this.machine.position.x, this.machineY - 0.95 * this.ms, 2.6);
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
    this.pippa.found(this.current?.kind !== 'again');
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
    const hh = fitHeight(id, this.heroH, ((this.ctx.stage.width - 48) / (this.k * (D / (D - HERO_Z)))) / 1.45);
    this.hero = {
      slot, h: hh, id, mesh, t: 0, from: from.clone(), fromH, to: this.heroPos.clone(), toH: hh,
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
    this.pippa.looks();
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
    this.pad.scale.setScalar(this.padK * this.padBase);

    if (this.mode === 'rattle' && this.modeT >= RATTLE_T) this.startCapsule();
    if (this.mode === 'capsule') this.updateCapsule();
    if (this.hero) this.updateHero(dt);
    this.updateBits(dt);
    this.pippa.update(dt, this.entered);
    this.questTick?.(dt);
    this.syncUiLight();
    this.steerHint(dt);
    // the camera stays put; the cinema only bends it for a moment (and ends exactly where it was)
    if (this.cine.busy) {
      this.camera.position.set(0, 0, D);
      this.camera.fov = this.baseFov;
      this.camera.lookAt(0, 0, 0);
      this.cine.apply(this.camera, new THREE.Vector3(0, 0, 0), dt);
    }
  }

  /** The ring and ghost hand: the machine's button while a go is there (free or paid for), the squishy in her hands
   *  (hold, then let go) and, after the first squeeze, Done; with no go left, after a while one of her own squishies on
   *  the shelf (tap to play with it again). A soft sparkle on the machine while a go is free. */
  private steerHint(dt: number) {
    const st = this.ctx.stage;
    const canGo = freeGoToday(this.slice) || bubbles() >= RULES.GO_PRICE;
    if (this.mode === 'shop') this.shopIdle += dt; else this.shopIdle = 0;
    const owned = this.slots.find((s) => !s.hidden && has(this.slice, s.def.id));
    const quest = !!document.querySelector('.q-presents:not([hidden])');
    let key = '';
    if (!this.cine.arriving && !this.left && !quest) {
      if (this.mode === 'shop' && canGo) key = 'go';
      else if (this.mode === 'shop' && owned && this.shopIdle > 4) key = 'slot:' + owned.def.id;
      else if (this.mode === 'hero' && this.hero) key = this.hero.squeezes >= 1 ? 'done' : 'hero';
    }
    if (key !== this.hintKey) {
      this.hintKey = key;
      const col = () => st.container.getBoundingClientRect();
      const el = (e: HTMLElement, r: number) => () => { const b = e.getBoundingClientRect(), c = col(); return b.width ? { x: b.left - c.left + b.width / 2, y: b.top - c.top + b.height / 2, r } : null; };
      if (key === 'go') this.hint.set({ gesture: 'tap', at: el(this.goBtn, 50) });
      else if (key === 'done') this.hint.set({ gesture: 'tap', at: el(this.doneBtn, 46), now: true });
      else if (key === 'hero') this.hint.set({ gesture: 'hold', at: () => { const c = this.px(this.heroPos.x, this.heroPos.y + this.heroH * 0.45, HERO_Z); return { x: c.x, y: c.y, r: 60 }; } });
      else if (key.startsWith('slot:') && owned) this.hint.set({ gesture: 'tap', at: () => ({ x: owned.cx, y: owned.cy, r: Math.min(40, this.cellH / 2 + 4) }) });
      else this.hint.set(null);
    }
    this.hint.update(dt);
    const free = this.mode === 'shop' && freeGoToday(this.slice);
    if (free) this.shimmer.set('machine', this.machine.position.clone().setY(this.machineY + 0.1 * this.ms).setZ(0.6), { size: 5 });
    else this.shimmer.off('machine');
    this.shimmer.update(dt, (st.height * st.ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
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
    m.position.y = this.machineY + Math.abs(Math.sin(this.time * 31)) * 0.05 * this.shake;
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
    const from = new THREE.Vector3(this.machine.position.x, this.machineY - 0.95 * this.ms, 2.6);
    c.g.position.lerpVectors(from, new THREE.Vector3(this.heroPos.x, this.heroPos.y + this.heroH * 0.5, 2.6), e);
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
          if (this.current?.kind === 'new') this.cine.punch(h.mesh.position.clone(), 0.18, 1.0);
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
    h.mesh.position.copy(this.heroPos);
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
  // ------------------------------------------------------------------ her iPad (src/game/ipad, docs/IPAD.md)
  private ipadH: IpadHost | null = null;
  /** The shop joins the iPad while she looks at the shelf (no body here: the camera comes to where she would stand). */
  ipadHost(): IpadHost {
    return (this.ipadH ??= {
      free: () => this.mode === 'shop' && !this.left && !this.cine.busy && !awayBusy(),
      body: () => null,
      eye: () => ({ pos: new THREE.Vector3(0, this.wy(this.ctx.stage.height * 0.45, 0), 5.5), yaw: Math.PI }),
      here: () => 'squishy_shop',
      go: () => {
        if (this.left) return 'later';
        this.leaveShop();
        return 'ok';
      },
    });
  }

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
      pippa: { ready: this.pippa.ready, real: this.pippa.real, loaded: !!this.pippa.actor, clip: this.pippa.actor?.current ?? '', last: { ...this.pippa.last }, visible: this.pippa.group.visible, z: PIPPA_Z, height: this.pippa.actor?.sidecar.height ?? 0 },
      slice: JSON.parse(JSON.stringify(this.slice)),
    };
  }

  private hooks() {
    const stage = this.ctx.stage;
    const hit = (name: string, id?: string) => {
      if (name === 'slot') {
        const s = this.slots.find((q) => q.def.id === id);
        return s ? stage.toClient(s.cx, s.cy) : null;
      }
      if (name === 'pippa') {
        const pb = this.pippa.box();
        return pb ? stage.toClient(pb.x + pb.w / 2, pb.y + pb.h * 0.5) : null;
      }
      if (name === 'hero') {
        const c = this.px(this.heroPos.x, this.heroPos.y + this.heroH / 2, HERO_Z);
        return stage.toClient(c.x, c.y);
      }
      const el = name === 'go' ? this.goBtn : name === 'done' ? this.doneBtn : name === 'leave' ? this.leaveBtn : null;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    /** A DOM element's box in column px. */
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - stage.left, y: r.top - stage.top, w: r.width, h: r.height };
    };
    return {
      scene: this,
      /** Client coordinates of 'go' | 'done' | 'leave' | 'hero' | 'slot' (with an id). */
      at: hit,
      /** One shelf cell's tap box in column px. */
      slotSize: () => ({ w: this.cellW, h: this.cellH }),
      /** Every tap box in column px: the 24 shelf cells, the buttons, the count card, the banner, the hero. */
      boxes: () => ({
        slots: this.slots.map((s) => ({ name: `shelf ${s.def.id}`, id: s.def.id, x: s.cx - this.cellW / 2, y: s.cy - this.cellH / 2, w: this.cellW, h: this.cellH })),
        pippa: this.pippa.group.visible ? this.pippa.box() : null, counter: this.pippa.group.visible ? this.pippa.counterBox() : null,
        bubble: this.pippa.bubbleBox(this.ctx.stage.container.getBoundingClientRect()),
        go: box(this.goBtn), leave: box(this.leaveBtn), done: box(this.doneBtn), count: box(this.countEl.parentElement!), banner: box(this.bannerEl),
        hero: this.hero ? (() => {
          const hh = this.hero!.mesh.scale.y, ww = this.hero!.mesh.scale.x;
          const c = this.px(this.heroPos.x, this.heroPos.y + hh / 2, HERO_Z), k = this.k * (D / (D - HERO_Z));
          const g = squishyGeometry(this.hero!.id);
          const gw = (g.boundingBox!.max.x - g.boundingBox!.min.x) * ww * k;
          return { x: c.x - gw / 2, y: c.y - (hh * k) / 2, w: gw, h: hh * k };
        })() : null,
      }),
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
