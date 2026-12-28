// Kite Day (docs/QUESTS.md 14, quest `kite`): the town's part of it, in the park on foot. Dad gives the quest at home
// and meets her at the park (the kid car has room for her and Baxter only); then four steps, one big button or one
// drag each, the quest strip at the top:
//   - "Drive to the park": the where-to arrows lead there; parked, the strip says "Get out!"; out of the car, Dad
//     waves from the gate ("Here! Hold the string!");
//   - "Run!": they walk onto the lawn and Dad hands her the kite; the one button "Run!": she runs, the kite trails and
//     climbs; CAM `crane` (the beat): the camera rises with the kite over the park; then a gust puts it in the big
//     tree (the park's Christmas tree, the biggest one there);
//   - "Shake the tree": "Shake!" five times (her `shake_tree`); each shake drops something that is not the kite (a
//     ball, a sock, an acorn that bonks Dad's head, a very surprised duck), then the kite;
//   - "Fly through the clouds": the kite goes up and the camera with it; she drags left and right to steer it
//     through five cloud rings that float toward it one at a time (a ring she misses comes round again; near a
//     ring the wind helps a little); Dad cheers.
// While a step runs she does not walk with the stick (the quest walks her: TownScene.questFoot), the park's things
// to do keep quiet, and its "Get in" button gives way to the step's button. Nothing can be failed.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { audio } from '../../core/audio';
import type { Capture } from '../../core/input';
import { cloneModel, loadModel, type ModelAsset } from '../../core/models';
import type { Stage } from '../../core/stage';
import { damp } from '../../core/tween';
import { Actor } from '../../game/actor';
import { addPackClips, packEvent } from '../../game/clip-pack';
import { LOOKS, makePerson } from '../../game/placeholder';
import { QuestCam, type CamPose, type CamRig } from '../../game/quests/camkit';
import { loadQuestProps, makeProp } from '../../game/quests/props';
import { TEXT, type Line } from '../../game/quests/text';
import type { Who } from '../../game/quests/types';
import { PlaceHint } from '../tennis/place-hint';
import { freeObject } from './park';
import type { TownScene } from './scene';
import { REAL_TREE, greyTree, type TreeSpec } from './xmas-tree';

type P = { x: number; z: number };
const UP = new THREE.Vector3(0, 1, 0);

/** Dad waits on the path just outside the park gate; she gets out beside the car at (10, -1.75). */
const DAD_WAIT: P = { x: 11.6, z: -4.2 };
/** The run: from the west of the lawn to the east, inside the gate and south of the tree. */
const RUN0: P = { x: 8.5, z: -10.9 };
const RUN1: P = { x: 12.9, z: -10.9 };
const DAD_RUN: P = { x: 8.0, z: -12.2 };
/** The cloud game starts on the west of the lawn, 4 m clear of the tree's side: the kite flies north of her and the
 *  camera goes up behind it without the tree ever between them (east of here it would be). */
const SKY_SPOT: P = RUN0;
const DAD_SKY: P = { x: RUN0.x + 1.7, z: RUN0.z + 0.5 };
/** The kite drawn a little big (1.5x: a 0.75 x 1 m sail) so it reads from the park camera and in the sky. */
const KITE_SIZE = 1.5;
const DAD_H = 1.78;
const CLOUDS = 5;
/** The cloud rings: 2 m across with a 1.2 m hole (quest_props_2.json), drawn 1.5x; sideways offsets from the middle. */
const RING_SIZE = 1.5;
const RING_X = [-1.5, 1.3, -0.4, 1.8, -1.9];
const RING_FAR = 24;      // m ahead of the kite where a ring appears
const RING_V = 6;         // m/s toward the kite
const RING_HIT = 0.95;    // m sideways from the ring's middle that still goes through (the hole is 0.9)
const SKY_Y = 12;         // the kite's height in the cloud game
const SKY_AHEAD = 9;      // m north of her
/** The shake shot's camera: from 30 degrees east of south (the tree's front, she and Dad on its west side). */
const SHAKE_AZ = 30;

let cloudGeo: { puffs: THREE.BufferGeometry; stars: THREE.BufferGeometry } | null = null;
/** A fluffy ring of cloud to fly through: 2 m across, a 1.2 m hole, along Z; soft round puffs, white above and a cool
 *  shade below, four gold stars on its front rim. (The prop in quest_props_2 has big flat faces: it read as grey rocks.) */
function cloudRing(): THREE.Object3D {
  if (!cloudGeo) {
    const rnd = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
    const parts: THREE.BufferGeometry[] = [];
    const puff = (r: number, a: number, rr: number, z: number) => parts.push(new THREE.SphereGeometry(r, 18, 13).translate(Math.cos(a) * rr, Math.sin(a) * rr, z));
    const N = 13;
    for (let i = 0; i < N; i++) puff(0.215 + 0.055 * rnd(i, 1), ((i + 0.3 * rnd(i, 2)) / N) * Math.PI * 2, 0.8, 0.05 * (rnd(i, 3) - 0.5));
    for (let i = 0; i < N; i++) puff(0.13 + 0.05 * rnd(i, 4), ((i + 0.5) / N) * Math.PI * 2, i % 2 ? 0.97 : 0.69, 0.1);
    const puffs = mergeGeometries(parts)!;
    const n = puffs.attributes.normal, col = new Float32Array(n.count * 3);
    const top = new THREE.Color(0xffffff), low = new THREE.Color(0xd3def7), c = new THREE.Color();
    for (let i = 0; i < n.count; i++) c.lerpColors(low, top, THREE.MathUtils.smoothstep(n.getY(i), -0.9, 0.1)).toArray(col, i * 3);
    puffs.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const sh = new THREE.Shape();
    for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + (k / 10) * Math.PI * 2, r = k % 2 ? 0.045 : 0.095; sh[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const star = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
    const stars = mergeGeometries([0, 1, 2, 3].map((k) => { const a = Math.PI / 4 + (k * Math.PI) / 2; return star.clone().translate(Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0.27); }))!;
    parts.forEach((g) => g.dispose());
    star.dispose();
    cloudGeo = { puffs, stars };
  }
  const o = new THREE.Group();
  // (it glows a little of itself: a cloud is never grey on the side away from the sun)
  o.add(new THREE.Mesh(cloudGeo.puffs, cloudMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: 0xe6ecff, emissiveIntensity: 0.42 })));
  o.add(new THREE.Mesh(cloudGeo.stars, starMat ??= new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.4, emissive: 0xffa800, emissiveIntensity: 0.3 })));
  return o;
}
let cloudMat: THREE.MeshStandardMaterial | null = null, starMat: THREE.MeshStandardMaterial | null = null;

export interface KiteHost {
  town: TownScene;
  kit: ReturnType<TownScene['questKit']>;
  stage: Stage;
  live(): boolean;
  talk(lines: Line[]): Promise<void>;
  say(who: Who, text: string, secs?: number): void;
  wait(s: number): Promise<void>;
  until(test: () => boolean): Promise<void>;
  count(c: string | null): void;
  /** The step is done (saved), the strip shows the next one. */
  done(index: number): void;
}

