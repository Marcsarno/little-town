// The lesson's own screen, inside #game (the portrait column, docs/PORTRAIT.md). Few words, big
// pictures: in the top band (right of the HUD pills) five lesson stars, one per step; at the top of
// the play rect a strip with the step's name and a dot per ball (or the game score); under it the
// coach's speech bubble; a big step card between steps; the finger's trail; a bouncing hand that
// shows the swipe; the "Great lesson!" card with its one big button in the thumb zone. Nothing here
// takes touches except that button (the swipe goes to the canvas).
import './style.css';

const STAR = '<svg viewBox="0 0 48 48"><path d="M24 3l6.2 14.1 15.3 1.4-11.6 10.1 3.5 15L24 35.7 10.6 43.6l3.5-15L2.5 18.5l15.3-1.4z" fill="#ffd34d" stroke="#d99a1e" stroke-width="2.4" stroke-linejoin="round"/></svg>';
const STAR_OFF = '<svg viewBox="0 0 48 48"><path d="M24 3l6.2 14.1 15.3 1.4-11.6 10.1 3.5 15L24 35.7 10.6 43.6l3.5-15L2.5 18.5l15.3-1.4z" fill="#fff6ea" stroke="#d8c9ba" stroke-width="2.4" stroke-linejoin="round"/></svg>';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export type Dot = 'todo' | 'hit' | 'gold' | 'miss';

/** stars: the lesson's five step stars (progress); take: the stars she takes home to the star counter */
export interface EndView { stars: number; take: number; streak: number; newBest: boolean; lessons: number; sticker: string; score: [number, number] }

export class TennisUi {
  readonly root = document.createElement('div');
  private track: HTMLDivElement;
  private strip: HTMLDivElement;
  private say: HTMLDivElement;
  private banner: HTMLDivElement;
  private hintEl: HTMLDivElement;
  private trail: HTMLCanvasElement;
  private end: HTMLDivElement;
  private sayT = 0;
  private bannerT = 0;
  private trailPts: { x: number; y: number; age: number }[] = [];
  private dots: Dot[] = [];
  onBack: () => void = () => {};
  /** The coach's line now ('' when the bubble is hidden). */
  sayText = '';

