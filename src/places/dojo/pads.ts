// Bag time's own screen parts (docs/DOJO_COMBOS.md section 4, docs/PORTRAIT.md): the big picture pads in the
// thumb zone (laid out like her body, at least 72 px, 12 px apart, each acts the moment it is touched), the combo
// bar at the top of the play rect (the coach's call as big pictures that light up one by one, then fill left to
// right as she throws them), and the hint: a pulsing ring on the pad to tap and a ghost hand tapping it, the same
// look as the park's hint (src/places/town/park-ui.ts) but local to the gym.
import { MOVES, MOVE_PIC, PAD_SLOT, type MoveId, type PadId } from './combo';

export interface Box { x: number; y: number; w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }

const PAD_IDS: PadId[] = ['jab', 'hook', 'cross', 'kick', 'block'];
const GAP = 12;
const SIDE = 12;
const PAD_H = 86;
/** Room kept free bottom left for the way out (84 px button + its margin). */
const EXIT_W = 96;

export class Pads {
  readonly root = document.createElement('div');
  private pads = new Map<PadId, HTMLButtonElement>();
  private bar: HTMLDivElement;
  private ring: HTMLDivElement;
  private hand: HTMLDivElement;
  private ripple: HTMLDivElement;
  private tiles: HTMLDivElement[] = [];
  private shownPads = new Set<PadId>();
  private enabled = false;
  private hintPad: PadId | null = null;
  private hintHand = false;
  onPad: (id: PadId, x: number, y: number) => void = () => {};

