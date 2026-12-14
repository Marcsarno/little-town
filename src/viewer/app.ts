// The character and animation viewer (viewer.html). Everything about a character comes from the game's own code:
// the models through core/models.ts, the person or dog through game/actor.ts (cloning, the mixer, the chin tip),
// the shared clips through game/clip-pack.ts (fitted to each person's proportions), Arianna's outfits, hats and
// held items through game/look.ts + game/wardrobe.ts, the lights through core/lights.ts, the squash through
// game/wobble.ts, the props a clip is made for through places/clips/props.ts. Only the page around them is new:
// the picker, the lists, the orbit camera and the test hooks. It reads and writes no save (main.ts) and makes no sound.
import * as THREE from 'three';
import { Daylight } from '../core/lights';
import { loadModel, type ModelAsset } from '../core/models';
import { collect, release } from '../core/release';
import { Actor } from '../game/actor';
import { clipLoops } from '../game/animator';
import { addPackClips, loadClipPack, packFit, packInfo, type PackClipInfo } from '../game/clip-pack';
import { ELF_POSES } from '../game/house-data';
import { DEFAULT_LOOK, lookOf, setWandAllowed, shownOf, swatchOf, wearLook, wardrobeKit, type Look } from '../game/look';
import { catalogue, type Choice } from '../game/wardrobe';
import { Wobbler } from '../game/wobble';
import { attachProps } from '../places/clips/props';
import { CODE_MOTIONS, type CodeMotion } from './code-motion';
import { ROSTER, type Character } from './roster';
import usageJson from './usage.json';
import './viewer.css';

// ------------------------------------------------------------------ data
interface Usage { used: boolean; where: string[]; places: string[]; sites: string[]; source: string }
const USAGE = (usageJson as unknown as { clips: Record<string, Usage> }).clips;
const HOLD = new Set(ELF_POSES);
const FOUR = 4;         // seconds a looping clip plays in "Play all"
const HOLD_AFTER = 0.5; // seconds a finished clip is held in "Play all"

/** The clips the game really plays on a character whose clips are known one by one (the usage scan below is per clip
 *  name, not per character). Gumdrop: home-scene.ts sets the elf's rest clip to its hiding pose (house.json elfSpots,
 *  ELF_POSES), to pose_wave once he is found, and plays "caught" once; nothing else is ever played on him. */
const PLAYED_ON: Record<string, { clips: Set<string>; why: string }> = {
  gumdrop: { clips: new Set([...ELF_POSES, 'caught']), why: 'the elf hunt: home-scene.ts sets his hiding pose, pose_wave once he is found, and plays "caught" once' },
};

/** Plain place names for the row line: every home room is "home", the dojo is the dojo; each name once. */
const plainPlaces = (places: string[]) => {
  if (places.includes('everywhere')) return ['everywhere'];
  const out: string[] = [];
  for (const p of places) {
    const n = p.startsWith('home') ? 'home' : p === 'jiu-jitsu' ? 'dojo' : p;
    if (!out.includes(n)) out.push(n);
  }
  return out;
};

interface Row {
  kind: 'clip' | 'code';
  /** Clip name, or the code motion's id. */
  name: string;
  title: string;
  source: 'model' | 'pack' | 'code';
  /** Seconds (0 for code). */
  length: number;
  /** How the game plays it: loop or once. */
  loop: boolean;
  /** A still pose by design (the elf's hiding poses). */
  hold: boolean;
  motion?: CodeMotion;
  /** Known per character (PLAYED_ON): does the game play it on this character? undefined = use the scan. */
  here?: boolean;
  /** Left out of "Play all" (the closed group of shared clips the game never plays on this character). */
  skipAll?: boolean;
  /** Section it is listed in. */
  section: string;
}

