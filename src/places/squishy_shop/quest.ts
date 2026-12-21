// The squishy shop's quest adapter (docs/QUESTS.md 3, quest 10 "Mom's Surprise", step "Pick a present"):
// Pippa asks "A present for Mom? Pick one!" and three wrapped presents stand on a card in the play rect (any one
// is right). A tap on one: the other two slide away, Pippa folds, tapes and ties a bow on it (a spin, a bounce
// and sparkles), claps and says "Ta-da!". The quest moves on (saved at once); the strip then says "Go home".
// Everything here is DOM over the shop's flat picture, so the shop's own buttons and shelf are untouched; the
// strip is the quests' strip under the top band.
import { audio } from '../../core/audio';
import { QuietScene, registerQuestScene } from '../../game/quests/adapters';
import { quests, stripFor } from '../../game/quests/manager';
import { TEXT, type Line } from '../../game/quests/text';
import type { QuestDef } from '../../game/quests/types';
import { QuestUi } from '../../game/quests/ui';
import type { ShopScene } from './scene';
import { PlaceHint } from '../tennis/place-hint';

const PRESENTS = [
  { id: 'pink', paper: '#ff7aa8', dots: '#ffd6e6', ribbon: '#ffd34d' },
  { id: 'blue', paper: '#6fc3ff', dots: '#d9f0ff', ribbon: '#ff7aa8' },
  { id: 'gold', paper: '#ffd34d', dots: '#fff4c2', ribbon: '#9b5de5' },
];

const presentSvg = (p: (typeof PRESENTS)[number]) => `<svg viewBox="0 0 64 64">
  <rect x="8" y="24" width="48" height="34" rx="4" fill="${p.paper}" stroke="#fff" stroke-width="3"/>
  <circle cx="18" cy="36" r="3" fill="${p.dots}"/><circle cx="44" cy="48" r="3" fill="${p.dots}"/><circle cx="46" cy="32" r="2.5" fill="${p.dots}"/><circle cx="20" cy="50" r="2.5" fill="${p.dots}"/>
  <rect x="5" y="17" width="54" height="11" rx="3" fill="${p.paper}" stroke="#fff" stroke-width="3"/>
  <rect x="28" y="17" width="8" height="41" fill="${p.ribbon}"/>
  <path d="M32 17c-6-10-18-10-14-2 2 4 9 3 14 2zM32 17c6-10 18-10 14-2-2 4-9 3-14 2z" fill="${p.ribbon}" stroke="#fff" stroke-width="2"/>
</svg>`;

export class ShopQuests extends QuietScene {
  readonly ui: QuestUi;
  private t = 0;
  private waits: { test: () => boolean; res: () => void }[] = [];
  private live = true;
  private panel: HTMLDivElement | null = null;
  private picked: string | null = null;
  private pick: ((id: string) => void) | null = null;
  private quip: { t: number } | null = null;
  private said: string[] = [];
  /** Ring + tapping hand on the middle present while she picks (any one is right). */
  private hint: PlaceHint | null = null;

  constructor(private shop: ShopScene) {
    super('squishy_shop');
    this.ui = new QuestUi(shop.questStage);
    shop.questTick = (dt) => this.update(dt);
  }

