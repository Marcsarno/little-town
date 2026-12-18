// The class's own screen, inside #game (the portrait column, docs/PORTRAIT.md). Few words, big pictures:
// in the top band (right of the HUD pills) her belt with its stripes; at the top of the play rect a strip
// with the step's name and a dot per step; under it Coach Rafa's speech bubble (or the teamwork meter in the
// friendly roll); a step card between steps; in the thumb zone one big thing at a time: the Bow button, the
// beat button with its closing ring, or the swipe arrow; the stripe card with one big button at the end.
import './style.css';
import { beltColor, belt as beltInfo, hex } from './data';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A kid's belt as a picture: the band, the knot, two tails; the black bar with white stripes on the right tail. */
export function beltSvg(beltId: string, stripes: number, w = 120) {
  const col = hex(beltColor(beltId));
  const bar = hex(beltInfo(beltId).bar);
  const edge = beltId === 'white' ? '#cfc3b4' : 'rgba(0,0,0,0.25)';
  const s = Array.from({ length: 4 }, (_, i) => `<rect x="${91 + i * 6.6}" y="34" width="4.4" height="17" rx="1" fill="${i < stripes ? '#ffffff' : 'rgba(255,255,255,0.1)'}" ${i < stripes ? 'class="on"' : ''}/>`).join('');
  return `<svg viewBox="0 0 130 56" width="${w}" height="${(w * 56) / 130}" aria-hidden="true">
    <rect x="3" y="6" width="124" height="16" rx="6" fill="${col}" stroke="${edge}" stroke-width="2"/>
    <path d="M58 18 L44 50 L58 52 L66 24 Z" fill="${col}" stroke="${edge}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M70 18 L88 52 L124 52 L82 16 Z" fill="${col}" stroke="${edge}" stroke-width="2" stroke-linejoin="round"/>
    <rect x="88" y="33" width="30" height="19" rx="2" fill="${bar}"/>
    ${s}
    <rect x="55" y="3" width="20" height="22" rx="6" fill="${col}" stroke="${edge}" stroke-width="2"/>
  </svg>`;
}

const ARROW_ROT: Record<string, number> = { up: 0, right: 90, down: 180, left: 270 };

export interface Box { x: number; y: number; w: number; h: number }

export class DojoUi {
  readonly root = document.createElement('div');
  private beltEl: HTMLDivElement;
  private strip: HTMLDivElement;
  private say: HTMLDivElement;
  private meter: HTMLDivElement;
  private banner: HTMLDivElement;
  private beat: HTMLButtonElement;
  private ring: HTMLDivElement;
  private arrow: HTMLDivElement;
  private btn: HTMLButtonElement;
  private hintEl: HTMLDivElement;
  private end: HTMLDivElement;
  private sayT = 0;
  private bannerT = 0;
  private ringT = 0;
  private ringD = 1;
  /** The coach's line now ('' when the bubble is hidden). */
  sayText = '';
  onButton: (id: string) => void = () => {};
  onBeat: () => void = () => {};

  private exitBtn!: HTMLButtonElement;