type KiteMode = 'dad' | 'her' | 'trail' | 'climb' | 'up' | 'sky' | 'gust' | 'tree' | 'fall' | 'home';
interface Drop { o: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; rest: boolean; floor: number; kind: string; t: number; said: boolean; size: number }
interface Ring { o: THREE.Object3D; x: number; z: number; t: number; fade: number; done: boolean; passed: boolean }

export class KiteDay {
  dad: Actor | null = null;
  private dadP: Promise<Actor | null> | null = null;
  private propsP: Promise<void> | null = null;
  private herP: Promise<unknown> | null = null;
  private qa: ModelAsset | null = null;
  private parkProps: THREE.Object3D | null = null;
  private kite: THREE.Object3D | null = null;
  private spool: THREE.Object3D | null = null;
  private string: THREE.Mesh | null = null;
  private things: THREE.Object3D[] = [];
  private mode: KiteMode = 'dad';
  private modeT = 0;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  private dur = 1;
  private drops: Drop[] = [];
  private rings: Ring[] = [];
  private passed = 0;
  private misses = 0;
  private cam: QuestCam;
  private beatView: CamPose | null = null;
  private hint: PlaceHint;
  /** The sky view's blend (0 the park view, 1 the sky) and where it is going. */
  private sky = 0;
  private skyWant = 0;
  private skyX = 0;
  private steer = { on: false, x0: 0, k0: 0, target: 0 };
  private kx = 0;
  private wantBtn: { id: string; icon: string; label: string } | null = null;
  private press: (() => void) | null = null;
  private onFoot = false;
  private beatOn = false;
  private wiggle = 0;
  private tree: TreeSpec;
  /** What the park camera frames while a step runs (TownScene.questFocus from Park.view), and her smallest size. */
  private focus: (() => THREE.Vector3[]) | null = null;
  private focusPx = 92;
  /** A held shot over the park view (the tree shake: low and from the side, so she, Dad and the kite are big). */
  private shot: CamPose | null = null;
  private shotK = 0;
  private fitCam = new THREE.PerspectiveCamera();
  /** The tree wobble (the town's block mesh that has the tree, on a copy of its material while the shake is on). */
  private wob: { mesh: THREE.Mesh; was: THREE.Material | THREE.Material[] }[] = [];
  private wobU = { value: new THREE.Vector3() };
  private wobT = 9;
  readonly log: string[] = [];

  constructor(private h: KiteHost) {
    const t = h.town;
    const area = t.data.areas.find((a) => a.id === 'park')?.rect as [number, number, number, number] | undefined;
    this.tree = t.usingModel || !area ? REAL_TREE : greyTree(area);
    this.cam = new QuestCam(this.rig());
    this.hint = new PlaceHint(h.stage.container);
  }

  // ------------------------------------------------------------------ the camera kit on the town camera
  private rig(): CamRig {
    const t = this.h.town;
    return {
      base: (): CamPose => ({ pos: t.questBase.pos.clone(), look: t.questBase.look.clone(), fov: t.questBase.fov, shift: t.questBase.shift }),
      show: (p) => { this.beatView = p; },
      safe: (pos) => {
        // above the lawn, out of the tree's cone, away from the people
        pos.y = Math.max(pos.y, 1.0);
        this.clearTree(pos);
        for (const a of [t.girl, this.dad]) {
          if (!a) continue;
          const o = a.object.position, ex = pos.x - o.x, ez = pos.z - o.z, e = Math.hypot(ex, ez);
          if (e < 1.0 && pos.y < 2.2) { const k = 1.0 / Math.max(e, 1e-3); pos.x = o.x + ex * k; pos.z = o.z + ez * k; }
        }
      },
      hud: (hidden) => this.h.stage.container.classList.toggle('q-cine', hidden),
    };
  }

  /** A camera point kept out of the tree (its cone and the star on top, with room to spare). */
  private clearTree(pos: THREE.Vector3) {
    const tr = this.tree, dx = pos.x - tr.x, dz = pos.z - tr.z, d = Math.hypot(dx, dz);
    const r = this.treeR(Math.min(pos.y, tr.top)) + 1.4;
    if (pos.y < tr.top + 1.6 && d < r) { const k = r / Math.max(d, 1e-3); pos.x = tr.x + dx * k; pos.z = tr.z + dz * k; }
  }

  /** The tree's radius at a height (a cone from its lowest tier to its top). */
  private treeR(y: number) {
    const tr = this.tree;
    if (y < tr.y0) return tr.R0;
    return Math.max(0, tr.R0 * (1 - (y - tr.y0) / Math.max(0.1, tr.top - tr.y0)));
  }

  private get her() {
    return this.h.town.girl;
  }

  // ------------------------------------------------------------------ loading
  loadDad() {
    if (!this.dadP) this.dadP = (async () => {
      const defaults: Record<string, { speed?: number }> = {};
      for (const n of ['idle', 'walk', 'run', 'cheer', 'wave', 'look_around']) defaults[n] = n === 'walk' ? { speed: 1.2 } : n === 'run' ? { speed: 3.2 } : {};
      const a = await Actor.create('dad', DAD_H, () => makePerson({ ...LOOKS.arianna, top: 0x5b8fd6, bottom: 0x39425c, hair: 0x3a281c }, DAD_H), defaults);
      try { await addPackClips(a, ['clap', 'look_up']); } catch (e) { console.warn('[quests] dad: pack clips', e); }
      if (!this.h.live()) { freeObject(a.object); return null; }
      a.object.position.set(DAD_WAIT.x, 0, DAD_WAIT.z);
      a.yaw = Math.PI * 0.85;
      a.object.rotation.y = a.yaw;
      this.h.town.scene.add(a.object);
      this.dad = a;
      return a;
    })().catch((e) => { console.warn('[quests] Dad could not be set up', e); return null; });
    return this.dadP;
  }

  private loadProps() {
    if (!this.propsP) this.propsP = (async () => {
      const [q, park] = await Promise.all([loadQuestProps(), loadModel('park_props')]);
      if (!this.h.live()) return;
      this.qa = q;
      const k = makeProp(q, 'kite');
      k.scale.setScalar(KITE_SIZE);
      k.name = 'quest_kite';
      this.h.town.scene.add(k);
      this.kite = k;
      const s = makeProp(q, 'kite_spool');
      s.name = 'quest_kite_spool';
      s.visible = false;
      this.h.town.scene.add(s);
      this.spool = s;
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 5, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      str.name = 'quest_kite_string';
      str.visible = false;
      this.h.town.scene.add(str);
      this.string = str;
      this.parkProps = park ? cloneModel(park) : null;
      this.things.push(k, s, str);
    })().catch((e) => console.warn('[quests] kite props', e));
    return this.propsP;
  }

  /** Her clips for the day. */
  private loadHer() {
    this.herP ??= addPackClips(this.her, ['kite_hold', 'shake_tree', 'look_up']).catch(() => []);
    return this.herP;
  }

  /** Everything the step needs, loading while she drives. */
  private loadAll() {
    return Promise.all([this.loadDad(), this.loadProps(), this.loadHer()]);
  }

