// The quest camera kit (docs/QUESTS.md "The quest camera", quests 11 to 20): five named shots any scene can ask for,
// `dolly` (glide toward a subject), `orbit` (a slow part-circle round a subject), `crane` (rise and tilt), `pullback`
// (back and up to show everyone) and `slowmo` (time slows to about a quarter for under a second).
//
// The kit owns no camera. A scene hands it a rig (CamRig): the normal play view now, a way to show a pose, and its
// own rule for where a camera may be (walls, furniture, people). Every shot:
//   - eases in from the normal view and eases back out to it (smooth both ways, never a cut);
//   - runs 1 to 4 s in all; a tap (skip()) jumps to a short ease-out;
//   - hides the HUD while it runs (rig.hud) and always ends on the normal view (rig.show(null));
//   - keeps the camera where the rig's `safe` puts it (home: above the wall tops outside the subject's room, never
//     inside furniture or a person).
// Free of home-only code: the home (home.ts homeRig) and a place adapter (its own camera) call it the same way:
//   const cam = new QuestCam(rig);  cam.update(realDt) every frame;  await cam.orbit(subject, { deg: 60 });
//   scene time: dt * cam.timeScale (slowmo);  a tap while cam.active: cam.skip().
import * as THREE from 'three';

export interface CamPose {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  /** Lens shift (share of the picture height; the follow cameras put her below the middle). Shots use 0. */
  shift?: number;
}

export interface CamRig {
  /** The normal play view right now (read every frame: the follow camera may still be moving). */
  base(): CamPose;
  /** Show this pose exactly (null: the normal view again). */
  show(p: CamPose | null): void;
  /** Move a camera point out of walls, furniture and people (in place). `subject`: what the shot looks at. */
  safe?(pos: THREE.Vector3, subject: THREE.Vector3): void;
  /** Hide (true) or show the HUD and the quest strip. */
  hud?(hidden: boolean): void;
}

type Sub = THREE.Vector3 | (() => THREE.Vector3);
const at = (s: Sub) => (typeof s === 'function' ? s() : s).clone();
const smooth = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

/** Common options: `secs` the move itself (eases in and out are added: IN + secs + hold + OUT <= about 4 s). */
/** `stay`: at the end the shot holds its last picture (the promise resolves) until the next shot or release(): the next shot
 *  glides on from there, never back through the normal view (no sweep across an empty court between two shots). */
/*  `cut`: the shot starts at once on its first picture (a film cut), no glide in. */
interface ShotOpts { secs?: number; hold?: number; fov?: number; stay?: boolean; cut?: boolean }

/** Seconds of the ease from the normal view into a shot, and back out. */
const IN = 0.55, OUT = 0.6, SKIP_OUT = 0.3;

interface Shot {
  path: (u: number) => CamPose;
  subject: () => THREE.Vector3;
  secs: number;
  hold: number;
  t: number;
  /** 'in' | 'move' | 'held' (stay) | 'out'; out starts from `from`, in from `start` (or the normal view). */
  phase: 'in' | 'move' | 'held' | 'out';
  stay: boolean;
  start: CamPose | null;
  outT: number;
  outDur: number;
  from: CamPose | null;
  res: () => void;
  name: string;
}

export class QuestCam {
  /** Scene time runs at this rate (slowmo); scenes multiply their dt by it. */
  timeScale = 1;
  private shot: Shot | null = null;
  private slow: { t: number; secs: number; scale: number; res: () => void } | null = null;
  private tmp = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  /** Every move started (tests, the reels). */
  readonly log: string[] = [];

  constructor(private rig: CamRig) {}

  /** A move or a slowmo is on (the scene holds her still; a tap skips). */
  get active() {
    return (!!this.shot && this.shot.phase !== 'held') || !!this.slow;
  }

  get moveName() {
    return this.shot?.name ?? (this.slow ? 'slowmo' : null);
  }

  /** A tap: the move goes straight to a short ease back to the normal view; a slowmo ends. */
  skip() {
    const s = this.shot;
    // (a shot that stays goes straight to its last picture: a tap never drops it back to the normal view)
    if (s && s.stay && s.phase !== 'held') { s.phase = 'held'; s.res(); } else if (s && s.phase !== 'out' && s.phase !== 'held') this.beginOut(s, SKIP_OUT);
    if (this.slow) { this.slow.t = Math.max(this.slow.t, this.slow.secs); }
  }

