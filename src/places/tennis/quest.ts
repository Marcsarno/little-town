// The tennis club's quest adapter (quest 7, "Coach Theo's Runaway Balls", docs/QUESTS.md 3). While his quest is
// the one on offer Coach Theo waits at the net with the "!" and no lesson starts (TennisScene.held): a tap on the
// "!" and he tells her the balls rolled all over town; "Back to town" (the one thumb button) takes her out. When she
// comes back with all six, "Hit them back in the basket": six easy swipes, each ball flies over the net into his
// basket whatever the swipe (the aim is helped all the way), a 0/6 count, a cheer each time. Then the reward
// card, and the lesson starts as usual.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import { AwayQuests } from '../../game/quests/away';
import { registerQuestScene } from '../../game/quests/adapters';
import { quests } from '../../game/quests/manager';
import { loadQuestProps, makeProp } from '../../game/quests/props';
import { TEXT } from '../../game/quests/text';
import type { QuestDef, Reward, Who } from '../../game/quests/types';
import { toWorld, type Stroke } from './people';
import type { Swipe } from './shots';
import type { TennisScene } from './scene';
import { PlaceHint } from './place-hint';

/** Coach Theo's basket, just over the net on his side (big enough to read from her end). */
export const BASKET = new THREE.Vector3(-1.0, 0, -3.0);
const BASKET_SIZE = 1.0;       // m across (the prop is 0.45: drawn a little over twice its size)
const PILE = new THREE.Vector3(0.75, 0, 6.6);
const HER_YAW = Math.PI;
const FLY = 1.15;              // s from the racket to the basket

interface Flying { o: THREE.Object3D; from: THREE.Vector3; t: number }

export class TennisQuests extends AwayQuests {
  private kit: ReturnType<TennisScene['questKit']>;
  private basket: THREE.Object3D | null = null;
  private basketScale = 1;
  private pile: THREE.Object3D[] = [];
  private flying: Flying[] = [];
  private drill: { n: number; hit: number; res: () => void; swings: number } | null = null;
  private log: string[] = [];
  /** The ring and ghost hand: on the "!" while Theo offers, on the swipe pad in the basket drill. */
  private hint: PlaceHint;
  private hintKey = '';
  /** The basket step is on (from its first frame: no "Back to town" then). */
  private basketOn = false;

