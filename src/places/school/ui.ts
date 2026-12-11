// The school's own screen, inside #game (turned with the game on an upright phone): the question
// card on the right (the classroom and Arianna stay visible on the left), progress dots, the hint
// and the stars at the end. Buttons act on pointerdown (fast for small hands) and never reach the
// joystick. All sizes come from --u so the text is big on a phone.
import './style.css';
import type { Question } from './types';

const STAR = `<svg viewBox="0 0 48 48"><path d="M24 3l6.2 14.1 15.3 1.4-11.6 10.1 3.5 15L24 35.7 10.6 43.6l3.5-15L2.5 18.5l15.3-1.4z" fill="#ffd34d" stroke="#d99a1e" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
const STAR_OFF = `<svg viewBox="0 0 48 48"><path d="M24 3l6.2 14.1 15.3 1.4-11.6 10.1 3.5 15L24 35.7 10.6 43.6l3.5-15L2.5 18.5l15.3-1.4z" fill="#efe6dc" stroke="#d8c9ba" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export class SchoolUi {
  readonly root = document.createElement('div');
  private dots: HTMLDivElement;
  private card: HTMLDivElement;
  private handlers: { choose?: (i: number) => void; next?: () => void; done?: () => void } = {};

  constructor(container: HTMLElement) {
    const r = this.root;
    r.className = 'pl-school';
    r.innerHTML = '<div class="pl-school-dots"></div><div class="pl-school-card" hidden></div>';
    const hud = container.querySelector('.hud');
    container.insertBefore(r, hud);
    this.dots = r.querySelector('.pl-school-dots')!;
    this.card = r.querySelector('.pl-school-card')!;
    this.card.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      if (b.dataset.i !== undefined) this.handlers.choose?.(Number(b.dataset.i));
      else if (b.dataset.act === 'next') this.handlers.next?.();
      else if (b.dataset.act === 'done') this.handlers.done?.();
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
    const longest = Math.max(...q.choices.map((x) => (x.text ?? '').length));
    c.className = 'pl-school-card' + (q.passage ? ' wide' : '') + (longest > 16 ? ' longans' : '') + (q.prompt.length > 48 ? ' longask' : '');
    const story = q.passage ? `<div class="pl-school-story"><b>Read the story</b><p>${esc(q.passage)}</p></div>` : '';
    c.dataset.t = '0';
    c.innerHTML = `${story}
      <div class="pl-school-ask">
        <h2>${esc(q.prompt)}</h2>
        <div class="pl-school-answers">${order.map((ci, k) => `<button data-i="${k}">${esc(q.choices[ci].text ?? '')}</button>`).join('')}</div>
        <div class="pl-school-note" aria-live="polite"></div>
      </div>`;
    this.fit();
  }

  /** Long questions (a story problem, sentences as answers): shrink the text a step or two until the card needs no scrolling. */
  private fit() {
    const c = this.card;
    for (let t = 0; t <= 3; t++) {
      c.dataset.t = String(t);
      if (c.scrollHeight <= c.clientHeight + 1) break;
    }
  }

  private btn(i: number) {
    return this.card.querySelector<HTMLButtonElement>(`[data-i="${i}"]`);
  }

  private note(html: string, cls = '') {
    const n = this.card.querySelector<HTMLDivElement>('.pl-school-note');
    if (!n) return;
    n.className = 'pl-school-note ' + cls;
    n.innerHTML = html;
    this.fit();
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
    this.note(`<span class="pl-school-hint"><b>Not quite!</b> ${esc(hint)}</span>`, 'hint');
  }

  /** The right tap: the button turns green, the others rest, and a Next button shows. */
  right(i: number, why: string, last: boolean) {
    for (const b of this.card.querySelectorAll<HTMLButtonElement>('[data-i]')) {
      b.disabled = true;
      b.classList.toggle('right', b.dataset.i === String(i));
      if (b.dataset.i !== String(i)) b.classList.add('rest');
    }
    this.note(`<span class="pl-school-why"><b>Yes!</b> ${esc(why)}</span><button data-act="next" class="pl-school-go">${last ? 'Finish' : 'Next'}</button>`, 'why');
  }

  showEnd(stars: number, firstTry: number, total: number) {
    const c = this.card;
    c.hidden = false;
    c.className = 'pl-school-card end';
    c.innerHTML = `<div class="pl-school-endbox">
      <h2>Great job!</h2>
      <div class="pl-school-stars">${[1, 2, 3].map((n) => `<span class="${n <= stars ? 'on' : 'off'}" style="--d:${n * 0.25}s">${n <= stars ? STAR : STAR_OFF}</span>`).join('')}</div>
      <p>${firstTry} of ${total} right the first time</p>
      <button data-act="done" class="pl-school-go big">Done</button>
    </div>`;
    this.dots.hidden = true;
  }

  /** Centre of a thing inside the card in screen px (tests tap there with real pointer events). */
  centerOf(selector: string) {
    const el = this.card.querySelector<HTMLElement>(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  text() {
    return {
      prompt: this.card.querySelector('h2')?.textContent ?? '',
      story: this.card.querySelector('.pl-school-story p')?.textContent ?? '',
      buttons: Array.from(this.card.querySelectorAll('[data-i]')).map((b) => b.textContent ?? ''),
      note: this.card.querySelector('.pl-school-note')?.textContent ?? '',
      noteKind: this.card.querySelector('.pl-school-note')?.className.replace('pl-school-note', '').trim() ?? '',
      ending: this.card.classList.contains('end'),
      wide: this.card.classList.contains('wide'),
    };
  }

  dispose() {
    this.root.remove();
  }
}
