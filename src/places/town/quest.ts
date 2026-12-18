// The town's quest adapter (docs/QUESTS.md 3, docs/QUESTS_CODE.md): the strip under the top band, the way to
// wherever the next step is (the town's own where-to arrows), and the town's own quest parts:
//   - a giver by the road: Kayla on the sidewalk of the north road with the "!" (a tap starts the quest); the
//     car stops beside her and the camera frames them both while she talks;
//   - The Duck Parade (`ducks`): "Honk" (the one context button) calls four park ducks; they waddle in a line
//     behind the car (a gentle top speed), stop at every zebra crossing (the strip: "Wait for the ducks"), the
//     last one wanders to a house window once and a honk brings it back; at the pond they hop in one by one;
//   - Coach Theo's balls (`balls`): six big glowing tennis balls in town (four on roads, one in the pond that
//     pops out when she drives by, one hugged by Harper, who trades it for a high five); the arrows lead to the
//     nearest one left; a "!" over the tennis club's door while Coach Theo's quest is the one on offer;
//   - Kite Day (`kite`): Dad meets her at the park; the steps run on foot there (kite.ts);
//   - The Giant Squishy (`bigsquish`): Pippa by the squishy shop's door; the push, the chase, the pond (bigsquish.ts).
// Nothing can be failed: the ducks always catch up, every ball can be reached from a road.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { cloneModel, loadModel } from '../../core/models';
import { save } from '../../core/save';
import { angleDelta, damp } from '../../core/tween';
import { Actor } from '../../game/actor';
import { addPackClips } from '../../game/clip-pack';
import { AwayQuests } from '../../game/quests/away';
import { registerQuestScene } from '../../game/quests/adapters';
import { quests, stripFor } from '../../game/quests/manager';
import { questById } from '../../game/quests/defs';
import { loadQuestProps, makeProp } from '../../game/quests/props';
import { TEXT } from '../../game/quests/text';
import type { QuestDef, Reward, Who } from '../../game/quests/types';
import { LOOKS, makePerson } from '../../game/placeholder';
import { glowTexture } from './look';
import { FRIEND_HEIGHT, POND } from './park-data';
import { freeObject } from './park';
import { BigSquish } from './bigsquish';
import { KiteDay } from './kite';
import type { TownScene } from './scene';

type P = { x: number; z: number };

/** Kayla waits on the sidewalk south of the north road, facing it; the car stops on the lane beside her. */
export const KAYLA = { x: -17, z: -30.7, yaw: Math.PI };
export const KAYLA_CAR: P = { x: -17, z: -33.25 };
/** The ducks round her feet until they are called. */
const DUCK_HOME: P[] = [{ x: -18.3, z: -30.1 }, { x: -17.7, z: -29.7 }, { x: -16.3, z: -29.8 }, { x: -15.7, z: -30.2 }];
/** Where the parade ends: the north road beside the park's pond; Kayla runs along to the park fence. */
export const POND_CAR: P = { x: 15.5, z: -33.25 };
const KAYLA_POND = { x: 12.3, z: -30.5, yaw: Math.PI };
/** House windows a duckling likes to look into (the sky-blue house on the north road, the mint one on Main). */
const WINDOWS: P[] = [{ x: -11.3, z: -28.5 }, { x: -7.7, z: -28.5 }, { x: -11.6, z: -9.0 }, { x: -7.8, z: -9.0 }];
/** Harper on the sidewalk south of Main, hugging a ball; the car stops beside her. */
export const HARPER = { x: -9, z: 4.6, yaw: Math.PI };
export const HARPER_CAR: P = { x: -9, z: 1.75 };
/** The six balls: four on road lanes, one in the pond, one with Harper. */
export const BALLS: { id: string; kind: 'road' | 'pond' | 'harper'; x: number; z: number }[] = [
  { id: 'road_w', kind: 'road', x: -38, z: 1.75 },
  { id: 'road_n', kind: 'road', x: 1.75, z: -18 },
  { id: 'road_e', kind: 'road', x: 20, z: -1.75 },
  { id: 'road_s', kind: 'road', x: -1.75, z: 18 },
  { id: 'pond', kind: 'pond', x: POND.x - 1.1, z: POND.z - 0.5 },
  { id: 'harper', kind: 'harper', x: HARPER.x, z: HARPER.z },
];
const BALL_SIZE = 5;          // the 10 cm ball drawn 5x: about 50 cm, it reads from the driving camera
const BALL_REACH = 1.7;       // m from the car's middle
const POND_REACH = 10.5;      // driving by on the north road pops it out
const FIVE_REACH = 4.6;       // the "High five" button beside Harper
const GIVER_SEE = 10;         // the "!" over Kayla shows from this near
const DUCK_V = 3.2;           // m/s: a duck's best waddle
const DUCK_HURRY = 4.4;
const CAP = 3.0;              // the car's top speed with ducks behind (5.5 without)
const CAP_WAIT = 1.0;         // ...while they wait at a crossing, or are far behind
const GAP = 6.5;              // a duck farther than this behind its place: wait for the ducks
const CROSS_WAIT = 1.8;       // s at a zebra crossing
const SOFT_DX = 6;            // m: the crossing framing's reach across the screen from the car (the car stays whole)
const SOFT_DZ = 9;            // m: and up or down it
const KAYLA_TINT = { top: 0x6fa8dc, bottom: 0x3d4f8a, hair: 0x4a2e1e };
const HARPER_TINT = { top: 0x58b368, bottom: 0x58b368, hair: 0x8a5a34 };

/** The zebra crossings of the town (blender/town/roads.py zebras(): 8 m out on every arm of a junction). */
function crossings(): P[] {
  const out: P[] = [];
  for (const jx of [-55, 0, 55]) for (const jz of [-35, 0, 35]) {
    if (Math.abs(jx) === 55 && Math.abs(jz) === 35) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ex = jx + dx * 10, ez = jz + dz * 10;
      if (Math.abs(ex) > 56 || Math.abs(ez) > 36) continue;
      out.push({ x: jx + dx * 8, z: jz + dz * 8 });
    }
  }
  return out;
}

type DuckMode = 'home' | 'follow' | 'wait' | 'wander' | 'back' | 'edge' | 'hop' | 'swim';
interface Duck { o: THREE.Object3D; i: number; mode: DuckMode; t: number; hop: number; to: P | null; hurry: boolean }
interface Ball { id: string; kind: 'road' | 'pond' | 'harper'; o: THREE.Group; ball: THREE.Object3D; ring: THREE.Object3D; got: boolean; flying: number; t: number }

