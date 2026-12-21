// The quests' common part for the scenes that are not the home (the town, the shoe store, the tennis club):
// the strip under the top band, the "!" over a giver (a real button here: a tap on it starts the quest),
// lines in speech bubbles (one tap anywhere to go on: a see-through catcher over the play rect takes that tap,
// so it never steers the car or swings a racket), little quips that go by themselves, and the reward card.
// Game time comes from update(dt) (the scene calls it every frame), so tests can fast-forward.
// A scene's adapter extends this and says where heads are on the screen (head()).
import { audio } from '../../core/audio';
import type { Stage } from '../../core/stage';
import { QuietScene } from './adapters';
import { UI, type Line } from './text';
import { save } from '../../core/save';
import { questById } from './defs';
import { quests } from './manager';
import type { QuestDef, Reward, Who } from './types';
import { QuestUi, type Box } from './ui';

interface Wait { test: () => boolean; res: () => void }

export abstract class AwayQuests extends QuietScene {
  readonly ui: QuestUi;
  protected t = 0;
  protected live = true;
  private waits: Wait[] = [];
  private catcher: HTMLDivElement;
  /** A line waiting for her tap. */
  protected talking: { who: Who; res: () => void; t: number } | null = null;
  /** A line that goes by itself. */
  protected quip: { who: Who; t: number } | null = null;
  private offering: { who: Who; res: () => void } | null = null;
  protected stripKey: { text: string; icon: string } | null = null;
  /** The strip's counter (2/6), or null. */
  protected count: string | null = null;
  protected said: string[] = [];

  /** A line waits for her tap or the reward card is open (the iPad's button waits: src/game/ipad). */
  get ipadBusy() {
    return !!this.talking || this.ui.cardOpen;
  }

