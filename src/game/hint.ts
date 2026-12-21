// The one hint system for every thing she does with her finger (docs/INTERACTION.md "Task hints"): the father
// watched her play and said "sometimes you don't know what to tap or what to do ... it's not self-explanatory",
// and "not good enough visual indicators". So every task step shows, without reading:
// - a pulsing ring ON the exact thing to touch (it follows the thing every frame);
// - a ghost hand that does the gesture on it (tap, hold, rub back and forth, swipe, drag from A to B) at the start
//   of the step and again after IDLE seconds without progress; it goes the moment she does the right thing;
// - the task's progress, big, in the thumb zone (a row of pictures that fill in, or a filling bar);
// - an answer to every touch: a pop of sparkles and a rising number for a right one, a soft wobble of the ring
//   (and the hand again) for a wrong one; never silent, never a punishment;
// - a caption of at most four words beside the ring, never the only instruction.
// DOM only (a layer in the portrait column, no touches: pointer-events none), so it costs no draw calls.
// Used by the station runner (src/game/stations/system.ts) for every activity and quest station; a place can make
// its own `new Hint(container)` and drive it the same way.
import './hint.css';

export type HintGesture = 'tap' | 'hold' | 'rub' | 'swipe' | 'drag';

/** A box in column px (y down). */
export interface HintBox { x: number; y: number; w: number; h: number }

export interface HintSpec {
  /** Where the thing to touch is now (column px), read every frame; null hides the ring and the hand. */
  target: () => HintBox | null;
  gesture: HintGesture;
  /** swipe: the direction on screen (unit, y down). */
  dir?: { x: number; y: number };
  /** drag: where the thing goes (column px), read every frame. */
  to?: () => { x: number; y: number } | null;
  /** At most four words, shown beside the ring. */
  caption?: string;
}

/** The task's count: `of` pictures, `done` of them filled in. */
export interface HintTally { icon: string; of: number; done: number }

/** Seconds without progress before the ghost hand shows the gesture again. */
export const IDLE = 3;
/** The hand waits this long at the start of a step: none (the father: "there's nothing telling you to do it"; the
 * ring, the caption and the hand are there from the first frame of every step). */
const LEAD = 0;

const RING_MIN = 64, RING_MAX = 150;

export class Hint {
  private root: HTMLDivElement;
  private ring: HTMLDivElement;
  private hand: HTMLDivElement;
  private handIcon: HTMLElement;
  private cap: HTMLDivElement;
  private tallyEl: HTMLDivElement;
  private meterEl: HTMLDivElement;
  private meterFill: HTMLDivElement;
  private spec: HintSpec | null = null;
  private t = 0;
  private idle = 0;
  /** No right touch yet in this step: the hand shows it from the start. */
  private fresh = true;
  private anim: Animation | null = null;
  private animKey = '';
  private tally: HintTally | null = null;
  private meter: number | null = null;
  private wobbleT = 0;
  private capW = 0;
  /** The big button is doing the step (src/game/stations/system.ts): the hand sits on this point (column px). */
  private fingerAt: { x: number; y: number } | null = null;
  /** For the tests: how often each answer was given. */
  readonly counts = { good: 0, wrong: 0, demos: 0 };

  /** `play`: the play rect (docs/PORTRAIT.md), so the caption never goes into the top band. */
  constructor(private container: HTMLElement, private play: () => HintBox = () => ({ x: 0, y: 110, w: container.clientWidth, h: 500 })) {
    const r = (this.root = document.createElement('div'));
    r.className = 'hint';
    r.innerHTML = `
      <div class="hint-ring" hidden><i></i></div>
      <div class="hint-cap" hidden></div>
      <div class="hint-hand" hidden><i class="emo">👆</i></div>
      <div class="hint-meter" hidden><div class="hint-fill"></div><i class="emo">✨</i></div>
      <div class="hint-tally" hidden></div>`;
    container.appendChild(r);
    this.ring = r.querySelector('.hint-ring')!;
    this.hand = r.querySelector('.hint-hand')!;
    this.handIcon = this.hand.querySelector('i')!;
    this.cap = r.querySelector('.hint-cap')!;
    this.tallyEl = r.querySelector('.hint-tally')!;
    this.meterEl = r.querySelector('.hint-meter')!;
    this.meterFill = r.querySelector('.hint-fill')!;
  }

