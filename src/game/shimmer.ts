// The shimmer: a small, calm loot sparkle on things she can do something with (docs/INTERACTION.md).
// "Think like a dead mob in World of Warcraft that has loot. Once you loot, the shimmer goes away." (the father)
//
// One Shimmer per scene. Each thing gets a handful of tiny sparkles that drift up round it and twinkle; a
// thing that is done (or looted) fades out. Everything is ONE THREE.Points draw call with a small shader:
// the motion is worked out on the graphics card from a seed per sparkle, the CPU only writes an anchor and a
// fade per thing each frame (cheap on a phone: 30 things = 180 points, no allocation per frame).
//
//   const sh = new Shimmer(scene);
//   sh.set('station:cook', () => cookFocus, { kind: 'normal' });   // a point, or a function read every frame
//   sh.set('quest:bin', binTop, { kind: 'gold', size: 1.3 });      // quest things are gold
//   sh.off('station:cook');                                         // done: fades out over 0.6 s, then frees its slot
//   sh.keep(ids) / sh.update(dt) / sh.describe() / sh.dispose()
//
// A place adopts it the same way: make one in its scene, `set` its things, call `update(dt)` every frame,
// `off` a thing when it is done, `dispose()` on exit. Whether a thing is "done today" is the caller's rule.
import * as THREE from 'three';

export type ShimmerKind = 'normal' | 'gold';

export interface ShimmerOpts {
  /** 'normal' (soft white-gold, things to do) or 'gold' (warm gold, a quest's thing). */
  kind?: ShimmerKind;
  /** Spread multiplier: 1 = about 0.22 m round the point (a station's work area); 0.6 for a small pickup. */
  size?: number;
}

type Anchor = THREE.Vector3 | (() => THREE.Vector3 | null);

interface Slot {
  id: string;
  at: Anchor;
  kind: ShimmerKind;
  size: number;
  /** 0..1, eased toward `want`. */
  fade: number;
  want: number;
  base: number;
}

/** Sparkles per thing and the most things at once (the pool is fixed: one buffer, never resized). */
const PER = 7;
const MAX = 48;
const FADE_S = 0.6;

const VERT = /* glsl */ `
  attribute vec3 anchor;
  attribute vec4 seed;     // x: phase 0..1 (its integer part x PER is the sparkle's index), y: angle 0..1, z: radius 0..1, w: twinkle speed
  attribute vec2 look;     // x: fade 0..1, y: kind (0 normal, 1 gold)
  attribute float spread;
  uniform float time;
  uniform float px;        // point size scale (pixel ratio x viewport height)
  uniform float gain;      // all of it dimmed while Baxter's way shows (one guide, never two)
  varying float vA;
  varying float vGold;
  varying float vHalo;
  void main() {
    float halo = 1.0 - step(1.0, seed.x * ${PER}.0);                      // sparkle 0 is a slow soft glow sitting on the thing
    float k = fract(time * (0.2 + seed.w * 0.1) + seed.x);           // 0..1 rise
    float ang = (seed.y + time * 0.06 * (seed.w - 0.5)) * 6.2832;
    float r = (0.3 + 0.7 * seed.z) * 0.3 * spread * (1.0 - halo);
    float gold = look.y;
    float big = spread * (1.0 + 0.35 * gold);                        // quest things are the bigger gold kind
    vec3 p = anchor + vec3(cos(ang) * r, halo * 0.08 + (1.0 - halo) * (k - 0.3) * 0.5 * spread, sin(ang) * r);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.5 + 0.5 * sin(time * (3.0 + seed.w * 4.0) + seed.y * 40.0);
    float life = sin(3.14159 * k);
    vA = gain * look.x * mix(life * (0.35 + 0.65 * tw), 0.45 + 0.25 * sin(time * 2.2 + seed.y * 9.0), halo);
    vGold = gold;
    vHalo = halo;
    float size = mix(0.15 + 0.08 * seed.z, 0.34, halo) * mix(0.7 + 0.5 * tw, 1.0, halo);
    gl_PointSize = clamp(px * size * big / max(0.1, -mv.z), 2.0, 90.0);
  }
`;
const FRAG = /* glsl */ `
  varying float vA;
  varying float vGold;
  varying float vHalo;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = dot(q, q);
    // a four-point star: a bright core plus two long thin rays; the halo is only a soft round glow
    float core = exp(-d * 8.0) + 0.4 * exp(-d * 2.2);
    float rays = exp(-abs(q.x) * 9.0) * exp(-abs(q.y) * 1.3) + exp(-abs(q.y) * 9.0) * exp(-abs(q.x) * 1.3);
    float s = clamp(core + rays * 0.9, 0.0, 1.0);
    float glow = exp(-d * 3.2);
    float shape = mix(s, glow, vHalo);
    float a = shape * vA * mix(1.9, 0.8, vHalo);
    if (a < 0.02) discard;
    // warm amber at the edge, white-gold in the middle: it reads on the cream floor as well as on the dark rug
    vec3 edge = mix(vec3(1.0, 0.62, 0.08), vec3(1.0, 0.5, 0.02), vGold);
    vec3 mid = mix(vec3(1.0, 0.96, 0.74), vec3(1.0, 0.88, 0.4), vGold);
    vec3 c = mix(edge, mid, mix(smoothstep(0.5, 1.0, shape), 0.0, vHalo));
    gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
  }
`;