async function friend(id: 'kayla' | 'harper', tint: Partial<typeof LOOKS.arianna>, pack: string[]) {
  const h = FRIEND_HEIGHT[id];
  const defaults: Record<string, { speed?: number }> = {};
  for (const n of ['idle', 'walk', 'run', 'cheer', 'wave', 'look_around']) defaults[n] = n === 'walk' ? { speed: 0.8 } : n === 'run' ? { speed: 2.2 } : {};
  const a = await Actor.create(id, h, () => makePerson({ ...LOOKS.arianna, ...tint }, h), defaults);
  // the pack is being redone: a clip that is not there is skipped (play() falls back to idle)
  try { await addPackClips(a, pack); } catch (e) { console.warn(`[quests] ${id}: pack clips`, e); }
  return a;
}

/** The edge pointer's face in the town (px): the default 48 was easy to miss from the car. */
const TOWN_POINTER = 72;

export class TownQuests extends AwayQuests {
  private kit: ReturnType<TownScene['questKit']>;
  /** Where the where-to guide was set by the quest (tests). */
  guideTo: string | null = null;
  private holds = new Set<string>();
  private kayla: Actor | null = null;
  private kaylaP: Promise<Actor | null> | null = null;
  private harper: Actor | null = null;
  private harperP: Promise<Actor | null> | null = null;
  private harperBall: THREE.Object3D | null = null;
  private ducks: Duck[] = [];
  private ducksP: Promise<void> | null = null;
  private balls: Ball[] = [];
  private ballsP: Promise<void> | null = null;
  private trail: P[] = [];
  private trailLen = 0;
  private cross = crossings();
  private crossed = new Set<number>();
  private waitT = 0;
  private wandered = false;
  private wanderOn = false;
  private led = 0;
  private called = false;
  private five: (() => void) | null = null;
  private actionWant: { id: string; icon: string; label: string; press: () => void; on: () => boolean } | null = null;
  private doorBang: HTMLDivElement;
  private stripOver: { text: string; icon: string } | null = null;
  private target: (() => P | null) | null = null;
  private log: string[] = [];
  private honked = 0;
  private kite: KiteDay | null = null;
  private bs: BigSquish | null = null;
  private bsNoRings = false;

  constructor(private town: TownScene) {
    super('town', town.questKit().stage);
    this.kit = town.questKit();
    town.questTick = (dt) => this.update(dt);
    town.questHorn = () => this.onHorn();
    town.questAction = (id) => (id.startsWith('q:kite') ? this.kite?.action(id) : id.startsWith('q:bs') ? this.bs?.action(id) : this.actionWant && this.actionWant.id === id && this.actionWant.press());
    // the "!" over a place's door while its giver's quest is on offer (Coach Theo at the club): only a sign
    const b = document.createElement('div');
    b.className = 'q-bang q-door';
    b.hidden = true;
    b.textContent = '!';
    this.stage.container.insertBefore(b, this.stage.container.querySelector('.hud'));
    this.doorBang = b;
  }

  // ------------------------------------------------------------------ holding the car
  private hold(key: string, on: boolean) {
    if (on) this.holds.add(key); else this.holds.delete(key);
    this.town.questHold = this.holds.size > 0;
  }

  protected onTalk(on: boolean) {
    this.hold('talk', on);
    if (on && !this.town.questLook) {
      const w = this.talkingAt();
      if (w) this.town.questLook = w;
    } else if (!on && !this.holds.has('splash') && !this.holds.has('five')) this.town.questLook = null;
  }

  /** Who talks is where (for the camera while the car stands). */
  private talkingAt(): P | null {
    const a = quests.active?.id ?? quests.offered()?.def.id;
    if (a === 'ducks' && this.kayla) return { x: this.kayla.object.position.x, z: this.kayla.object.position.z };
    const pip = this.bs?.pippa;
    if (a === 'bigsquish' && pip && this.carDist(pip.object.position) < 12) return { x: pip.object.position.x, z: pip.object.position.z };
    return null;
  }

  // ------------------------------------------------------------------ people and things
  /** Kite Day's part (made when the quest is on in the town). */
  private kiteDay() {
    this.kite ??= new KiteDay({
      town: this.town, kit: this.kit, stage: this.stage,
      live: () => this.live,
      talk: (l) => this.talk(l),
      say: (w, t, s) => this.say(w, t, s),
      wait: (s) => this.wait(s),
      until: (f) => this.until(f),
      count: (c) => { this.count = c; },
      done: (i) => { const d = questById('kite'); if (d) this.done(d, i); },
    });
    return this.kite;
  }

  /** The Giant Squishy's part (made when it is on offer or on in the town). */
  private bigSquish() {
    this.bs ??= new BigSquish({
      town: this.town, kit: this.kit, stage: this.stage,
      live: () => this.live,
      talk: (l) => this.talk(l),
      say: (w, t, s) => this.say(w, t, s),
      wait: (s) => this.wait(s),
      until: (f) => this.until(f),
      anim: (d, f) => this.anim(d, f),
      count: (c) => { this.count = c; },
      done: (i) => { const d = questById('bigsquish'); if (d) this.done(d, i); },
      hold: (on) => this.hold('bs', on),
      target: (p, place) => {
        this.target = p ? () => p : null;
        if (place !== undefined) this.guideTo = place;
      },
    });
    return this.bs;
  }

  private bsOn() {
    return save.quests.active?.id === 'bigsquish';
  }

  /** Kite Day is on (its steps run on foot in the park). */
  private kiteOn() {
    return save.quests.active?.id === 'kite';
  }

  private loadKayla() {
    if (!this.kaylaP) this.kaylaP = friend('kayla', KAYLA_TINT, ['talk', 'clap', 'hand_up', 'nod']).then((a) => {
      if (!this.live) { freeObject(a.object); return null; }
      a.object.position.set(KAYLA.x, 0, KAYLA.z);
      a.yaw = KAYLA.yaw;
      a.object.rotation.y = a.yaw;
      this.town.scene.add(a.object);
      this.kayla = a;
      return a;
    }).catch((e) => { console.warn('[quests] Kayla could not be set up', e); return null; });
    return this.kaylaP;
  }

  private loadHarper() {
    if (!this.harperP) this.harperP = friend('harper', HARPER_TINT, ['high_five', 'jump', 'clap']).then(async (a) => {
      if (!this.live) { freeObject(a.object); return null; }
      a.object.position.set(HARPER.x, 0, HARPER.z);
      a.yaw = HARPER.yaw;
      a.object.rotation.y = a.yaw;
      this.town.scene.add(a.object);
      this.harper = a;
      return a;
    }).catch((e) => { console.warn('[quests] Harper could not be set up', e); return null; });
    return this.harperP;
  }

