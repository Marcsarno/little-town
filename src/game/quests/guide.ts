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

const AHEAD = 2.0;          // m he keeps in front of her along the path
const ARRIVE = 1.9;         // m from the target: he goes and sits beside it
const TROT = 1.7, RUN = 3.2;
const PRINT_EVERY = 0.5;    // m of his travel between paw prints
const PRINTS = 22;          // the pooled paw prints (one draw call)
const PRINT_LIFE = 9;       // s a print lasts
const LOST_AFTER = 6;       // s of her not getting closer before he stops leading (she went her own way)
const BRIEF = 3.5;          // s he leads on his own after a reward (a few steps, a look back), then just follows
const BARK_GAP = 8;         // s between his barks (never nagging)

type Mode = 'off' | 'lead' | 'sit' | 'fetch' | 'door' | 'sniff' | 'rest' | 'held';

// ------------------------------------------------------------------ the paw prints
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

class PawTrail {
  readonly mesh: THREE.InstancedMesh;
  private age = new Float32Array(PRINTS).fill(PRINT_LIFE);
  private where: { x: number; z: number }[] = Array.from({ length: PRINTS }, () => ({ x: 0, z: 0 }));
  private alpha: THREE.InstancedBufferAttribute;
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private tex = pawTexture();

  constructor(scene: THREE.Object3D) {
    const geo = new THREE.PlaneGeometry(0.3, 0.3).rotateX(-Math.PI / 2);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(PRINTS), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('alpha', this.alpha);
    const mat = new THREE.ShaderMaterial({ vertexShader: PAW_VERT, fragmentShader: PAW_FRAG, uniforms: { map: { value: this.tex } }, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, PRINTS);
    this.mesh.name = 'paw_prints';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noOcclude = true;
    for (let i = 0; i < PRINTS; i++) this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    scene.add(this.mesh);
  }

  /** One print at (x, z), pointing along yaw. */
  drop(x: number, z: number, yaw: number, life = PRINT_LIFE) {
    const i = this.next;
    this.next = (this.next + 1) % PRINTS;
    this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + Math.PI);
    this.m.compose(new THREE.Vector3(x, 0.03, z), this.q, new THREE.Vector3(1, 1, 1));
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.age[i] = PRINT_LIFE - life;
    this.where[i] = { x, z };
  }

  /** A trail along a path (points from her toward the target), a print every 0.5 m, left and right. */
  along(pts: P2[], maxLen = 4.5) {
    let side = 1, done = 0;
    for (let k = 1; k < pts.length && done < maxLen; k++) {
      const a = pts[k - 1], b = pts[k];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (let s = 0.5; s < len && done < maxLen; s += 0.5, done += 0.5) {
        const t = s / len;
        side = -side;
        this.drop(a.x + (b.x - a.x) * t + Math.cos(yaw) * 0.08 * side, a.z + (b.z - a.z) * t - Math.sin(yaw) * 0.08 * side, yaw, 4);
      }
    }
  }

  /** Age the prints; the ones she walks over fade fast ("they fade behind her"). */
  update(dt: number, her: P2) {
    const A = this.alpha.array as Float32Array;
    for (let i = 0; i < PRINTS; i++) {
      const w = this.where[i];
      const near = Math.hypot(w.x - her.x, w.z - her.z) < 0.45;
      this.age[i] = Math.min(PRINT_LIFE, this.age[i] + dt * (near ? 6 : 1));
      const k = this.age[i] / PRINT_LIFE;
      A[i] = k >= 1 ? 0 : Math.min(1, (1 - k) * 1.6) * 0.9;
    }
    this.alpha.needsUpdate = true;
  }

  count() {
    let n = 0;
    for (let i = 0; i < PRINTS; i++) if (this.age[i] < PRINT_LIFE) n++;
    return n;
  }

  clear() {
    this.age.fill(PRINT_LIFE);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.tex.dispose();
  }
}

// ------------------------------------------------------------------ Baxter the guide
export class BaxterGuide {
  readonly prints: PawTrail;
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
  private travelled = 0;
  private side = 1;
  private lost = 0;
  private bestDist = Infinity;
  private barkT = 0;
  private hopped = false;
  private heldTrailT = 0;
  private fetchPts: P2[] = [];
  private t = 0;
  /** Set while sniff() runs. */
  private sniffing = false;
  /** Was Baxter told to follow by us (so we give him back exactly once). */
  private driving = false;
  private last = new THREE.Vector3();
  /** Leading only when asked: 'show' (she asked), 'brief' (a few steps after a reward), 'no' (he is her dog). */
  private asked: 'no' | 'brief' | 'show' = 'no';
  private askT = 0;
  private askName = '';
  /** A place to lead to when no quest gives one (a sparkling station, from the help card). */
  private extra: GuideTarget | null = null;