  /** A new thing to do (a new step): the ring goes on it and the hand shows the gesture. */
  show(spec: HintSpec) {
    this.spec = spec;
    this.t = 0;
    this.idle = 0;
    this.fresh = true;
    this.animKey = '';
    this.cap.textContent = spec.caption ?? '';
    this.capW = 0;
    this.cap.hidden = !spec.caption;
    this.ring.dataset.kind = spec.gesture;
    this.place();
  }

  /** Nothing to touch now (a reaction plays, the task ended). The tally and meter stay until `end()`. */
  clear() {
    this.fingerAt = null;
    this.spec = null;
    this.ring.hidden = true;
    this.cap.hidden = true;
    this.stopHand();
  }

  /** The task is over: everything goes. */
  end() {
    this.clear();
    this.setTally(null);
    this.setMeter(null);
  }

  /** She touched the right thing (a hold goes on, a rub makes progress): the hand goes, the idle clock restarts. */
  touched() {
    this.fresh = false;
    this.idle = 0;
    if (!this.fingerAt) this.stopHand();
  }

  /**
   * The big button does the step: the ghost hand rides the button's own finger on the thing (the brush scrubbing,
   * the sponge on Baxter), so what she sees is what the button does. null: back to the ordinary hint.
   */
  finger(at: { x: number; y: number } | null) {
    const was = !!this.fingerAt;
    this.fingerAt = at ? { ...at } : null;
    if (!at && was) {
      this.handIcon.style.transform = '';
      this.handIcon.style.opacity = '';
      this.stopHand();
    }
    this.place();
  }

  /** A right touch landed: sparkles pop at (x, y) (default: the ring) with an optional rising word or number. */
  good(x?: number, y?: number, label?: string) {
    this.touched();
    this.counts.good++;
    const b = this.spec?.target() ?? null;
    const px = x ?? (b ? b.x + b.w / 2 : null), py = y ?? (b ? b.y + b.h / 2 : null);
    if (px === null || py === null) return;
    const pop = document.createElement('div');
    pop.className = 'hint-pop';
    pop.style.left = px + 'px';
    pop.style.top = py + 'px';
    const bits = ['✦', '✧', '★', '✦', '✧', '★', '✦'];
    pop.innerHTML = bits.map((s, i) => {
      const a = (i / bits.length) * Math.PI * 2 + Math.random() * 0.5;
      const d = 34 + Math.random() * 22;
      return `<b style="--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px;--c:${['#ffd34d', '#ff8fb1', '#8fd8ff'][i % 3]}">${s}</b>`;
    }).join('') + (label ? `<em>${label}</em>` : '');
    this.root.appendChild(pop);
    setTimeout(() => pop.remove(), 1000);
  }

  /** A touch in the wrong place: the ring on the right thing wobbles and the hand shows it again at once. */
  wrong() {
    this.counts.wrong++;
    this.wobbleT = 0.5;
    this.ring.classList.remove('wobble');
    void this.ring.offsetWidth;
    this.ring.classList.add('wobble');
    this.fresh = true;
    this.t = Math.max(this.t, LEAD);
    this.animKey = '';
  }

  /** The task's count (pictures that fill in), or null. */
  setTally(t: HintTally | null) {
    const was = this.tally;
    this.tally = t ? { ...t } : null;
    this.tallyEl.hidden = !t;
    if (!t) return;
    const many = t.of > 5;
    const key = `${t.icon}|${t.of}|${t.done}`;
    if (this.tallyEl.dataset.key === key) return;
    this.tallyEl.dataset.key = key;
    this.tallyEl.classList.toggle('many', many);
    this.tallyEl.dataset.n = String(t.of);
    this.tallyEl.innerHTML = many
      ? `<i class="emo">${t.icon}</i><span><b>${t.done}</b> / ${t.of}</span>`
      : Array.from({ length: t.of }, (_, i) => `<i class="emo ${i < t.done ? 'on' : ''}${was && i === t.done - 1 && was.done < t.done ? ' new' : ''}">${t.icon}</i>`).join('');
    if (was && t.done > was.done) {
      this.tallyEl.classList.remove('bump');
      void this.tallyEl.offsetWidth;
      this.tallyEl.classList.add('bump');
    }
  }

