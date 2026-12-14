// The town Christmas tree in the park and the little "Lights" game (docs/places/town.md, "Christmas").
// The tree itself is part of the town model (blender/town/block_ne.py: the plaza at (12.5, -17), 7.5 m, five
// tiers; in the grey-box town its own smaller one), so everything here is an overlay made of simple
// three.js shapes in the style of park-toys.ts: five big bulbs on the side that faces the camera and a spiral
// of small lights that twinkle once the tree is lit.
// The game: "Lights" appears near the tree; the five bulbs pulse one at a time, a tap on a bulb switches it
// on with a chime and a pop; when all five are on the whole tree twinkles, the friends clap, +1 star (once a
// game day) and the tree stays lit for the rest of that day's visits (the day is kept in the town's save
// slice by the scene: `isLit` / `onLit`). Nothing can be failed; "Done", walking away and "Car" end it.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { starTexture } from '../../game/fx';
import type { P2 } from '../../game/collision';
import type { Toy, ToyCtx } from './park-toys';

export interface TreeSpec {
  x: number;
  z: number;
  /** Radius of the lowest tier, the height the lights start at, the height they span, the top of the tree. */
  R0: number;
  y0: number;
  span: number;
  top: number;
  /** The collider (m): she stands just outside it. */
  collider: number;
  bulbR: number;
}

/** blender/town/block_ne.py: xmas_tree(7.5) on the plaza. */
export const REAL_TREE: TreeSpec = { x: 12.5, z: -17, R0: 2.3, y0: 0.9, span: 5.9, top: 7.5, collider: 2.6, bulbR: 0.34 };
/** greybox.ts christmasTree(): at the north-east corner of the green. */
export function greyTree(area: [number, number, number, number]): TreeSpec {
  return { x: area[2] - 4, z: area[3] - 7.5, R0: 1.8, y0: 1.0, span: 4.6, top: 5.8, collider: 1.4, bulbR: 0.28 };
}

/**
 * The five big bulbs, low on the front of the tree so she, the bulbs and their room fit the play rect at once
 * (a zig-zag up the lower tiers): f = how far up the lights' span, u = sideways as a share of the lowest tier's
 * radius (+ east). Each one sits on the tree's surface at that height, facing the camera.
 */
const BULBS = [
  { f: 0.076, u: -0.46, color: 0xff4d5e },
  { f: 0.144, u: 0.43, color: 0xffc83d },
  { f: 0.263, u: -0.26, color: 0x4db8ff },
  { f: 0.33, u: 0.24, color: 0x5bd66a },
  { f: 0.44, u: 0, color: 0xff7ad9 },
];
const TWINKLE_COLORS = [0xff4d5e, 0xffe27a, 0x4db8ff, 0x7be08a, 0xff9be8].map((c) => new THREE.Color(c));
const TWINKLES = 84;
/** A tap this close (column px) to a bulb's middle lights it; the box shown to the tests is twice that. */
export const BULB_HIT = 34;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface TreeOpts {
  /** Is the tree lit for today (kept in the save)? */
  isLit(): boolean;
  /** She just lit it: save the day; true when this is the first time today (a star is due). */
  onLit(): boolean;
}

export class TreeLights {
  readonly group = new THREE.Group();
  readonly stand: { x: number; z: number; yaw: number };
  /** She must stand within this (m) of `stand` to be offered the game. */
  readonly reach = 2.4;
  /** The bulbs showing (the game is on, or the tree is lit). */
  shown = false;
  private bulbs: { g: THREE.Group; glass: THREE.Mesh; mat: THREE.MeshStandardMaterial; glow: THREE.Sprite; color: THREE.Color; pos: THREE.Vector3; on: boolean; pop: number; appear: number }[] = [];
  private twinkles: THREE.InstancedMesh;
  private topGlow: THREE.Sprite;
  private glowTex: THREE.Texture;
  private time = 0;
  private lastLit = false;
  private bits: { dispose(): void }[] = [];
  /** The star for today was given in this visit (tests). */
  starGiven = false;

