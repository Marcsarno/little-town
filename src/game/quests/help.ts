// Tap Baxter for help (the father, Dec 16: "you don't have to follow Baxter, but he can guide you ... tap him and
// a little thing will pop up"). docs/INTERACTION.md "Tap Baxter for help".
//
// ONE small card in the play rect: his face, a picture and a few words of what is next, two big buttons ("Show me!":
// he leads there with the paw trail; "OK!": closes, she finds it herself) and a small "How to play" that shows three
// picture tips in the same card, one tap each. A tap outside the card closes it. The home scene opens it (a tap on
// him or on his face pointer at the screen edge) and closes it when anything else needs the screen.
import { audio } from '../../core/audio';
import type { Stage } from '../../core/stage';

export interface HelpNext {
  /** The picture (an emoji). */
  icon: string;
  /** At most five words: "Next: Bake cookies". */
  text: string;
  /** Something he can lead to ("Show me!" shows). */
  canShow: boolean;
}

const FACE = '<svg class="face" viewBox="0 0 48 48"><circle cx="24" cy="25" r="20" fill="#fffaf2" stroke="#fff" stroke-width="3"/>'
  + '<ellipse cx="9" cy="22" rx="6" ry="11" fill="#b5703a" transform="rotate(18 9 22)"/><ellipse cx="39" cy="22" rx="6" ry="11" fill="#b5703a" transform="rotate(-18 39 22)"/>'
  + '<ellipse cx="30" cy="21" rx="7" ry="6" fill="#d9924e"/><circle cx="18" cy="23" r="2.6" fill="#3b2a2a"/><circle cx="30" cy="23" r="2.6" fill="#3b2a2a"/>'
  + '<ellipse cx="24" cy="31" rx="4" ry="3" fill="#3b2a2a"/><path d="M20 35 Q24 39 28 35" stroke="#3b2a2a" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';

/** The three tips: a picture each (drawn in CSS) and a few words. */
const TIPS: { pic: string; text: string }[] = [
  { pic: '<div class="tip-phone"><i class="zone"></i><i class="thumb">👍</i></div>', text: 'Thumb down here to walk' },
  { pic: '<div class="tip-phone"><i class="btn">✋</i></div>', text: 'Big button: do it!' },
  { pic: '<div class="tip-spark">✨</div>', text: 'Sparkles: something to do!' },
];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class HelpCard {
  private back: HTMLDivElement;
  private card: HTMLDivElement;
  private tip = -1;
  private next: HelpNext | null = null;
  private onShow: (() => void) | null = null;
  /** What was pressed last (for the tests): 'show' | 'ok' | 'outside' | 'tips'. */
  last = '';

  constructor(stage: Stage) {
    const c = stage.container;
    this.back = document.createElement('div');
    this.back.className = 'bx-help-back';
    this.back.hidden = true;
    this.card = document.createElement('div');
    this.card.className = 'bx-help';
    this.card.hidden = true;
    c.insertBefore(this.back, c.querySelector('.hud'));
    c.insertBefore(this.card, c.querySelector('.hud'));
    // a tap outside the card closes it (and does nothing else: the 3D view and the stick never see it)
    this.back.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.last = 'outside';
      this.close();
    });
    this.card.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest('[data-do]') as HTMLElement | null;
      const what = b?.dataset.do ?? (this.tip >= 0 ? 'tip' : '');
      if (what === 'show') { this.last = 'show'; const f = this.onShow; this.close(); f?.(); }
      else if (what === 'ok') { this.last = 'ok'; this.close(); }
      else if (what === 'tips') { this.last = 'tips'; this.tip = 0; this.render(); audio.pop(1.3, 0.12); }
      else if (what === 'tip') {
        // one tap each; after the third, back to what is next
        this.tip = this.tip + 1 < TIPS.length ? this.tip + 1 : -1;
        this.render();
        audio.pop(1.1 + this.tip * 0.1, 0.12);
      }
    });
  }

  get isOpen() {
    return !this.card.hidden;
  }

  open(next: HelpNext, onShow: () => void) {
    this.next = next;
    this.onShow = onShow;
    this.tip = -1;
    this.last = '';
    this.render();
    this.back.hidden = false;
    this.card.hidden = false;
    this.card.classList.remove('in');
    void this.card.offsetWidth;
    this.card.classList.add('in');
    audio.pop(1.2, 0.15);
  }

  close() {
    this.card.hidden = true;
    this.back.hidden = true;
    this.onShow = null;
  }

  private render() {
    const n = this.next;
    if (!n) return;
    if (this.tip >= 0) {
      const t = TIPS[this.tip];
      this.card.innerHTML = `<div class="head">${FACE}<b>How to play</b><span class="dots">${TIPS.map((_, i) => `<i class="${i === this.tip ? 'on' : ''}"></i>`).join('')}</span></div>
        <div class="tip">${t.pic}<p>${esc(t.text)}</p></div>
        <div class="tap">Tap! 👆</div>`;
      this.card.dataset.tip = String(this.tip);
      return;
    }
    delete this.card.dataset.tip;
    this.card.innerHTML = `<div class="head">${FACE}<b>Woof!</b></div>
      <div class="next"><i class="emo">${n.icon}</i><p>${esc(n.text)}</p></div>
      <div class="btns">${n.canShow ? '<button class="show" data-do="show">🐾 Show me!</button>' : ''}<button class="ok" data-do="ok">OK!</button></div>
      <button class="how" data-do="tips">How to play</button>`;
  }

  describe() {
    const r = this.card.hidden ? null : this.card.getBoundingClientRect();
    return {
      open: this.isOpen, tip: this.tip, last: this.last,
      text: this.card.hidden ? null : (this.card.querySelector('.next p, .tip p')?.textContent ?? null),
      box: r && { x: r.left, y: r.top, w: r.width, h: r.height },
    };
  }

  dispose() {
    this.card.remove();
    this.back.remove();
  }
}
