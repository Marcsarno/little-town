// Baxter the guide (docs/QUESTS.md "Baxter the guide", docs/INTERACTION.md): the quest compass. Following him is
// always optional (the father, Dec 16): he leads only when she asks (tap him: "Show me!", or tap the quest strip),
// and for a few steps after a reward; the rest of the time he is just her dog and comes along wherever she goes.
//
// While he leads he trots ahead of her along the walkable path (about 2 m in front), stops, looks back and wags
// (faster the closer she is to the target), leaves a short trail of soft glowing paw prints that fade behind her,
// and at the target sits beside it. If she goes her own way instead he simply stops leading and comes along (no
// running back, no barking at her). A quest that uses Baxter himself (he is guilty or hiding, he has the belt, a
// station needs him) holds him: then the paw prints alone carry the way, when she asked.
//
// The API, for the home now and for a place later (a place makes one with its own world and dog):
//   const g = new BaxterGuide({ scene, world, baxter, player, stage, camera });
//   g.setTarget({ x, z, name } | null)   every frame: where the way goes (null: nothing to lead to, he just follows)
//   g.setDoor({ x, z, icon } | null)     the way goes out of the house: he sits by that door with a little picture
//   g.hold(true | false)                 a quest is using Baxter himself: no leading (the paw prints still show the way)
//   g.show(t?)                           she asked ("Show me!"): he leads to the target (or to t when nothing else is on)
//   g.whistle()                          the quest strip: a whistle, then show()
//   g.come()                             she tapped him: he stops whatever he does and comes to her side
//   await g.sniff()                      after a reward card: sniff sniff, a "!" pops over him, then he leads on
//   g.rest({ x, z, yaw })                nothing left today: he flops into his bed with a "Zzz" (she wakes him by coming over)
//   g.update(dt) every frame; g.describe() for tests; g.dispose() on exit
// `assist.on` false (the headless suites, unless ?assist=1) leaves Baxter to his ordinary following.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import type { Stage } from '../../core/stage';
import type { Baxter } from '../baxter';
import type { P2, World } from '../collision';
import type { Player } from '../player';

/** The guide and the tutorial are on (the game); the test hooks switch them off unless the URL asks for them. */
export const assist = { on: true };

export interface GuideTarget { x: number; z: number; name: string }
export interface GuideDoor { x: number; z: number; icon: string }

export interface GuideDeps {
  scene: THREE.Scene;
  world: World;
  baxter: Baxter;
  player: Player;
  stage: Stage;
  camera: () => THREE.Camera;
}

const AHEAD = 2.0;          // m he keeps in front of her along the line
const WAIT_AHEAD = 3.0;     // m: further ahead than this he stops and waits for her
const ARRIVE = 1.9;         // m from the target: he goes and sits beside it (the prints stop; the beacon stays)
const END = 0.95;           // m from the target: she is there, the way ends and the big button takes over
const TROT = 1.7, RUN = 3.2;
const LOST_AFTER = 6;       // s of her not getting closer before he stops leading (she went her own way)
const BRIEF = 3.5;          // s he leads on his own after a reward (a few steps, a look back), then just follows
const BARK_GAP = 8;         // s between his barks (never nagging)

type Mode = 'off' | 'lead' | 'sit' | 'fetch' | 'door' | 'sniff' | 'rest' | 'held';

// ------------------------------------------------------------------ the paw path
// The father (Dec 16): "you have Baxter with paw prints, then you have another sparkle thing, and it's like you
// don't know what line to follow, and then the lines are kind of wigging out and going all over the place." So the
// way is ONE calm line, worked out from the walkable route (from her feet to the thing, through the doors and round
// the furniture), NOT dropped behind Baxter as he runs: evenly spaced paw prints that stay put. It is planned again
// only when she is well off it (OFF_ROUTE) or the thing to go to changes, and then the old line fades out while the
// new one draws itself from her feet outward. The prints she has walked past fade behind her.
const STEP_M = 0.55;        // m between prints
const FIRST_M = 0.7;        // the first print, ahead of her feet
const ROUTE_MAX = 44;       // prints on one line (about 24 m: any way across the house)
const PRINTS = ROUTE_MAX * 2;   // the pool: the line on now and the one fading out
const OFF_ROUTE = 1.5;      // m off the line before it is planned again
const SIDE = 0.06;          // m left and right of the line (paws, not a dotted rule)
const FADE_IN = 0.35, FADE_OUT = 0.45;   // s
const DRAW = 0.035;         // s per metre: a new line draws itself from her feet outward
const MOVED = 0.6;          // m the target may move before the line is planned again