  // ------------------------------------------------------------------ helpers
  /** She is in the park on foot (out of the car). */
  atPark() {
    const t = this.h.town;
    if (t.mode !== 'foot' || !t.park) return false;
    const p = this.her.object.position;
    const a = t.data.areas.find((q) => q.id === 'park')?.rect;
    return !a || (p.x > a[0] - 6 && p.x < a[2] + 6 && p.z > a[1] - 6 && p.z < a[3] + 8);
  }

  /** Wait for her in the park (a step resumed after a reload starts in the car), with everything loaded. */
  private async arrive() {
    void this.loadAll();
    if (!this.atPark()) await this.h.until(() => !this.h.live() || this.atPark());
    await this.loadAll();
  }

  /** The quest walks her now (no stick, no toys, no "Get in"). */
  private take() {
    this.h.town.questFoot = true;
    this.onFoot = true;
    if (this.h.kit.ui.actionId === 'backcar') this.h.kit.ui.setAction(null);
  }

  /** She is free again (after the reward card): the kite comes down into Dad's hands. */
  release() {
    const t = this.h.town;
    if (this.kite && this.dad && this.mode !== 'dad') this.setMode('home', undefined, 1.6);
    const her = this.her;
    her.rest = 'idle';
    her.play('idle', 1, 0.3);
    if (this.spool) this.spool.visible = false;
    if (!this.onFoot) return;
    this.onFoot = false;
    t.questFoot = false;
    t.questFocus = null;
    this.focus = null;
    this.shot = null;
    this.wobbleOn(false);
    this.setButton(null);
    if (t.mode === 'foot') this.h.kit.ui.setAction('backcar', '🚗', 'Get in');
  }

  /** The park camera frames these points (her kept at least `px` tall). */
  private frameOn(fn: () => THREE.Vector3[], px = 64) {
    this.focus = fn;
    this.focusPx = px;
  }

  private feet(a: Actor) {
    return a.object.position.clone().setY(0);
  }

  /** Feet and head (and a little over), for framing. */
  private body(a: Actor | null): THREE.Vector3[] {
    if (!a) return [];
    const p = a.object.position, h = a === this.dad ? DAD_H : 1.2;
    return [new THREE.Vector3(p.x, 0, p.z), new THREE.Vector3(p.x, h + 0.3, p.z)];
  }

  /** Walk an actor to a point (round the park's colliders); resolves on arrival. */
  private async walk(a: Actor, to: P, speed: number) {
    const w = this.h.kit.foot();
    const p = a.object.position;
    const way = w ? w.path({ x: p.x, z: p.z }, to) : [];
    for (const q of way.length ? way : [to]) {
      await Promise.race([a.moveTo(q.x, q.z, speed, w), this.h.wait(Math.hypot(q.x - p.x, q.z - p.z) / speed + 2)]);
      if (!this.h.live()) return;
    }
    a.stop();
    if (Math.hypot(p.x - to.x, p.z - to.z) > 0.3) { p.x = to.x; p.z = to.z; }
  }

  /** Turn to a point (eased in frame()). */
  private face(a: Actor, x: number, z: number) {
    const p = a.object.position;
    this.faces.set(a, Math.atan2(x - p.x, z - p.z));
  }
  private faces = new Map<Actor, number>();

  /** The step's one button (the town's big button), with the pointing hand on it; resolves on a press. */
  private button(id: string, icon: string, label: string) {
    return new Promise<void>((res) => {
      this.setButton({ id, icon, label });
      this.press = () => { this.setButton(null); res(); };
    });
  }

  private setButton(b: { id: string; icon: string; label: string } | null) {
    this.wantBtn = b;
    const ui = this.h.kit.ui;
    if (b) {
      ui.setAction(b.id, b.icon, b.label);
      this.hint.set({ at: () => { const bb = this.h.kit.ui.actionBox(); return bb && bb.w > 0 ? { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 } : null; }, gesture: 'tap', ring: false });
    } else {
      this.press = null;
      if (ui.actionId?.startsWith('q:kite')) ui.setAction(null);
      this.hint.set(null);
    }
  }

  /** The town's big button was pressed with this id. */
  action(id: string) {
    if (this.wantBtn && this.wantBtn.id === id && this.press) { this.hint.done(); this.press(); return true; }
    return false;
  }

  /** The step's button is up (the town adapter keeps its own buttons off then). */
  get buttonUp() {
    return this.wantBtn !== null;
  }

  private screen(w: THREE.Vector3) {
    return this.h.kit.project(w.x, w.y, w.z);
  }

  private handOf(a: Actor, side: 'R' | 'L') {
    const s = a.model.getObjectByName(`socket_hand_${side}`);
    a.model.updateMatrixWorld(true);
    return s ? s.getWorldPosition(new THREE.Vector3()) : a.object.position.clone().setY(a === this.her ? 0.8 : 1.1);
  }

  private setMode(m: KiteMode, to?: THREE.Vector3, dur = 1) {
    this.mode = m;
    this.modeT = 0;
    if (this.kite) this.from.copy(this.kite.position);
    if (to) this.to.copy(to);
    this.dur = dur;
    this.log.push('kite:' + m);
  }

  private capture(c: Capture | null) {
    this.h.kit.input.capture = c;
  }

  // ------------------------------------------------------------------ the steps
  async drive(index: number) {
    void this.loadAll();
    await this.h.until(() => !this.h.live() || this.atPark());
    if (!this.h.live()) return;
    await this.loadAll();
    if (!this.h.live()) return;
    this.take();
    this.setMode('dad');
    // Dad by the gate, waving; the camera has them both
    const d = this.dad, p = this.her.object.position;
    this.frameOn(() => [this.feet(this.her), ...this.body(d)]);
    if (d) { this.face(d, p.x, p.z); d.play('wave', 1, 0.3); }
    this.face(this.her, DAD_WAIT.x, DAD_WAIT.z);
    await this.h.wait(0.8);
    if (!this.h.live()) return;
    this.h.done(index);
    await this.h.talk(TEXT.kite.drive.hello);
    d?.play('idle', 1, 0.3);
  }