interface Loaded {
  char: Character;
  asset: ModelAsset;
  actor: Actor;
  height: number;
  rows: Row[];
  partner: Actor | null;
  packOk: boolean;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

// ------------------------------------------------------------------ the viewer
class Viewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.05, 80);
  private light: Daylight;
  private rig = new THREE.Group();
  private floor: THREE.Mesh;
  private wobbler = new Wobbler();

  private cur: Loaded | null = null;
  private row: Row | null = null;
  private token = 0;
  private props: THREE.Object3D[] = [];
  private stool: THREE.Object3D | null = null;
  private pairClip: string | null = null;

  loopOn = true;
  half = false;
  paused = false;
  manual = false;
  /** The clock of the current clip, seconds of clip time. */
  t = 0;
  private pokeIn = 0;
  private all: { i: number; left: number } | null = null;
  private lastFrame = 0;
  private infoAt = 0;

  // camera
  readonly view = { az: -0.5, el: 0.2, mul: 1, zoomed: false };
  /** The framing: `center` and `R` are relative to the hips' spot on the floor, which the camera follows (smoothed). */
  private fit = { center: new THREE.Vector3(0, 0.6, 0), R: 0.9 };
  private follow = new THREE.Vector3();
  private target = new THREE.Vector3();
  private partnerShown = true;
  private ptrs = new Map<number, { x: number; y: number }>();

  // outfits
  private look: Look = { ...DEFAULT_LOOK };
  private choices: Choice[] = [];

  constructor() {
    const canvas = $<HTMLCanvasElement>('gl');
    // the game's renderer settings (src/core/stage.ts)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.45;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene.background = new THREE.Color(0xf6e7da);
    this.light = new Daylight(this.scene, 4);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ color: 0xe9c9a6, roughness: 0.85 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.32, 48), new THREE.MeshBasicMaterial({ color: 0xd8a98a }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    // a grid (half a metre a square) and the ring where the clip starts: so travelling shows against the floor
    const grid = new THREE.GridHelper(8, 16, 0xd3a785, 0xdfbc9d);
    grid.position.y = 0.003;
    this.scene.add(this.floor, grid, ring, this.rig);
    setWandAllowed(true);   // as at home, free to walk about: the wand shows for the clips that allow it

    new ResizeObserver(() => this.resize()).observe($('view'));
    this.resize();
    this.bindCamera(canvas);
    this.buildPicker();
    this.bindControls();
    this.lastFrame = performance.now();
    requestAnimationFrame((n) => this.frame(n));
  }

  // ------------------------------------------------------------------ frame loop
  private frame(now: number) {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (!this.manual) {            // tests switch to manual: they move the clock themselves (step) and ask for pictures (draw)
      this.advance(dt);
      this.draw();
    }
    requestAnimationFrame((n) => this.frame(n));
  }

  /** Move the clock by `real` seconds (half speed halves it; pause stops it). */
  advance(real: number) {
    const dt = this.paused ? 0 : real * (this.half ? 0.5 : 1);
    const L = this.cur;
    if (L && dt > 0) {
      const row = this.row;
      if (row?.kind === 'clip') {
        this.t += dt;
        const len = row.length;
        if (this.effectiveLoop() && len > 0) this.t %= len;
        else this.t = Math.min(this.t, len);
      } else {
        this.t += dt;
      }
      L.actor.update(dt);
      L.partner?.update(dt);
      this.wobbler.update(dt);
      // the camera follows the hips on the floor, smoothed
      this.follow.lerp(this.hipsFloor(L, new THREE.Vector3()), 1 - Math.exp(-dt * 8));
      if (row?.motion?.run?.kind === 'poke') {
        this.pokeIn -= dt;
        if (this.pokeIn <= 0) { this.wobbler.poke(L.actor.object); this.pokeIn = 2; }
      }
      if (this.all) {
        this.all.left -= dt;
        if (this.all.left <= 0) this.nextAll();
      }
    }
    if (performance.now() - this.infoAt > 150) this.infoAt = performance.now(), this.refreshNow();
  }

  draw() {
    const L = this.cur;
    this.updateCamera();
    if (L) this.light.follow(this.target);
    this.renderer.render(this.scene, this.camera);
    this.placeTag();
  }

  private resize() {
    const v = $('view');
    const w = Math.max(1, Math.floor(v.clientWidth)), h = Math.max(1, Math.floor(v.clientHeight));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  // ------------------------------------------------------------------ camera
  updateCamera() {
    const cam = this.camera;
    const vHalf = THREE.MathUtils.degToRad(cam.fov / 2);
    const half = Math.min(vHalf, Math.atan(Math.tan(vHalf) * cam.aspect));
    const dist = (this.fit.R / Math.sin(half)) * this.view.mul;
    const { az, el } = this.view;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.target.copy(this.fit.center).add(this.follow);
    cam.position.copy(this.target).addScaledVector(dir, dist);
    cam.lookAt(this.target);
    cam.updateMatrixWorld();
  }

  private bindCamera(canvas: HTMLCanvasElement) {
    const v = this.view;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      if (this.ptrs.size === 1) {
        v.az -= (e.clientX - p.x) * 0.009;
        v.el = THREE.MathUtils.clamp(v.el + (e.clientY - p.y) * 0.004, 0.02, 0.95);
        p.x = e.clientX; p.y = e.clientY;
      } else if (this.ptrs.size === 2) {
        const other = [...this.ptrs.entries()].find(([id]) => id !== e.pointerId)![1];
        const before = Math.hypot(p.x - other.x, p.y - other.y);
        p.x = e.clientX; p.y = e.clientY;
        const after = Math.hypot(p.x - other.x, p.y - other.y);
        if (before > 4 && after > 4) this.zoomBy(before / after);
      }
    });
    const up = (e: PointerEvent) => { this.ptrs.delete(e.pointerId); };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(e.deltaY * 0.0015)); }, { passive: false });
  }

  zoomBy(k: number) {
    this.view.mul = THREE.MathUtils.clamp(this.view.mul * k, 0.3, 2.2);
    this.view.zoomed = true;
  }

  resetView() {
    Object.assign(this.view, { az: -0.5, el: 0.2, mul: 1, zoomed: false });
    this.fitCamera();
  }

  /** Frame everything the current clip reaches (sampled through the clip), as the game's own clip viewer does. */
  private fitCamera() {
    const L = this.cur;
    if (!L) return;
    const actors = [L.actor, this.pairClip && L.partner && this.partnerShown ? L.partner : null].filter((a): a is Actor => !!a);
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    const hp = new THREE.Vector3();
    const row = this.row;
    const n = row?.kind === 'clip' && row.length > 0 ? 12 : 0;
    const keep = this.t;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) {
      if (n) this.poseAt((row!.length * i) / n);
      // measured from the hips' spot on the floor: a clip that travels (a roll, a slide) is framed as the body it is,
      // and the camera then follows the hips
      this.hipsFloor(L, hp);
      for (const a of actors) {
        a.object.updateMatrixWorld(true);
        a.model.traverse((o) => {
          if ((o as THREE.Bone).isBone || o.name.startsWith('socket_')) { const q = o.getWorldPosition(p).sub(hp); box.expandByPoint(q); pts.push(q.clone()); }
        });
      }
    }
    if (n) this.poseAt(keep);
    this.hipsFloor(L, this.follow);
    const H = L.height;
    box.min.y = Math.min(box.min.y, 0);
    box.expandByVector(new THREE.Vector3(0.1 * H, 0.06 * H, 0.1 * H));
    box.max.y += 0.06 * H;      // the bones stop at the neck: room for the head
    box.getCenter(this.fit.center);
    // the framing sphere: the farthest bone from the middle (not the box's corner, which a rolling body never reaches), with
    // room for the head and hands beyond the bones; never less than half the box's height
    let far = 0;
    for (const q of pts) far = Math.max(far, q.distanceTo(this.fit.center));
    this.fit.R = Math.max(0.3, far + 0.2 * H, (box.max.y - box.min.y) / 2);
  }

  /** Where the hips are on the floor (x, 0, z), at the pose the character is in now. */
  private hipsFloor(L: Loaded, out: THREE.Vector3) {
    L.actor.object.updateMatrixWorld(true);
    const hips = L.actor.model.getObjectByName('hips') ?? L.actor.model.getObjectByName('body') ?? L.actor.object;
    hips.getWorldPosition(out);
    out.y = 0;
    return out;
  }

  /** The tag "partner: a copy of ..." over the partner's head, kept inside the view. */
  private placeTag() {
    const tag = $('tag'), L = this.cur;
    const on = !!(L && this.pairClip && L.partner && this.partnerShown && L.partner.object.parent);
    tag.hidden = !on;
    if (!on) return;
    const head = L!.partner!.model.getObjectByName('socket_head') ?? L!.partner!.model.getObjectByName('head');
    const v = (head ?? L!.partner!.object).getWorldPosition(new THREE.Vector3());
    v.y += 0.14 * L!.height;
    const q = v.project(this.camera);
    const c = this.renderer.domElement;
    const w = c.clientWidth, h = c.clientHeight;
    const x = THREE.MathUtils.clamp((q.x * 0.5 + 0.5) * w, tag.offsetWidth / 2 + 6, w - tag.offsetWidth / 2 - 6);
    const y = THREE.MathUtils.clamp((-q.y * 0.5 + 0.5) * h, tag.offsetHeight + 6, h - 6);
    tag.style.left = `${x}px`;
    tag.style.top = `${y}px`;
  }

  setPartnerShown(on: boolean) {
    this.partnerShown = on;
    const b = $('b-partner');
    b.textContent = on ? 'Hide partner' : 'Show partner';
    b.setAttribute('aria-pressed', String(on));
    const L = this.cur;
    if (L?.partner) L.partner.object.visible = on;
    this.fitCamera();
    this.draw();
  }

  // ------------------------------------------------------------------ the picker
  private buildPicker() {
    const nav = $('who');
    let group = '';
    for (const c of ROSTER) {
      if (c.group !== group) {
        group = c.group;
        const g = el('span', 'group', group);
        nav.appendChild(g);
      }
      const b = el('button', 'chip');
      b.type = 'button';
      b.dataset.id = c.id;
      b.setAttribute('aria-pressed', 'false');
      const badge = el('span', 'badge', c.badge);
      badge.style.background = `hsl(${c.hue} 70% 82%)`;
      badge.style.borderColor = `hsl(${c.hue} 55% 55%)`;
      b.append(badge, el('span', 'nm', c.name));
      b.addEventListener('click', () => void this.select(c.id));
      nav.appendChild(b);
    }
  }

  private markPicked(id: string) {
    for (const b of document.querySelectorAll<HTMLButtonElement>('#who .chip')) b.setAttribute('aria-pressed', String(b.dataset.id === id));
    document.querySelector<HTMLElement>(`#who .chip[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  // ------------------------------------------------------------------ controls
  private bindControls() {
    $('b-loop').addEventListener('click', () => this.setLoop(!this.loopOn));
    $('b-half').addEventListener('click', () => this.setHalf(!this.half));
    $('b-pause').addEventListener('click', () => this.setPaused(!this.paused));
    $('b-all').addEventListener('click', () => (this.all ? this.stopAll() : this.startAll()));
    $('b-reset').addEventListener('click', () => this.resetView());
    $('b-partner').addEventListener('click', () => this.setPartnerShown(!this.partnerShown));
    $('t-anim').addEventListener('click', () => this.tab('anim'));
    $('t-outfit').addEventListener('click', () => this.tab('outfit'));
  }

  setLoop(on: boolean) {
    this.loopOn = on;
    const b = $('b-loop');
    b.textContent = on ? 'Loop: on' : 'Loop: off';
    b.setAttribute('aria-pressed', String(on));
    if (this.row?.kind === 'clip') this.play(this.row.name, !!this.all);   // starts again with the new setting
  }

  setHalf(on: boolean) {
    this.half = on;
    $('b-half').setAttribute('aria-pressed', String(on));
  }

  setPaused(on: boolean) {
    this.paused = on;
    const b = $('b-pause');
    b.textContent = on ? 'Resume' : 'Pause';
    b.setAttribute('aria-pressed', String(on));
  }

  private tab(which: 'anim' | 'outfit') {
    $('t-anim').setAttribute('aria-selected', String(which === 'anim'));
    $('t-outfit').setAttribute('aria-selected', String(which === 'outfit'));
    $('list').hidden = which !== 'anim';
    $('outfits').hidden = which !== 'outfit';
    // each panel opens at its top (the heads are the first thing under "On her head")
    $('outfits').scrollTop = 0;
    if (which === 'anim') this.buildListSelection();
  }

  // ------------------------------------------------------------------ messages
  say(text: string, error = false) {
    const m = $('msg');
    m.textContent = text;
    m.classList.toggle('error', error);
    m.hidden = !text;
  }

  // ------------------------------------------------------------------ choosing a character
  async select(id: string): Promise<void> {
    const char = ROSTER.find((c) => c.id === id);
    if (!char) return;
    const token = ++this.token;
    this.stopAll();
    this.dispose();
    this.markPicked(id);
    this.say(`Loading ${char.name}...`);
    $('now-name').textContent = char.name;
    $('now-info').textContent = '';
    $('list').replaceChildren(el('p', 'note', 'Loading...'));
    $('tabs').hidden = id !== 'arianna';
    this.tab('anim');
    let L: Loaded | null = null;
    try {
      L = await this.load(char);
    } catch (e) {
      if (token !== this.token) return;
      const why = e instanceof Error ? e.message : String(e);
      this.say(`${char.name} could not be shown: ${why}`, true);
      $('list').replaceChildren(el('p', 'note error', `No animations: ${why}`));
      console.error('[viewer]', e);
      return;
    }
    if (token !== this.token) {                 // another character was chosen meanwhile
      this.releaseLoaded(L);
      return;
    }
    this.cur = L;
    this.rig.add(L.actor.object);
    this.buildList();
    if (id === 'arianna') await this.buildOutfits();
    this.say(L.packOk || char.dog ? '' : 'The shared clip pack could not be loaded: only this model\'s own clips are listed.', !L.packOk && !char.dog);
    this.play('idle');
    this.resetView();
    this.draw();     // the picture always shows the chosen character (also while the tests hold the clock)
  }

  private async load(char: Character): Promise<Loaded> {
    const asset = await loadModel(char.id);
    if (!asset) throw new Error(`models/${char.id}.glb did not load (missing or unreadable)`);
    const names = [...new Set(asset.animations.map((a) => a.name.split('|').pop()!))];
    const length = (n: string) => asset.animations.find((a) => a.name.split('|').pop() === n)!.duration;
    const defaults = Object.fromEntries(names.map((n) => [n, {}]));
    const height = asset.sidecar?.height ?? 1.2;
    const actor = await Actor.create(char.id, height, () => { throw new Error('no placeholder in the viewer'); }, defaults);
    const rows: Row[] = names.map((n) => ({
      kind: 'clip', name: n, title: n, source: 'model', length: length(n),
      loop: clipLoops(n, actor.clip(n)), hold: HOLD.has(n), section: 'model',
    }));
    let packOk = false;
    if (!char.dog) {
      const pack = await loadClipPack();
      const added = pack ? await addPackClips(actor) : [];
      packOk = added.length > 0;
      for (const n of added) {
        const i = packInfo(n)!;
        rows.push({ kind: 'clip', name: n, title: n, source: 'pack', length: i.length, loop: i.loop, hold: false, section: 'pack' });
      }
    }
    // a character whose clips are known one by one: the ones the game plays first, the shared pack in its own closed group
    const known = PLAYED_ON[char.id];
    if (known) {
      for (const r of rows) {
        r.here = known.clips.has(r.name);
        r.section = r.source === 'pack' ? 'shared' : r.here ? 'played' : 'rest';
        r.skipAll = r.source === 'pack';
      }
      const rank = (r: Row) => (r.section === 'played' ? 0 : r.section === 'rest' ? 1 : 2);
      rows.sort((a, b) => rank(a) - rank(b));
    }
    if (char.id === 'arianna') await wearLook(actor, this.look);
    actor.object.userData.charId = char.id;
    return { char, asset, actor, height, rows, partner: null, packOk };
  }

  /** The pair clips need a second person: a copy of the same character. */
  private async makePartner(L: Loaded) {
    if (L.partner) return L.partner;
    const defaults = Object.fromEntries(L.rows.filter((r) => r.source === 'model').map((r) => [r.name, {}]));
    const a = await Actor.create(L.char.id, L.height, () => { throw new Error('no placeholder in the viewer'); }, defaults);
    await addPackClips(a);
    L.partner = a;
    return a;
  }

  /** Give back everything the character put on the graphics card. */
  private dispose() {
    this.clearExtras();
    $('b-partner').hidden = true;
    $('tag').hidden = true;
    if (this.cur) this.releaseLoaded(this.cur);
    this.cur = null;
    this.row = null;
    this.wobbler = new Wobbler();
    this.rig.clear();
  }

  private releaseLoaded(L: Loaded) {
    const g = new THREE.Group();
    g.add(L.actor.object);
    if (L.partner) g.add(L.partner.object);
    release(collect(g));
    g.clear();
  }

  private clearExtras() {
    for (const o of this.props) { o.removeFromParent(); release(collect(o)); }
    this.props = [];
    if (this.stool) { this.stool.removeFromParent(); release(collect(this.stool)); this.stool = null; }
  }

  // ------------------------------------------------------------------ clips
  private rowOf(name: string) {
    return this.cur?.rows.find((r) => r.name === name) ?? null;
  }

  private effectiveLoop() {
    return this.all ? this.row?.loop ?? true : this.loopOn;
  }

  private setLoopFlag(a: Actor, name: string, loop: boolean) {
    const table = (a.sidecar.clips ??= {});
    table[name] = { ...table[name], loop };
  }

  /** Put the actor at time `t` of the current clip (restarting it; no cross-fade). */
  private poseAt(t: number) {
    const L = this.cur, row = this.row;
    if (!L || !row || row.kind !== 'clip') return;
    const run = (a: Actor, name: string) => {
      a.play(name === 'idle' ? 'walk' : 'idle', 1, 0);
      a.play(name, 1, 0);
      a.update(t);
    };
    run(L.actor, row.name);
    if (this.pairClip && L.partner) run(L.partner, this.pairClip);
    L.actor.object.updateMatrixWorld(true);
    L.partner?.object.updateMatrixWorld(true);
  }

  /** Start a clip (or a code motion) of the chosen character from its first frame. */
  play(name: string, fromAll = false) {
    if (!fromAll) this.stopAll();
    const L = this.cur;
    const row = this.rowOf(name);
    if (!L || !row) return;
    this.row = row;
    this.t = 0;
    this.pokeIn = 0;
    this.clearExtras();
    const a = L.actor;
    a.stop();
    a.object.position.set(0, 0, 0);
    a.yaw = 0;
    this.pairClip = null;
    $('b-partner').hidden = true;
    $('tag').hidden = true;
    if (row.kind === 'code') {
      const run = row.motion!.run!;
      if (run.kind === 'locomote') {
        const sp = run.speed === 'walk' ? a.clip('walk').speed ?? 1 : run.speed === 'run' ? a.clip('run').speed ?? 2.2 : run.speed;
        a.play('idle', 1, 0);
        a.locomote(sp);
        a.update(0);
      } else {
        a.play('idle', 1, 0);
        a.update(0);
      }
      L.partner?.object.removeFromParent();
      this.fitCamera();
      this.buildListSelection();
      this.refreshNow();
      return;
    }
    const info: PackClipInfo | undefined = row.source === 'pack' ? packInfo(name) : undefined;
    const loop = fromAll ? row.loop : this.loopOn;
    this.setLoopFlag(a, name, loop);
    const pair = info?.pair;
    if (pair) {
      this.pairClip = pair.partner;
      $('b-partner').hidden = false;
      void this.makePartner(L).then((p) => {
        if (this.cur !== L || this.row !== row) return;
        this.setLoopFlag(p, pair.partner, loop);
        const off = packFit(a, name)?.offset ?? new THREE.Vector3(...pair.offset);
        a.object.position.copy(off).multiplyScalar(-0.5);
        p.object.position.copy(off).multiplyScalar(0.5);
        p.yaw = pair.yaw;
        p.object.visible = this.partnerShown;
        $('tag').textContent = `partner: a copy of ${L.char.name}`;
        this.rig.add(p.object);
        this.props.push(...attachProps(p.model, packInfo(pair.partner)?.props, L.height));
        this.poseAt(0);
        this.fitCamera();
      });
    } else {
      L.partner?.object.removeFromParent();
    }
    // held things (racket, book, box...) in the sockets the clip's json names
    this.props.push(...attachProps(a.model, info?.props, L.height));
    // seated clips sit on a plain stool at the clip's seat height
    const seat = row.name === 'sit' || row.name === 'drive' ? a.sidecar.seat_height : info?.seat !== undefined ? packFit(a, name)?.seat : undefined;
    if (seat && seat > 0.03) this.makeStool(seat, L.height);
    this.poseAt(0);
    this.fitCamera();
    this.buildListSelection();
    this.refreshNow();
  }

  private makeStool(top: number, height: number) {
    const s = height / 1.2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5 * s, top, 0.42 * s), new THREE.MeshStandardMaterial({ color: 0x9fb4c8, roughness: 0.8 }));
    m.position.set(0, top / 2, -0.12 * s);
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = 'stool';
    this.stool = m;
    this.rig.add(m);
    this.props.push(m);
  }

  // ------------------------------------------------------------------ play all
  startAll() {
    if (!this.cur) return;
    this.all = { i: -1, left: 0 };
    this.nextAll();
    const b = $('b-all');
    b.textContent = 'Stop';
    b.setAttribute('aria-pressed', 'true');
  }

  private nextAll() {
    const L = this.cur;
    if (!L || !this.all) return;
    const clips = L.rows.filter((r) => r.kind === 'clip' && !r.skipAll);
    this.all.i++;
    if (this.all.i >= clips.length) { this.stopAll(); return; }
    const r = clips[this.all.i];
    this.play(r.name, true);
    this.all.left = r.loop ? FOUR : r.length + HOLD_AFTER;
    this.refreshNow();
  }

  stopAll() {
    this.all = null;
    const b = $('b-all');
    b.textContent = 'Play all';
    b.setAttribute('aria-pressed', 'false');
    if (this.row?.kind === 'clip') this.refreshNow();
  }

  // ------------------------------------------------------------------ the lists
  private buildList() {
    const L = this.cur!;
    const list = $('list');
    list.replaceChildren();
    const rowsOf = (key: string) => L.rows.filter((r) => r.kind === 'clip' && r.section === key);
    const name = L.char.name;
    const section = (key: string, title: string, closed = false) => {
      const rows = rowsOf(key);
      if (!rows.length) return;
      const t = `${title} (${rows.length})`;
      if (!closed) {
        list.appendChild(el('h3', '', t));
        for (const r of rows) list.appendChild(this.rowEl(r));
        return;
      }
      // a closed group: one tap opens it (and a clip chosen by the tests or "Play all" opens its own group)
      const grp = el('div', 'grp');
      const head = el('button', 'grp-head');
      head.type = 'button';
      head.setAttribute('aria-expanded', 'false');
      const chev = el('span', 'chev', '▸');
      chev.setAttribute('aria-hidden', 'true');
      head.append(chev, el('span', '', t));
      const body = el('div', 'grp-body');
      body.hidden = true;
      for (const r of rows) body.appendChild(this.rowEl(r));
      head.addEventListener('click', () => this.openGroup(grp, body.hidden));
      grp.append(head, body);
      list.appendChild(grp);
    };
    if (PLAYED_ON[L.char.id]) {
      section('played', `Played on ${name} in the game`);
      section('rest', `Rest of ${name}'s own model, not played on him`);
      section('shared', `Shared clips (the game does not use these on ${name})`, true);
    } else {
      section('model', `Clips in ${name}'s own model`);
      if (!L.char.dog) section('pack', 'Shared clip pack');
      else list.appendChild(el('p', 'note', 'The shared pack is for people. Baxter has his own clips above.'));
    }
    // motion made by code
    list.appendChild(el('h3', 'code', 'Made by code'));
    list.appendChild(el('p', 'note', 'Movement the game makes in code, not in a stored clip. Tap the ones marked "play" to run the game\'s own code on this character. The others are described with where to see them in the game.'));
    for (const m of CODE_MOTIONS) {
      if (m.mode === 'play') {
        const row: Row = { kind: 'code', name: m.id, title: m.name, source: 'code', length: 0, loop: true, hold: false, motion: m, section: 'code' };
        L.rows.push(row);
        list.appendChild(this.rowEl(row));
      } else {
        const d = el('div', 'row info');
        d.dataset.kind = 'code-list';
        d.dataset.id = m.id;
        const body = el('div', 'body');
        body.append(el('b', '', m.name), el('span', 'sub', m.mode === 'always' ? 'Always on here' : `Made by code, see it in the game at ${m.where}`));
        d.append(body);
        this.addMore(d, m.name, m.what);
        list.appendChild(d);
      }
    }
    this.buildListSelection();
  }

  private openGroup(grp: HTMLElement, open: boolean) {
    const body = grp.querySelector<HTMLElement>('.grp-body')!;
    body.hidden = !open;
    grp.querySelector('.grp-head')!.setAttribute('aria-expanded', String(open));
    grp.querySelector('.chev')!.textContent = open ? '▾' : '▸';
  }

  /** The one line under a clip's name: plain place names only, cut with an ellipsis when it is long. */
  private usageLine(r: Row) {
    if (r.kind === 'code') return r.motion!.where;
    if (r.here !== undefined) return r.here ? 'used in: home' : `not played on ${this.cur!.char.name} in the game`;
    const u = USAGE[r.name];
    if (!u || !u.used) return 'not used in the game';
    return 'used in: ' + plainPlaces(u.places).join(', ');
  }

  /** The long text behind a row's "more": functions and files, not shown until it is asked for. */
  private moreText(r: Row): string {
    if (r.kind === 'code') return `${r.motion!.what} Where: ${r.motion!.where}.`;
    const L = this.cur!;
    const u = USAGE[r.name];
    const known = PLAYED_ON[L.char.id];
    if (known && r.here) return `Played on ${L.char.name}: ${known.why}.`;
    const elsewhere = u?.used ? ` Elsewhere in the game it is used in: ${plainPlaces(u.places).join(', ')} (${u.where.slice(0, 8).join('; ')}${u.where.length > 8 ? `; +${u.where.length - 8} more, see src/viewer/usage.json` : ''}).` : '';
    if (known) return `The game never plays this clip on ${L.char.name}: ${known.why}.${elsewhere}`;
    if (!u || !u.used) return `No file in src/ plays this clip: it is in ${r.source === 'pack' ? 'the shared pack' : 'the model'} but the game never uses it.`;
    const shown = u.where.slice(0, 10);
    return `Played by: ${shown.join('; ')}${u.where.length > shown.length ? `; +${u.where.length - shown.length} more (see src/viewer/usage.json)` : ''}.${u.source === 'hand' ? ' (Named in the code at run time, found by reading the source.)' : ''}`;
  }

  /** "more" button at the right of a row and the long text it opens under the row. */
  private addMore(row: HTMLElement, title: string, text: string) {
    const more = el('button', 'more', 'more');
    more.type = 'button';
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-label', `More about ${title}`);
    const det = el('div', 'detail', text);
    det.hidden = true;
    more.addEventListener('click', () => {
      det.hidden = !det.hidden;
      more.setAttribute('aria-expanded', String(!det.hidden));
      more.textContent = det.hidden ? 'more' : 'less';
    });
    row.append(more, det);
  }

  private rowEl(r: Row) {
    const row = el('div', 'row');
    row.dataset.kind = r.kind === 'clip' ? 'clip' : 'code-play';
    row.dataset.name = r.name;
    const pick = el('button', 'pick');
    pick.type = 'button';
    const top = el('span', 'top');
    top.append(el('b', '', r.title), el('span', 'len', r.kind === 'clip' ? `${r.length.toFixed(2)} s` : 'play'));
    const u = USAGE[r.name];
    const sub = el('span', 'sub');
    const kind = r.kind === 'code' ? 'made by code' : r.hold ? 'still pose' : r.loop ? 'loops' : 'plays once';
    sub.append(document.createTextNode(kind + ' · '));
    const none = r.kind === 'clip' && (r.here === false || !u?.used) && r.here !== true;
    const used = el('span', none ? 'unused' : 'where', this.usageLine(r));
    used.dataset.usage = r.kind !== 'clip' ? 'code' : r.here === false ? 'unplayed' : r.here || u?.used ? 'used' : 'unused';
    sub.append(used);
    pick.append(top, sub);
    pick.addEventListener('click', () => { this.stopAll(); this.play(r.name); });
    row.append(pick);
    this.addMore(row, r.title, this.moreText(r));
    return row;
  }

  private buildListSelection() {
    for (const b of document.querySelectorAll<HTMLElement>('#list .row[data-name]')) {
      const on = b.dataset.name === this.row?.name;
      b.classList.toggle('on', on);
      b.querySelector('.pick')?.setAttribute('aria-pressed', String(on));
      if (on) {
        const g = b.closest<HTMLElement>('.grp');
        if (g && g.querySelector<HTMLElement>('.grp-body')!.hidden) this.openGroup(g, true);
        if (!this.all) b.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  openGroups() {
    for (const g of document.querySelectorAll<HTMLElement>('#list .grp')) this.openGroup(g, true);
  }

  private refreshNow() {
    const L = this.cur, row = this.row;
    if (!L || !row) return;
    const name = $('now-name'), info = $('now-info');
    const n = L.rows.filter((r) => r.kind === 'clip' && !r.skipAll);
    const idx = n.indexOf(row) + 1;
    name.textContent = this.all ? `Playing ${idx} of ${n.length}: ${row.title}` : row.title;
    if (row.kind === 'code') {
      info.textContent = `${L.char.name} · made by code`;
    } else {
      const t = Math.min(this.t, row.length);
      info.textContent = `${L.char.name} · ${row.length.toFixed(2)} s · ${t.toFixed(1)} s in · ${this.effectiveLoop() ? 'looping' : 'once'}${row.hold ? ' · still pose' : ''}`;
    }
  }

  // ------------------------------------------------------------------ outfits (Arianna)
  private async buildOutfits() {
    const box = $('outfits');
    if (!this.choices.length) {
      await wardrobeKit();
      this.choices = await catalogue();
    }
    box.replaceChildren();
    const tabs: { id: Choice['tab']; title: string }[] = [
      { id: 'outfit', title: 'Outfit colours' },
      { id: 'head', title: 'On her head' },
      { id: 'extra', title: 'Held and worn' },
    ];
    for (const t of tabs) {
      box.appendChild(el('h3', '', t.title));
      const wrap = el('div', 'chips');
      for (const c of this.choices.filter((x) => x.tab === t.id)) {
        const b = el('button', 'opt');
        b.type = 'button';
        b.dataset.tab = c.tab;
        b.dataset.id = c.id;
        if (c.tab === 'outfit') {
          const s = swatchOf(c.id);
          const sw = el('span', 'sw');
          sw.style.background = `linear-gradient(90deg, ${s.top} 0 50%, ${s.denim} 50% 100%)`;
          b.append(sw);
        } else if (c.icon) b.append(el('span', 'ic', c.icon));
        b.append(el('span', 'nm', c.label));
        b.addEventListener('click', () => void this.wear(c.tab, c.id));
        wrap.appendChild(b);
      }
      box.appendChild(wrap);
    }
    this.markWorn();
  }

  /** Put an outfit, hat or held item on Arianna, whatever it costs in stars (the game's own wearLook). */
  async wear(tab: Choice['tab'], id: string) {
    this.look = { ...this.look, [tab]: id };
    const L = this.cur;
    if (L && L.char.id === 'arianna') await wearLook(L.actor, this.look);
    this.markWorn();
  }

  private markWorn() {
    for (const b of document.querySelectorAll<HTMLButtonElement>('#outfits .opt')) {
      const tab = b.dataset.tab as Choice['tab'];
      b.setAttribute('aria-pressed', String(this.look[tab] === b.dataset.id));
    }
  }

  // ------------------------------------------------------------------ test hooks
  hooks() {
    const self = this;
    const project = (v: THREE.Vector3) => {
      const q = v.clone().project(self.camera);
      const c = self.renderer.domElement;
      return { x: (q.x * 0.5 + 0.5) * c.clientWidth, y: (-q.y * 0.5 + 0.5) * c.clientHeight, z: q.z };
    };
    const bonesOf = (a: Actor) => {
      const out: Record<string, [number, number, number]> = {};
      a.object.updateMatrixWorld(true);
      a.model.traverse((o) => {
        if ((o as THREE.Bone).isBone) {
          const p = o.getWorldPosition(new THREE.Vector3());
          out[o.name] = [p.x, p.y, p.z];
        }
      });
      return out;
    };
    return {
      ids: ROSTER.map((c) => c.id),
      roster: ROSTER,
      select: (id: string) => self.select(id),
      play: (name: string) => { self.stopAll(); self.play(name); },
      state: () => ({
        id: self.cur?.char.id ?? null,
        height: self.cur?.height ?? 0,
        clip: self.row?.name ?? null,
        kind: self.row?.kind ?? null,
        t: self.t,
        length: self.row?.length ?? 0,
        loop: self.loopOn,
        effectiveLoop: self.effectiveLoop(),
        half: self.half,
        paused: self.paused,
        all: self.all ? { ...self.all } : null,
                view: { ...self.view },
        current: self.cur?.actor.current ?? null,
        fit: { R: self.fit.R, center: self.fit.center.toArray() },
        stool: !!self.stool,
        props: self.props.filter((p) => p.name !== 'stool').map((p) => p.name),
        pair: self.pairClip,
        partnerShown: self.partnerShown,
        partnerVisible: !!(self.cur?.partner && self.cur.partner.object.parent && self.cur.partner.object.visible),
        shown: self.rig.children.map((c) => c.userData.charId as string),
        follow: self.follow.toArray(),
      }),
      rows: () => (self.cur?.rows ?? []).map((r) => ({ kind: r.kind, name: r.name, source: r.source, length: r.length, loop: r.loop, hold: r.hold, section: r.section, skipAll: !!r.skipAll, here: r.here })),
      openGroups: () => self.openGroups(),
      setPartnerShown: (on: boolean) => self.setPartnerShown(on),
      manual: (on: boolean) => { self.manual = on; },
      step: (dt: number, render = true) => { self.advance(dt); if (render) self.draw(); else self.updateCamera(); },
      draw: () => self.draw(),
      setLoop: (on: boolean) => self.setLoop(on),
      bones: () => (self.cur ? bonesOf(self.cur.actor) : {}),
      partnerBones: () => (self.cur?.partner ? bonesOf(self.cur.partner) : {}),
      rootAt: () => {
        const a = self.cur?.actor;
        if (!a) return null;
        const hips = a.model.getObjectByName('hips') ?? a.model.getObjectByName('body') ?? a.object;
        return project(hips.getWorldPosition(new THREE.Vector3()));
      },
      /** The character's box on screen (css px inside the canvas) and the canvas size. */
      screenBox: () => {
        const a = self.cur?.actor;
        const c = self.renderer.domElement;
        if (!a) return null;
        a.object.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(a.object, true);
        const pts: THREE.Vector3[] = [];
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
        const sp = pts.map(project);
        return {
          x0: Math.min(...sp.map((p) => p.x)), x1: Math.max(...sp.map((p) => p.x)),
          y0: Math.min(...sp.map((p) => p.y)), y1: Math.max(...sp.map((p) => p.y)),
          w: c.clientWidth, h: c.clientHeight, world: { min: box.min.toArray(), max: box.max.toArray() },
        };
      },
      memory: () => ({ ...self.renderer.info.memory }),
      worn: () => {
        const a = self.cur?.actor;
        if (!a || self.cur?.char.id !== 'arianna') return null;
        const found: Record<string, unknown> = {};
        a.model.traverse((o) => {
          if (!o.name.startsWith('look_')) return;
          const box = new THREE.Box3().setFromObject(o);
          const sp = [box.min, box.max].map((v) => project(v));
          let visible = o.visible;
          for (let p = o.parent; p; p = p.parent) visible &&= p.visible;
          found[o.name] = {
            visible, meshes: (() => { let n = 0; o.traverse((m) => { if ((m as THREE.Mesh).isMesh) n++; }); return n; })(),
            world: o.getWorldPosition(new THREE.Vector3()).toArray(),
            box: { x0: Math.min(sp[0].x, sp[1].x), x1: Math.max(sp[0].x, sp[1].x), y0: Math.min(sp[0].y, sp[1].y), y1: Math.max(sp[0].y, sp[1].y) },
          };
        });
        const head = (a.model.getObjectByName('socket_head') ?? a.model.getObjectByName('head'))!.getWorldPosition(new THREE.Vector3());   // the head socket: where a hat is hung
        let hash = 0;
        a.model.traverse((o) => {
          const m = o as THREE.Mesh;
          const c = m.isMesh ? m.geometry.getAttribute('color') : null;
          if (c) for (let i = 0; i < c.count; i += 97) hash = (hash * 31 + Math.round(c.getX(i) * 255) * 3 + Math.round(c.getY(i) * 255) * 7 + Math.round(c.getZ(i) * 255)) | 0;
        });
        return { look: lookOf(a), shown: shownOf(a), found, head: head.toArray(), colourHash: hash, canvas: { w: self.renderer.domElement.clientWidth, h: self.renderer.domElement.clientHeight } };
      },
      wear: (tab: Choice['tab'], id: string) => self.wear(tab, id),
      choices: () => self.choices.map((c) => ({ ...c })),
      usage: (name: string) => USAGE[name] ?? null,
      messages: () => ({ msg: $('msg').textContent, hidden: $('msg').hidden }),
    };
  }
}

const viewer = new Viewer();
(window as unknown as { __viewer: unknown }).__viewer = viewer.hooks();
(window as unknown as { __viewerReady: boolean }).__viewerReady = true;
// start on Arianna, the person the game is about
const first = new URLSearchParams(location.search).get('id') ?? 'arianna';
void viewer.select(ROSTER.some((c) => c.id === first) ? first : 'arianna');
