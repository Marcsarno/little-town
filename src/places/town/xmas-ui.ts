// The DOM of the Christmas presents job (xmas.ts): the "🎁 1/3" chip in the top band, the "Thank you,
// Arianna!" bubble over a doorstep and the finish card (+2 stars) with its one big button in the thumb zone.
// Lives inside the town's own layer so the layout checks see it. Buttons act on pointerdown.
import './xmas.css';

export interface Box { x: number; y: number; w: number; h: number }

export class XmasUi {
  readonly root = document.createElement('div');
  private chip: HTMLDivElement;
  private bubble: HTMLDivElement;
  private card: HTMLDivElement;
  private ok: HTMLButtonElement;
  private bubbleT = 0;
  private onOk: (() => void) | null = null;

  constructor(parent: HTMLElement, private column: HTMLElement) {
    const r = this.root;
    r.className = 'pl-xmas';
    r.innerHTML = `
      <div class="pl-xmas-chip" hidden><i>🎁</i><span>0/3</span></div>
      <div class="pl-xmas-say" hidden></div>
      <div class="pl-xmas-card" hidden><div class="gifts">🎁🎁🎁</div><h2>Presents delivered!</h2><p>Merry Christmas, Arianna!</p><div class="stars">+2 ⭐</div></div>
      <button class="pl-xmas-ok lt-do" hidden><i>🎄</i><span>Hooray!</span></button>`;
    parent.appendChild(r);
    this.chip = r.querySelector('.pl-xmas-chip')!;
    this.bubble = r.querySelector('.pl-xmas-say')!;
    this.card = r.querySelector('.pl-xmas-card')!;
    this.ok = r.querySelector('.pl-xmas-ok')!;
    this.ok.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.press();
    });
  }

  /** The counter chip: "🎁 done/total" (null hides it). */
  setChip(done: number | null, total = 3) {
    this.chip.hidden = done === null;
    if (done === null) return;
    const span = this.chip.querySelector('span')!;
    const text = `${done}/${total}`;
    if (span.textContent !== text) {
      span.textContent = text;
      this.chip.classList.remove('pop');
      void this.chip.offsetWidth;
      this.chip.classList.add('pop');
    }
  }

  /** A bubble over a screen point (column px, the head or the doorstep); `moveTo` follows it each frame. */
  say(text: string, secs = 2.6) {
    this.bubble.textContent = text;
    this.bubble.hidden = false;
    this.bubbleT = secs;
    this.bubble.classList.remove('in');
    void this.bubble.offsetWidth;
    this.bubble.classList.add('in');
  }

  get saying() {
    return !this.bubble.hidden;
  }

  /** Put the bubble over (x, y) column px (the point under its tail), inside the play rect. */
  moveBubble(x: number, y: number, play: Box, width: number) {
    if (this.bubble.hidden) return;
    const w = this.bubble.offsetWidth, h = this.bubble.offsetHeight;
    let left = x - w / 2;
    left = Math.max(8, Math.min(width - 8 - w, left));
    let top = y - h - 12;
    top = Math.max(play.y + 4, Math.min(play.y + play.h - h - 4, top));
    this.bubble.style.left = `${left.toFixed(1)}px`;
    this.bubble.style.top = `${top.toFixed(1)}px`;
    this.bubble.style.setProperty('--tail', `${Math.max(16, Math.min(w - 16, x - left)).toFixed(1)}px`);
  }

  tick(dt: number) {
    if (this.bubble.hidden) return;
    this.bubbleT -= dt;
    this.bubble.classList.toggle('out', this.bubbleT < 0.25);
    if (this.bubbleT <= 0) this.bubble.hidden = true;
  }

  /** The finish card with its button; `done` runs when she presses it. */
  showCard(done: () => void) {
    this.card.hidden = false;
    this.ok.hidden = false;
    this.onOk = done;
  }

  get cardShown() {
    return !this.card.hidden;
  }

  /** Press the card's button (tests too). */
  press() {
    if (this.ok.hidden) return false;
    this.card.hidden = true;
    this.ok.hidden = true;
    const f = this.onOk;
    this.onOk = null;
    f?.();
    return true;
  }

  private box(el: Element): Box | null {
    if ((el as HTMLElement).hidden) return null;
    const b = el.getBoundingClientRect(), c = this.column.getBoundingClientRect();
    return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height };
  }

  boxes() {
    return { chip: this.box(this.chip), bubble: this.box(this.bubble), card: this.box(this.card), ok: this.box(this.ok), chipText: this.chip.hidden ? null : this.chip.textContent, bubbleText: this.bubble.hidden ? null : this.bubble.textContent };
  }

  dispose() {
    this.root.remove();
  }
}
