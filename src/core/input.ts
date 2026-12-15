// Touch input: a floating joystick that appears under the thumb anywhere in the lower half of the
// portrait column, and taps everywhere else (a quick touch in the lower half that does not move is
// a tap too, so a hidden elf low on the screen can still be tapped). HUD buttons stop their own
// touches, so the stick never starts on a button. All positions are column px (docs/PORTRAIT.md).
import type { Stage } from './stage';

const ZONE = 0.5;       // the joystick starts below this share of the column height
const TAP_SLOP = 12;    // px a tap may drift
const TAP_TIME = 300;   // ms a left-side touch may last and still be a tap

export interface Stick {
  x: number;  // -1..1, right positive
  y: number;  // -1..1, up (toward the top of the screen) positive
}

interface StickPointer {
  id: number;
  baseX: number;
  baseY: number;
  startX: number;
  startY: number;
  t0: number;
  moved: boolean;
}

/** Raw pointer handlers (game px) that take over from the joystick, e.g. during an activity. */
export interface Capture {
  down(id: number, x: number, y: number): void;
  move(id: number, x: number, y: number): void;
  up(id: number, x: number, y: number): void;
}

export class Input {
  /** Called for a tap at game px. */
  onTap: (x: number, y: number) => void = () => {};
  /** While set, every finger goes here (no joystick, no taps). */
  capture: Capture | null = null;
  private sp: StickPointer | null = null;
  private live: Stick = { x: 0, y: 0 };
  /** Set by the test hooks; wins over the finger while not null. */
  simulated: Stick | null = null;
  private base: HTMLDivElement;
  private knob: HTMLDivElement;

  constructor(private stage: Stage) {
    const el = stage.renderer.domElement;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', this.down, { passive: false });
    window.addEventListener('pointermove', this.move, { passive: false });
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.base = document.createElement('div');
    this.base.className = 'stick';
    this.knob = document.createElement('div');
    this.knob.className = 'stick-knob';
    this.base.appendChild(this.knob);
    stage.container.appendChild(this.base);
  }

  /** Joystick radius in column px: a kid's thumb on a portrait phone (58 px on 390 wide). */
  get radius() {
    return Math.max(46, Math.min(64, this.stage.width * 0.15));
  }

  /** Where the joystick is drawn (column px) while a finger holds it, else null. */
  get stickAt() {
    return this.sp ? { x: this.sp.baseX, y: this.sp.baseY, r: this.radius } : null;
  }

  get stick(): Stick {
    return this.simulated ?? this.live;
  }

  /** Forget any finger (scene changes, the game losing focus). */
  release() {
    this.sp = null;
    this.live = { x: 0, y: 0 };
    this.base.classList.remove('on');
  }

  /**
   * A finger that landed on the action button but slides (or landed on a label that had just changed) becomes the
   * joystick from where it landed (column px). No tap comes of it.
   */
  adopt(pointerId: number, x: number, y: number) {
    if (this.capture || this.sp) return;
    this.sp = { id: pointerId, baseX: x, baseY: y, startX: x, startY: y, t0: performance.now(), moved: true };
    this.live = { x: 0, y: 0 };
    this.base.classList.add('on');
    this.draw();
  }

  private down = (e: PointerEvent) => {
    e.preventDefault();
    const g = this.stage.toGame(e.clientX, e.clientY);
    if (this.capture) {
      this.capture.down(e.pointerId, g.x, g.y);
      return;
    }
    if (g.y >= this.stage.height * ZONE && g.y <= this.stage.height && g.x >= 0 && g.x <= this.stage.width && !this.sp) {
      this.sp = { id: e.pointerId, baseX: g.x, baseY: g.y, startX: g.x, startY: g.y, t0: performance.now(), moved: false };
      this.live = { x: 0, y: 0 };
      this.base.classList.add('on');
      this.draw();
      return;
    }
    this.onTap(g.x, g.y);
  };

  private move = (e: PointerEvent) => {
    if (this.capture) {
      const g = this.stage.toGame(e.clientX, e.clientY);
      this.capture.move(e.pointerId, g.x, g.y);
      return;
    }
    const sp = this.sp;
    if (!sp || e.pointerId !== sp.id) return;
    e.preventDefault();
    const g = this.stage.toGame(e.clientX, e.clientY);
    if (!sp.moved && Math.hypot(g.x - sp.startX, g.y - sp.startY) > TAP_SLOP) sp.moved = true;
    const r = this.radius;
    let dx = g.x - sp.baseX, dy = g.y - sp.baseY;
    const len = Math.hypot(dx, dy);
    if (len > r) {
      // floating stick: the base slides after the thumb so turning around is instant
      sp.baseX = g.x - (dx / len) * r;
      sp.baseY = g.y - (dy / len) * r;
      dx = (dx / len) * r;
      dy = (dy / len) * r;
    }
    this.live = { x: dx / r, y: -dy / r };
    this.draw();
  };

  private up = (e: PointerEvent) => {
    if (this.capture) {
      const g = this.stage.toGame(e.clientX, e.clientY);
      this.capture.up(e.pointerId, g.x, g.y);
      return;
    }
    const sp = this.sp;
    if (!sp || e.pointerId !== sp.id) return;
    const wasTap = !sp.moved && performance.now() - sp.t0 < TAP_TIME;
    this.release();
    if (wasTap) this.onTap(sp.startX, sp.startY);
  };

  private draw() {
    const sp = this.sp;
    if (!sp) return;
    const r = this.radius;
    const b = this.base.style;
    // the ring stays whole on screen (the base itself keeps its true place for the maths)
    const st = this.stage;
    const cx = Math.max(r, Math.min(st.width - r, sp.baseX));
    const cy = Math.max(r, Math.min(st.height - st.safe.bottom - r * 0.6, sp.baseY));
    b.width = b.height = r * 2 + 'px';
    b.transform = `translate(${cx - r}px, ${cy - r}px)`;
    this.knob.style.transform = `translate(${this.live.x * r + sp.baseX - cx}px, ${-this.live.y * r + sp.baseY - cy}px)`;
  }
}
