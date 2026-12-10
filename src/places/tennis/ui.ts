// The lesson's DOM layer, inside #game (so it turns with an upright phone). Big pictures, few
// words: the drill banner, the timing word over her head, the coach's speech bubble, the rally
// counter, the forehand / backhand arrow, the finger trail, the drill card and the tally.
import './style.css';
import { LADDER, STARS_PER_STEP } from './progress';

const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#ffd34d" stroke="#e8a317" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const STAR_OFF = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#f3e6dc" stroke="#d9c2b4" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
export const ballSvg = (c: number, seam = 0xffffff) =>
  `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="${hex(c)}" stroke="rgba(0,0,0,.18)" stroke-width="1.2"/><path d="M4.5 6.5c4 3 4 8 0 11M19.5 6.5c-4 3-4 8 0 11" fill="none" stroke="${hex(seam)}" stroke-width="1.8" stroke-linecap="round"/></svg>`;

export interface TallyView {
  rows: { icon: string; title: string; points: number; possible: number }[];
  bestRally: number;
  stars: number;
  ladder: number;
  ladderStarsBefore: number;
  ladderStarsAfter: number;
  levelUp: boolean;
  lessons: number;
}

export class TennisUi {
  readonly root: HTMLDivElement;
  private banner: HTMLDivElement;
  private cueEl: HTMLDivElement;
  private sayEl: HTMLDivElement;
  private rallyEl: HTMLDivElement;
  private arrowEl: HTMLDivElement;
  private card: HTMLDivElement;
  private tallyEl: HTMLDivElement;
  private trail: HTMLCanvasElement;
  private sayTimer = 0;
  private trailPts: { x: number; y: number; age: number }[] = [];
  cueText = '';
  sayText = '';
  onTallyDone: () => void = () => {};

  constructor(container: HTMLElement) {
    const r = (this.root = document.createElement('div'));
    r.className = 'pl-tennis-ui';
    r.innerHTML = `
      <canvas class="pl-tennis-trail"></canvas>
      <div class="pl-tennis-banner" hidden></div>
      <div class="pl-tennis-rally" hidden></div>
      <div class="pl-tennis-arrow" hidden></div>
      <div class="pl-tennis-cue" hidden></div>
      <div class="pl-tennis-say" hidden></div>
      <div class="pl-tennis-card" hidden></div>
      <div class="pl-tennis-tally" hidden></div>`;
    container.appendChild(r);
    const q = <T extends HTMLElement>(s: string) => r.querySelector(s) as T;
    this.banner = q('.pl-tennis-banner');
    this.cueEl = q('.pl-tennis-cue');
    this.sayEl = q('.pl-tennis-say');
    this.rallyEl = q('.pl-tennis-rally');
    this.arrowEl = q('.pl-tennis-arrow');
    this.card = q('.pl-tennis-card');
    this.tallyEl = q('.pl-tennis-tally');
    this.trail = q('.pl-tennis-trail');
  }

  dispose() {
    this.root.remove();
  }

  /** The drill's name at the top with its picture, and how far along it is (e.g. "3 / 10"). */
  setBanner(icon: string | null, title = '', progress = '') {
    this.banner.hidden = icon === null;
    if (icon !== null) this.banner.innerHTML = `<i>${icon}</i><b>${title}</b>${progress ? `<span>${progress}</span>` : ''}`;
  }

  /** The timing word over her head (empty hides it). kind: wait | go | now | good | perfect | soft */
  cue(text: string, kind = 'wait', x = 0, y = 0) {
    this.cueText = text;
    this.cueEl.hidden = !text;
    if (!text) return;
    if (this.cueEl.textContent !== text) this.cueEl.textContent = text;
    this.cueEl.dataset.kind = kind;
    this.cueEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }

  /** A word that pops up at (x, y) and floats away. */
  pop(text: string, kind: string, x: number, y: number) {
    const el = document.createElement('div');
    el.className = 'pl-tennis-pop';
    el.dataset.kind = kind;
    el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    this.root.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  /** The coach's speech bubble near (x, y). */
  say(text: string, x: number, y: number, secs = 2) {
    this.sayText = text;
    this.sayEl.hidden = false;
    this.sayEl.textContent = text;
    this.sayEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    this.sayTimer = secs;
  }

  moveSay(x: number, y: number) {
    if (!this.sayEl.hidden) this.sayEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }

  rally(n: number | null, best = 0) {
    this.rallyEl.hidden = n === null;
    if (n !== null) this.rallyEl.innerHTML = `<b>${n}</b><span>in a row</span>${best > 0 ? `<em>best ${best}</em>` : ''}`;
  }

  bumpRally() {
    this.rallyEl.classList.remove('bump');
    void this.rallyEl.offsetWidth;
    this.rallyEl.classList.add('bump');
  }

  /** The forehand / backhand arrow: 1 right, -1 left, 0 hidden. */
  arrow(dir: number) {
    this.arrowEl.hidden = dir === 0;
    if (dir) {
      this.arrowEl.dataset.dir = dir > 0 ? 'r' : 'l';
      this.arrowEl.innerHTML = dir > 0 ? '<span>Forehand</span><i>➜</i>' : '<i>➜</i><span>Backhand</span>';
    }
  }

  /** The drill card that opens each part of the lesson. */
  showCard(icon: string, title: string, line: string) {
    this.card.hidden = false;
    this.card.innerHTML = `<i>${icon}</i><b>${title}</b><p>${line}</p>`;
    this.card.classList.remove('in');
    void this.card.offsetWidth;
    this.card.classList.add('in');
  }

  hideCard() {
    this.card.hidden = true;
  }

  get cardOpen() {
    return !this.card.hidden;
  }

  // ---------------------------------------------------------------- finger trail
  trailPoint(x: number, y: number, first: boolean) {
    if (first) this.trailPts = [];
    this.trailPts.push({ x, y, age: 0 });
  }

  update(dt: number, w: number, h: number) {
    if (this.sayTimer > 0) {
      this.sayTimer -= dt;
      if (this.sayTimer <= 0) { this.sayEl.hidden = true; this.sayText = ''; }
    }
    const c = this.trail;
    if (c.width !== Math.round(w) || c.height !== Math.round(h)) { c.width = Math.round(w); c.height = Math.round(h); }
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, c.width, c.height);
    for (const p of this.trailPts) p.age += dt;
    this.trailPts = this.trailPts.filter((p) => p.age < 0.35);
    const pts = this.trailPts;
    for (let i = 1; i < pts.length; i++) {
      const k = 1 - pts[i].age / 0.35;
      g.strokeStyle = `rgba(255, 214, 90, ${0.85 * k})`;
      g.lineWidth = 6 + 12 * k;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(pts[i - 1].x, pts[i - 1].y);
      g.lineTo(pts[i].x, pts[i].y);
      g.stroke();
    }
  }

  // ---------------------------------------------------------------- the tally
  showTally(v: TallyView) {
    const el = this.tallyEl;
    el.hidden = false;
    const step = LADDER[v.ladder];
    const before = Math.min(STARS_PER_STEP, v.ladderStarsBefore);
    const dots = (n: number, lit: number, fresh: number) =>
      Array.from({ length: n }, (_, i) => `<i class="${i < lit ? 'on' : ''} ${i >= lit - fresh && i < lit ? 'new' : ''}"></i>`).join('');
    const lit = v.levelUp ? STARS_PER_STEP : Math.min(STARS_PER_STEP, v.ladderStarsAfter);
    const fresh = v.levelUp ? STARS_PER_STEP - before : lit - before;
    el.innerHTML = `
      <div class="pl-tennis-sheet">
        <h2>Great lesson!</h2>
        <div class="rows">${v.rows.map((r, i) => `<div class="row" style="animation-delay:${0.2 + i * 0.25}s"><i>${r.icon}</i><b>${r.title}</b><span>${r.points}<small>/${r.possible}</small></span></div>`).join('')}
          ${v.bestRally ? `<div class="row" style="animation-delay:${0.2 + v.rows.length * 0.25}s"><i>🎾</i><b>Best rally</b><span>${v.bestRally}</span></div>` : ''}</div>
        <div class="stars">${[0, 1, 2].map((i) => `<span class="${i < v.stars ? 'on' : ''}" style="animation-delay:${1.1 + i * 0.3}s">${i < v.stars ? STAR : STAR_OFF}</span>`).join('')}</div>
        <div class="ladder">
          <div class="sticker" style="--c:${hex(step.color)}">${ballSvg(step.color, step.seam)}<em>${v.stars === 3 ? '✨' : ''}</em></div>
          <div class="track">
            <div class="balls">${LADDER.map((l, i) => `<span class="${i < v.ladder ? 'done' : i === v.ladder ? 'here' : ''}">${ballSvg(l.color, l.seam)}</span>`).join('')}</div>
            <div class="dots">${dots(STARS_PER_STEP, lit, fresh)}</div>
            <p>${v.levelUp ? `Up to the ${step.name.toLowerCase()}!` : `${step.name}`}</p>
          </div>
        </div>
        <button class="pl-tennis-done" data-id="tennis-done">Yay!</button>
      </div>`;
    const btn = el.querySelector('button')!;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onTallyDone();
    });
  }

  get tallyOpen() {
    return !this.tallyEl.hidden;
  }

  /** Where the done button is (game px), for tests. */
  doneButton() {
    const b = this.tallyEl.querySelector('button') as HTMLElement | null;
    if (!b) return null;
    let x = 0, y = 0;
    for (let o: HTMLElement | null = b; o && o !== this.root.parentElement; o = o.offsetParent as HTMLElement | null) { x += o.offsetLeft; y += o.offsetTop; }
    return { x: x + b.offsetWidth / 2, y: y + b.offsetHeight / 2 };
  }
}