  constructor(private scene: THREE.Scene, readonly spec: TreeSpec, private opts: TreeOpts) {
    this.stand = { x: spec.x, z: spec.z + spec.collider + 0.4, yaw: Math.PI };
    this.glowTex = starTexture();
    this.bits.push(this.glowTex);
    const R = (y: number) => this.surface(y);
    const glassGeo = new THREE.SphereGeometry(spec.bulbR, 24, 16);
    const capGeo = new THREE.CylinderGeometry(spec.bulbR * 0.3, spec.bulbR * 0.36, spec.bulbR * 0.34, 14);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.3, metalness: 0.5 });
    this.bits.push(glassGeo, capGeo, capMat);
    BULBS.forEach((b) => {
      const y = spec.y0 + b.f * spec.span, x = b.u * spec.R0;
      const depth = Math.sqrt(Math.max(0.05, R(y) ** 2 - x * x)) + spec.bulbR * 0.3;
      const pos = V(spec.x + x, y, spec.z + depth);
      const color = new THREE.Color(b.color);
      const mat = new THREE.MeshStandardMaterial({ color: 0xd9d4e6, roughness: 0.15, metalness: 0.1, emissive: color, emissiveIntensity: 0, transparent: true, opacity: 0.95 });
      const glass = new THREE.Mesh(glassGeo, mat);
      glass.scale.set(0.92, 1.08, 0.92);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = spec.bulbR * 1.05;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      glow.scale.setScalar(spec.bulbR * 5);
      glow.renderOrder = 5;
      const g = new THREE.Group();
      g.add(glass, cap, glow);
      g.position.copy(pos);
      this.group.add(g);
      this.bits.push(mat, glow.material);
      this.bulbs.push({ g, glass, mat, glow, color, pos, on: false, pop: 0, appear: 1 });
    });
    // the spiral of small lights
    const tw = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), TWINKLES);
    const m = new THREE.Matrix4();
    for (let i = 0; i < TWINKLES; i++) {
      const t = 0.03 + (0.9 * i) / TWINKLES, y = spec.y0 + t * spec.span - 0.1;
      const a = t * 6.1 * Math.PI * 2 + (i % 2 ? 0.25 : 0);
      const r = R(y) + 0.1;
      m.makeTranslation(spec.x + Math.sin(a) * r, y, spec.z + Math.cos(a) * r);
      tw.setMatrixAt(i, m);
      tw.setColorAt(i, TWINKLE_COLORS[i % TWINKLE_COLORS.length]);
    }
    tw.frustumCulled = false;
    tw.visible = false;
    this.twinkles = tw;
    this.bits.push(tw.geometry, tw.material);
    // a warm glow round the star on top
    this.topGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffe27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.topGlow.position.set(spec.x, spec.top + 0.55, spec.z);
    this.topGlow.scale.setScalar(3.2);
    this.topGlow.renderOrder = 5;
    this.bits.push(this.topGlow.material);
    this.group.add(tw, this.topGlow);
    this.group.visible = false;
    scene.add(this.group);
    this.sync(true);
  }

  /** The tree's surface radius at a height (the model's own baubles sit there). */
  surface(y: number) {
    const s = this.spec;
    return Math.max(0.3, s.R0 * (1 - (0.85 * (y - s.y0)) / s.span) + 0.03);
  }

  get lit() {
    return this.opts.isLit();
  }

  get count() {
    return this.bulbs.filter((b) => b.on).length;
  }

  get total() {
    return this.bulbs.length;
  }

  bulbPos(i: number) {
    return this.bulbs[i].pos.clone();
  }

  bulbOn(i: number) {
    return this.bulbs[i].on;
  }

  /** The bulb that pulses now (the lowest one that is off), or -1. */
  get pulsing() {
    return this.bulbs.findIndex((b) => !b.on);
  }

  /** The game starts: the bulbs pop in, all off. */
  begin() {
    this.shown = true;
    this.bulbs.forEach((b) => { b.on = this.lit; b.pop = 0; b.appear = this.lit ? 1 : 0; });
    this.group.visible = true;
  }

  /** The game ended early (Done, walked away, the car): unlit bulbs go away again. */
  abandon() {
    if (this.lit) return;
    this.shown = false;
    for (const b of this.bulbs) b.on = false;
    this.group.visible = false;
  }

  /** Switch one bulb on (colour, pop, chime). */
  light(i: number) {
    const b = this.bulbs[i];
    if (!b || b.on) return false;
    b.on = true;
    b.pop = 1;
    audio.note(Math.min(7, i + (i > 2 ? 1 : 0) + 1));
    audio.tone({ freq: 1760 + i * 180, dur: 0.12, vol: 0.06, type: 'triangle', when: 0.05 });
    return true;
  }

  /** All five are on: the tree is lit for the day. */
  setLit() {
    this.starGiven = this.opts.onLit();
    this.lastLit = true;
    this.sync(true);
    return this.starGiven;
  }

  /** Show / hide to match the save (the day may have changed). */
  private sync(force = false) {
    const lit = this.opts.isLit();
    if (lit === this.lastLit && !force) return;
    this.lastLit = lit;
    if (lit) {
      this.group.visible = true;
      for (const b of this.bulbs) b.on = true;
    } else if (!this.shown) this.group.visible = false;
  }

  update(dt: number) {
    this.time += dt;
    this.sync();
    const lit = this.lastLit;
    if (!this.group.visible) return;
    const t = this.time;
    const cur = this.pulsing;
    this.bulbs.forEach((b, i) => {
      b.pop = Math.max(0, b.pop - dt * 2.2);
      b.appear = Math.min(1, b.appear + dt * 3);
      const pulse = !lit && !b.on && i === cur;
      const k = pulse ? 0.5 + 0.5 * Math.sin(t * 5.5) : 0;
      const tw = lit ? 0.85 + 0.15 * Math.sin(t * 3.1 + i * 1.9) : 1;
      b.mat.emissiveIntensity = b.on ? 1.3 * tw : pulse ? 0.25 + 0.55 * k : 0;
      b.mat.color.copy(b.on ? b.color : new THREE.Color(0xd9d4e6).lerp(b.color, pulse ? 0.25 + 0.4 * k : 0));
      const gm = b.glow.material as THREE.SpriteMaterial;
      gm.opacity = b.on ? 0.85 * tw : pulse ? 0.25 + 0.45 * k : 0;
      b.glow.scale.setScalar(this.spec.bulbR * (b.on ? 5 + 2.5 * b.pop : pulse ? 4.2 + 1.6 * k : 3));
      b.g.scale.setScalar((1 + (pulse ? 0.18 * k : 0) + 0.35 * b.pop * b.pop) * (0.001 + 0.999 * (1 - Math.pow(1 - b.appear, 3))));
    });
    this.twinkles.visible = lit;
    if (lit) {
      const col = new THREE.Color();
      for (let i = 0; i < TWINKLES; i++) {
        col.copy(TWINKLE_COLORS[i % TWINKLE_COLORS.length]).multiplyScalar(0.35 + 0.65 * Math.max(0, Math.sin(t * 3.2 + i * 2.3)));
        this.twinkles.setColorAt(i, col);
      }
      if (this.twinkles.instanceColor) this.twinkles.instanceColor.needsUpdate = true;
    }
    (this.topGlow.material as THREE.SpriteMaterial).opacity = lit ? 0.55 + 0.2 * Math.sin(t * 2.4) : 0;
  }

  dispose() {
    this.scene.remove(this.group);
    for (const b of this.bits) b.dispose();
  }
}

