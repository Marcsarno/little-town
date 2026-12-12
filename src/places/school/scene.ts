// The school: one short lesson in a classroom (docs/places/school.md). Portrait: the question card is
// at the top, the classroom and Arianna below it, the answers in the thumb zone. Nothing can be failed or lost: a wrong
// tap gives a gentle hint and she tries again; there is no timer. At the end she gets 1-3 stars and
// walks out ("Done" -> leave).
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { Daylight } from '../../core/lights';
import { cloneModel, loadModel, modelStatus } from '../../core/models';
import { seeded } from '../../core/rng';
import { placeSave, save, writeSave } from '../../core/save';
import { Actor } from '../../game/actor';
import { makeArianna } from '../../game/cast';
import { Fx } from '../../game/fx';
import { makePerson } from '../../game/placeholder';
import type { GameScene } from '../../game/scene-manager';
import type { PlaceContext } from '../registry';
import { buildClassroom, type Classroom } from './classroom';
import { buildLesson, nextLevel, starsFor, isTappable, LESSON_LENGTH, MATH_POOL, READING_POOL } from './lesson';
import { generate, STATIC_BANK } from './questions';
import { subjectOf, type Level, type Question, type Subject } from './types';
import { SchoolUi } from './ui';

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
}

const SEEN_MAX = 400;
const lvl = (v: unknown): Level => (v === 2 || v === 3 ? v : 1);
const SIT_YAW = Math.PI;

/** A classmate or the teacher: a plain figure in its own colours (no model for them yet). */
function figure(name: string, look: { skin: number; hair: number; top: number; bottom: number; shoes: number }, h: number) {
  const clips: Record<string, Record<string, never>> = {};
  for (const c of ['idle', 'sit', 'wave', 'cheer']) clips[c] = {};
  return Actor.create(name, h, () => makePerson(look, h), clips);
}

