// The finger trail (the owner Dec 19: the swipe and scrub tasks were "not satisfying ... doesn't give good feedback"):
// while a task step wants a swipe, a scrub or a wipe, a soft glowing streak follows her finger on the screen and fades
// in about a third of a second; scrubbing that counts throws a few tiny sparkles off it, and a finished step gives one
// small star burst where the finger was. Drawn on its own see-through canvas over the game (it never takes a touch).

interface Pt { x: number; y: number; t: number }
interface Spark { x: number; y: number; vx: number; vy: number; t: number; life: number; hue: number }

const FADE_S = 0.34;    // seconds a bit of trail stays
/** (a test can hold the trail longer: window.__trailFade, seconds; the slow test renderer would miss it otherwise) */
const fade = () => ((window as unknown as { __trailFade?: number }).__trailFade ?? FADE_S);
const WIDTH = 22;       // CSS px, at its newest

export class FingerTrail {
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private pts: Pt[] = [];
  private sparks: Spark[] = [];
  private raf = 0;
  private armed = false;
  private down: number | null = null;
  private dpr = 1;

  constructor(private parent: HTMLElement = document.body) {
    this.canvas = Object.assign(document.createElement('canvas'), { className: 'finger-trail' });
    Object.assign(this.canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '40' });
    this.parent.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d')!;
    // the raw pointer, in screen pixels (so the trail sits exactly under the finger wherever the game's column is)
    window.addEventListener('pointerdown', this.onDown, { passive: true });
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerup', this.onUp, { passive: true });
    window.addEventListener('pointercancel', this.onUp, { passive: true });
  }

  /** A step that wants a swipe, a scrub or a wipe is on (true), or not. */
  arm(on: boolean) {
    this.armed = on;
    if (!on) this.down = null;
  }

  /** Scrubbing counted just now: a few sparkles off the newest bit of trail. */
  sparkle(n = 2) {
    const p = this.pts[this.pts.length - 1];
    if (!p) return;
    for (let k = 0; k < n; k++) this.spark(p.x, p.y, 0.45, 70);
  }

  /** A finished step: a small star burst where the finger is (or was last). */
  burst(at?: { x: number; y: number }) {
    const p = at ?? this.pts[this.pts.length - 1];
    if (!p) return;
    for (let k = 0; k < 14; k++) this.spark(p.x, p.y, 0.7, 190);
    this.kick();
  }

  dispose() {
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
  }

  // ------------------------------------------------------------------
  private onDown = (e: PointerEvent) => {
    if (!this.armed || this.down !== null) return;
    this.down = e.pointerId;
    this.add(e.clientX, e.clientY);
  };

  private onMove = (e: PointerEvent) => {
    if (!this.armed || this.down !== e.pointerId) return;
    this.add(e.clientX, e.clientY);
  };

  private onUp = (e: PointerEvent) => {
    if (this.down === e.pointerId) this.down = null;
  };

  private add(x: number, y: number) {
    const now = performance.now() / 1000;
    const last = this.pts[this.pts.length - 1];
    // fill long jumps so a fast stroke is still one smooth streak
    if (last && now - last.t < fade()) {
      const d = Math.hypot(x - last.x, y - last.y), n = Math.min(12, Math.floor(d / 10));
      for (let k = 1; k <= n; k++) this.pts.push({ x: last.x + ((x - last.x) * k) / (n + 1), y: last.y + ((y - last.y) * k) / (n + 1), t: now });
    }
    this.pts.push({ x, y, t: now });
    if (this.pts.length > 220) this.pts.splice(0, this.pts.length - 220);
    this.kick();
  }

  private spark(x: number, y: number, life: number, speed: number) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
    this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t: 0, life: life * (0.7 + Math.random() * 0.5), hue: [48, 330, 190, 140][Math.floor(Math.random() * 4)] });
  }

  private kick() {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private lastT = 0;
  private frame = () => {
    this.raf = 0;
    const now = performance.now() / 1000;
    const dt = this.lastT ? Math.min(0.05, now - this.lastT) : 1 / 60;
    this.lastT = now;
    const c = this.canvas, g = this.g;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
    if (c.width !== W || c.height !== H || dpr !== this.dpr) { c.width = W; c.height = H; this.dpr = dpr; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const FADE = fade();
    while (this.pts.length && now - this.pts[0].t > FADE) this.pts.shift();
    // the streak: a soft gold glow under a white core, thinner and fainter toward its tail
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i];
      const k = 1 - (now - b.t) / FADE;
      if (k <= 0) continue;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.strokeStyle = `rgba(255, 214, 102, ${0.35 * k})`;
      g.lineWidth = WIDTH * (0.45 + 0.55 * k) + 10;
      g.stroke();
      g.strokeStyle = `rgba(255, 255, 255, ${0.85 * k})`;
      g.lineWidth = WIDTH * (0.3 + 0.5 * k);
      g.stroke();
    }
    // sparkles: little four-point stars that drift up and fade
    for (const s of this.sparks) {
      s.t += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 60 * dt;
      const k = 1 - s.t / s.life;
      if (k <= 0) continue;
      const r = 3 + 5 * k;
      g.fillStyle = `hsla(${s.hue}, 95%, 70%, ${k})`;
      g.beginPath();
      g.moveTo(s.x, s.y - r);
      g.quadraticCurveTo(s.x, s.y, s.x + r, s.y);
      g.quadraticCurveTo(s.x, s.y, s.x, s.y + r);
      g.quadraticCurveTo(s.x, s.y, s.x - r, s.y);
      g.quadraticCurveTo(s.x, s.y, s.x, s.y - r);
      g.fill();
    }
    this.sparks = this.sparks.filter((s) => s.t < s.life);
    if (this.pts.length || this.sparks.length) this.kick();
    else this.lastT = 0;
  };
}

let one: FingerTrail | null = null;
/** The one finger trail of the page (made the first time it is asked for). */
export function fingerTrail() {
  return (one ??= new FingerTrail());
}
