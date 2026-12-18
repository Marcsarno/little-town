// The DOM layer over the 3D view: title screen, counters, the one context button, Gumdrop's note,
// the fade curtain and the optional frame-rate readout. Big, round and nearly wordless.
// Laid out for the portrait column (docs/PORTRAIT.md 2): pills and the jobs button in the top band,
// the ONE action button (and an activity's back button) in the thumb zone, the jobs card as a sheet.
// The action button (docs/INTERACTION.md) never moves and never doubles: the home picks one thing for it
// (src/game/action.ts). It acts on a clean tap (finger down and up on it, without sliding); a finger that
// lands on it and slides becomes the joystick, and a label that has just changed ignores a finger that lands
// in its first moments (it walks instead), so walking past things never starts them by accident.
import './style.css';
import { resetSave, save, writeSave } from '../core/save';

const ICON = {
  star: '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#ffd34d" stroke="#e8a317" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  squishy: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="14" rx="9.5" ry="7.5" fill="#ffb3d1" stroke="#e57aa6" stroke-width="1.4"/><circle cx="9" cy="13" r="1.3" fill="#3a2630"/><circle cx="15" cy="13" r="1.3" fill="#3a2630"/><ellipse cx="6.8" cy="15.6" rx="1.6" ry="1" fill="#ff8fa3"/><ellipse cx="17.2" cy="15.6" rx="1.6" ry="1" fill="#ff8fa3"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><g stroke="#f2a93b" stroke-width="2" stroke-linecap="round"><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1"/></g><circle cx="12" cy="12" r="5.2" fill="#ffd34d" stroke="#f2a93b" stroke-width="1.4"/></svg>',
  elf: '<svg viewBox="0 0 24 24"><path d="M6 11 L13 1.5 L18 11z" fill="#e03a4c"/><circle cx="13" cy="2" r="1.6" fill="#fff"/><circle cx="12" cy="15" r="6" fill="#f6d2b8"/><rect x="5.5" y="9.6" width="13" height="2.6" rx="1.3" fill="#fff"/><circle cx="10" cy="15" r="1" fill="#3a2630"/><circle cx="14" cy="15" r="1" fill="#3a2630"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M15.5 3.2a8.8 8.8 0 1 0 5.3 13.6A7.2 7.2 0 0 1 15.5 3.2z" fill="#ffe28a" stroke="#e8b84a" stroke-width="1.4"/></svg>',
};

export type ActionId = 'found' | 'goodnight';

/**
 * What the context button shows: an svg or an emoji picture, a short verb, an optional kind ('done': done for now,
 * grey with a clock; `pie` 0..1 is how far the wait has run).
 */
export interface ActionLook { icon: string; label: string; kind?: string; pie?: number }

export const ACTIONS: Record<ActionId, ActionLook> = {
  found: { icon: ICON.elf, label: 'Found him!' },
  goodnight: { icon: ICON.moon, label: 'Good night', kind: 'night' },
};

/** One of today's little jobs on the card. */
export interface JobView { id: string; icon: string; label: string; done: boolean }

/** A quest on the card: a finished one can be played again, the one she is on can be started over. */
export interface QuestView { id: string; icon: string; title: string; state: 'done' | 'active' }

/** How long (s) the grown-up holds "Start over" before the whole game is wiped. */
export const RESET_HOLD = 2;

export type HandKind = 'tap' | 'rub' | 'hold' | 'swipe';

/**
 * A finger landing on a label younger than this (game s) walks instead (the label changed under her thumb). The
 * owner (Dec 19): "you can get easily locked into a task by accident"; 0.2 s let a walking thumb start a chore.
 */
export const ARM_S = 0.4;
/** A finger that slides this far (column px) on the action button becomes the joystick. */
const SLIDE_PX = 14;

const pic = (icon: string) => (icon.startsWith('<') ? icon : `<i class="emo">${icon}</i>`);

