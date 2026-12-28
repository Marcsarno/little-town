// The school's quest adapter (quest 9, "Professor Nibbles Escapes", docs/QUESTS.md 3). It runs AROUND the lesson:
// while the quest is on offer or on, the school is held when she arrives (SchoolScene.held: no question card, the
// board says "Where is Professor Nibbles?"), Ms. Nora has the "!" in the classroom. The quest runs in the classroom
// and out on the playground; after the reward card she sits down at her desk and the lesson and recess run as usual.
//   1 "Follow the chewed pencils": four chewed pencils from the open cage (on the pet table) to the door; she taps the
//     next one and walks to it (crunch); the last one is at the door: out to the playground.
//   2 "Read the clue" x3: Ms. Nora hands her a clue card, a short reading question with three big answer buttons (the
//     quiz exception of docs/PORTRAIT.md, in the thumb zone). A wrong answer fades and Ms. Nora gives a hint. After a
//     right one they walk there: a nibbled crumb, tiny footprints, then Professor Nibbles peeking out. Three clue sets,
//     the next set each time the quest is played (text.ts HAMSTER_CLUES).
//   3 "Give him the carrot": the one thumb button; he climbs into her hands (a code wobble while he nibbles).
//   4 "Take him home to his cage": "Back to class" (the thumb button), a tap on the cage, he hops in, the door shuts,
//     the class cheers.
// Quest 17, "Show and Tell" (`showtell`): Ms. Nora's "!" in the classroom; after her news the lesson runs as usual
// (the first step, what to bring, is at home: home2.ts). Back at school she stands at the front with it (Baxter, her
// squishies, or her racket and belt):
//   "Take a big breath": CAM `dolly` from the back of the class to her (her knees wobble: `nervous`); the thumb button
//     "Hold and breathe" fills a balloon while it is held ("Let go!" when full): `deep_breath`, "Phew!".
//   "Tell the class": three picture cards in the thumb zone, numbered, to tap in order (a wrong one wobbles and the
//     ring shows the right one); each is a line she says, holding the thing out (`present_show`); the class claps
//     (CAM `pullback`); then Baxter has eaten Ms. Nora's sandwich, or the whole class squeezes a squishy, or Jo comes
//     up for a high five (the thumb button).
// The quest takes no taps on the 3D view; during a camera beat a tap anywhere skips it.
// Her own camera (PlayCamera, the playground's) frames what each moment needs into the play rect; taps on the
// pencils and the cage go through a see-through layer over the play rect, hit-tested on their screen boxes.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import { World } from '../../game/collision';
import { AwayQuests } from '../../game/quests/away';
import { registerQuestScene } from '../../game/quests/adapters';
import { quests } from '../../game/quests/manager';
import { loadQuestProps, makeProp } from '../../game/quests/props';
import { HAMSTER_CLUES, TEXT, type Clue } from '../../game/quests/text';
import type { QuestDef, Reward, Who } from '../../game/quests/types';
import type { ModelAsset } from '../../core/models';
import { PlayCamera, type Shot } from './camera';
import { standUp, type Person } from './people';
import { PlaceHint } from '../tennis/place-hint';
import { holdRacket } from '../tennis/strokes';
import { FADE_PEAK } from './types';
import { QuestCam, type CamPose, type CamRig } from '../../game/quests/camkit';
import { Actor } from '../../game/actor';
import { makeBaxter } from '../../game/cast';
import { packEvent } from '../../game/clip-pack';
import { loadSquishyModels, makeSquishyMesh } from '../squishy_shop/mesh';
import { BUILTIN } from '../squishy_shop/collection';
import type { SchoolScene } from './scene';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** The cage on the pet table by the east windows (school.glb's pet_cage), its door facing the room's camera. */
const CAGE = V(4.48, 0.6, -2.4);
/** Where she stands at the cage, and Ms. Nora by it while the quest is told. */
const AT_CAGE = { x: 4.1, z: -1.55 };
const NORA_CAGE = { x: 3.15, z: -2.75 };
/** The chewed pencils from the cage to the door (the last one at the door). */
const PENCILS: [number, number][] = [[4.05, -1.25], [3.85, 0.1], [3.75, 1.45], [3.55, 2.85]];
const DOOR_IN = { x: 3.5, z: 3.0 };
/** On the playground: where they come out, and every spot a clue can send them to (where the thing is, where she and Ms. Nora stand). */
const GATE = { x: 30.0, z: 5.0 }, NORA_GATE = { x: 30.9, z: 5.3 };
const SPOTS: Record<string, { at: [number, number]; her: [number, number]; nora: [number, number] }> = {
  swing: { at: [35.4, -4.3], her: [35.4, -3.15], nora: [36.4, -3.05] },
  slide: { at: [24.4, -2.3], her: [24.95, -1.65], nora: [23.5, -1.55] },
  ball: { at: [37.0, 0.4], her: [36.4, 1.0], nora: [37.6, 1.3] },
  bench: { at: [30.3, -6.25], her: [30.2, -5.2], nora: [29.2, -5.3] },
  sand: { at: [37.75, 5.3], her: [36.9, 4.85], nora: [36.2, 5.7] },
  bars: { at: [35.5, 3.9], her: [35.5, 2.85], nora: [34.5, 2.75] },
  tree: { at: [21.5, -1.05], her: [22.2, -0.55], nora: [22.1, 0.45] },
  hop: { at: [25.0, 2.47], her: [25.85, 2.35], nora: [25.95, 3.4] },
  goal: { at: [38.15, 0.85], her: [37.55, 1.45], nora: [36.75, 1.7] },
};
const HER_SPEED = 1.5, NORA_SPEED = 1.2;
/** Show and Tell: she stands at the front of the class facing it, Ms. Nora to her right by the board. */
const FRONT = { x: 0.3, z: -2.5 };
const NORA_FRONT = { x: -1.95, z: -2.95 };
/** Ms. Nora's desk (school.json: the collider at (-3.6, -2.2)) and where her sandwich sits on it. */
const NORA_DESK = { x: -3.55, z: -2.2 };
const BAX_DESK = { x: -2.7, z: -1.75 };
/** The order the story cards are shown in (the numbers on them say the order to tap). */
const STORY_ORDER = [1, 2, 0];
type Pick = 'baxter' | 'squish' | 'racket';

type Area = 'class' | 'yard';

export class SchoolQuests extends AwayQuests {
  private kit: ReturnType<SchoolScene['questKit']>;
  private cam = new PlayCamera();
  private area: Area = 'class';
  private snap = true;
  private worlds: Record<Area, World>;
  private asset: ModelAsset | null = null;
  private things: THREE.Object3D[] = [];
  private cage: THREE.Object3D | null = null;
  private cageDoor: THREE.Object3D | null = null;
  private hiddenRoom: THREE.Object3D[] = [];
  private pencils: { o: THREE.Object3D; i: number; got: boolean }[] = [];
  private hamster: THREE.Object3D | null = null;
  private held = false;
  private wobble = 0;
  private storyQueued: number | null = null;
  private arrow: THREE.Group;
  /** What the camera frames now (world points), and whether the girl is the main thing. */
  private focus: () => THREE.Vector3[] = () => [];
  /** Taps on 3D things (pencils, the cage): screen-box hit tests. */
  private tapLayer: HTMLDivElement;
  private taps: { name: string; o: THREE.Object3D; go: () => void }[] = [];
  private btn: HTMLButtonElement;
  private btnPress: (() => void) | null = null;
  private card: HTMLDivElement;
  private answers: HTMLDivElement;
  /** Clue cards shown so far (a right answer hides only its own card). */
  private clueN = 0;
  private clue: { c: Clue; res: () => void; wrong: number[] } | null = null;
  private log: string[] = [];
  /** An establishing shot for now (everything in focus fits; she may be small). */
  private wideShot = false;
  /** Show and Tell's close shot of her at the front (the breath and the story cards). */
  private close = false;
  /** Ring + ghost hand on what to touch now: the "!", the pencil or the cage, the thumb button. */
  private hint: PlaceHint;
  private hintKey = '';
  // ---- Show and Tell
  private qcam: QuestCam;
  private beatCam = new THREE.PerspectiveCamera(40, 390 / 844, 0.05, 80);
  private beatView: CamPose | null = null;
  private showSet = false;
  private showThings: THREE.Object3D[] = [];
  private dog: Actor | null = null;
  private sandwich: THREE.Object3D | null = null;
  private squishes: THREE.Object3D[] = [];
  private pulse = 0;
  private holdBtn: HTMLButtonElement;
  private breath: { fill: number; down: boolean; res: (() => void) | null; full: boolean } | null = null;
  private story: HTMLDivElement;
  private storyWant: { next: number; res: (() => void) | null; wrong: number } | null = null;
  private storyOn = false;

  constructor(private school: SchoolScene) {
    super('school', school.questKit().stage);
    this.kit = school.questKit();
    school.questTick = (dt) => this.update(dt);
    const L = this.kit.room.layout;
    const pr = L.rooms.find((r) => r.id === 'playground')?.rect ?? [20, -7, 40, 7];
    const cr = L.rooms.find((r) => r.id === 'classroom')?.rect ?? [-5, -4, 5, 4];
    const inR = (r: number[]) => L.colliders.filter((c) => c.x > r[0] - 1 && c.x < r[2] + 1 && c.z > r[1] - 1 && c.z < r[3] + 1);
    this.worlds = { class: new World(inR(cr), [cr[0], cr[1], cr[2], cr[3]]), yard: new World(inR(pr), [pr[0], pr[1], pr[2], pr[3]]) };
    const c = this.stage.container, hud = c.querySelector('.hud');
    // the see-through tap layer over the play rect (only while there is a 3D thing to tap)
    this.tapLayer = document.createElement('div');
    this.tapLayer.className = 'q-catch q-taps';
    this.tapLayer.hidden = true;
    this.tapLayer.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const r = c.getBoundingClientRect();
      this.tapAt(e.clientX - r.left, e.clientY - r.top);
    });
    c.insertBefore(this.tapLayer, hud);
    // the one thumb button (Carrot, Back to class)
    const b = document.createElement('button');
    b.className = 'q-leave';
    b.hidden = true;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!b.hidden && this.btnPress) { const f = this.btnPress; this.btnPress = null; f(); } });
    c.insertBefore(b, hud);
    this.btn = b;
    // the clue card (under the strip) and its three answers (the thumb zone)
    this.card = document.createElement('div');
    this.card.className = 'q-clue';
    this.card.hidden = true;
    c.insertBefore(this.card, hud);
    this.answers = document.createElement('div');
    this.answers.className = 'q-answers';
    this.answers.hidden = true;
    this.answers.addEventListener('pointerdown', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-i]');
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      this.answer(+t.dataset.i!);
    });
    c.insertBefore(this.answers, hud);
    this.arrow = makeArrow();
    this.kit.scene.add(this.arrow);
    this.hint = new PlaceHint(c);
    // Show and Tell: the hold button (a balloon fills while it is held) and the three story cards
    const hb = document.createElement('button');
    hb.className = 'q-leave q-hold';
    hb.hidden = true;
    hb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.breathDown(true); });
    c.insertBefore(hb, hud);
    this.holdBtn = hb;
    window.addEventListener('pointerup', this.breathUp);
    window.addEventListener('pointercancel', this.breathUp);
    this.story = document.createElement('div');
    this.story.className = 'q-answers q-story';
    this.story.hidden = true;
    this.story.addEventListener('pointerdown', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-k]');
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      this.storyTap(+t.dataset.k!);
    });
    c.insertBefore(this.story, hud);
    this.qcam = new QuestCam(this.rig());
    this.held = school.held;
    if (this.held) {
      void loadQuestProps().then((a) => { if (!this.live) return; this.asset = a; if (!this.showOn()) this.setCage(true); });
      this.toArea('class', true);
    }
  }

  // ------------------------------------------------------------------ the offer
  protected canOffer(def: QuestDef) {
    if (def.giverAt !== 'school' || !this.school.held) return false;
    if (def.call) this.strip(def.call, def.callIcon ?? '❗');
    return true;
  }

  strip(text: string | null, icon = '') {
    super.strip(this.school.held ? text : null, icon);
  }

  /** Show and Tell's first step is at home: the lesson runs now (the town shows the way home after school). */
  wayTo(where: string | null) {
    if (this.held && where && where !== 'school' && save.quests.active?.id === 'showtell') {
      this.release();
      super.strip(null);
    }
  }

  /** Professor Nibbles: the news is told at the empty cage (it used to be told over the back of Arianna's head at her desk). */
  protected onTalk(on: boolean) {
    const a = save.quests.active;
    if (!on || !this.held || a?.id !== 'hamster' || a.step !== 0 || a.got.length || this.pencils.length || this.area !== 'class' || this.girl.seatTop === null) return;
    const g = { x: 3.75, z: -1.7 };
    this.stand(this.nora, NORA_CAGE.x, NORA_CAGE.z);
    this.stand(this.girl, g.x, g.z);
    this.face(this.nora, g.x + 0.3, g.z);
    this.face(this.girl, CAGE.x, CAGE.z);
    this.focus = () => [...this.herPts(), ...this.noraPts(), CAGE.clone(), CAGE.clone().setY(1.05), V(CAGE.x + 0.45, 0, CAGE.z)];
    this.snap = true;
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'school') return null;
    return this.step(def, index);
  }

  private async step(def: QuestDef, index: number) {
    if (!this.asset) this.asset = await loadQuestProps();
    if (!this.live) return;
    if (def.id !== 'showtell') this.setCage(true);
    const step = def.steps[index];
    switch (step.custom) {
      case 'show_breath': await this.doBreath(def, index); break;
      case 'show_tell': await this.doTell(def, index); break;
      case 'pencils': await this.doPencils(def, index); break;
      case 'clues': await this.doClues(def, index); break;
      case 'carrot': await this.doCarrot(def, index); break;
      case 'cage': await this.doCage(def, index); break;
      default: quests.stepDone(def.id, index);
    }
    if (!this.live) return;
    if (step.after && step.custom !== 'carrot' && step.custom !== 'cage') await this.talk(step.after);
  }

  // ------------------------------------------------------------------ places, walking, the fade
  private get girl() { return this.kit.girl; }
  private get nora() { return this.kit.teacher; }

  private stand(p: Person, x: number, z: number, yaw = 0) {
    standUp(p);
    p.actor.stop();
    p.actor.object.position.set(x, 0, z);
    p.actor.yaw = yaw;
  }

  /** Walk a person there round the desks / the playground things. */
  private async walk(p: Person, x: number, z: number, speed: number) {
    if (p.seatTop !== null) standUp(p);
    const w = this.worlds[this.area], a = p.actor, from = { x: a.object.position.x, z: a.object.position.z };
    const to = { x, z };
    const pts = w.clearLine(from, to) ? [to] : [...w.path(from, to), to];
    for (const q of pts) { if (!this.live) return; await a.moveTo(q.x, q.z, speed, w); }
    if (Math.hypot(a.object.position.x - x, a.object.position.z - z) > 0.35) a.object.position.set(x, 0, z);
  }

  private face(p: Person, x: number, z: number) {
    const o = p.actor.object.position;
    p.actor.yaw = Math.atan2(x - o.x, z - o.z);
  }

  /** Classroom or playground (a short fade between them, like the bell's). */
  private async toArea(a: Area, cut = false) {
    if (this.area === a && !cut) return;
    if (!cut) await this.anim(0.35, (k) => this.kit.hud.setFade(k * FADE_PEAK));
    this.area = a;
    this.kit.scene.background = new THREE.Color(a === 'yard' ? 0x9bdd55 : 0xfff0d6);
    this.snap = true;
    if (!cut) { await this.wait(0.15); await this.anim(0.35, (k) => this.kit.hud.setFade((1 - k) * FADE_PEAK)); }
  }

  /** The quest's cage on the pet table instead of the model's (its door open until he is home). */
  private setCage(on: boolean) {
    const room = this.kit.room.root;
    if (on && !this.cage) {
      for (const n of ['pet_cage', 'pet']) { const o = room.getObjectByName(n); if (o?.visible) { o.visible = false; this.hiddenRoom.push(o); } }
      const c = makeProp(this.asset, 'cage');
      c.position.copy(CAGE);
      c.name = 'quest_cage';
      this.cageDoor = c.getObjectByName('cage_door') ?? null;
      if (this.cageDoor) this.cageDoor.rotation.y = -1.7;
      this.kit.scene.add(c);
      this.cage = c;
    } else if (!on && this.cage) {
      this.cage.removeFromParent();
      this.cage = null;
      for (const o of this.hiddenRoom) o.visible = true;
      this.hiddenRoom = [];
    }
  }

  private thing(name: string, x: number, y: number, z: number, scale = 1) {
    const o = makeProp(this.asset, name);
    o.position.set(x, y, z);
    o.scale.setScalar(scale);
    this.kit.scene.add(o);
    this.things.push(o);
    return o;
  }

  private clearThings() {
    for (const o of this.things) o.removeFromParent();
    this.things = [];
    this.pencils = [];
  }

  // ------------------------------------------------------------------ 1 the chewed pencils
  private async doPencils(def: QuestDef, index: number) {
    const got = () => save.quests.active?.got.length ?? 0;
    const n = PENCILS.length;
    await this.toArea('class');
    if (this.girl.seatTop !== null) this.stand(this.girl, 1.6, -0.45, Math.PI / 2);
    this.clearThings();
    const k0 = got();
    if (k0 > 0) { const p = PENCILS[k0 - 1]; this.stand(this.girl, p[0] - 0.45, p[1], Math.PI); }
    PENCILS.forEach(([x, z], i) => {
      const o = this.thing('pencil_chewed', x, 0.03, z, 1.7);
      o.rotation.set(0, 0.6 + i * 0.9, Math.PI / 2);
      o.name = `pencil_${i}`;
      o.visible = i >= k0;
      this.pencils.push({ o, i, got: i < k0 });
    });
    void this.walk(this.nora, NORA_CAGE.x, NORA_CAGE.z, NORA_SPEED).then(() => this.face(this.nora, CAGE.x, CAGE.z));
    this.count = `${k0}/${n}`;
    for (let i = k0; i < n; i++) {
      const pc = this.pencils[i];
      // her, this pencil and the next (the open cage only for the first: more would not fit at her size, and the
      // camera would cut the pencil to tap)
      this.focus = () => [...this.herPts(), pc.o.position.clone(), pc.o.position.clone().setY(0.5), ...(i < n - 1 ? [this.pencils[i + 1].o.position.clone()] : []), ...(i === 0 ? [CAGE.clone().setY(1.0)] : [])];
      this.arrowAt(pc.o.position.clone().setY(0.15));
      // offered once the camera has it in the play rect (it eases there; at most a moment)
      await Promise.race([this.until(() => this.inPlay(this.tapBox(pc.o))), this.wait(2)]);
      if (!this.live) return;
      await new Promise<void>((res) => this.offerTaps([{ name: pc.o.name, o: pc.o, go: res }]));
      this.taps = [];
      this.arrowAt(null);
      if (!this.live) return;
      // she walks over, picks it up: crunch!
      await this.walk(this.girl, pc.o.position.x - 0.4, pc.o.position.z, HER_SPEED);
      if (!this.live) return;
      this.face(this.girl, pc.o.position.x, pc.o.position.z);
      void this.girl.actor.playOnce(this.girl.actor.has('pickup') ? 'pickup' : 'idle');
      await this.wait(0.35);
      pc.got = true;
      pc.o.visible = false;
      this.kit.fx.burst(pc.o.position.clone().setY(0.2), 0xffd34d, 12);
      audio.pop(1.3 + i * 0.1, 0.15);
      quests.found(`pencil_${i}`);
      this.count = `${i + 1}/${n}`;
      this.log.push(`pencil_${i}`);
      this.say('arianna', TEXT.hamster.pencils.crunch[i], 1.6);
      await this.wait(0.5);
    }
    // the last pencil is at the door: out to the playground
    await Promise.all([this.walk(this.girl, DOOR_IN.x, DOOR_IN.z, HER_SPEED), this.walk(this.nora, DOOR_IN.x - 0.7, DOOR_IN.z - 0.2, NORA_SPEED)]);
    if (!this.live) return;
    quests.stepDone(def.id, index);
    await this.toYard();
  }

  /** Out the door: both on the playground by the gate. */
  private async toYard(cut = false) {
    if (!cut) await this.anim(0.35, (k) => this.kit.hud.setFade(k * FADE_PEAK));
    this.area = 'yard';
    this.kit.scene.background = new THREE.Color(0x9bdd55);
    this.stand(this.girl, GATE.x, GATE.z, Math.PI);
    this.stand(this.nora, NORA_GATE.x, NORA_GATE.z, -Math.PI * 0.75);
    this.focus = () => [...this.herPts(), ...this.noraPts()];
    this.snap = true;
    if (!cut) { await this.wait(0.15); await this.anim(0.35, (k) => this.kit.hud.setFade((1 - k) * FADE_PEAK)); }
  }

  // ------------------------------------------------------------------ 2 the clue cards
  private clueSet() {
    return HAMSTER_CLUES[(save.quests.times.hamster ?? 0) % HAMSTER_CLUES.length];
  }

  private async doClues(def: QuestDef, index: number) {
    const set = this.clueSet();
    const got = save.quests.active?.got.length ?? 0;
    this.clearThings();
    if (this.area !== 'yard' || got > 0) {
      await this.toYard(true);
      if (got > 0) {
        // a reload: they are where the last clue sent them, its find on the ground
        const s = SPOTS[set[got - 1].spot];
        this.stand(this.girl, s.her[0], s.her[1], 0);
        this.stand(this.nora, s.nora[0], s.nora[1], 0);
        this.face(this.girl, s.at[0], s.at[1]);
        this.layFind(got - 1, s);
      }
    }
    this.count = `${got}/${set.length}`;
    for (let i = got; i < set.length; i++) {
      const c = set[i];
      // Ms. Nora hands her the card
      this.face(this.nora, this.girl.actor.object.position.x, this.girl.actor.object.position.z);
      this.face(this.girl, this.nora.actor.object.position.x, this.nora.actor.object.position.z);
      void this.nora.actor.playOnce(this.nora.actor.has('talk') ? 'talk' : 'wave');
      const cardProp = this.handCard();
      this.focus = () => [...this.herPts(), ...this.noraPts()];
      await this.wait(0.6);
      if (!this.live) return;
      cardProp.removeFromParent();
      await new Promise<void>((res) => this.showClue(c, i, res));
      if (!this.live) return;
      this.say('nora', TEXT.hamster.clue.yes[i % TEXT.hamster.clue.yes.length], 1.6);
      void this.nora.actor.playOnce(this.nora.actor.has('nod') ? 'nod' : 'wave');
      const s = SPOTS[c.spot] ?? SPOTS.swing;
      this.focus = () => [...this.herPts(), ...this.noraPts(), V(s.at[0], 0, s.at[1]), V(s.at[0], 0.6, s.at[1])];
      this.arrowAt(V(s.at[0], 0.7, s.at[1]));
      await Promise.all([this.walk(this.girl, s.her[0], s.her[1], HER_SPEED), this.walk(this.nora, s.nora[0], s.nora[1], NORA_SPEED)]);
      this.arrowAt(null);
      if (!this.live) return;
      this.face(this.girl, s.at[0], s.at[1]);
      this.face(this.nora, s.at[0], s.at[1]);
      this.layFind(i, s);
      quests.found(`clue_${i}`);
      this.count = `${i + 1}/${set.length}`;
      this.log.push(`clue_${i}:${c.spot}`);
      audio.ding(1 + i * 0.15);
      this.kit.fx.burst(V(s.at[0], 0.25, s.at[1]), 0xfff2a8, 18);
      this.say('arianna', i === 0 ? TEXT.hamster.clue.crumb : i === 1 ? TEXT.hamster.clue.prints : TEXT.hamster.clue.peek, 2.2);
      await this.wait(2.0);
    }
    if (!this.live) return;
    quests.stepDone(def.id, index);
  }

  /** The clue card in Ms. Nora's hand for a moment. */
  private handCard() {
    const hand = this.nora.actor.model.getObjectByName('socket_hand_R');
    const o = makeProp(this.asset, 'clue_card');
    if (hand) { o.scale.setScalar(1.6 / Math.max(0.2, hand.getWorldScale(new THREE.Vector3()).x)); hand.add(o); }
    else { const p = this.nora.actor.object.position; o.position.set(p.x, 1.0, p.z + 0.3); o.scale.setScalar(1.6); this.kit.scene.add(o); }
    return o;
  }

  /** What is at a clue's spot: a nibbled crumb, tiny footprints, or Professor Nibbles himself peeking out. */
  private layFind(i: number, s: { at: [number, number] }) {
    const [x, z] = s.at;
    if (i === 0) {
      const c = this.thing('crumb', x, 0.02, z, 3.2);
      c.rotation.y = 0.7;
      c.name = 'clue_crumb';
    } else if (i === 1) {
      const m = new THREE.MeshBasicMaterial({ color: 0xc98a5a, transparent: true, opacity: 0.85 });
      const g = new THREE.Group();
      g.name = 'clue_prints';
      for (let k = 0; k < 8; k++) {
        const f = new THREE.Mesh(new THREE.CircleGeometry(0.03, 10).rotateX(-Math.PI / 2), m);
        f.scale.set(1, 1, 1.4);
        f.position.set(x - 0.5 + k * 0.13 + (k % 2) * 0.02, 0.012, z + 0.35 - k * 0.09 + (k % 2 ? 0.05 : -0.05));
        g.add(f);
      }
      this.kit.scene.add(g);
      this.things.push(g);
    } else this.showHamster(x, z);
  }

  private showHamster(x: number, z: number) {
    if (this.hamster) return this.hamster;
    const h = this.thing('hamster', x, 0, z, 1.7);
    h.name = 'professor_nibbles';
    const her = this.girl.actor.object.position;
    h.rotation.y = Math.atan2(her.x - x, her.z - z);
    h.userData.peek = true;
    this.hamster = h;
    return h;
  }

  private showClue(c: Clue, i: number, res: () => void) {
    const set = this.clueSet();
    this.card.innerHTML = `<div class="t"><i class="emo">🐹</i><span>${TEXT.hamster.clue.title} ${i + 1} of ${set.length}</span></div><p>${c.q}</p>`;
    this.answers.innerHTML = c.choices.map((ch, k) => `<button data-i="${k}"><i class="emo">${ch.icon}</i><span>${ch.text}</span></button>`).join('');
    this.card.hidden = false;
    this.answers.hidden = false;
    audio.pop(1.2, 0.12);
    this.clue = { c, res, wrong: [] };
    this.clueN++;
  }

  private answer(k: number) {
    const q = this.clue;
    if (!q || this.talking) return;
    const ch = q.c.choices[k];
    if (!ch || q.wrong.includes(k)) return;
    const btn = this.answers.querySelector<HTMLButtonElement>(`button[data-i="${k}"]`);
    if (ch.spot === q.c.spot) {
      btn?.classList.add('right');
      audio.ding(1.3);
      this.log.push(`right_${ch.spot}`);
      this.clue = null;
      // the card goes a moment later (game time), unless the next clue's card is already up by then
      const n = this.clueN;
      void this.wait(0.25).then(() => { if (this.clueN === n) { this.card.hidden = true; this.answers.hidden = true; } });
      q.res();
      return;
    }
    // never a punishment: the button fades, Ms. Nora gives a hint
    q.wrong.push(k);
    btn?.classList.add('wrong');
    if (btn) btn.disabled = true;
    audio.pop(0.8, 0.15);
    this.log.push(`wrong_${ch.spot}`);
    void this.nora.actor.playOnce(this.nora.actor.has('nod') ? 'nod' : 'wave');
    this.say('nora', q.c.hint, 3.2);
  }

  // ------------------------------------------------------------------ 3 the carrot
  private async doCarrot(def: QuestDef, index: number) {
    const set = this.clueSet();
    const s = SPOTS[set[set.length - 1].spot] ?? SPOTS.swing;
    if (this.area !== 'yard' || !this.hamster) {
      await this.toYard(true);
      this.clearThings();
      this.hamster = null;
      this.stand(this.girl, s.her[0], s.her[1], 0);
      this.stand(this.nora, s.nora[0], s.nora[1], 0);
      this.showHamster(s.at[0], s.at[1]);
    }
    this.face(this.girl, s.at[0], s.at[1]);
    const h = this.hamster!;
    this.focus = () => [...this.herPts(), ...this.noraPts(), h.position.clone(), h.position.clone().setY(0.4)];
    this.arrowAt(h.position.clone().setY(0.45));
    await this.button('🥕', TEXT.hamster.carrot.button);
    this.arrowAt(null);
    if (!this.live) return;
    // the carrot in her hand; he scurries out, sniffs, climbs into her hands
    const g = this.girl.actor;
    const carrot = makeProp(this.asset, 'carrot');
    carrot.name = 'quest_carrot';
    const hand = g.model.getObjectByName('socket_hand_R');
    if (hand) { carrot.scale.setScalar(1.2 / Math.max(0.2, hand.getWorldScale(new THREE.Vector3()).x)); hand.add(carrot); }
    else { carrot.position.set(0.2, 0.6, 0.25); g.object.add(carrot); }
    this.things.push(carrot);
    audio.pop(1.4, 0.15);
    await this.wait(0.5);
    const her = g.object.position;
    h.userData.peek = false;
    const from = h.position.clone(), to = V(her.x + Math.sin(g.yaw) * 0.35, 0, her.z + Math.cos(g.yaw) * 0.35);
    await this.anim(0.7, (k) => { h.position.lerpVectors(from, to, k); h.position.y = Math.abs(Math.sin(k * Math.PI * 4)) * 0.04; });
    h.rotation.y = g.yaw + Math.PI;
    await this.wait(0.4);
    // up into her hands (both arms: the carry clip)
    this.holdHamster(true);
    audio.sparkle(0.12);
    this.kit.fx.burst(her.clone().setY(0.8), 0xfff2a8, 16);
    carrot.removeFromParent();
    // she turns to us to show him (the camera is behind her otherwise)
    const cp = this.cam.camera.position, y0 = g.yaw;
    let dy = Math.atan2(cp.x - her.x, cp.z - her.z) - y0;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    void this.anim(0.45, (k) => { g.yaw = y0 + dy * k; });
    quests.stepDone(def.id, index);
    this.log.push('carrot');
    await this.talk(def.steps[index].after ?? []);
  }

  /** Professor Nibbles in her hands (with his carrot), nibbling: a little code wobble. */
  private holdHamster(on: boolean) {
    const g = this.girl.actor;
    if (!on) { g.carry = null; return; }
    const h = this.hamster ?? this.showHamster(g.object.position.x, g.object.position.z);
    h.userData.peek = false;
    h.removeFromParent();
    g.object.add(h);
    h.position.set(0, 0.66, 0.26);
    h.rotation.set(0, 0, 0);
    h.scale.setScalar(1.7);
    if (!h.getObjectByName('quest_carrot_small')) {
      const c = makeProp(this.asset, 'carrot');
      c.name = 'quest_carrot_small';
      c.scale.setScalar(0.45);
      c.rotation.set(Math.PI / 2, 0, 0.4);
      c.position.set(0.02, 0.05, 0.08);
      h.add(c);
    }
    g.carry = 'carry';
    g.locomote(0);
    this.wobble = 1;
  }

  // ------------------------------------------------------------------ 4 home to his cage
  private async doCage(def: QuestDef, index: number) {
    const g = this.girl;
    if (this.area === 'yard') {
      if (!this.hamster || this.hamster.parent !== g.actor.object) {
        const set = this.clueSet(), s = SPOTS[set[set.length - 1].spot] ?? SPOTS.swing;
        this.clearThings();
        this.hamster = null;
        this.stand(g, s.her[0], s.her[1], Math.PI);
        this.stand(this.nora, s.nora[0], s.nora[1], 0);
        this.holdHamster(true);
      }
      this.focus = () => [...this.herPts(), ...this.noraPts()];
      await this.button('🏫', TEXT.hamster.cage.button);
      if (!this.live) return;
      await this.anim(0.35, (k) => this.kit.hud.setFade(k * FADE_PEAK));
      this.area = 'class';
      this.kit.scene.background = new THREE.Color(0xfff0d6);
      this.stand(g, DOOR_IN.x, DOOR_IN.z - 0.2, Math.PI);
      this.stand(this.nora, DOOR_IN.x - 0.8, DOOR_IN.z - 0.3, Math.PI);
      this.holdHamster(true);
      this.snap = true;
      await this.wait(0.15);
      await this.anim(0.35, (k) => this.kit.hud.setFade((1 - k) * FADE_PEAK));
    } else if (!this.hamster) this.holdHamster(true);
    if (!this.live || !this.cage) return;
    // a tap on the cage: she walks over, he hops in, the door shuts, the class cheers
    const cage = this.cage;
    // the whole cage (both sides and its top), not only its middle: its touch box must be on the screen
    this.focus = () => [...this.herPts(), CAGE.clone(), CAGE.clone().setY(1.05), V(CAGE.x - 0.5, 0, CAGE.z), V(CAGE.x + 0.55, 0, CAGE.z), V(CAGE.x + 0.55, 1.05, CAGE.z)];
    this.arrowAt(CAGE.clone().setY(1.15));
    // the door to the cage is across the room: a wide shot (her and the cage both) until she sets off
    this.wideShot = true;
    await Promise.race([this.until(() => this.inPlay(this.tapBox(cage))), this.wait(2)]);
    if (!this.live) return;
    await new Promise<void>((res) => this.offerTaps([{ name: 'cage', o: cage, go: res }]));
    this.wideShot = false;
    this.taps = [];
    this.arrowAt(null);
    if (!this.live) return;
    void this.walk(this.nora, NORA_CAGE.x, NORA_CAGE.z + 0.4, NORA_SPEED);
    await this.walk(g, AT_CAGE.x, AT_CAGE.z, HER_SPEED);
    if (!this.live) return;
    this.face(g, CAGE.x, CAGE.z);
    await this.wait(0.3);
    const h = this.hamster!;
    const from = h.getWorldPosition(new THREE.Vector3());
    this.kit.scene.attach(h);
    this.holdHamster(false);
    g.actor.locomote(0);
    const to = CAGE.clone().add(V(0.05, 0.06, 0));
    await this.anim(0.6, (k) => { h.position.lerpVectors(from, to, k); h.position.y += Math.sin(Math.PI * k) * 0.3; });
    h.rotation.y = 0;
    if (this.cageDoor) { const d = this.cageDoor; await this.anim(0.3, (k) => (d.rotation.y = -1.7 * (1 - k))); }
    audio.tone({ freq: 600, to: 400, dur: 0.08, vol: 0.1, type: 'square' });
    this.hamster = h;
    quests.stepDone(def.id, index);
    this.log.push('home');
    // the class cheers
    this.kit.fx.confettiAt(CAGE.clone().setY(1.2), 80);
    audio.jingle();
    void g.actor.playOnce('cheer');
    void this.nora.actor.playOnce(this.nora.actor.has('clap') ? 'clap' : 'wave');
    this.kit.cheerKids();
    await this.wait(1.0);
    await this.talk(def.steps[index].after ?? []);
  }


  // ------------------------------------------------------------------ quest 17: Show and Tell
  /** Show and Tell is on (or on offer). */
  private showOn() {
    const a = save.quests.active;
    return (a ? a.id : quests.offered()?.def.id) === 'showtell';
  }

  /** What she brought (picked at home, kept in the quest's `got` as `pick:<id>`). */
  private pick(): Pick {
    const p = (save.quests.active?.got ?? []).find((g) => g.startsWith('pick:'))?.slice(5);
    return p === 'squish' || p === 'racket' ? p : 'baxter';
  }

  /** The camera kit on a camera of its own (the school's quest camera shows it while a beat runs). */
  private rig(): CamRig {
    return {
      base: (): CamPose => {
        const c = this.cam.camera;
        return { pos: c.position.clone(), look: this.cam.look.clone(), fov: c.fov, shift: c.view ? c.view.offsetY / Math.max(1, c.view.fullHeight) : 0 };
      },
      show: (p) => {
        this.beatView = p;
        if (!p) return;
        const c = this.beatCam, st = this.stage;
        c.position.copy(p.pos);
        c.fov = p.fov;
        c.aspect = st.width / Math.max(1, st.height);
        c.near = 0.05;
        c.lookAt(p.look);
        c.setViewOffset(st.width, st.height, 0, (p.shift ?? 0) * st.height, st.width, st.height);
        c.updateProjectionMatrix();
        c.updateMatrixWorld();
      },
      safe: (pos) => {
        // inside the classroom (or above it), never in a person
        if (pos.y < 2.6) { pos.x = THREE.MathUtils.clamp(pos.x, -4.7, 4.7); pos.z = THREE.MathUtils.clamp(pos.z, -3.7, 3.75); }
        pos.y = Math.max(pos.y, 0.9);
        for (const p of [this.girl, this.nora, this.kit.maya, this.kit.jo]) {
          const o = p.actor.object.position, ex = pos.x - o.x, ez = pos.z - o.z, e = Math.hypot(ex, ez);
          if (e < 0.7 && pos.y < p.height + 0.3) { const k = 0.7 / Math.max(e, 1e-3); pos.x = o.x + ex * k; pos.z = o.z + ez * k; }
        }
      },
      hud: (hidden) => this.stage.container.classList.toggle('q-cine', hidden),
    };
  }

  /** She at the front of the class with what she brought, Ms. Nora by the board, her sandwich on the desk. */
  private async setupShow() {
    if (this.showSet) return;
    this.showSet = true;
    if (!this.asset) this.asset = await loadQuestProps();
    await this.toArea('class', true);
    if (!this.live) return;
    this.setCage(false);
    this.stand(this.girl, FRONT.x, FRONT.z, 0);
    this.stand(this.nora, NORA_FRONT.x, NORA_FRONT.z, Math.atan2(FRONT.x - NORA_FRONT.x, FRONT.z + 1.2 - NORA_FRONT.z));
    this.kit.room.board.draw({ big: 'Show and tell!', small: 'Today!' });
    // Ms. Nora's lunch on her desk (the room's own desk top, found by looking down onto it)
    const top = this.deskTop();
    const sw = makeProp(this.asset, 'sandwich');
    sw.position.set(NORA_DESK.x, top, NORA_DESK.z);
    sw.rotation.y = 0.5;
    sw.scale.setScalar(1.3);
    sw.name = 'quest_sandwich';
    this.kit.scene.add(sw);
    this.sandwich = sw;
    this.showThings.push(sw);
    await this.bring(this.pick());
    this.snap = true;
  }

  private deskTop() {
    const ray = new THREE.Raycaster(V(NORA_DESK.x, 3, NORA_DESK.z), V(0, -1, 0), 0, 3);
    const hit = ray.intersectObject(this.kit.room.root, true).find((h) => h.point.y > 0.3 && h.point.y < 1.3);
    return hit ? hit.point.y : 0.76;
  }

  /** In a hand socket, at a size in metres (the socket's own scale undone). */
  private inHand(a: Actor, side: 'L' | 'R', o: THREE.Object3D, size = 1) {
    const hand = a.model.getObjectByName('socket_hand_' + side);
    if (hand) { o.scale.multiplyScalar(size / Math.max(0.2, hand.getWorldScale(new THREE.Vector3()).x)); hand.add(o); }
    else { o.scale.multiplyScalar(size); o.position.set(side === 'R' ? -0.25 : 0.25, 0.6, 0.2); a.object.add(o); }
    this.showThings.push(o);
    return o;
  }

  /** What she brought: Baxter sitting by her, her squishies (one in her hand), or her racket and belt. */
  private async bring(p: Pick) {
    const g = this.girl.actor;
    if (p === 'baxter') {
      const d = await makeBaxter().catch(() => null);
      if (!d || !this.live) return;
      d.object.position.set(FRONT.x + 0.62, 0, FRONT.z + 0.18);
      d.yaw = -0.2;
      d.rest = 'sit';
      d.play('sit', 1, 0);
      this.kit.scene.add(d.object);
      this.dog = d;
      this.showThings.push(d.object);
    } else if (p === 'squish') {
      await loadSquishyModels().catch(() => null);
      if (!this.live) return;
      const ids = BUILTIN.slice(0, 3);
      const hand = makeSquishyMesh(ids[0], 1);
      this.inHand(g, 'R', hand, 0.2);
      this.squishes = [hand];
      ids.slice(1).forEach((d, i) => {
        const m = makeSquishyMesh(d, 0.2);
        m.position.set(FRONT.x + (i ? 0.48 : -0.5), 0, FRONT.z + 0.3);
        m.rotation.y = i ? -0.3 : 0.3;
        this.kit.scene.add(m);
        this.showThings.push(m);
        this.squishes.push(m);
      });
    } else {
      this.showThings.push(holdRacket(g.model, this.girl.height, 'R'));
      const belt = makeProp(this.asset, 'belt_loose');
      belt.rotation.set(0, 0, Math.PI / 2);
      this.inHand(g, 'L', belt, 1);
    }
    this.log.push('bring:' + p);
  }

  private clearShow() {
    this.close = false;
    for (const o of this.showThings) o.removeFromParent();
    this.showThings = [];
    this.squishes = [];
    this.dog = null;
    this.sandwich = null;
    this.showSet = false;
    this.breath = null;
    this.storyWant = null;
    this.storyQueued = null;
    this.storyOn = false;
    this.beatView = null;
    this.stage.container.classList.remove('q-cine');
  }

  /** Points of what she brought (for framing). */
  private bringPts(): THREE.Vector3[] {
    if (this.dog) { const p = this.dog.object.position; return [V(p.x, 0, p.z), V(p.x, 0.5, p.z)]; }
    return this.squishes.slice(1).map((m) => m.getWorldPosition(new THREE.Vector3()).setY(0.25));
  }

  private kidHeads(): THREE.Vector3[] {
    return [this.kit.maya, this.kit.jo].map((p) => p.actor.object.position.clone().setY(0.95));
  }

  // ---- "Take a big breath"
  private async doBreath(def: QuestDef, index: number) {
    await this.setupShow();
    if (!this.live) return;
    const g = this.girl.actor, pick = this.pick();
    g.rest = g.has('nervous') ? 'nervous' : 'idle';
    g.play(g.rest, 1, 0.2);
    this.focus = () => [...this.closePts(), ...this.bringPts()];
    this.close = true;
    await this.wait(0.5);
    if (!this.live) return;
    // CAM dolly: from the back of the class, over the desks, to her at the front (her knees wobble)
    this.say('arianna', TEXT.showtell.breath.wobble, 3.2);
    const sub = () => this.girl.actor.object.position.clone().setY(0.72);
    await this.qcam.dolly(sub, { dir: V(0.1, 0, 1), from: 6.0, to: 3.3, height: 0.85, lookY: 0.66, fov: 40, secs: 2.8, hold: 1.0 });
    if (!this.live) return;
    void this.nora.actor.playOnce(this.nora.actor.has('talk') ? 'talk' : 'wave');
    this.say('nora', TEXT.showtell.breath.nora, 2.8);
    await this.wait(1.2);
    if (!this.live) return;
    // hold the button: the balloon fills (she breathes in), let go when it is full (she breathes out)
    await new Promise<void>((res) => {
      this.breath = { fill: 0, down: false, res, full: false };
      this.drawHold();
    });
    this.breath = null;
    if (!this.live) return;
    g.rest = 'idle';
    this.say('arianna', TEXT.showtell.breath.out, 1.8);
    audio.noise({ dur: 0.9, vol: 0.05, type: 'bandpass', freq: 900, to: 300 });
    this.log.push('breath');
    quests.stepDone(def.id, index);
    quests.found('pick:' + pick);
    await this.wait(1.4);
  }

  private breathDown(on: boolean) {
    const b = this.breath;
    if (!b || this.talking) return;
    if (on) {
      if (b.down) return;
      b.down = true;
      this.hint.done();
      const g = this.girl.actor;
      // in slowly: the clip's "full" moment comes as the balloon fills
      if (g.has('deep_breath')) g.play('deep_breath', (packEvent('deep_breath', 'full') ?? 1.0) / 1.6, 0.2);
      audio.noise({ dur: 1.5, vol: 0.04, type: 'bandpass', freq: 400, to: 1200 });
      return;
    }
    if (!b.down) return;
    b.down = false;
    if (b.full) {
      const g = this.girl.actor;
      if (g.has('deep_breath')) g.play('deep_breath', 1, 0.1);
      this.kit.fx.burst(g.object.position.clone().setY(1.1), 0xfff2a8, 20);
      audio.ding(1.2);
      const r = b.res;
      b.res = null;
      r?.();
    } else {
      const g = this.girl.actor;
      g.play(g.rest, 1, 0.3);
    }
  }

  private breathUp = () => this.breathDown(false);

  private drawHold() {
    const b = this.breath;
    if (!b) return;
    const label = b.full ? TEXT.showtell.breath.full : TEXT.showtell.breath.button;
    if (this.holdBtn.dataset.label !== label) {
      this.holdBtn.dataset.label = label;
      this.holdBtn.innerHTML = `<i class="bal">🎈</i><span>${label}</span>`;
    }
    this.holdBtn.classList.toggle('full', b.full);
    this.holdBtn.style.setProperty('--fill', (0.55 + 0.9 * b.fill).toFixed(3));
    const pc = (b.fill * 100).toFixed(1);
    this.holdBtn.style.backgroundImage = b.full ? '' : `linear-gradient(90deg, rgba(255,255,255,0.38) ${pc}%, rgba(255,255,255,0) ${pc}%), linear-gradient(#ffb3cf, #ff7aa8)`;
  }

  // ---- "Tell the class"
  private async doTell(def: QuestDef, index: number) {
    await this.setupShow();
    if (!this.live) return;
    const g = this.girl.actor, pick = this.pick();
    const cards = TEXT.showtell.tell.cards[pick];
    g.rest = 'idle';
    g.play('idle', 1, 0.3);
    this.focus = () => [...this.closePts(), ...this.bringPts()];
    this.close = true;
    this.story.innerHTML = STORY_ORDER.map((k) => `<button data-k="${k}"><i class="n">${k + 1}</i><i class="emo">${cards[k][0]}</i><span>${cards[k][1]}</span></button>`).join('');
    this.storyOn = true;
    audio.pop(1.2, 0.12);
    this.count = `0/${cards.length}`;
    for (let k = 0; k < cards.length; k++) {
      this.story.querySelectorAll('button').forEach((b) => b.classList.toggle('next', +b.dataset.k! === k));
      // a tap on this card while she was still saying the last one counts now
      if (this.storyQueued === k) { this.storyQueued = null; audio.ding(1.1 + k * 0.12); }
      else {
        this.storyQueued = null;
        await new Promise<void>((res) => (this.storyWant = { next: k, res, wrong: 0 }));
      }
      if (!this.live) return;
      const rb = this.story.querySelector(`button[data-k="${k}"]`);
      rb?.classList.add('read');
      rb?.classList.remove('next');
      this.count = `${k + 1}/${cards.length}`;
      this.log.push('card' + k);
      // she says it, holding it out proudly
      g.rest = g.has('present_show') ? 'present_show' : 'idle';
      g.play(g.rest, 1, 0.25);
      this.say('arianna', cards[k][1], 2.2);
      if (pick === 'baxter' && this.dog) { void this.dog.playOnce(k === 2 ? 'jump' : 'bark'); if (k === 0) audio.bark(); }
      if (pick === 'squish') { this.pulse = 0.6; audio.squeak(1.4); }
      await this.wait(2.0);
      if (!this.live) return;
      // Baxter slips off while nobody looks (he has seen the sandwich)
      if (pick === 'baxter' && k === 1) void this.sneak();
    }
    this.storyWant = null;
    this.storyOn = false;
    this.story.hidden = true;
    this.count = null;
    g.rest = 'idle';
    g.play('cheer', 1, 0.3);
    quests.stepDone(def.id, index);
    // the class claps: CAM pullback from her to the whole room
    this.close = false;
    this.kit.cheerKids();
    void this.nora.actor.playOnce(this.nora.actor.has('clap') ? 'clap' : 'wave');
    audio.jingle();
    this.kit.fx.confettiAt(this.girl.actor.object.position.clone().setY(1.5), 60);
    this.say('maya', TEXT.showtell.tell.clap, 2.4);
    const subs = () => [this.girl.actor.object.position.clone().setY(0.8), ...this.kidHeads(), this.nora.actor.object.position.clone().setY(1.2)];
    await this.qcam.pullback(subs, { near: 2.6, far: 6.4, pitch: 30, fov: 46, secs: 2.6, hold: 0.8 });
    if (!this.live) return;
    g.play('idle', 1, 0.3);
    const end = TEXT.showtell.tell.end[pick];
    if (pick === 'baxter') await this.endBaxter(end);
    else if (pick === 'squish') await this.endSquish(end);
    else await this.endFive(end);
  }

  private storyTap(k: number) {
    const w = this.storyWant;
    const btn = this.story.querySelector<HTMLButtonElement>(`button[data-k="${k}"]`);
    if (!btn || btn.classList.contains('read')) return;
    // between two cards (she is still saying the last one): keep the tap for when she is done
    if (!w && this.storyOn && !this.talking) { this.storyQueued = k; return; }
    if (!w || this.talking || this.qcam.active) return;
    if (k === w.next) {
      audio.ding(1.1 + k * 0.12);
      const b = this.boxOf(btn);
      if (b) this.hint.good(b.x + b.w / 2, b.y);
      const r = w.res;
      w.res = null;
      this.storyWant = null;
      r?.();
      return;
    }
    // not that one yet: it wobbles, the ring goes to the right one
    w.wrong++;
    btn.classList.remove('shake');
    void btn.offsetWidth;
    btn.classList.add('shake');
    audio.pop(0.8, 0.12);
    this.log.push('card_wrong' + k);
  }

  /** Baxter trots off to Ms. Nora's desk (and the sandwich). */
  private async sneak() {
    const d = this.dog;
    if (!d) return;
    await d.moveTo(BAX_DESK.x, BAX_DESK.z, 1.6, this.worlds.class);
    if (!this.live || !this.dog) return;
    d.yaw = Math.atan2(NORA_DESK.x - BAX_DESK.x, NORA_DESK.z - BAX_DESK.z);
    void d.playOnce('sniff');
    this.log.push('sneak');
  }

  private async endBaxter(end: [Who, string][]) {
    const d = this.dog;
    await this.talk([end[0]]);
    if (!this.live) return;
    // everyone looks at the desk: the sandwich has a big bite out of it, and Baxter...
    if (d && Math.hypot(d.object.position.x - BAX_DESK.x, d.object.position.z - BAX_DESK.z) > 0.4) { d.stop(); d.object.position.set(BAX_DESK.x, 0, BAX_DESK.z); }
    this.focus = () => [...this.herPts(), ...this.noraPts(), V(NORA_DESK.x, 0.9, NORA_DESK.z), ...(d ? [V(d.object.position.x, 0, d.object.position.z)] : [])];
    for (const p of [this.girl, this.nora]) this.face(p, NORA_DESK.x, NORA_DESK.z);
    // CAM dolly: in on the desk (the bitten sandwich, Baxter, Ms. Nora), high enough to clear the kids' heads
    const desk = V((NORA_DESK.x + BAX_DESK.x) / 2 + 0.25, 0.45, (NORA_DESK.z + BAX_DESK.z) / 2);
    void this.qcam.dolly(() => desk, { dir: V(0.2, 0, 1), from: 4.9, to: 4.2, height: 2.3, lookY: 0.5, fov: 50, secs: 2.4, hold: 1.2 });
    await this.wait(0.8);
    if (!this.live) return;
    if (this.sandwich) {
      const b = makeProp(this.asset, 'sandwich_bitten');
      b.position.copy(this.sandwich.position);
      b.rotation.copy(this.sandwich.rotation);
      b.scale.copy(this.sandwich.scale);
      b.name = 'quest_sandwich_bitten';
      this.sandwich.removeFromParent();
      this.kit.scene.add(b);
      this.showThings.push(b);
      this.sandwich = b;
      this.kit.fx.burst(b.position.clone().setY(b.position.y + 0.1), 0xf3d9a4, 14);
    }
    await this.wait(0.5);
    if (!this.live) return;
    // BURP
    if (d) {
      void d.playOnce('bark');
      const at = this.screen(d.object.position.clone().setY(0.7));
      this.hint.good(at.x, at.y - 20);
      this.say('baxter', TEXT.showtell.tell.burp, 1.8);
    }
    audio.tone({ freq: 140, to: 80, dur: 0.45, vol: 0.18, type: 'sawtooth' });
    this.log.push('burp');
    await this.wait(1.0);
    if (!this.live) return;
    await this.talk([end[1]]);
  }

  private async endSquish(end: [Who, string][]) {
    // her squishies hop over to Maya and Jo: the whole class squeezes one
    const kids = [this.kit.maya, this.kit.jo];
    await Promise.all(this.squishes.slice(1).map(async (m, i) => {
      const kid = kids[i];
      const hand = kid.actor.model.getObjectByName('socket_hand_R');
      const to = hand ? hand.getWorldPosition(new THREE.Vector3()) : kid.actor.object.position.clone().setY(0.75);
      const from = m.position.clone();
      audio.pop(1.3 + i * 0.2, 0.15);
      await this.anim(0.6, (k) => { m.position.lerpVectors(from, to, k); m.position.y += Math.sin(Math.PI * k) * 0.8; });
      if (hand) { m.position.set(0, 0, 0); m.scale.setScalar(0.18 / Math.max(0.2, hand.getWorldScale(new THREE.Vector3()).x)); hand.add(m); }
    }));
    if (!this.live) return;
    this.focus = () => [...this.herPts(), ...this.kidHeads(), ...this.kidHeads().map((p) => p.clone().setY(0.4))];
    for (const [who, text] of end) {
      this.pulse = 0.8;
      audio.squeak(who === 'jo' ? 1.0 : 1.5);
      audio.squish();
      await this.talk([[who, text]]);
      if (!this.live) return;
    }
  }

  private async endFive(end: [Who, string][]) {
    // Jo comes up to the front: high five!
    const jo = this.kit.jo;
    const to = { x: FRONT.x - 0.62, z: FRONT.z + 0.42 };
    this.focus = () => [...this.herPts(), V(jo.actor.object.position.x, 0, jo.actor.object.position.z), V(jo.actor.object.position.x, jo.height, jo.actor.object.position.z)];
    await this.walk(jo, to.x, to.z, 1.3);
    if (!this.live) return;
    this.face(jo, FRONT.x, FRONT.z);
    this.face(this.girl, to.x, to.z);
    await this.talk(end);
    if (!this.live) return;
    await this.button('✋', TEXT.showtell.tell.five);
    if (!this.live) return;
    for (const p of [this.girl, jo]) void p.actor.playOnce(p.actor.has('high_five') ? 'high_five' : 'cheer');
    await this.wait(packEvent('high_five', 'slap') ?? 0.58);
    if (!this.live) return;
    audio.pop(1.6, 0.25);
    audio.sparkle(0.14);
    const mid = this.girl.actor.object.position.clone().lerp(jo.actor.object.position, 0.5).setY(1.15);
    this.kit.fx.burst(mid, 0xfff2a8, 26);
    this.hint.good(this.screen(mid).x, this.screen(mid).y, TEXT.showtell.tell.five);
    this.log.push('high_five');
    await this.wait(0.9);
  }

  /** Every frame while it is on: the balloon, Baxter, the squishies' squeeze. */
  private showFrame(dt: number) {
    const b = this.breath;
    if (b) {
      if (b.down && !b.full) b.fill = Math.min(1, b.fill + dt / 1.6);
      else if (!b.down && !b.full) b.fill = Math.max(0, b.fill - dt / 0.9);
      if (b.fill >= 1 && !b.full) { b.full = true; audio.sparkle(0.12); }
      this.drawHold();
    }
    this.dog?.update(dt);
    this.pulse = Math.max(0, this.pulse - dt);
    for (const m of this.squishes) {
      const k = this.pulse > 0 ? Math.sin(this.pulse * 18) * 0.18 * this.pulse : 0;
      m.scale.y = m.scale.x * (1 - Math.abs(k));
    }
  }

  private showDescribe() {
    if (!this.showSet && !this.storyWant && !this.breath) return null;
    return {
      pick: this.pick(),
      dog: this.dog ? { x: +this.dog.object.position.x.toFixed(2), z: +this.dog.object.position.z.toFixed(2) } : null,
      sandwich: this.sandwich?.name ?? null,
      hold: this.breath ? { fill: +this.breath.fill.toFixed(2), full: this.breath.full, box: this.boxOf(this.holdBtn), text: this.holdBtn.textContent?.trim() ?? '' } : null,
      story: this.storyOn && !this.story.hidden ? [...this.story.querySelectorAll<HTMLButtonElement>('button[data-k]')].map((b) => ({ k: +b.dataset.k!, text: b.textContent?.trim() ?? '', read: b.classList.contains('read'), next: b.classList.contains('next'), box: this.boxOf(b) })) : null,
      next: this.storyWant?.next ?? null,
      beat: this.qcam.moveName,
      cam: this.qcam.describe(),
      herPx: this.herPx(),
    };
  }

  /** Her height on the screen now (px), through whichever camera shows. */
  private herPx() {
    const cam = this.beatView ? this.beatCam : this.cam.camera, p = this.girl.actor.object.position;
    const a = p.clone().project(cam), b = p.clone().setY(this.girl.height).project(cam);
    return Math.round(Math.abs(a.y - b.y) / 2 * this.stage.height);
  }

  // ------------------------------------------------------------------ the thumb button, taps
  private button(icon: string, label: string) {
    this.btn.innerHTML = `<i class="emo">${icon}</i><span>${label}</span>`;
    return new Promise<void>((res) => (this.btnPress = res));
  }

  /** A tap on the play rect while 3D things can be tapped: the nearest touch box it is in. */
  private tapAt(x: number, y: number) {
    if (this.qcam.active) { this.qcam.skip(); return; }
    if (this.talking) { this.tapLine(); return; }
    for (const t of this.taps) {
      const b = this.tapBox(t.o);
      if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { const go = t.go; this.taps = []; audio.pop(1.2, 0.1); this.hint.good(x, y); go(); return; }
    }
    // a miss: never silent, never punished: the ring on the right thing wobbles and the hand shows
    if (this.taps.length) { this.hint.wrong(); audio.pop(0.8, 0.08); }
  }

  /** A thing's touch box on screen: its projected box, at least 64 px a side, centred on it. */
  /** Things to tap from now on: the layer takes touches at once (not only from the next frame). */
  private offerTaps(t: { name: string; o: THREE.Object3D; go: () => void }[]) {
    this.taps = t;
    this.syncTapLayer();
  }

  private syncTapLayer() {
    const p = this.stage.playRect();
    this.tapLayer.hidden = (!this.taps.length && !this.qcam.active) || !!this.talking || this.ui.cardOpen;
    if (!this.tapLayer.hidden) Object.assign(this.tapLayer.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px` });
  }

  private inPlay(b: { x: number; y: number; w: number; h: number } | null) {
    const p = this.stage.playRect();
    return !!b && b.x >= p.x && b.y >= p.y && b.x + b.w <= p.x + p.w && b.y + b.h <= p.y + p.h;
  }

  private tapBox(o: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(o);
    if (box.isEmpty()) return null;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const p = V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      const s = this.screen(p);
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(64, x1 - x0), h = Math.max(64, y1 - y0);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  private screen(p: THREE.Vector3) {
    const v = p.clone().project(this.beatView ? this.beatCam : this.cam.camera);
    return { x: ((v.x + 1) / 2) * this.stage.width, y: ((1 - v.y) / 2) * this.stage.height };
  }

  private arrowAt(p: THREE.Vector3 | null) {
    this.arrow.visible = !!p;
    if (p) this.arrow.userData.at = p.clone();
  }

  // ------------------------------------------------------------------ the camera
  private herPts() {
    const p = this.girl.actor.object.position;
    return [V(p.x - 0.3, 0, p.z), V(p.x + 0.3, 0, p.z), V(p.x, this.girl.height + 0.1, p.z)];
  }

  /** Her with a little room round her (the close shot at the front: about 150 px tall, not a face filling the screen). */
  private closePts() {
    const p = this.girl.actor.object.position;
    return [V(p.x - 1.3, 0, p.z), V(p.x + 1.3, 0, p.z), V(p.x, this.girl.height + 0.45, p.z)];
  }

  private noraPts() {
    const p = this.nora.actor.object.position;
    return [V(p.x, 0, p.z), V(p.x, this.nora.height + 0.1, p.z)];
  }

  /** The band of the play rect the 3D view uses: under the strip (or the clue card), above the thumb button. */
  private viewRect() {
    const st = this.stage, play = st.playRect();
    let top = Math.max(play.y, this.ui.stripBottom() + 6);
    if (!this.card.hidden) { const r = this.boxOf(this.card); if (r) top = Math.max(top, r.y + r.h + 6); }
    // 34 px off the bottom: a thing on the floor at the frame's edge still has its whole 64 px touch box in the play rect
    let bottom = play.y + play.h - 34;
    if (this.storyOn && !this.story.hidden) { const r = this.boxOf(this.story); if (r && r.h > 0) bottom = Math.min(bottom, r.y - 8); }
    if (this.breath) { const r = this.boxOf(this.holdBtn); if (r && r.h > 0) bottom = Math.min(bottom, r.y - 8); }
    return { x: 0, y: top, w: st.width, h: Math.max(160, bottom - top) };
  }

  private shot(): Shot {
    const g = this.girl, p = g.actor.object.position;
    const pts = this.focus();
    // (Show and Tell's intro, before she goes home to pick: still the establishing shot, Ms. Nora in it)
    const a = save.quests.active, intro = !a || (a.id === 'showtell' && a.step === 0);
    const offerPts = this.area === 'class' && intro ? [...this.noraPts(), ...(this.showOn() ? [] : [CAGE.clone(), CAGE.clone().setY(0.9)]), ...this.herPts()] : [];
    const all = [...this.herPts(), ...pts, ...offerPts];
    // on offer: an establishing shot (Ms. Nora with her "!", the open cage and Arianna all in it)
    // show and tell at the front: lower and nearer, she is the one everybody looks at (the class behind the camera)
    if (this.close) return { points: all, pitch: 24, girl: V(p.x, 0, p.z), girlH: g.height, minGirl: 150 };
    if (offerPts.length || this.wideShot) return { points: all, pitch: 50, girl: V(p.x, 0, p.z), girlH: g.height, wide: true };
    return { points: all, pitch: this.area === 'class' ? 50 : 46, girl: V(p.x, 0, p.z), girlH: g.height, minGirl: 90 };   // (no keepTop for Ms. Nora: lifting the view for her head pushed the thing to tap off the bottom; the steps put her in `focus` when she matters)
  }

  // ------------------------------------------------------------------ frame
  protected frame(dt: number) {
    if (!this.held) return;
    const st = this.stage;
    this.cam.update(dt, this.shot(), st.width, st.height, this.viewRect(), this.snap, 3);
    this.snap = false;
    this.qcam.update(dt);
    this.school.questCam = this.beatView ? this.beatCam : this.cam.camera;
    this.showFrame(dt);
    this.school.questLight = this.cam.look;
    // the arrow bounces over the thing to go to
    if (this.arrow.visible) {
      const at = this.arrow.userData.at as THREE.Vector3;
      this.arrow.position.copy(at).setY(at.y + 0.12 + Math.abs(Math.sin(this.t * 4)) * 0.12);
      this.arrow.rotation.y += dt * 2;
    }
    // Professor Nibbles: peeking (up and down) or nibbling in her hands (a wobble)
    const h = this.hamster;
    if (h) {
      if (h.userData.peek) { h.position.y = Math.max(0, Math.sin(this.t * 2.2)) * 0.06; h.scale.y = h.scale.x * (1 + Math.sin(this.t * 9) * 0.05); }
      else if (h.parent === this.girl.actor.object) { h.rotation.z = Math.sin(this.t * 14) * 0.08 * this.wobble; h.rotation.x = Math.sin(this.t * 7) * 0.05; h.scale.y = h.scale.x * (1 + Math.sin(this.t * 18) * 0.04); }
    }
    // the pencils twinkle now and then
    for (const pc of this.pencils) if (!pc.got && Math.random() < dt * 0.8) this.kit.fx.burst(pc.o.position.clone().setY(0.12), 0xfff2a8, 3);
    // what takes touches now
    this.syncTapLayer();
    this.btn.hidden = !this.btnPress || !!this.talking || this.ui.cardOpen;
    this.holdBtn.hidden = !this.breath || !!this.talking || this.ui.cardOpen;
    this.story.hidden = !this.storyOn || this.ui.cardOpen;
    this.steerHint(dt);
  }

  /** What to touch now: the "!" over Ms. Nora, the pencil or the cage (ring + tapping hand, the Baxter pointer
   *  at the edge while it is still off the screen), or the thumb button (Carrot, Back to class). */
  private steerHint(dt: number) {
    const free = !this.talking && !this.ui.cardOpen;
    const key = this.offeredBy && !this.talking ? 'bang' : this.taps.length && free ? 'tap:' + this.taps[0].name : this.btnPress && !this.btn.hidden ? 'btn'
      : this.breath && !this.holdBtn.hidden && !this.breath.full ? 'hold' : this.breath?.full && !this.holdBtn.hidden ? 'letgo' : this.storyWant && free ? 'story:' + this.storyWant.next + ':' + this.storyWant.wrong : '';
    if (key !== this.hintKey) {
      this.hintKey = key;
      if (key === 'bang') this.hint.set({ gesture: 'tap', at: () => { const b = this.ui.bangBox(); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: 42 } : null; } });
      else if (key.startsWith('tap:')) {
        const o = this.taps[0].o;
        this.hint.set({ gesture: 'tap', now: true, at: () => {
          const b = this.tapBox(o);
          if (!b) return null;
          // the ring stays on the part of it that is on the screen (the touch box reaches past the edge a little)
          const v = this.viewRect(), r = Math.max(36, Math.min(60, Math.min(b.w, b.h) / 2 + 6));
          const x = b.x + b.w / 2, y = b.y + b.h / 2;
          if (x < -20 || x > v.w + 20 || y < v.y - 20 || y > v.y + v.h + 20) return null;
          return { x: Math.max(r, Math.min(v.w - r, x)), y: Math.max(v.y + r, Math.min(v.y + v.h - r, y)), r };
        } });
      } else if (key === 'btn') this.hint.set({ gesture: 'tap', at: () => { const b = this.boxOf(this.btn); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.min(52, b.h / 2 + 10) } : null; } });
      else if (key === 'hold') this.hint.set({ gesture: 'hold', now: true, at: () => { const b = this.boxOf(this.holdBtn); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.min(52, b.h / 2 + 10) } : null; } });
      else if (key.startsWith('story:')) {
        const k = this.storyWant!.next;
        this.hint.set({ gesture: 'tap', now: this.storyWant!.wrong > 0 || k === 0, at: () => { const b = this.boxOf(this.story.querySelector(`button[data-k="${k}"]`)); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.min(44, b.h / 2 + 8) } : null; } });
      }
      else this.hint.set(null);
    }
    this.hint.update(dt);
    // the thing to tap is still off the screen: Baxter's face at the edge, pointing at it
    let ptr: { x: number; y: number; angle: number } | null = null;
    if (key.startsWith('tap:') && this.taps.length) {
      const b = this.tapBox(this.taps[0].o), v = this.viewRect();
      const cx = b ? b.x + b.w / 2 : 0, cy = b ? b.y + b.h / 2 : 0;
      if (b && (cx < -20 || cx > v.w + 20 || cy < v.y - 20 || cy > v.y + v.h + 20)) {
        const st = this.stage, M = 44;
        const c = { x: st.width / 2, y: v.y + v.h / 2 };
        const t = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        const dx = t.x - c.x, dy = t.y - c.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
        let k = Infinity;
        if (ux > 1e-6) k = Math.min(k, (st.width - M - c.x) / ux); else if (ux < -1e-6) k = Math.min(k, (M - c.x) / ux);
        if (uy > 1e-6) k = Math.min(k, (v.y + v.h - M - c.y) / uy); else if (uy < -1e-6) k = Math.min(k, (v.y + M - c.y) / uy);
        if (!Number.isFinite(k)) k = 0;
        ptr = { x: c.x + ux * k, y: c.y + uy * k, angle: Math.atan2(uy, ux) };
      }
    }
    this.ui.placePointer(ptr);
  }

  protected head(who: Who): { x: number; y: number } | null {
    // Baxter (show and tell): over his head
    if (who === 'baxter' && this.dog) { const o = this.dog.object.position; return this.screen(V(o.x, 0.75, o.z)); }
    const p = who === 'nora' ? this.nora : who === 'arianna' ? this.girl : who === 'maya' ? this.kit.maya : who === 'jo' ? this.kit.jo : null;
    if (!p) return null;
    const o = p.actor.object.position;
    const s = this.screen(V(o.x, (p.seatTop !== null ? 0.75 : 1) * p.height + 0.12 + o.y, o.z));
    const st = this.stage, play = st.playRect();
    // a clue card up: the bubble goes under it (never over the question), pointing down at whoever talks
    const card = this.card.hidden ? null : this.boxOf(this.card);
    const under = card ? card.y + card.h + this.ui.say.offsetHeight + 16 + 8 : -Infinity;
    if (s.x < 10 || s.x > st.width - 10 || s.y < play.y || s.y > play.y + play.h) return card ? { x: st.width / 2, y: under } : null;
    return { x: s.x, y: Math.max(s.y, under) };
  }

  protected onReward(_def: QuestDef, _r: Reward) {
    this.kit.fx.confettiAt(this.girl.actor.object.position.clone().setY(1.3), 120);
  }

  protected afterReward() {
    this.kit.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    this.release();
  }

  /** The quest is done with the school: the hamster is home, the lesson starts. */
  private release() {
    this.clearShow();
    this.clearThings();
    this.hamster?.removeFromParent();
    this.hamster = null;
    this.holdHamster(false);
    this.setCage(false);
    this.arrowAt(null);
    this.wideShot = false;
    this.close = false;
    this.held = false;
    this.school.questRelease();
  }

  describe() {
    const boxes: Record<string, unknown> = {};
    for (const t of this.taps) boxes[t.name] = this.tapBox(t.o);
    const answers = this.answers.hidden ? [] : [...this.answers.querySelectorAll<HTMLButtonElement>('button[data-i]')].map((b) => ({ i: +b.dataset.i!, text: b.textContent?.trim() ?? '', wrong: b.classList.contains('wrong'), box: this.boxOf(b) }));
    const h = this.hamster;
    return {
      ...this.baseDescribe(),
      hint: this.hint.describe(),
      held: this.held,
      area: this.area,
      taps: boxes,
      button: this.btn.hidden ? null : { text: this.btn.textContent?.trim() ?? '', box: this.boxOf(this.btn) },
      clue: this.card.hidden ? null : { text: this.card.textContent?.replace(/\s+/g, ' ').trim() ?? '', box: this.boxOf(this.card), answer: this.clue ? this.clue.c.choices.findIndex((c) => c.spot === this.clue!.c.spot) : null },
      answers,
      set: (save.quests.times.hamster ?? 0) % HAMSTER_CLUES.length,
      her: { x: +this.girl.actor.object.position.x.toFixed(2), z: +this.girl.actor.object.position.z.toFixed(2), carry: this.girl.actor.carry },
      nora: { x: +this.nora.actor.object.position.x.toFixed(2), z: +this.nora.actor.object.position.z.toFixed(2) },
      hamster: h ? { inHands: h.parent === this.girl.actor.object, peek: !!h.userData.peek, box: this.tapBox(h) } : null,
      cage: this.cage ? { door: this.cageDoor ? +this.cageDoor.rotation.y.toFixed(2) : null, box: this.tapBox(this.cage) } : null,
      pencils: this.pencils.map((p) => ({ i: p.i, got: p.got })),
      show: this.showDescribe(),
      log: this.log.slice(-16),
    };
  }

  dispose() {
    super.dispose();
    this.hint.dispose();
    this.clearThings();
    this.setCage(false);
    this.arrow.removeFromParent();
    this.tapLayer.remove();
    this.btn.remove();
    this.card.remove();
    this.answers.remove();
    this.clearShow();
    this.qcam.stop();
    this.holdBtn.remove();
    this.story.remove();
    window.removeEventListener('pointerup', this.breathUp);
    window.removeEventListener('pointercancel', this.breathUp);
    if (this.school.questTick) this.school.questTick = null;
    this.school.questCam = null;
    this.school.questLight = null;
  }
}

/** The bouncing pink arrow (the home's quest arrow, in small). */
function makeArrow() {
  const g = new THREE.Group();
  g.name = 'quest_arrow';
  const m = new THREE.MeshBasicMaterial({ color: 0xff6fa0, depthTest: false, transparent: true, toneMapped: false });
  const rim = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, toneMapped: false, side: THREE.BackSide });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 20).rotateX(Math.PI).translate(0, 0.11, 0), m);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 14).translate(0, 0.31, 0), m);
  const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.27, 20).rotateX(Math.PI).translate(0, 0.115, 0), rim);
  const shaft2 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 14).translate(0, 0.31, 0), rim);
  for (const x of [cone2, shaft2]) x.renderOrder = 30;
  for (const x of [cone, shaft]) x.renderOrder = 31;
  g.add(cone2, shaft2, cone, shaft);
  g.visible = false;
  return g;
}

registerQuestScene('school', (scene) => new SchoolQuests(scene as unknown as SchoolScene));