  constructor(where: string, protected stage: Stage) {
    super(where);
    this.ui = new QuestUi(stage);
    // the "!" is a button out here (nothing else in these scenes listens for taps on people)
    this.ui.bang.classList.add('tap');
    this.ui.bang.addEventListener('pointerdown', (e) => {
      if (!this.offering || this.ui.bang.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      const o = this.offering;
      this.offering = null;
      this.ui.placeBang(null);
      audio.sparkle(0.1);
      o.res();
    });
    const c = document.createElement('div');
    c.className = 'q-catch';
    c.hidden = true;
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.talking && this.talking.t > 0.3) this.talking.res();
    });
    stage.container.insertBefore(c, stage.container.querySelector('.hud'));
    this.catcher = c;
  }

  /** Where a person's head is on the screen (column px), or null when not on screen. */
  protected abstract head(who: Who): { x: number; y: number } | null;

  // ------------------------------------------------------------------ game-time waits
  protected until(test: () => boolean) {
    return new Promise<void>((res) => this.waits.push({ test, res }));
  }

  protected wait(s: number) {
    const end = this.t + s;
    return this.until(() => this.t >= end);
  }

  /** f(k) once a frame for `dur` seconds of game time, k 0..1 (ends on exactly 1). */
  protected async anim(dur: number, f: (k: number) => void) {
    const t0 = this.t;
    f(0);
    while (this.live && this.t - t0 < dur) {
      await this.until(() => true);
      f(Math.min(1, (this.t - t0) / dur));
    }
    f(1);
  }

  // ------------------------------------------------------------------ QuestScene
  strip(text: string | null, icon = '') {
    // a new thing to do: the last step's count ("3/3") goes with it
    if (text === null || (this.stripKey && this.stripKey.text !== text)) this.count = null;
    this.stripKey = text === null ? null : { text, icon };
  }

  offer(def: QuestDef | null): Promise<void> | null {
    if (!def) { this.offering = null; return null; }
    if (!this.canOffer(def)) return null;
    return new Promise<void>((res) => (this.offering = { who: def.giver, res }));
  }

  /** Is the giver of `def` here (the scene says)? */
  protected canOffer(_def: QuestDef) {
    return false;
  }

  /** Who the "!" is over now (tests), or null. */
  get offeredBy() {
    return this.offering?.who ?? null;
  }

  async talk(lines: Line[]) {
    this.onTalk(true);
    for (const [who, text] of lines) {
      if (!this.live) break;
      this.quip = null;
      this.ui.showSay(who, text);
      this.placeNow(who);
      this.said.push(text);
      audio.pop(who === 'arianna' ? 1.5 : 1.1, 0.12);
      await new Promise<void>((res) => (this.talking = { who, res, t: 0 }));
      this.talking = null;
      this.ui.hideSay();
    }
    this.talking = null;
    if (this.live) this.onTalk(false);
  }

  /** Lines start (true) or end: the scene holds what it must (the car stops). */
  protected onTalk(_on: boolean) {}

  /** A line that goes away by itself (no tap). */
  protected say(who: Who, text: string, secs = 2.4) {
    if (this.talking) return;
    this.quip = { who, t: secs };
    this.said.push(text);
    this.ui.showSay(who, text, true);
    this.placeNow(who);
  }

  /** Place a new bubble at once (under the strip as it is now), not at the last bubble's spot until the next frame. */
  private placeNow(who: Who) {
    const st = this.shownStrip();
    this.ui.setStrip(this.hidden() || !st ? null : st.text, st?.icon ?? '', this.count);
    this.ui.placeSay(this.head(who));
  }

  async reward(def: QuestDef, r: Reward) {
    this.onReward(def, r);
    audio.jingle();
    setTimeout(() => audio.sparkle(0.14), 400);
    await this.ui.showCard({ title: def.title, replay: r.replay, stars: r.stars, bubbles: r.bubbles, keepName: r.keepsake ? def.keepName : null, keepIcon: def.keepIcon });
    this.afterReward(def, r);
  }

  /** The card is about to show (confetti, a cheer, the counters). */
  protected onReward(_def: QuestDef, _r: Reward) {}
  /** The card was tapped away. */
  protected afterReward(_def: QuestDef, _r: Reward) {}

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    if (!this.live) return;
    this.t += dt;
    if (this.talking) this.talking.t += dt;
    for (const w of this.waits.slice()) if (w.test()) { this.waits.splice(this.waits.indexOf(w), 1); w.res(); }
    if (!this.live) return;
    this.frame(dt);
    this.updateUi(dt);
  }

  /** The adapter's own frame work (before the DOM is placed). */
  protected frame(_dt: number) {}

  /** The strip, the "!", the bubble, the catcher. */
  protected updateUi(dt: number) {
    const ui = this.ui;
    const hide = this.hidden();
    const st = this.shownStrip();
    ui.setStrip(hide || !st ? null : st.text, st?.icon ?? '', this.count);
    let bang: { x: number; y: number } | null = null;
    if (this.offering && !hide && !this.talking) {
      const h = this.head(this.offering.who);
      const play = this.stage.playRect();
      if (h) bang = { x: Math.max(40, Math.min(this.stage.width - 40, h.x + 40)), y: Math.max(ui.stripBottom() + 80, Math.min(play.y + play.h - 8, h.y + 30)) };   // 80: the 64 px touch box plus the 12 px bounce
    }
    ui.placeBang(bang);
    if (this.quip) {
      this.quip.t -= dt;
      if (this.quip.t <= 0 && !this.talking) { this.quip = null; ui.hideSay(); }
    }
    const who = this.talking?.who ?? this.quip?.who ?? null;
    if (who && !ui.say.hidden) ui.placeSay(this.head(who));
    // one pointer only: while the place shows its own pointing hand (the shoe store's "Bye!" after the last line),
    // the bubble's little tap-to-go-on hand is hidden
    ui.say.classList.toggle('nogo', !ui.say.hidden && this.ownHint());
    if (hide && !ui.say.hidden && !this.talking) ui.hideSay();
    // the catcher covers the play rect while a line waits for a tap
    const c = this.catcher;
    c.hidden = !this.talking;
    if (this.talking) {
      const p = this.stage.playRect();
      Object.assign(c.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px` });
    }
  }

  /** The place shows its own pointing hand now (a place hint, src/places/tennis/place-hint.ts)? */
  protected ownHint() {
    const hand = this.stage.container.querySelector('.pl-hint-hand') as HTMLElement | null;
    return !!hand && !hand.hidden;
  }

  /** Everything quest-ish hidden now (the scene is busy with its own thing)? */
  protected hidden() {
    return false;
  }

  /**
   * The place she is parked at now (the town: the car stopped in a place's ring, its "Go in" button showing), or
   * null. When the quest's next step (or the giver on offer) is in that place, the strip says "Go in!" instead of
   * "Drive to the ...". The town's adapter overrides this; other scenes have no parking.
   */
  protected parkedAt(): string | null {
    return null;
  }

  /** The strip as shown: "Go in!" while she is parked at the place the strip sends her to. */
  private shownStrip() {
    const st = this.stripKey;
    if (!st || !st.text.startsWith(UI.driveTo)) return st;
    const at = this.parkedAt();
    if (!at) return st;
    const a = save.quests.active, def = a ? questById(a.id) : null;
    const where = def && a ? def.steps[a.step]?.where : quests.offered()?.def.giverAt;
    return where === at ? { text: UI.goIn, icon: '🚪' } : st;
  }

  /** A DOM box (column px). */
  protected boxOf(el: Element | null): Box | null {
    if (!el || (el as HTMLElement).hidden) return null;
    const r = el.getBoundingClientRect(), c = this.stage.container.getBoundingClientRect();
    return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
  }

  /** The common test view. */
  protected baseDescribe() {
    return {
      where: this.where,
      strip: this.ui.stripText,
      stripBox: this.boxOf(this.ui.strip),
      count: this.count,
      bang: this.ui.bangBox(),
      offeredBy: this.offeredBy,
      say: this.ui.say.hidden ? null : { who: this.ui.sayWho, text: this.ui.sayText, quip: this.ui.sayQuip, box: this.ui.sayBox() },
      talking: !!this.talking,
      card: this.ui.cardOpen ? this.boxOf(this.ui.card) : null,
      cardText: this.ui.cardOpen ? this.ui.card.textContent?.replace(/\s+/g, ' ').trim() ?? '' : null,
      said: this.said.slice(-12),
    };
  }

  /** Tests: tap the line on (the catcher), like a finger would. */
  tapLine() {
    if (!this.talking) return false;
    this.talking.res();
    return true;
  }

  dispose() {
    this.live = false;
    this.waits = [];
    this.offering = null;
    this.catcher.remove();
    this.ui.dispose();
  }
}