  constructor(container: HTMLElement) {
    const r = this.root;
    r.className = 'pl-tennis';
    r.innerHTML = `
      <canvas class="pl-tennis-trail"></canvas>
      <div class="pl-tennis-track">${[0, 1, 2, 3, 4].map((i) => `<i data-s="${i}">${STAR_OFF}</i>`).join('')}</div>
      <div class="pl-tennis-strip" hidden></div>
      <div class="pl-tennis-say" hidden><i class="emo">🧢</i><span></span></div>
      <div class="pl-tennis-banner" hidden></div>
      <div class="pl-tennis-hint" hidden><i class="emo">👆</i></div>
      <div class="pl-tennis-end" hidden></div>`;
    const hud = container.querySelector('.hud');
    container.insertBefore(r, hud);
    const q = <T extends HTMLElement>(s: string) => r.querySelector(s) as T;
    this.track = q('.pl-tennis-track');
    this.strip = q('.pl-tennis-strip');
    this.say = q('.pl-tennis-say');
    this.banner = q('.pl-tennis-banner');
    this.hintEl = q('.pl-tennis-hint');
    this.trail = q('.pl-tennis-trail');
    this.end = q('.pl-tennis-end');
    this.end.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      this.onBack();
    });
  }

  // ------------------------------------------------------------------ the strip
  /** The step's name and one dot per ball. */
  setStep(n: number, title: string, icon: string, balls: number) {
    this.dots = new Array(balls).fill('todo');
    this.strip.hidden = false;
    this.strip.innerHTML = `<i class="emo">${icon}</i><b>${esc(title)}</b><span class="dots"></span>`;
    this.strip.dataset.step = String(n);
    this.drawDots();
  }

  /** A new name for the step (the volleys half of step 3), keeping the dots. */
  setTitle(title: string, icon: string) {
    const b = this.strip.querySelector('b'), i = this.strip.querySelector('.emo');
    if (b) b.textContent = title;
    if (i) i.textContent = icon;
  }

  setDot(i: number, d: Dot) {
    if (i < 0 || i >= this.dots.length) return;
    this.dots[i] = d;
    this.drawDots(i);
  }

  private drawDots(fresh = -1) {
    const el = this.strip.querySelector('.dots');
    if (!el) return;
    el.innerHTML = this.dots.map((d, i) => `<i class="${d}${i === fresh ? ' pop' : ''}">${d === 'gold' ? '★' : ''}</i>`).join('')
      + `<em class="n">${this.dots.filter((d) => d === 'hit' || d === 'gold').length}/${this.dots.length}</em>`;
  }

  /** The game to 5: her points and the coach's. */
  setScore(title: string, her: number, coach: number) {
    this.strip.hidden = false;
    this.strip.innerHTML = `<i class="emo">🏆</i><b>${esc(title)}</b><span class="score"><em>You</em> <u>${her}</u> <s>-</s> <u>${coach}</u> <em>Coach</em></span>`;
  }

  hideStrip() {
    this.strip.hidden = true;
  }

  /** Where dot i is (column px), for a star to fly to. */
  dotAt(i: number) {
    const d = this.strip.querySelectorAll('.dots i')[i] as HTMLElement | undefined;
    return d ? this.centre(d) : null;
  }

  // ------------------------------------------------------------------ the lesson stars (top band)
  setTrack(n: number) {
    this.track.querySelectorAll('i').forEach((el, i) => {
      const on = i < n;
      if (on !== el.classList.contains('on')) {
        el.innerHTML = on ? STAR : STAR_OFF;
        el.classList.toggle('on', on);
        if (on) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
      }
    });
  }

  trackAt(i: number) {
    const el = this.track.querySelectorAll('i')[i] as HTMLElement | undefined;
    return el ? this.centre(el) : null;
  }

  /** A star flies from (x, y) to (tx, ty), column px; big or small. */
  flyStar(x: number, y: number, tx: number, ty: number, big = false, delay = 0) {
    const s = document.createElement('div');
    s.className = 'pl-tennis-fly' + (big ? ' big' : '');
    s.innerHTML = STAR;
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    s.style.setProperty('--tx', tx - x + 'px');
    s.style.setProperty('--ty', ty - y + 'px');
    s.style.animationDelay = delay + 's';
    this.root.appendChild(s);
    setTimeout(() => s.remove(), (big ? 1300 : 900) + delay * 1000);
  }

  /** A word that pops up at a screen point (column px): "Nice!", "+1". */
  popWord(text: string, x: number, y: number, kind = '') {
    this.root.querySelectorAll('.pl-tennis-word').forEach((e) => e.remove());   // one word at a time
    const w = document.createElement('div');
    w.className = 'pl-tennis-word ' + kind;
    w.textContent = text;
    w.style.left = x + 'px';
    w.style.top = y + 'px';
    this.root.appendChild(w);
    setTimeout(() => w.remove(), 1000);
  }

  // ------------------------------------------------------------------ the coach's bubble
  speak(text: string, seconds = 2.6) {
    this.sayText = text;
    this.say.hidden = false;
    this.say.querySelector('span')!.textContent = text;
    this.say.classList.remove('in');
    void this.say.offsetWidth;
    this.say.classList.add('in');
    this.sayT = seconds;
  }

  // ------------------------------------------------------------------ the step card
  showBanner(n: number, title: string, icon: string, line: string, seconds = 1.8) {
    this.banner.hidden = false;
    this.banner.innerHTML = `<div class="num">Step ${n}</div><div class="icon emo">${icon}</div><h2>${esc(title)}</h2><p>${esc(line)}</p>`;
    this.banner.classList.remove('in');
    void this.banner.offsetWidth;
    this.banner.classList.add('in');
    this.bannerT = seconds;
  }

  get bannerShown() {
    return !this.banner.hidden;
  }

  // ------------------------------------------------------------------ the swipe hint
  /** The hand that shows the swipe at (x, y), column px; null hides it. */
  hint(at: { x: number; y: number } | null) {
    this.hintEl.hidden = !at;
    if (at) { this.hintEl.style.left = at.x + 'px'; this.hintEl.style.top = at.y + 'px'; }
  }

  get hintShown() {
    return !this.hintEl.hidden;
  }

  // ------------------------------------------------------------------ the finger's trail
  touch(x: number, y: number) {
    this.trailPts.push({ x, y, age: 0 });
    if (this.trailPts.length > 24) this.trailPts.shift();
  }

  // ------------------------------------------------------------------ the end
  showEnd(v: EndView) {
    this.hint(null);
    this.hideStrip();
    this.say.hidden = true;
    this.banner.hidden = true;
    this.end.hidden = false;
    const best = v.newBest ? `<p class="best">New best streak: ${v.streak} in a row!</p>` : `<p>Best streak: ${v.streak} in a row</p>`;
    this.end.innerHTML = `<div class="pl-tennis-card">
        <h2>Great lesson!</h2>
        <div class="stars">${[0, 1, 2, 3, 4].map((i) => `<span class="${i < v.stars ? 'on' : 'off'}" style="--d:${0.2 + i * 0.18}s">${i < v.stars ? STAR : STAR_OFF}</span>`).join('')}</div>
        <div class="take"><i>${STAR}</i><b>+${v.take}</b><span>stars for you!</span></div>
        ${best}
        <div class="sticker"><i class="emo">${v.sticker}</i><span>New sticker!</span></div>
      </div>
      <button class="go" data-act="back"><i class="emo">🚗</i><span>Back to town</span></button>`;
  }

  /** The take-home stars fly from the card to the HUD's star counter; onLand when the last one is there. */
  flyTake(n: number, onLand: () => void) {
    const from = this.end.querySelector('.take i') as HTMLElement | null;
    const pill = document.querySelector('.hud [data-c="stars"]') as HTMLElement | null;
    if (!from || !pill) { onLand(); return; }
    const a = this.centre(from), c = this.root.getBoundingClientRect(), r = pill.getBoundingClientRect();
    const to = { x: r.left - c.left + r.height / 2, y: r.top - c.top + r.height / 2 };
    for (let i = 0; i < n; i++) this.flyStar(a.x, a.y, to.x, to.y, false, i * 0.22);
    setTimeout(onLand, 850 + (n - 1) * 220);
  }

  get endShown() {
    return !this.end.hidden;
  }

  // ------------------------------------------------------------------ frame
  update(dt: number, w: number, h: number) {
    if (this.sayT > 0) {
      this.sayT -= dt;
      if (this.sayT <= 0) { this.say.hidden = true; this.sayText = ''; }
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.banner.hidden = true;
    }
    // finger trail
    const cv = this.trail;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * ratio) || cv.height !== Math.round(h * ratio)) {
      cv.width = Math.round(w * ratio);
      cv.height = Math.round(h * ratio);
    }
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    for (const p of this.trailPts) p.age += dt;
    this.trailPts = this.trailPts.filter((p) => p.age < 0.35);
    g.lineCap = 'round';
    for (let i = 1; i < this.trailPts.length; i++) {
      const a = this.trailPts[i - 1], b = this.trailPts[i];
      const k = 1 - b.age / 0.35;
      g.strokeStyle = `rgba(255,255,255,${0.75 * k})`;
      g.lineWidth = 6 + 14 * k;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  }

  // ------------------------------------------------------------------ for the tests
  private centre(el: HTMLElement) {
    const r = el.getBoundingClientRect(), c = this.root.getBoundingClientRect();
    return { x: r.left - c.left + r.width / 2, y: r.top - c.top + r.height / 2 };
  }

  /** On-screen boxes (column px) of the parts that show. */
  boxes() {
    const c = this.root.getBoundingClientRect();
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    const parts: [string, Element | null][] = [
      ['track', this.track], ['strip', this.strip], ['say', this.say], ['banner', this.banner], ['hint', this.hintEl],
      ['endCard', this.end.querySelector('.pl-tennis-card')], ['back', this.end.querySelector('button')],
    ];
    for (const [k, el] of parts) {
      if (!el || (el as HTMLElement).offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      out[k] = { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
    }
    return out;
  }

  /** Buttons she can press now (column px boxes). */
  buttons() {
    const c = this.root.getBoundingClientRect();
    return Array.from(this.root.querySelectorAll('button')).filter((b) => (b as HTMLElement).offsetParent !== null).map((b) => {
      const r = b.getBoundingClientRect();
      return { name: b.textContent?.trim() ?? '', x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
    });
  }

  dispose() {
    this.root.remove();
  }
}
