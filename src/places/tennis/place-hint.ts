// The "what do I touch?" layer for the tennis club, the school, the shoe store and the squishy shop (the same look as
// the town park's hint, src/places/town/park-ui.ts): a pulsing ring on the exact thing to touch, a ghost hand that
// shows the exact gesture on it (tap, hold, swipe or drag from A to B) when the step starts and again after a few
// seconds without progress (it goes the moment she does it), a big count at the top of the play rect, and a
// sparkle + word where a right touch landed. Never takes a touch. Column px everywhere (stage.width/height).
import './place-hint.css';

export type Gesture = 'tap' | 'hold' | 'swipe' | 'drag';
/** A spot on the screen (column px); r: the ring's radius (default 38). */
export interface Spot { x: number; y: number; r?: number }
export interface HintSpec {
  /** Where the thing to touch is now (read every frame), or null while it is not on screen. */
  at: () => Spot | null;
  gesture: Gesture;
  /** For 'swipe' and 'drag': where the finger goes, relative to the start (column px). */
  dx?: number;
  dy?: number;
  /** Seconds without progress before the hand comes back (default 3). */
  idle?: number;
  /** false: the ghost hand only, no ring (the ring is for one exact thing). */
  ring?: boolean;
  /** Show the hand at once (default after 0.35 s). */
  now?: boolean;
  /** false: the ring only, never the hand (a second thing to look at, like the target to aim for). */
  hand?: boolean;
  /** false: no hand when the step starts, only after `idle` seconds (the ring alone says it first). */
  first?: boolean;
}
type Box = { x: number; y: number; w: number; h: number };

export class PlaceHint {
  readonly root = document.createElement('div');
  private ringEl: HTMLDivElement;
  private handEl: HTMLDivElement;
  private tallyEl: HTMLDivElement;
  private spec: HintSpec | null = null;
  private t = 0;
  private quiet = 0;
  private handOn = false;
  private shownAt: Spot | null = null;

  constructor(parent: HTMLElement, private column: HTMLElement = parent) {
    const r = this.root;
    r.className = 'pl-hint';
    this.ringEl = document.createElement('div');
    this.ringEl.className = 'pl-hint-ring';
    this.ringEl.hidden = true;
    this.handEl = document.createElement('div');
    this.handEl.className = 'pl-hint-hand';
    this.handEl.hidden = true;
    this.handEl.textContent = '\u{1F446}';
    this.tallyEl = document.createElement('div');
    this.tallyEl.className = 'pl-hint-tally';
    this.tallyEl.hidden = true;
    r.append(this.ringEl, this.handEl, this.tallyEl);
    parent.insertBefore(r, parent.querySelector('.hud'));
  }

  /** What to touch now (null: nothing). A new spec starts the hand's clock again. */
  set(spec: HintSpec | null) {
    this.spec = spec;
    this.t = 0;
    this.quiet = 0;
    this.handOn = !!spec?.now;
    if (!spec) this.place(null);
  }

  /** Same spec as before? (callers set every frame without restarting the hand) */
  get current() {
    return this.spec;
  }

  /** She did it (or made progress): the hand goes now, the idle clock starts again. */
  done() {
    this.quiet = 0;
    this.handOn = false;
    this.handEl.hidden = true;
  }

  /** Every frame. */
  update(dt: number) {
    const s = this.spec;
    if (!s) return;
    this.t += dt;
    this.quiet += dt;
    if (!this.handOn && ((s.first !== false && this.t >= 0.35 && this.t - dt < 0.35) || this.quiet >= (s.idle ?? 3))) this.handOn = true;
    this.place(s.at());
  }

  private place(at: Spot | null) {
    const s = this.spec;
    this.shownAt = at;
    const ring = !!s && !!at && s.ring !== false;
    this.ringEl.hidden = !ring;
    this.handEl.hidden = !s || !at || !this.handOn || s.hand === false;
    if (!s || !at) return;
    const r = at.r ?? 38;
    if (ring) {
      this.ringEl.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      this.ringEl.style.setProperty('--r', `${r.toFixed(0)}px`);
      this.ringEl.dataset.kind = s.gesture;
    }
    if (this.handOn && s.hand !== false) {
      this.handEl.style.left = `${at.x.toFixed(1)}px`;
      this.handEl.style.top = `${at.y.toFixed(1)}px`;
      if (this.handEl.dataset.kind !== s.gesture) this.handEl.dataset.kind = s.gesture;
      this.handEl.style.setProperty('--dx', `${(s.dx ?? 0).toFixed(0)}px`);
      this.handEl.style.setProperty('--dy', `${(s.dy ?? (s.gesture === 'swipe' ? -150 : 0)).toFixed(0)}px`);
    }
  }

  /** A wrong touch: the ring on the right thing wobbles (never a sound, never a penalty). */
  wrong() {
    this.ringEl.classList.remove('wob');
    void this.ringEl.offsetWidth;
    this.ringEl.classList.add('wob');
    this.handOn = true;
  }

  /** The big count at the top of the play rect ("🎾 3 / 6"); null hides it. */
  tally(icon: string | null, done = 0, of = 0) {
    this.tallyEl.hidden = icon === null;
    if (icon === null) return;
    const html = `<i>${icon}</i><b>${done}</b><span>/ ${of}</span>`;
    if (this.tallyEl.innerHTML === html) return;
    const up = this.tallyEl.dataset.done !== undefined && Number(this.tallyEl.dataset.done) < done;
    this.tallyEl.innerHTML = html;
    this.tallyEl.dataset.done = String(done);
    if (up) { this.tallyEl.classList.remove('pop'); void this.tallyEl.offsetWidth; this.tallyEl.classList.add('pop'); }
  }

  /** Sparkles and a rising word where a right touch landed (column px). */
  good(x: number, y: number, word = '') {
    const b = document.createElement('div');
    b.className = 'pl-hint-good';
    b.style.left = `${x.toFixed(0)}px`;
    b.style.top = `${y.toFixed(0)}px`;
    b.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i>' + (word ? `<b>${word}</b>` : '');
    this.root.appendChild(b);
    window.setTimeout(() => b.remove(), 1000);
  }

  private boxOf(el: HTMLElement): Box | null {
    if (el.hidden) return null;
    const b = el.getBoundingClientRect(), c = this.column.getBoundingClientRect();
    return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height };
  }

  /** Tests: the ring's spot and box, whether the hand shows, the count. */
  describe() {
    return {
      on: !!this.spec,
      gesture: this.spec?.gesture ?? null,
      at: this.shownAt && !this.ringEl.hidden ? { ...this.shownAt } : this.shownAt ? { ...this.shownAt } : null,
      ring: this.boxOf(this.ringEl),
      hand: !this.handEl.hidden,
      tally: this.tallyEl.hidden ? null : this.tallyEl.textContent,
    };
  }

  dispose() {
    this.root.remove();
  }
}
