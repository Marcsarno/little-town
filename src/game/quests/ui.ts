// The quests' DOM layer over the 3D view (docs/QUESTS.md 1, docs/PORTRAIT.md): the strip directly under
// the top band, the bouncing "!" over a giver's head, speech bubbles, the way pointer, and the reward card.
// Only the card takes touches (a tap anywhere on it closes it); everything else is pointer-events: none and
// is placed in column px by the scene adapter every frame.
import './quests.css';
import type { Stage } from '../../core/stage';
import { save } from '../../core/save';
import { questById } from './defs';
import { FACE, UI } from './text';
import type { Who } from './types';

const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#ffd34d" stroke="#e8a317" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const BUBBLE = '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="14" rx="9.5" ry="7.5" fill="#ffb3d1" stroke="#e57aa6" stroke-width="1.4"/><circle cx="9" cy="13" r="1.3" fill="#3a2630"/><circle cx="15" cy="13" r="1.3" fill="#3a2630"/></svg>';
/**
 * The way pointer is a small Baxter face with an arrow round it (docs/INTERACTION.md: "follow Baxter" even when he
 * is out of sight). The face stays upright; only the arrow turns. Any scene that uses QuestUi gets it.
 */
const ARROW = '<svg class="arr" viewBox="0 0 64 64"><path d="M40 14 L62 32 L40 50 Z" fill="#ff7aa8" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></svg>'
  + '<svg class="face" viewBox="0 0 48 48"><circle cx="24" cy="25" r="20" fill="#fffaf2" stroke="#fff" stroke-width="3"/>'
  + '<path d="M7 14 C4 26 9 33 14 32 C16 24 14 16 7 14z" fill="#b8733c"/><path d="M41 14 C44 26 39 33 34 32 C32 24 34 16 41 14z" fill="#b8733c"/>'
  + '<ellipse cx="30.5" cy="21" rx="7" ry="6" fill="#d89a5c"/><circle cx="17.5" cy="22" r="2.6" fill="#3a2630"/><circle cx="30.5" cy="22" r="2.6" fill="#3a2630"/>'
  + '<ellipse cx="24" cy="30" rx="4" ry="3" fill="#3a2630"/><path d="M20 35 Q24 38 28 35" stroke="#3a2630" stroke-width="1.8" fill="none" stroke-linecap="round"/>'
  + '<path d="M12 40 Q24 46 36 40" stroke="#e0405a" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';

