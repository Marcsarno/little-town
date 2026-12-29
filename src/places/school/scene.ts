// The school: one short lesson in the classroom, then recess on the playground (docs/places/school.md).
// Portrait: the question card is at the top, the classroom with Arianna, Maya, Jo and Ms. Nora below it,
// the answers in the thumb zone. Nothing can be failed or lost: a wrong tap gives a gentle hint and she
// tries again; there is no timer. After the last question the bell rings and it is recess (recess.ts);
// when the bell rings again everyone is back at their desks and the end card shows 1-3 stars.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { Daylight } from '../../core/lights';
import { loadModel } from '../../core/models';
import { seeded } from '../../core/rng';
import { placeSave, save, writeSave } from '../../core/save';
import { tween } from '../../core/tween';
import { Fx } from '../../game/fx';
import type { GameScene } from '../../game/scene-manager';
import type { PlaceContext } from '../registry';
import { ACT_IDS, girlPos, type ActId } from './activities';
import { boardFor } from './board';
import { buildLesson, nextLevel, starsFor, isTappable, LESSON_LENGTH, MATH_POOL, READING_POOL } from './lesson';
import { loadPeople, seatErr, seatedClip, sitOn, standUp, type Person } from './people';
import { generate, STATIC_BANK } from './questions';
import { Recess, ring } from './recess';
import { RecessUi } from './recess-ui';
import { loadRoom, type Room } from './room';
import { FADE_PEAK, subjectOf, type Level, type Question, type Subject } from './types';
import { SchoolUi } from './ui';
import { quests } from '../../game/quests/manager';
import './quest';
import { Cine } from '../tennis/cine';
import { PlaceHint } from '../tennis/place-hint';
import type { IpadHost } from '../../game/ipad/host';
import { awayBusy } from '../../game/ipad/data';

interface Slice extends Record<string, unknown> {
  /** lessons finished */
  lessons: number;
  /** stars earned at school, all visits */
  stars: number;
  /** ids of the questions she has been asked (newest last) */
  seen: string[];
  /** how hard the reading and the math are for her now (1 easy .. 3 harder) */
  levelR: number;
  levelM: number;
  /** recesses played (hopscotch counts by 2s after the first) */
  recesses: number;
}

const SEEN_MAX = 400;
const lvl = (v: unknown): Level => (v === 2 || v === 3 ? v : 1);
const SIT_YAW = Math.PI;
/** The classmates' chairs (Arianna's is desk_arianna, row 0 col 2): Maya next to her, Jo behind Maya. */
const MAYA_SEAT = 'seat_0_1', JO_SEAT = 'seat_1_1';

type Phase = 'lesson' | 'toRecess' | 'recess' | 'toClass' | 'done';

export class SchoolScene implements GameScene {
  readonly id = 'school';
  readonly scene = new THREE.Scene();
  private classCam = new THREE.PerspectiveCamera(30, 390 / 844, 0.5, 80);
  private room!: Room;
  private light!: Daylight;
  private fx!: Fx;
  private ui!: SchoolUi;
  private rui!: RecessUi;
  private recess!: Recess;
  private girl!: Person;
  private teacher!: Person;
  private maya!: Person;
  private jo!: Person;
  private slice!: Slice;
  private lesson: Question[] = [];
  private order: number[] = [];
  private idx = 0;
  private wrongHere = false;
  private answered = false;
  private wrongTotal = 0;
  private firstTry: Record<Subject, number> = { reading: 0, math: 0 };
  private asked: Record<Subject, number> = { reading: 0, math: 0 };
  private stage: 'asking' | 'answered' | 'end' | 'left' = 'asking';
  private phase: Phase = 'lesson';
  private stars = 0;
  private lessonStars = 0;
  private bonus = 0;
  private idleT = 0;
  private bellT = 9;
  private teacherClap = 0;
  /** What the people did on the last right answer (for the tests: the clips are short). */
  private lastReact: { girl: string; teacher: string } | null = null;
  private kidT: number[] = [2.5, 5];
  private handUp: Person | null = null;
  private seats: Record<string, { x: number; z: number; top: number }> = {};
  private played: ActId[] = [];
  /** The arrival move into the classroom and the little push at a right answer (../tennis/cine.ts). */
  private readonly cine = new Cine();
  private frameDt = 0;
  /** Ring + ghost hand on the Next button when she waits after a right answer. */
  private hint!: PlaceHint;
  private skipCine = () => this.cine.skip();

  constructor(private ctx: PlaceContext) {}

  get camera() {
    if (this.questCam) return this.questCam;
    return this.phase === 'recess' || this.phase === 'toClass' ? this.recess.cam.camera : this.classCam;
  }

