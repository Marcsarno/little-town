// The DOM layer over the 3D view: title screen, counters, the one context button, Gumdrop's note,
// the fade curtain and the optional frame-rate readout. Big, round and nearly wordless.
// Laid out for the portrait column (docs/PORTRAIT.md 2): pills and the jobs button in the top band,
// the context button (and an activity's back button) in the thumb zone, the jobs card as a sheet.
// When two things can be done at one spot (Gumdrop is in the toy box, or it is bedtime by the bed)
// there are two buttons: the station's bottom right, the other one stacked above it.
import './style.css';

const ICON = {
  star: '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#ffd34d" stroke="#e8a317" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  squishy: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="14" rx="9.5" ry="7.5" fill="#ffb3d1" stroke="#e57aa6" stroke-width="1.4"/><circle cx="9" cy="13" r="1.3" fill="#3a2630"/><circle cx="15" cy="13" r="1.3" fill="#3a2630"/><ellipse cx="6.8" cy="15.6" rx="1.6" ry="1" fill="#ff8fa3"/><ellipse cx="17.2" cy="15.6" rx="1.6" ry="1" fill="#ff8fa3"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><g stroke="#f2a93b" stroke-width="2" stroke-linecap="round"><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1"/></g><circle cx="12" cy="12" r="5.2" fill="#ffd34d" stroke="#f2a93b" stroke-width="1.4"/></svg>',
  elf: '<svg viewBox="0 0 24 24"><path d="M6 11 L13 1.5 L18 11z" fill="#e03a4c"/><circle cx="13" cy="2" r="1.6" fill="#fff"/><circle cx="12" cy="15" r="6" fill="#f6d2b8"/><rect x="5.5" y="9.6" width="13" height="2.6" rx="1.3" fill="#fff"/><circle cx="10" cy="15" r="1" fill="#3a2630"/><circle cx="14" cy="15" r="1" fill="#3a2630"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M15.5 3.2a8.8 8.8 0 1 0 5.3 13.6A7.2 7.2 0 0 1 15.5 3.2z" fill="#ffe28a" stroke="#e8b84a" stroke-width="1.4"/></svg>',
};

export type ActionId = 'found' | 'goodnight';

/** What the context button shows: an svg or an emoji picture, a short verb, an optional colour class. */
export interface ActionLook { icon: string; label: string; kind?: string }

const ACTIONS: Record<ActionId, ActionLook> = {
  found: { icon: ICON.elf, label: 'Found him!' },
  goodnight: { icon: ICON.moon, label: 'Good night', kind: 'night' },
};

/** One of today's little jobs on the card. */
export interface JobView { id: string; icon: string; label: string; done: boolean }

export type HandKind = 'tap' | 'rub' | 'hold' | 'swipe';

const pic = (icon: string) => (icon.startsWith('<') ? icon : `<i class="emo">${icon}</i>`);

export class Hud {
  private root: HTMLDivElement;
  private counts: Record<'stars' | 'squishies' | 'day', HTMLSpanElement>;
  private action: HTMLButtonElement;
  private actionId: string | null = null;
  /** The station's button when another action shares the spot (bottom right; the other goes above). */
  private station2: HTMLButtonElement;
  private station2Key = '';
  private actionKey = '';
  private note: HTMLDivElement;
  private noteTimer = 0;
  private curtain: HTMLDivElement;
  private title: HTMLDivElement;
  private play: HTMLButtonElement;
  private fpsEl: HTMLDivElement | null = null;
  private handlers = new Map<string, () => void>();
  private back: HTMLButtonElement;
  private jobsBtn: HTMLButtonElement;
  private card: HTMLDivElement;
  private handEl: HTMLDivElement;
  private task: HTMLDivElement;
  private jobsList: JobView[] = [];
  private jobsKey = '';