const PAW_VERT = /* glsl */ `
  attribute float alpha;
  varying float vA;
  varying vec2 vUv;
  void main() {
    vA = alpha;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const PAW_FRAG = /* glsl */ `
  uniform sampler2D map;
  varying float vA;
  varying vec2 vUv;
  void main() {
    vec4 t = texture2D(map, vUv);
    float a = t.a * vA;
    if (a < 0.02) discard;
    gl_FragColor = vec4(t.rgb, a);
  }
`;

function pawTexture() {
  const c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 });
  const g = c.getContext('2d')!;
  // a soft warm glow under the print, then a gold paw with a darker amber rim (reads on the wood and on the pink rug)
  const glow = g.createRadialGradient(48, 52, 6, 48, 52, 46);
  glow.addColorStop(0, 'rgba(255, 205, 90, 0.7)');
  glow.addColorStop(1, 'rgba(255, 205, 90, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 96, 96);
  g.fillStyle = '#ffd35c';
  g.strokeStyle = 'rgba(176, 92, 18, 0.95)';
  g.lineWidth = 3;
  const blob = (x: number, y: number, rx: number, ry: number) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); g.stroke(); };
  blob(48, 60, 17, 14);
  blob(28, 38, 7.5, 9); blob(42, 28, 7.5, 10); blob(56, 28, 7.5, 10); blob(70, 38, 7.5, 9);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Print { x: number; z: number; yaw: number; s: number; a: number; want: number; delay: number; line: number }

/** A walkable route: its points from her feet to the thing, their arc lengths and the whole length. */
interface Route { pts: P2[]; at: number[]; len: number; goal: P2; id: number }

/** Point at `s` m along a route, with the heading there. */
function pointAt(r: Route, s: number): { x: number; z: number; yaw: number } {
  const k = Math.max(0, Math.min(r.len, s));
  for (let i = 1; i < r.pts.length; i++) {
    if (k <= r.at[i] || i === r.pts.length - 1) {
      const a = r.pts[i - 1], b = r.pts[i];
      const seg = Math.max(1e-6, r.at[i] - r.at[i - 1]);
      const t = Math.max(0, Math.min(1, (k - r.at[i - 1]) / seg));
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
    }
  }
  const p = r.pts[0];
  return { x: p.x, z: p.z, yaw: 0 };
}

/** The closest point of a route to p, searched between arc lengths lo and hi: its arc length and distance. */
function project(r: Route, p: P2, lo = -Infinity, hi = Infinity) {
  let best = { s: 0, d: Infinity };
  for (let i = 1; i < r.pts.length; i++) {
    if (r.at[i] < lo || r.at[i - 1] > hi) continue;
    const a = r.pts[i - 1], b = r.pts[i];
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    const d = Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
    if (d < best.d) best = { s: r.at[i - 1] + t * Math.sqrt(l2), d };
  }
  return best;
}

class PawPath {
  readonly mesh: THREE.InstancedMesh;
  private prints: Print[] = [];
  private alpha: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private tex = pawTexture();
  private up = new THREE.Vector3(0, 1, 0);
  route: Route | null = null;
  /** How far along the route she is (m), kept from frame to frame so a line that passes near itself never jumps. */
  herS = 0;
  /** Times the line was planned (tests: a calm line is planned once, not every frame). */
  plans = 0;
  private lines = 0;

  constructor(scene: THREE.Object3D, private world: World) {
    const geo = new THREE.PlaneGeometry(0.32, 0.32).rotateX(-Math.PI / 2);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(PRINTS), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('alpha', this.alpha);
    const mat = new THREE.ShaderMaterial({ vertexShader: PAW_VERT, fragmentShader: PAW_FRAG, uniforms: { map: { value: this.tex } }, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, PRINTS);
    this.mesh.name = 'paw_prints';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noOcclude = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** The walkable way from `from` to `to` (through the doors, round the furniture). */
  private plan(from: P2, to: P2): Route {
    const w = this.world;
    const way = w.clearLine(from, to) ? [{ x: to.x, z: to.z }] : w.path(from, to);
    const pts: P2[] = [{ x: from.x, z: from.z }];
    for (const q of way.length ? way : [to]) {
      const l = pts[pts.length - 1];
      if (Math.hypot(q.x - l.x, q.z - l.z) > 0.05) pts.push({ x: q.x, z: q.z });
    }
    if (pts.length < 2) pts.push({ x: to.x, z: to.z });
    const at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    return { pts, at, len: at[at.length - 1], goal: { x: to.x, z: to.z }, id: ++this.lines };
  }

  /**
   * Every frame while the way shows: keeps the line, plans it again only when she is well off it or the thing moved.
   * `stopAt`: m before the end where the prints stop (Baxter and the beacon carry the last bit).
   */
  show(her: P2, goal: P2, stopAt = 0.35) {
    let r = this.route;
    const moved = r ? Math.hypot(r.goal.x - goal.x, r.goal.z - goal.z) > MOVED : true;
    if (r && !moved) {
      // her place along it: near where she was (a line passing near itself never makes her jump along it)
      const near = project(r, her, this.herS - 2, this.herS + 3);
      const off = near.d <= OFF_ROUTE ? near : project(r, her);
      if (off.d > OFF_ROUTE) r = null;   // well off the line: a new one, from where she is
      else this.herS = off.s;
    }
    if (!r || moved) {
      for (const p of this.prints) p.want = 0;
      r = this.route = this.plan(her, goal);
      this.herS = 0;
      this.plans++;
      let side = 1;
      for (let s = FIRST_M, n = 0; s < r.len - 0.15 && n < ROUTE_MAX; s += STEP_M, n++) {
        const p = pointAt(r, s);
        side = -side;
        this.prints.push({ x: p.x + Math.cos(p.yaw) * SIDE * side, z: p.z - Math.sin(p.yaw) * SIDE * side, yaw: p.yaw, s, a: 0, want: 1, delay: s * DRAW, line: r.id });
      }
    }
    // passed prints fade behind her; the last bit before the thing is left to Baxter and the beacon
    for (const p of this.prints) {
      if (p.line !== r.id) continue;
      p.want = p.s < this.herS + 0.3 || p.s > r.len - stopAt ? 0 : 1;
    }
  }

  /** The way is not showing: every print fades out (the route is forgotten). */
  hide() {
    for (const p of this.prints) p.want = 0;
    this.route = null;
    this.herS = 0;
  }

  /** A point `m` metres ahead of her along the line (the tutorial's thumb hint), or null. */
  ahead(m: number) {
    return this.route ? pointAt(this.route, this.herS + m) : null;
  }

  update(dt: number) {
    const A = this.alpha.array as Float32Array;
    let n = 0;
    for (const p of this.prints) {
      if (p.want > p.a) {
        if (p.delay > 0) { p.delay -= dt; continue; }
        p.a = Math.min(p.want, p.a + dt / FADE_IN);
      } else if (p.want < p.a) p.a = Math.max(p.want, p.a - dt / FADE_OUT);
    }
    this.prints = this.prints.filter((p) => p.a > 0.001 || p.want > 0);
    if (this.prints.length > PRINTS) this.prints.splice(0, this.prints.length - PRINTS);
    for (const p of this.prints) {
      if (p.a <= 0.001) continue;
      this.q.setFromAxisAngle(this.up, p.yaw + Math.PI);
      this.m.compose(new THREE.Vector3(p.x, 0.035, p.z), this.q, new THREE.Vector3(1, 1, 1));
      this.mesh.setMatrixAt(n, this.m);
      A[n] = p.a * 0.95;
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }

  /** Prints showing now (tests). */
  count() {
    return this.prints.filter((p) => p.a > 0.05 && p.want > 0).length;
  }

  /** Where the showing prints are (tests: an even, calm line). */
  where() {
    return this.prints.filter((p) => p.a > 0.05 && p.want > 0).map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), s: +p.s.toFixed(2) }));
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.tex.dispose();
  }
}

// ------------------------------------------------------------------ the beacon
// One clear mark on the thing the way goes to, seen from across the room: a tall soft column of light and a ring
// on the floor that bounces gently. It shows only while the way shows (never with any other pointer).
const BEACON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const BEACON_FRAG = /* glsl */ `
  uniform float fade;
  uniform float time;
  varying vec2 vUv;
  void main() {
    float up = vUv.y;
    float a = pow(1.0 - up, 1.6) * (0.55 + 0.12 * sin(time * 3.0 - up * 8.0));
    // soft at the sides of the column as seen from any way (uv.x goes round it)
    a *= 0.75 + 0.25 * sin(vUv.x * 6.2832 * 3.0 + time * 1.5);
    gl_FragColor = vec4(1.0, 0.86, 0.42, a * fade);
  }