  /** A filling bar 0..1 (rubbing, wiping, holding), or null. */
  setMeter(k: number | null) {
    this.meter = k;
    this.meterEl.hidden = k === null;
    if (k === null) return;
    const v = Math.max(0, Math.min(1, k));
    this.meterFill.style.width = `${Math.round(v * 100)}%`;
    this.meterEl.classList.toggle('full', v >= 0.999);
  }

  /** Every frame (game time). */
  update(dt: number) {
    this.t += dt;
    this.idle += dt;
    if (this.wobbleT > 0) {
      this.wobbleT -= dt;
      if (this.wobbleT <= 0) this.ring.classList.remove('wobble');
    }
    this.place();
  }

  private place() {
    const s = this.spec;
    const b = s?.target() ?? null;
    if (!s || !b) {
      this.ring.hidden = true;
      this.cap.hidden = true;
      this.stopHand();
      return;
    }
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const d = Math.max(RING_MIN, Math.min(RING_MAX, Math.max(b.w, b.h) * 0.9));
    this.ring.hidden = false;
    this.ring.style.left = cx + 'px';
    this.ring.style.top = cy + 'px';
    this.ring.style.setProperty('--d', d + 'px');
    // while her finger is working the ring and the words step back, so she sees the plate she scrubs and not a circle on it
    const working = !this.fresh && this.idle < 0.7 && (s.gesture === 'rub' || s.gesture === 'hold' || s.gesture === 'drag');
    this.ring.style.opacity = this.cap.style.opacity = working ? '0' : '';
    if (s.caption) {
      // above the ring, or below it when the top of the play area is near; kept inside the column
      const pr = this.play();
      const W = pr.x * 2 + pr.w;
      // never over what somebody is saying: under the ring then
      const say = this.container.querySelector<HTMLElement>('.q-say:not([hidden])');
      const sayEnd = say ? say.getBoundingClientRect().bottom - this.container.getBoundingClientRect().top : 0;
      const above = cy - d / 2 - 46 > Math.max(pr.y, sayEnd - 8);
      this.cap.hidden = false;
      if (!this.capW) this.capW = this.cap.offsetWidth;   // once per caption (a layout read)
      const half = Math.min(W / 2 - 6, (this.capW || 140) / 2 + 6);
      this.cap.style.left = Math.max(half, Math.min(W - half, cx)) + 'px';
      this.cap.style.top = (above ? cy - d / 2 - 12 : cy + d / 2 + 12) + 'px';
      this.cap.dataset.side = above ? 'above' : 'below';
    }
    const f = this.fingerAt;
    if (f) {
      // the button's finger: the hand pressed on it, moving with it (no demo loop)
      if (this.animKey !== 'finger') {
        this.anim?.cancel();
        this.anim = null;
        this.animKey = 'finger';
        this.handIcon.style.transform = 'translate(0px, 0px) scale(0.86)';
        this.handIcon.style.opacity = '1';
      }
      this.hand.hidden = false;
      this.hand.dataset.kind = 'finger';
      this.hand.style.left = f.x + 'px';
      this.hand.style.top = f.y + 'px';
      return;
    }
    const show = (this.fresh && this.t >= LEAD) || this.idle >= IDLE;
    if (!show) { this.stopHand(); return; }
    this.hand.hidden = false;
    this.hand.style.left = cx + 'px';
    this.hand.style.top = cy + 'px';
    this.hand.dataset.kind = s.gesture;
    // the gesture, played on the thing (restarted when the gesture or its size changes a lot)
    const to = s.gesture === 'drag' ? s.to?.() ?? null : null;
    const dir = s.dir ?? { x: 0, y: -1 };
    const key = `${s.gesture}|${Math.round(d / 20)}|${to ? Math.round((to.x - cx) / 20) + ',' + Math.round((to.y - cy) / 20) : ''}|${dir.x.toFixed(1)},${dir.y.toFixed(1)}`;
    if (key !== this.animKey) {
      this.animKey = key;
      this.anim?.cancel();
      this.anim = this.handIcon.animate(frames(s.gesture, d, dir, to ? { x: to.x - cx, y: to.y - cy } : null), {
        duration: s.gesture === 'hold' ? 1800 : s.gesture === 'drag' ? 1700 : s.gesture === 'swipe' ? 1300 : s.gesture === 'rub' ? 1400 : 1100,
        iterations: Infinity,
        easing: 'ease-in-out',
      });
      this.counts.demos++;
    }
  }