  constructor(container: HTMLElement) {
    const r = this.root;
    r.className = 'pl-dojo';
    r.innerHTML = `
      <div class="pl-dojo-belt"></div>
      <div class="pl-dojo-strip" hidden></div>
      <div class="pl-dojo-meter" hidden><i class="emo">🤝</i><div class="bar"><b></b></div><span></span></div>
      <div class="pl-dojo-say" hidden><i class="emo">🥋</i><span></span></div>
      <div class="pl-dojo-banner" hidden></div>
      <button class="pl-dojo-beat lt-do" hidden><div class="ring"></div><i class="emo"></i><span>Tap!</span></button>
      <div class="pl-dojo-arrow" hidden><div class="shaft"><i></i></div><b></b></div>
      <button class="pl-dojo-btn lt-do" hidden></button>
      <button class="pl-dojo-exit lt-exit" data-id="leave" aria-label="Leave"><i class="x">✕</i><span>Leave</span></button>
      <div class="pl-dojo-hint" hidden><i class="emo">👆</i></div>
      <div class="pl-dojo-end" hidden></div>`;
    const hud = container.querySelector('.hud');
    container.insertBefore(r, hud);
    const q = <T extends HTMLElement>(s: string) => r.querySelector(s) as T;
    this.beltEl = q('.pl-dojo-belt');
    this.strip = q('.pl-dojo-strip');
    this.say = q('.pl-dojo-say');
    this.meter = q('.pl-dojo-meter');
    this.banner = q('.pl-dojo-banner');
    this.beat = q('.pl-dojo-beat');
    this.ring = q('.pl-dojo-beat .ring');
    this.arrow = q('.pl-dojo-arrow');
    this.btn = q('.pl-dojo-btn');
    this.hintEl = q('.pl-dojo-hint');
    this.end = q('.pl-dojo-end');
    const press = (e: PointerEvent, f: () => void) => { e.preventDefault(); e.stopPropagation(); f(); };
    this.btn.addEventListener('pointerdown', (e) => press(e, () => this.onButton(this.btn.dataset.id ?? '')));
    this.beat.addEventListener('pointerdown', (e) => press(e, () => this.onBeat()));
    // the one way out (bottom left, from the first frame: docs/INTERACTION.md 0)
    this.exitBtn = q('.pl-dojo-exit');
    this.exitBtn.addEventListener('pointerdown', (e) => press(e, () => this.onButton('leave')));
    this.end.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b) press(e, () => this.onButton(b.dataset.id ?? ''));
    });
  }

  // ------------------------------------------------------------------ top band: her belt
  setBelt(beltId: string, stripes: number) {
    this.beltEl.innerHTML = beltSvg(beltId, stripes, 92);
    this.beltEl.dataset.belt = beltId;
    this.beltEl.dataset.stripes = String(stripes);
  }

  // ------------------------------------------------------------------ the strip
  setStrip(icon: string, title: string, steps: number, at: number) {
    this.strip.hidden = false;
    const dots = Array.from({ length: steps }, (_, i) => `<i class="${i < at ? 'done' : i === at ? 'now' : ''}"></i>`).join('');
    this.strip.innerHTML = `<i class="emo">${icon}</i><b>${esc(title)}</b><span class="dots">${dots}</span>`;
  }

  /** Bag time: the strip shows a star per combo of the class, lit as they are done. */
  setStripStars(icon: string, title: string, total: number, done: number) {
    this.strip.hidden = false;
    const stars = Array.from({ length: total }, (_, i) => `<i class="${i < done ? (i === done - 1 ? 'on pop' : 'on') : ''}">\u2B50</i>`).join('');
    this.strip.innerHTML = `<i class="emo">${icon}</i><b>${esc(title)}</b><span class="stars" data-done="${done}" data-total="${total}">${stars}</span>`;
  }

  /** The bubble sits under the combo bar (Bag time) or in its usual place. */
  sayLower(on: boolean) {
    this.say.classList.toggle('lower', on);
  }

  // ------------------------------------------------------------------ the coach's bubble
  speak(text: string, seconds = 2.8) {
    this.sayText = text;
    this.say.hidden = false;
    this.say.querySelector('span')!.textContent = text;
    this.say.classList.remove('in');
    void this.say.offsetWidth;
    this.say.classList.add('in');
    this.sayT = seconds;
  }

  // ------------------------------------------------------------------ the teamwork meter
  setMeter(k: number | null, label = '') {
    this.meter.hidden = k === null;
    this.say.classList.toggle('low', k !== null);
    if (k === null) return;
    (this.meter.querySelector('.bar b') as HTMLElement).style.width = Math.round(Math.max(0, Math.min(1, k)) * 100) + '%';
    this.meter.querySelector('span')!.textContent = label;
    this.meter.classList.toggle('full', k >= 1);
  }

  // ------------------------------------------------------------------ the step card
  showBanner(icon: string, title: string, line: string, seconds = 1.8) {
    this.banner.hidden = false;
    this.banner.innerHTML = `<div class="icon emo">${icon}</div><h2>${esc(title)}</h2>${line ? `<p>${esc(line)}</p>` : ''}`;
    this.banner.classList.remove('in');
    void this.banner.offsetWidth;
    this.banner.classList.add('in');
    this.bannerT = seconds;
  }

  get meterShown() {
    return !this.meter.hidden;
  }

  get bannerShown() {
    return !this.banner.hidden;
  }

  // ------------------------------------------------------------------ the big button (Bow, ...)
  button(id: string | null, icon = '', label = '') {
    this.btn.hidden = !id;
    if (!id) return;
    this.btn.dataset.id = id;
    this.btn.innerHTML = `<i class="emo">${icon}</i><span>${esc(label)}</span>`;
  }

  // ------------------------------------------------------------------ the beat button
  /** Show the beat button with a ring that closes on it in `d` seconds (game time); null hides it. */
  beatRing(icon: string | null, d = 1.6) {
    this.beat.hidden = icon === null;
    if (icon === null) return;
    (this.beat.querySelector('.emo') as HTMLElement).innerHTML = icon;
    this.ringT = 0;
    this.ringD = d;
    this.beat.classList.remove('hit', 'slow');
    if (d > 1.9) this.beat.classList.add('slow');
    this.drawRing();
  }

  beatHit() {
    this.beat.classList.remove('hit');
    void this.beat.offsetWidth;
    this.beat.classList.add('hit');
    this.ringT = this.ringD;
    this.drawRing();
  }

  private drawRing() {
    const k = Math.min(1, this.ringT / this.ringD);
    this.ring.style.transform = `scale(${(2.1 - 1.1 * k).toFixed(3)})`;
    this.ring.style.opacity = String(0.45 + 0.55 * k);
  }

  // ------------------------------------------------------------------ the swipe arrow
  showArrow(dir: string | null, word = '', big = false) {
    this.arrow.hidden = !dir;
    if (!dir) return;
    this.arrow.style.setProperty('--rot', ARROW_ROT[dir] + 'deg');
    this.arrow.querySelector('b')!.textContent = word;
    this.arrow.classList.toggle('big', big);
    this.arrow.dataset.dir = dir;
    this.arrow.classList.remove('in');
    void this.arrow.offsetWidth;
    this.arrow.classList.add('in');
  }

  // ------------------------------------------------------------------ hint hand
  hint(at: { x: number; y: number } | null, kind: 'tap' | 'swipe' = 'tap', dir = 'up') {
    this.hintEl.hidden = !at;
    if (!at) return;
    this.hintEl.style.left = at.x + 'px';
    this.hintEl.style.top = at.y + 'px';
    this.hintEl.dataset.kind = kind;
    this.hintEl.dataset.dir = dir;
  }

  get hintShown() {
    return !this.hintEl.hidden;
  }

  // ------------------------------------------------------------------ words that pop
  clearWords() {
    this.root.querySelectorAll('.pl-dojo-word').forEach((e) => e.remove());
  }

  /** A solid, outlined word centred at (x, y), wrapped and kept inside the column. */
  popWord(text: string, x: number, y: number, kind = '') {
    this.root.querySelectorAll('.pl-dojo-word').forEach((e) => e.remove());
    const w = document.createElement('div');
    w.className = 'pl-dojo-word ' + kind;
    w.textContent = text;
    w.style.top = y + 'px';
    this.root.appendChild(w);
    const W = this.root.clientWidth || window.innerWidth;
    const half = w.offsetWidth / 2;
    w.style.width = w.offsetWidth + 1 + 'px';   // keep its measured width (near the right edge it would shrink and wrap)
    w.style.left = Math.max(12 + half, Math.min(W - 12 - half, x)) + 'px';
    setTimeout(() => w.remove(), 1500);
  }

  // ------------------------------------------------------------------ the end card
  showEnd(v: { title: string; line: string; belt: string; stripes: number; take: number; graduation: boolean }) {
    this.hint(null);
    this.beatRing(null);
    this.showArrow(null);
    this.button(null);
    this.setMeter(null);
    this.strip.hidden = true;
    this.say.hidden = true;
    this.banner.hidden = true;
    this.end.hidden = false;
    this.end.innerHTML = `<div class="pl-dojo-card${v.graduation ? ' grad' : ''}">
        <h2>${esc(v.title)}</h2>
        <div class="bigbelt">${beltSvg(v.belt, v.stripes, 250)}</div>
        <p>${esc(v.line)}</p>
        <div class="take"><i class="emo">⭐</i><b>+${v.take}</b><span>stars for you!</span></div>
      </div>
`;
    // no other button at the end: the way out ("✕ Leave") calls her
    this.exitBtn.classList.add('call');
  }

  get endShown() {
    return !this.end.hidden;
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    if (this.sayT > 0) {
      this.sayT -= dt;
      if (this.sayT <= 0) { this.say.hidden = true; this.sayText = ''; }
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.banner.hidden = true;
    }
    if (!this.beat.hidden && this.ringT < this.ringD) {
      this.ringT += dt;
      this.drawRing();
    }
  }

  // ------------------------------------------------------------------ for the tests
  centre(el: Element) {
    const r = el.getBoundingClientRect(), c = this.root.getBoundingClientRect();
    return { x: r.left - c.left + r.width / 2, y: r.top - c.top + r.height / 2 };
  }

  private boxOf(el: Element | null): Box | null {
    if (!el || (el as HTMLElement).offsetParent === null) return null;
    const r = el.getBoundingClientRect(), c = this.root.getBoundingClientRect();
    return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
  }

  /** On-screen boxes (column px) of the parts that show. */
  boxes() {
    const out: Record<string, Box> = {};
    const parts: [string, Element | null][] = [
      ['belt', this.beltEl], ['strip', this.strip], ['say', this.say], ['meter', this.meter], ['banner', this.banner],
      ['beat', this.beat], ['arrow', this.arrow.querySelector('.shaft')], ['button', this.btn], ['hint', this.hintEl],
      ['endCard', this.end.querySelector('.pl-dojo-card')], ['back', this.exitBtn],
    ];
    for (const [k, el] of parts) {
      const b = this.boxOf(el);
      if (b) out[k] = b;
    }
    return out;
  }

  /** Buttons she can press now (column px boxes). */
  buttons() {
    return Array.from(this.root.querySelectorAll('button')).filter((b) => (b as HTMLElement).offsetParent !== null).map((b) => ({ name: b.textContent?.trim() || 'beat', ...this.boxOf(b)! }));
  }

  /** Font sizes (px) of the words that show. */
  fonts() {
    const f = (s: string) => { const e = this.root.querySelector(s) as HTMLElement | null; return e && e.offsetParent !== null ? parseFloat(getComputedStyle(e).fontSize) : null; };
    return { strip: f('.pl-dojo-strip b'), say: f('.pl-dojo-say span'), banner: f('.pl-dojo-banner p'), button: f('.pl-dojo-btn span'), beat: f('.pl-dojo-beat span'), arrow: f('.pl-dojo-arrow b'), meter: f('.pl-dojo-meter span'), end: f('.pl-dojo-end p') };
  }

  dispose() {
    this.root.remove();
  }
}