  // ------------------------------------------------------------------ the five moves
  /**
   * Glide toward a subject: from `from` m away to `to` m away along the way from the subject to the normal camera
   * (or `dir`, a floor direction from the subject toward the camera), `height` m above the subject's level.
   */
  dolly(subject: Sub, o: ShotOpts & { from?: number; to?: number; height?: number; dir?: THREE.Vector3; lookY?: number } = {}) {
    const s0 = at(subject);
    const b = this.rig.base();
    const dir = (o.dir ?? new THREE.Vector3(b.pos.x - s0.x, 0, b.pos.z - s0.z)).setY(0).normalize();
    const from = o.from ?? 3.2, to = o.to ?? 1.6, h = o.height ?? 1.0, fov = o.fov ?? 40;
    return this.run('dolly', subject, o, (u, s) => {
      const d = from + (to - from) * u;
      return { pos: s.clone().addScaledVector(dir, d).setY(s.y + h * (0.6 + 0.4 * (d / from))), look: s.clone().setY(o.lookY ?? s.y), fov };
    });
  }

  /** A slow part-circle round a subject: `deg` degrees (sign: which way), `dist` m out, `height` m up. */
  orbit(subject: Sub, o: ShotOpts & { deg?: number; dist?: number; height?: number; startDeg?: number; lookY?: number } = {}) {
    const s0 = at(subject);
    const b = this.rig.base();
    const a0 = Math.atan2(b.pos.x - s0.x, b.pos.z - s0.z) + THREE.MathUtils.degToRad(o.startDeg ?? 0);
    const sweep = THREE.MathUtils.degToRad(o.deg ?? 60), r = o.dist ?? 2.6, h = o.height ?? 1.6, fov = o.fov ?? 42;
    return this.run('orbit', subject, o, (u, s) => {
      const a = a0 - sweep / 2 + sweep * u;
      return { pos: new THREE.Vector3(s.x + Math.sin(a) * r, s.y + h, s.z + Math.cos(a) * r), look: s.clone().setY(o.lookY ?? s.y), fov };
    });
  }

  /**
   * Rise and tilt: the camera goes from `y0` to `y1` (m above the floor) `dist` m from the subject (on the side of the
   * normal camera, or `dir`), while the look goes from `look0` to `look1` (heights at the subject).
   */
  crane(subject: Sub, o: ShotOpts & { y0?: number; y1?: number; look0?: number; look1?: number; dist?: number; dir?: THREE.Vector3 } = {}) {
    const s0 = at(subject);
    const b = this.rig.base();
    const dir = (o.dir ?? new THREE.Vector3(b.pos.x - s0.x, 0, b.pos.z - s0.z)).setY(0).normalize();
    const r = o.dist ?? 2.4, fov = o.fov ?? 50;
    const y0 = o.y0 ?? 0.9, y1 = o.y1 ?? 1.7, l0 = o.look0 ?? 0.9, l1 = o.look1 ?? 2.3;
    return this.run('crane', subject, o, (u, s) => ({
      pos: new THREE.Vector3(s.x + dir.x * r, y0 + (y1 - y0) * u, s.z + dir.z * r),
      look: new THREE.Vector3(s.x, l0 + (l1 - l0) * u, s.z),
      fov,
    }));
  }

  /** Slowly back and up from the first subject to show all of them (their middle, everyone in the picture). */
  pullback(subjects: () => THREE.Vector3[], o: ShotOpts & { dir?: THREE.Vector3; near?: number; far?: number; pitch?: number } = {}) {
    const all0 = subjects();
    const mid = () => { const all = subjects(); const m = new THREE.Vector3(); for (const p of all) m.add(p); return m.divideScalar(Math.max(1, all.length)); };
    const b = this.rig.base();
    const m0 = mid();
    const dir = (o.dir ?? new THREE.Vector3(b.pos.x - m0.x, 0, b.pos.z - m0.z)).setY(0).normalize();
    // far enough that the whole group fits: their spread plus a margin
    let spread = 0.6;
    for (const p of all0) spread = Math.max(spread, Math.hypot(p.x - m0.x, p.z - m0.z));
    const near = o.near ?? 1.4, far = o.far ?? Math.max(3.2, spread * 2.6 + 1.6), pitch = THREE.MathUtils.degToRad(o.pitch ?? 38), fov = o.fov ?? 44;
    const first = all0[0] ?? m0;
    return this.run('pullback', mid, o, (u, m) => {
      const d = near + (far - near) * u;
      const lookAt = first.clone().lerp(m, smooth(clamp01(u * 1.4)));
      return { pos: lookAt.clone().addScaledVector(dir, d * Math.cos(pitch)).setY(lookAt.y + 0.3 + d * Math.sin(pitch)), look: lookAt, fov };
    });
  }