  constructor(parent: HTMLElement) {
    const r = this.root;
    r.className = 'pl-dojo-padlayer';
    this.bar = document.createElement('div');
    this.bar.className = 'pl-dojo-combo';
    this.bar.hidden = true;
    r.appendChild(this.bar);
    for (const id of PAD_IDS) {
      const b = document.createElement('button');
      b.className = 'pl-dojo-pad';
      b.dataset.pad = id;
      b.hidden = true;
      b.style.setProperty('--c', MOVES[id === 'kick' ? 'kick' : id].color);
      this.setPadFace(b, id === 'kick' ? 'kick' : id);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.enabled) return;
        const c = this.root.getBoundingClientRect();
        this.touch(e.clientX - c.left, e.clientY - c.top);
        this.onPad(id, e.clientX - c.left, e.clientY - c.top);
      });
      r.appendChild(b);
      this.pads.set(id, b);
    }
    this.ripple = document.createElement('div');
    this.ripple.className = 'pl-dojo-ripple';
    this.ring = document.createElement('div');
    this.ring.className = 'pl-dojo-ghostring';
    this.ring.hidden = true;
    this.hand = document.createElement('div');
    this.hand.className = 'pl-dojo-ghosthand';
    this.hand.hidden = true;
    this.hand.textContent = '\u{1F446}';
    r.append(this.ripple, this.ring, this.hand);
    parent.appendChild(r);
  }

  private setPadFace(b: HTMLElement, m: MoveId) {
    const mv = MOVES[m];
    b.dataset.move = m;
    b.innerHTML = `<i class="pic">${MOVE_PIC[m]}</i><span>${mv.name}</span>${mv.num ? `<b class="num">${mv.num}</b>` : ''}<em class="new">New!</em>`;
  }

  // ------------------------------------------------------------------ pads
  /**
   * Lay the pads out in the thumb zone (column px): a place for every pad of the class (`slots`: two or three on
   * top, two below), so a pad never moves; only the ones she has (`have`) show.
   */
  layout(W: number, tz: Rect, slots: Set<PadId>, have: Set<PadId>) {
    this.shownPads = new Set(have);
    const top = PAD_IDS.filter((p) => PAD_SLOT[p].row === 0 && slots.has(p));
    const y0 = tz.y + 12;
    const place = (id: PadId, x: number, y: number, w: number) => {
      const b = this.pads.get(id)!;
      b.style.left = x + 'px';
      b.style.top = y + 'px';
      b.style.width = w + 'px';
      b.classList.toggle('narrow', w < 150);
      b.style.height = PAD_H + 'px';
    };
    const n = top.length;
    const wTop = (W - 2 * SIDE - (n - 1) * GAP) / Math.max(1, n);
    // top row in the order left, mid, right
    const order = (['left', 'mid', 'right'] as const).map((c) => top.find((p) => PAD_SLOT[p].col === c)).filter((p): p is PadId => !!p);
    order.forEach((id, i) => place(id, SIDE + i * (wTop + GAP), y0, wTop));
    const wHalf = (W - 2 * SIDE - GAP) / 2;
    const y1 = y0 + PAD_H + GAP;
    // the bottom row leaves the bottom-left corner to "✕ Leave" (the button map's way-out slot, docs/INTERACTION.md 0)
    const x1 = SIDE + EXIT_W, wLow = (W - x1 - SIDE - GAP) / 2;
    void wHalf;
    place('kick', x1, y1, wLow);
    place('block', x1 + wLow + GAP, y1, wLow);
    for (const [id, b] of this.pads) b.hidden = !have.has(id);
    this.drawHint();
  }

  /** Taps count only while she can play (not while the coach calls). */
  setEnabled(on: boolean) {
    this.enabled = on;
    this.root.classList.toggle('calling', !on);
  }

  get padsEnabled() {
    return this.enabled;
  }

  hide() {
    for (const b of this.pads.values()) b.hidden = true;
    this.shownPads.clear();
    this.hint(null);
    this.bar.hidden = true;
  }

  /** The Kick pad shows the kick that is wanted (round or front). */
  setKick(m: 'kick' | 'front') {
    const b = this.pads.get('kick')!;
    if (b.dataset.move !== m) this.setPadFace(b, m);
  }

  private bump(id: PadId, cls: string, ms: number) {
    const b = this.pads.get(id);
    if (!b) return;
    b.classList.remove(cls);
    void b.offsetWidth;
    b.classList.add(cls);
    setTimeout(() => b.classList.remove(cls), ms);
  }

  /** The right pad: a bright flash. */
  flash(id: PadId) {
    this.bump(id, 'ok', 380);
  }

  /** A wrong pad: a wobble (never a buzzer). */
  wobble(id: PadId) {
    this.bump(id, 'oops', 520);
  }

  /** A pad she just learnt: a "New!" badge and a pop. */
  markNew(id: PadId, on: boolean) {
    this.pads.get(id)?.classList.toggle('isnew', on);
  }

  /** The ring where her finger went down. */
  private touch(x: number, y: number) {
    const d = this.ripple;
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    d.classList.remove('go');
    void d.offsetWidth;
    d.classList.add('go');
  }

  // ------------------------------------------------------------------ the hint (the park's look)
  /** A pulsing ring on the pad to tap; with `hand` the ghost hand taps it too. null hides both. */
  hint(id: PadId | null, hand = false) {
    this.hintPad = id;
    this.hintHand = hand;
    this.drawHint();
  }

  private drawHint() {
    const id = this.hintPad;
    const b = id && this.shownPads.has(id) ? this.boxOf(this.pads.get(id)!) : null;
    this.ring.hidden = !b;
    this.hand.hidden = !b || !this.hintHand;
    for (const [k, el] of this.pads) el.classList.toggle('glow', !!b && k === id);
    if (!b) return;
    // on the picture of the pad, not its middle: the ring and the hand covered the word beside it ("Jab")
    const pic = this.pads.get(id!)!.querySelector('.pic');
    const pb = pic ? this.boxOf(pic as HTMLElement) : null;
    const x = pb ? pb.x + pb.w / 2 : b.x + b.w / 2, y = pb ? pb.y + pb.h / 2 : b.y + b.h / 2;
    this.ring.style.left = this.hand.style.left = x + 'px';
    this.ring.style.top = this.hand.style.top = y + 'px';
  }

  get hintShown() {
    return !this.ring.hidden;
  }

  get hintAt() {
    return this.ring.hidden ? null : { pad: this.hintPad, hand: !this.hand.hidden };
  }

  // ------------------------------------------------------------------ the combo bar
  /** Start a call: one empty tile per move (column px: the bar's top). */
  bar0(moves: MoveId[], top: number, W: number) {
    this.bar.hidden = false;
    this.bar.style.top = top + 'px';
    this.bar.innerHTML = '';
    this.tiles = [];
    const n = moves.length;
    const w = Math.min(78, (W - 20 - (n - 1) * 6) / n);
    this.bar.style.setProperty('--tw', w + 'px');
    moves.forEach((m, i) => {
      const t = document.createElement('div');
      t.className = 'tile';
      t.style.setProperty('--c', MOVES[m].color);
      t.innerHTML = `<i class="pic">${MOVE_PIC[m]}</i><span>${MOVES[m].name}</span><b class="q">?</b><b class="tick">✓</b>`;
      t.dataset.move = m;
      t.dataset.i = String(i);
      this.bar.appendChild(t);
      this.tiles.push(t);
    });
  }

  /** The coach calls move i: its tile pops in. */
  callTile(i: number) {
    const t = this.tiles[i];
    if (!t) return;
    t.classList.add('lit');
  }

  /** Memory mode: the pictures turn into "?" until she throws them. */
  hideTiles() {
    for (const t of this.tiles) t.classList.add('mem');
  }

  /** Her turn: tile i is the one to throw (pulses); all before it are done. */
  tileNow(i: number) {
    this.tiles.forEach((t, k) => {
      t.classList.add('lit');
      t.classList.toggle('now', k === i);
      t.classList.toggle('done', k < i);
    });
  }

  /** The whole combo done: the bar glows. */
  barDone(on: boolean) {
    this.bar.classList.toggle('alldone', on);
  }

  hideBar() {
    this.bar.hidden = true;
    this.bar.classList.remove('alldone');
  }

  get barShown() {
    return !this.bar.hidden;
  }

  /** The bar's tiles: their state (tests). */
  barState() {
    return this.tiles.map((t) => ({ move: t.dataset.move, lit: t.classList.contains('lit'), now: t.classList.contains('now'), done: t.classList.contains('done') }));
  }

  // ------------------------------------------------------------------ boxes (tests)
  boxOf(el: Element | null): Box | null {
    if (!el || (el as HTMLElement).hidden || (el as HTMLElement).offsetParent === null) return null;
    const r = el.getBoundingClientRect(), c = this.root.getBoundingClientRect();
    return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
  }

  /** Every pad showing: id, the move it shows, its box, whether it takes taps now. */
  padBoxes() {
    const out: { id: PadId; move: string; enabled: boolean; box: Box }[] = [];
    for (const [id, b] of this.pads) {
      const box = this.boxOf(b);
      if (box) out.push({ id, move: b.dataset.move ?? id, enabled: this.enabled, box });
    }
    return out;
  }

  barBox() {
    return this.boxOf(this.bar);
  }

  dispose() {
    this.root.remove();
  }
}