`;

class Beacon {
  readonly group = new THREE.Group();
  private col: THREE.Mesh;
  private ring: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private ringMat: THREE.MeshBasicMaterial;
  private fade = 0;
  private want = 0;
  private t = 0;

  constructor(scene: THREE.Object3D) {
    this.mat = new THREE.ShaderMaterial({ vertexShader: BEACON_VERT, fragmentShader: BEACON_FRAG, uniforms: { fade: { value: 0 }, time: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
    this.col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 2.6, 24, 1, true).translate(0, 1.3, 0), this.mat);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffd35c, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.48, 40).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.position.y = 0.04;
    for (const m of [this.col, this.ring]) { m.userData.noOcclude = true; m.renderOrder = 4; }
    this.group.add(this.col, this.ring);
    this.group.name = 'guide_beacon';
    this.group.visible = false;
    scene.add(this.group);
  }

  set(at: P2 | null) {
    this.want = at ? 1 : 0;
    if (at) this.group.position.set(at.x, 0, at.z);
  }

  get on() {
    return this.group.visible && this.fade > 0.05;
  }

  update(dt: number) {
    this.t += dt;
    this.fade += (this.want - this.fade) * Math.min(1, dt * 4);
    if (Math.abs(this.want - this.fade) < 0.01) this.fade = this.want;
    this.group.visible = this.fade > 0.01;
    if (!this.group.visible) return;
    this.mat.uniforms.fade.value = this.fade;
    this.mat.uniforms.time.value = this.t;
    const b = Math.abs(Math.sin(this.t * 2.6));
    this.ring.position.y = 0.04 + b * 0.12;
    this.ring.scale.setScalar(1 + 0.12 * Math.sin(this.t * 2.6));
    this.ringMat.opacity = 0.85 * this.fade;
  }

  dispose() {
    this.group.removeFromParent();
    this.col.geometry.dispose();
    this.ring.geometry.dispose();
    this.mat.dispose();
    this.ringMat.dispose();
  }
}

// ------------------------------------------------------------------ Baxter the guide
export class BaxterGuide {
  readonly prints: PawPath;
  private beacon: Beacon;
  /** The way is on the floor now (one line, one beacon): everything else that points dims or hides. */
  private pathOn = false;
  /** She reached the thing the way went to (told once per way: the home pulses the big button). */
  onArrive: ((name: string) => void) | null = null;
  /**
   * The home's word on whether the big button now offers the thing the way goes to (a giver's "Talk" shows from
   * further away than a station's button): then she is there, even before END.
   */
  reached: ((name: string) => boolean) | null = null;
  private arrivedName = '';
  private mode: Mode = 'off';
  private target: GuideTarget | null = null;
  private door: GuideDoor | null = null;
  private held = false;
  private bed: { x: number; z: number; yaw: number } | null = null;
  private badge: HTMLDivElement;
  private badgeText = '';
  private path: P2[] = [];
  private pathT = 0;
  private herPath: P2[] = [];
  private herPathT = 0;
  private lost = 0;
  private bestDist = Infinity;
  private barkT = 0;
  private hopped = false;
  private fetchPts: P2[] = [];
  private t = 0;
  /** Set while sniff() runs. */
  private sniffing = false;
  /** Was Baxter told to follow by us (so we give him back exactly once). */
  private driving = false;
  /** Leading only when asked: 'show' (she asked), 'brief' (a few steps after a reward), 'no' (he is her dog). */
  private asked: 'no' | 'brief' | 'show' = 'no';
  private askT = 0;
  private askName = '';
  /** A place to lead to when no quest gives one (a sparkling station, from the help card). */
  private extra: GuideTarget | null = null;

  constructor(private d: GuideDeps) {
    this.prints = new PawPath(d.scene, d.world);
    this.beacon = new Beacon(d.scene);
    this.badge = document.createElement('div');
    this.badge.className = 'bx-badge';
    this.badge.hidden = true;
    d.stage.container.insertBefore(this.badge, d.stage.container.querySelector('.hud'));
  }

  /**
   * The way shows on the floor now (she asked, the tutorial, the few seconds after a reward): exactly one line and
   * one beacon. The home dims the shimmer and hides every other pointer while this is true.
   */
  get showing() {
    return this.pathOn;
  }

  /** The name of the thing he leads to now (`station:mop`, `babcia`, ...), or null. */
  get goalName() {
    return (this.target ?? this.extra)?.name ?? null;
  }

  /** The tutorial's thumb hint: a point `m` metres ahead of her along the way (null when no way shows). */
  wayAhead(m: number) {
    return this.pathOn ? this.prints.ahead(m) : null;
  }

  /** Stop leading now (the tutorial, once she is there): the way fades, he is her dog again. */
  stop() {
    this.stopLeading();
  }

  setTarget(t: GuideTarget | null) {
    this.target = t;
  }

  setDoor(t: GuideDoor | null) {
    this.door = t;
  }

  hold(on: boolean) {
    this.held = on;
  }

  /** The quest strip was tapped: a whistle, and he leads (as "Show me!"). */
  whistle() {
    if (!assist.on) return false;
    audio.tone({ freq: 1400, to: 2100, dur: 0.16, vol: 0.06, type: 'sine' });
    audio.tone({ freq: 1500, to: 2300, dur: 0.18, vol: 0.06, type: 'sine', when: 0.2 });
    return this.show();
  }

  /** She asked ("Show me!"): he leads to the target, or to `t` when no quest gives one. */
  show(t: GuideTarget | null = null) {
    if (!assist.on) return false;
    this.extra = t;
    this.asked = 'show';
    this.askT = 0;
    this.askName = '';
    this.bed = null;
    if (this.mode === 'rest') this.mode = 'off';
    this.lost = 0;
    this.bestDist = Infinity;
    this.arrivedName = '';
    this.bark();
    return true;
  }

  /** She tapped him: he stops leading (or sleeping) and comes to her side as her dog. */
  come() {
    this.stopLeading();
    this.bed = null;
    if (this.mode === 'rest') { this.mode = 'off'; this.d.baxter.actor.rest = 'idle'; }
    this.giveDog();
    this.d.baxter.follow = true;
  }

  /** He is leading right now (she asked, or the few steps after a reward). */
  get leading() {
    return this.asked !== 'no';
  }

  private stopLeading() {
    this.asked = 'no';
    this.extra = null;
    this.askName = '';
    this.arrivedName = '';
  }

  /** After a reward card: sniff sniff, the "!" pops over him; then he leads on (setTarget decides where). */
  async sniff() {
    if (!assist.on || this.held) return;
    this.sniffing = true;
    const a = this.d.baxter.actor;
    this.takeDog();
    a.stop();
    audio.tone({ freq: 900, to: 700, dur: 0.08, vol: 0.05, type: 'triangle' });
    audio.tone({ freq: 900, to: 700, dur: 0.08, vol: 0.05, type: 'triangle', when: 0.25 });
    await a.playOnce('sniff');
    this.showBadge('!');
    audio.pop(1.6, 0.12);
    await a.playOnce('jump');
    this.sniffing = false;
    this.showBadge('');
    // a few steps toward the next thing and a look back; then he is her dog again unless she asks
    if (this.asked === 'no') { this.asked = 'brief'; this.askT = 0; this.askName = ''; }
  }

  /** Nothing left today: he trots to his bed and flops down ("Zzz"). She wakes him by coming over. */
  rest(bed: { x: number; z: number; yaw: number } | null) {
    if (!assist.on || !bed) return;
    this.bed = bed;
    this.mode = 'rest';
    this.takeDog();
    void this.d.baxter.actor.moveTo(bed.x, bed.z, TROT, this.d.world);
  }

  get resting() {
    return this.mode === 'rest';
  }

  private takeDog() {
    this.d.baxter.follow = false;
    this.driving = true;
  }

  private giveDog() {
    if (!this.driving) return;
    this.driving = false;
    this.d.baxter.follow = true;
  }

  private showBadge(text: string) {
    if (text === this.badgeText) return;
    this.badgeText = text;
    this.badge.hidden = !text;
    this.badge.textContent = text;
    this.badge.classList.toggle('pic', text.length > 0 && text !== '!' && text !== 'Zzz');
    this.badge.classList.remove('in');
    void this.badge.offsetWidth;
    this.badge.classList.add('in');
  }

  private bark() {
    if (this.t - this.barkT < BARK_GAP) return;
    this.barkT = this.t;
    audio.bark();
  }

  private toScreen(v: THREE.Vector3) {
    const q = v.clone().project(this.d.camera());
    return { x: ((q.x + 1) / 2) * this.d.stage.width, y: ((1 - q.y) / 2) * this.d.stage.height, behind: q.z > 1 };
  }

  /** Point at `dist` m along a polyline. */
  private along(pts: P2[], dist: number): P2 {
    let left = dist;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (left <= len) return { x: a.x + ((b.x - a.x) * left) / Math.max(1e-6, len), z: a.z + ((b.z - a.z) * left) / Math.max(1e-6, len) };
      left -= len;
    }
    return pts[pts.length - 1];
  }

  private pathLen(pts: P2[]) {
    let s = 0;
    for (let k = 1; k < pts.length; k++) s += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
    return s;
  }

  /** Her way to a point (through the doors), worked out a few times a second. */
  private wayFor(from: P2, to: P2) {
    const w = this.d.world;
    if (this.t - this.herPathT > 0.4 || !this.herPath.length) {
      this.herPathT = this.t;
      this.herPath = [{ x: from.x, z: from.z }, ...(w.clearLine(from, to) ? [] : w.path(from, to)), { x: to.x, z: to.z }];
    } else this.herPath[0] = { x: from.x, z: from.z };
    return this.herPath;
  }

  /** Move Baxter a step toward a goal (through the doors); true when he is there. */
  private go(goal: P2, speed: number, dt: number) {
    const b = this.d.baxter, a = b.actor, w = this.d.world;
    const me = { x: b.pos.x, z: b.pos.z };
    const dist = Math.hypot(goal.x - me.x, goal.z - me.z);
    if (dist < 0.22) { a.locomote(0); return true; }
    let aim = goal;
    if (!w.clearLine(me, goal)) {
      if (this.t - this.pathT > 0.5 || !this.path.length) { this.path = w.path(me, goal); this.pathT = this.t; }
      while (this.path.length && Math.hypot(this.path[0].x - me.x, this.path[0].z - me.z) < 0.18) this.path.shift();
      aim = this.path[0] ?? goal;
    } else this.path = [];
    const dx = aim.x - me.x, dz = aim.z - me.z, len = Math.hypot(dx, dz) || 1;
    const step = Math.min(len, speed * dt);
    w.move(me, (dx / len) * step, (dz / len) * step);
    const moved = Math.hypot(me.x - b.pos.x, me.z - b.pos.z);
    b.pos.x = me.x;
    b.pos.z = me.z;
    a.turnTo(Math.atan2(dx, dz), dt, 10);
    a.locomote(moved / Math.max(1e-4, dt));
    return false;
  }

  /** Every frame. `busy`: a station, a line, the card or a together-moment is on: he waits where he is. */
  update(dt: number, busy = false) {
    this.t += dt;
    const her = this.d.player.pos;
    this.lead(dt, busy);
    // the one way on the floor: shown exactly while he leads (or a quest holds him and she asked), never otherwise
    const goal = this.wayGoal(busy);
    if (goal) {
      this.prints.show({ x: her.x, z: her.z }, goal, Math.hypot(goal.x - her.x, goal.z - her.z) < ARRIVE ? Infinity : 0.35);
      this.beacon.set(goal);
    } else {
      this.prints.hide();
      this.beacon.set(null);
    }
    this.pathOn = !!goal;
    this.prints.update(dt);
    this.beacon.update(dt);
    this.placeBadge();
  }

  /** Where the way goes now, or null: she asked (or just after a reward), nothing else is on, she is not there yet. */
  private wayGoal(busy: boolean): GuideTarget | null {
    if (!assist.on || busy || this.sniffing || this.asked === 'no' || this.mode === 'rest') return null;
    const goal = this.target ?? this.extra ?? (this.door ? { x: this.door.x, z: this.door.z, name: 'door' } : null);
    if (!goal) return null;
    const her = this.d.player.pos;
    const dist = Math.hypot(goal.x - her.x, goal.z - her.z);
    if (dist < END || this.arrivedName === goal.name || (dist < ARRIVE + 0.6 && this.reached?.(goal.name))) {
      if (this.arrivedName !== goal.name) { this.arrivedName = goal.name; this.onArrive?.(goal.name); }
      return null;
    }
    return goal;
  }

  /** Baxter himself: he trots ahead along the way, waits for her, sits by the thing. */
  private lead(dt: number, busy: boolean) {
    const her = this.d.player.pos;
    if (!assist.on) { this.mode = 'off'; this.giveDog(); this.showBadge(''); return; }
    if (this.sniffing) return;
    const b = this.d.baxter, a = b.actor;

    // nothing left today: in his bed until she comes over
    if (this.mode === 'rest' && this.bed) {
      this.showBadge('Zzz');
      if (Math.hypot(her.x - b.pos.x, her.z - b.pos.z) < 1.2 || this.target) { this.mode = 'off'; this.bed = null; this.showBadge(''); this.giveDog(); return; }
      if (!a.moving) {
        b.pos.set(this.bed.x, 0, this.bed.z);
        a.yaw = this.bed.yaw;
        if (a.current !== 'sleep') { a.rest = 'sleep'; a.play('sleep'); }
      }
      return;
    }

    if (this.held || busy) {
      // the quest acts with him, or something else is on: the paw prints alone carry the way (when she asked)
      if (this.mode !== 'held') { this.mode = 'held'; this.giveDog(); this.showBadge(''); }
      return;
    }

    const goal = this.target ?? this.extra ?? (this.door ? { x: this.door.x, z: this.door.z, name: 'door' } : null);
    // leading only when she asked (or just after a reward); a new target (the step is done) ends it
    if (goal && this.asked !== 'no') {
      this.askT += dt;
      if (!this.askName) this.askName = goal.name;
      else if (goal.name !== this.askName) this.stopLeading();
      if (this.asked === 'brief' && this.askT > BRIEF) this.stopLeading();
    }
    if (!goal || this.asked === 'no') {
      if (!goal) this.stopLeading();
      if (this.mode !== 'off') { this.mode = 'off'; this.giveDog(); a.rest = 'idle'; this.showBadge(''); }
      return;
    }
    this.takeDog();
    const herDist = Math.hypot(goal.x - her.x, goal.z - her.z);
    const dogHer = Math.hypot(b.pos.x - her.x, b.pos.z - her.z);
    // is she getting closer? (else after a while he comes back for her)
    if (herDist < this.bestDist - 0.3) { this.bestDist = herDist; this.lost = 0; }
    else this.lost += dt;
    // she went her own way (or walked off after getting there): no running back for her (that nagged); he stops
    // leading and comes along
    const leftIt = !!this.arrivedName && herDist > ARRIVE + 1.5;
    if ((this.asked === 'show' && this.lost > LOST_AFTER && herDist > ARRIVE + 0.6 && dogHer > 1.2) || leftIt) {
      this.stopLeading();
      this.mode = 'off'; this.giveDog(); a.rest = 'idle'; this.showBadge('');
      return;
    }

    if (this.mode === 'fetch') {
      this.showBadge('');
      // run to her, circle her once, a woof, then lead again
      const pt = this.fetchPts[0];
      if (!pt) {
        this.mode = 'lead';
        this.lost = 0;
        this.bestDist = herDist;
        this.bark();
        void a.playOnce('bark');
      } else if (this.go(pt, this.fetchPts.length === 5 ? RUN : TROT + 0.6, dt)) this.fetchPts.shift();
      return;
    }

    const atDoor = !this.target && !!this.door;
    const route = this.prints.route;
    if (herDist < ARRIVE || atDoor) {
      // beside the target (or the door): sit, nose to it, on her side of it (where the way comes in)
      this.mode = atDoor ? 'door' : 'sit';
      const before = route && route.pts.length >= 2 ? route.pts[route.pts.length - 2] : this.wayFor(her, goal).slice(-2)[0] ?? her;
      const dx = before.x - goal.x, dz = before.z - goal.z, l = Math.hypot(dx, dz) || 1;
      const spot = this.d.world.nearestFree(goal.x + (dx / l) * 0.7 + (-dz / l) * 0.45, goal.z + (dz / l) * 0.7 + (dx / l) * 0.45);
      if (this.go(spot, Math.hypot(spot.x - b.pos.x, spot.z - b.pos.z) > 3 ? RUN : TROT, dt)) {
        a.faceToward(goal.x, goal.z, dt, 6);
        a.rest = 'sit';
      } else a.rest = 'idle';
      if (atDoor) this.showBadge(this.door!.icon);
      else this.showBadge('');
      if (!atDoor && herDist < 1.25 && !this.hopped) { this.hopped = true; void a.playOnce('jump'); this.bark(); }
      return;
    }
    this.hopped = herDist < 1.25 ? this.hopped : false;
    this.mode = 'lead';
    a.rest = 'idle';
    this.showBadge('');
    // ahead of her ON the line she sees (the same route as the prints), never more than WAIT_AHEAD in front: there
    // he stops, looks back and waits for her
    let lead: P2;
    if (route) {
      const p = pointAt(route, Math.min(route.len, this.prints.herS + AHEAD));
      lead = this.d.world.nearestFree(p.x, p.z);
    } else {
      const way = this.wayFor(her, goal);
      const ahead = this.along(way, Math.min(AHEAD, this.pathLen(way)));
      lead = this.d.world.nearestFree(ahead.x, ahead.z);
    }
    const myS = route ? project(route, { x: b.pos.x, z: b.pos.z }).s : 0;
    const tooFar = !!route && myS - this.prints.herS > WAIT_AHEAD;
    const far = Math.hypot(lead.x - b.pos.x, lead.z - b.pos.z);
    if (tooFar || this.go(lead, far > 3 ? RUN : TROT, dt)) {
      // stops and looks back at her; the tail wags faster the closer she is to the target
      if (tooFar) a.locomote(0);
      a.faceToward(her.x, her.z, dt, 6);
      const warm = 1 + 1.6 * Math.max(0, 1 - herDist / 8);
      if (!a.busy) a.play('idle', warm);
    }
  }

  /** The badge over his head: a "!" after a sniff, the place's picture at the door, "Zzz" in his bed. */
  private placeBadge() {
    if (this.badge.hidden) return;
    const p = this.d.baxter.pos;
    const s = this.toScreen(new THREE.Vector3(p.x, 0.75, p.z));
    const play = this.d.stage.playRect();
    const on = !s.behind && s.x > 0 && s.x < this.d.stage.width && s.y > play.y && s.y < play.y + play.h;
    this.badge.style.visibility = on ? 'visible' : 'hidden';
    this.badge.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
  }

  describe() {
    const b = this.d.baxter.pos;
    return {
      on: assist.on, mode: this.mode, held: this.held, target: this.target ?? this.extra, door: this.door, asked: this.asked,
      dog: { x: +b.x.toFixed(2), z: +b.z.toFixed(2), clip: this.d.baxter.actor.current },
      prints: this.prints.count(), badge: this.badge.hidden ? null : this.badgeText,
      showing: this.pathOn, beacon: this.beacon.on, plans: this.prints.plans,
      line: this.pathOn ? this.prints.where() : [], herS: +this.prints.herS.toFixed(2), arrived: this.arrivedName || null,
    };
  }

  dispose() {
    this.giveDog();
    this.prints.dispose();
    this.beacon.dispose();
    this.badge.remove();
  }
}