  async run(index: number) {
    await this.arrive();
    if (!this.h.live()) return;
    this.take();
    const her = this.her, d = this.dad;
    if (this.mode !== 'dad' && this.mode !== 'her') this.setMode('dad');
    // onto the lawn together (the camera between them)
    this.frameOn(() => [...this.body(her), ...this.body(d)]);
    await Promise.all([this.walk(her, RUN0, 2.8), d ? this.walk(d, DAD_RUN, 2.6) : null]);
    if (!this.h.live()) return;
    this.face(her, RUN1.x, RUN1.z);
    if (d) this.face(d, RUN0.x + 0.6, RUN0.z);
    this.frameOn(() => [...this.body(her), ...this.body(d)]);
    // Dad hands her the kite
    this.setMode('her');
    if (this.spool) this.spool.visible = true;
    audio.pop(1.3);
    await this.h.wait(0.6);
    if (!this.h.live()) return;
    // "Run!"
    await this.button('q:kite_run', '🏃', TEXT.kite.run.button);
    if (!this.h.live()) return;
    this.log.push('run');
    audio.whee();
    const speed = Math.max(her.clip('run').speed ?? 0, 3.0);
    this.faces.delete(her);
    this.setMode('trail');
    this.frameOn(() => [...this.body(her), this.kite ? this.kite.position.clone() : this.feet(her)], 60);
    await Promise.race([her.moveTo(RUN1.x, RUN1.z, speed), this.h.wait(3)]);
    if (!this.h.live()) return;
    her.stop();
    // she turns to the kite and holds the string up; it climbs (CAM crane: the camera rises with it over the park)
    const hp = her.object.position;
    const high = new THREE.Vector3(hp.x - 4.2, 10.5, hp.z - 0.6);
    this.face(her, high.x, high.z);
    her.rest = 'kite_hold';
    her.play('kite_hold', 1, 0.3);
    if (d) { this.face(d, high.x, high.z); d.play('look_up', 1, 0.4); }
    this.setMode('climb', high, 3.1);
    // (the park camera under the crane already goes to the picture it comes back to: her and the kite over her. It used
    // to follow the kite up and away, and came back with her at the edge of the screen)
    const fly = new THREE.Vector3(hp.x - 1.5, 4.4, hp.z - 1.4);
    this.frameOn(() => [...this.body(her), fly.clone().setY(fly.y + 0.4), fly.clone().setY(fly.y - 1.0)], 60);
    this.beatOn = true;
    this.capture({ down: () => this.cam.skip(), move: () => {}, up: () => {} });
    const k = () => this.kite ? this.kite.position.clone() : high.clone();
    await this.cam.crane(k, { dir: new THREE.Vector3(0.12, 0, 1), dist: 4.6, y0: 2.6, y1: 9.6, look0: 4.2, look1: 10.8, fov: 50, secs: 2.0, hold: 0.4 });
    this.capture(null);
    this.beatOn = false;
    if (!this.h.live()) return;
    // it comes down a little where the park camera sees it flying over her
    this.setMode('climb', fly, 1.4);
    this.h.say('arianna', TEXT.kite.run.up, 1.8);
    await this.h.wait(1.8);
    if (!this.h.live()) return;
    // the gust: the kite swoops into the big tree; the string goes slack
    audio.whoosh(0.7);
    audio.noise({ dur: 0.9, vol: 0.08, type: 'bandpass', freq: 700, to: 300 });
    const inTree = this.treeSpot();
    this.frameOn(() => [...this.body(her), inTree.clone().setY(inTree.y + 0.6), inTree.clone().setY(0)], 52);
    this.setMode('gust', inTree, 1.7);
    await this.h.until(() => !this.h.live() || this.mode === 'tree');
    if (!this.h.live()) return;
    her.rest = 'idle';
    her.play('look_up', 1, 0.3);
    if (this.spool) this.spool.visible = false;
    this.face(her, inTree.x, inTree.z);
    this.h.kit.fx.burst(inTree.clone(), 0x7fcf6a, 22);
    audio.pop(0.7);
    await this.h.wait(0.9);
    if (!this.h.live()) return;
    this.h.done(index);
    await this.h.talk(TEXT.kite.run.gust);
    her.play('idle', 1, 0.3);
    d?.play('idle', 1, 0.3);
  }

  /** Where the kite hangs in the tree: on its front (the side the camera sees), a little west of the middle, low
   *  enough (about 2.9 m up on the real tree) that the shake shot has her, Dad and the kite big in one picture. */
  private treeSpot() {
    const tr = this.tree, y = Math.min(tr.top - 2.5, tr.y0 + (tr.top - tr.y0) * 0.3);
    return new THREE.Vector3(tr.x - 0.5, y, tr.z + this.treeR(y) * 0.92 + 0.15);
  }

  /**
   * Where she shakes the tree (south-west of it, facing it: side-on to the shake shot's camera, so the push reads)
   * and where Dad stands (west of the tree, looking up at the kite: his face toward the camera).
   */
  private shakeSpots() {
    const tr = this.tree, a = THREE.MathUtils.degToRad(-50), r = tr.collider + 0.12;   // her hands on the lowest tier
    const her = { x: tr.x + Math.sin(a) * r, z: tr.z + Math.cos(a) * r };
    const b = THREE.MathUtils.degToRad(-80), rd = tr.collider + 1.2;
    const dad = { x: tr.x + Math.sin(b) * rd, z: tr.z + Math.cos(b) * rd };
    return { her, dad };
  }

  /** Where the things shaken out land: a step in front of her, on the camera's side (clear of the bench). */
  private landSpot(i: number) {
    const { her } = this.shakeSpots();
    const az = THREE.MathUtils.degToRad(SHAKE_AZ);
    const side = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
    return new THREE.Vector3(her.x + Math.sin(az) * 1.0, 0, her.z + Math.cos(az) * 1.0).addScaledVector(side, (i - 1.5) * 0.3);
  }

  /**
   * The shake shot: from the south-south-east, low (16 degrees down), as close as fits her and Dad (feet to over the
   * head), the kite in the tree and where things land, between the quest strip and the big button.
   */
  private shakeShot(): CamPose {
    const { her, dad } = this.shakeSpots(), k = this.treeSpot();
    const az = THREE.MathUtils.degToRad(SHAKE_AZ), side = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
    const pts: THREE.Vector3[] = [
      new THREE.Vector3(her.x, 0, her.z), new THREE.Vector3(her.x, 1.5, her.z),
      new THREE.Vector3(dad.x, 0, dad.z), new THREE.Vector3(dad.x, DAD_H + 0.2, dad.z),
      // his body and arms, not only his middle, so he is not cut by the edge
      new THREE.Vector3(dad.x, 1.0, dad.z).addScaledVector(side, -0.5), new THREE.Vector3(dad.x, 1.0, dad.z).addScaledVector(side, 0.5),
      k.clone().add(new THREE.Vector3(-0.45, 0.6, 0)), k.clone().add(new THREE.Vector3(0.45, -0.5, 0)),
      this.landSpot(0), this.landSpot(3),
    ];
    return this.fit(pts, SHAKE_AZ, 16, 40);
  }

