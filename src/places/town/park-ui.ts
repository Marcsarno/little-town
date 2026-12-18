// The park's own DOM, inside the town's layer (so the town's button list and the layout checks see it):
// ONE toy button in the action slot (bottom right, docs/INTERACTION.md 0), the way out of a thing to do ("✕ Stop",
// bottom left, where the town's "✕ Leave" back to the car is otherwise), the happy streak number at the top of the play rect, the
// hint hand, speech bubbles over heads and the "+1 star" pop. Buttons act on pointerdown.
import './park.css';
import { TOYS, type ToyId } from './park-data';

export interface Box { x: number; y: number; w: number; h: number }
export interface Bubble { el: HTMLDivElement; t: number; text: string; w: number; h: number }

export class ParkUi {
  readonly root = document.createElement('div');
  private toyBtns: HTMLButtonElement[] = [];
  private done: HTMLButtonElement;
  private streakEl: HTMLDivElement;
  private hand: HTMLDivElement;
  /** The pulsing ring on the thing to touch, under the ghost hand. */
  private ring: HTMLDivElement;
  /** Little rings where her finger touched (a pool). */
  private ripples: HTMLDivElement[] = [];
  private rip = 0;
  private toast: HTMLDivElement;
  /** Toy ids on the buttons now (bottom first). */
  shown: ToyId[] = [];
  doneShown = false;
  handlers: { toy?: (id: ToyId) => void; done?: () => void } = {};

  constructor(parent: HTMLElement, private column: HTMLElement) {
    const r = this.root;
    r.className = 'pl-town-park';
    for (let i = 0; i < 2; i++) {
      const b = document.createElement('button');
      b.className = 'pl-town-park-toy lt-do';
      b.hidden = true;
      b.style.setProperty('--row', String(i));
      r.appendChild(b);
      this.toyBtns.push(b);
      this.tap(b, () => { const id = b.dataset.toy as ToyId | undefined; if (id) this.handlers.toy?.(id); });
    }
    this.done = document.createElement('button');
    this.done.className = 'pl-town-park-done lt-exit';
    this.done.hidden = true;
    this.done.innerHTML = '<i class="x">✕</i><span>Stop</span>';
    this.tap(this.done, () => this.handlers.done?.());
    this.streakEl = document.createElement('div');
    this.streakEl.className = 'pl-town-park-streak';
    this.streakEl.hidden = true;
    this.hand = document.createElement('div');
    this.hand.className = 'pl-town-park-hand';
    this.hand.hidden = true;
    this.hand.textContent = '\u{1F446}';
    this.ring = document.createElement('div');
    this.ring.className = 'pl-town-park-ring';
    this.ring.hidden = true;
    for (let i = 0; i < 4; i++) {
      const d = document.createElement('div');
      d.className = 'pl-town-park-ripple';
      d.hidden = true;
      this.ripples.push(d);
    }
    this.toast = document.createElement('div');
    this.toast.className = 'pl-town-park-toast';
    this.toast.hidden = true;
    r.append(this.done, this.streakEl, this.ring, ...this.ripples, this.hand, this.toast);
    parent.appendChild(r);
  }