  constructor(private club: TennisScene) {
    super('tennis', club.questKit().stage);
    this.kit = club.questKit();
    club.questTick = (dt) => this.update(dt);
    club.questSwipe = (sw) => this.swipe(sw);
    // places hide the home's context button: the club gets its own while the quest holds it
    const b = document.createElement('button');
    b.className = 'q-leave';
    b.hidden = true;
    b.innerHTML = '<i class="emo">🚗</i><span>Back to town</span>';
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!b.hidden) this.club.questBack(); });
    this.stage.container.insertBefore(b, this.stage.container.querySelector('.hud'));
    this.leaveBtn = b;
    this.hint = new PlaceHint(this.stage.container);
  }

  private leaveBtn: HTMLButtonElement;

  protected canOffer(def: QuestDef) {
    if (def.giverAt !== 'tennis' || !this.club.held) return false;
    if (def.call) this.strip(def.call, def.callIcon ?? '❗');
    return true;
  }

  strip(text: string | null, icon = '') {
    // the lesson has its own strip: the quest's shows only while the quest has the club
    super.strip(this.club.held ? text : null, icon);
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'tennis') return null;
    if (step.custom === 'basket') { this.basketOn = true; return this.doBasket(def, index).finally(() => (this.basketOn = false)); }
    return Promise.resolve();
  }

  // ------------------------------------------------------------------ the basket drill
  private async doBasket(def: QuestDef, index: number) {
    const step = def.steps[index];
    const n = step.count ?? 6;
    const asset = await loadQuestProps();
    if (!this.live) return;
    // the basket by the coach, the balls she found in a little pile by her feet
    const b = makeProp(asset, 'ball_basket');
    const sz = new THREE.Box3().setFromObject(b).getSize(new THREE.Vector3());
    this.basketScale = BASKET_SIZE / Math.max(sz.x, sz.z, 0.05);
    b.scale.setScalar(this.basketScale);
    b.position.copy(BASKET);
    b.rotation.y = 0.3;
    b.name = 'quest_ball_basket';
    this.kit.scene.add(b);
    this.basket = b;
    const done = save.quests.active?.got.filter((g) => g.startsWith('hit_')).length ?? 0;
    for (let i = done; i < n; i++) {
      const o = makeProp(asset, 'tennis_ball');
      o.scale.setScalar(1.6);
      o.position.set(PILE.x + (i % 3) * 0.17 - 0.17, (i >= 3 ? 0.13 : 0), PILE.z + ((i * 7) % 3) * 0.08);
      o.name = `quest_pile_${i}`;
      this.kit.scene.add(o);
      this.pile.push(o);
    }
    this.kit.place(this.kit.spot('player_spot'), new THREE.Vector3(-1.9, 0, -3.4));
    this.count = `${done}/${n}`;
    await this.wait(0.8);
    if (!this.live) return;
    this.say('theo', 'Swipe up! Hit them in!', 2.6);
    await new Promise<void>((res) => (this.drill = { n, hit: done, res, swings: 0 }));
    this.drill = null;
    if (!this.live) return;
    quests.stepDone(def.id, index);
    void this.kit.coach.actor.playOnce('cheer');
    await this.talk(step.after ?? []);
  }

  /** A swipe: she swings, a ball flies from her racket into the basket (every time). */
  private swipe(sw: Swipe) {
    const d = this.drill;
    const her = this.kit.her;
    if (!d || this.talking || this.ui.cardOpen) {
      // no drill: a practice swing
      if (!her.actor.busy) { void her.actor.playOnce('tennis_forehand'); this.kit.sfx.swing(); }
      return;
    }
    if (her.actor.busy) return;
    const left = d.n - d.hit - this.flying.length;
    if (left <= 0) return;
    d.swings++;
    this.hint.done();
    const stroke: Stroke = sw.aim < -0.35 ? 'tennis_backhand' : 'tennis_forehand';
    void her.actor.playOnce(stroke);
    this.kit.sfx.swing();
    const ball = this.pile.pop() ?? null;
    const contact = her.contactT[stroke] ?? 0.44;
    void this.wait(contact).then(() => {
      if (!this.live) return;
      const pos = her.actor.object.position;
      const from = toWorld(her.contact[stroke] ?? new THREE.Vector3(0.4, 0.9, 0.3), pos, HER_YAW);
      const o = ball ?? makeProp(null, 'tennis_ball');
      this.kit.scene.add(o);
      o.scale.setScalar(1.6);
      o.position.copy(from);
      this.kit.sfx.hit(true);
      this.flying.push({ o, from, t: 0 });
    });
  }

  private landed(f: Flying) {
    const d = this.drill;
    f.o.removeFromParent();
    const top = BASKET.clone().setY(BASKET_SIZE * 0.75);
    this.kit.fx.burst(top, 0xd8f23a, 16);
    this.kit.fx.burst(top, 0xffffff, 8);
    this.kit.sfx.bounce(0.6);
    audio.pop(1.4, 0.2);
    if (this.basket) this.basket.scale.multiplyScalar(1.08);
    const s = this.kit.screen(top);
    this.hint.good(s.x, s.y, '+1');
    if (!d) return;
    d.hit++;
    quests.found(`hit_${d.hit}`);
    this.count = `${d.hit}/${d.n}`;
    this.log.push(`in_${d.hit}`);
    const cheer = TEXT.balls.hit.cheer;
    this.say('theo', cheer[Math.min(cheer.length - 1, d.hit - 1)], 1.4);
    void this.kit.coach.actor.playOnce(d.hit >= d.n ? 'cheer' : 'clap');
    if (d.hit >= d.n) { audio.sparkle(0.16); void this.wait(1.0).then(() => d.res()); }
  }

  protected frame(dt: number) {
    // balls in the air: an arc over the net into the basket (aim assist: always the basket)
    for (const f of this.flying.slice()) {
      f.t += dt;
      const k = Math.min(1, f.t / FLY);
      const to = BASKET.clone().setY(BASKET_SIZE * 0.45);
      f.o.position.lerpVectors(f.from, to, k);
      f.o.position.y += Math.sin(Math.PI * k) * 2.6;
      f.o.rotation.x += dt * 12;
      if (k >= 1) { this.flying.splice(this.flying.indexOf(f), 1); this.landed(f); }
    }
    if (this.basket) { const s = this.basket.scale.x, want = this.basketScale; this.basket.scale.setScalar(s + (want - s) * Math.min(1, dt * 6)); }
    // the one thumb button while the quest holds the lesson: back to town (never in the basket step)
    this.leaveBtn.hidden = !(this.club.held && !this.talking && !this.ui.cardOpen && !this.drill && !this.basketOn);
    this.steerHint(dt);
  }

  /** What to touch now: the "!" over Theo (tap), or the swipe pad under her with the hand flicking toward the basket. */
  private steerHint(dt: number) {
    const key = this.offeredBy && !this.talking ? 'bang' : this.drill && !this.talking && !this.ui.cardOpen ? 'drill' : '';
    if (key !== this.hintKey) {
      this.hintKey = key;
      if (key === 'bang') this.hint.set({ gesture: 'tap', at: () => { const b = this.ui.bangBox(); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: 42 } : null; } });
      else if (key === 'drill') {
        this.hint.set({
          gesture: 'swipe', idle: 3,
          at: () => { const z = this.stage.thumbZone(); return { x: z.x + z.w / 2, y: z.y + z.h * 0.6, r: 44 }; },
        });
      } else this.hint.set(null);
    }
    if (key === 'drill' && this.hint.current) {
      const z = this.stage.thumbZone(), b = this.kit.screen(BASKET.clone().setY(0.5));
      this.hint.current.dx = (b.x - (z.x + z.w / 2)) * 0.35;
      this.hint.current.dy = -165;
    }
    this.hint.update(dt);
  }

  protected head(who: Who): { x: number; y: number } | null {
    let w: THREE.Vector3 | null = null;
    if (who === 'theo') w = this.kit.coach.actor.object.position.clone().setY(this.kit.coach.height + 0.12);
    else if (who === 'arianna') w = this.kit.her.actor.object.position.clone().setY(1.3);
    if (!w) return null;
    const s = this.kit.screen(w);
    const st = this.stage, play = st.playRect();
    if (s.x < 10 || s.x > st.width - 10 || s.y < play.y || s.y > play.y + play.h) return null;
    return s;
  }

  protected onReward(_def: QuestDef, _r: Reward) {
    this.kit.fx.confettiAt(this.kit.her.actor.object.position.clone().setY(1.4), 120);
    void this.kit.her.actor.playOnce('cheer');
  }

  protected afterReward() {
    this.kit.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    this.basket?.removeFromParent();
    this.basket = null;
    // the lesson starts now
    this.club.questRelease();
  }

  describe() {
    return {
      ...this.baseDescribe(),
      held: this.club.held,
      leave: this.boxOf(this.leaveBtn),
      drill: this.drill ? { hit: this.drill.hit, n: this.drill.n, swings: this.drill.swings } : null,
      flying: this.flying.length,
      pile: this.pile.length,
      basket: !!this.basket,
      log: this.log.slice(-12),
      hint: this.hint.describe(),
    };
  }

  dispose() {
    super.dispose();
    for (const o of [...this.pile, ...this.flying.map((f) => f.o)]) o.removeFromParent();
    this.basket?.removeFromParent();
    const c = this.club;
    if (c.questTick) c.questTick = null;
    c.questSwipe = null;
    this.leaveBtn.remove();
    this.hint.dispose();
  }
}

registerQuestScene('tennis', (scene) => new TennisQuests(scene as unknown as TennisScene));