export class Hud {
  private root: HTMLDivElement;
  private counts: Record<'stars' | 'squishies' | 'day', HTMLSpanElement>;
  private action: HTMLButtonElement;
  private actionId: string | null = null;
  private actionKey = '';
  /** Game seconds since the action button's thing last changed (a finger landing before ARM_S walks instead). */
  private armT = 0;
  /** A finger on the action button: where it landed (column px), the thing it landed on, and whether it is a task step's. */
  private held: { id: number; x: number; y: number; key: string; step?: boolean; hold?: boolean } | null = null;
  /**
   * A task step that is held on the big button (rub, hold, wipe): told true when the finger lands, false when it
   * lifts (the station runner's finger does the motion meanwhile).
   */
  onHold: ((on: boolean) => void) | null = null;
  /** A quest button on the card was pressed (the home scene restarts the quest). */
  onQuest: ((id: string, what: 'again' | 'restart') => void) | null = null;
  /** Called just before the jobs card opens (the home scene fills in the quests). */
  beforeCard: (() => void) | null = null;
  private questKey = '';
  /** The title's Start over card: the hold under way (real seconds), for the ring and the tests. */
  private resetHold: { t0: number; raf: number } | null = null;
  /** Set when the save was wiped (the page reloads). */
  wiped = false;
  /**
   * Is she standing still (or nearly)? The scene sets it; a finger that lands on the action button while she walks
   * becomes the joystick, and a release while she walks does nothing (a walking thumb never starts anything).
   */
  still: (() => boolean) | null = null;
  /** Hand a finger to the joystick (main.ts wires it to Input.adopt). */
  toStick: ((pointerId: number, x: number, y: number) => void) | null = null;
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
      <div class="card" hidden><b>Today's little jobs</b><ul></ul><div class="quests" hidden><b>Quests</b><div class="qgrid"></div></div></div>
      <div class="task" hidden></div>
      <div class="say" hidden></div>
      <div class="hand" hidden><i class="emo">👆</i></div>
      <button class="back lt-exit" data-id="back" hidden><i class="x">✕</i><span>Stop</span></button>
      <button class="action lt-do" data-id="" hidden></button>
      <div class="note" hidden><div class="note-title">${ICON.elf}<b>Gumdrop's note</b></div><p></p></div>
      <div class="curtain"></div>
      <div class="title">
        <h1><span>Little</span><span>Town</span><small>starring Arianna</small></h1>
        <button class="play" data-id="play" disabled><span>Play</span></button>
        <button class="title-reset" data-id="reset"><i class="emo">↺</i><span>Start over</span></button>
        <div class="reset-card" hidden>
          <p>Start a new game?<br><small>Everything goes back to day 1.</small></p>
          <button class="keep"><span>Keep playing</span></button>
          <button class="wipe"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18"/><circle class="fill" cx="22" cy="22" r="18"/></svg><span>Start over</span><small>hold</small></button>
          <button class="lesson"><i class="emo">🐶</i><span>Show Baxter's lesson again</span></button>
        </div>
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
    this.back = q('.back');
    this.jobsBtn = q('.jobs-btn');
    this.card = q('.card');
    this.handEl = q('.hand');
    this.task = q('.task');
    this.card.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      // a quest's "Play again" / "Start this quest over"; anywhere else closes the card
      const q = (e.target as HTMLElement).closest('[data-quest]') as HTMLElement | null;
      this.card.hidden = true;
      if (q) this.onQuest?.(q.dataset.quest!, q.dataset.what === 'restart' ? 'restart' : 'again');
    });
    this.wireReset();
    this.wireAction(container);
    for (const b of [this.play, this.back, this.jobsBtn]) {
      // act the moment the finger lands (fast for small hands); keep the touch away from the joystick
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.press(b.dataset.id ?? '');
      });
    }
  }

  /**
   * The action button: a clean tap acts (on lifting the finger); sliding off it, or landing on a label that
   * has only just appeared, hands the finger to the joystick.
   */
  private wireAction(container: HTMLElement) {
    const b = this.action;
    const at = (e: PointerEvent) => {
      const r = container.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const handOff = (e: PointerEvent, x: number, y: number) => {
      this.held = null;
      b.classList.remove('pressed');
      try { b.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
      this.toStick?.(e.pointerId, x, y);
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const p = at(e);
      if (this.held) return;
      const kind = b.dataset.kind ?? '';
      if (kind === 'step' || kind === 'hold' || kind === 'wait') {
        // a task step (the joystick is off in a task): it acts the moment the finger lands, never walks
        if (kind === 'wait') return;
        this.held = { id: e.pointerId, x: p.x, y: p.y, key: this.actionKey, step: true, hold: kind === 'hold' };
        b.classList.add('pressed');
        try { b.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
        if (kind === 'hold') this.onHold?.(true);
        else this.press(b.dataset.id ?? '');
        return;
      }
      if (this.armT < ARM_S || (this.still && !this.still())) { handOff(e, p.x, p.y); return; }
      this.held = { id: e.pointerId, x: p.x, y: p.y, key: this.actionKey };
      b.classList.add('pressed');
      try { b.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    });
    b.addEventListener('pointermove', (e) => {
      const h = this.held;
      if (!h || e.pointerId !== h.id || h.step) return;
      const p = at(e);
      if (Math.hypot(p.x - h.x, p.y - h.y) > SLIDE_PX) handOff(e, h.x, h.y);
    });
    const up = (e: PointerEvent) => {
      const h = this.held;
      if (!h || e.pointerId !== h.id) return;
      this.held = null;
      b.classList.remove('pressed');
      if (h.step) { if (h.hold) this.onHold?.(false); return; }
      if (e.type !== 'pointerup' || h.key !== this.actionKey) return;
      if (this.still && !this.still()) return;
      this.press(b.dataset.id ?? '');
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  }

  /** A finger is on the action button (the home keeps its thing while it is). */
  get actionHeld() {
    return !!this.held;
  }

  /** The coach's hand is on the button now (tests and pictures). */
  get coaching() {
    return this.coachT > 0;
  }

  /** The test hooks: hold (or let go of) a task step's big button, as a finger would. */
  hold(on: boolean) {
    if (on && this.action.dataset.kind !== 'hold') return false;
    this.onHold?.(on);
    return true;
  }

  /** A task step's button fills while it is held (0..1), or no fill (null). */
  setFill(k: number | null) {
    const v = k === null ? '' : String(Math.max(0, Math.min(1, k)).toFixed(3));
    if (this.action.style.getPropertyValue('--k') === v) return;
    if (k === null) this.action.style.removeProperty('--k');
    else this.action.style.setProperty('--k', v);
  }

  /**
   * "Press me!": the button pops once and the hand taps it for a moment (the first times a guide brings her to a
   * thing). Nothing else moves.
   */
  coach(seconds = 2.2) {
    if (this.action.hidden) return false;
    this.bump(this.action);
    this.action.classList.remove('coach');
    void this.action.offsetWidth;
    this.action.classList.add('coach');
    const r = this.action.getBoundingClientRect(), c = this.root.getBoundingClientRect();
    this.hand({ x: r.left - c.left + 34, y: r.top - c.top + r.height * 0.45 }, 'tap');   // on the picture: the word stays readable
    this.coachT = seconds;
    return true;
  }
  private coachT = 0;

  /** Register what a button id does. */
  on(id: string, f: () => void) {
    this.handlers.set(id, f);
  }

  /** Press a button by id if it is showing (also used by the test hooks). */
  press(id: string) {
    const visible = id === 'play' ? !this.title.hidden && !this.play.disabled
      : id === 'back' ? !this.back.hidden
      : id === 'jobs' ? !this.jobsBtn.hidden
      : id === this.actionId;
    if (id === 'jobs' && visible) {
      if (this.card.hidden) this.beforeCard?.();
      this.card.hidden = !this.card.hidden;
      if (!this.card.hidden) this.fitCard();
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

  /** Show the one action button (or hide it with null). Its place never changes; only its picture and word do. */
  setAction(id: string | null, look?: ActionLook) {
    const key = id === null ? '' : `${id}|${look?.icon ?? ''}|${look?.label ?? ''}|${look?.kind ?? ''}`;
    if (look?.pie !== undefined) this.action.style.setProperty('--pie', look.pie.toFixed(3));
    if (key === this.actionKey) return;
    this.actionKey = key;
    this.actionId = id;
    this.armT = 0;
    this.action.hidden = id === null;
    if (id) {
      const l = look ?? ACTIONS[id as ActionId];
      this.action.dataset.id = id;
      this.action.dataset.kind = l.kind ?? '';
      // done for now: the clock IS the picture (a stopwatch in a ring that fills as the wait runs out), not the task's
      this.action.innerHTML = l.kind === 'done' ? `<b class="clock"><i>⏱️</i></b><span>${l.label}</span>` : `${pic(l.icon)}<span>${l.label}</span>`;
      this.fitLabel();
      this.bump(this.action);
    }
  }

  /**
   * The label wraps only between words ("Make pancak/es" broke inside a word); a word too long for the button
   * makes the whole label smaller instead.
   */
  private fitLabel() {
    const span = this.action.querySelector('span');
    if (!span) return;
    // never under 20 px on a 390 px column (--u is 8 px there): "Back" is 32 px
    span.classList.remove('long');
    for (const k of [3.6, 3.3, 3, 2.7, 2.6]) {
      span.style.fontSize = `calc(var(--u) * ${k})`;
      if (k === 2.6) span.classList.add('long');
      // at most two lines (three at the smallest size), and no word wider than the room it has
      // (3 px of height slack: the text shadow and descenders stick out a little)
      if (span.scrollWidth <= span.clientWidth + 1 && span.scrollHeight <= span.clientHeight + 3) break;
    }
  }

  /** The way out of a task (bottom left, a red cross and a word: docs/INTERACTION.md 0). */
  showBack(on: boolean, word = 'Stop') {
    this.back.hidden = !on;
    const s = this.back.querySelector('span')!;
    if (s.textContent !== word) s.textContent = word;
  }

  /** One short line in the speech band under the quest strip (never over a button); it goes by itself. */
  say(text: string, seconds = 1.8) {
    const el = this.root.querySelector('.say') as HTMLDivElement;
    el.textContent = text;
    el.hidden = false;
    this.sayT = seconds;
  }
  private sayT = 0;
  get sayText() {
    const el = this.root.querySelector('.say') as HTMLDivElement;
    return el.hidden ? null : el.textContent;
  }

  /** "Not now": the action button wobbles (a press on a chore that is done for now). */
  wobble() {
    this.action.classList.remove('wobble');
    void this.action.offsetWidth;
    this.action.classList.add('wobble');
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

  /** The quests on the card: finished ones get "Play again", the one she is on "Start this quest over". */
  setQuests(list: QuestView[]) {
    const key = JSON.stringify(list);
    if (key === this.questKey) return;
    this.questKey = key;
    const box = this.card.querySelector('.quests') as HTMLDivElement;
    box.hidden = list.length === 0;
    const active = list.filter((q) => q.state === 'active'), done = list.filter((q) => q.state === 'done');
    box.querySelector('.qgrid')!.innerHTML =
      active.map((q) => `<button class="q-over" data-quest="${q.id}" data-what="restart">${pic(q.icon)}<span>${q.title}</span><small>↺ Start this quest over</small></button>`).join('') +
      (done.length ? `<i class="q-againhead">↻ Play again</i><div class="q-tiles">` +
        done.map((q) => `<button class="q-again" data-quest="${q.id}" data-what="again" aria-label="Play again: ${q.title}">${pic(q.icon)}<small>↻</small></button>`).join('') +
        '</div>' : '');
  }

  /** The card must fit the play rect without scrolling (a touch anywhere closes it): squeeze the job rows if not. */
  private fitCard() {
    this.card.classList.remove('tight');
    if (this.card.scrollHeight > this.card.clientHeight + 1) this.card.classList.add('tight');
  }

  /** The title's "Start over" (for the grown-up): a card with a big "Keep playing" and a 2 s hold to wipe the game. */
  private wireReset() {
    const open = this.title.querySelector('.title-reset') as HTMLButtonElement;
    const card = this.title.querySelector('.reset-card') as HTMLDivElement;
    const wipe = card.querySelector('.wipe') as HTMLButtonElement;
    const lesson = card.querySelector('.lesson') as HTMLButtonElement;
    const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    open.addEventListener('pointerdown', (e) => { stop(e); this.showReset(true); });
    card.addEventListener('pointerdown', stop);
    card.querySelector('.keep')!.addEventListener('pointerdown', (e) => { stop(e); this.showReset(false); });
    lesson.addEventListener('pointerdown', (e) => {
      stop(e);
      // Baxter's tutorial once more on the next Play; nothing else changes
      save.tutorialDone = false;
      writeSave();
      lesson.classList.add('done');
      lesson.querySelector('span')!.textContent = 'Baxter will show you!';
      setTimeout(() => this.showReset(false), 900);
    });
    wipe.addEventListener('pointerdown', (e) => {
      stop(e);
      if (this.resetHold) return;
      try { wipe.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      const t0 = performance.now();
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / (RESET_HOLD * 1000));
        wipe.style.setProperty('--k', String(k));
        if (k >= 1) { this.resetHold = null; this.wipeGame(); return; }
        if (this.resetHold) this.resetHold.raf = requestAnimationFrame(tick);
      };
      this.resetHold = { t0, raf: requestAnimationFrame(tick) };
    });
    const let_go = () => {
      if (!this.resetHold) return;
      cancelAnimationFrame(this.resetHold.raf);
      this.resetHold = null;
      wipe.style.setProperty('--k', '0');
    };
    wipe.addEventListener('pointerup', let_go);
    wipe.addEventListener('pointercancel', let_go);
    wipe.addEventListener('pointerleave', let_go);
  }

  /** Open or close the title's Start over card. */
  showReset(on: boolean) {
    const card = this.title.querySelector('.reset-card') as HTMLDivElement;
    card.hidden = !on;
    this.title.classList.toggle('resetting', on);
    if (on) {
      const lesson = card.querySelector('.lesson') as HTMLButtonElement;
      lesson.classList.remove('done');
      lesson.querySelector('span')!.textContent = "Show Baxter's lesson again";
    }
  }

  /** The hold is done: the whole save goes (the tutorial flag too) and the game starts again at day 1. */
  private wipeGame() {
    this.wiped = true;
    resetSave();
    location.reload();
  }

  /** The Start over card, for the tests: open, and how far the hold ring is. */
  resetState() {
    const card = this.title.querySelector('.reset-card') as HTMLDivElement;
    const wipe = card.querySelector('.wipe') as HTMLElement;
    return { open: !card.hidden && !this.title.hidden, hold: parseFloat(wipe.style.getPropertyValue('--k') || '0'), holding: !!this.resetHold };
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
  /** The big button's box (hud px, the column's), or null while it is hidden: a hint can sit on it. */
  actionBox() {
    if (this.action.hidden) return null;
    const r = this.action.getBoundingClientRect(), c = this.root.getBoundingClientRect();
    return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
  }

  boxes() {
    const root = this.root.getBoundingClientRect();
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    const parts: [string, HTMLElement][] = [
      ['counters', this.root.querySelector('.counters') as HTMLElement], ['jobs', this.jobsBtn], ['action', this.action],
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
  /** There is never a second action button now (docs/INTERACTION.md); kept for the snapshot's `action2`. */
  get secondAction(): string | null {
    return null;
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
    this.armT += dt;
    // for tests and real-tap checks: the button takes a press now (data-armed), else a press walks
    const armed = this.armT >= ARM_S && (!this.still || this.still());
    if ((this.action.dataset.armed === '1') !== armed) this.action.dataset.armed = armed ? '1' : '0';
    if (this.sayT > 0) {
      this.sayT -= dt;
      if (this.sayT <= 0) (this.root.querySelector('.say') as HTMLDivElement).hidden = true;
    }
    if (this.coachT > 0) {
      this.coachT -= dt;
      if (this.coachT <= 0 || this.action.hidden) { this.coachT = 0; this.action.classList.remove('coach'); this.hand(null); }
    }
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
