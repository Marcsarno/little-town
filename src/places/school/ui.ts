// The school's own screen, inside #game (the portrait column, docs/PORTRAIT.md): the question card
// (story, question, a note with the hint) at the top of the play rect, the classroom and Arianna in
// the 3D view below it, the answer buttons just above the thumb zone's two slots (docs/INTERACTION.md 0: "Next" in the
// action slot bottom right, "✕ Leave" bottom left, from the first frame), progress dots in the top band. Buttons act
// on pointerdown (fast for small hands) and never reach the joystick. Sizes come from --u.
import './style.css';
import type { Question } from './types';

const STAR = `<svg viewBox="0 0 48 48"><path d="M24 3l6.2 14.1 15.3 1.4-11.6 10.1 3.5 15L24 35.7 10.6 43.6l3.5-15L2.5 18.5l15.3-1.4z" fill="#ffd34d" stroke="#d99a1e" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
const STAR_OFF = `<svg viewBox="0 0 48 48"><path d="M24 3l6.2 14.1 15.3 1.4-11.6 10.1 3.5 15L24 35.7 10.6 43.6l3.5-15L2.5 18.5l15.3-1.4z" fill="#efe6dc" stroke="#d8c9ba" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export class SchoolUi {
  readonly root = document.createElement('div');
  private dots: HTMLDivElement;
  private card: HTMLDivElement;
  private note: HTMLDivElement;
  private panel: HTMLDivElement;
  /** The lowest y the note may reach (the top of the thumb zone: nothing she reads goes under her thumb). */
  noteLimit: () => number = () => Infinity;
  private handlers: { choose?: (i: number) => void; next?: () => void; done?: () => void; leave?: () => void } = {};
  private nextBtn: HTMLButtonElement;
  readonly exitBtn: HTMLButtonElement;

  constructor(container: HTMLElement) {
    const r = this.root;
    r.className = 'pl-school';
    r.innerHTML = '<div class="pl-school-dots"></div><div class="pl-school-card" hidden></div><div class="pl-school-note" aria-live="polite" hidden></div><div class="pl-school-panel" hidden></div>'
      + '<button class="pl-school-next lt-do" data-act="next" hidden></button><button class="pl-school-exit lt-exit" data-act="leave" aria-label="Leave"><i class="x">✕</i><span>Leave</span></button>';
    const hud = container.querySelector('.hud');
    container.insertBefore(r, hud);
    this.dots = r.querySelector('.pl-school-dots')!;
    this.card = r.querySelector('.pl-school-card')!;
    this.note = r.querySelector('.pl-school-note')!;
    this.panel = r.querySelector('.pl-school-panel')!;
    this.nextBtn = r.querySelector('.pl-school-next')!;
    this.exitBtn = r.querySelector('.pl-school-exit')!;
    r.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      if (b.dataset.i !== undefined) this.handlers.choose?.(Number(b.dataset.i));
      else if (b.dataset.act === 'next') this.handlers.next?.();
      else if (b.dataset.act === 'done') this.handlers.done?.();
      else if (b.dataset.act === 'leave') this.handlers.leave?.();
    });
  }

  on<K extends keyof SchoolUi['handlers']>(k: K, f: NonNullable<SchoolUi['handlers'][K]>) {
    this.handlers[k] = f;
  }

  setProgress(done: number, total: number) {
    this.dots.innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < done ? 'on' : i === done ? 'now' : ''}"></i>`).join('');
    this.dots.hidden = false;
  }

  /** Show a question; `order[k]` is the index in q.choices of the k-th button. */
  showQuestion(q: Question, order: number[]) {
    const c = this.card;
    c.hidden = false;
    c.className = 'pl-school-card' + (q.passage ? ' story' : '');
    const story = q.passage ? `<div class="pl-school-story"><p>${esc(q.passage)}</p></div>` : '';
    c.innerHTML = `${story}<h2>${esc(q.prompt)}</h2>`;
    this.hideNote();
    const n = order.length;
    this.panel.hidden = false;
    this.nextBtn.hidden = true;
    // two columns for short answers; a long one (a whole sentence) gets the full width, one per row
    const long = order.some((ci) => (q.choices[ci].text ?? '').length > 18);
    this.panel.className = 'pl-school-panel grid' + (long ? ' long' : n % 2 ? ' odd' : '');
    this.panel.innerHTML = order.map((ci, k) => `<button data-i="${k}">${esc(q.choices[ci].text ?? '')}</button>`).join('');
    this.fit();
  }

  /** Never cut off: if the buttons need more than the thumb zone, tighten them a step (text stays >= 18 px). */
  private fit() {
    const p = this.panel;
    for (let t = 0; t <= 2; t++) {
      p.dataset.t = String(t);
      if (p.scrollHeight <= p.clientHeight + 1) break;
    }
  }

  /** Bottom of the question card in px from the top of the column (the 3D view starts below it). */
  cardBottom(): number {
    if (this.card.hidden) return 0;
    return this.card.offsetTop + this.card.offsetHeight;
  }

  /** The top of what stands over the classroom's floor: the hint, else the first answer (Infinity: nothing). */
  answersTop(): number {
    const first = this.panel.hidden ? null : this.panel.querySelector('button') as HTMLElement | null;
    let y = first ? this.panel.offsetTop + first.offsetTop : Infinity;
    if (!this.note.hidden && this.note.offsetTop > this.cardBottom() + 60) y = Math.min(y, this.note.offsetTop);
    return y;
  }

  private btn(i: number) {
    return this.panel.querySelector<HTMLButtonElement>(`[data-i="${i}"]`);
  }

  private hideNote() {
    this.note.hidden = true;
    this.note.className = 'pl-school-note';
    this.note.innerHTML = '';
  }

  private say(html: string, cls: string) {
    const n = this.note;
    n.hidden = false;
    n.className = 'pl-school-note ' + cls;
    n.innerHTML = html;
    // the note sits just above the answer buttons (over the classroom floor), never over the board she reads
    const first = this.panel.firstElementChild as HTMLElement | null;
    const below = this.cardBottom() + 8;
    const above = first && !this.panel.hidden ? this.panel.offsetTop + first.offsetTop - n.offsetHeight - 12 : below;
    n.style.top = Math.max(below, Math.min(above, this.noteLimit() - n.offsetHeight - 4)) + 'px';
  }

  /** A wrong tap: the button shakes and goes quiet, a gentle hint appears. Nothing is lost. */
  wrong(i: number, hint: string) {
    const b = this.btn(i);
    if (b) {
      b.classList.remove('shake');
      void b.offsetWidth;
      b.classList.add('shake', 'wrong');
      b.disabled = true;
    }
    this.say(`<b>Not quite!</b> ${esc(hint)}`, 'tip');
  }

  /** After a few quiet seconds: the hint, without marking anything wrong. */
  nudge(hint: string) {
    if (this.note.classList.contains('tip') || this.note.classList.contains('why')) return;
    this.say(`<b>Need a clue?</b> ${esc(hint)}`, 'tip');
  }

  /** The right tap: the right answer stays in green, the others go, and a Next button shows. */
  right(i: number, why: string, last: boolean) {
    for (const b of this.panel.querySelectorAll<HTMLButtonElement>('[data-i]')) {
      b.disabled = true;
      if (b.dataset.i === String(i)) b.classList.add('right');
      else b.remove();
    }
    this.panel.classList.remove('grid', 'odd', 'long');
    // "Next" is the big button in the action slot (the same place as everywhere)
    this.nextBtn.innerHTML = `<i class="emo">${last ? '🏁' : '➡️'}</i><span>${last ? 'Finish' : 'Next'}</span>`;
    this.nextBtn.hidden = false;
    this.say(`<b>Yes!</b> ${esc(why)}`, 'why');
    this.fit();
  }

  /** Hide the lesson's card, note, panel and dots (recess). */
  hideLesson() {
    this.card.hidden = true;
    this.hideNote();
    this.panel.hidden = true;
    this.nextBtn.hidden = true;
    this.dots.hidden = true;
  }

  showEnd(stars: number, firstTry: number, total: number, recess = '') {
    const c = this.card;
    c.hidden = false;
    c.className = 'pl-school-card end';
    c.innerHTML = `<h2>Great job!</h2>
      <div class="pl-school-stars">${[1, 2, 3].map((n) => `<span class="${n <= stars ? 'on' : 'off'}" style="--d:${n * 0.25}s">${n <= stars ? STAR : STAR_OFF}</span>`).join('')}</div>
      <p>${firstTry >= total / 2 ? `${firstTry} of ${total} right the first time!` : `You did all ${total} questions!`}</p>${recess ? `<p class="recess">${esc(recess)}</p>` : ''}`;
    this.hideNote();
    // the end: no other button; the one way out ("✕ Leave", bottom left) calls her
    this.panel.hidden = true;
    this.panel.innerHTML = '';
    this.nextBtn.hidden = true;
    this.exitBtn.classList.add('call');
    this.exitBtn.dataset.act = 'done';   // at the end the way out banks the stars (the same as leaving)
    this.dots.hidden = true;
  }

  /** Centre of a thing inside the card in screen px (tests tap there with real pointer events). */
  centerOf(selector: string) {
    const el = this.panel.querySelector<HTMLElement>(selector) ?? this.card.querySelector<HTMLElement>(selector) ?? this.root.querySelector<HTMLElement>(`${selector}:not([hidden])`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** The box of a thing inside the card or panel in screen px, or null. */
  rectOf(selector: string) {
    const el = this.panel.querySelector<HTMLElement>(selector) ?? this.card.querySelector<HTMLElement>(selector) ?? this.root.querySelector<HTMLElement>(`${selector}:not([hidden])`);
    return el ? el.getBoundingClientRect() : null;
  }

  text() {
    return {
      prompt: this.card.querySelector('h2')?.textContent ?? '',
      story: this.card.querySelector('.pl-school-story p')?.textContent ?? '',
      buttons: Array.from(this.panel.querySelectorAll('[data-i]')).map((b) => b.textContent ?? ''),
      note: this.note.textContent ?? '',
      // the class is 'tip' (a global `.hint` class elsewhere stretched the note over the whole screen); tests say 'hint'
      noteKind: this.note.hidden ? '' : this.note.className.replace('pl-school-note', '').trim().replace('tip', 'hint'),
      ending: this.card.classList.contains('end'),
      wide: this.card.classList.contains('story'),
    };
  }

  dispose() {
    this.root.remove();
  }
}