// ------------------------------------------------------------------ the game
const CELEBRATE = 3.4;

export class Lights implements Toy {
  readonly id = 'lights' as const;
  readonly swipes = false;
  readonly ownsDog = false;
  readonly leave = 3.2;
  /** The camera may zoom out until she is only this share of her usual least height (the tree is big). */
  readonly herScale = 0.7;
  finished = false;
  private t = 0;
  private ready = false;
  private ended = false;
  private done = 0;
  private celebrating = -1;
  private taps = 0;
  private tree: TreeLights;

  constructor(private c: ToyCtx) {
    this.tree = c.park.d.tree!;
  }

  start() {
    const c = this.c, s = this.tree.stand;
    this.tree.begin();
    c.streak(this.tree.count, '\u{1F4A1}');
    c.player.scripted = true;
    const her = c.her;
    const go = Math.hypot(her.object.position.x - s.x, her.object.position.z - s.z) > 0.08
      ? Promise.race([her.moveTo(s.x, s.z, Math.max(1.3, c.player.walkSpeed * 1.2), c.world), new Promise((r) => setTimeout(r, 4000))])
      : Promise.resolve();
    void go.then(() => {
      if (this.ended) return;
      her.stop();
      c.player.scripted = false;
      this.ready = true;
      audio.pop(1.2, 0.18);
    });
  }

