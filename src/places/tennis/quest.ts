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
import { addPackClips, packEvent } from '../../game/clip-pack';
import { QuestCam, type CamPose, type CamRig } from '../../game/quests/camkit';
import { BotWorld, THEO_HIDE, type Flight } from './ballbot';

/** Coach Theo's basket, just over the net on his side (big enough to read from her end). */
export const BASKET = new THREE.Vector3(-1.0, 0, -3.0);
const BASKET_SIZE = 1.0;       // m across (the prop is 0.45: drawn a little over twice its size)
const PILE = new THREE.Vector3(0.75, 0, 6.6);
const HER_YAW = Math.PI;
const FLY = 1.15;              // s from the racket to the basket
/** Quest 15: a robot ball takes this long to reach her (slow: she has time to see it and swipe). */
const BOT_FLY = 2.4;
const BOT_BACK = 0.85;         // s from her racket to the robot's face
/** Quest 15's high five: she stays on her spot, he comes to her right side, 0.62 m (docs/CLIPS_HANDOFF.md 7.2). */
const FIVE_GAP = 0.62;
const FIVE_DIR = new THREE.Vector3(1, 0, -0.2).normalize();   // he stands at her right: from behind her both are seen side on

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
  // ---- quest 15, the ball robot (ballbot.ts)
  private bot: BotWorld | null = null;
  private botP: Promise<BotWorld | null> | null = null;
  /** The robot's ball on its way to her (a swipe hits it), and what a hit does with it. */
  private botBall: Flight | null = null;
  private botAim: 'face' | 'button' = 'face';
  /** What the robot steps wait for: the ball they shot is done with (hit back: true; let go by: false). */
  private botShot: { res: (hit: boolean) => void } | null = null;
  private fiveBtn: HTMLButtonElement;
  private fivePress: (() => void) | null = null;
  readonly cam: QuestCam;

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
    // quest 15's one big button (High five!), the same look as "Back to town"
    const f = document.createElement('button');
    f.className = 'q-leave q-five';
    f.hidden = true;
    f.innerHTML = `<i class="emo">✋</i><span>${TEXT.ballbot.five.button}</span>`;
    f.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!f.hidden) this.fivePress?.(); });
    // (under the place hint's layer: its pointing hand shows on the button, not behind it)
    this.stage.container.insertBefore(f, this.stage.container.querySelector('.pl-hint') ?? this.stage.container.querySelector('.hud'));
    this.fiveBtn = f;
    // the quest camera (camkit.ts) on the club's own camera
    this.cam = new QuestCam(this.rig());
    club.questPre = (dt) => { this.cam.update(dt); return this.cam.timeScale; };
    club.questTap = () => { if (!this.cam.active) return false; this.cam.skip(); return true; };
  }

  /** The club's camera for the quest camera: the play view as it is, a pose over it, kept off the net and people. */
  private rig(): CamRig {
    const c = this.club;
    return {
      base: (): CamPose => ({ pos: c.playPose.pos.clone(), look: c.playPose.look.clone(), fov: c.playPose.fov, shift: c.playPose.shift }),
      show: (p) => { c.questView = p ? { pos: p.pos.clone(), look: p.look.clone(), fov: p.fov, shift: p.shift ?? 0 } : null; },
      safe: (pos) => {
        // above the net and the bench, never inside a person
        pos.y = Math.max(pos.y, 1.3);
        for (const who of [this.kit.her, this.kit.coach]) {
          const o = who.actor.object.position;
          const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz);
          if (d >= 1.0 || pos.y > who.height + 0.3) continue;
          if (d < 1e-3) pos.x += 1.0; else { pos.x = o.x + (dx / d) * 1.0; pos.z = o.z + (dz / d) * 1.0; }
        }
      },
      hud: (hidden) => this.stage.container.classList.toggle('q-cine', hidden),
    };
  }

  private leaveBtn: HTMLButtonElement;

  protected canOffer(def: QuestDef) {
    if (def.giverAt !== 'tennis' || !this.club.held) return false;
    if (def.id === 'ballbot') this.strip(TEXT.ballbot.help, '❗');
    else if (def.call) this.strip(def.call, def.callIcon ?? '❗');
    // the ball robot: spraying balls everywhere, Coach Theo hiding behind the bench with a bucket on his head
    if (def.id === 'ballbot') void this.botAt(0, true);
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
    if (def.id === 'ballbot') {
      this.basketOn = true;   // (no "Back to town" while the robot is on)
      const run = step.custom === 'bot_hit' ? this.botHit(def, index) : step.custom === 'bot_button' ? this.botButton(def, index) : this.botFive(def, index);
      return run.finally(() => (this.basketOn = false));
    }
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
    if (this.bot && !this.drill) { this.botSwipe(); return; }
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

  // ------------------------------------------------------------------ quest 15: the ball robot
  /**
   * The robot and its mess, as they are at step `stage` (0: spraying balls everywhere, Theo hiding; 1: six dents and
   * dizzy; 2: asleep, the bucket knocked off, Theo up). Made once; `offer`: it sprays until the intro is over.
   */
  private botAt(stage: number, offer = false): Promise<BotWorld | null> {
    if (!this.botP) {
      this.botP = (async () => {
        const asset = await loadQuestProps('ballbot');
        if (!this.live) return null;
        const coach = this.kit.coach;
        await addPackClips(coach.actor, ['duck_cover', 'high_five_low', 'look_around', 'look_up']).catch(() => []);
        if (!this.live) return null;
        const bot = new BotWorld(this.kit.scene, asset, this.kit.club.root);
        this.bot = bot;
        coach.racket.visible = false;
        if (stage < 2) {
          // the bucket goes on while he stands (so it sits straight on his head), then he ducks behind the bench
          this.kit.snap('coach', THEO_HIDE, 0);
          coach.actor.play('idle', 1, 0);
          coach.actor.update(1 / 60);
          coach.actor.object.updateMatrixWorld(true);
          const head = coach.actor.model.getObjectByName('socket_head');
          if (head) bot.wearBucket(head, this.crownY());
          coach.actor.rest = 'duck_cover';
          coach.actor.play('duck_cover', 1, 0.2);
        } else {
          this.kit.snap('coach', THEO_HIDE, 0);
          coach.actor.rest = 'idle';
          coach.actor.play('idle', 1, 0);
          bot.bucketDown(THEO_HIDE.clone().add(new THREE.Vector3(1.3, 0, 0.6)));
        }
        if (stage >= 1) { bot.dents = 6; bot.setFace('dizzy'); }
        if (stage >= 2) bot.asleepNow();
        bot.bonkers = offer;
        return bot;
      })();
    }
    return this.botP;
  }

  /** The top of Coach Theo's head, standing (world y). */
  private crownY() {
    const coach = this.kit.coach;
    const bb = new THREE.Box3();
    coach.actor.object.updateMatrixWorld(true);
    coach.actor.object.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isMesh && m.visible && o !== coach.racket) bb.expandByObject(m); });
    return Number.isFinite(bb.max.y) && bb.max.y > 1 ? bb.max.y : coach.height;
  }

  /** Where her racket meets a forehand (world), at her spot now. */
  private herContact() {
    const her = this.kit.her;
    return toWorld(her.contact.tennis_forehand ?? new THREE.Vector3(0.4, 0.9, 0.3), her.actor.object.position, her.actor.yaw);
  }

  /** The robot shoots one slow ball at her; resolves true when she hit it back (it has landed), false when it went by. */
  private botServe(bot: BotWorld) {
    return new Promise<boolean>((res) => {
      this.botShot = { res };
      // it leans back, then: pop!
      bot.bump(0.5);
      void this.wait(0.45).then(() => {
        if (!this.live || !this.botShot) return;
        this.kit.sfx.hit(false);
        const f = bot.shoot(this.herContact(), BOT_FLY, 1.25, 'in', () => {
          // nobody swung: it carries on past her and rolls away; the next one comes
          if (this.botBall === f) this.botBall = null;
          bot.letGo(f);
          this.log.push('bot:past');
          const r = this.botShot;
          this.botShot = null;
          void this.wait(0.9).then(() => r?.res(false));
        });
        this.botBall = f;
      });
    });
  }

  /** A swipe while the robot's ball comes: her forehand meets it (aim helped), it flies back at the robot. */
  private botSwipe() {
    const her = this.kit.her, bot = this.bot!, f = this.botBall;
    if (!f || this.talking || this.ui.cardOpen || this.cam.active) {
      if (!her.actor.busy && !this.talking) { void her.actor.playOnce('tennis_forehand'); this.kit.sfx.swing(); }
      return;
    }
    if (her.actor.busy) return;
    this.botBall = null;
    this.hint.done();
    const stroke: Stroke = 'tennis_forehand';
    const ct = her.contactT[stroke] ?? 0.44;
    const left = f.dur - f.t;
    // she swings at once (a swipe must answer right away); a ball still far off is hurried to the racket, a late one too
    const delay = Math.max(0, Math.min(0.25, left - ct));
    const hit = () => {
      if (!this.live) return;
      this.kit.sfx.hit(true);
      this.log.push('bot:hit');
      if (this.botAim === 'button') this.botWinner(f);
      else bot.redirect(f, bot.faceAt(), BOT_BACK, 0.7, 'out', () => this.botDent(f));
    };
    f.onEnd = hit;
    void this.wait(delay).then(() => {
      if (!this.live) return;
      void her.actor.playOnce(stroke);
      this.kit.sfx.swing();
      if (Math.abs(left - delay - ct) > 0.05) bot.redirect(f, this.herContact(), ct, left - delay > ct ? 0.35 : 0.1, 'in', hit);
    });
  }

  /** A ball she hit lands on the robot's face: a dent, a wobble, dizzier. */
  private botDent(f: Flight) {
    const bot = this.bot!;
    f.o.removeFromParent();
    bot.dents = Math.min(6, bot.dents + 1);
    bot.bump(1);
    if (bot.dents >= 2) bot.setFace('dizzy');
    const at = bot.faceAt();
    this.kit.fx.burst(at, 0xd8f23a, 14);
    this.kit.fx.burst(at, 0xffffff, 10);
    this.kit.sfx.bounce(0.8);
    audio.boing(0.5 + bot.dents * 0.05);
    const s = this.kit.screen(at.clone().setY(at.y + 0.6));
    this.hint.good(s.x, s.y, TEXT.ballbot.hit.bonk[(bot.dents - 1) % TEXT.ballbot.hit.bonk.length]);
    quests.found(`dent_${bot.dents}`);
    this.count = `${bot.dents}/6`;
    this.log.push(`bot:dent${bot.dents}`);
    const r = this.botShot;
    this.botShot = null;
    void this.wait(0.7).then(() => r?.res(true));
  }

  private async botHit(def: QuestDef, index: number) {
    const bot = await this.botAt(0);
    if (!bot || !this.live) return;
    bot.bonkers = false;
    this.botAim = 'face';
    this.count = `${bot.dents}/6`;
    await this.until(() => this.kit.settled('her', 0.3));
    await this.wait(0.5);
    if (!this.live) return;
    this.say('theo', TEXT.ballbot.hit.go, 2.6);
    while (this.live && bot.dents < 6) await this.botServe(bot);
    if (!this.live) return;
    quests.stepDone(def.id, index);
    this.count = null;
    await this.wait(0.4);
  }

  private async botButton(def: QuestDef, index: number) {
    const bot = await this.botAt(1);
    if (!bot || !this.live) return;
    const step = def.steps[index];
    await this.talk(step.say ?? []);
    if (!this.live) return;
    bot.glow = true;
    this.botAim = 'button';
    let won = false;
    while (this.live && !won) won = await this.botServe(bot);
    if (!this.live) return;
    // the camera is back; the robot sits down; one last slow ball out of the tube bonks the bucket off his head
    await this.wait(0.8);
    if (!this.live) return;
    const coach = this.kit.coach;
    const top = coach.actor.model.getObjectByName('socket_head')?.getWorldPosition(new THREE.Vector3()) ?? THEO_HIDE.clone().setY(1.2);
    audio.pop(0.6, 0.2);
    await new Promise<void>((res) => bot.shoot(top.clone().add(new THREE.Vector3(0, 0.25, 0)), 1.7, 2.4, 'lob', () => {
      audio.boing(0.9);
      this.kit.sfx.bounce(1);
      bot.bonkBucket(new THREE.Vector3(1, 0, 0.5).normalize());
      this.kit.fx.burst(top.clone().add(new THREE.Vector3(0, 0.3, 0)), 0xffffff, 16);
      this.log.push('bot:bucket');
      res();
    }));
    if (!this.live) return;
    // he gets up, blinking
    coach.actor.rest = 'idle';
    coach.actor.play('idle', 1, 0.35);
    await this.wait(0.5);
    void coach.actor.playOnce('look_around');
    quests.stepDone(def.id, index);
    await this.wait(0.9);
    await this.talk(step.after ?? []);
  }

  /** The winning ball: slow motion and a glide along with it, into the red button; the robot goes "pfff". */
  private botWinner(f: Flight) {
    const bot = this.bot!;
    const btn = bot.buttonAt();
    this.log.push('bot:winner');
    // the camera glides in behind the ball, over the net, to the robot's face and its red button: the ball flies
    // into the picture in slow motion and BOOP
    void this.cam.slowmo(1.0, 0.3);
    void this.cam.dolly(btn, { from: 5.4, to: 3.2, height: 0.75, dir: new THREE.Vector3(0.12, 0, 1), lookY: btn.y + 0.3, fov: 44, secs: 1.6, hold: 0.8 });
    bot.redirect(f, btn, 1.15, 0.55, 'out', () => {
      f.o.removeFromParent();
      bot.glow = false;
      audio.boing(1);
      this.kit.sfx.bounce(1);
      this.kit.fx.burst(btn, 0xff4a4a, 22);
      this.kit.fx.burst(btn, 0xfff2a8, 18);
      const s = this.kit.screen(btn.clone().add(new THREE.Vector3(0, 1.45, 0)));   // over its head, against the sky
      this.hint.good(s.x, s.y, 'BOOP!');
      // pfff: steam, it sinks down, the face goes to sleep
      audio.noise({ dur: 0.9, vol: 0.08, type: 'lowpass', freq: 1400, to: 300 });
      for (let i = 0; i < 4; i++) void this.wait(0.15 * i).then(() => this.kit.fx.burst(bot.tube().add(new THREE.Vector3(0, 0.2, 0)), 0xffffff, 8));
      bot.sleep();
      this.log.push('bot:asleep');
      const r = this.botShot;
      this.botShot = null;
      // the step goes on once the camera is back
      void this.until(() => !this.cam.active).then(() => r?.res(true));
    });
  }

  private async botFive(def: QuestDef, index: number) {
    const bot = await this.botAt(2);
    if (!bot || !this.live) return;
    const her = this.kit.her, coach = this.kit.coach;
    // he comes round to her right side; they face each other (side on to the camera: the slap is in plain view)
    const at = her.actor.object.position.clone().setY(0);
    const spot = at.clone().addScaledVector(FIVE_DIR, FIVE_GAP);
    const herYaw = Math.atan2(FIVE_DIR.x, FIVE_DIR.z), hisYaw = herYaw + Math.PI;
    this.club.questFace = { her: herYaw, coach: hisYaw };
    this.kit.place(null, spot);
    await this.until(() => this.kit.settled('coach', 0.05));
    await this.wait(0.5);
    if (!this.live) return;
    // the one button
    await new Promise<void>((res) => (this.fivePress = res));
    this.fivePress = null;
    if (!this.live) return;
    void her.actor.playOnce('high_five');
    void coach.actor.playOnce(coach.actor.has('high_five_low') ? 'high_five_low' : 'high_five');
    const slap = packEvent('high_five', 'slap') ?? 0.58;
    await this.wait(slap);
    if (!this.live) return;
    this.kit.sfx.slap();
    this.kit.fx.burst(at.clone().addScaledVector(FIVE_DIR, 0.33).setY(0.8), 0xfff2a8, 24);
    this.log.push('bot:five');
    quests.stepDone(def.id, index);
    await this.wait(1.0);
    await this.talk(def.steps[index].after ?? []);
    this.club.questFace = null;
  }

  /** The quest is over: the robot and its balls go, the bench goes back, Coach Theo has his racket again. */
  private botDone() {
    if (!this.bot) return;
    this.bot.dispose();
    this.bot = null;
    this.botP = null;
    this.botBall = null;
    const coach = this.kit.coach;
    coach.racket.visible = true;
    coach.actor.rest = 'tennis_ready';
    coach.actor.play('tennis_ready', 1, 0.3);
    this.club.questFace = null;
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
    this.leaveBtn.hidden = !(this.club.held && !this.talking && !this.ui.cardOpen && !this.drill && !this.basketOn) || this.cam.active;
    this.fiveBtn.hidden = !this.fivePress || !!this.talking || this.ui.cardOpen || this.cam.active;
    this.bot?.update(dt, this.t);
    this.steerHint(dt);
  }

  /** What to touch now: the "!" over Theo (tap), or the swipe pad under her with the hand flicking toward the basket. */
  private steerHint(dt: number) {
    const free = !this.talking && !this.ui.cardOpen && !this.cam.active;
    const key = this.offeredBy && !this.talking ? 'bang' : this.drill && free ? 'drill' : this.botBall && free ? 'bot' : this.fivePress && free ? 'five' : '';
    if (key !== this.hintKey) {
      this.hintKey = key;
      if (key === 'bang') this.hint.set({ gesture: 'tap', at: () => { const b = this.ui.bangBox(); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: 42 } : null; } });
      else if (key === 'drill') {
        this.hint.set({
          gesture: 'swipe', idle: 3,
          at: () => { const z = this.stage.thumbZone(); return { x: z.x + z.w / 2, y: z.y + z.h * 0.6, r: 44 }; },
        });
      } else if (key === 'bot') {
        // the swipe pad, the hand flicking toward the robot; on the red button step a ring on the button too
        this.hint.set({ gesture: 'swipe', idle: 2.5, at: () => { const z = this.stage.thumbZone(); return { x: z.x + z.w / 2, y: z.y + z.h * 0.6, r: 44 }; } });
      } else if (key === 'five') {
        this.hint.set({ gesture: 'tap', now: true, at: () => { const b = this.boxOf(this.fiveBtn); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: 0 } : null; }, ring: false });
      } else this.hint.set(null);
    }
    if (key === 'bot' && this.hint.current && this.bot) {
      const z = this.stage.thumbZone(), b = this.kit.screen(this.botAim === 'button' ? this.bot.buttonAt() : this.bot.faceAt());
      this.hint.current.dx = (b.x - (z.x + z.w / 2)) * 0.35;
      this.hint.current.dy = -165;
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
    const crouched = who === 'theo' && this.kit.coach.actor.current === 'duck_cover';
    if (crouched) w = this.kit.coach.actor.object.position.clone().setY(1.25);
    else if (who === 'theo') w = this.kit.coach.actor.object.position.clone().setY(this.kit.coach.height + 0.12);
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
    this.botDone();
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
      bot: this.bot ? { ...this.bot.describe(), ball: !!this.botBall, aim: this.botAim, theo: this.kit.coach.actor.current } : null,
      five: this.boxOf(this.fiveBtn),
      cam: this.cam.describe(),
    };
  }

  dispose() {
    super.dispose();
    for (const o of [...this.pile, ...this.flying.map((f) => f.o)]) o.removeFromParent();
    this.basket?.removeFromParent();
    const c = this.club;
    if (c.questTick) c.questTick = null;
    c.questSwipe = null;
    this.cam.stop();
    c.questPre = null;
    c.questTap = null;
    c.questFace = null;
    this.bot?.dispose();
    this.bot = null;
    this.leaveBtn.remove();
    this.fiveBtn.remove();
    this.hint.dispose();
  }
}

registerQuestScene('tennis', (scene) => new TennisQuests(scene as unknown as TennisScene));