  /** Time slows to `scale` for `secs` (eased down in 0.12 s, back up in 0.2 s); resolves when it is back to 1. */
  slowmo(secs = 0.8, scale = 0.25) {
    this.slow?.res();
    this.log.push('slowmo');
    return new Promise<void>((res) => (this.slow = { t: 0, secs: Math.min(1, secs), scale, res }));
  }

  /** Play goes on in a held (stay) shot: the HUD and the button back over its picture. */
  playOn() {
    if (this.shot?.phase === 'held') this.rig.hud?.(false);
  }

  /** A held (stay) shot eases back to the normal view. */
  release() {
    const s = this.shot;
    if (s && s.phase === 'held') this.beginOut(s, OUT);
  }

  // ------------------------------------------------------------------ running a shot
  private run(name: string, subject: Sub, o: ShotOpts, path: (u: number, s: THREE.Vector3) => CamPose) {
    this.shot?.res();
    // a shot on screen (held or not): the new one starts from that picture
    const start = this.shot && this.current ? { pos: this.current.pos.clone(), look: this.current.look.clone(), fov: this.current.fov, shift: this.current.shift } : null;
    this.log.push(name);
    const sub = () => at(subject);
    const secs = Math.max(0.6, Math.min(2.8, o.secs ?? 1.8));
    const hold = Math.max(0, Math.min(1.2, o.hold ?? 0.3));
    this.rig.hud?.(true);
    return new Promise<void>((res) => {
      this.shot = { path: (u) => path(u, sub()), subject: sub, secs, hold, t: 0, phase: o.cut ? 'move' : 'in', stay: !!o.stay, start, outT: 0, outDur: OUT, from: null, res, name };
    });
  }

  private beginOut(s: Shot, dur: number) {
    s.from = this.current ?? s.path(1);
    s.phase = 'out';
    s.outT = 0;
    s.outDur = dur;
  }

  /** The pose shown last frame. */
  private current: CamPose | null = null;

  /** Blend two poses, with a lift on the way so a line from outside a room into it clears the walls (rig.safe). */
  private blend(a: CamPose, b: CamPose, k: number, subject: THREE.Vector3): CamPose {
    const pos = this.tmp.pos.copy(a.pos).lerp(b.pos, k);
    const look = this.tmp.look.copy(a.look).lerp(b.look, k);
    const out: CamPose = { pos: pos.clone(), look: look.clone(), fov: a.fov + (b.fov - a.fov) * k, shift: (a.shift ?? 0) + ((b.shift ?? 0) - (a.shift ?? 0)) * k };
    this.rig.safe?.(out.pos, subject);
    return out;
  }

  /** Every frame, with REAL seconds (not slowed). */
  update(realDt: number) {
    const sl = this.slow;
    if (sl) {
      sl.t += realDt;
      const down = clamp01(sl.t / 0.12), up = clamp01((sl.t - sl.secs) / 0.2);
      this.timeScale = 1 + (sl.scale - 1) * smooth(down) * (1 - smooth(up));
      if (up >= 1) { this.timeScale = 1; this.slow = null; sl.res(); }
    }
    const s = this.shot;
    if (!s) return;
    s.t += realDt;
    const subject = s.subject();
    let pose: CamPose;
    if (s.phase === 'in') {
      const k = smooth(clamp01(s.t / IN));
      pose = this.blend(s.start ?? this.rig.base(), s.path(0), k, subject);
      if (s.t >= IN) { s.phase = 'move'; s.t = 0; }
    } else if (s.phase === 'move') {
      const u = smooth(clamp01(s.t / s.secs));
      pose = s.path(u);
      this.rig.safe?.(pose.pos, subject);
      if (s.t >= s.secs + s.hold) {
        if (s.stay) { s.phase = 'held'; s.res(); } else this.beginOut(s, OUT);
      }
    } else if (s.phase === 'held') {
      pose = s.path(1);
      this.rig.safe?.(pose.pos, subject);
    } else {
      s.outT += realDt;
      const k = smooth(clamp01(s.outT / s.outDur));
      pose = this.blend(s.from!, this.rig.base(), k, subject);
      if (k >= 1) {
        this.shot = null;
        this.current = null;
        this.rig.show(null);
        this.rig.hud?.(false);
        s.res();
        return;
      }
    }
    this.current = pose;
    this.rig.show(pose);
  }

  /** Stop at once (the scene goes away): the normal view, the HUD back, time at 1. */
  stop() {
    const s = this.shot, sl = this.slow;
    this.shot = null;
    this.slow = null;
    this.timeScale = 1;
    this.current = null;
    this.rig.show(null);
    this.rig.hud?.(false);
    s?.res();
    sl?.res();
  }

  describe() {
    return { active: this.active, move: this.moveName, timeScale: Math.round(this.timeScale * 100) / 100, log: this.log.slice(-12) };
  }
}
