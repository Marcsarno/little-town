// Baxter is the tutorial (the father, Dec 15: "Baxter running up in the beginning is great. But I think he should
// be the tutorial. You can choose to skip if you like."). docs/INTERACTION.md.
//
// On the first Play, after Baxter has run up to her (that run-up is the game's own following, kept as it was):
//   1. follow  "Woof! Hi, Ari! Follow me!" One line of paw prints goes from her feet to a sparkling thing to do (a
//              beacon on it, every other sparkle dimmed) and he trots ahead along it; a hand shows the thumb sliding
//              in the thumb zone the way the line goes. Done when she has followed it there.
//   2. sparkle "Sparkles mean: something to do!" He sits by it. A tap anywhere (or a few seconds) goes on.
//   3. pet     "Pet me! Tap the big button!" The action button says "Pet Baxter"; a hand points at it. Pressing it:
//              a happy hop, a woof, hearts. "Woof! I love you!"
//   4. lead    "Lost? Tap me for help!" The tutorial is done (saved). From here following him is optional: a tap
//              on him opens his help card (src/game/quests/help.ts) with what is next and "Show me!".
// A "Skip" button (top right, nowhere near the action button) is there the whole time. Shown once: finished or
// skipped, `save.tutorialDone` is set and it never comes back. No fail states and no timers she can lose to.
// While steps 1-3 run the quests wait (`blocking`), so nothing else talks over Baxter.
import * as THREE from 'three';
import { audio } from '../core/audio';
import { save, writeSave } from '../core/save';
import type { Stage } from '../core/stage';
import type { Hud } from '../ui/hud';
import type { ActionCandidate } from './action';
import type { Baxter } from './baxter';
import type { World } from './collision';
import type { Fx } from './fx';
import type { Player } from './player';
import { assist, type BaxterGuide } from './quests/guide';
import { FACE, TUTORIAL } from './quests/text';
import type { Station, StationSystem } from './stations/system';

type Step = 'arrive' | 'follow' | 'sparkle' | 'pet' | 'petted' | 'lead' | 'done';

export interface TutorialDeps {
  stage: Stage;
  hud: Hud;
  player: Player;
  baxter: Baxter;
  guide: BaxterGuide;
  stations: StationSystem;
  world: World;
  fx: Fx;
  camera: () => THREE.Camera;
}

export class Tutorial {
  step: Step = 'done';
  private t = 0;
  private stepT = 0;
  private station: Station | null = null;
  private bubble: HTMLDivElement;
  private skipBtn: HTMLButtonElement;
  private walked = 0;
  private lastPos = new THREE.Vector3();
  /** Steps taken, for the tests. */
  readonly log: string[] = [];

