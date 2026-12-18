// Quest 21, the match against Gregory (docs/IPAD_AND_MATCH.md 3, docs/places/tennis.md "The match against Gregory").
// This file is the match's head, not its legs: who wins a point is played out on the court by the lesson's own
// machinery (TennisScene's match section: her swipe, the forgiving timing, the real ball, Gregory's real strokes).
// Here: Gregory's choices (MatchBrain, all the tuning numbers in TUNE), the big scoreboard and the "VS" card (MatchBoard,
// DOM over the play rect), and the reward card with its Rematch button. The steps are in quest.ts (TennisQuests).
import { TEXT } from '../../game/quests/text';
import type { Timing } from './shots';

/**
 * What Gregory does with her ball (decided the moment she hits it):
 *   normal / great (a deep one to a corner) / floaty (a soft high one): he hits it back over the net;
 *   net / out / whiff (a wild swing and a miss) / reach (too fast: he runs, dives and misses): her point.
 */
export type Play = 'normal' | 'great' | 'floaty' | 'net' | 'out' | 'whiff' | 'reach';
export interface Answer { play: Play; /** a great one that goes just past her racket (his point) */ winner: boolean }
/** Her shot as the brain sees it. */
export interface HerShot { timing: Timing; tap: boolean; power: number; aim: number }

/**
 * The tuning (a 20-match run with a scripted child who hits 80% of the balls, clean to late: about three wins in
 * four, close scores, 5-0 rare both ways; docs/places/tennis.md has the numbers it gave).
 */
export const TUNE = {
  /** His chance of an error on her n-th ball of a point (the return of her serve first): the longer, the wilder. */
  base: [0.21, 0.27, 0.35, 0.45, 0.57],
  /** Her clean hit makes it harder (+), a soft one (early, late, a tap) easier (-). */
  clean: 0.06,
  soft: -0.04,
  /** The rubber band, by her lead (her points minus his): he gets sloppy when ahead, sharp when far behind. */
  band(lead: number) {
    if (lead >= 4) return -0.3;
    if (lead >= 3) return -0.11;
    if (lead <= -3) return 0.3;
    if (lead <= -2) return 0.16;
    return 0;
  },
  /** What kind of error (shares). */
  errors: { net: 0.35, out: 0.3, whiff: 0.2, reach: 0.15 } as Record<'net' | 'out' | 'whiff' | 'reach', number>,
  /** His shot when it goes back: a great deep one (more when she leads), a floaty one, else a normal one. */
  great(lead: number) { return 0.22 + (lead === 2 ? 0.12 : lead === 3 ? 0.3 : lead >= 4 ? 0.6 : 0); },
  floaty: 0.33,
  /** A great one that she cannot reach (only while she leads). */
  winner(lead: number) { return lead <= 0 ? 0 : lead === 1 ? 0.15 : lead === 2 ? 0.4 : lead === 3 ? 0.7 : 0.9; },
  /** His serve sails over the fence (no second serve: her point). */
  fault(lead: number) { return 0.12 + (lead === -2 ? 0.14 : lead <= -3 ? 0.25 : 0) - (lead >= 3 ? 0.06 : 0); },
  /** Her late swing clips the tape and drops back (his point), only while she is not behind. */
  netClip: 0.4,
  /** First to this many points. */
  to: 5,
};

export class MatchBrain {
  /** [hers, his] */
  readonly score: [number, number] = [0, 0];
  /** Points played (she serves the first, then they take turns). */
  played = 0;
  /** His returns so far in this point. */
  rally = 0;
  /** She let the last ball go by: his next ones are kind (no great one, no winner). */
  easy = false;
  /** Every decision (tests, the reels). */
  readonly log: string[] = [];

  constructor(private rnd: () => number = Math.random) {}

  get server(): 0 | 1 { return (this.played % 2) as 0 | 1; }
  get lead() { return this.score[0] - this.score[1]; }
  get over() { return Math.max(this.score[0], this.score[1]) >= TUNE.to; }
  get winner(): 0 | 1 | null { return this.score[0] >= TUNE.to ? 0 : this.score[1] >= TUNE.to ? 1 : null; }
  /** The next point can end the match. */
  get matchPoint() { return !this.over && Math.max(this.score[0], this.score[1]) === TUNE.to - 1; }
  /** Serving from the right on the even points of each player's own count, like real tennis. */
  get fromRight() { return Math.floor(this.played / 2) % 2 === 0; }

  /** Her late swing: into the tape? */
  netClip(sh: HerShot) {
    const yes = sh.timing === 'late' && this.lead >= 0 && this.rnd() < TUNE.netClip;
    if (yes) this.log.push('her:net');
    return yes;
  }