  /**
   * A pose that looks at `pts` from azimuth `azDeg` (0: from the south), `pitchDeg` down, as close as fits them all in
   * the picture between the quest strip (and a line said over a head) and the big button.
   */
  private fit(pts: THREE.Vector3[], azDeg: number, pitchDeg: number, fov: number): CamPose {
    const st = this.h.stage, play = st.playRect(), W = st.width, H = st.height;
    const top = play.y + 96, bottom = Math.max(play.y + play.h, H * 0.8), M = 24;
    const cam = this.fitCam;
    cam.fov = fov;
    cam.aspect = W / Math.max(1, H);
    cam.near = 0.1;
    cam.far = 200;
    cam.updateProjectionMatrix();
    const az = THREE.MathUtils.degToRad(azDeg), pitch = THREE.MathUtils.degToRad(pitchDeg);
    const back = new THREE.Vector3(Math.sin(az) * Math.cos(pitch), Math.sin(pitch), Math.cos(az) * Math.cos(pitch));
    const look = new THREE.Vector3();
    for (const p of pts) look.add(p);
    look.divideScalar(Math.max(1, pts.length));
    const v = new THREE.Vector3();
    const box = (d: number) => {
      cam.position.copy(look).addScaledVector(back, d);
      cam.lookAt(look);
      cam.updateMatrixWorld();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) {
        v.copy(p).project(cam);
        const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      return { x0, x1, y0, y1 };
    };
    let d = 8;
    for (let it = 0; it < 4; it++) {
      // as close as fits (the box's size), then move the look so the box sits in the middle of the room
      let lo = 2, hi = 40;
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2, b = box(m);
        if (b.x1 - b.x0 <= W - 2 * M && b.y1 - b.y0 <= bottom - top) hi = m; else lo = m;
      }
      d = hi;
      const b = box(d);
      const pxPerM = H / (2 * d * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
      const dx = ((b.x0 + b.x1) / 2 - W / 2) / pxPerM, dy = ((b.y0 + b.y1) / 2 - (top + bottom) / 2) / pxPerM;
      const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = new THREE.Vector3().crossVectors(right, back.clone().negate()).normalize();
      look.addScaledVector(right, dx).addScaledVector(up, -dy);
    }
    return { pos: look.clone().addScaledVector(back, d), look: look.clone(), fov, shift: 0 };
  }