  // ------------------------------------------------------------------ load
  async load() {
    const [asset, people] = await Promise.all([loadModel('school'), loadPeople()]);
    this.room = await loadRoom(asset);
    this.scene.add(this.room.root);
    this.scene.background = new THREE.Color(0xfff0d6);
    this.light = new Daylight(this.scene, 9);
    this.light.follow(new THREE.Vector3(0, 0, -1));
    this.light.sun.shadow.camera.far = 40;
    this.light.sun.shadow.camera.updateProjectionMatrix();
    this.fx = new Fx(this.scene);
    ({ girl: this.girl, teacher: this.teacher, maya: this.maya, jo: this.jo } = people);
    for (const p of [this.girl, this.teacher, this.maya, this.jo]) this.scene.add(p.actor.object);

    // the chairs: where each one is and how high its seat is (a ray down onto the model's chair)
    const L = this.room.layout;
    const da = this.room.spawn('desk_arianna');
    const seatAt = (x: number, z: number) => ({ x, z, top: this.room.chairTop(x, z, this.room.real ? 0.26 : 0.345) });
    this.seats.arianna = seatAt(da[0], da[2]);
    for (const [who, id, k] of [['maya', MAYA_SEAT, 0], ['jo', JO_SEAT, 3]] as const) {
      const s = L.seats.find((q) => q.id === id) ?? L.seats[k];
      this.seats[who] = seatAt(s.pos[0], s.pos[1]);
    }
    this.toClassroom();

    this.slice = placeSave<Slice>('school', { lessons: 0, stars: 0, seen: [], levelR: 1, levelM: 1, recesses: 0 });
    if (!Array.isArray(this.slice.seen)) this.slice.seen = [];
    this.slice.seen = this.slice.seen.filter((s) => typeof s === 'string');
    for (const k of ['lessons', 'stars', 'recesses'] as const) if (!(Number.isInteger(this.slice[k]) && (this.slice[k] as number) >= 0)) this.slice[k] = 0;
    this.slice.levelR = lvl(this.slice.levelR);
    this.slice.levelM = lvl(this.slice.levelM);

    const rng = seeded((save.day * 7919 + this.slice.lessons * 104729 + Math.floor(Math.random() * 1e6)) | 0);
    this.lesson = buildLesson({ reading: this.slice.levelR as Level, math: this.slice.levelM as Level }, new Set(this.slice.seen), rng);
    this.shuffleRng = rng;
    this.ui = new SchoolUi(this.ctx.stage.container);
    this.ui.noteLimit = () => this.ctx.stage.thumbZone().y;
    this.ui.on('choose', (k) => { this.idleT = Math.min(this.idleT, 0); this.choose(k); });
    this.ui.on('next', () => this.next());
    this.hint = new PlaceHint(this.ctx.stage.container);
    this.ui.on('done', () => this.done());
    // "✕ Leave" (the one way out, there from the first frame): at the end it is the normal end (the stars); before it,
    // she just goes (nothing is lost; the lesson starts fresh next time)
    this.ui.on('leave', () => this.leaveNow());
    this.rui = new RecessUi(this.ctx.stage.container);
    this.rui.onButton = (b, arg) => {
      if (b === 'back') this.recess.bell();
      else if (b === 'done') this.recess.act?.wrapUp();
      else if (b === 'again') this.recess.act?.again();
      else if (b === 'beat') this.recess.beat();
      else if (b === 'go') this.recess.go();
      else if (b === 'mark' && arg) this.recess.walkToToy(arg as ActId);
    };
    this.recess = new Recess({
      scene: this.scene, room: this.room, fx: this.fx, ui: this.rui, hud: this.ctx.hud, input: this.ctx.input, stage: this.ctx.stage,
      girl: this.girl, maya: this.maya, jo: this.jo, visits: this.slice.recesses, onBell: () => void this.backToClass(),
    });
  }

  private shuffleRng = seeded(1);

  // ---- the quests (quest.ts: Professor Nibbles). It runs before the lesson: the school is held until questRelease().
  /** A quest has the school: no question card, no lesson, until questRelease(). */
  held = false;
  /** The quest adapter's frame step, its camera (null: the scene's own) and where the sun's shadows follow. */
  questTick: ((dt: number) => void) | null = null;
  questCam: THREE.PerspectiveCamera | null = null;
  questLight: THREE.Vector3 | null = null;

  /** Does the quest on offer or on need the school (then the lesson waits)? */
  private questWants() {
    const a = save.quests.active;
    if (a) return (quests.active?.steps[a.step]?.where ?? 'home') === 'school';
    return quests.offered()?.def.giverAt === 'school';
  }

  /** What the quest adapter needs of the school. */
  questKit() {
    return {
      scene: this.scene, stage: this.ctx.stage, hud: this.ctx.hud, room: this.room, fx: this.fx,
      girl: this.girl, teacher: this.teacher, maya: this.maya, jo: this.jo,
      /** The classmates cheer at their desks (Professor Nibbles is home). */
      cheerKids: () => { for (const p of [this.maya, this.jo]) void seatedClip(p, 'hand_up', true); },
    };
  }

