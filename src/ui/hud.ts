// The DOM layer over the 3D view: title screen, counters, the one context button, Gumdrop's note,
// the fade curtain and the optional frame-rate readout. Big, round and nearly wordless.
import './style.css';

const ICON = {
  star: '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#ffd34d" stroke="#e8a317" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  squishy: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="14" rx="9.5" ry="7.5" fill="#ffb3d1" stroke="#e57aa6" stroke-width="1.4"/><circle cx="9" cy="13" r="1.3" fill="#3a2630"/><circle cx="15" cy="13" r="1.3" fill="#3a2630"/><ellipse cx="6.8" cy="15.6" rx="1.6" ry="1" fill="#ff8fa3"/><ellipse cx="17.2" cy="15.6" rx="1.6" ry="1" fill="#ff8fa3"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><g stroke="#f2a93b" stroke-width="2" stroke-linecap="round"><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1"/></g><circle cx="12" cy="12" r="5.2" fill="#ffd34d" stroke="#f2a93b" stroke-width="1.4"/></svg>',
  elf: '<svg viewBox="0 0 24 24"><path d="M6 11 L13 1.5 L18 11z" fill="#e03a4c"/><circle cx="13" cy="2" r="1.6" fill="#fff"/><circle cx="12" cy="15" r="6" fill="#f6d2b8"/><rect x="5.5" y="9.6" width="13" height="2.6" rx="1.3" fill="#fff"/><circle cx="10" cy="15" r="1" fill="#3a2630"/><circle cx="14" cy="15" r="1" fill="#3a2630"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M15.5 3.2a8.8 8.8 0 1 0 5.3 13.6A7.2 7.2 0 0 1 15.5 3.2z" fill="#ffe28a" stroke="#e8b84a" stroke-width="1.4"/></svg>',
};

export type ActionId = 'found' | 'goodnight';

const ACTIONS: Record<ActionId, { icon: string; label: string }> = {
  found: { icon: ICON.elf, label: 'Found him!' },
  goodnight: { icon: ICON.moon, label: 'Good night' },
};

export class Hud {
  private root: HTMLDivElement;
  private counts: Record<'stars' | 'squishies' | 'day', HTMLSpanElement>;
  private action: HTMLButtonElement;
  private actionId: ActionId | null = null;
  private note: HTMLDivElement;
  private noteTimer = 0;
  private curtain: HTMLDivElement;
  private title: HTMLDivElement;
  private play: HTMLButtonElement;
  private fpsEl: HTMLDivElement | null = null;
  private handlers = new Map<string, () => void>();

  constructor(container: HTMLElement) {
    const root = (this.root = document.createElement('div'));
    root.className = 'hud';
    root.innerHTML = `
      <div class="counters">
        <div class="pill" data-c="stars">${ICON.star}<span>0</span></div>
        <div class="pill" data-c="squishies">${ICON.squishy}<span>0</span></div>
        <div class="pill day" data-c="day">${ICON.sun}<span>1</span></div>
      </div>
      <button class="action" data-id="" hidden></button>
      <div class="note" hidden><div class="note-title">${ICON.elf}<b>Gumdrop's note</b></div><p></p></div>
      <div class="curtain"></div>
      <div class="title">
        <h1>Little Town<small>starring Arianna</small></h1>
        <button class="play" data-id="play" disabled><span>Play</span></button>
      </div>`;
    container.appendChild(root);
    const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
    this.counts = {
      stars: q<HTMLSpanElement>('[data-c="stars"] span'),
      squishies: q<HTMLSpanElement>('[data-c="squishies"] span'),
      day: q<HTMLSpanElement>('[data-c="day"] span'),
    };
    this.action = q('.action');
    this.note = q('.note');
    this.curtain = q('.curtain');
    this.title = q('.title');
    this.play = q('.play');
    for (const b of [this.action, this.play]) {
      // act the moment the finger lands (fast for small hands); keep the touch away from the joystick
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.press(b.dataset.id ?? '');
      });
    }
  }

  /** Register what a button id does. */
  on(id: 'play' | ActionId, f: () => void) {
    this.handlers.set(id, f);
  }

  /** Press a button by id if it is showing (also used by the test hooks). */
  press(id: string) {
    const visible = id === 'play' ? !this.title.hidden && !this.play.disabled : id === this.actionId;
    const f = this.handlers.get(id);
    if (!visible || !f) return false;
    f();
    return true;
  }

  ready() {
    this.play.disabled = false;
  }

  hideTitle() {
    this.title.hidden = true;
  }

  get titleOpen() {
    return !this.title.hidden;
  }

  setCounts(c: { stars: number; squishies: number; day: number }) {
    for (const k of ['stars', 'squishies', 'day'] as const) {
      const el = this.counts[k];
      const v = String(c[k]);
      if (el.textContent !== v) {
        const grew = Number(v) > Number(el.textContent);
        el.textContent = v;
        if (grew) this.bump(el.parentElement!);
      }
    }
  }

  private bump(el: HTMLElement) {
    el.classList.remove('bump');
    void el.offsetWidth;   // restart the CSS animation
    el.classList.add('bump');
  }

  /** Show the context button (or hide it with null). */
  setAction(id: ActionId | null) {
    if (id === this.actionId) return;
    this.actionId = id;
    this.action.hidden = id === null;
    if (id) {
      this.action.dataset.id = id;
      this.action.innerHTML = `${ACTIONS[id].icon}<span>${ACTIONS[id].label}</span>`;
      this.bump(this.action);
    }
  }

  get currentAction() {
    return this.actionId;
  }

  showNote(text: string, seconds = 6) {
    this.note.querySelector('p')!.textContent = text;
    this.note.hidden = false;
    this.noteTimer = seconds;
  }

  get noteText() {
    return this.note.hidden ? null : this.note.querySelector('p')!.textContent;
  }

  setFade(k: number) {
    this.curtain.style.opacity = String(k);
    this.curtain.style.pointerEvents = k > 0.05 ? 'auto' : 'none';
  }

  update(dt: number) {
    if (this.noteTimer > 0) {
      this.noteTimer -= dt;
      if (this.noteTimer <= 0) this.note.hidden = true;
    }
  }

  showFps(text: string) {
    if (!this.fpsEl) {
      this.fpsEl = document.createElement('div');
      this.fpsEl.className = 'fps';
      this.root.appendChild(this.fpsEl);
    }
    this.fpsEl.textContent = text;
  }
}