  private tap(el: Element, f: () => void) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      f();
    });
  }

  /** The toy buttons (bottom first); an empty list hides them. */
  setToys(ids: ToyId[]) {
    if (ids.length === this.shown.length && ids.every((id, i) => id === this.shown[i])) return;
    this.shown = ids.slice(0, 1);   // one button, never two (the nearest toy)
    this.toyBtns.forEach((b, i) => {
      const id = this.shown[i];
      b.hidden = !id;
      if (id) {
        b.dataset.toy = id;
        b.innerHTML = `<i>${TOYS[id].icon}</i><span>${TOYS[id].label}</span>`;
      } else delete b.dataset.toy;
    });
  }

  setDone(on: boolean) {
    this.doneShown = on;
    this.done.hidden = !on;
  }

  /** The happy number, shown from the start of a thing to do (0 too); null hides it. */
  streak(n: number | null, icon = '\u{1F94E}') {
    this.streakEl.hidden = n === null;
    if (n === null) return;
    const text = `${icon} ${n}`;
    if (this.streakEl.textContent === text) return;
    this.streakEl.textContent = text;
    this.streakEl.classList.remove('pop');
    void this.streakEl.offsetWidth;
    this.streakEl.classList.add('pop');
  }

  /**
   * The ghost hand showing the exact gesture on the real target (column px), with a pulsing ring on the spot to
   * touch: 'tap' taps it, 'swipe' flicks up from it, 'drag' slides from (x, y) to (tx, ty) (the joystick); null hides.
   */
  hint(kind: 'tap' | 'swipe' | 'drag' | null, x = 0, y = 0, tx = x, ty = y) {
    this.hand.hidden = this.ring.hidden = kind === null;
    if (!kind) return;
    if (this.hand.dataset.kind !== kind) {
      this.hand.dataset.kind = kind;
      this.ring.dataset.kind = kind;
    }
    this.hand.style.left = this.ring.style.left = `${x.toFixed(0)}px`;
    this.hand.style.top = this.ring.style.top = `${y.toFixed(0)}px`;
    this.hand.style.setProperty('--dx', `${(tx - x).toFixed(0)}px`);
    this.hand.style.setProperty('--dy', `${(ty - y).toFixed(0)}px`);
  }
  /** Where the hint shows now (tests), or null. */
  get hintAt() {
    return this.hand.hidden ? null : { kind: this.hand.dataset.kind, x: parseFloat(this.hand.style.left), y: parseFloat(this.hand.style.top), box: this.boxOf(this.ring) };
  }

  /** A little ring where her finger touched (every touch in a thing to do answers at once). */
  touch(x: number, y: number) {
    const d = this.ripples[this.rip++ % this.ripples.length];
    d.style.left = `${x.toFixed(0)}px`;
    d.style.top = `${y.toFixed(0)}px`;
    d.hidden = false;
    d.classList.remove('go');
    void d.offsetWidth;
    d.classList.add('go');
  }
  get hintShown() {
    return !this.hand.hidden;
  }

  /** "+1 star" rising from (x, y) column px. */
  star(x: number, y: number) {
    const t = this.toast;
    t.textContent = '+1 ⭐';
    t.style.left = `${x.toFixed(0)}px`;
    t.style.top = `${y.toFixed(0)}px`;
    t.hidden = false;
    t.classList.remove('go');
    void t.offsetWidth;
    t.classList.add('go');
    window.setTimeout(() => (t.hidden = true), 1600);
  }

  makeBubble(): Bubble {
    const el = document.createElement('div');
    el.className = 'pl-town-park-bubble';
    el.hidden = true;
    this.root.appendChild(el);
    return { el, t: 0, text: '', w: 0, h: 0 };
  }

  say(b: Bubble, text: string, secs = 2.6) {
    b.text = text;
    b.t = secs;
    b.el.textContent = text;
    b.el.hidden = false;
    b.w = b.el.offsetWidth;
    b.h = b.el.offsetHeight;
    b.el.classList.remove('in');
    void b.el.offsetWidth;
    b.el.classList.add('in');
  }

  boxOf(el: Element | null): Box | null {
    if (!el || (el as HTMLElement).hidden) return null;
    const b = el.getBoundingClientRect(), c = this.column.getBoundingClientRect();
    return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height };
  }

  /** Every park button showing: name + box (column px). */
  buttons() {
    const out: ({ name: string } & Box)[] = [];
    this.toyBtns.forEach((b) => { const bx = this.boxOf(b); if (bx && b.dataset.toy) out.push({ name: b.dataset.toy, ...bx }); });
    const d = this.boxOf(this.done);
    if (d) out.push({ name: 'done', ...d });
    return out;
  }

  dispose() {
    this.root.remove();
  }
}