  private wait(s: number) {
    const end = this.t + s;
    return new Promise<void>((res) => this.waits.push({ test: () => this.t >= end, res }));
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'squishy_shop') return null;
    if (step.custom === 'present') return this.present(def, index);
    return Promise.resolve();   // a shop step this build does not know: never stuck
  }

  strip(text: string | null, icon = '') {
    // only for a quest that has something to do in the shop (a home quest's "Go home" would just cover the shelf)
    const here = quests.active?.steps.some((s) => s.where === 'squishy_shop') ?? false;
    this.ui.setStrip(here ? text : null, icon);
  }

  talk(lines: Line[]) {
    return this.lines(lines);
  }

  /** Lines in the shop go by themselves (the shop takes every tap for its own things): Pippa's in her bubble. */
  private async lines(lines: Line[]) {
    for (const [who, text] of lines) {
      if (!this.live) return;
      this.said.push(text);
      this.ui.showSay(who, text, true);
      this.ui.placeSay(null);
      this.quip = { t: 2.4 };
      await this.wait(2.4);
    }
  }

  private async present(def: QuestDef, index: number) {
    const T = TEXT.surprise.present;
    await this.wait(0.8);   // she is in: Pippa's hello first
    if (!this.live) return;
    this.shop.questPippa?.questLine(T.pippaAsk, false, 3.4);
    this.said.push(T.pippaAsk);
    this.showPanel();
    const id = await new Promise<string>((res) => (this.pick = res));
    this.pick = null;
    this.picked = id;
    audio.pop(1.3, 0.2);
    // the flourish: the others slide away, the chosen one spins, gets its bow, bounces, sparkles
    const panel = this.panel!;
    panel.classList.add('chosen');
    for (const b of panel.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('pick', b.dataset.present === id);
    audio.whoosh(1.2);
    await this.wait(0.5);
    audio.squeak(1.4);
    await this.wait(0.4);
    audio.squeak(1.7);
    await this.wait(0.4);
    panel.classList.add('bow');
    audio.sparkle(0.14);
    audio.ding(1.4);
    this.shop.questPippa?.questLine(T.pippaWrap, true, 3);
    this.said.push(T.pippaWrap);
    await this.wait(1.4);
    if (!this.live) return;
    quests.stepDone(def.id, index);   // saved now: a reload goes on from the next step
    this.hidePanel();
    const next = def.steps[index + 1];
    if (next) { const s = stripFor(next, 'squishy_shop'); this.strip(s.text, s.icon); }   // "Go home" at once
    await this.lines(def.steps[index].after ?? []);
  }

  private showPanel() {
    const st = this.shop.questStage;
    const p = document.createElement('div');
    p.className = 'q-presents';
    p.innerHTML = PRESENTS.map((x) => `<button data-present="${x.id}" aria-label="${x.id} present">${presentSvg(x)}</button>`).join('');
    for (const b of p.querySelectorAll<HTMLButtonElement>('button')) {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.pick && !this.picked) {
          const r = b.getBoundingClientRect(), c = st.container.getBoundingClientRect();
          this.hint?.good(r.left - c.left + r.width / 2, r.top - c.top + r.height / 2);
          this.hint?.set(null);
          this.pick(b.dataset.present!);
        }
      });
    }
    st.container.insertBefore(p, st.container.querySelector('.hud'));
    this.panel = p;
    this.shop.questStage.container.classList.add('q-picking');
    this.placePanel();
    this.hint ??= new PlaceHint(st.container);
    this.hint.root.style.zIndex = '40';   // over the presents' card
    const mid = p.querySelectorAll<HTMLButtonElement>('button')[1];
    this.hint.set({ gesture: 'tap', at: () => {
      if (!mid.isConnected || this.picked) return null;
      const b = mid.getBoundingClientRect(), c = st.container.getBoundingClientRect();
      return { x: b.left - c.left + b.width / 2, y: b.top - c.top + b.height / 2, r: Math.min(52, b.width / 2 + 6) };
    } });
  }

  /** In the middle of the play rect, under the shelf's first rows, clear of the thumb zone. */
  private placePanel() {
    const p = this.panel;
    if (!p) return;
    const st = this.shop.questStage, play = st.playRect();
    const w = Math.min(st.width - 24, 360), h = 150;
    p.style.width = `${w}px`;
    p.style.left = `${(st.width - w) / 2}px`;
    p.style.top = `${Math.round(play.y + play.h * 0.5 - h / 2)}px`;
  }

  private hidePanel() {
    this.panel?.remove();
    this.panel = null;
    this.shop.questStage.container.classList.remove('q-picking');
  }

  update(dt: number) {
    if (!this.live) return;
    this.t += dt;
    for (const w of this.waits.slice()) if (w.test()) { this.waits.splice(this.waits.indexOf(w), 1); w.res(); }
    if (this.quip && (this.quip.t -= dt) <= 0) { this.quip = null; this.ui.hideSay(); }
    if (!this.ui.say.hidden) this.ui.placeSay(null);
    this.placePanel();
    this.hint?.update(dt);
  }

  /** For the tests: the strip, the present buttons (column px), what was picked and said. */
  describe() {
    const st = this.shop.questStage, c = st.container.getBoundingClientRect();
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; };
    return {
      where: 'squishy_shop',
      strip: this.ui.stripText,
      stripBox: this.ui.strip.hidden ? null : box(this.ui.strip),
      presents: this.panel && !this.picked ? [...this.panel.querySelectorAll<HTMLButtonElement>('button')].map((b) => ({ name: b.dataset.present, ...box(b) })) : [],
      picked: this.picked,
      said: this.said.slice(-10),
      say: this.ui.say.hidden ? null : { text: this.ui.sayText, box: box(this.ui.say) },
    };
  }

  dispose() {
    this.live = false;
    this.waits = [];
    this.hidePanel();
    this.hint?.dispose();
    this.ui.dispose();
    if (this.shop.questTick) this.shop.questTick = null;
  }
}

registerQuestScene('squishy_shop', (scene) => new ShopQuests(scene as unknown as ShopScene));