export class Shimmer {
  readonly points: THREE.Points;
  private slots: (Slot | null)[] = new Array(MAX).fill(null);
  private byId = new Map<string, number>();
  private anchor: THREE.BufferAttribute;
  private look: THREE.BufferAttribute;
  private spread: THREE.BufferAttribute;
  private mat: THREE.ShaderMaterial;
  private time = 0;
  private v = new THREE.Vector3();

  constructor(scene: THREE.Object3D) {
    const n = PER * MAX;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);   // unused by the shader (anchor carries the place); keeps three.js happy
    const seed = new Float32Array(n * 4);
    let s = 1234567;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const j = i % PER;
      seed.set([(j + rnd() * 0.6) / PER, rnd(), rnd(), rnd()], i * 4);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    this.anchor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.look = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    this.spread = new THREE.BufferAttribute(new Float32Array(n).fill(1), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('anchor', this.anchor);
    g.setAttribute('look', this.look);
    g.setAttribute('spread', this.spread);
    // the sparkles are everywhere in the house: never culled by the (zero-size) position box
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.NormalBlending, uniforms: { time: { value: 0 }, px: { value: 800 }, gain: { value: 1 } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.name = 'shimmer';
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.userData.noOcclude = true;
    scene.add(this.points);
  }

  /** Shimmer on a thing (or change its look). Re-setting an id that is fading out brings it back. */
  set(id: string, at: Anchor, opts: ShimmerOpts = {}) {
    let i = this.byId.get(id);
    if (i === undefined) {
      i = this.slots.findIndex((x) => x === null);
      if (i < 0) return false;   // the pool is full: the thing simply has no sparkle
      this.byId.set(id, i);
      this.slots[i] = { id, at, kind: opts.kind ?? 'normal', size: opts.size ?? 1, fade: 0, want: 1, base: i * PER };
      return true;
    }
    const sl = this.slots[i]!;
    sl.at = at;
    sl.kind = opts.kind ?? sl.kind;
    sl.size = opts.size ?? sl.size;
    sl.want = 1;
    return true;
  }

  /** Done or looted: the thing's sparkle fades out (then its slot is free). */
  off(id: string) {
    const i = this.byId.get(id);
    if (i !== undefined) this.slots[i]!.want = 0;
  }

  /** Off for every id not in `ids` whose id starts with `prefix` (a caller that recomputes its set each frame). */
  keep(prefix: string, ids: Set<string>) {
    for (const sl of this.slots) if (sl && sl.id.startsWith(prefix) && !ids.has(sl.id)) sl.want = 0;
  }

  private gain = 1;
  private gainWant = 1;
  /**
   * Dim every sparkle to `k` (0..1), eased over a moment: while Baxter's way shows on the floor the ordinary
   * sparkles go down to about 15% so nothing else invites her somewhere else (docs/INTERACTION.md "One guide").
   */
  dim(k: number) {
    this.gainWant = Math.max(0, Math.min(1, k));
  }

  /** The dimming now (tests). */
  get level() {
    return Math.round(this.gain * 100) / 100;
  }

  /** Is the thing shimmering (or fading in)? */
  on(id: string) {
    const i = this.byId.get(id);
    return i !== undefined && this.slots[i]!.want > 0;
  }

  /** Every frame. `px`: device pixels of the canvas height (sparkle size follows the screen). */
  update(dt: number, px?: number) {
    this.time += dt;
    this.mat.uniforms.time.value = this.time;
    this.gain += (this.gainWant - this.gain) * Math.min(1, dt * 4);
    if (Math.abs(this.gain - this.gainWant) < 0.01) this.gain = this.gainWant;
    this.mat.uniforms.gain.value = this.gain;
    if (px) this.mat.uniforms.px.value = px;
    const A = this.anchor.array as Float32Array, L = this.look.array as Float32Array, S = this.spread.array as Float32Array;
    for (let i = 0; i < MAX; i++) {
      const sl = this.slots[i];
      if (!sl) continue;
      sl.fade += (sl.want - sl.fade) * Math.min(1, dt / (FADE_S / 3));
      if (Math.abs(sl.want - sl.fade) < 0.01) sl.fade = sl.want;
      const p = typeof sl.at === 'function' ? sl.at() : sl.at;
      const vis = p ? sl.fade : 0;
      if (p) this.v.copy(p);
      for (let j = 0; j < PER; j++) {
        const k = sl.base + j;
        if (p) A.set([this.v.x, this.v.y, this.v.z], k * 3);
        L[k * 2] = vis;
        L[k * 2 + 1] = sl.kind === 'gold' ? 1 : 0;
        S[k] = sl.size;
      }
      if (sl.want === 0 && sl.fade === 0) {
        this.slots[i] = null;
        this.byId.delete(sl.id);
      }
    }
    this.anchor.needsUpdate = this.look.needsUpdate = this.spread.needsUpdate = true;
  }

  /** For the tests: every thing with its kind and fade. */
  describe() {
    return this.slots.filter((s): s is Slot => !!s).map((s) => {
      const p = typeof s.at === 'function' ? s.at() : s.at;
      return { id: s.id, kind: s.kind, on: s.want > 0, fade: Math.round(s.fade * 100) / 100, at: p ? { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) } : null };
    });
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}