  /** The four ducks (the park's clay duck, a little big so they read from the car). */
  private loadDucks(at: P[]) {
    if (!this.ducksP) this.ducksP = loadModel('park_props').then((asset) => {
      if (!this.live) return;
      const src = asset ? cloneModel(asset).getObjectByName('duck') : null;
      for (let i = 0; i < 4; i++) {
        let o: THREE.Object3D;
        if (src) {
          o = src.clone(true);
          o.position.set(0, 0, 0);
          o.rotation.set(0, 0, 0);
        } else {
          // stand-in: a yellow duckling of two balls and a beak
          o = new THREE.Group();
          const m = new THREE.MeshStandardMaterial({ color: 0xffe066, roughness: 0.6 });
          const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), m);
          body.scale.set(1, 0.8, 1.3);
          body.position.y = 0.11;
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), m);
          head.position.set(0, 0.24, 0.1);
          head.name = 'duck_head';
          const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff9a3c }));
          beak.position.set(0, 0, 0.08);
          head.add(beak);
          o.add(body, head);
        }
        o.name = `quest_duck_${i}`;
        o.scale.setScalar(i === 3 ? 0.75 : 1.0);   // three ducks and a duckling
        o.traverse((n) => { if ((n as THREE.Mesh).isMesh) n.castShadow = true; });
        const p = at[i] ?? at[0];
        o.position.set(p.x, 0, p.z);
        o.rotation.y = Math.random() * 6;
        this.town.scene.add(o);
        this.ducks.push({ o, i, mode: 'home', t: i * 0.7, hop: 0, to: { ...p }, hurry: false });
      }
    });
    return this.ducksP;
  }

  private loadBalls() {
    if (!this.ballsP) this.ballsP = loadQuestProps().then((asset) => {
      if (!this.live) return;
      const got = save.quests.active?.got ?? [];
      const ringGeo = new THREE.RingGeometry(0.55, 0.85, 40).rotateX(-Math.PI / 2);
      const wallGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.7, 32, 1, true);
      for (const b of BALLS) {
        const g = new THREE.Group();
        g.name = `quest_ball_${b.id}`;
        const ball = makeProp(asset, 'tennis_ball');
        ball.scale.setScalar(BALL_SIZE);
        const ring = new THREE.Group();
        const disc = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xd8f23a, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
        disc.position.y = 0.05;
        const wall = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({ color: 0xe9ff6b, alphaMap: glowTexture(), transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
        wall.position.y = 0.35;
        ring.add(disc, wall);
        g.add(ball);
        if (b.kind === 'road') g.add(ring);
        if (b.kind === 'pond') { ball.scale.setScalar(BALL_SIZE * 0.8); g.add(ring); ring.position.y = POND.y - 0.02; ring.scale.setScalar(0.8); }
        g.position.set(b.x, b.kind === 'pond' ? POND.y - 0.05 : 0, b.z);
        const item: Ball = { id: b.id, kind: b.kind, o: g, ball, ring, got: got.includes(b.id), flying: 0, t: Math.random() * 5 };
        g.visible = !item.got && b.kind !== 'harper';
        this.town.scene.add(g);
        this.balls.push(item);
      }
    });
    return this.ballsP;
  }

  /** Is the quest `id` on, at step `step`? */
  private at(id: string, step: number) {
    const a = save.quests.active;
    return !!a && a.id === id && a.step === step;
  }

  private carAt(): P {
    return { x: this.town.driver.x, z: this.town.driver.z };
  }

  private carDist(p: P) {
    return Math.hypot(p.x - this.town.driver.x, p.z - this.town.driver.z);
  }

  // ------------------------------------------------------------------ QuestScene
  /**
   * The place id of the parking ring the car is parked in (stopped there: the car rolled to its spot, or she is out
   * of it), else null; the strip then says "Go in!" instead of "Drive to the ..." (away.ts `shownStrip`).
   */
  protected parkedAt(): string | null {
    const t = this.town;
    if (t.mode === 'drive' || t.mode === 'pick' || t.mode === 'gift' || !t.driver) return null;
    let best: { id: string; d: number } | null = null;
    for (const r of t.rings) {
      const d = Math.hypot(r.place.park[0] - t.driver.x, r.place.park[1] - t.driver.z);
      if (d < 2.5 && (!best || d < best.d)) best = { id: r.place.id, d };
    }
    return best?.id ?? null;
  }

  protected canOffer(def: QuestDef) {
    if (def.giverAt !== 'town') return false;
    if (def.id === 'ducks') {
      void this.loadKayla();
      void this.loadDucks(DUCK_HOME);
      this.target = () => KAYLA_CAR;
    }
    if (def.id === 'bigsquish') {
      const b = this.bigSquish();
      void b.stage();
      this.target = () => b.carSpot;
      this.guideTo = 'squishy_shop';
    }
    // the strip keeps saying who wants her until she taps the "!"
    if (def.call) this.strip(def.call, def.callIcon ?? '❗');
    return true;
  }

  strip(text: string | null, icon = '') {
    super.strip(text, icon);
  }

  wayTo(where: string | null) {
    const ui = this.kit.ui;
    if (!where || where === 'town') return;
    this.guideTo = where;
    this.target = null;
    if (ui.selected !== where) ui.toggleWhere(where);
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'town') return null;
    // a place picked by an earlier step's way: the quest's own arrows now
    if (this.guideTo && this.kit.ui.selected === this.guideTo) this.kit.ui.toggleWhere(null);
    this.guideTo = null;
    if (def.id === 'ducks') {
      if (step.id === 'honk') return this.doHonk(def, index);
      if (step.id === 'lead') return this.doLead(def, index);
      if (step.id === 'splash') return this.doSplash(def, index);
    }
    if (def.id === 'balls' && step.id === 'find') return this.doBalls(def, index);
    if (def.id === 'kite') {
      const k = this.kiteDay();
      if (step.id === 'drive') { this.wayTo('park'); return k.drive(index); }
      if (step.id === 'run') return k.run(index);
      if (step.id === 'tree') return k.shake(index);
      if (step.id === 'clouds') return k.clouds(index);
    }
    if (def.id === 'bigsquish') {
      const b = this.bigSquish();
      if (step.id === 'push') return b.push(index);
      if (step.id === 'follow') return b.follow(index);
      if (step.id === 'squeeze') return b.squeezeIt(index);
      if (step.id === 'home') return b.home(index);
    }
    return Promise.resolve();   // a town step this build does not know: never stuck
  }

  /** The step is done (saved now), and the strip shows the next one at once. */
  private done(def: QuestDef, index: number) {
    quests.stepDone(def.id, index);
    audio.ding(1.2);
    const next = def.steps[index + 1];
    if (next) { const s = stripFor(next, 'town'); this.strip(s.text, s.icon); }
    this.target = null;
  }

  // ------------------------------------------------------------------ the duck parade
  private async doHonk(def: QuestDef, index: number) {
    await Promise.all([this.loadKayla(), this.loadDucks(DUCK_HOME)]);
    if (!this.live) return;
    this.target = () => KAYLA_CAR;
    const step = def.steps[index];
    await new Promise<void>((res) => {
      this.actionWant = { id: 'q:honk', icon: '📯', label: step.button ?? 'Honk', press: () => { this.town.horn(); }, on: () => this.carDist(KAYLA_CAR) < 9 };
      this.honkWait = res;
    });
    this.honkWait = null;
    this.actionWant = null;
    this.log.push('honk');
    this.callDucks();
    this.done(def, index);
    void this.kayla?.playOnce('clap');
    await this.talk(step.after ?? []);
  }

  private honkWait: (() => void) | null = null;

  private onHorn() {
    this.honked++;
    for (const d of this.ducks) d.hop = Math.max(d.hop, 0.35);
    if (this.honkWait && this.carDist(KAYLA_CAR) < 12) this.honkWait();
    if (this.wanderOn) this.callBack();
  }

  /** The ducks start following: a fresh trail from where they stand to the car. */
  private callDucks() {
    this.called = true;
    const c = this.carAt();
    const back = { x: c.x - Math.sin(this.town.driver.yaw) * 3, z: c.z - Math.cos(this.town.driver.yaw) * 3 };
    this.trail = [back, c];
    this.trailLen = Math.hypot(c.x - back.x, c.z - back.z);
    for (const d of this.ducks) { d.mode = 'follow'; d.hurry = true; }
    this.led = 0;
  }

  private async doLead(def: QuestDef, index: number) {
    await Promise.all([this.loadKayla(), this.loadDucks(DUCK_HOME)]);
    if (!this.live) return;
    this.town.questNoRings = true;
    this.crossed.clear();
    // a reload (or a trip away) mid-parade: the ducks waited by Kayla; driving up to them calls them again
    if (!this.called) {
      this.target = () => KAYLA_CAR;
      await this.until(() => this.carDist(KAYLA_CAR) < 7 || this.ducks.some((d) => this.carDist(d.o.position) < 6));
      if (!this.live) return;
      this.callDucks();
      this.say('kayla', TEXT.ducks.honk.after[0][1]);
    }
    this.target = () => POND_CAR;
    await this.until(() => {
      const near = this.carDist(POND_CAR) < 3.4 && Math.abs(this.town.driver.v) < 2.2;
      const all = this.ducks.every((d) => (d.mode === 'follow' || d.mode === 'wait') && this.carDist(d.o.position) < 9);
      return near && all && !this.wanderOn;
    });
    if (!this.live) return;
    // Kayla ran along the sidewalk to the park (she is out of the picture while she does)
    if (this.kayla) { this.kayla.object.position.set(KAYLA_POND.x, 0, KAYLA_POND.z); this.kayla.yaw = KAYLA_POND.yaw; }
    this.town.questCap = null;
    this.done(def, index);
  }

  private async doSplash(def: QuestDef, index: number) {
    await Promise.all([this.loadKayla(), this.loadDucks(DUCK_HOME)]);
    if (!this.live) return;
    this.town.questNoRings = true;
    // after a reload the ducks waited on the sidewalk by the pond
    if (!this.ducks.some((d) => d.mode === 'follow' || d.mode === 'wait')) {
      this.ducks.forEach((d, i) => { d.o.position.set(POND_CAR.x - 2 + i * 1.1, 0, POND_CAR.z + 2.7); d.mode = 'home'; d.to = { x: d.o.position.x, z: d.o.position.z }; });
      if (this.kayla) { this.kayla.object.position.set(KAYLA_POND.x, 0, KAYLA_POND.z); this.kayla.yaw = KAYLA_POND.yaw; }
      this.target = () => POND_CAR;
      await this.until(() => this.carDist(POND_CAR) < 5);
      if (!this.live) return;
    }
    this.target = null;
    this.hold('splash', true);
    this.town.questLook = { x: POND.x, z: POND.z - POND.rz - 1.2 };
    // one by one: waddle to the water's edge, a hop, a splash
    const edge = (i: number) => ({ x: POND.x - 1.35 + i * 0.9, z: POND.z - POND.rz - 0.45 });
    for (const d of this.ducks) { d.mode = 'edge'; d.to = edge(d.i); }
    await Promise.race([this.until(() => this.ducks.every((d) => Math.hypot(d.o.position.x - d.to!.x, d.o.position.z - d.to!.z) < 0.15)), this.wait(7)]);
    if (!this.live) return;
    for (const d of this.ducks) {
      const from = d.o.position.clone(), to = new THREE.Vector3(d.to!.x + 0.1, POND.y - 0.02, POND.z - POND.rz + 1.1 + (d.i % 2) * 0.4);
      d.mode = 'hop';
      audio.whoosh(1.6);
      await this.anim(0.5, (k) => {
        d.o.position.lerpVectors(from, to, k);
        d.o.position.y += Math.sin(Math.PI * k) * 0.7;
        d.o.rotation.x = -0.6 * Math.sin(Math.PI * k);
      });
      d.o.rotation.x = 0;
      d.mode = 'swim';
      d.to = null;
      audio.splash(0.22, 0.5);
      for (const c of [0xbfe9ff, 0xffffff, 0x7cc8ff, 0xffffff]) this.kit.fx.burst(to.clone().setY(POND.y + 0.15), c, 22);
      this.log.push(`splash_${d.i}`);
      await this.wait(0.35);
      if (!this.live) return;
    }
    void this.kayla?.playOnce('clap');
    this.done(def, index);
    await this.talk(def.steps[index].after ?? []);
    this.hold('splash', false);
    this.town.questNoRings = false;
  }

  /** The duckling at the back goes to look in a window (once a parade). */
  private wander() {
    const d = this.ducks[3];
    if (!d) return;
    let best: P | null = null, bd = 14;
    for (const w of WINDOWS) { const dd = Math.hypot(w.x - d.o.position.x, w.z - d.o.position.z); if (dd < bd) { bd = dd; best = w; } }
    if (!best) {
      const yaw = this.town.driver.yaw;
      best = { x: d.o.position.x + Math.cos(yaw) * 4, z: d.o.position.z - Math.sin(yaw) * 4 };
    }
    d.mode = 'wander';
    d.to = { ...best };
    this.wandered = true;
    this.wanderOn = true;
    this.log.push('wander');
    this.say('arianna', TEXT.ducks.lead.wander, 2.6);
    this.actionWant = { id: 'q:honk', icon: '📯', label: TEXT.ducks.honk.button, press: () => { this.town.horn(); }, on: () => true };
  }

  private callBack() {
    const d = this.ducks[3];
    if (!d || d.mode !== 'wander') return;
    d.mode = 'back';
    d.hurry = true;
    d.hop = 0.4;
    this.wanderOn = false;
    this.actionWant = null;
    this.log.push('back');
    this.say('arianna', TEXT.ducks.lead.back, 1.8);
  }

  /** The point `s` metres back along the car's trail. */
  private along(s: number): P {
    const tr = this.trail;
    let left = s;
    for (let i = tr.length - 1; i > 0; i--) {
      const a = tr[i], b = tr[i - 1];
      const L = Math.hypot(a.x - b.x, a.z - b.z);
      if (left <= L) { const k = L > 1e-6 ? left / L : 0; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }; }
      left -= L;
    }
    return tr[0] ?? this.carAt();
  }

  private updateDucks(dt: number) {
    if (!this.ducks.length) return;
    const car = this.carAt();
    // the trail of the car (a point every 25 cm, about 90 m kept)
    if (this.called) {
      const last = this.trail[this.trail.length - 1];
      const step = last ? Math.hypot(car.x - last.x, car.z - last.z) : 1;
      if (step > 0.25) {
        this.trail.push(car);
        this.trailLen += step;
        if (this.trail.length > 360) this.trail.shift();
        if (this.wandering()) this.led += step;
      }
    }
    // the leader at a zebra crossing: everyone waits a moment
    const lead = this.ducks[0];
    if (this.waitT > 0) {
      this.waitT -= dt;
      if (this.waitT <= 0) for (const d of this.ducks) if (d.mode === 'wait') { d.mode = 'follow'; d.hurry = true; }
    } else if (lead.mode === 'follow' && quests.active?.id === 'ducks') {
      this.cross.forEach((c, k) => {
        if (this.crossed.has(k) || this.waitT > 0) return;
        if (Math.hypot(c.x - lead.o.position.x, c.z - lead.o.position.z) < 2.4) {
          this.crossed.add(k);
          this.waitT = CROSS_WAIT;
          this.log.push(`cross_${k}`);
          for (const d of this.ducks) if (d.mode === 'follow') d.mode = 'wait';
        }
      });
    }
    // the duckling's walk to a window, once, a few metres into the parade
    if (!this.wandered && this.led > 7 && quests.active?.id === 'ducks' && this.waitT <= 0) this.wander();

    for (const d of this.ducks) {
      d.t += dt;
      const p = d.o.position;
      let to: P | null = null, v = DUCK_V;
      switch (d.mode) {
        case 'home': to = d.to; v = 0.4; break;
        case 'follow': case 'back': to = this.along(2.6 + d.i * 1.05); v = d.hurry ? DUCK_HURRY : DUCK_V; break;
        case 'wait': to = null; break;
        case 'wander': to = d.to; v = 1.6; break;
        case 'edge': to = d.to; v = 1.8; break;
        case 'swim': {
          const a = d.t * 0.15 + d.i * 1.6;
          to = { x: POND.x + Math.cos(a) * POND.rx * 0.5, z: POND.z + Math.sin(a) * POND.rz * 0.45 };
          v = 0.2;
          break;
        }
        case 'hop': continue;
      }
      let moving = false;
      if (to) {
        const dx = to.x - p.x, dz = to.z - p.z, dd = Math.hypot(dx, dz);
        if (dd > 0.08) {
          const s = Math.min(dd, Math.min(v, dd * 2.2 + 0.3) * dt);
          p.x += (dx / dd) * s;
          p.z += (dz / dd) * s;
          d.o.rotation.y += angleDelta(d.o.rotation.y, Math.atan2(dx, dz)) * damp(8, dt);
          moving = s / dt > 0.25;
        } else if (d.mode === 'back') { d.mode = 'follow'; }
        if (dd < 1.2 && d.hurry && d.mode === 'follow') d.hurry = false;
      }
      if (d.mode === 'wait') {
        // looking left and right before crossing
        d.o.rotation.y += Math.sin(d.t * 5) * dt * 1.6;
      }
      if (d.mode === 'back' && to && Math.hypot(to.x - p.x, to.z - p.z) < 0.6) d.mode = 'follow';
      d.hop = Math.max(0, d.hop - dt);
      const swim = d.mode === 'swim';
      const bob = swim ? Math.sin(d.t * 2.4 + d.i) * 0.012 : moving ? Math.abs(Math.sin(d.t * 13)) * 0.05 : 0;
      p.y = (swim ? POND.y - 0.02 : 0) + bob + (d.hop > 0 ? Math.sin((d.hop / 0.35) * Math.PI) * 0.25 : 0);
      d.o.rotation.z = moving ? Math.sin(d.t * 13) * 0.14 : swim ? Math.sin(d.t * 1.9 + d.i) * 0.04 : 0;
      const head = d.o.getObjectByName('duck_head');
      if (head) head.rotation.x = d.mode === 'wander' && !moving ? Math.sin(d.t * 3) * 0.3 - 0.4 : Math.sin(d.t * 1.3 + d.i) * 0.08;
    }
    // the car keeps a duck's pace; slower still while they wait or lag
    if (this.called && this.at('ducks', 1)) {
      const lag = this.ducks.some((d) => (d.mode === 'follow' || d.mode === 'back') && Math.hypot(d.o.position.x - this.along(2.6 + d.i * 1.05).x, d.o.position.z - this.along(2.6 + d.i * 1.05).z) > GAP);
      const slow = this.waitT > 0 || lag || this.wanderOn;
      this.town.questCap = slow ? CAP_WAIT : CAP;
      this.stripOver = this.wanderOn ? { text: TEXT.ducks.lead.wanderStrip, icon: '📯' } : slow ? { text: TEXT.ducks.lead.wait, icon: '✋' } : null;
    } else {
      if (this.town.questCap !== null && !this.called) this.town.questCap = null;
      this.stripOver = null;
    }
  }

  private wandering() {
    return this.called && this.at('ducks', 1);
  }

  // ------------------------------------------------------------------ Coach Theo's balls
  private async doBalls(def: QuestDef, index: number) {
    const step = def.steps[index];
    const n = step.count ?? 6;
    await Promise.all([this.loadBalls(), this.loadHarper()]);
    if (!this.live) return;
    const got = () => this.balls.filter((b) => b.got).length;
    this.count = `${got()}/${n}`;
    // Harper hugs her ball until the trade
    const hb = this.balls.find((b) => b.kind === 'harper');
    if (hb && !hb.got && this.harper && !this.harperBall) {
      const o = hb.ball.clone();
      o.scale.setScalar(3);
      o.position.set(0, 0.5, 0.2);
      this.harper.object.add(o);
      this.harperBall = o;
    }
    this.target = () => {
      let best: P | null = null, bd = Infinity;
      for (const b of this.balls) {
        if (b.got) continue;
        const p = b.kind === 'pond' ? POND_CAR : b.kind === 'harper' ? HARPER_CAR : { x: b.o.position.x, z: b.o.position.z };
        const dd = this.carDist(p);
        if (dd < bd) { bd = dd; best = p; }
      }
      return best;
    };
    await this.until(() => got() >= n && !this.balls.some((b) => b.flying > 0));
    if (!this.live) return;
    this.count = null;
    this.done(def, index);
    await this.talk(step.after ?? []);
  }

  private updateBalls(dt: number) {
    if (!this.balls.length) return;
    const on = this.at('balls', 0);
    const drive = this.kit.mode() === 'drive';
    const n = 6;
    for (const b of this.balls) {
      b.t += dt;
      if (b.flying > 0) continue;
      if (b.got) { b.o.visible = false; continue; }
      if (b.kind === 'harper') continue;
      b.o.visible = on;
      if (!on) continue;
      // a bounce and a spin; the ring breathes
      if (b.kind === 'road') b.ball.position.y = Math.abs(Math.sin(b.t * 3)) * 0.35;
      else b.ball.position.y = Math.sin(b.t * 2.2) * 0.03;
      b.ball.rotation.y += dt * 1.5;
      b.ring.scale.setScalar((b.kind === 'pond' ? 0.8 : 1) * (1 + Math.sin(b.t * 3) * 0.06));
      if (!drive) continue;
      if (b.kind === 'road' && this.carDist(b.o.position) < BALL_REACH) this.take(b, n);
      if (b.kind === 'pond' && this.carDist(b.o.position) < POND_REACH) this.take(b, n, true);
    }
    // Harper's trade: beside her, the "High five" button
    const hb = this.balls.find((b) => b.kind === 'harper');
    if (on && hb && !hb.got && this.harper && !this.five) {
      const near = drive && this.carDist(HARPER_CAR) < FIVE_REACH;
      if (near && !this.actionWant) {
        this.say('harper', TEXT.balls.find.harper, 3);
        this.actionWant = { id: 'q:five', icon: '✋', label: TEXT.balls.find.button, press: () => void this.highFive(hb, n), on: () => this.carDist(HARPER_CAR) < FIVE_REACH + 1 };
      } else if (!near && this.actionWant?.id === 'q:five' && this.carDist(HARPER_CAR) > FIVE_REACH + 1.5) this.actionWant = null;
    }
  }

  private async highFive(b: Ball, n: number) {
    if (this.five || b.got) return;
    this.five = () => {};
    this.actionWant = null;
    this.hold('five', true);
    this.town.questLook = { x: HARPER.x, z: HARPER.z };
    const h = this.harper!;
    h.yaw = Math.atan2(this.town.driver.x - h.object.position.x, this.town.driver.z - h.object.position.z);
    void h.playOnce('high_five');
    await this.wait(0.55);
    if (!this.live) return;
    audio.pop(1.6, 0.25);
    audio.sparkle(0.14);
    this.kit.fx.burst(h.object.position.clone().setY(1.0).lerp(this.town.girl.object.getWorldPosition(new THREE.Vector3()).setY(1.0), 0.5), 0xfff2a8, 24);
    this.log.push('high_five');
    this.harperBall?.removeFromParent();
    this.harperBall = null;
    b.o.position.set(h.object.position.x, 0, h.object.position.z);
    b.o.visible = true;
    b.ring.visible = false;
    this.take(b, n);
    this.say('harper', TEXT.balls.find.thanks, 2.2);
    await this.wait(1.2);
    void h.playOnce('jump');
    this.hold('five', false);
    this.town.questLook = null;
    this.five = null;
  }

  /** A ball flies into the car (from the pond with a splash), and counts. */
  private take(b: Ball, n: number, splash = false) {
    b.got = true;
    quests.found(b.id);
    const got = this.balls.filter((x) => x.got).length;
    this.count = `${got}/${n}`;
    this.log.push(`ball_${b.id}`);
    b.flying = 1;
    b.ring.visible = false;
    const from = b.o.position.clone().add(new THREE.Vector3(0, b.ball.position.y + 0.2, 0));
    if (splash) {
      audio.splash(0.25, 0.6);
      for (const c of [0xbfe9ff, 0xffffff, 0x7cc8ff]) this.kit.fx.burst(from.clone().setY(POND.y + 0.15), c, 14);
    }
    audio.pop(1.4, 0.22);
    audio.sparkle(0.1);
    const dur = splash ? 1.1 : 0.55;
    const s0 = b.ball.scale.x;
    void this.anim(dur, (k) => {
      const to = this.town.girl.object.getWorldPosition(new THREE.Vector3()).setY(1.1);
      b.o.position.lerpVectors(from, to, k);
      b.o.position.y += Math.sin(Math.PI * k) * (splash ? 3.5 : 1.4);
      b.ball.position.y = 0;
      b.ball.scale.setScalar(s0 * (1 - k * 0.7));
    }).then(() => {
      b.flying = 0;
      b.o.visible = false;
      this.kit.fx.burst(this.town.girl.object.getWorldPosition(new THREE.Vector3()).setY(1.2), 0xd8f23a, 12);
      if (got < n) this.say('arianna', splash ? TEXT.balls.find.pond : TEXT.balls.find.got, 1.6);
    });
  }

  // ------------------------------------------------------------------ the reward (in the town)
  protected onReward(_def: QuestDef, _r: Reward) {
    this.hold('card', true);
    this.kit.fx.confettiAt(this.town.girl.object.getWorldPosition(new THREE.Vector3()).setY(1.4), 120);
    void this.kayla?.playOnce('cheer');
    setTimeout(() => this.kit.refreshHud(), 1200);
  }

  protected afterReward(_def: QuestDef, _r: Reward) {
    this.hold('card', false);
    this.town.questLook = null;
    this.kite?.release();
    this.bs?.release();
    this.kit.refreshHud();
  }

  // ------------------------------------------------------------------ frame
  protected head(who: Who): { x: number; y: number } | null {
    let w: THREE.Vector3 | null = null;
    if (who === 'arianna') w = this.town.girl.object.getWorldPosition(new THREE.Vector3()).setY(1.25);
    else if (who === 'kayla' && this.kayla) w = this.kayla.object.position.clone().setY(FRIEND_HEIGHT.kayla + 0.1);
    else if ((who === 'pippa' || (who === 'harper' && this.bsOn())) && this.bs?.head(who)) w = this.bs.head(who);
    else if (who === 'harper' && this.harper) w = this.harper.object.position.clone().setY(FRIEND_HEIGHT.harper + 0.12);
    else if (who === 'dad') w = this.kite?.head('dad') ?? null;
    if (!w) return null;
    const s = this.kit.project(w.x, w.y, w.z);
    const st = this.stage, play = st.playRect();
    if (!s || s.x < 10 || s.x > st.width - 10 || s.y < play.y || s.y > play.y + play.h) return null;
    // the "!" only near the giver
    if (who === 'kayla' && this.offeredBy === 'kayla' && this.carDist(this.kayla!.object.position) > GIVER_SEE && !this.talking) return null;
    if (who === 'pippa' && this.offeredBy === 'pippa' && (this.carDist(this.bs!.carSpot) > GIVER_SEE || this.town.driver.v > 1.5) && !this.talking) return null;
    return s;
  }

  protected hidden() {
    const m = this.kit.mode();
    // Kite Day's steps are on foot in the park: the strip stays
    if (m === 'foot' && (this.kiteOn() || this.bsOn())) return false;
    return m === 'pick' || m === 'foot' || m === 'board';
  }

  protected frame(dt: number) {
    this.updateDucks(dt);
    this.updateBalls(dt);
    this.kite?.frame(dt);
    this.bs?.frame(dt);
    this.bsRings();
    // Kite Day: parked at the park, the strip says to get out
    if (this.at('kite', 0) && this.kit.mode() !== 'foot' && this.parkedAt() === 'park') this.stripOver = { text: TEXT.kite.drive.out, icon: '🚪' };
    else if (this.at('bigsquish', 2) && this.kit.mode() !== 'foot' && this.parkedAt() === 'park') this.stripOver = { text: TEXT.bigsquish.follow.out, icon: '🚪' };
    else if (this.stripOver?.text === TEXT.kite.drive.out) this.stripOver = null;
    for (const a of [this.kayla, this.harper]) {
      if (!a) continue;
      // face the car when it is near
      const p = a.object.position;
      if (this.carDist(p) < 8 && !a.busy) a.faceToward(this.town.driver.x, this.town.driver.z, dt, 4);
      a.update(dt);
    }
    // where the arrows lead (only while no place is picked in "where to?")
    const t = this.target?.() ?? null;
    this.town.questTarget = t ? { x: t.x, z: t.z, color: 0xffd23f } : null;
    // the one context button
    const ui = this.kit.ui;
    const w = this.actionWant;
    const show = !!w && this.kit.mode() === 'drive' && !this.talking && !this.ui.cardOpen && w.on();
    if (show && ui.actionId !== w!.id && (ui.actionId === null || ui.actionId === 'letsgo' || ui.actionId.startsWith('q:'))) { ui.setAction(w!.id, w!.icon, w!.label); ui.hideHorn(true); }
    else if (!show && ui.actionId?.startsWith('q:') && !ui.actionId.startsWith('q:kite') && !ui.actionId.startsWith('q:bs')) { ui.setAction(null); ui.hideHorn(false); }
    // the strip may say "Wait for the ducks" for a moment
    if (this.stripOver && this.stripKey) this.ui.setStrip(this.stripOver.text, this.stripOver.icon);
    this.placeDoorBang();
    // Baxter the navigator (docs/QUESTS.md "Baxter the guide" 6): the place the next step is at; the scene offers
    // "Let's go!" there and Baxter looks that way from his seat
    this.town.questPlace = this.guideTo && this.town.data.places.some((p) => p.id === this.guideTo) ? this.guideTo : null;
    this.placeNavPointer();
    // a giver waiting by the road: while the car is slow near her the camera frames them both
    let soft: P | null = null;
    if (this.kayla && (this.offeredBy === 'kayla' || this.at('ducks', 0)) && this.carDist(this.kayla.object.position) < GIVER_SEE) soft = { x: this.kayla.object.position.x, z: this.kayla.object.position.z };
    else if (this.harper && this.harperBall && this.at('balls', 0) && this.carDist(this.harper.object.position) < GIVER_SEE) soft = { x: this.harper.object.position.x, z: this.harper.object.position.z };
    else if (this.at('ducks', 1) && this.called && (this.waitT > 0 || this.wanderOn)) {
      // the parade waits at a crossing (the line behind the car) or the duckling went to a window: show them
      const d = this.wanderOn ? this.ducks[3] : this.ducks[this.ducks.length - 1];
      if (d && this.carDist(d.o.position) < 16) {
        // the camera aims half-way: keep the look point near enough across the screen (11 m wide) that the car
        // stays whole in the picture with the ducks next to it (the far end of a long line may be cut)
        const c = this.town.driver;
        soft = { x: c.x + THREE.MathUtils.clamp(d.o.position.x - c.x, -SOFT_DX, SOFT_DX), z: c.z + THREE.MathUtils.clamp(d.o.position.z - c.z, -SOFT_DZ, SOFT_DZ) };
      }
    }
    if (!this.town.questHold) {
      if (soft) { this.town.questLook = soft; this.softLook = true; }
      else if (this.softLook) { this.town.questLook = null; this.softLook = false; }
    }
    this.town.questLookSoft = !!soft;
  }

  private softLook = false;

  /**
   * The Giant Squishy at the shop (on offer, the push, the way back): the shop's ring does not catch the car (no
   * "Go in"; the quest stops the car by Pippa itself), and a car driving itself there stops at the spot.
   */
  private bsRings() {
    const b = this.bs, a = save.quests.active;
    const on = !!b && (a ? a.id === 'bigsquish' && a.step !== 2 : quests.offered()?.def.id === 'bigsquish') && b.nearShop();
    if (on) {
      this.town.questNoRings = true;
      const au = this.town.auto;
      if (au.active && au.goal?.id === 'squishy_shop' && this.carDist(b!.carSpot) < 0.9) au.stop('quest');
    } else if (this.bsNoRings) this.town.questNoRings = false;
    this.bsNoRings = on;
  }

  protected updateUi(dt: number) {
    super.updateUi(dt);
    if (this.stripOver && this.stripKey && !this.hidden()) this.ui.setStrip(this.stripOver.text, this.stripOver.icon);
  }

  /**
   * The edge pointer (a small Baxter face with an arrow, QuestUi.placePointer) while she drives herself to a place
   * that is off the screen: at the edge of the play rect, on the line from the car toward the place. Hidden while
   * the car drives itself (the badge says where to), and once the place is on the screen (its ring and sign show).
   */
  private placeNavPointer() {
    const t = this.town.navPointer();
    const ui = this.ui;
    if (!t || this.hidden() || this.talking || ui.cardOpen) { ui.placePointer(null); return; }
    const st = this.stage, play = st.playRect(), M = 56;   // the face is 72 px here (its arrow ring 108): kept whole inside the rect
    const x0 = M, x1 = st.width - M, y0 = Math.max(play.y, ui.stripBottom()) + M, y1 = play.y + play.h - M;
    const s = this.kit.project(t.x, 0.6, t.z);
    if (s && s.x > x0 && s.x < x1 && s.y > y0 && s.y < y1) { ui.placePointer(null); return; }
    const d = this.town.driver;
    // from the middle of the play rect out to its edge (from the car it would sit right beside it: the car stands low)
    const c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    // the camera always looks north: east is right on the screen, south is down
    const dx = t.x - d.x, dy = t.z - d.z, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    let k = Infinity;
    if (ux > 1e-6) k = Math.min(k, (x1 - c.x) / ux); else if (ux < -1e-6) k = Math.min(k, (x0 - c.x) / ux);
    if (uy > 1e-6) k = Math.min(k, (y1 - c.y) / uy); else if (uy < -1e-6) k = Math.min(k, (y0 - c.y) / uy);
    if (!Number.isFinite(k)) k = 0;
    ui.placePointer({ x: c.x + ux * k, y: c.y + uy * k, angle: Math.atan2(uy, ux) }, TOWN_POINTER);
  }

  /** The "!" over the tennis club's door while Coach Theo's quest is on offer. */
  private placeDoorBang() {
    const o = save.quests.active ? null : quests.offered();
    const at = o?.def.giverAt && o.def.giverAt !== 'town' ? this.town.data.places.find((p) => p.id === o.def.giverAt) : null;
    let pos: { x: number; y: number } | null = null;
    if (at && !this.hidden() && !this.ui.cardOpen) {
      const s = this.kit.project(at.door[0], 3.6, at.door[1]);
      const st = this.stage, play = st.playRect();
      // a door up behind the strip (it usually is, seen from the road): the "!" just under the strip, over the door
      const top = this.ui.stripBottom() + 66;
      if (s && s.x > -60 && s.x < st.width + 60 && s.y > -120 && s.y < play.y + play.h) pos = { x: Math.max(44, Math.min(st.width - 44, s.x)), y: Math.max(top, s.y) };
    }
    this.doorBang.hidden = !pos;
    if (pos) this.doorBang.style.transform = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px)`;
  }

  /** For the tests: the strip, the guide, the people, the ducks, the balls (screen boxes in column px). */
  describe() {
    const box = (o: THREE.Object3D | null, min = 64) => {
      if (!o || !o.visible) return null;
      const bb = new THREE.Box3().setFromObject(o);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        const s = this.kit.project(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
        if (!s) return null;
        x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
      }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(min, x1 - x0), h = Math.max(min, y1 - y0);
      return { x: cx - w / 2, y: cy - h / 2, w, h, rawW: x1 - x0, rawH: y1 - y0 };
    };
    const r2 = (v: number) => Math.round(v * 100) / 100;
    return {
      ...this.baseDescribe(),
      guide: this.kit.ui.selected,
      guideTo: this.guideTo,
      target: this.town.questTarget,
      hold: [...this.holds],
      cap: this.town.questCap,
      noRings: this.town.questNoRings,
      action: this.kit.ui.actionId,
      actionBox: this.kit.ui.actionBox(),
      questPlace: this.town.questPlace,
      pointer: this.ui.pointerAt(),
      doorBang: this.boxOf(this.doorBang),
      kayla: this.kayla ? { x: r2(this.kayla.object.position.x), z: r2(this.kayla.object.position.z), box: box(this.kayla.object), clips: ['talk', 'clap', 'hand_up'].filter((c) => this.kayla!.has(c)) } : null,
      harper: this.harper ? { x: r2(this.harper.object.position.x), z: r2(this.harper.object.position.z), box: box(this.harper.object), hugging: !!this.harperBall, clips: ['high_five', 'jump'].filter((c) => this.harper!.has(c)) } : null,
      ducks: this.ducks.map((d) => ({ i: d.i, mode: d.mode, x: r2(d.o.position.x), z: r2(d.o.position.z), box: box(d.o, 0) })),
      called: this.called,
      waiting: this.waitT > 0,
      crossed: this.crossed.size,
      wandered: this.wandered,
      wanderOn: this.wanderOn,
      balls: this.balls.map((b) => ({ id: b.id, kind: b.kind, got: b.got, x: r2(b.o.position.x), z: r2(b.o.position.z), box: b.o.visible ? box(b.ball, 0) : null })),
      log: this.log.slice(-20),
      honked: this.honked,
      kite: this.kite?.describe() ?? null,
      bs: this.bs?.describe() ?? null,
    };
  }

  dispose() {
    super.dispose();
    this.doorBang.remove();
    const t = this.town;
    if (t.questTick) t.questTick = null;
    t.questHorn = null;
    t.questAction = null;
    t.questTarget = null;
    t.questHold = false;
    t.questCap = null;
    t.questNoRings = false;
    t.questLook = null;
    t.questLookSoft = false;
    t.questPlace = null;
    if (this.kit.ui.actionId?.startsWith('q:')) { this.kit.ui.setAction(null); this.kit.ui.hideHorn(false); }
    for (const a of [this.kayla, this.harper]) a?.object.removeFromParent();
    this.kite?.dispose();
    this.kite = null;
    this.bs?.dispose();
    this.bs = null;
    for (const d of this.ducks) d.o.removeFromParent();
    for (const b of this.balls) b.o.removeFromParent();
    this.ducks = [];
    this.balls = [];
  }
}

registerQuestScene('town', (scene) => new TownQuests(scene as unknown as TownScene));
