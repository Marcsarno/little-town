// Touch input: a floating joystick that appears under the thumb anywhere on the left 45% of the
// screen, and taps everywhere else (a quick touch on the left side that does not move is a tap too,
// so a hidden elf on the left can still be tapped). All positions are landscape game px.
import type { Stage } from './stage';

const ZONE = 0.45;      // left share of the screen that starts the joystick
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

  /** Joystick radius in game px (scales with the screen). */
  private get radius() {
    return Math.max(42, this.stage.height * 0.14);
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

  private down = (e: PointerEvent) => {
    e.preventDefault();
    const g = this.stage.toGame(e.clientX, e.clientY);
    if (this.capture) {
      this.capture.down(e.pointerId, g.x, g.y);
      return;
    }
    if (g.x < this.stage.width * ZONE && !this.sp) {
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
    b.width = b.height = r * 2 + 'px';
    b.transform = `translate(${sp.baseX - r}px, ${sp.baseY - r}px)`;
    this.knob.style.transform = `translate(${this.live.x * r}px, ${-this.live.y * r}px)`;
  }
}