  constructor(private d: TutorialDeps) {
    const c = d.stage.container;
    this.bubble = document.createElement('div');
    this.bubble.className = 'q-say tut-say';
    this.bubble.hidden = true;
    c.insertBefore(this.bubble, c.querySelector('.hud'));
    this.skipBtn = document.createElement('button');
    this.skipBtn.className = 'tut-skip';
    this.skipBtn.hidden = true;
    this.skipBtn.innerHTML = `<span>${TUTORIAL.skip}</span><i class="emo">⏭️</i>`;
    this.skipBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.skip();
    });
    c.appendChild(this.skipBtn);
  }

  /** Should it run (first Play, not done yet, the helpers on)? */
  static wanted() {
    return assist.on && !save.tutorialDone;
  }

  get active() {
    return this.step !== 'done';
  }

  /** Steps 1-3: the quests wait meanwhile. */
  get blocking() {
    return this.step !== 'done' && this.step !== 'lead';
  }

  start() {
    if (this.active) return;
    this.go('arrive');
    this.skipBtn.hidden = false;
    this.d.stage.container.classList.add('tutorial');
  }

  /** The Skip button: done for good. */
  skip() {
    if (!this.active) return;
    this.log.push('skip');
    this.finish();
  }

  private finish() {
    save.tutorialDone = true;
    writeSave();
    this.step = 'done';
    this.bubble.hidden = true;
    this.skipBtn.hidden = true;
    this.d.hud.hand(null);
    this.d.stage.container.classList.remove('tutorial');
  }

  private go(s: Step) {
    this.step = s;
    this.stepT = this.t;
    this.log.push(s);
  }

  private say(text: string | null) {
    const b = this.bubble;
    if (text === null) { b.hidden = true; b.dataset.text = ''; return; }
    if (b.dataset.text === text && !b.hidden) return;
    b.dataset.text = text;
    b.hidden = false;
    b.innerHTML = `<i class="emo">${FACE.baxter}</i><span>${text}</span>`;
    b.classList.remove('in');
    void b.offsetWidth;
    b.classList.add('in');
    audio.pop(1.7, 0.1);
  }

  /** A sparkling thing to do near her (not done today), to follow Baxter to. */
  private pickStation() {
    const p = this.d.player.pos;
    let best: Station | null = null, bd = Infinity;
    for (const st of this.d.stations.list) {
      if (save.stationsToday.includes(st.id)) continue;
      const dd = Math.hypot(st.entry.pos[0] - p.x, st.entry.pos[1] - p.z);
      if (dd > 2.6 && dd < bd) { bd = dd; best = st; }
    }
    return best;
  }

  /** A tap on the 3D view (true: the tutorial used it). */
  tap(): boolean {
    if (this.step === 'sparkle' && this.t - this.stepT > 0.6) { this.go('pet'); return true; }
    return false;
  }

  /** The tutorial's thing for the action button ("Pet Baxter"), above everything else while it shows. */
  action(): ActionCandidate | null {
    if (this.step !== 'pet') return null;
    // always offered while the step is on (he trots to her side meanwhile): Baxter's "Tap the big button!" never
    // meets a button that says something else
    return { key: 'tutorial:pet', id: 'tutorial', tier: -1, depth: 0, look: { icon: '🐶', label: TUTORIAL.petButton, kind: 'quest' }, press: () => this.pet() };
  }

  private pet() {
    if (this.step !== 'pet') return;
    const b = this.d.baxter, p = this.d.player;
    p.actor.yaw = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    void b.actor.playOnce('jump');
    audio.bark();
    for (let i = 0; i < 3; i++) this.d.fx.burst(new THREE.Vector3(b.pos.x, 0.45 + i * 0.12, b.pos.z), [0xff7aa8, 0xffb3d1, 0xff4f86][i], 10);
    audio.sparkle(0.1);
    this.go('petted');
  }

  /** Every frame (game time). `busy`: a station or a close-up is on (the tutorial waits). */
  update(dt: number, busy: boolean) {
    if (!this.active) return;
    this.t += dt;
    const d = this.d, p = d.player.pos, b = d.baxter.pos;
    this.placeBubble();
    if (busy) { this.bubble.style.visibility = 'hidden'; d.hud.hand(null); return; }
    this.bubble.style.visibility = 'visible';
    const since = this.t - this.stepT;
    switch (this.step) {
      case 'arrive': {
        // he runs up (his own following); then he says hello
        d.guide.setTarget(null);
        if (Math.hypot(b.x - p.x, b.z - p.z) < 1.8 || since > 6) {
          this.station = this.pickStation();
          this.lastPos.copy(p);
          this.walked = 0;
          this.go(this.station ? 'follow' : 'pet');
        }
        break;
      }
      case 'follow': {
        const st = this.station!;
        d.guide.setTarget({ x: st.entry.pos[0], z: st.entry.pos[1], name: `station:${st.id}` });
        if (!d.guide.leading) d.guide.show();   // the guide leads only when asked: here the tutorial asks
        this.say(TUTORIAL.hi);
        this.walked += Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z);
        this.lastPos.copy(p);
        // the hand shows the thumb sliding in the thumb zone, the way the paw prints go, until she has walked a little
        // (the same way as the one line on the floor: never a second direction)
        const way = d.guide.wayAhead(1.6);
        if (this.walked < 0.8 && since > 1.2 && way) {
          const z = d.stage.thumbZone();
          const s = this.screen(new THREE.Vector3(way.x, 0.3, way.z)), h = this.screen(new THREE.Vector3(p.x, 0.3, p.z));
          const dx = s.x - h.x, dy = s.y - h.y, l = Math.hypot(dx, dy) || 1;
          d.hud.hand({ x: d.stage.width * 0.42, y: z.y + z.h * 0.45 }, 'swipe', { x: dx / l, y: dy / l });
        } else d.hud.hand(null);
        // there when the way ends at it (the big button then offers it, and pops once with a hand)
        if (Math.hypot(st.entry.pos[0] - p.x, st.entry.pos[1] - p.z) < 1.0) { d.hud.hand(null); this.go('sparkle'); }
        break;
      }
      case 'sparkle': {
        const st = this.station!;
        d.guide.setTarget({ x: st.entry.pos[0], z: st.entry.pos[1], name: `station:${st.id}` });
        this.say(TUTORIAL.sparkle);
        if (since > 4.5) this.go('pet');
        break;
      }
      case 'pet': {
        d.guide.setTarget(null);   // he comes to her side
        this.say(TUTORIAL.pet);
        const box = d.hud.boxes().action;
        // on the button's picture, not on its word
        if (box && d.hud.currentAction === 'tutorial') d.hud.hand({ x: box.x + 34, y: box.y + box.h * 0.45 }, 'tap');
        else d.hud.hand(null);
        break;
      }
      case 'petted': {
        d.hud.hand(null);
        d.guide.setTarget(null);
        this.say(TUTORIAL.petted);
        if (since > 2.2) {
          // done for good from here; the guide takes over (the quest's "!" or step)
          save.tutorialDone = true;
          writeSave();
          this.skipBtn.hidden = true;
          this.d.stage.container.classList.remove('tutorial');
          this.go('lead');
        }
        break;
      }
      case 'lead': {
        this.say(TUTORIAL.lead);
        if (since > 4) this.finish();
        break;
      }
    }
  }

  private screen(v: THREE.Vector3) {
    const q = v.clone().project(this.d.camera());
    return { x: ((q.x + 1) / 2) * this.d.stage.width, y: ((1 - q.y) / 2) * this.d.stage.height };
  }

  /** Baxter's line sits at the top of the play rect (a narrator's place: it never covers her or him). */
  private placeBubble() {
    const el = this.bubble;
    if (el.hidden) return;
    const st = this.d.stage, play = st.playRect();
    const w = el.offsetWidth;
    el.style.translate = `${((st.width - w) / 2).toFixed(1)}px ${(play.y + 10).toFixed(1)}px`;
    el.classList.add('notail');
  }

  describe() {
    const sk = this.skipBtn.hidden ? null : (() => { const r = this.skipBtn.getBoundingClientRect(), c = this.d.stage.container.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; })();
    return { step: this.step, done: save.tutorialDone, say: this.bubble.hidden ? null : this.bubble.dataset.text ?? null, skip: sk, station: this.station?.id ?? null, log: [...this.log] };
  }

  dispose() {
    this.bubble.remove();
    this.skipBtn.remove();
    this.d.stage.container.classList.remove('tutorial');
    this.d.hud.hand(null);
  }
}
