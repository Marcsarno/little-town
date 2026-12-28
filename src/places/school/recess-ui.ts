// Recess's own screen bits inside #game (docs/PORTRAIT.md): the clock and "Back to class" in the top
// band, a speech bubble over a person, words that pop ("Wheee!", "GOAL!"), the swing's beat button with
// its closing ring, and an activity's "Again!" / "Done" buttons in the thumb zone. Buttons act on
// pointerdown and never reach the joystick.
import './style.css';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export type RecessButton = 'back' | 'done' | 'again' | 'beat' | 'go' | 'mark';

export class RecessUi {
  readonly root = document.createElement('div');
  private clock: HTMLDivElement;
  private back: HTMLButtonElement;
  private bubble: HTMLDivElement;
  private beat: HTMLButtonElement;
  private ring: HTMLDivElement;
  private acts: HTMLDivElement;
  private go: HTMLButtonElement;
  private hand: HTMLDivElement;
  private goId: string | null = null;
  private marks: HTMLDivElement;
  private bubbleT = 0;
  /** A button was pressed (for a sign, `arg` is its toy's id). */
  onButton: (id: RecessButton, arg?: string) => void = () => {};

  constructor(container: HTMLElement) {
    const r = this.root;
    r.className = 'pl-school-recess';
    r.innerHTML = `
      <div class="pl-school-clock" hidden><i class="emo">⏰</i><b>2:00</b></div>
      <button class="pl-school-back lt-do" data-b="back" hidden><i class="emo">🏫</i><span>To class</span></button>
      <div class="pl-school-bubble" hidden></div>
      <button class="pl-school-beat lt-do" data-b="beat" hidden><div class="ring"></div><i class="emo">🌈</i><span>Tap!</span></button>
      <div class="pl-school-acts" hidden></div>
      <button class="pl-school-toy lt-do" data-b="go" hidden></button>
      <div class="pl-school-hand" hidden><i class="emo">👆</i></div>
      <div class="pl-school-marks"></div>`;
    const hud = container.querySelector('.hud');
    container.insertBefore(r, hud);
    const q = <T extends HTMLElement>(s: string) => r.querySelector(s) as T;
    this.clock = q('.pl-school-clock');
    this.back = q('.pl-school-back');
    this.bubble = q('.pl-school-bubble');
    this.beat = q('.pl-school-beat');
    this.ring = q('.pl-school-beat .ring');
    this.acts = q('.pl-school-acts');
    this.go = q('.pl-school-toy');
    this.hand = q('.pl-school-hand');
    this.marks = q('.pl-school-marks');
    r.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      this.onButton(b.dataset.b as RecessButton, b.dataset.id);
    });
  }

  private busyAt: number | null = null;

  /** The top band during recess: the clock and "Back to class" (null hides both). */
  setTop(secondsLeft: number | null) {
    const on = secondsLeft !== null;
    this.clock.hidden = !on;
    // "To class" ends recess and sits in the action button's place: it waits until 2.5 s after any other button was
    // there, so a finger still tapping at a toy never ends recess by accident
    const busy = !!this.root.querySelector('.pl-school-toy:not([hidden]), .pl-school-beat:not([hidden]), .pl-school-acts:not([hidden])');
    if (!on) this.busyAt = null;
    else if (busy) this.busyAt = secondsLeft;
    this.back.hidden = !on || busy || (this.busyAt !== null && this.busyAt - secondsLeft! < 2.5 && secondsLeft! > 3);
    if (!on) return;
    const s = Math.max(0, Math.ceil(secondsLeft));
    this.clock.querySelector('b')!.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    this.clock.classList.toggle('low', s <= 10);
  }

  /** A speech bubble with its tail at (x, y) column px (kept inside the column). */
  say(text: string, x: number, y: number, seconds = 2.2) {
    const b = this.bubble;
    b.hidden = false;
    b.textContent = text;
    const W = this.root.clientWidth || 390;
    const half = b.offsetWidth / 2;
    b.style.left = Math.max(12 + half, Math.min(W - 12 - half, x)) + 'px';
    b.style.top = Math.max(120, this.topChipsBottom() + 18 + b.offsetHeight, y) + 'px';
    b.classList.remove('in');
    void b.offsetWidth;
    b.classList.add('in');
    this.bubbleT = seconds;
  }

  get saying() {
    return this.bubble.hidden ? null : this.bubble.textContent;
  }

  /** A big word that pops at (x, y) column px and floats away. */
  popWord(text: string, x: number, y: number, kind = '') {
    this.root.querySelectorAll('.pl-school-word').forEach((e) => e.remove());
    const w = document.createElement('div');
    w.className = 'pl-school-word ' + kind;
    w.textContent = text;
    w.style.top = y + 'px';
    this.root.appendChild(w);
    const W = this.root.clientWidth || 390;
    const half = w.offsetWidth / 2;
    // never over the top band's chips: the word's top (it floats up 30% of its height) stays under them
    const hh = w.offsetHeight;
    const minY = this.topChipsBottom() + 10 + hh * 0.8;
    if (y < minY) w.style.top = minY + 'px';
    w.style.left = Math.max(12 + half, Math.min(W - 12 - half, x)) + 'px';
    setTimeout(() => w.remove(), 1400);
  }

  /** Bottom (column px) of the clock and "Back to class" chips (0 when they are hidden). */
  topChipsBottom() {
    const col = this.root.getBoundingClientRect();
    let b = 0;
    for (const el of [this.clock, this.back]) if (!el.hidden) b = Math.max(b, el.getBoundingClientRect().bottom - col.top);
    return b;
  }

  /** The beat button: k = 0..1 how far the ring has closed (1 = now!); null hides it. */
  setBeat(k: number | null, icon = '🌈') {
    this.beat.hidden = k === null;
    if (k === null) return;
    const emo = this.beat.querySelector('.emo') as HTMLElement;
    if (emo.textContent !== icon) emo.textContent = icon;
    this.ring.style.transform = `scale(${(2.0 - 1.0 * k).toFixed(3)})`;
    this.ring.style.opacity = String(0.4 + 0.6 * k);
    this.beat.classList.toggle('now', k > 0.8);
  }

  beatHit(good: boolean) {
    this.beat.classList.remove('hit', 'good');
    void this.beat.offsetWidth;
    this.beat.classList.add('hit');
    if (good) this.beat.classList.add('good');
  }

  /**
   * The big button near a toy (bottom right, like home's action button; the HUD's own one is hidden
   * while a place is open). null hides it.
   */
  setGo(id: string | null, icon = '', label = '') {
    if (id === this.goId) return;
    this.goId = id;
    this.go.hidden = id === null;
    if (!id) return;
    this.go.dataset.id = id;
    this.go.innerHTML = `<i class="emo">${icon}</i><span>${esc(label)}</span>`;
    this.go.classList.remove('bump');
    void this.go.offsetWidth;
    this.go.classList.add('bump');
  }
  get goShown() {
    return this.goId;
  }

  /** A hint hand at (x, y) column px: 'tap' bobs, 'swipe' slides along dir; null hides it. */
  setHand(at: { x: number; y: number } | null, kind: 'tap' | 'swipe' = 'tap', dir = { x: 0, y: -1 }) {
    const h = this.hand;
    h.hidden = !at;
    if (!at) return;
    h.style.left = at.x + 'px';
    h.style.top = at.y + 'px';
    h.dataset.kind = kind;
    h.style.setProperty('--dx', dir.x * 70 + 'px');
    h.style.setProperty('--dy', dir.y * 70 + 'px');
  }
  get handShown() {
    return !this.hand.hidden;
  }

  /**
   * Signs at the edge of the play rect pointing at toys that are off screen (icon + arrow; a tick
   * once played). A tap on one walks her there (56 px buttons; act on pointerdown, never the joystick).
   */
  setMarks(list: { id: string; icon: string; x: number; y: number; ang: number; done: boolean }[]) {
    const have = new Map([...this.marks.children].map((e) => [(e as HTMLElement).dataset.id!, e as HTMLElement]));
    for (const m of list) {
      let e = have.get(m.id);
      if (!e) {
        e = document.createElement('button');
        e.className = 'pl-school-mark';
        e.dataset.b = 'mark';
        e.dataset.id = m.id;
        e.innerHTML = `<b class="arrow"></b><i class="emo">${m.icon}</i><s>✓</s>`;
        this.marks.appendChild(e);
      }
      have.delete(m.id);
      e.style.left = m.x.toFixed(1) + 'px';
      e.style.top = m.y.toFixed(1) + 'px';
      (e.querySelector('.arrow') as HTMLElement).style.transform = `rotate(${m.ang.toFixed(3)}rad) translateX(34px)`;
      e.classList.toggle('done', m.done);
    }
    for (const e of have.values()) e.remove();
  }

  /** The activity's buttons (thumb zone): any of 'again', 'done'. */
  setActs(list: { id: 'again' | 'done'; label: string; icon: string }[]) {
    const key = list.map((b) => b.id + b.label).join('|');
    if (this.acts.dataset.key === key) return;
    this.acts.dataset.key = key;
    this.acts.hidden = list.length === 0;
    // the button map (docs/INTERACTION.md 0): "Again!" is the action button, the way out of the game is "✕ Stop"
    this.acts.innerHTML = list.map((b) => b.id === 'done'
      ? `<button data-b="done" class="done lt-exit" aria-label="Stop"><i class="x">✕</i><span>Stop</span></button>`
      : `<button data-b="${b.id}" class="${b.id} lt-do"><i class="emo">${b.icon}</i><span>${esc(b.label)}</span></button>`).join('');
  }

  update(dt: number) {
    if (this.bubbleT > 0) {
      this.bubbleT -= dt;
      if (this.bubbleT <= 0) this.bubble.hidden = true;
    }
  }

  hideAll() {
    this.setTop(null);
    this.setBeat(null);
    this.setActs([]);
    this.setGo(null);
    this.setHand(null);
    this.setMarks([]);
    this.bubble.hidden = true;
    this.bubbleT = 0;
    this.root.querySelectorAll('.pl-school-word').forEach((e) => e.remove());   // a pop word never outlives recess (the end card follows)
  }

  /** Boxes (column px) of what shows, for the tests. */
  boxes() {
    const col = this.root.getBoundingClientRect();
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    const add = (k: string, el: Element | null) => {
      if (!el || (el as HTMLElement).hidden || (el as HTMLElement).offsetParent === null) return;
      const r = el.getBoundingClientRect();
      out[k] = { x: r.left - col.left, y: r.top - col.top, w: r.width, h: r.height };
    };
    add('back', this.back);
    add('clock', this.clock);
    add('beat', this.beat);
    add('bubble', this.bubble);
    add('go', this.go);
    add('hand', this.hand);
    for (const m of this.marks.children) add('mark_' + (m as HTMLElement).dataset.id, m);
    for (const b of this.acts.querySelectorAll('button')) add((b as HTMLElement).dataset.b!, b);
    return out;
  }

  dispose() {
    this.root.remove();
  }
}