  constructor(private d: GuideDeps) {
    this.prints = new PawTrail(d.scene);
    this.badge = document.createElement('div');
    this.badge.className = 'bx-badge';
    this.badge.hidden = true;
    d.stage.container.insertBefore(this.badge, d.stage.container.querySelector('.hud'));
    this.last.copy(d.baxter.pos);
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

  /** Paw prints behind him as he runs (left, right, left...). */
  private printTrail() {
    const p = this.d.baxter.pos;
    const dd = Math.hypot(p.x - this.last.x, p.z - this.last.z);
    if (dd > 1.5) { this.last.copy(p); return; }   // a jump (placed somewhere): no trail across the house
    this.travelled += dd;
    if (this.travelled >= PRINT_EVERY) {
      this.travelled = 0;
      this.side = -this.side;
      const yaw = Math.atan2(p.x - this.last.x, p.z - this.last.z);
      this.prints.drop(p.x + Math.cos(yaw) * 0.08 * this.side, p.z - Math.sin(yaw) * 0.08 * this.side, yaw);
    }
    this.last.copy(p);
  }

  /** Every frame. `busy`: a station, a line, the card or a together-moment is on: he waits where he is. */
  update(dt: number, busy = false) {
    this.t += dt;
    const her = this.d.player.pos;
    this.prints.update(dt, her);
    this.placeBadge();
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
      // the quest acts with him, or something else is on: the paw prints carry the way
      if (this.mode !== 'held') { this.mode = 'held'; this.giveDog(); this.showBadge(''); }
      if (this.held && !busy && this.target && this.asked !== 'no') {
        this.heldTrailT -= dt;
        if (this.heldTrailT <= 0) {
          this.heldTrailT = 3;
          this.prints.along(this.wayFor(her, this.target), 4);
        }
      }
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
    // she went her own way: no running back for her (that nagged); he stops leading and comes along
    if (this.asked === 'show' && this.lost > LOST_AFTER && herDist > ARRIVE + 0.6 && dogHer > 1.2) {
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
      this.printTrail();
      return;
    }

    const atDoor = !this.target && !!this.door;
    if (herDist < ARRIVE || atDoor) {
      // beside the target (or the door): sit, nose to it
      this.mode = atDoor ? 'door' : 'sit';
      const way = this.wayFor(her, goal);
      const before = way.length >= 2 ? way[way.length - 2] : her;
      const dx = before.x - goal.x, dz = before.z - goal.z, l = Math.hypot(dx, dz) || 1;
      const spot = this.d.world.nearestFree(goal.x + (dx / l) * 0.7 + (-dz / l) * 0.45, goal.z + (dz / l) * 0.7 + (dx / l) * 0.45);
      if (this.go(spot, Math.hypot(spot.x - b.pos.x, spot.z - b.pos.z) > 3 ? RUN : TROT, dt)) {
        a.faceToward(goal.x, goal.z, dt, 6);
        a.rest = 'sit';
      } else { a.rest = 'idle'; this.printTrail(); }
      if (atDoor) this.showBadge(this.door!.icon);
      else this.showBadge('');
      if (!atDoor && herDist < 1.25 && !this.hopped) { this.hopped = true; void a.playOnce('jump'); this.bark(); }
      return;
    }
    this.hopped = herDist < 1.25 ? this.hopped : false;
    this.mode = 'lead';
    a.rest = 'idle';
    this.showBadge('');
    // ahead of her along her way there
    const way = this.wayFor(her, goal);
    const total = this.pathLen(way);
    const ahead = this.along(way, Math.min(AHEAD, total));
    const lead = this.d.world.nearestFree(ahead.x, ahead.z);
    const far = Math.hypot(lead.x - b.pos.x, lead.z - b.pos.z);
    if (this.go(lead, far > 3 ? RUN : TROT, dt)) {
      // stops and looks back at her; the tail wags faster the closer she is to the target
      a.faceToward(her.x, her.z, dt, 6);
      const warm = 1 + 1.6 * Math.max(0, 1 - herDist / 8);
      if (!a.busy) a.play('idle', warm);
    } else this.printTrail();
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
    };
  }

  dispose() {
    this.giveDog();
    this.prints.dispose();
    this.badge.remove();
  }
}