  private stopHand() {
    if (this.fingerAt) return;
    if (this.hand.hidden) return;
    this.hand.hidden = true;
    this.anim?.cancel();
    this.anim = null;
    this.animKey = '';
  }

  /** For the tests and pictures. */
  describe() {
    const box = (e: HTMLElement) => {
      if (e.hidden) return null;
      const r = e.getBoundingClientRect(), o = this.container.getBoundingClientRect();
      return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
    };
    return {
      on: !!this.spec,
      gesture: this.spec?.gesture ?? null,
      caption: this.spec?.caption ?? null,
      ring: this.ring.hidden ? null : { x: parseFloat(this.ring.style.left), y: parseFloat(this.ring.style.top), d: parseFloat(this.ring.style.getPropertyValue('--d')) },
      hand: this.hand.hidden ? null : { x: parseFloat(this.hand.style.left), y: parseFloat(this.hand.style.top), kind: this.hand.dataset.kind },
      finger: this.fingerAt ? { ...this.fingerAt } : null,
      tally: this.tally ? { ...this.tally, box: box(this.tallyEl) } : null,
      meter: this.meter,
      meterBox: box(this.meterEl),
      counts: { ...this.counts },
    };
  }

  dispose() {
    this.anim?.cancel();
    this.root.remove();
  }
}

/** The ghost hand's keyframes for a gesture (offsets in px from the thing's middle; the fingertip is the anchor). */
function frames(g: HintGesture, d: number, dir: { x: number; y: number }, to: { x: number; y: number } | null): Keyframe[] {
  const at = (x: number, y: number, s = 1, o = 1) => ({ transform: `translate(${x}px, ${y}px) scale(${s})`, opacity: o });
  switch (g) {
    case 'tap':
      return [at(14, 30, 1, 0.55), at(6, 12, 1, 1), at(0, 0, 0.86, 1), at(4, 8, 1, 1), at(0, 0, 0.86, 1), at(6, 14, 1, 1), at(14, 30, 1, 0.55)];
    case 'hold':
      return [at(10, 26, 1, 0), { ...at(0, 0, 0.86, 1), offset: 0.2 }, { ...at(0, 0, 0.82, 1), offset: 0.8 }, at(10, 26, 1, 0)];
    case 'rub': {
      const r = Math.max(26, Math.min(60, d * 0.4));
      return [at(0, 0, 0.9, 0), at(-r, 4, 0.9, 1), at(r, -4, 0.9, 1), at(-r, 6, 0.9, 1), at(r, -2, 0.9, 1), at(0, 0, 0.9, 0)];
    }
    case 'swipe': {
      const L = 110;
      return [at(0, 0, 1, 0), { ...at(0, 0, 0.88, 1), offset: 0.15 }, { ...at(dir.x * L, dir.y * L, 0.88, 1), offset: 0.7 }, at(dir.x * L * 1.1, dir.y * L * 1.1, 1, 0)];
    }
    case 'drag': {
      const t = to ?? { x: 0, y: -100 };
      return [at(0, 0, 1, 0), { ...at(0, 0, 0.88, 1), offset: 0.15 }, { ...at(t.x, t.y, 0.88, 1), offset: 0.75 }, at(t.x, t.y, 1, 0)];
    }
  }
}