  /** The quest is done with the school: everyone back in their places, the lesson starts. */
  questRelease() {
    if (!this.held) return;
    this.held = false;
    this.questCam = null;
    this.questLight = null;
    this.scene.background = new THREE.Color(0xfff0d6);
    this.toClassroom();
    this.room.board.greet();
    this.showQuestion();
    this.frame(true);
  }

  /** Everyone in their classroom places: the kids on their chairs, Ms. Nora by the board. */
  private toClassroom() {
    const s = this.seats;
    for (const p of [this.girl, this.maya, this.jo, this.teacher]) {
      this.scene.add(p.actor.object);
      p.actor.stop();
      p.actor.object.rotation.set(0, 0, 0);
    }
    sitOn(this.girl, s.arianna.x, s.arianna.z, s.arianna.top, SIT_YAW, 'sit');
    sitOn(this.maya, s.maya.x, s.maya.z, s.maya.top, SIT_YAW, 'sit');
    sitOn(this.jo, s.jo.x, s.jo.z, s.jo.top, SIT_YAW, 'read_sit');
    const t = this.room.spawn('teacher_spot');
    standUp(this.teacher);
    // a step nearer the middle of the board (the class camera is close enough to see her big)
    this.teacher.actor.object.position.set(t[0] + 0.6, 0, t[2] + 0.1);
    this.teacher.actor.yaw = 0.35;
    this.teacher.actor.rest = 'idle';
    this.teacher.actor.play('idle', 1, 0);
  }

  // ------------------------------------------------------------------ enter / exit
  enter() {
    this.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    this.held = this.questWants();
    if (this.held) {
      // Professor Nibbles is out: no lesson yet (quest.ts runs first)
      this.ui.hideLesson();
      // (Show and Tell: its own board)
      const show = (save.quests.active?.id ?? quests.offered()?.def.id) === 'showtell';
      this.room.board.draw(show ? { big: 'Show and tell!', small: save.quests.active ? 'Today!' : 'Tomorrow!' } : { big: 'Oh no!', small: 'Where is Professor Nibbles?' });
    } else {
      this.showQuestion();
      // the arrival: on the board first, then back to her at her desk (a tap anywhere skips it)
      this.cine.arrive({ pos: new THREE.Vector3(-0.5, 2.5, 1.6), look: new THREE.Vector3(-0.3, 1.35, -3.9), fov: 52 }, 1.4);
      window.addEventListener('pointerdown', this.skipCine, true);
    }
    this.frame(true);
    (window as unknown as { __school: unknown }).__school = this.hooks();
  }

  exit() {
    this.recess.stop();
    this.ctx.input.release();
    this.ctx.hud.setAction(null);
    this.ctx.hud.setFade(0);
  }

  dispose() {
    window.removeEventListener('pointerdown', this.skipCine, true);
    this.hint.dispose();
    this.ui.dispose();
    this.rui.dispose();
    this.recess.dispose();
    this.fx.dispose();
    this.room.dispose();
    this.light.sun.shadow.map?.dispose();
    for (const p of [this.girl, this.teacher, this.maya, this.jo]) p.actor.object.removeFromParent();
    const w = window as unknown as { __school?: { scene: unknown } };
    if (w.__school && w.__school.scene === this) delete w.__school;
  }