  update(dt: number) {
    this.t += dt;
    const her = this.c.her;
    if (this.ready && !her.moving) her.turnTo(this.tree.stand.yaw, dt, 10);
    if (this.celebrating >= 0) {
      this.celebrating += dt;
      if (this.celebrating > CELEBRATE) this.finished = true;
    }
  }

  swipe(_dx: number, _dy: number, _power: number) {}

  /** The screen box of bulb i (column px), centre and a box twice BULB_HIT wide. */
  private screen(i: number) {
    const p = this.c.project(this.tree.bulbPos(i));
    return p ? { x: p.x, y: p.y } : null;
  }

  tap(x: number, y: number) {
    const c = this.c;
    c.progress();
    if (!this.ready || this.celebrating >= 0) return;
    this.taps++;
    let best = -1, bd = Infinity;
    for (let i = 0; i < this.tree.total; i++) {
      if (this.tree.bulbOn(i)) continue;
      const p = this.screen(i);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0 || bd > BULB_HIT * 1.5) return;
    this.lightBulb(best);
  }

  /** Switch bulb i on (a tap, or a test). */
  lightBulb(i: number) {
    const c = this.c;
    if (!this.tree.light(i)) return false;
    this.done = this.tree.count;
    const at = this.tree.bulbPos(i);
    c.fx.burst(at, [0xff4d5e, 0xffc83d, 0x4db8ff, 0x5bd66a, 0xff7ad9][i % 5], 18);
    c.streak(this.done, '\u{1F4A1}');
    c.progress();
    if (this.done >= this.tree.total) this.celebrate();
    return true;
  }

  private celebrate() {
    const c = this.c;
    const star = this.tree.setLit();
    this.celebrating = 0;
    audio.jingle();
    const sp = this.tree.spec;
    for (let k = 0; k < 6; k++) c.fx.burst(V(sp.x + Math.sin(k * 1.1) * 1.4, sp.y0 + (sp.span * (k + 1)) / 7, sp.z + Math.cos(k * 1.1) * 1.4), [0xff4d5e, 0xffe27a, 0x4db8ff, 0x7be08a, 0xff9be8, 0xffffff][k], 16);
    c.fx.confettiAt(V(sp.x, sp.top, sp.z), 90);
    c.park.celebrate(CELEBRATE);
    if (star) c.park.starPop();
  }

  end() {
    this.ended = true;
    this.c.player.scripted = false;
    if (this.done < this.tree.total) this.tree.abandon();
  }

  anchor(): P2 {
    return this.tree.stand;
  }

  /** The bulbs (and room round them) stay in the play rect; her feet are added by the park. */
  focus() {
    const out: THREE.Vector3[] = [];
    const r = this.tree.spec.bulbR + 0.25;
    for (let i = 0; i < this.tree.total; i++) {
      const p = this.tree.bulbPos(i);
      out.push(V(p.x - r, p.y - r, p.z), V(p.x + r, p.y + r, p.z));
    }
    return out;
  }

  hint(): { kind: 'tap' | 'swipe'; x: number; y: number } | null {
    if (!this.ready || this.celebrating >= 0) return null;
    const i = this.tree.pulsing;
    const p = i >= 0 ? this.screen(i) : null;
    return p ? { kind: 'tap', x: p.x, y: p.y } : null;
  }

  state() {
    const bulbs = [];
    for (let i = 0; i < this.tree.total; i++) {
      const p = this.screen(i);
      bulbs.push({ i, on: this.tree.bulbOn(i), pulsing: i === this.tree.pulsing, x: p ? p.x - BULB_HIT : 0, y: p ? p.y - BULB_HIT : 0, w: BULB_HIT * 2, h: BULB_HIT * 2, cx: p?.x ?? 0, cy: p?.y ?? 0 });
    }
    return { ready: this.ready, lit: this.tree.count, total: this.tree.total, bulbs, celebrating: this.celebrating >= 0, star: this.tree.starGiven, taps: this.taps };
  }
}
