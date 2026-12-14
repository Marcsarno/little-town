// The home's quest adapter (docs/QUESTS.md): runs quest steps in the house and the yard. It owns the
// quest's things in the 3D world (the bouncing arrow, props, the crumb trail, socks, the snore) and the
// quest DOM (ui.ts: strip, "!", speech bubbles, the way pointer, the reward card), and the keepsake shelf.
//
// Every thing she has to tap is in the play rect under the strip: the "!" and the people are on screen when
// she can see them, socks are tapped where they are (or she just walks into them), and the speech bubbles
// take a tap anywhere. The only button it adds is one quest button in the home's thumb-zone pair
// (HomeScene decides the pair, so there are never more than two).
import * as THREE from 'three';
import { audio } from '../../core/audio';
import type { ModelAsset } from '../../core/models';
import { save } from '../../core/save';
import type { Stage } from '../../core/stage';
import type { Hud } from '../../ui/hud';
import type { ActionLook } from '../../ui/hud';
import type { Actor } from '../actor';
import type { Baxter } from '../baxter';
import type { World } from '../collision';
import type { Family } from '../family';
import { REACH, type FamilyId } from '../family-data';
import type { Fx } from '../fx';
import type { HouseData } from '../house-data';
import type { Player } from '../player';
import type { StationSystem } from '../stations/system';
import { addPackClips } from '../clip-pack';
import { totalStars } from '../stars';
import { questById } from './defs';
import { quests, stripFor } from './manager';
import { loadQuestProps, makeProp, propsNeeded, sock, SOCK_COLORS } from './props';
import { KeepsakeShelf } from './shelf';
import { TEXT, type Line } from './text';
import type { Place3, QuestDef, QuestScene, Ref, Reward, StepDef, Who } from './types';
import { QuestUi } from './ui';

export interface HomeQuestDeps {
  scene: THREE.Scene;
  house: THREE.Object3D;
  data: HouseData;
  world: World;
  fx: Fx;
  player: Player;
  baxter: Baxter;
  elf: Actor;
  family: Family | null;
  stations: StationSystem;
  stage: Stage;
  hud: Hud;
  camera: () => THREE.Camera;
  /** A station, a view, a together-action, bedtime or the title screen is on: quests wait. */
  busy: () => boolean;
  poke: (o: THREE.Object3D) => void;
  elfFound: () => boolean;
  /** Find Gumdrop as a tap on him does (the elf hunt's own find; already found: just the tap). */
  findElf: () => void;
}

const FAMILY: Who[] = ['mom', 'dad', 'lilah', 'djadju', 'babcia'];
const isFamily = (w: Who): w is FamilyId => FAMILY.includes(w);

/** How near (m, floor) she must come to give something to a person (a seated one is farther away). */
const giveReach = (w: Who) => (isFamily(w) ? REACH[w] + 0.15 : 1.1);

/** Where the five socks hide (socks quest): a joke each. `on` a person (head) or a fixed point. */
export const SOCK_SPOTS: { id: keyof typeof TEXT.socks.find; at?: [number, number, number]; rot?: [number, number, number]; on?: FamilyId }[] = [
  { id: 'piano', at: [2.96, 0.585, 3.28], rot: [0, 1.2, 0] },
  { id: 'fridge', at: [3.72, 0.92, -5.16], rot: [1.25, 0, 0.2] },
  { id: 'tree', at: [2.1, 1.0, -4.4], rot: [1.3, 0.3, 0] },
  { id: 'plant', at: [9.95, 0.5, 5.36], rot: [0, 0.6, 0] },
  // on Lilah's head (she is small, so her head is in the play rect from anywhere; a grown-up's is up under the strip)
  { id: 'head', on: 'lilah', at: [-1.5, 3.5, 0.2] },   // fallback (no Lilah model): Baxter's bed
];
const SOCK_REACH = 0.95;
const HEAD_SOCK: FamilyId = 'lilah';

/** The cookie quest: Gumdrop sits on the back of the armchair, right behind Dad, for the burp. */
const ELF_BURP_SPOT = { pos: [1.86, 0.82, -2.66] as [number, number, number], yaw: -0.72 };
/** The snore quest: Djadju asleep in the yellow armchair; Dad reads at the kitchen table meanwhile. */
const DJADJU_CHAIR = { x: 1.58, z: -2.28, yaw: -0.72, clip: 'sit', seat: 0.45, asleep: true };
const DAD_KITCHEN = { x: 5.45, z: -3.74, yaw: 0, clip: 'read_sit', seat: 0.47 };
const DJADJU_UP = { x: 1.25, z: -1.75, yaw: -0.5, clip: 'idle' };

interface Wait { test: () => boolean; res: () => void }
interface Find { id: string; o: THREE.Object3D; got: boolean; on: FamilyId | null; reach: number; tw: number }
interface Puff { s: THREE.Sprite; v: THREE.Vector3; age: number; life: number; size: number }
interface Crumb { o: THREE.Object3D; p: THREE.Vector3; eaten: number; passed: number }