export interface Box { x: number; y: number; w: number; h: number }

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export class QuestUi {
  readonly strip: HTMLDivElement;
  readonly bang: HTMLDivElement;
  readonly say: HTMLDivElement;
  readonly pointer: HTMLDivElement;
  readonly card: HTMLDivElement;
  private stripKey = '';
  private sayKey = '';
  /** What the speech bubble is (a tap-to-go-on line, or a quip that goes by itself). */
  sayWho: Who | null = null;
  sayText = '';
  sayQuip = false;
  private cardDone: (() => void) | null = null;
  pointerAngle = 0;

  constructor(private stage: Stage) {
    const c = stage.container;
    const el = (cls: string, html = '') => {
      const e = document.createElement('div');
      e.className = cls;
      e.hidden = true;
      e.innerHTML = html;
      c.insertBefore(e, c.querySelector('.hud'));
      return e;
    };
    this.strip = el('q-strip');
    this.bang = el('q-bang', '!');
    this.pointer = el('q-pointer', ARROW);
    this.say = el('q-say');
    this.card = el('q-card');
    this.card.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeCard();
    });
  }

  /** The strip: icon + the step's words (+ a counter like 2/5), or hidden with null. */
  setStrip(text: string | null, icon = '', count: string | null = null) {
    const a = save.quests.active;
    const n = a ? questById(a.id)?.steps.length ?? 0 : 0;
    const key = text === null ? '' : `${icon}|${text}|${count ?? ''}|${a?.step ?? ''}`;
    if (key === this.stripKey) return;
    const fresh = text !== null && this.stripKey.split('|')[1] !== text;
    this.stripKey = key;
    this.strip.hidden = text === null;
    if (text === null) return;
    this.strip.innerHTML = `<i class="emo">${icon}</i><span>${esc(text)}</span>${count ? `<b class="count">${count}</b>` : ''}`
      // how far along the quest is: a dot a step, the one she is on is big (no words, so nothing to read)
      + (n > 1 ? `<u class="dots" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i < a!.step ? 'did' : i === a!.step ? 'now' : ''}"></i>`).join('')}</u>` : '');
    if (fresh) {
      this.strip.classList.remove('new');
      void this.strip.offsetWidth;
      this.strip.classList.add('new');
    }
  }

  get stripText() {
    return this.strip.hidden ? null : this.strip.textContent;
  }

  /** The strip's bottom edge (column px), or the play rect's top when it is hidden. */
  stripBottom() {
    const p = this.stage.playRect();
    if (this.strip.hidden) return p.y;
    return p.y + 2 + this.strip.offsetHeight;
  }

  /** The "!" at a head point (column px), or hidden (null). */
  placeBang(at: { x: number; y: number } | null) {
    this.bang.hidden = !at;
    if (at) this.bang.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
  }

  /** The "!" box (column px) as a finger sees it (at least 64 px), or null. */
  bangBox(): Box | null {
    if (this.bang.hidden) return null;
    const r = this.bang.getBoundingClientRect(), col = this.stage.container.getBoundingClientRect();
    const w = Math.max(64, r.width), h = Math.max(64, r.height);
    const cx = r.left - col.left + r.width / 2, cy = r.top - col.top + r.height / 2;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  /** Show a line (who + text). quip: no tap needed, it goes by itself. */
  showSay(who: Who, text: string, quip = false) {
    this.sayWho = who;
    this.sayText = text;
    this.sayQuip = quip;
    const key = `${who}|${text}|${quip}`;
    this.say.hidden = false;
    if (key === this.sayKey) return;
    this.sayKey = key;
    this.say.classList.toggle('quip', quip);
    this.say.innerHTML = `<i class="emo">${FACE[who]}</i><span>${esc(text)}</span><i class="emo go">👆</i>`;
    this.say.classList.remove('in');
    void this.say.offsetWidth;
    this.say.classList.add('in');
  }

  hideSay() {
    this.say.hidden = true;
    this.sayKey = '';
    this.sayWho = null;
  }

  /**
   * Put the bubble over a head point (column px; null: the speaker is not on screen, so the bubble sits at
   * the top of the play rect, under the strip, without a tail). Never under the strip, never in the thumb zone.
   */
  placeSay(head: { x: number; y: number } | null) {
    if (this.say.hidden) return;
    const st = this.stage, play = st.playRect();
    const w = this.say.offsetWidth, h = this.say.offsetHeight;
    const top = this.stripBottom() + 8, bottom = play.y + play.h - h - 8;
    let x: number, y: number;
    let tail = true;
    if (head) {
      x = head.x - w / 2;
      y = head.y - h - 16;
      if (y < top) { y = top; tail = head.y > top + h + 10; }
      if (y > bottom) { y = bottom; tail = false; }
    } else {
      x = (st.width - w) / 2;
      y = top;
      tail = false;
    }
    x = Math.max(8, Math.min(st.width - 8 - w, x));
    // never under the iPad button (it cut the end of the words off)
    const pad = st.container.querySelector<HTMLElement>('.ipad-btn:not([hidden])');
    if (pad && pad.offsetWidth && y < pad.offsetTop + pad.offsetHeight + 4 && y + h > pad.offsetTop - 4 && x + w > pad.offsetLeft - 6) {
      if (pad.offsetLeft - 8 - w >= 8) x = pad.offsetLeft - 8 - w;
      else y = pad.offsetTop - 8 - h >= top ? pad.offsetTop - 8 - h : Math.min(bottom, pad.offsetTop + pad.offsetHeight + 8);
    }
    // the `translate` property, not `transform`: the pop-in's `scale` is applied after `translate` (round the bubble's
    // middle) but before `transform`, so with a transform it shrank the offset too and the bubble flew in from the
    // top left, over the strip, for its first frames
    this.say.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    this.say.style.setProperty('--tail', `${Math.max(18, Math.min(w - 18, (head?.x ?? 0) - x)).toFixed(1)}px`);
    this.say.classList.toggle('notail', !tail || !head);
  }

  sayBox(): Box | null {
    if (this.say.hidden) return null;
    const r = this.say.getBoundingClientRect(), col = this.stage.container.getBoundingClientRect();
    return { x: r.left - col.left, y: r.top - col.top, w: r.width, h: r.height };
  }

  /** The way pointer at (x, y) column px turned to `angle` (radians, 0 = right, screen y down), or hidden. */
  /**
   * The Baxter-face way pointer at (x, y) with its arrow turned to `angle`; null hides it. `size`: the face's
   * size in px (default 48; the town shows it bigger in the car, about 72). The arrow ring scales with it.
   */
  placePointer(at: { x: number; y: number; angle: number } | null, size = 48) {
    this.pointer.hidden = !at;
    if (!at) return;
    this.pointer.style.setProperty('--ps', (size / 48).toFixed(3));
    this.pointerAngle = at.angle;
    this.pointer.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    (this.pointer.querySelector('.arr') as SVGElement | null)?.style.setProperty('rotate', `${at.angle.toFixed(3)}rad`);
  }

  pointerAt() {
    if (this.pointer.hidden) return null;
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(this.pointer.style.transform);
    return m ? { x: Number(m[1]), y: Number(m[2]), angle: this.pointerAngle } : null;
  }

  /** The reward card; resolves when she taps it. */
  showCard(o: { title: string; replay: boolean; stars: number; bubbles: number; keepName: string | null; keepIcon: string }): Promise<void> {
    this.card.innerHTML = `
      <h2>${o.replay ? UI.cardReplay : UI.cardTitle}</h2>
      <div class="name">${esc(o.title)}</div>
      <div class="gains"><span class="gain s">${STAR}+${o.stars}</span><span class="gain b">${BUBBLE}+${o.bubbles}</span></div>
      ${o.keepName ? `<div class="keep"><i class="emo">${o.keepIcon}</i><span>${esc(UI.cardKeepsake)}</span></div>` : ''}
      <div class="tap">${UI.cardTap} 👆</div>`;
    this.card.hidden = false;
    return new Promise((res) => (this.cardDone = res));
  }

  get cardOpen() {
    return !this.card.hidden;
  }

  closeCard() {
    if (this.card.hidden) return;
    this.card.hidden = true;
    const f = this.cardDone;
    this.cardDone = null;
    f?.();
  }

  /** Hide everything (title screen, a place). */
  hideAll() {
    this.setStrip(null);
    this.placeBang(null);
    this.hideSay();
    this.placePointer(null);
  }

  dispose() {
    for (const e of [this.strip, this.bang, this.say, this.pointer, this.card]) e.remove();
  }
}