  constructor(container: HTMLElement) {
    const root = (this.root = document.createElement('div'));
    root.className = 'hud';
    root.innerHTML = `
      <div class="counters">
        <div class="pill" data-c="stars">${ICON.star}<span>0</span></div>
        <div class="pill" data-c="squishies">${ICON.squishy}<span>0</span></div>
        <div class="pill day" data-c="day">${ICON.sun}<span>1</span></div>
      </div>
      <button class="jobs-btn" data-id="jobs" hidden><i class="emo">📋</i><span>0/3</span></button>
      <div class="card" hidden><b>Today's little jobs</b><ul></ul></div>
      <div class="task" hidden></div>
      <div class="hand" hidden><i class="emo">👆</i></div>
      <button class="back" data-id="back" hidden><i class="emo">↩️</i><span>Back</span></button>
      <button class="action" data-id="" hidden></button>
      <button class="action station2" data-id="station" hidden></button>
      <div class="note" hidden><div class="note-title">${ICON.elf}<b>Gumdrop's note</b></div><p></p></div>
      <div class="curtain"></div>
      <div class="title">
        <h1><span>Little</span><span>Town</span><small>starring Arianna</small></h1>
        <button class="play" data-id="play" disabled><span>Play</span></button>
      </div>`;
    container.appendChild(root);
    const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
    this.counts = {
      stars: q<HTMLSpanElement>('[data-c="stars"] span'),
      squishies: q<HTMLSpanElement>('[data-c="squishies"] span'),
      day: q<HTMLSpanElement>('[data-c="day"] span'),
    };
    this.action = q('.action:not(.station2)');
    this.station2 = q('.station2');
    this.note = q('.note');
    this.curtain = q('.curtain');
    this.title = q('.title');
    this.play = q('.play');
    this.back = q('.back');
    this.jobsBtn = q('.jobs-btn');
    this.card = q('.card');
    this.handEl = q('.hand');
    this.task = q('.task');
    this.card.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.card.hidden = true;
    });
    for (const b of [this.action, this.station2, this.play, this.back, this.jobsBtn]) {
      // act the moment the finger lands (fast for small hands); keep the touch away from the joystick
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.press(b.dataset.id ?? '');
      });
    }
  }

  /** Register what a button id does. */
  on(id: string, f: () => void) {
    this.handlers.set(id, f);
  }

  /** Press a button by id if it is showing (also used by the test hooks). */
  press(id: string) {
    const visible = id === 'play' ? !this.title.hidden && !this.play.disabled
      : id === 'back' ? !this.back.hidden
      : id === 'jobs' ? !this.jobsBtn.hidden
      : id === this.actionId || (id === 'station' && !this.station2.hidden);
    if (id === 'jobs' && visible) {
      this.card.hidden = !this.card.hidden;
      return true;
    }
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

  /** Show the context button (or hide it with null, which hides a second button too). Station buttons pass their own look. */
  setAction(id: string | null, look?: ActionLook) {
    if (id === null) this.setStation2(null);
    const key = id === null ? '' : `${id}|${look?.label ?? ''}|${look?.kind ?? ''}`;
    if (key === this.actionKey) return;
    this.actionKey = key;
    this.actionId = id;
    this.action.hidden = id === null;
    if (id) {
      const l = look ?? ACTIONS[id as ActionId];
      this.action.dataset.id = id;
      this.action.dataset.kind = l.kind ?? '';
      this.action.innerHTML = `${pic(l.icon)}<span>${l.label}</span>`;
      this.bump(this.action);
    }
  }

  /**
   * A station's button next to another action at the same spot: the station bottom right, the
   * other action (setAction) stacked above it. null: back to one button.
   */
  setStation2(look: ActionLook | null) {
    const key = look ? `${look.label}|${look.kind ?? ''}` : '';
    if (key === this.station2Key) return;
    this.station2Key = key;
    this.station2.hidden = !look;
    this.root.classList.toggle('two', !!look);
    if (look) {
      this.station2.dataset.kind = look.kind ?? '';
      this.station2.innerHTML = `${pic(look.icon)}<span>${look.label}</span>`;
      this.bump(this.station2);
    }
  }

  /** The big friendly "back" button of an activity. */
  showBack(on: boolean) {
    this.back.hidden = !on;
  }

  /** The activity's name at the top while it runs (null hides it). */
  setTask(text: string | null, icon = '') {
    this.task.hidden = text === null;
    if (text !== null) this.task.innerHTML = `${icon ? pic(icon) : ''}<span>${text}</span>`;
  }

  /** Today's little jobs: the small card button (top) and the card it opens. */
  setJobs(list: JobView[], outing: JobView | null = null) {
    const key = JSON.stringify([list, outing]);
    if (key === this.jobsKey) return;
    this.jobsKey = key;
    const more = list.filter((j) => j.done).length > this.jobsList.filter((j) => j.done).length;
    this.jobsList = list;
    this.jobsBtn.hidden = list.length === 0;
    const done = list.filter((j) => j.done).length;
    this.jobsBtn.querySelector('span')!.textContent = `${done}/${list.length}`;
    this.jobsBtn.classList.toggle('all', done === list.length && list.length > 0);
    this.card.querySelector('ul')!.innerHTML = list
      .map((j) => `<li class="${j.done ? 'done' : ''}" data-job="${j.id}">${pic(j.icon)}<span>${j.label}</span><em>${j.done ? '✔' : ''}</em></li>`)
      .join('') + (outing
      ? `<li class="outing ${outing.done ? 'done' : ''}" data-job="${outing.id}">${pic(outing.icon)}<span>${outing.label}</span><em>${outing.done ? '✔' : ''}</em></li>`
      : '');
    if (more) this.bump(this.jobsBtn);
  }

  get jobsCardOpen() {
    return !this.card.hidden;
  }

  showJobsCard(on: boolean) {
    this.card.hidden = !on;
  }

  /** Hide the counters and the jobs button (close-ups) or show them again. */
  setCalm(on: boolean) {
    this.root.classList.toggle('calm', on);
    if (on) this.card.hidden = true;
  }

  /** The hand that shows a gesture at game px (null hides it). */
  hand(at: { x: number; y: number } | null, kind: HandKind = 'tap', dir: { x: number; y: number } = { x: 0, y: -1 }) {
    const h = this.handEl;
    h.hidden = !at;
    if (!at) return;
    h.dataset.kind = kind;
    h.style.left = at.x + 'px';
    h.style.top = at.y + 'px';
    h.style.setProperty('--dx', dir.x * 70 + 'px');
    h.style.setProperty('--dy', dir.y * 70 + 'px');
  }

  /** On-screen boxes (column px) of the HUD parts that are showing, for layout checks. */
  boxes() {
    const root = this.root.getBoundingClientRect();
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    const parts: [string, HTMLElement][] = [
      ['counters', this.root.querySelector('.counters') as HTMLElement], ['jobs', this.jobsBtn], ['action', this.action], ['station2', this.station2],
      ['back', this.back], ['card', this.card], ['note', this.note], ['task', this.task], ['play', this.play], ['title', this.title.querySelector('h1') as HTMLElement],
    ];
    for (const [k, el] of parts) {
      if (!el || el.offsetParent === null) continue;
      if (getComputedStyle(el).display === 'none') continue;
      if (this.root.classList.contains('calm') && (k === 'counters' || k === 'jobs' || k === 'note')) continue;   // faded out
      const r = el.getBoundingClientRect();
      out[k] = { x: r.left - root.left, y: r.top - root.top, w: r.width, h: r.height };
    }
    return out;
  }

  get handShown() {
    return !this.handEl.hidden;
  }

  /** A star flies from game px (x, y) to the star counter. */
  flyStar(x: number, y: number, delay = 0) {
    const s = document.createElement('div');
    s.className = 'fly-star';
    s.innerHTML = ICON.star;
    // the counter's place in column px
    const pill = this.counts.stars.parentElement!;
    const tx = pill.offsetLeft + pill.parentElement!.offsetLeft + pill.offsetHeight / 2;
    const ty = pill.offsetTop + pill.parentElement!.offsetTop + pill.offsetHeight / 2;
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    s.style.setProperty('--tx', tx - x + 'px');
    s.style.setProperty('--ty', ty - y + 'px');
    s.style.animationDelay = delay + 's';
    this.root.appendChild(s);
    setTimeout(() => s.remove(), (1.1 + delay) * 1000);
  }

  get currentAction() {
    return this.actionId;
  }
  /** 'station' while the second (station) button shows, else null. */
  get secondAction() {
    return this.station2.hidden ? null : 'station';
  }
  get currentLabel() {
    return this.action.querySelector('span')?.textContent ?? '';
  }
  get currentKind() {
    return this.action.dataset.kind ?? '';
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