/** A canvas sprite texture with a glyph (Zzz letters, the smell's wavy line). */
function glyphTexture(draw: (g: CanvasRenderingContext2D) => void) {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class HomeQuests implements QuestScene {
  readonly where = 'home';
  readonly ui: QuestUi;
  readonly shelf: KeepsakeShelf;
  private live = true;
  private t = 0;
  private asset: ModelAsset | null = null;
  private assetDone = false;
  private assetP: Promise<ModelAsset | null> | null = null;
  private waits: Wait[] = [];
  /** Every line said here, latest last (tests). */
  private said: string[] = [];
  private stripText: { text: string; icon: string } | null = null;
  private count: string | null = null;
  private v = new THREE.Vector3();
  private arrow: THREE.Group;
  /** What the guide points at now (null: nothing). */
  private guide: (() => Place3 | null) | null = null;
  private talking: { res: () => void; t: number; who: Who } | null = null;
  private quip: { who: Who; text: string; t: number } | null = null;
  private offering: { def: QuestDef; res: () => void; walking: boolean } | null = null;
  private button: { look: ActionLook; press: () => void } | null = null;
  private stationWant: { id: string; variant?: string; label?: string; icon: string; res: () => void } | null = null;
  private elfWant: (() => void) | null = null;
  private carried: THREE.Object3D | null = null;
  private finds: Find[] = [];
  private crumbs: Crumb[] = [];
  private crumbEaten = 0;
  private crumbEnd: THREE.Vector3 | null = null;
  /** The quest world now set up for (quest id + step), so it is made once. */
  private worldKey = '';
  private hat: THREE.Object3D | null = null;
  private plate: { quest: THREE.Object3D; house: THREE.Object3D | null } | null = null;
  private belly = 0;
  private tummy: THREE.Mesh | null = null;
  private tummyR = 0.05;
  private sleepZ: (() => THREE.Vector3 | null)[] = [];
  private snoring = false;
  private snoreT = 0;
  private steam = false;
  private puffs: Puff[] = [];
  private zTex = glyphTexture((g) => {
    g.font = '900 52px ui-rounded, Arial Rounded MT Bold, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#fff';
    g.strokeText('Z', 32, 34);
    g.fillStyle = '#7a8cff';
    g.fillText('Z', 32, 34);
  });
  private smellTex = glyphTexture((g) => {
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    for (let x = 6; x <= 58; x += 2) g.lineTo(x, 32 + Math.sin(x / 6) * 10);
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = '#ffb36b';
    g.stroke();
  });
  private zMat = new THREE.SpriteMaterial({ map: this.zTex, transparent: true, depthWrite: false, toneMapped: false });
  private smellMat = new THREE.SpriteMaterial({ map: this.smellTex, transparent: true, depthWrite: false, toneMapped: false });

  constructor(private d: HomeQuestDeps) {
    this.ui = new QuestUi(d.stage);
    this.shelf = new KeepsakeShelf(d.house, d.scene);
    this.arrow = this.makeArrow();
    d.scene.add(this.arrow);
    d.stations.onDone = (id) => this.stationDone(id);
    // the props file only when a quest is on, or a keepsake is on the shelf (then it is let go at once)
    if (save.quests.active || save.quests.keepsakes.length) void this.ready().then(() => {
      if (!this.live) return;
      this.shelf.fill(this.asset);
      if (!save.quests.active) propsNeeded(false, d.scene);
    });
  }

  /** Load the props (or decide on the stand-ins) once. */
  private ready() {
    if (!this.assetP) {
      propsNeeded(true);
      this.assetP = loadQuestProps().then((a) => {
        this.asset = a;
        this.assetDone = true;
        return a;
      });
    }
    return this.assetP;
  }

  private prop(name: string) {
    return makeProp(this.asset, name);
  }

  // ------------------------------------------------------------------ waiting on game time
  private until(test: () => boolean) {
    return new Promise<void>((res) => this.waits.push({ test, res }));
  }

  private wait(s: number) {
    const end = this.t + s;
    return this.until(() => this.t >= end);
  }

  /** f(k) once a frame for `dur` seconds of game time, k 0..1 (ends on exactly 1). */
  private async anim(dur: number, f: (k: number) => void) {
    const t0 = this.t;
    f(0);
    while (this.live && this.t - t0 < dur) {
      await this.until(() => true);   // the next frame
      f(Math.min(1, (this.t - t0) / dur));
    }
    f(1);
  }

  private idle() {
    return this.until(() => !this.d.busy());
  }

  // ------------------------------------------------------------------ QuestScene
  strip(text: string | null, icon = '') {
    this.stripText = text === null ? null : { text, icon };
    if (text === null) this.count = null;
  }

  wayTo(where: string | null) {
    // a step in the town or a place: the pointer shows the way out (the front door; the garage for a drive)
    if (!where || where === 'home') { this.guide = null; return; }
    const door = this.d.data.doors?.find((x) => (where === 'town' ? x.id.startsWith('garage') : x.id === 'front')) ?? this.d.data.doors?.[0];
    this.guide = door ? () => ({ at: new THREE.Vector3(door.pos[0], 1.6, door.pos[1]), floor: this.d.world.nearestFree(door.pos[0], door.pos[1]), name: `door:${door.id}` }) : null;
  }

  offer(def: QuestDef | null): Promise<void> | null {
    if (!def) { this.offering = null; return null; }
    return new Promise<void>((res) => (this.offering = { def, res, walking: false }));
  }

  async talk(lines: Line[]) {
    for (const [who, text] of lines) {
      if (!this.live) return;
      await this.idle();
      this.quip = null;
      const p = this.d.player;
      p.locked = true;
      if (this.d.family) {
        this.d.family.quiet = true;
        this.d.family.faceHer(isFamily(who) ? [who] : []);
      }
      this.ui.showSay(who, text);
      this.said.push(text);
      audio.pop(who === 'arianna' ? 1.5 : 1.1, 0.12);
      await new Promise<void>((res) => (this.talking = { res, t: 0, who }));
      this.ui.hideSay();
    }
    this.talking = null;
    this.d.player.locked = false;
    if (this.d.family) {
      this.d.family.quiet = false;
      this.d.family.faceHer([]);
    }
  }

  /** A line she says by herself that goes away on its own (no tap needed). */
  private say(who: Who, text: string, secs = 2.2) {
    if (this.talking) return;
    this.quip = { who, text, t: secs };
    this.said.push(text);
    this.ui.showSay(who, text, true);
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'home') return null;
    return this.step(def, step, index);
  }

  /** The step's job is done: saved now (a reload moves on), then its joke. */
  private done(def: QuestDef, index: number) {
    quests.stepDone(def.id, index);
    audio.ding(1.2);
    this.guide = null;
  }

  private async step(def: QuestDef, step: StepDef, index: number) {
    await this.ready();
    if (!this.live) return;
    this.setWorld(def, index);
    this.setCarry(step.carry ?? null);
    this.count = null;
    if (step.say) await this.talk(step.say);
    switch (step.kind) {
      case 'station': await this.doStation(def, step, index); break;
      case 'give': await this.doGive(def, step, index); break;
      case 'act': await this.doAct(def, step, index); break;
      case 'find': await this.doFind(def, step, index); break;
      case 'goto': {
        this.guide = () => this.place(step.to!);
        await this.until(() => this.near(step.to!, step.radius ?? 1.2));
        this.done(def, index);
        break;
      }
      case 'custom':
        if (step.custom === 'crumbs') await this.doCrumbs(def, index);
        else if (step.custom === 'thief') await this.doThief(def, index);
        else this.done(def, index);
        break;
      default:
        this.done(def, index);   // a kind this scene does not know: never stuck
    }
    if (!this.live) return;
    if (step.after && !(step.kind === 'give' || step.kind === 'act')) await this.talk(step.after);
  }

  // ------------------------------------------------------------------ step kinds
  private async doStation(def: QuestDef, step: StepDef, index: number) {
    const st = this.d.stations.get(step.station!);
    if (!st) { this.done(def, index); return; }
    this.guide = () => ({ at: st.focus.clone().setY(st.focus.y + 0.5), floor: { x: st.entry.pos[0], z: st.entry.pos[1] }, name: `station:${st.id}` });
    await new Promise<void>((res) => (this.stationWant = { id: st.id, variant: step.variant, label: step.button, icon: step.icon, res }));
    this.stationWant = null;
    this.done(def, index);
    await this.idle();
  }

  private stationDone(id: string) {
    const w = this.stationWant;
    if (w && w.id === id) w.res();
  }

  /** The station button's quest look (HomeScene asks, for the button and to start it with the variant). */
  stationQuest(id: string) {
    const w = this.stationWant;
    return w && w.id === id ? { variant: w.variant, label: w.label, icon: w.icon } : null;
  }

  private async doGive(def: QuestDef, step: StepDef, index: number) {
    const to = step.to!;
    const who = (to as { person: Who }).person;
    this.guide = () => this.place(to);
    await this.until(() => !this.d.busy() && !this.talking && this.near(to, giveReach(who)));
    this.guide = null;
    // hand it over: she turns to them, the thing flies into their hands
    const p = this.d.player;
    p.locked = true;
    const tgt = this.place(to);
    if (tgt) p.actor.yaw = Math.atan2(tgt.floor.x - p.pos.x, tgt.floor.z - p.pos.z);
    const thing = this.carried;
    this.setCarry(null);
    if (thing && tgt) {
      this.d.scene.add(thing);
      thing.scale.setScalar(thing.name === 'cookie' ? 1.3 : 1);
      thing.rotation.set(0, 0, 0);
      const from = thing.position.copy(p.pos).setY(0.75).clone();
      const end = tgt.at.clone().setY(Math.max(0.5, tgt.at.y - 0.55));
      await this.anim(0.4, (k) => thing.position.lerpVectors(from, end, k).setY(thing.position.y + Math.sin(Math.PI * k) * 0.3));
      this.d.fx.burst(end, 0xfff2a8, 16);
      this.d.scene.remove(thing);
    }
    audio.pop(1.3, 0.2);
    p.locked = false;
    this.done(def, index);
    await this.custom(step.custom ?? '', step.after ?? []);
  }

  private async doAct(def: QuestDef, step: StepDef, index: number) {
    const to = step.to!;
    this.guide = () => this.place(to);
    await new Promise<void>((res) => {
      this.button = { look: { icon: step.icon, label: step.button ?? step.strip, kind: 'quest' }, press: res };
    });
    this.button = null;
    this.guide = null;
    this.done(def, index);
    await this.custom(step.custom ?? '', step.after ?? []);
  }

  /** The quest button shows (HomeScene asks every frame): near the act step's person, nothing else going on. */
  questButton(): ActionLook | null {
    const b = this.button;
    if (!b || this.d.busy() || this.talking) return null;
    const def = this.activeDef(), a = save.quests.active;
    const step = def && a ? def.steps[a.step] : null;
    if (!step?.to || !this.near(step.to, step.radius ?? 1.6)) return null;
    return b.look;
  }

  pressButton() {
    if (!this.questButton()) return false;
    this.button?.press();
    return true;
  }

  private async doFind(def: QuestDef, step: StepDef, index: number) {
    const n = step.count ?? this.finds.length;
    this.count = `${save.quests.active?.got.length ?? 0}/${n}`;
    this.guide = () => {
      const left = this.finds.filter((f) => !f.got);
      if (!left.length) return null;
      const p = this.d.player.pos;
      let best = left[0], bd = Infinity;
      for (const f of left) {
        const w = this.findPos(f);
        const dd = Math.hypot(w.x - p.x, w.z - p.z);
        if (dd < bd) { bd = dd; best = f; }
      }
      const w = this.findPos(best);
      return { at: w.clone().setY(w.y + 0.3), floor: this.d.world.nearestFree(w.x, w.z), name: `sock:${best.id}` };
    };
    await this.until(() => (save.quests.active?.got.length ?? 0) >= n);
    await this.wait(0.6);
    this.done(def, index);
  }

  private findPos(f: Find) {
    return f.o.getWorldPosition(new THREE.Vector3());
  }

  /** A hidden thing is found (a tap on it, or she walked into it): it hops to her, the counter goes up. */
  private async collect(f: Find) {
    if (f.got) return;
    f.got = true;
    quests.found(f.id);
    const got = save.quests.active?.got.length ?? 0;
    this.count = `${got}/${this.finds.length}`;
    audio.squeak(1.3);
    audio.sparkle(0.08);
    const lines = TEXT.socks.find[f.id as keyof typeof TEXT.socks.find];
    if (lines) this.say(lines[0][0] as Who, lines[0][1]);
    const from = this.findPos(f);
    this.d.fx.burst(from, 0xfff2a8, 14);
    this.d.scene.attach(f.o);
    await this.anim(0.5, (k) => {
      const to = this.d.player.pos.clone().setY(0.8);
      f.o.position.lerpVectors(from, to, k).setY(f.o.position.y + Math.sin(Math.PI * k) * 0.5);
      f.o.scale.setScalar(1 - k * 0.7);
    });
    f.o.removeFromParent();
    void this.d.player.actor.playOnce('pickup');
  }

  // ------------------------------------------------------------------ the cookie quest's bits
  private async doCrumbs(def: QuestDef, index: number) {
    if (!this.crumbs.length) this.layCrumbs();
    const end = this.crumbEnd!;
    this.guide = () => {
      const p = this.d.player.pos;
      // the crumb a couple of metres ahead of her along the trail
      let near = 0, nd = Infinity;
      this.crumbs.forEach((c, i) => { const dd = Math.hypot(c.p.x - p.x, c.p.z - p.z); if (dd < nd) { nd = dd; near = i; } });
      const ahead = this.crumbs[Math.min(this.crumbs.length - 1, near + 6)] ?? null;
      const at = ahead ? ahead.p : end;
      return { at: at.clone().setY(0.35), floor: { x: at.x, z: at.z }, name: 'crumbs' };
    };
    await this.until(() => !this.d.busy() && Math.hypot(this.d.player.pos.x - end.x, this.d.player.pos.z - end.z) < 1.6);
    this.done(def, index);
  }

  /** Crumbs from Dad's plate on the coffee table to wherever Gumdrop is hiding today. */
  private layCrumbs() {
    const w = this.d.world;
    const plate = this.d.house.getObjectByName('cookie_plate');
    const startP = plate ? plate.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(-1, 0, -3.3);
    const start = w.nearestFree(startP.x, startP.z + 0.6);
    const e = this.d.elf.object.position;
    const goal = w.nearestFree(e.x, e.z);
    const pts = [start, ...w.path(start, goal)];
    this.crumbEnd = new THREE.Vector3(goal.x, 0, goal.z);
    let k = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = i === 1 ? 0 : 0.28 - (k % 1); s < len; s += 0.28) {
        const t = s / len;
        const side = Math.sin(k * 2.7) * 0.09;
        const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
        const p = new THREE.Vector3(a.x + (b.x - a.x) * t + nx * side, 0.004, a.z + (b.z - a.z) * t + nz * side);
        const o = this.prop('crumb');
        o.position.copy(p);
        o.rotation.y = k * 1.7;
        o.scale.setScalar(1.3 + (k % 3) * 0.25);
        this.d.scene.add(o);
        this.crumbs.push({ o, p, eaten: 0, passed: 0 });
        k++;
      }
    }
  }

  /** Baxter follows her along the trail and eats it up behind her. */
  private updateCrumbs(dt: number) {
    if (!this.crumbs.length) return;
    const b = this.d.baxter.pos, p = this.d.player.pos;
    let herIdx = 0, hd = Infinity;
    this.crumbs.forEach((c, i) => { const dd = Math.hypot(c.p.x - p.x, c.p.z - p.z); if (dd < hd) { hd = dd; herIdx = i; } });
    for (const [i, c] of this.crumbs.entries()) {
      if (c.eaten > 0) {
        c.eaten += dt;
        c.o.scale.setScalar(Math.max(0.01, 1.3 * (1 - c.eaten / 0.25)));
        if (c.eaten > 0.25) c.o.visible = false;
        continue;
      }
      if (i < herIdx - 1) c.passed += dt;
      if (Math.hypot(c.p.x - b.x, c.p.z - b.z) < 0.45 || c.passed > 2.5) {
        c.eaten = 1e-3;
        this.crumbEaten++;
        if (this.crumbEaten % 3 === 1) audio.tone({ freq: 220 + Math.random() * 60, to: 160, dur: 0.07, vol: 0.06, type: 'square', lp: 900 });
        if (this.crumbEaten === 4) this.say(...TEXT.cookies.crumbs.quips[0]);
      }
    }
  }

  private clearCrumbs() {
    for (const c of this.crumbs) c.o.removeFromParent();
    this.crumbs = [];
    this.crumbEnd = null;
  }

  private async doThief(def: QuestDef, index: number) {
    this.clearCrumbs();
    this.guide = () => {
      const e = this.d.elf.object.position;
      return { at: e.clone().setY(e.y + 0.42), floor: this.d.world.nearestFree(e.x, e.z), name: 'gumdrop' };
    };
    await new Promise<void>((res) => {
      this.elfWant = res;
      // found already today: tapping him, or standing right by him, counts
      void this.until(() => this.d.elfFound() && !this.d.busy() && this.near({ person: 'gumdrop' }, 1.0)).then(() => { if (this.elfWant === res) res(); });
    });
    this.elfWant = null;
    this.sleepZ = this.sleepZ.filter((f) => f !== this.elfHead);
    this.done(def, index);
    await this.wait(0.8);
  }

  /** The home's elf was found or tapped (HomeScene tells us). */
  onElf() {
    this.elfWant?.();
  }

  private elfHead = () => {
    const e = this.d.elf.object.position;
    return this.d.elf.object.visible ? new THREE.Vector3(e.x, e.y + 0.3, e.z) : null;
  };

  // ------------------------------------------------------------------ the jokes after a hand-over / a button
  private async custom(name: string, after: Line[]) {
    const f = this.d.family;
    switch (name) {
      case 'cookie_burp': {
        // Dad munches; Gumdrop pops up on the back of his chair and burps glitter; Dad sees no elf at all
        const cookie = this.prop('cookie');
        const hand = f?.actorOf('dad')?.model.getObjectByName('socket_hand_R');
        if (hand) { cookie.scale.setScalar(1 / Math.max(0.5, hand.getWorldScale(new THREE.Vector3()).x)); hand.add(cookie); }
        await this.talk(after.slice(0, 1));
        const elf = this.d.elf;
        elf.object.position.set(...ELF_BURP_SPOT.pos);
        elf.yaw = ELF_BURP_SPOT.yaw;
        elf.rest = 'pose_sit';
        elf.play('pose_sit');
        this.d.fx.burst(elf.object.position.clone().setY(ELF_BURP_SPOT.pos[1] + 0.2), 0xffffff, 10);
        await this.wait(0.5);
        // the burp
        audio.tone({ freq: 140, to: 70, dur: 0.45, vol: 0.12, type: 'sawtooth', lp: 500 });
        audio.sparkle(0.12);
        const at = elf.object.position.clone().setY(ELF_BURP_SPOT.pos[1] + 0.25);
        for (const c of [0xff7aa8, 0xffd34d, 0x7cc8ff, 0x8fe08a, 0xc79bff]) this.d.fx.burst(at, c, 10);
        this.belly = 0;
        await this.talk(after.slice(1));
        cookie.removeFromParent();
        break;
      }
      case 'sock_hat': {
        await this.talk(after.slice(0, 1));
        // Baxter trots up wearing the sixth sock like a hat
        const b = this.d.baxter;
        this.hat = sock(SOCK_COLORS[5]);
        const head = b.actor.model.getObjectByName('socket_head');
        if (head) {
          this.hat.scale.setScalar(1.3 / Math.max(0.3, head.getWorldScale(new THREE.Vector3()).x));
          this.hat.rotation.set(-0.3, 0, 0.3);
          this.hat.position.set(0, 0, 0);
          head.add(this.hat);
        }
        void b.celebrate();
        await this.talk(after.slice(1));
        break;
      }
      case 'lick': {
        // Baxter trots to Djadju's hand, sniffs and licks; Djadju giggles in his sleep
        const b = this.d.baxter, dj = f?.actorOf('djadju');
        if (dj) {
          b.follow = false;
          const fw = new THREE.Vector3(Math.sin(dj.yaw), 0, Math.cos(dj.yaw));
          const to = this.d.world.nearestFree(dj.object.position.x + fw.x * 0.5, dj.object.position.z + fw.z * 0.5);
          await Promise.race([b.actor.moveTo(to.x, to.z, 2.4, this.d.world), this.wait(3)]);
          b.actor.stop();
          b.actor.faceToward(dj.object.position.x, dj.object.position.z, 1, 100);
          await Promise.race([b.actor.playOnce('sniff'), this.wait(2)]);
          for (const [i, fq] of [760, 920, 840, 1000].entries()) audio.tone({ freq: fq, to: fq * 1.18, dur: 0.07, vol: 0.09, type: 'triangle', when: i * 0.09 });
          this.d.fx.burst(dj.object.position.clone().setY(1.0), 0xff9ec4, 14);
          void b.actor.playOnce('jump');
          b.follow = true;
        }
        await this.talk(after);
        break;
      }
      case 'wake': {
        // the smell reaches him: Djadju jumps up at once
        this.steam = false;
        this.snoring = false;
        this.sleepZ = [];
        f?.questPose('djadju', { ...DJADJU_UP });
        void f?.playOnce('djadju', 'cheer');
        this.d.fx.confettiAt(new THREE.Vector3(DJADJU_UP.x, 1.4, DJADJU_UP.z), 60);
        audio.boing(0.8);
        await this.talk(after);
        break;
      }
      default:
        await this.talk(after);
    }
  }

  // ------------------------------------------------------------------ the quest's world (made from the save, so a reload looks the same)
  private activeDef() {
    const a = save.quests.active;
    return a ? questById(a.id) : null;
  }

  /** Set up what the quest at this step needs in the house (idempotent; also after a reload). */
  private setWorld(def: QuestDef, step: number) {
    const key = `${def.id}:${step}`;
    if (key === this.worldKey) return;
    this.worldKey = key;
    const f = this.d.family;
    if (def.id === 'cookies') {
      // Dad's plate is empty (crumbs on it) until he has his cookie; Gumdrop is round and asleep until found
      if (step <= 3 && !this.plate) {
        const house = this.d.house.getObjectByName('cookie_plate');
        const q = this.prop('cookie_plate');
        const at = house ? house.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(-1, 0.395, -3.3);
        q.position.copy(at);
        for (let i = 0; i < 4; i++) {
          const c = this.prop('crumb');
          c.position.set(Math.cos(i * 1.9) * 0.05, 0.02, Math.sin(i * 1.9) * 0.05);
          q.add(c);
        }
        if (house) house.visible = false;
        this.d.scene.add(q);
        this.plate = { quest: q, house: house ?? null };
      }
      if (step <= 3) this.belly = 1;   // back to normal at the burp
      if (step <= 1 && !this.sleepZ.includes(this.elfHead)) this.sleepZ.push(this.elfHead);
    }
    if (def.id === 'socks' && step === 0 && !this.finds.length) this.hideSocks();
    if (def.id === 'snore') {
      if (step <= 3) {
        f?.questPose('djadju', { ...DJADJU_CHAIR });
        f?.questPose('dad', { ...DAD_KITCHEN });
        this.snoring = true;
        const head = () => f?.headOf('djadju') ?? null;
        if (!this.sleepZ.length) this.sleepZ.push(head);
      }
      this.steam = step === 3;
    }
  }

  /** Take every quest thing out of the house (the quest is over, or the scene goes). */
  private clearWorld() {
    this.worldKey = '';
    this.clearCrumbs();
    for (const f of this.finds) f.o.removeFromParent();
    this.finds = [];
    if (this.plate) {
      this.plate.quest.removeFromParent();
      if (this.plate.house) this.plate.house.visible = true;
      this.plate = null;
    }
    this.belly = 0;
    this.sleepZ = [];
    this.snoring = false;
    this.steam = false;
    this.setCarry(null);
    const f = this.d.family;
    f?.questPose('djadju', null);
    f?.questPose('dad', null);
  }

  private hideSocks() {
    const got = save.quests.active?.got ?? [];
    const f = this.d.family;
    SOCK_SPOTS.forEach((s, i) => {
      // quest_props.glb's sock_0..4 when the file has them, else the code stand-in
      const o = this.asset?.scene.getObjectByName(`sock_${i}`) ? makeProp(this.asset, `sock_${i}`) : sock(SOCK_COLORS[i]);
      o.name = `sock_${i}`;
      let on: FamilyId | null = null;
      const head = s.on ? f?.actorOf(s.on)?.model.getObjectByName('socket_head') : null;
      if (head) {
        // hanging over one ear
        on = s.on!;
        this.onHead(o, head);
      } else {
        const at = s.on ? (this.d.data.spawns.dog_bed ? [this.d.data.spawns.dog_bed[0], 0.12, this.d.data.spawns.dog_bed[2]] : s.at!) : s.at!;
        o.position.set(at[0], at[1], at[2]);
        if (s.rot) o.rotation.set(...s.rot);
        o.scale.setScalar(1.35);
        this.d.scene.add(o);
      }
      // walking into it counts within reach: a sock up on the tree or the fridge counts from the nearest floor
      const w = o.getWorldPosition(new THREE.Vector3()), fl = this.d.world.nearestFree(w.x, w.z);
      const reach = on ? 1.6 : Math.max(SOCK_REACH, Math.hypot(fl.x - w.x, fl.z - w.z) + 0.45);
      const item: Find = { id: s.id, o, got: got.includes(s.id), on, reach, tw: i * 0.37 };
      if (item.got) o.removeFromParent();
      this.finds.push(item);
    });
    // her model may still be loading: try her head again when she is there
    if (!f?.actorOf(HEAD_SOCK)) void this.until(() => !!f?.actorOf(HEAD_SOCK)).then(() => this.reseatHeadSock());
  }

  private reseatHeadSock() {
    const fi = this.finds.find((x) => x.id === 'head');
    const head = this.d.family?.actorOf(HEAD_SOCK)?.model.getObjectByName('socket_head');
    if (!fi || fi.got || !head) return;
    this.onHead(fi.o, head);
    fi.on = HEAD_SOCK;
  }

  /** A sock draped over one ear (sizes in metres whatever the bone's scale). */
  private onHead(o: THREE.Object3D, head: THREE.Object3D) {
    // across the top of the head (the hat socket), the foot flopping down over one ear: seen from above too
    const k = Math.max(0.01, head.getWorldScale(new THREE.Vector3()).x);
    o.scale.setScalar(1.35 / k);
    o.position.set(-0.07 / k, 0.0, 0);
    o.rotation.set(0.15, 0, -1.35);
    head.add(o);
  }

  /** She holds a prop (null: empty hands). Both-arms things use her `carry` clip. */
  private setCarry(name: string | null) {
    const a = this.d.player.actor;
    if (this.carried && this.carried.name === name) return;
    this.carried?.removeFromParent();
    this.carried = null;
    a.carry = null;
    if (!name) return;
    const o = this.prop(name);
    o.name = name;
    if (name === 'cookie') {
      const hand = a.model.getObjectByName('socket_hand_R');
      if (hand) { o.scale.setScalar(1.3 / Math.max(0.3, hand.getWorldScale(new THREE.Vector3()).x)); hand.add(o); }
      else { o.position.set(0.18, 0.62, 0.22); a.object.add(o); }
    } else {
      // in both arms in front of her
      o.position.set(0, 0.6, 0.24);
      a.object.add(o);
      a.carry = 'carry';
      void addPackClips(a, ['carry']);
    }
    this.carried = o;
  }

  // ------------------------------------------------------------------ where things are
  private place(ref: Ref): Place3 | null {
    const w = this.d.world;
    if ('person' in ref) {
      const who = ref.person;
      if (who === 'gumdrop') {
        const e = this.d.elf.object.position;
        return { at: e.clone().setY(e.y + 0.55), floor: w.nearestFree(e.x, e.z), name: 'gumdrop' };
      }
      if (who === 'baxter') {
        const b = this.d.baxter.pos;
        return { at: b.clone().setY(0.9), floor: { x: b.x, z: b.z }, name: 'baxter' };
      }
      if (who === 'arianna') return null;
      const a = this.d.family?.actorOf(who);
      const head = this.d.family?.headOf(who);
      if (!a || !head) return null;
      return { at: head.setY(head.y + 0.35), floor: { x: a.object.position.x, z: a.object.position.z }, name: who };
    }
    if ('station' in ref) {
      const st = this.d.stations.get(ref.station);
      return st ? { at: st.focus.clone().setY(st.focus.y + 0.5), floor: { x: st.entry.pos[0], z: st.entry.pos[1] }, name: `station:${st.id}` } : null;
    }
    // a spot: a house door by id, or any named thing of the house (house.json nodes: 'fridge', 'bathtub'...)
    const door = this.d.data.doors?.find((x) => x.id === ref.spot);
    if (door) return { at: new THREE.Vector3(door.pos[0], 1.6, door.pos[1]), floor: w.nearestFree(door.pos[0], door.pos[1]), name: `spot:${ref.spot}` };
    const o = this.d.house.getObjectByName(ref.spot);
    if (!o) return null;
    const box = new THREE.Box3().setFromObject(o);
    const c = box.getCenter(new THREE.Vector3());
    return { at: c.setY(box.max.y + 0.3), floor: w.nearestFree(c.x, c.z), name: `spot:${ref.spot}` };
  }

  private near(ref: Ref, r: number) {
    const p = this.place(ref);
    if (!p) return false;
    return Math.hypot(this.d.player.pos.x - p.floor.x, this.d.player.pos.z - p.floor.z) < r;
  }

  private toScreen(v: THREE.Vector3) {
    const q = v.clone().project(this.d.camera());
    return { x: ((q.x + 1) / 2) * this.d.stage.width, y: ((1 - q.y) / 2) * this.d.stage.height, behind: q.z > 1 };
  }

  /** The giver's head point (world) for the "!" and the bubbles. */
  private headOf(who: Who): THREE.Vector3 | null {
    if (who === 'gumdrop') { const e = this.d.elf.object.position; return new THREE.Vector3(e.x, e.y + 0.4, e.z); }
    if (who === 'baxter') { const b = this.d.baxter.pos; return new THREE.Vector3(b.x, 0.5, b.z); }
    if (who === 'arianna') { const p = this.d.player.pos; return new THREE.Vector3(p.x, 1.25, p.z); }
    return this.d.family?.headOf(who) ?? null;
  }

  // ------------------------------------------------------------------ taps
  /** A tap on the 3D view (column px). True when the quests used it. */
  tap(x: number, y: number): boolean {
    if (this.ui.cardOpen) return true;
    if (this.talking) {
      if (this.talking.t > 0.3) this.talking.res();
      return true;
    }
    const o = this.offering;
    if (o && !o.walking && !this.d.busy()) {
      const b = this.ui.bangBox();
      const inBang = b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
      if (inBang || this.onPerson(o.def.giver, x, y)) {
        void this.startOffer(o);
        return true;
      }
    }
    const act = this.activeDef();
    const a = save.quests.active;
    // the thief step: Gumdrop is small, so his whole 64 px box counts as a tap on him
    if (this.elfWant && !this.d.busy() && this.d.elf.object.visible) {
      const b = this.box(this.d.elf.object);
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        this.d.findElf();
        return true;
      }
    }
    if (act && a && act.steps[a.step]?.kind === 'find' && !this.d.busy()) {
      let best: Find | null = null, bd = Infinity;
      for (const f of this.finds) {
        if (f.got) continue;
        const bx = this.box(f.o);
        if (x < bx.x || x > bx.x + bx.w || y < bx.y || y > bx.y + bx.h) continue;
        const dd = Math.hypot(x - (bx.x + bx.w / 2), y - (bx.y + bx.h / 2));
        if (dd < bd) { bd = dd; best = f; }
      }
      if (best) { void this.collect(best); return true; }
    }
    return this.shelf.tap(x, y, this.d.camera(), this.d.stage.width, this.d.stage.height);
  }

  /** Is (x, y) on a person's figure on screen? */
  private onPerson(who: Who, x: number, y: number) {
    const a = isFamily(who) ? this.d.family?.actorOf(who) : null;
    if (!a) return false;
    const b = this.box(a.object);
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  /** A thing's touch box on screen: its projected box grown to at least 64 px round its middle. */
  box(o: THREE.Object3D, name = o.name) {
    const bb = new THREE.Box3().setFromObject(o);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const s = this.toScreen(this.v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z));
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(64, x1 - x0), h = Math.max(64, y1 - y0);
    return { x: cx - w / 2, y: cy - h / 2, w, h, name };
  }

  /** "!" tapped: she walks over to the giver (if she is not there yet), then the quest starts. */
  private async startOffer(o: { def: QuestDef; res: () => void; walking: boolean }) {
    o.walking = true;
    const p = this.d.player, a = p.actor, w = this.d.world;
    const tgt = this.place({ person: o.def.giver });
    if (tgt && Math.hypot(p.pos.x - tgt.floor.x, p.pos.z - tgt.floor.z) > 2.0) {
      p.scripted = true;
      const goal = w.nearestFree(tgt.floor.x + (p.pos.x - tgt.floor.x) * 0.2, tgt.floor.z + 1.2);
      const route = w.clearLine(p.pos, goal) ? [goal] : [...w.path(p.pos, goal), goal];
      for (const leg of route) {
        if (Math.hypot(p.pos.x - tgt.floor.x, p.pos.z - tgt.floor.z) < 1.5) break;
        await Promise.race([a.moveTo(leg.x, leg.z, p.walkSpeed * 1.3, w), this.wait(4)]);
      }
      a.stop();
      p.scripted = false;
    }
    if (!this.live) return;
    if (tgt) a.yaw = Math.atan2(tgt.floor.x - p.pos.x, tgt.floor.z - p.pos.z);
    audio.sparkle(0.1);
    this.offering = null;
    this.ui.placeBang(null);
    o.res();
  }

  // ------------------------------------------------------------------ the reward
  async reward(def: QuestDef, r: Reward) {
    this.guide = null;
    this.button = null;
    const d = this.d;
    await this.idle();
    const p = d.player;
    d.fx.confettiAt(p.pos.clone().setY(1.3), 120);
    audio.jingle();
    setTimeout(() => audio.sparkle(0.14), 400);
    void p.actor.playOnce('cheer');
    const card = this.ui.showCard({ title: def.title, replay: r.replay, stars: r.stars, bubbles: r.bubbles, keepName: r.keepsake ? def.keepName : null, keepIcon: def.keepIcon });
    const W = d.stage.width, play = d.stage.playRect();
    for (let i = 0; i < Math.min(5, r.stars); i++) d.hud.flyStar(W / 2 - 40 + i * 20, play.y + 150, 0.3 + i * 0.2);
    const counts = () => { if (this.live) d.hud.setCounts({ stars: totalStars(), squishies: save.squishies, day: save.day }); };
    setTimeout(counts, 1400);
    await card;
    counts();
    if (r.keepsake && this.shelf.ok) await this.flyKeepsake(r.keepsake);
    this.clearWorld();
    if (!save.quests.active) propsNeeded(false, d.scene);
  }

  /** The keepsake flies from her to its cubby and pops in. */
  private async flyKeepsake(id: string) {
    const to = this.shelf.slotOf(id);
    if (!to) return;
    const o = makeProp(this.asset, id, true);
    o.scale.setScalar(2);
    const from = this.d.player.pos.clone().setY(1.5);
    this.d.scene.add(o);
    const dur = Math.min(2.2, 0.8 + from.distanceTo(to) / 8);
    await this.anim(dur, (k) => {
      o.position.lerpVectors(from, to, k).setY(o.position.y + Math.sin(Math.PI * k) * 1.2);
      o.rotation.y = k * Math.PI * 4;
      o.scale.setScalar(2 - k * 0.75);
      if (Math.random() < 0.3) this.d.fx.burst(o.position.clone(), 0xfff2a8, 2);
    });
    o.removeFromParent();
    this.shelf.add(id, this.asset, true);
    this.d.fx.burst(to.clone().setY(to.y + 0.1), 0xfff2a8, 20);
    audio.ding(1.4);
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    if (!this.live) return;
    this.t += dt;
    const d = this.d;
    if (this.talking) this.talking.t += dt;
    for (const w of this.waits.slice()) if (w.test()) { this.waits.splice(this.waits.indexOf(w), 1); w.res(); }

    // walk-into finds
    const act = this.activeDef(), a = save.quests.active;
    const step = act && a ? act.steps[a.step] : null;
    if (step?.kind === 'find' && !d.busy()) {
      const p = d.player.pos;
      for (const f of this.finds) {
        if (f.got) continue;
        const w = this.findPos(f);
        if (Math.hypot(w.x - p.x, w.z - p.z) < f.reach) void this.collect(f);
        // a twinkle now and then, so a sock in a busy spot catches the eye
        f.tw -= dt;
        if (f.tw <= 0) { f.tw = 1.8; d.fx.burst(w.clone().setY(w.y + 0.08), 0xfff2a8, 4); }
      }
    }
    // a loaded save: the quest's world (the active step's) as soon as it is known
    if (act && a && this.assetDone) this.setWorld(act, a.step);

    this.updateCrumbs(dt);
    this.updateFx(dt);
    this.shelf.update(dt);
    this.updateUi(dt);
  }

  /**
   * Gumdrop's round tummy (cookie quest): a ball of his red suit on his front, between the spine and the chest
   * bones, so it sits right in any hiding pose. Big enough to read at play size.
   */
  private updateTummy() {
    const d = this.d, e = d.elf.object;
    const spine = d.elf.model.getObjectByName('spine'), chest = d.elf.model.getObjectByName('chest');
    const on = this.belly > 0 && !!spine && !!chest && e.visible;
    if (!on) { if (this.tummy) this.tummy.visible = false; return; }
    if (!this.tummy) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xd8333b, roughness: 0.65 }));
      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.1, 8, 32).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a2a26, roughness: 0.6 }));
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.12), new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.4 }));
      buckle.position.set(0, 0, 0.98);
      m.add(belt, buckle);
      m.name = 'quest_tummy';
      m.castShadow = true;
      this.tummy = m;
      this.d.scene.add(m);
      this.tummyR = Math.max(0.03, d.elf.measureHeight() * 0.13);
    }
    const t = this.tummy;
    const s = spine!.getWorldPosition(this.v), c = chest!.getWorldPosition(new THREE.Vector3());
    const up = c.clone().sub(s);
    const len = up.length() || 1;
    up.divideScalar(len);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(e.getWorldQuaternion(new THREE.Quaternion()));
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    const r = this.tummyR;
    t.position.copy(s).lerp(c, 0.35).addScaledVector(fwd, r * 0.55);
    t.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd));
    // a little breathing in his sleep
    const k = 1 + Math.sin(this.t * 2.2) * 0.04;
    t.scale.set(r * k, r * 0.92, r * k);
    t.visible = true;
  }

  private updateFx(dt: number) {
    this.updateTummy();
    // Zzz from sleepers (and the snore: a sound and the room's things shaking a little)
    if (this.sleepZ.length) {
      this.snoreT -= dt;
      if (this.snoreT <= 0) {
        this.snoreT = 1.3;
        for (const f of this.sleepZ) {
          const h = f();
          if (h) this.puff(this.zMat, h.clone().add(new THREE.Vector3(0.08, 0.05, 0)), new THREE.Vector3(0.3, 0.16, 0.12), this.snoring ? 0.3 : 0.16);
        }
        if (this.snoring) this.snore();
      }
    }
    // the pierogi smell: wavy lines rising off the plate she carries
    if (this.steam && this.carried && Math.random() < dt * 4) {
      const p = this.carried.getWorldPosition(new THREE.Vector3());
      this.puff(this.smellMat, p.setY(p.y + 0.15), new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.4, 0), 0.24);
    }
    for (const q of this.puffs) {
      q.age += dt;
      q.s.position.addScaledVector(q.v, dt);
      const k = q.age / q.life;
      q.s.scale.setScalar(q.size * Math.min(1, q.age * 5) * (1 + k * 0.5));
      q.s.material.opacity = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
    }
    for (const q of this.puffs.filter((x) => x.age >= x.life)) { q.s.removeFromParent(); q.s.material.dispose(); }
    this.puffs = this.puffs.filter((x) => x.age < x.life);
    // the arrow bounces over the thing to go to
    const g = this.arrow;
    const show = this.guideOn();
    const tgt = show ? this.guide!() : null;
    g.visible = !!tgt;
    if (tgt) {
      g.position.copy(tgt.at).setY(tgt.at.y + 0.12 + Math.abs(Math.sin(this.t * 4)) * 0.18);
      g.rotation.y += dt * 2.5;
    }
  }

  private puff(mat: THREE.SpriteMaterial, at: THREE.Vector3, v: THREE.Vector3, size: number) {
    if (this.puffs.length > 40) return;
    const s = new THREE.Sprite(mat.clone());
    s.userData.noOcclude = true;
    s.renderOrder = 12;
    s.position.copy(at);
    s.scale.setScalar(0.01);
    this.d.scene.add(s);
    this.puffs.push({ s, v, age: 0, life: 1.8, size });
  }

  /** One snore: a rumble she hears across the house (softer far away) and the living room's things wobble. */
  private snore() {
    const h = this.d.family?.headOf('djadju');
    if (!h) return;
    const dist = Math.hypot(h.x - this.d.player.pos.x, h.z - this.d.player.pos.z);
    const vol = Math.max(0.015, 0.09 * (1 - dist / 12));
    audio.noise({ dur: 0.7, vol, type: 'lowpass', freq: 420, to: 180 });
    audio.tone({ freq: 78, to: 62, dur: 0.7, vol: vol * 0.6, type: 'sawtooth', lp: 380 });
    for (const n of ['plant_living', 'cookie_plate', 'xmas_tree', 'floor_lamp']) {
      const o = this.d.house.getObjectByName(n);
      if (o && o.visible) this.d.poke(o);
    }
  }

  private guideOn() {
    return !!this.guide && !this.d.busy() && !this.talking && !this.ui.cardOpen && !this.offering;
  }

  private updateUi(_dt: number) {
    const d = this.d, ui = this.ui;
    if (d.hud.titleOpen) { ui.hideAll(); return; }
    const busy = d.busy();
    // the strip (hidden while a station's close-up is on: the station's own label says the same in the top band)
    ui.setStrip(busy || !this.stripText ? null : this.stripText.text, this.stripText?.icon ?? '', this.count);
    // the "!" over the giver
    const o = this.offering;
    let bang: { x: number; y: number } | null = null;
    if (o && !busy && !o.walking && (!isFamily(o.def.giver) || d.family?.shownNow(o.def.giver))) {
      const h = this.headOf(o.def.giver);
      if (h) {
        const s = this.toScreen(h.setY(h.y + 0.12));
        const play = d.stage.playRect();
        // a head just above the play rect (a tall grown-up near the top) still gets its "!" at the top edge
        if (!s.behind && s.x > 24 && s.x < d.stage.width - 24 && s.y > play.y - 90 && s.y < play.y + play.h) bang = { x: Math.max(40, Math.min(d.stage.width - 40, s.x + 44)), y: Math.max(play.y + 64, Math.min(play.y + play.h - 4, s.y + 34)) };   // beside the head: a hello bubble above it never covers the "!"
      }
    }
    ui.placeBang(bang);
    // a speech bubble over whoever talks
    if (this.quip) {
      this.quip.t -= _dt;
      if (this.quip.t <= 0 && !this.talking) { this.quip = null; ui.hideSay(); }
    }
    const who = this.talking?.who ?? this.quip?.who ?? null;
    if (who) {
      const h = this.headOf(who);
      const s = h ? this.toScreen(h.setY(h.y + 0.08)) : null;
      const on = s && !s.behind && s.x > 10 && s.x < d.stage.width - 10 && s.y > d.stage.playRect().y && s.y < d.stage.height;
      ui.placeSay(on ? s : null);
    }
    // the way pointer: off the screen or round a corner, a big arrow shows which way
    ui.placePointer(this.guideOn() ? this.pointerFor() : null);
  }

  /** Where the way pointer goes: toward the next corner of the path (a door), at the screen edge if that is off screen. */
  private pointerFor(): { x: number; y: number; angle: number } | null {
    const tgt = this.guide?.();
    if (!tgt) return null;
    const d = this.d, w = d.world, p = d.player.pos;
    const st = d.stage, play = st.playRect();
    const top = this.ui.stripBottom() + 36, bottom = play.y + play.h - 36, left = 36, right = st.width - 36;
    const aim = this.toScreen(tgt.at);
    const inView = !aim.behind && aim.x > left && aim.x < right && aim.y > top && aim.y < bottom;
    const dist = Math.hypot(tgt.floor.x - p.x, tgt.floor.z - p.z);
    const clear = dist < 1.5 || w.clearLine(p, tgt.floor);
    if (inView && clear) return null;   // the arrow over it is enough
    // the next corner of the way there (through the doorways)
    let way = tgt.floor;
    if (!clear) {
      // the path is worked out a few times a second, not every frame
      const key = `${tgt.floor.x.toFixed(1)},${tgt.floor.z.toFixed(1)}`;
      const c = this.pathCache;
      if (!c || c.key !== key || this.t - c.t > 0.3) {
        const path = w.path(p, tgt.floor);
        this.pathCache = { key, t: this.t, way: path.find((q) => Math.hypot(q.x - p.x, q.z - p.z) > 0.5) ?? tgt.floor };
      }
      way = this.pathCache!.way;
    }
    this.wayPoint = way;
    const her = this.toScreen(new THREE.Vector3(p.x, 0.6, p.z));
    const to = this.toScreen(new THREE.Vector3(way.x, 0.6, way.z));
    let dx = to.x - her.x, dy = to.y - her.y;
    if (to.behind) { dx = -dx; dy = -dy; }
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const onScreen = !to.behind && to.x > left && to.x < right && to.y > top && to.y < bottom;
    let r = onScreen ? Math.min(110, Math.max(70, len - 30)) : Infinity;
    // to the edge of the play rect (under the strip) along that line
    const lim = (lo: number, hi: number, u: number, c: number) => (u > 1e-6 ? (hi - c) / u : u < -1e-6 ? (lo - c) / u : Infinity);
    r = Math.min(r, lim(left, right, ux, her.x), lim(top, bottom, uy, her.y));
    const x = Math.max(left, Math.min(right, her.x + ux * r)), y = Math.max(top, Math.min(bottom, her.y + uy * r));
    return { x, y, angle: Math.atan2(uy, ux) };
  }

  private wayPoint: { x: number; z: number } | null = null;
  private pathCache: { key: string; t: number; way: { x: number; z: number } } | null = null;

  private makeArrow() {
    const g = new THREE.Group();
    g.name = 'quest_arrow';
    const m = new THREE.MeshBasicMaterial({ color: 0xff6fa0, depthTest: false, transparent: true, toneMapped: false });
    const rim = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, toneMapped: false, side: THREE.BackSide });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 20).rotateX(Math.PI).translate(0, 0.11, 0), m);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 14).translate(0, 0.31, 0), m);
    const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.27, 20).rotateX(Math.PI).translate(0, 0.115, 0), rim);
    const shaft2 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 14).translate(0, 0.31, 0), rim);
    for (const x of [cone2, shaft2]) { x.renderOrder = 30; x.userData.noOcclude = true; }
    for (const x of [cone, shaft]) { x.renderOrder = 31; x.userData.noOcclude = true; }
    g.add(cone2, shaft2, cone, shaft);
    g.visible = false;
    return g;
  }

  // ------------------------------------------------------------------ tests
  describe() {
    const d = this.d, cam = d.camera();
    const tgt = this.guideOn() ? this.guide!() : null;
    const arrow = tgt && this.arrow.visible ? this.toScreen(this.arrow.position) : null;
    const act = this.activeDef(), a = save.quests.active;
    const step = act && a ? act.steps[a.step] : null;
    return {
      strip: this.ui.stripText,
      stripBox: this.ui.strip.hidden ? null : (() => { const r = this.ui.strip.getBoundingClientRect(), c = d.stage.container.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; })(),
      bang: this.ui.bangBox(),
      offering: this.offering ? this.offering.def.id : null,
      say: this.ui.say.hidden ? null : { who: this.ui.sayWho, text: this.ui.sayText, quip: this.ui.sayQuip, box: this.ui.sayBox() },
      talking: !!this.talking,
      said: this.said.slice(-30),
      guide: tgt ? { name: tgt.name, at: { x: tgt.at.x, y: tgt.at.y, z: tgt.at.z }, floor: tgt.floor, screen: this.toScreen(tgt.at) } : null,
      arrow: arrow ? { x: arrow.x, y: arrow.y } : null,
      pointer: this.ui.pointerAt(),
      way: this.ui.pointerAt() ? this.wayPoint : null,
      button: this.questButton(),
      station: step?.kind === 'station' ? step.station : null,
      finds: this.finds.map((f) => ({ id: f.id, got: f.got, on: f.on, box: f.got ? null : this.box(f.o, f.id), at: f.got ? null : (() => { const w = this.findPos(f); return { x: w.x, y: w.y, z: w.z }; })() })),
      crumbs: { total: this.crumbs.length, eaten: this.crumbs.filter((c) => c.eaten > 0).length, end: this.crumbEnd ? { x: this.crumbEnd.x, z: this.crumbEnd.z } : null, pts: this.crumbs.filter((_, i) => i % 4 === 0).map((c) => ({ x: c.p.x, z: c.p.z })) },
      elfBox: this.d.elf.object.visible ? this.box(this.d.elf.object, 'gumdrop') : null,
      card: this.ui.cardOpen ? this.ui.card.textContent?.replace(/\s+/g, ' ').trim() ?? '' : null,
      cardBox: this.ui.cardOpen ? (() => { const r = this.ui.card.getBoundingClientRect(), c = d.stage.container.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; })() : null,
      carry: this.carried?.name ?? null,
      clip: d.player.actor.current,
      belly: this.belly,
      snoring: this.snoring,
      shelf: this.shelf.describe(cam, d.stage.width, d.stage.height),
      props: this.asset ? 'quest_props.glb' : 'stand-ins',
    };
  }

  /** Finish the line on show (a tap anywhere does the same). */
  next() {
    if (this.talking && this.talking.t > 0.3) { this.talking.res(); return true; }
    return false;
  }

  dispose() {
    this.live = false;
    this.waits = [];
    if (this.d.stations.onDone) this.d.stations.onDone = null;
    this.d.player.locked = false;
    this.d.player.actor.carry = null;
    if (this.d.family) { this.d.family.quiet = false; this.d.family.faceHer([]); }
    this.clearWorld();
    this.hat?.removeFromParent();
    for (const q of this.puffs) { q.s.removeFromParent(); q.s.material.dispose(); }
    this.puffs = [];
    this.arrow.removeFromParent();
    this.arrow.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    if (this.tummy) {
      this.tummy.removeFromParent();
      this.tummy.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
      this.tummy = null;
    }
    this.zMat.dispose(); this.smellMat.dispose(); this.zTex.dispose(); this.smellTex.dispose();
    this.shelf.group.removeFromParent();
    this.ui.dispose();
  }
}

/** The strip for the step she is on, for code outside the adapter (tests). */
export function stripNow() {
  const a = save.quests.active;
  const def = a ? questById(a.id) : null;
  const step = def && a ? def.steps[a.step] : null;
  return step ? stripFor(step, 'home').text : null;
}