  /** The tree wobbles (its tiers sway, the top most): on a copy of the town block's material while the shake is on. */
  private wobbleOn(on: boolean) {
    if (!on) {
      for (const w of this.wob) w.mesh.material = w.was;
      this.wob = [];
      return;
    }
    if (this.wob.length || !this.h.town.usingModel) return;
    const tr = this.tree, block = this.h.town.scene.getObjectByName('block_ne');
    if (!block) return;
    const tree = new THREE.Vector4(tr.x, tr.z, tr.y0, tr.top);
    block.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material) || !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
      m.updateMatrixWorld(true);
      if (!m.matrixWorld.equals(new THREE.Matrix4())) return;   // the town's blocks are in world space
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uWob = this.wobU;
        sh.uniforms.uTree = { value: tree };
        sh.vertexShader = 'uniform vec3 uWob;\nuniform vec4 uTree;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            float hh = (transformed.y - uTree.z) / max(0.1, uTree.w - uTree.z);
            vec2 dq = transformed.xz - uTree.xy;
            float rr = max(0.5, ${tr.R0.toFixed(3)} * (1.0 - clamp(hh, 0.0, 1.0))) + 0.6;
            if (hh > -0.04 && hh < 1.25 && dot(dq, dq) < rr * rr) { float k = clamp(hh, 0.0, 1.25); transformed.xz += uWob.xy * (k * k); }
          }`);
      };
      mat.customProgramCacheKey = () => 'kite-tree-wobble';
      this.wob.push({ mesh: m, was: m.material });
      m.material = mat;
    });
    this.log.push('wobble:' + this.wob.length);
  }

  /** A push: the tree sways away from her and back a few times. */
  private wobble() {
    this.wobT = 0;
  }

  private updateWobble(dt: number) {
    this.wobT += dt;
    const { her } = this.shakeSpots(), tr = this.tree;
    const away = new THREE.Vector2(tr.x - her.x, tr.z - her.z).normalize();
    const a = this.wobT < 1.6 ? 0.22 * Math.exp(-this.wobT * 2.6) * Math.sin(this.wobT * 15) : 0;
    this.wobU.value.set(away.x * a, away.y * a, 0);
  }

  async shake(index: number) {
    await this.arrive();
    if (!this.h.live()) return;
    this.take();
    const her = this.her, d = this.dad;
    const spot = this.treeSpot();
    if (this.mode !== 'tree' && this.mode !== 'gust') { this.setMode('tree'); if (this.kite) this.kite.position.copy(spot); }
    const { her: hs, dad: ds } = this.shakeSpots();
    this.frameOn(() => [...this.body(her), ...this.body(d), spot.clone().setY(spot.y + 0.6)], 60);
    this.wobbleOn(true);
    await Promise.all([this.walk(her, hs, 2.8), d ? this.walk(d, ds, 2.6) : null]);
    if (!this.h.live()) return;
    this.face(her, this.tree.x, this.tree.z);
    if (d) { this.face(d, spot.x, spot.z); d.play('look_up', 1, 0.3); }
    // the camera comes down low and to the side: her push, Dad, the kite and what falls out all big in one picture
    this.shot = this.shakeShot();
    const n = TEXT.kite.tree.fall.length;
    for (let i = 0; i <= n; i++) {
      await this.button('q:kite_shake', '🌳', TEXT.kite.tree.button);
      if (!this.h.live()) return;
      this.log.push('shake' + (i + 1));

      her.rest = 'shake_tree';
      her.play('shake_tree', 1, 0.15);
      const push = packEvent('shake_tree', 'push') ?? 0.27, push2 = packEvent('shake_tree', 'push2') ?? 0.87;
      await this.h.wait(push);
      this.rustle(0.8);
      this.wobble();
      await this.h.wait(Math.max(0.05, push2 - push));
      if (!this.h.live()) return;
      this.rustle(1);
      this.wobble();
      if (i < n) this.drop(i);
      else { this.setMode('fall', undefined, 1.4); audio.whoosh(1.3); }
      await this.h.wait(0.3);
      her.rest = 'idle';
      her.play('idle', 1, 0.3);
      await this.h.wait(i < n ? 1.0 : 0.2);
      if (!this.h.live()) return;
    }
    await this.h.until(() => !this.h.live() || this.mode === 'her');
    if (!this.h.live()) return;
    if (this.spool) this.spool.visible = true;
    this.h.say('arianna', TEXT.kite.tree.kite, 1.8);
    her.play('cheer', 1, 0.3);
    d?.play('clap', 1, 0.3);
    await this.h.wait(1.6);
    if (!this.h.live()) return;
    this.shot = null;
    this.wobbleOn(false);
    this.h.done(index);
    her.play('idle', 1, 0.3);
    d?.play('idle', 1, 0.3);
  }

  /** The kite held up in front of her (the sail above her head). */
  private herKitePos() {
    const her = this.her, y = her.yaw;
    return her.object.position.clone().add(new THREE.Vector3(Math.sin(y) * 0.12, 1.5, Math.cos(y) * 0.12));
  }

  /** The tree shakes: leaves fly from its front and the kite wiggles. */
  private rustle(k: number) {
    const tr = this.tree;
    for (let i = 0; i < 3; i++) {
      const a = (Math.random() - 0.5) * 1.6, y = tr.y0 + 0.6 + Math.random() * (tr.top - tr.y0) * 0.6;
      const r = this.treeR(y);
      this.h.kit.fx.burst(new THREE.Vector3(tr.x + Math.sin(a) * r, y, tr.z + Math.cos(a) * r), i % 2 ? 0x6cc35a : 0x9be07a, Math.round(10 * k));
    }
    this.wiggle = 0.6;
    audio.noise({ dur: 0.35, vol: 0.09 * k, type: 'highpass', freq: 2400, to: 1200 });
  }

  /** Something that is not the kite falls out of the tree: a ball, a sock, an acorn (onto Dad's head), a duck. */
  private drop(i: number) {
    const kind = ['ball', 'sock', 'acorn', 'duck'][i] ?? 'ball';
    let o: THREE.Object3D | null = null;
    if (kind === 'ball' || kind === 'duck') o = this.parkProps?.getObjectByName(kind)?.clone(true) ?? null;
    else o = makeProp(this.qa, kind === 'sock' ? 'sock_1' : 'acorn');
    if (!o) o = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: kind === 'duck' ? 0xffe27a : 0xe8484e }));
    const size = kind === 'duck' ? 1.0 : kind === 'acorn' ? 2.4 : kind === 'ball' ? 2.0 : 1.8;
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(size);
    o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    const tr = this.tree, d = this.dad;
    let start: THREE.Vector3, v: THREE.Vector3;
    if (kind === 'acorn' && d) {
      // from the branches right above Dad's head
      const p = d.object.position;
      start = new THREE.Vector3(p.x + 0.03, DAD_H + 2.6, p.z - 0.03);
      v = new THREE.Vector3(0, 0, 0);
    } else {
      // out of the tree's front onto the lawn between her and Dad
      const y = tr.y0 + 1.4 + i * 0.4, a = i % 2 ? -0.25 : 0.2;
      start = new THREE.Vector3(tr.x + Math.sin(a) * this.treeR(y), y, tr.z + Math.cos(a) * this.treeR(y));
      const land = this.landSpot(i);
      const T = 0.85;
      v = new THREE.Vector3((land.x - start.x) / T, (0 - start.y + 0.5 * 9.8 * T * T) / T, (land.z - start.z) / T);
    }
    o.position.copy(start);
    this.h.town.scene.add(o);
    this.things.push(o);
    const floor = kind === 'ball' ? 0.065 * size : kind === 'duck' ? 0 : 0.02;
    this.drops.push({ o, v, w: new THREE.Vector3(kind === 'duck' ? 2 : 6, 0, kind === 'duck' ? 1 : 4), rest: false, floor, kind, t: 0, said: false, size });
    audio.pop(1.6 - i * 0.15);
    this.log.push('drop:' + kind);
  }

  /** A drop came down: the quip that goes with it. */
  private landed(dr: Drop) {
    if (dr.said) return;
    dr.said = true;
    const fall = TEXT.kite.tree.fall;
    if (dr.kind === 'ball') { this.h.say('arianna', fall[0], 1.6); audio.boing(0.4); }
    else if (dr.kind === 'sock') this.h.say('arianna', fall[1], 1.6);
    else if (dr.kind === 'acorn') {
      audio.boing(0.8);
      this.h.say('dad', fall[2], 1.8);
      if (this.dad) this.h.kit.fx.burst(this.dad.object.position.clone().setY(DAD_H + 0.1), 0xffe27a, 14);
    } else if (dr.kind === 'duck') {
      audio.squeak(0.7);
      setTimeout(() => audio.squeak(0.9), 160);
      const at = this.screen(dr.o.position.clone().setY(0.5));
      if (at) this.hint.good(at.x, at.y - 30, fall[3]);
    }
  }

  async clouds(index: number) {
    await this.arrive();
    if (!this.h.live()) return;
    this.take();
    const her = this.her, d = this.dad;
    if (this.mode !== 'her') this.setMode('her');
    if (this.spool) this.spool.visible = true;
    // back onto the lawn; the kite up into the sky
    this.frameOn(() => [...this.body(her), ...this.body(d)]);
    await Promise.all([this.walk(her, SKY_SPOT, 2.8), d ? this.walk(d, DAD_SKY, 2.6) : null]);
    if (!this.h.live()) return;
    const hp = her.object.position;
    const K = new THREE.Vector3(hp.x, SKY_Y, hp.z - SKY_AHEAD);
    this.face(her, K.x, K.z);
    if (d) { this.face(d, K.x, K.z); d.play('look_up', 1, 0.4); }
    her.rest = 'kite_hold';
    her.play('kite_hold', 1, 0.3);
    this.setMode('up', K, 1.8);
    audio.whoosh(0.9);
    this.kx = K.x;
    this.skyX = K.x;
    this.steer = { on: false, x0: 0, k0: K.x, target: K.x };
    await this.h.wait(0.5);
    this.skyWant = 1;
    await this.h.until(() => !this.h.live() || (this.sky > 0.98 && this.mode === 'sky'));
    if (!this.h.live()) return;
    // the cloud game: drag left and right
    this.passed = 0;
    this.h.count(`0/${CLOUDS}`);
    const st = this.h.stage;
    this.capture({
      down: (_id, x) => { this.steer.on = true; this.steer.x0 = x; this.steer.k0 = this.steer.target; this.hint.done(); },
      move: (_id, x) => { if (this.steer.on) this.steer.target = THREE.MathUtils.clamp(this.steer.k0 + (x - this.steer.x0) * (5.2 / Math.max(200, st.width)), K.x - 3, K.x + 3); },
      up: () => { this.steer.on = false; },
    });
    this.spawnRing(0);
    this.dragHint();
    await this.h.until(() => !this.h.live() || this.passed >= CLOUDS);
    this.capture(null);
    this.hint.set(null);
    if (!this.h.live()) return;
    this.h.count(null);
    this.log.push('clouds:done');
    // down again to the two of them; Dad cheers
    await this.h.wait(0.9);
    this.skyWant = 0;
    d?.play('cheer', 1, 0.3);
    audio.jingle();
    await this.h.until(() => !this.h.live() || this.sky < 0.02);
    if (!this.h.live()) return;
    this.frameOn(() => [...this.body(her), ...this.body(d)]);
    this.h.done(index);
    await this.h.talk(TEXT.kite.clouds.after);
  }

  private dragHint() {
    this.hint.set({ at: () => this.kiteScreen(), gesture: 'drag', dx: this.dragDx(), dy: 0, ring: false, idle: 3, now: true });
  }

  private kiteScreen() {
    const k = this.kite;
    if (!k || this.mode !== 'sky') return null;
    const s = this.screen(k.position);
    return s ? { x: s.x, y: s.y + 40 } : null;
  }

  /** Which way the hand drags: toward the next ring. */
  private dragDx() {
    const r = this.rings.find((q) => !q.done);
    const dx = r ? r.x - this.kx : 0;
    return Math.abs(dx) < 0.3 ? 90 : Math.sign(dx) * 110;
  }

  private skyK() {
    const hp = this.her.object.position;
    return new THREE.Vector3(this.kx, SKY_Y, hp.z - SKY_AHEAD);
  }

  private spawnRing(n: number) {
    const o = cloudRing();
    o.scale.setScalar(0.01);
    const K = this.skyK();
    // a ring that was missed comes round again nearer the kite (after two misses straight at it)
    const x = THREE.MathUtils.lerp(this.her.object.position.x + RING_X[n % RING_X.length], this.kx, Math.min(1, this.misses * 0.5));
    o.position.set(x, SKY_Y, K.z - RING_FAR);
    this.h.town.scene.add(o);
    this.things.push(o);
    this.rings.push({ o, x, z: K.z - RING_FAR, t: 0, fade: 0, done: false, passed: false });
    if (this.hint.current) this.dragHint();
  }

  private updateRings(dt: number) {
    const K = this.skyK();
    for (const r of this.rings) {
      r.t += dt;
      if (r.done) {
        // it floats on past the kite and puffs away
        r.fade -= dt;
        r.z += RING_V * dt;
        r.o.position.z = r.z;
        r.o.scale.setScalar(RING_SIZE * Math.max(0.001, r.fade / 0.45));
        if (r.fade <= 0) r.o.removeFromParent();
        continue;
      }
      // it grows in far away, then floats toward the kite
      r.o.scale.setScalar(RING_SIZE * Math.min(1, r.t / 0.6));
      const before = r.z;
      r.z += RING_V * dt;
      r.o.position.set(r.x, SKY_Y + Math.sin(r.t * 1.3) * 0.12, r.z);
      r.o.rotation.z = Math.sin(r.t * 0.7) * 0.15;
      // near the kite the wind helps a little
      if (K.z - r.z < 7 && K.z - r.z > 0) this.steer.target += (r.x - this.steer.target) * Math.min(1, dt * 0.6);
      if (before < K.z && r.z >= K.z) {
        r.done = true;
        r.fade = 0.45;
        r.passed = Math.abs(this.kx - r.x) < RING_HIT;
        if (r.passed) {
          this.passed++;
          this.misses = 0;
          this.h.count(`${this.passed}/${CLOUDS}`);
          audio.ding(1 + this.passed * 0.08);
          audio.sparkle(0.12);
          this.h.kit.fx.burst(new THREE.Vector3(r.x, SKY_Y, K.z), 0xfff2a8, 26);
          const s = this.kiteScreen();
          if (s) this.hint.good(s.x, s.y - 110, this.passed >= CLOUDS ? 'YAY!' : '+1');
          this.log.push('ring:' + this.passed);
          if (this.passed < CLOUDS) this.spawnRing(this.passed);
        } else {
          // round again: the same ring comes back from the far side; the hand shows the way
          this.log.push('ring:miss');
          this.misses++;
          audio.whoosh(1.5);
          this.spawnRing(this.passed);
          this.dragHint();
        }
      }
    }
    this.rings = this.rings.filter((r) => !r.done || r.fade > 0);
  }

  // ------------------------------------------------------------------ every frame
  frame(dt: number) {
    this.cam.update(dt);
    const d = this.dad;
    d?.update(dt);
    for (const [a, yaw] of this.faces) {
      if (a.moving) continue;
      if (a.turnTo(yaw, dt, 8) < 0.01) this.faces.delete(a);
    }
    this.modeT += dt;
    this.wiggle = Math.max(0, this.wiggle - dt);
    if (this.mode === 'sky') {
      this.kx += (this.steer.target - this.kx) * damp(6, dt);
      this.updateRings(dt);
    }
    this.placeKite(dt);
    this.placeSpool();
    this.updateDrops(dt);
    // the sky view: the park camera blends up to behind the kite and back
    const before = this.sky;
    this.sky += (this.skyWant > this.sky ? 1 : -1) * dt / 1.3;
    this.sky = THREE.MathUtils.clamp(this.sky, Math.min(before, this.skyWant), Math.max(before, this.skyWant));
    this.skyX += (this.kx - this.skyX) * damp(3, dt);
    this.shotK = THREE.MathUtils.clamp(this.shotK + (this.shot ? 1 : -1) * dt / 0.9, 0, 1);
    if (this.wob.length) this.updateWobble(dt);
    const t = this.h.town;
    if (this.onFoot && this.focus && t.park) t.questFocus = t.park.view(this.focus(), this.focusPx);
    if (this.beatView) t.questView = this.beatView;
    else if (this.sky > 0.001) t.questView = this.skyPose();
    else if (this.shotK > 0.001) t.questView = this.shotPose();
    else t.questView = null;
    this.hint.update(dt);
  }

  /** The held shot, eased in from the park view (and back out when it is let go). */
  private shotPose(): CamPose {
    const b = this.h.town.questBase, k = this.shotK * this.shotK * (3 - 2 * this.shotK);
    if (this.shot) this.shotLast = this.shot;
    const s = this.shotLast!;
    const pos = b.pos.clone().lerp(s.pos, k);
    this.clearTree(pos);
    return { pos, look: b.look.clone().lerp(s.look, k), fov: b.fov + (s.fov - b.fov) * k, shift: b.shift * (1 - k) };
  }
  private shotLast: CamPose | null = null;

  private skyPose(): CamPose {
    const b = this.h.town.questBase;
    const K = this.skyK();
    const pos = new THREE.Vector3(this.skyX, SKY_Y - 1.4, K.z + 5.4);
    const look = new THREE.Vector3(this.skyX + (this.kx - this.skyX) * 0.5, SKY_Y + 0.7, K.z - 6);
    const k = this.sky * this.sky * (3 - 2 * this.sky);
    const at = b.pos.clone().lerp(pos, k);
    at.y += Math.sin(Math.PI * k) * 3.5;   // up over the tree on the way, not past its side
    this.clearTree(at);
    return { pos: at, look: b.look.clone().lerp(look, k), fov: b.fov + (52 - b.fov) * k, shift: b.shift * (1 - k) };
  }

  /** The kite each frame: in Dad's hands, in hers, trailing, climbing, in the sky, in the gust, in the tree, falling. */
  private placeKite(dt: number) {
    const k = this.kite;
    if (!k) return;
    const her = this.her, d = this.dad;
    const u = Math.min(1, this.modeT / Math.max(0.01, this.dur)), e = u * u * (3 - 2 * u);
    let strung = false;
    k.visible = true;
    switch (this.mode) {
      case 'dad':
        if (!d) { k.visible = false; break; }
        k.position.copy(this.handOf(d, 'R')).add(new THREE.Vector3(0, 0.5, 0));
        k.rotation.set(-0.1, d.yaw, 0.2);
        break;
      case 'her':
        k.position.lerp(this.herKitePos(), Math.min(1, dt * 8));
        k.rotation.set(-0.15, her.yaw, 0);
        break;
      case 'trail': {
        // behind her, rising as she runs
        const p = her.object.position, y = her.yaw;
        const go = Math.min(1, this.modeT / 1.4);
        const want = p.clone().add(new THREE.Vector3(-Math.sin(y), 0, -Math.cos(y)).multiplyScalar(1.2 + 2.6 * go)).setY(1.6 + 3.0 * go);
        k.position.lerp(want, Math.min(1, dt * 6));
        this.aim(k, p, 0.5, 0);
        strung = true;
        break;
      }
      case 'climb': case 'up': {
        const p = this.from.clone().lerp(this.to, e);
        p.x += Math.sin(this.modeT * 1.7) * 0.25;
        p.y += Math.sin(this.modeT * 2.3) * 0.15;
        k.position.copy(p);
        // its face mostly to the south (the camera), turned a little toward her
        const hp = her.object.position;
        k.rotation.set(-0.45, Math.atan2(hp.x - k.position.x, hp.z - k.position.z) * 0.3, Math.sin(this.modeT * 2.1) * 0.25, 'YXZ');
        strung = true;
        if (this.mode === 'up' && u >= 1 && this.dur > 1) { this.mode = 'sky'; this.modeT = 0; this.log.push('kite:sky'); }
        break;
      }
      case 'sky': {
        const K = this.skyK();
        k.position.set(this.kx, K.y + Math.sin(this.modeT * 2.0) * 0.18, K.z);
        // its face (+Z) toward her and the camera, leaning into the steering
        k.rotation.set(-0.3, 0, THREE.MathUtils.clamp((this.steer.target - this.kx) * -0.5, -0.6, 0.6));
        strung = true;
        break;
      }
      case 'gust': {
        // a loop down into the tree
        const p = this.from.clone().lerp(this.to, e);
        p.y += Math.sin(u * Math.PI) * 1.5;
        p.x += Math.sin(u * Math.PI * 2) * 0.8;
        k.position.copy(p);
        k.rotation.set(-0.3, 0.3, u * Math.PI * 3);
        strung = u < 0.5;
        if (u >= 1) { this.mode = 'tree'; this.modeT = 0; this.log.push('kite:tree'); }
        break;
      }
      case 'tree':
        k.rotation.set(-0.2, 0.1, 0.5 + (this.wiggle > 0 ? Math.sin(this.modeT * 40) * 0.2 * this.wiggle : 0));
        break;
      case 'fall': {
        // flutters down into her hands
        const p = this.from.clone().lerp(this.herKitePos(), e);
        p.x += Math.sin(u * Math.PI * 3) * 0.5 * (1 - u);
        k.position.copy(p);
        k.rotation.set(-0.15, her.yaw * e, Math.sin(u * 9) * 0.6 * (1 - u));
        if (u >= 1) { this.mode = 'her'; this.modeT = 0; this.log.push('kite:caught'); }
        break;
      }
      case 'home': {
        if (!d) break;
        const p = this.from.clone().lerp(this.handOf(d, 'R').add(new THREE.Vector3(0, 0.5, 0)), e);
        k.position.copy(p);
        k.rotation.set(-0.1, d.yaw, 0.2 + (1 - e) * 0.4);
        if (u >= 1) { this.mode = 'dad'; this.modeT = 0; }
        break;
      }
    }
    this.placeString(strung);
  }

  /** The kite's face (+Z) toward a point, tilted back. */
  private aim(k: THREE.Object3D, at: THREE.Vector3, tilt: number, roll: number) {
    k.rotation.set(-tilt, Math.atan2(at.x - k.position.x, at.z - k.position.z), roll, 'YXZ');
  }

  /** The string from her right hand up to the kite's bridle. */
  private placeString(on: boolean) {
    const s = this.string, k = this.kite;
    if (!s || !k) return;
    s.visible = on;
    if (!on) return;
    const a = this.handOf(this.her, 'R'), b = k.position;
    s.position.copy(a).add(b).multiplyScalar(0.5);
    s.scale.set(1, Math.max(0.01, a.distanceTo(b)), 1);
    s.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  }

  private placeSpool() {
    const s = this.spool;
    if (!s || !s.visible) return;
    s.position.copy(this.handOf(this.her, 'L'));
    s.rotation.set(0, this.her.yaw, 0);
  }

  private updateDrops(dt: number) {
    for (const dr of this.drops) {
      dr.t += dt;
      if (dr.rest) {
        // the duck waddles off and is gone
        if (dr.kind === 'duck' && dr.t > 1.0) {
          dr.o.position.x += dt * 0.9;
          dr.o.position.z -= dt * 0.4;
          dr.o.rotation.set(0, Math.atan2(0.9, -0.4), Math.sin(dr.t * 12) * 0.12);
          if (dr.t > 3.5) dr.o.scale.setScalar(dr.size * Math.max(0.001, 1 - (dr.t - 3.5) / 0.5));
        }
        continue;
      }
      dr.v.y -= 9.8 * dt;
      dr.o.position.addScaledVector(dr.v, dt);
      dr.o.rotation.x += dr.w.x * dt;
      dr.o.rotation.z += dr.w.z * dt;
      // the acorn: off Dad's head
      if (dr.kind === 'acorn' && this.dad && dr.v.y < 0 && dr.o.position.y <= DAD_H + 0.03) {
        dr.o.position.y = DAD_H + 0.03;
        dr.v.set(0.8, 2.0, 0.6);
        this.landed(dr);
        dr.kind = 'acorn_off';
        continue;
      }
      if (dr.o.position.y <= dr.floor) {
        dr.o.position.y = dr.floor;
        if (Math.abs(dr.v.y) > 1.6 && dr.kind !== 'duck') {
          dr.v.set(dr.v.x * 0.4, Math.abs(dr.v.y) * 0.3, dr.v.z * 0.4);
        } else {
          dr.rest = true;
          dr.t = 0;
          dr.o.rotation.set(0, dr.kind === 'duck' ? 0 : dr.o.rotation.y, 0);
        }
        if (!dr.kind.endsWith('_off')) this.landed(dr);
      }
    }
  }

  /** A speaker's head in the world (Dad; the rest are the town adapter's). */
  head(who: Who): THREE.Vector3 | null {
    if (who === 'dad' && this.dad) return this.dad.object.position.clone().setY(DAD_H + 0.15);
    return null;
  }

  describe() {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const k = this.kite;
    return {
      mode: this.mode,
      kite: k ? { x: r2(k.position.x), y: r2(k.position.y), z: r2(k.position.z), screen: this.screen(k.position) } : null,
      dad: this.dad ? { x: r2(this.dad.object.position.x), z: r2(this.dad.object.position.z) } : null,
      button: this.wantBtn?.id ?? null,
      sky: r2(this.sky),
      passed: this.passed,
      rings: this.rings.map((r) => ({ x: r2(r.x), z: r2(r.z), done: r.done })),
      kx: r2(this.kx),
      beat: this.beatOn,
      focus: this.h.town.questFocus ? { x: r2(this.h.town.questFocus.x), z: r2(this.h.town.questFocus.z), zoom: r2(this.h.town.questFocus.zoom), park: this.h.town.park?.view() ?? null } : null,
      cam: this.cam.describe(),
      log: this.log.slice(-16),
    };
  }

  dispose() {
    if (this.h.kit.input.capture) this.capture(null);
    this.cam.stop();
    this.h.stage.container.classList.remove('q-cine');
    const t = this.h.town;
    t.questView = null;
    t.questFoot = false;
    t.questFocus = null;
    this.wobbleOn(false);
    this.hint.set(null);
    this.hint.root.remove();
    for (const o of this.things) o.removeFromParent();
    this.things = [];
    if (this.dad) { this.dad.object.removeFromParent(); freeObject(this.dad.object); }
    this.dad = null;
  }
}
