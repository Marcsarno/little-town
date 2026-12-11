// The school: one short lesson in a classroom (docs/places/school.md). Arianna sits at her desk on
// the left of the screen, the question card is on the right. Nothing can be failed or lost: a wrong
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
import { buildLesson, nextLevel, starsFor, LESSON_LENGTH } from './lesson';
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
  readonly camera = new THREE.PerspectiveCamera(30, 19.5 / 9, 0.5, 80);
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
    this.ui.on('choose', (k) => this.choose(k));
    this.ui.on('next', () => this.next());
    this.ui.on('done', () => this.done());
  }

  private shuffleRng = seeded(1);

  // ------------------------------------------------------------------ enter / exit
  enter() {
    this.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    this.frame();
    this.showQuestion();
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
  /** The camera stands south of the room looking north; the card covers the right of the screen, so
   *  the picture is shifted to put Arianna and the board in the visible left part. */
  private frame() {
    const st = this.ctx.stage;
    const aspect = st.width / st.height;
    const cam = this.camera;
    cam.aspect = aspect;
    const target = new THREE.Vector3(0.5, 0.3, -1.9);
    const pitch = THREE.MathUtils.degToRad(52);
    const dist = 11.4 * Math.max(1, Math.min(1.3, 2.17 / aspect));
    cam.position.set(target.x, target.y + Math.sin(pitch) * dist, target.z + Math.cos(pitch) * dist);
    cam.lookAt(target);
    // the card takes about 60% of the width: slide the picture so the target sits at ~20%
    const w = 1000, h = Math.round(1000 / aspect);
    cam.setViewOffset(w, h, 0.26 * w, -0.19 * h, w, h);
    cam.updateProjectionMatrix();
  }

  update(dt: number) {
    this.cheerT += dt;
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
      lesson: () => self.lesson.map((q) => ({ id: q.id, skill: q.skill, level: q.level })),
    };
  }
}