  /** His answer to her ball. */
  answer(sh: HerShot): Answer {
    const lead = this.lead;
    const clean = sh.timing === 'clean' && !sh.tap;
    let p = TUNE.base[Math.min(this.rally, TUNE.base.length - 1)] + (clean ? TUNE.clean : TUNE.soft) + TUNE.band(lead);
    p = Math.min(0.85, Math.max(0.04, p));
    this.rally++;
    let a: Answer;
    if (this.rnd() < p) {
      let r = this.rnd(), play: Play = 'net';
      for (const [k, w] of Object.entries(TUNE.errors) as [Play, number][]) { if (r < w) { play = k; break; } r -= w; }
      a = { play, winner: false };
    } else if (this.easy) {
      a = { play: this.rnd() < 0.5 ? 'floaty' : 'normal', winner: false };
    } else {
      const r = this.rnd();
      const great = r < TUNE.great(lead);
      a = { play: great ? 'great' : r < TUNE.great(lead) + TUNE.floaty ? 'floaty' : 'normal', winner: great && this.rnd() < TUNE.winner(lead) };
    }
    this.log.push(`${this.score.join('-')} r${this.rally} p${p.toFixed(2)} ${a.play}${a.winner ? '!' : ''}`);
    return a;
  }

  /** His serve: over the fence? (else a fair one, normal or floaty) */
  serve(): Answer {
    const fault = this.rnd() < TUNE.fault(this.lead);
    const a: Answer = { play: fault ? 'out' : this.rnd() < 0.5 ? 'floaty' : 'normal', winner: false };
    this.log.push(`${this.score.join('-')} serve ${fault ? 'fence' : a.play}`);
    return a;
  }

  point(who: 0 | 1) {
    this.score[who]++;
    this.played++;
    this.rally = 0;
  }

  /** Coach Theo's call after a point: "2 - 1, Arianna!" (the leader's name), "2 - 2!". */
  call() {
    const [a, g] = this.score;
    if (this.over) return a > g ? TEXT.match.win.theo : TEXT.match.lose.theo;
    if (a === g) return `${a} - ${g}!`;
    return a > g ? `${a} - ${g}, ${TEXT.match.you}!` : `${g} - ${a}, ${TEXT.match.him}!`;
  }
}

// ------------------------------------------------------------------ the screen: scoreboard, VS card, the big word, the card
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#ffd34d" stroke="#e8a317" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const BUBBLE = '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="14" rx="9.5" ry="7.5" fill="#ffb3d1" stroke="#e57aa6" stroke-width="1.4"/><circle cx="9" cy="13" r="1.3" fill="#3a2630"/><circle cx="15" cy="13" r="1.3" fill="#3a2630"/></svg>';
export const FACES = { her: '😊', him: '👦🏼' };

export interface MatchCard { won: boolean; stars: number; bubbles: number; keepsake: boolean; keepName: string }

export class MatchBoard {
  readonly root = document.createElement('div');
  private board: HTMLDivElement;
  private vs: HTMLDivElement;
  private big: HTMLDivElement;
  private card: HTMLDivElement;
  private btns: HTMLDivElement;
  private bigT = 0;
  private vsT = 0;
  private key = '';
  private cardRes: ((rematch: boolean) => void) | null = null;