export class SchoolScene implements GameScene {
  readonly id = 'school';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 390 / 844, 0.5, 80);
  private room!: Classroom;
  private model: THREE.Object3D | null = null;
  private light!: Daylight;
  private fx!: Fx;
  private ui!: SchoolUi;
  private girl!: Actor;
  private people: Actor[] = [];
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
  private stars = 0;
  private cheerT = 0;
  private idleT = 0;

  constructor(private ctx: PlaceContext) {}

  // ------------------------------------------------------------------ load
  async load() {
    const [asset, girl, teacher, maya, jo] = await Promise.all([
      loadModel('school'),
      makeArianna(),
      figure('teacher', { skin: 0xe9b998, hair: 0x3b2a2a, top: 0x7aa7e0, bottom: 0x4a3f63, shoes: 0x4a2f3c }, 1.55),
      figure('classmate_maya', { skin: 0xc98f6b, hair: 0x2a1c18, top: 0xf5c453, bottom: 0x3f6fb5, shoes: 0xffffff }, 1.18),
      figure('classmate_jo', { skin: 0xf3cfb0, hair: 0xd9a24a, top: 0x7fc8a9, bottom: 0x6a5acd, shoes: 0xe0566b }, 1.22),
    ]);
    this.room = buildClassroom();
    if (asset) {
      // a real school.glb: use it (its board stays plain until the board texture is wired to board_face)
      this.model = cloneModel(asset);
      this.scene.add(this.model);
    } else {
      modelStatus.school = 'placeholder';
      this.scene.add(this.room.root);
    }
    this.scene.background = new THREE.Color(0xfff0d6);
    this.light = new Daylight(this.scene, 8);
    this.light.follow(new THREE.Vector3(0, 0, -1));
    this.light.sun.shadow.camera.far = 40;
    this.light.sun.shadow.camera.updateProjectionMatrix();
    this.fx = new Fx(this.scene);

    this.girl = girl;
    const [ax, az] = this.room.spots.arianna;
    girl.object.position.set(ax, 0, az);
    girl.yaw = SIT_YAW;
    girl.rest = 'sit';
    girl.play('sit', 1, 0);
    this.scene.add(girl.object);

    const [tx, tz] = this.room.spots.teacher;
    teacher.object.position.set(tx, 0, tz);
    teacher.yaw = 0.25;
    this.scene.add(teacher.object);
    const seat = (a: Actor, i: number) => {
      const s = this.room.seats[i];
      a.object.position.set(s[0], 0, s[1]);
      a.yaw = SIT_YAW;
      a.rest = 'sit';
      a.play('sit', 1, 0);
      this.scene.add(a.object);
    };
    seat(maya, 0);
    seat(jo, 3);
    this.people = [teacher, maya, jo];

    this.slice = placeSave<Slice>('school', { lessons: 0, stars: 0, seen: [], levelR: 1, levelM: 1 });
    if (!Array.isArray(this.slice.seen)) this.slice.seen = [];
    this.slice.seen = this.slice.seen.filter((s) => typeof s === 'string');
    for (const k of ['lessons', 'stars'] as const) if (!(Number.isInteger(this.slice[k]) && this.slice[k] >= 0)) this.slice[k] = 0;
    this.slice.levelR = lvl(this.slice.levelR);
    this.slice.levelM = lvl(this.slice.levelM);

    const rng = seeded((save.day * 7919 + this.slice.lessons * 104729 + Math.floor(Math.random() * 1e6)) | 0);
    this.lesson = buildLesson({ reading: this.slice.levelR as Level, math: this.slice.levelM as Level }, new Set(this.slice.seen), rng);
    this.shuffleRng = rng;
    this.ui = new SchoolUi(this.ctx.stage.container);
    this.ui.on("choose", (k) => { this.idleT = Math.min(this.idleT, 0); this.choose(k); });
    this.ui.on('next', () => this.next());
    this.ui.on('done', () => this.done());
  }

  private shuffleRng = seeded(1);

  // ------------------------------------------------------------------ enter / exit
  enter() {
    this.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    this.showQuestion();
    this.frame(true);
    (window as unknown as { __school: unknown }).__school = this.hooks();
  }

  exit() {
    this.ctx.input.release();
    this.ctx.hud.setAction(null);
  }

  dispose() {
    this.ui.dispose();
    this.fx.dispose();
    this.room.dispose();
    this.light.sun.shadow.map?.dispose();
    for (const a of [this.girl, ...this.people]) a.object.removeFromParent();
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
      audio.ding(1 + 0.12 * this.idx);
      this.cheer(false);
    } else {
      this.wrongHere = true;
      this.idleT = -1e9;
      this.wrongTotal++;
      this.ui.wrong(k, q.hint);
      audio.pop(0.8, 0.18);
    }
  }

  private markSeen(q: Question) {
    if (!this.slice.seen.includes(q.id)) this.slice.seen.push(q.id);
    if (this.slice.seen.length > SEEN_MAX) this.slice.seen.splice(0, this.slice.seen.length - SEEN_MAX);
  }

  private next() {
    if (this.stage !== 'answered') return;
    this.idx++;
    if (this.idx < this.lesson.length) this.showQuestion();
    else this.finish();
  }

  private finish() {
    this.stage = 'end';
    const total = this.firstTry.reading + this.firstTry.math;
    const of = this.asked.reading + this.asked.math;
    this.stars = starsFor(total, of || LESSON_LENGTH);
    this.slice.lessons++;
    this.slice.stars += this.stars;
    this.slice.levelR = nextLevel(this.slice.levelR as Level, this.firstTry.reading, this.asked.reading);
    this.slice.levelM = nextLevel(this.slice.levelM as Level, this.firstTry.math, this.asked.math);
    writeSave();
    this.ui.showEnd(this.stars, total, of);
    audio.jingle();
    this.cheer(true);
  }

  private done() {
    if (this.stage !== 'end') return;
    this.stage = 'left';
    writeSave();
    this.ctx.leave({ stars: this.stars, next: 'home' });
  }

  private cheer(big: boolean) {
    this.girl.playOnce(this.girl.has('cheer') ? 'cheer' : 'wave');
    const p = this.girl.object.position;
    this.fx.burst(new THREE.Vector3(p.x, 1.1, p.z), 0xfff2a8, big ? 40 : 14);
    this.cheerT = 0;
  }

  // ------------------------------------------------------------------ frame and update
  /** The camera stands south of the room looking north. The 3D view is the part of the play rect under
   *  the question card (above the thumb zone): the target (the teacher's board side and Arianna's desk)
   *  sits in its middle and the zoom fits the room's width and depth into it. */
  private frame(snap = false) {
    const st = this.ctx.stage;
    const W = st.width, H = st.height;
    const play = st.playRect();
    const bottom = play.y + play.h;
    const cardB = this.ui.cardBottom();
    const wantTop = Math.min(bottom - 150, Math.max(play.y + 4, cardB + 8));
    this.viewTop = snap ? wantTop : this.viewTop + (wantTop - this.viewTop) * 0.25;
    const top = this.viewTop;
    const rh = bottom - top;
    const cy = top + rh / 2;
    const s = Math.min(W / 4.6, rh / 3.3);          // px per metre at the target
    const dist = 26;
    const cam = this.camera;
    cam.aspect = W / H;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(H / (2 * s * dist)));
    const target = new THREE.Vector3(-0.6, 0.45, -1.9);
    const pitch = THREE.MathUtils.degToRad(52);
    cam.position.set(target.x, target.y + Math.sin(pitch) * dist, target.z + Math.cos(pitch) * dist);
    cam.lookAt(target);
    // slide the picture so the target is in the middle of the visible band
    cam.setViewOffset(W, H, 0, H / 2 - cy, W, H);
    cam.updateProjectionMatrix();
  }
  private viewTop = 0;

  update(dt: number) {
    this.cheerT += dt;
    if (this.stage === 'asking' && !this.answered) {
      this.idleT += dt;
      if (this.idleT > 6) {
        this.idleT = -1e9;   // once per question
        this.ui.nudge(this.lesson[this.idx].hint);
      }
    }
    this.frame();
    this.girl.update(dt);
    for (const a of this.people) a.update(dt);
    this.fx.update(dt);
  }

  // ------------------------------------------------------------------ test hooks + snapshot
  snapshot() {
    const q = this.lesson[this.idx];
    return {
      scene: this.id,
      room: this.model ? 'school.glb' : 'greybox',
      stage: this.stage,
      index: this.idx,
      total: this.lesson.length,
      skill: q?.skill ?? null,
      wrongHere: this.wrongHere,
      wrongTotal: this.wrongTotal,
      firstTry: { ...this.firstTry },
      stars: this.stars,
      girl: { clip: this.girl.current },
      slice: { lessons: this.slice.lessons, stars: this.slice.stars, seen: this.slice.seen.length, levelR: this.slice.levelR, levelM: this.slice.levelM },
      ui: this.ui.text(),
    };
  }

  private hooks() {
    const self = this;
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
        const st = self.ctx.stage;
        const pr = (x: number, y: number, z: number) => {
          const v = new THREE.Vector3(x, y, z).project(self.camera);
          return { x: (v.x + 1) / 2 * st.width, y: (1 - v.y) / 2 * st.height };
        };
        const g = self.girl.object.position, t = self.people[0].object.position;
        return {
          girlHead: pr(g.x, 1.15, g.z), girlFeet: pr(g.x, 0, g.z), teacherHead: pr(t.x, 1.6, t.z), teacherFeet: pr(t.x, 0, t.z),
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
    };
  }
}