  // ------------------------------------------------------------------ the lesson
  private showQuestion() {
    const q = this.lesson[this.idx];
    // a fresh shuffle each time she sees it; order[k] = index in q.choices of the k-th button
    const idxs = q.choices.map((_, i) => i);
    for (let i = idxs.length - 1; i > 0; i--) {
      const j = Math.floor(this.shuffleRng() * (i + 1));
      [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
    }
    this.order = idxs;
    this.wrongHere = false;
    this.answered = false;
    this.idleT = 0;
    this.stage = 'asking';
    this.ui.setProgress(this.idx, this.lesson.length);
    this.ui.showQuestion(q, this.order);
    this.room.board.draw(boardFor(q));
    this.setClock(9 * 60 + 5 + this.idx * 4);
    this.teacherSay('talk');
  }

  private teacherSay(clip: 'talk' | 'idle') {
    const a = this.teacher.actor;
    a.rest = a.has(clip) ? clip : 'idle';
    if (!a.busy) a.play(a.rest, 1, 0.3);
  }

  private choose(k: number) {
    if (this.stage !== 'asking' || this.answered) return;
    const q = this.lesson[this.idx];
    const ci = this.order[k];
    if (ci === undefined) return;
    if (ci === q.answer) {
      this.answered = true;
      this.stage = 'answered';
      const sub = subjectOf(q.skill);
      this.asked[sub]++;
      if (!this.wrongHere) this.firstTry[sub]++;
      this.markSeen(q);
      this.ui.right(k, q.why, this.idx === this.lesson.length - 1);
      this.room.board.draw(boardFor(q, true));
      audio.ding(1 + 0.12 * this.idx);
      this.cheer(false);
      // Ms. Nora nods, then claps
      const t = this.teacher.actor;
      t.rest = 'idle';
      if (this.lastReact) this.lastReact.teacher = t.has('nod') ? 'nod' : 'wave';
      void t.playOnce(t.has('nod') ? 'nod' : 'wave').then(() => {
        if (this.stage !== 'answered' || !t.has('clap')) return;
        if (this.lastReact) this.lastReact.teacher += '>clap';
        t.play('clap');
        this.teacherClap = 1.2;
      });
      if (this.handUp) this.handDown();
      // a little push toward her at her desk, and the hand on Next if she waits
      const g = this.girl.actor.object.position;
      this.cine.punch(new THREE.Vector3(g.x, g.y + 0.8, g.z), 0.12, 1.0);
      this.hint.set({ at: () => this.nextSpot(), gesture: 'tap', idle: 3, first: false });
    } else {
      this.wrongHere = true;
      this.idleT = -1e9;
      this.wrongTotal++;
      this.ui.wrong(k, q.hint);
      audio.pop(0.8, 0.18);
      // she stays kind: a little nod, then she keeps explaining
      const t = this.teacher.actor;
      if (t.has('nod')) void t.playOnce('nod');
    }
  }

  private markSeen(q: Question) {
    if (!this.slice.seen.includes(q.id)) this.slice.seen.push(q.id);
    if (this.slice.seen.length > SEEN_MAX) this.slice.seen.splice(0, this.slice.seen.length - SEEN_MAX);
  }

  /** The Next / Finish button's centre (column px), or null. */
  private nextSpot() {
    const r = this.ui.rectOf('[data-act="next"]');
    if (!r || this.stage !== 'answered' || this.phase !== 'lesson') return null;
    const b = this.ctx.stage.container.getBoundingClientRect();
    // the ring sits at the right end of the long button, inside it, so the word ("Next", "Finish") stays clear of it
    const rad = Math.min(r.height / 2 - 4, 30);
    return { x: r.right - b.left - rad - 14, y: r.top - b.top + r.height / 2, r: rad };
  }

  private next() {
    if (this.stage !== 'answered') return;
    this.hint.set(null);
    this.idx++;
    if (this.idx < this.lesson.length) this.showQuestion();
    else this.finish();
  }

  /** The last question is done: stars and levels are banked now, then the bell rings for recess. */
  private finish() {
    if (this.phase !== 'lesson') return;
    this.hint.set(null);
    this.stage = 'end';
    const total = this.firstTry.reading + this.firstTry.math;
    const of = this.asked.reading + this.asked.math;
    this.lessonStars = this.stars = starsFor(total, of || LESSON_LENGTH);
    this.slice.lessons++;
    this.slice.stars += this.stars;
    this.slice.levelR = nextLevel(this.slice.levelR as Level, this.firstTry.reading, this.asked.reading);
    this.slice.levelM = nextLevel(this.slice.levelM as Level, this.firstTry.math, this.asked.math);
    writeSave();
    void this.toRecess();
  }

  private async toRecess() {
    this.phase = 'toRecess';
    this.ui.hideLesson();
    this.room.board.draw({ big: 'Recess!', small: 'Great work!', done: true });
    this.setClock(9 * 60 + 30);
    this.bellT = 0;
    ring();
    audio.jingle();
    this.teacherSay('idle');
    void this.teacher.actor.playOnce('wave');
    const h = this.project(this.teacher.actor.object.position.clone().setY(this.teacher.height + 0.15));
    this.rui.say('Recess!', h.x, h.y, 2);
    for (const p of [this.maya, this.jo]) void seatedClip(p, 'hand_up', true);
    this.cheer(true);
    await tween(1.6, () => {});
    await tween(0.35, (k) => this.ctx.hud.setFade(k * FADE_PEAK));
    this.recess.start();
    this.scene.background = new THREE.Color(0x9bdd55);   // the lawn's green past the fence (the wide shot shows beyond the ground), not the classroom's cream
    this.phase = 'recess';
    this.recess.update(0);
    await tween(0.35, (k) => this.ctx.hud.setFade((1 - k) * FADE_PEAK));
  }

  /** The bell after recess: back at the desks, and the end card. */
  private async backToClass() {
    if (this.phase !== 'recess') return;
    this.phase = 'toClass';
    this.played = [...this.recess.played];
    const m = this.maya.actor.object.getWorldPosition(new THREE.Vector3());
    const s = this.recess.project(m.setY(this.maya.height + 0.15));
    this.rui.say('The bell! Back to class!', s.x, s.y, 1.5);
    await tween(1.3, () => {});
    await tween(0.35, (k) => this.ctx.hud.setFade(k * FADE_PEAK));
    this.recess.stop();
    this.scene.background = new THREE.Color(0xfff0d6);
    this.toClassroom();
    this.phase = 'done';
    this.slice.recesses++;
    this.bonus = this.played.length >= 2 && this.lessonStars < 3 ? 1 : 0;
    this.stars = Math.min(3, this.lessonStars + this.bonus);
    this.slice.stars += this.stars - this.lessonStars;
    writeSave();
    const total = this.firstTry.reading + this.firstTry.math;
    const of = this.asked.reading + this.asked.math;
    const n = this.played.length;
    const line = n >= 2 ? `Recess: you played ${n} things!${this.bonus ? ' +1 star' : ''}` : n === 1 ? 'Recess: you played 1 thing!' : '';
    this.ui.showEnd(this.stars, total, of || LESSON_LENGTH, line);
    this.room.board.greet('Great job!');
    this.setClock(10 * 60);
    this.frame(true);
    this.cheer(true);
    void this.teacher.actor.playOnce(this.teacher.actor.has('clap') ? 'clap' : 'wave');
    audio.jingle();
    await tween(0.35, (k) => this.ctx.hud.setFade((1 - k) * FADE_PEAK));
  }

  /** The way out, any time: the normal end once the lesson is over, else straight out (no stars, nothing lost). */
  leaveNow() {
    if (this.stage === 'end' && this.phase === 'done') { this.done(); return; }
    if (this.stage === 'left') return;
    this.stage = 'left';
    writeSave();
    this.ctx.leave({ stars: 0, next: 'town' });
  }

  private done() {
    if (this.stage !== 'end' || this.phase !== 'done') return;
    this.stage = 'left';
    writeSave();
    this.ctx.leave({ stars: this.stars, next: 'town' });
  }

  /** A right answer: a small seated cheer (her hand goes up) and sparkles. */
  private cheer(big: boolean) {
    const g = this.girl;
    if (g.seatTop !== null && g.actor.has('hand_up')) void seatedClip(g, 'hand_up', true);
    else if (g.seatTop === null || !g.real) void g.actor.playOnce(g.actor.has('cheer') ? 'cheer' : 'wave');
    this.lastReact = { girl: g.actor.current ?? '', teacher: '' };
    const p = girlPos(g);
    this.fx.burst(new THREE.Vector3(p.x, 1.1, p.z), 0xfff2a8, big ? 40 : 14);
  }

  private handDown() {
    const p = this.handUp;
    this.handUp = null;
    if (p && p.seatTop !== null) void seatedClip(p, 'sit');
  }

  /** Classmates at their desks: small changes now and then, and sometimes a hand goes up. */
  private kids(dt: number) {
    const ks = [this.maya, this.jo];
    ks.forEach((p, i) => {
      this.kidT[i] -= dt;
      if (this.kidT[i] > 0 || p.seatTop === null || p.actor.busy) return;
      this.kidT[i] = 3 + Math.random() * 5;
      if (this.handUp === p) { this.handDown(); return; }
      const asking = this.stage === 'asking' && !this.answered;
      if (asking && !this.handUp && Math.random() < 0.4 && p.actor.has('hand_up')) {
        this.handUp = p;
        this.kidT[i] = 2 + Math.random() * 1.5;
        void seatedClip(p, 'hand_up');
        return;
      }
      const next = p.actor.rest === 'read_sit' ? 'sit' : Math.random() < 0.5 ? 'read_sit' : 'sit';
      void seatedClip(p, next);
    });
  }

  private setClock(minutes: number) {
    const h = this.room.root.getObjectByName('clock_hour'), m = this.room.root.getObjectByName('clock_minute');
    if (m) m.rotation.z = -((minutes % 60) / 60) * Math.PI * 2;
    if (h) h.rotation.z = -(((minutes / 60) % 12) / 12) * Math.PI * 2;
  }

  // ------------------------------------------------------------------ frame and update
  /** The camera stands south of the room looking north. The 3D view is the part of the play rect under
   *  the question card (above the thumb zone): the target (the teacher's board side and Arianna's desk)
   *  sits in its middle and the zoom fits the room's width and depth into it. */
  private frame(snap = false) {
    const st = this.ctx.stage;
    const W = st.width, H = st.height;
    const play = st.playRect();
    const cardB = this.ui.cardBottom();
    // the room is seen between the card and the answers: neither covers the word on the board or Arianna at her desk
    const wantBottom = Math.max(cardB + 150, Math.min(play.y + play.h, this.ui.answersTop() - 6));
    this.viewBottom = snap || !this.viewBottom ? wantBottom : this.viewBottom + (wantBottom - this.viewBottom) * 0.13;
    const bottom = this.viewBottom;
    const wantTop = Math.min(bottom - 150, Math.max(play.y + 4, cardB + 8));
    this.viewTop = snap ? wantTop : this.viewTop + (wantTop - this.viewTop) * 0.13;
    const top = this.viewTop;
    const rh = bottom - top;
    const cy = top + rh / 2;
    const s0 = Math.min(W / 3.6, rh / 3.0);          // px per metre at the target (close: she is big)
    const dist = 26;
    const cam = this.classCam;
    cam.aspect = W / H;
    // lower than before (32 degrees down, not 40): less empty floor between the board and the desks, so the
    // board, Ms. Nora and the kids all fit the band at a bigger size
    const target = new THREE.Vector3(-0.4, 0.95, -1.9);
    const pitch = THREE.MathUtils.degToRad(32);
    const g = this.girl.actor.object.position, t = this.teacher.actor.object.position;
    const sp = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(cam); return ((1 - v.y) / 2) * H; };
    // as big as fits: her feet above the answer buttons and Ms. Nora's head under the card (a tall story card
    // leaves a short band: smaller then)
    const B = this.room.layout.board, wordY = B.center[1] + B.h * 0.24;
    let k = 1;
    for (let n = 0; n < 3; n++) {
      const s = s0 * k;
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(H / (2 * s * dist)));
      cam.position.set(target.x, target.y + Math.sin(pitch) * dist, target.z + Math.cos(pitch) * dist);
      cam.lookAt(target);
      // slide the picture so the target is in the middle of the visible band
      cam.setViewOffset(W, H, 0, H / 2 - cy, W, H);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      const feet = sp(g.x, 0.12, g.z + 0.15), head = Math.min(sp(t.x, 1.7, t.z), sp(B.center[0], wordY, B.center[2]));
      const fit = Math.max(0.48, k * (rh - 14) / (feet - head));
      if (n < 2 && fit < k - 0.002) { k = fit; continue; }
      // then up or down so both are inside (feet first)
      let d = Math.max(0, feet - (bottom - 7));
      d = Math.min(d, Math.max(0, head - (top + 7)));
      if (head - d < top + 7) d = head - (top + 7);
      if (d) { cam.setViewOffset(W, H, 0, H / 2 - cy + d, W, H); cam.updateProjectionMatrix(); }
      break;
    }
    if (!snap) this.cine.apply(cam, target, this.frameDt);
  }
  private viewTop = 0;
  private viewBottom = 0;

  private project(p: THREE.Vector3) {
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * this.ctx.stage.width, y: ((1 - v.y) / 2) * this.ctx.stage.height };
  }

  update(dt: number) {
    this.frameDt = dt;
    this.hint.update(dt);
    if (!this.cine.arriving) window.removeEventListener('pointerdown', this.skipCine, true);
    if (this.held) {
      // the quest has the school (quest.ts): its own camera and steps, the people move, the class waits
      this.questTick?.(dt);
      this.kids(dt);
      for (const p of [this.girl, this.teacher, this.maya, this.jo]) p.actor.update(dt);
      this.light.follow(this.questLight ?? new THREE.Vector3(0, 0, -1));
      this.fx.update(dt);
      return;
    }
    if (this.stage === 'asking' && !this.answered && this.phase === 'lesson') {
      this.idleT += dt;
      if (this.idleT > 6) {
        this.idleT = -1e9;   // once per question
        this.ui.nudge(this.lesson[this.idx].hint);
      }
    }
    // the bell swings when it rings
    this.bellT += dt;
    if (this.room.bell) this.room.bell.rotation.x = this.bellT < 1.6 ? 0.45 * Math.sin(this.bellT * 22) * (1 - this.bellT / 1.6) : 0;
    if (this.teacherClap > 0) {
      this.teacherClap -= dt;
      if (this.teacherClap <= 0 && this.teacher.actor.current === 'clap') this.teacher.actor.play(this.teacher.actor.rest, 1, 0.3);
    }
    if (this.phase === 'recess') {
      this.recess.update(dt);
      this.light.follow(this.recess.cam.look);
      this.teacher.actor.update(dt);
    } else {
      if (this.phase === 'lesson' || this.phase === 'done') this.kids(dt);
      this.frame();
      for (const p of [this.girl, this.teacher, this.maya, this.jo]) p.actor.update(dt);
      this.light.follow(new THREE.Vector3(0, 0, -1));
      this.rui.update(dt);
    }
    this.fx.update(dt);
  }

  // ------------------------------------------------------------------ test hooks + snapshot
  private recessState() {
    const r = this.recess;
    return {
      phase: this.phase === 'toRecess' ? 'lesson' : this.phase === 'toClass' ? 'recess' : this.phase,
      step: this.phase,
      recessLeft: +r.left.toFixed(2),
      recessPhase: r.phase,
      activity: r.act?.id ?? null,
      act: r.act ? { t: +r.act.t.toFixed(2), complete: r.act.complete, over: r.act.over, progress: r.act.progress, ...r.act.info() } : null,
      played: this.phase === 'done' ? this.played : [...r.played],
      near: r.nearToy,
      action: this.rui.goShown,
      bonus: this.bonus,
      lessonStars: this.lessonStars,
      saying: this.rui.saying,
      camMode: r.intro > 0 ? 'wide' : 'follow',
      intro: +r.intro.toFixed(2),
      auto: r.auto?.id ?? null,
      hintAt: r.hintAt,
      handShown: this.rui.handShown,
    };
  }

  // ------------------------------------------------------------------ her iPad (src/game/ipad, docs/IPAD.md)
  private ipadH: IpadHost | null = null;
  /** The school joins the iPad once the day is over (she sits at her desk: the camera only). */
  ipadHost(): IpadHost {
    return (this.ipadH ??= {
      free: () => this.stage === 'end' && this.phase === 'done' && !this.cine.busy && !awayBusy(),
      body: () => ({ actor: this.girl.actor, stands: false }),
      here: () => 'school',
      // (under the stars card, never over it)
      buttonTop: () => this.ui.cardBottom() + 14,
      canLeave: () => this.stage === 'end' && this.phase === 'done',
      go: () => {
        if (this.stage !== 'end' || this.phase !== 'done') return 'no';
        this.done();
        return 'ok';
      },
    });
  }

  snapshot() {
    const q = this.lesson[this.idx];
    return {
      scene: this.id,
      held: this.held,
      room: this.room.real ? 'school.glb' : 'greybox',
      stage: this.stage,
      index: this.idx,
      total: this.lesson.length,
      skill: q?.skill ?? null,
      wrongHere: this.wrongHere,
      wrongTotal: this.wrongTotal,
      firstTry: { ...this.firstTry },
      stars: this.stars,
      girl: { clip: this.girl.actor.current },
      slice: { lessons: this.slice.lessons, stars: this.slice.stars, seen: this.slice.seen.length, levelR: this.slice.levelR, levelM: this.slice.levelM, recesses: this.slice.recesses },
      ui: this.ui.text(),
      board: { ...this.room.board.text },
      ...this.recessState(),
    };
  }

  private hooks() {
    const self = this;
    const box = (b: { x: number; y: number; w: number; h: number }) => ({ x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.w.toFixed(1), h: +b.h.toFixed(1) });
    return {
      scene: self,
      /** The question on the card: the buttons in order, which one is right, whether it is a story. */
      current() {
        const q = self.lesson[self.idx];
        if (!q || self.stage === 'end' || self.stage === 'left') return null;
        return { id: q.id, skill: q.skill, prompt: q.prompt, hint: q.hint, rightIndex: self.order.indexOf(q.answer), buttons: self.order.map((i) => q.choices[i].text) };
      },
      /** Screen centre (client px) of a thing on the card, e.g. '[data-i="1"]', '[data-act="next"]'. */
      at: (selector: string) => self.ui.centerOf(selector),
      /** The longest question, the longest story and the widest math item in the whole bank (for layout tests). */
      extremes() {
        const all: Question[] = [...STATIC_BANK];
        const rng = seeded(7);
        for (const sk of [...MATH_POOL, ...READING_POOL]) for (const l of [1, 2, 3] as Level[]) for (let i = 0; i < 60; i++) { const q = generate(sk, l, rng); if (q) all.push(q); }
        const ok = all.filter(isTappable);
        const len = (q: Question) => (q.passage?.length ?? 0) + q.prompt.length;
        const wid = (q: Question) => Math.max(q.prompt.length, ...q.choices.map((c) => (c.text ?? '').length));
        const by = (f: (q: Question) => number, pool: Question[]) => pool.reduce((m, q) => (f(q) > f(m) ? q : m), pool[0]);
        const math = ok.filter((q) => subjectOf(q.skill) === 'math');
        const pack = (q: Question) => ({ ...q });
        return {
          count: ok.length,
          longest: pack(by(len, ok)),
          longestPrompt: pack(by((q) => q.prompt.length, ok)),
          longestAnswer: pack(by((q) => Math.max(...q.choices.map((c) => (c.text ?? '').length)), ok)),
          widest: pack(by(wid, ok)),
          widestMath: pack(by(wid, math)),
          four: pack(by((q) => (q.choices.length >= 4 ? wid(q) : -1), ok)),
        };
      },
      /** Where Arianna (head, feet), the teacher and the 3D band are on screen, column px. */
      view() {
        const pr = (x: number, y: number, z: number) => self.project(new THREE.Vector3(x, y, z));
        const g = self.girl.actor.object.position, t = self.teacher.actor.object.position;
        return {
          answersTop: self.ui.answersTop(),
          girlHead: pr(g.x, g.y + 1.0, g.z), girlFeet: pr(g.x, 0, g.z), teacherHead: pr(t.x, 1.6, t.z), teacherFeet: pr(t.x, 0, t.z),
          top: self.viewTop, cardBottom: self.ui.cardBottom(),
        };
      },
      /** Replace the question on the card with this one (layout tests). */
      show(q: Question) {
        self.lesson[self.idx] = q;
        self.showQuestion();
        self.frame(true);
      },
      lesson: () => self.lesson.map((q) => ({ id: q.id, skill: q.skill, level: q.level })),
      /** The people: real model or not, clip, and (seated) how far the seat of the clip is from the chair (m). */
      people() {
        const one = (p: Person) => ({ id: p.id, real: p.real, pack: p.pack, clip: p.actor.current, seatTop: p.seatTop, seatErr: seatErr(p), y: +p.actor.object.position.y.toFixed(4) });
        return { girl: one(self.girl), teacher: one(self.teacher), maya: one(self.maya), jo: one(self.jo), lastReact: self.lastReact, cut: self.room.cut, hiddenCut: self.room.cut.every((n) => !self.room.root.getObjectByName(n)!.visible) };
      },
      /** Phase (lesson / recess / done), recess time left, the toy she is on, what she has played. */
      state: () => self.recessState(),
      /** On-screen boxes (column px): Arianna, friends, the toys, the buttons, the toy's targets. */
      boxes() {
        const r = self.recess;
        const hud = self.ctx.hud.boxes();
        const ui = self.rui.boxes();
        const out: Record<string, unknown> = { ui, hud };
        if (self.phase === 'recess' || self.phase === 'toClass') {
          out.girl = box(r.girlBox());
          out.maya = box(r.boxesOf(self.maya));
          out.jo = box(r.boxesOf(self.jo));
          const gp = girlPos(self.girl);
          const far = (p: Person) => { const w = p.actor.object.position; return +Math.hypot(w.x - gp.x, w.z - gp.z).toFixed(2); };
          out.dist = { maya: far(self.maya), jo: far(self.jo) };
          out.gear = Object.fromEntries(Object.entries(r.gearBoxes()).map(([k, b]) => [k, box(b)]));
          out.cues = r.act ? Object.fromEntries(Object.entries(r.act.cues()).map(([k, b]) => [k, box(b)])) : {};
        }
        return out;
      },
      /** Where a toy's spot is (world x, z) and how near counts. */
      spot: (id: ActId) => self.recess.spotOf(id),
      /** Put her at (x, z) on the playground, default the gate, camera cut there (free play only). */
      placeHer(x?: number, z?: number) {
        if (self.phase !== 'recess' || self.recess.phase !== 'free') return false;
        self.recess.placeAt(x, z);
        return true;
      },
      /** Arianna's world position. */
      her: () => { const p = girlPos(self.girl); return { x: p.x, z: p.z }; },
      /** World point -> column px with the current camera. */
      toScreen: (x: number, y: number, z: number) => self.project(new THREE.Vector3(x, y, z)),
      /** Skip the rest of the lesson (as if she finished it now) and ring the bell for recess. */
      startRecess() {
        if (self.phase !== 'lesson') return false;
        self.finish();
        return true;
      },
      /** Put her at a toy and start it (no walking, no button). */
      doActivity(id: ActId) {
        if (self.phase !== 'recess' || !ACT_IDS.includes(id)) return false;
        const s = self.recess.spotOf(id);
        self.girl.actor.object.position.set(s.x, 0, s.z);
        return self.recess.begin(id);
      },
      /** A tap on the toy's current target. */
      tap: () => self.recess.tapCue(),
      /** A swipe without a finger: 'down', 'up', 'left', 'right' or [dx, dy] px. */
      swipe(dir: string | [number, number]) {
        const v = Array.isArray(dir) ? dir : ({ down: [0, 160], up: [0, -160], left: [-160, 0], right: [160, 0] } as Record<string, [number, number]>)[dir] ?? [0, 160];
        self.recess.swipe(v[0], v[1]);
      },
      /** Take s seconds off the recess clock. */
      fastForward(s: number) {
        self.recess.left -= s;
      },
      /** "Back to class". */
      endRecess() {
        if (self.phase !== 'recess') return false;
        self.recess.bell();
        return true;
      },
      /** Done with the current toy. */
      doneActivity: () => self.recess.act?.wrapUp(),
      again: () => self.recess.act?.again(),
    };
  }
}