  constructor(container: HTMLElement) {
    const r = this.root;
    r.className = 'm-match';
    r.innerHTML = `
      <div class="m-board" hidden></div>
      <div class="m-vs" hidden><div class="p her"><i class="emo">${FACES.her}</i><b>${esc(TEXT.match.you)}</b></div><div class="x">${esc(TEXT.match.vs)}</div><div class="p him"><i class="emo">${FACES.him}</i><b>${esc(TEXT.match.him)}</b></div></div>
      <div class="m-big" hidden></div>
      <div class="q-card m-card" hidden></div>
      <div class="m-btns" hidden></div>`;
    container.insertBefore(r, container.querySelector('.hud'));
    const q = <T extends HTMLElement>(s: string) => r.querySelector(s) as T;
    this.board = q('.m-board');
    this.vs = q('.m-vs');
    this.big = q('.m-big');
    this.card = q('.m-card');
    this.btns = q('.m-btns');
    this.btns.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      this.closeCard(b.dataset.act === 'rematch');
    });
    this.card.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      // the win card: a tap anywhere goes on (the lose card has its two buttons)
      if (this.btns.hidden) this.closeCard(false);
    });
  }

  /** The scoreboard: both faces and names, the points as big numbers and five balls each, the server's ball. */
  setScore(score: [number, number], server: 0 | 1 | null, matchPoint = false) {
    const key = `${score.join(':')}|${server}|${matchPoint}`;
    this.board.hidden = false;
    if (key === this.key) return;
    const fresh = this.key.split('|')[0] !== score.join(':') && this.key !== '';
    this.key = key;
    const balls = (n: number) => Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    const side = (who: 0 | 1) => `
      <div class="side ${who ? 'him' : 'her'}${server === who ? ' serve' : ''}">
        <i class="emo face">${who ? FACES.him : FACES.her}</i>
        <div class="who"><b>${esc(who ? TEXT.match.him : TEXT.match.you)}</b><span class="balls">${balls(score[who])}</span></div>
        <u class="n${fresh ? ' pop' : ''}">${score[who]}</u>
        <em class="sv emo">🎾</em>
      </div>`;
    this.board.innerHTML = side(0) + `<s class="mid">${matchPoint ? '<em>!</em>' : '-'}</s>` + side(1);
  }

  hideScore() {
    this.board.hidden = true;
    this.key = '';
  }

  /** The bottom of the scoreboard (column px, relative to the container), or null. */
  boardBottom(): number | null {
    if (this.board.hidden) return null;
    const r = this.board.getBoundingClientRect(), c = this.root.getBoundingClientRect();
    return r.bottom - c.top;
  }

  /** The "Arianna VS Gregory" card for the walk-on (seconds of game time). */
  showVs(seconds = 2.4) {
    this.vs.hidden = false;
    this.vs.classList.remove('in');
    void this.vs.offsetWidth;
    this.vs.classList.add('in');
    this.vsT = seconds;
  }

  hideVs() {
    this.vs.hidden = true;
    this.vsT = 0;
  }

  /** A big word in the middle ("You won!", "So close!"). */
  showBig(text: string, kind: 'win' | 'lose' | '', seconds = 2.4) {
    this.big.hidden = false;
    this.big.className = `m-big ${kind}`;
    this.big.textContent = text;
    this.big.classList.remove('in');
    void this.big.offsetWidth;
    this.big.classList.add('in');
    this.bigT = seconds;
  }

  /** The reward card; resolves true for "Rematch!". The lose card: Rematch in the action slot (bottom right), Done in the way-out slot (bottom left); the win card a tap anywhere. */
  showCard(c: MatchCard): Promise<boolean> {
    const t = TEXT.match.card;
    this.card.innerHTML = `
      <h2>${c.won ? t.win : t.lose}</h2>
      <div class="name">${esc(TEXT.match.title)}</div>
      ${c.keepsake ? '<div class="trophy emo">🏆</div>' : `<div class="faces emo">${FACES.her}🤝${FACES.him}</div>`}
      <div class="gains"><span class="gain s">${STAR}+${c.stars}</span><span class="gain b">${BUBBLE}+${c.bubbles}</span></div>
      ${c.keepsake ? `<div class="keep"><span>${esc(c.keepName)}</span></div>` : ''}
      ${c.won ? `<div class="tap">Tap to go on 👆</div>` : ''}`;
    this.card.hidden = false;
    this.card.classList.toggle('lose', !c.won);
    this.btns.hidden = c.won;
    this.btns.innerHTML = c.won ? '' : `<button class="m-again lt-do" data-act="rematch"><i class="emo">🎾</i><span>${esc(t.rematch)}</span></button><button class="m-done lt-exit" data-act="done" aria-label="${esc(t.done)}"><i class="x">✕</i><span>${esc(t.done)}</span></button>`;
    return new Promise((res) => (this.cardRes = res));
  }

  get cardOpen() { return !this.card.hidden; }

  closeCard(rematch: boolean) {
    if (this.card.hidden) return;
    this.card.hidden = true;
    this.btns.hidden = true;
    const f = this.cardRes;
    this.cardRes = null;
    f?.(rematch);
  }

  update(dt: number) {
    if (this.vsT > 0) { this.vsT -= dt; if (this.vsT <= 0) this.vs.hidden = true; }
    if (this.bigT > 0) { this.bigT -= dt; if (this.bigT <= 0) this.big.hidden = true; }
  }

  /** Boxes (column px) for the tests. */
  boxes() {
    const c = this.root.getBoundingClientRect();
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    const parts: [string, Element | null][] = [['board', this.board], ['vs', this.vs], ['big', this.big], ['card', this.card], ...[...this.btns.querySelectorAll('button')].map((b) => [`btn:${(b as HTMLElement).dataset.act}`, b] as [string, Element])];
    for (const [k, el] of parts) {
      if (!el || (el as HTMLElement).hidden || (el as HTMLElement).offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      out[k] = { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
    }
    return out;
  }

  describe() {
    return {
      board: this.board.hidden ? null : this.board.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      vs: !this.vs.hidden, big: this.big.hidden ? null : this.big.textContent, card: this.card.hidden ? null : this.card.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      boxes: this.boxes(),
    };
  }

  dispose() {
    this.root.remove();
  }
}
