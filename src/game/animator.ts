// One interface over two kinds of animation: a real GLB's AnimationMixer, and the placeholder's
// procedural clips. Both cross-fade between named clips and report when a one-shot clip ends.
import * as THREE from 'three';
import type { ClipInfo } from '../core/models';
import type { PlaceholderRig, Pose } from './placeholder';

export interface Animator {
  readonly current: string;
  has(name: string): boolean;
  /** Start a clip (no-op if it is already playing; the time scale is still updated). */
  play(name: string, fade: number, loop: boolean, timeScale?: number, phase?: number): void;
  /** How far through the current clip is (0..1; 0 if not known). */
  phase?(): number;
  /** True once a non-looping clip has reached its end. */
  done(): boolean;
  update(dt: number): void;
  /** The glTF clip behind a name (real models only). */
  sourceClip?(name: string): THREE.AnimationClip | null;
  /** Add (or replace) a clip by its name (real models only; used by the clip pack). */
  addClip?(clip: THREE.AnimationClip): void;
}

export class MixerAnimator implements Animator {
  current = '';
  private mixer: THREE.AnimationMixer;
  private clips = new Map<string, THREE.AnimationClip>();
  private action: THREE.AnimationAction | null = null;
  private finished = false;
  /**
   * The cross-fade: the clips on their way out with the share of the pose each had when it began, and how far it is.
   * three.js's own fades start every clip at its full weight, so a fade that began while another was still running
   * (a thumb wobbling on the stick: stand, walk, stand) jumped, and a clip that came back before it had faded out
   * began again from its first frame. Here a new fade starts from the pose as it is, and eases in and out.
   */
  private leaving = new Map<THREE.AnimationAction, number>();
  private fadeT = 0;
  private fadeLen = 0;

  constructor(model: THREE.Object3D, animations: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(model);
    for (const c of animations) {
      // accept Blender's "Armature|walk" style names too
      this.clips.set(c.name, c);
      const short = c.name.split('|').pop()!;
      if (!this.clips.has(short)) this.clips.set(short, c);
    }
    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.action) this.finished = true;
    });
  }

  has(name: string) {
    return this.clips.has(name);
  }

  sourceClip(name: string) {
    return this.clips.get(name) ?? null;
  }

  addClip(clip: THREE.AnimationClip) {
    this.clips.set(clip.name, clip);
  }

  /** `phase` (0..1): where in the clip to start (a step that goes on from the last one); left out: the start. */
  play(name: string, fade: number, loop: boolean, timeScale = 1, phase?: number) {
    if (name === this.current && this.action) {
      this.action.timeScale = timeScale;
      return;
    }
    const clip = this.clips.get(name);
    if (!clip) return;
    const next = this.mixer.clipAction(clip);
    const last = this.action;
    const from = new Map<THREE.AnimationAction, number>();
    if (last && fade > 0) {
      const k = this.fadeK();
      let rest = 1;
      for (const [a, w] of this.leaving) { const v = w * (1 - k); if (v > 0.001) { from.set(a, v); rest -= v; } else a.stop(); }
      from.set(last, Math.max(0, rest));
    } else {
      for (const a of this.leaving.keys()) if (a !== next) a.stop();
      if (last && last !== next) last.stop();
    }
    // (a loop that is still partly in the pose goes on from where it is)
    if (!(loop && phase === undefined && from.has(next) && next.loop === THREE.LoopRepeat)) {
      next.reset();
      if (phase !== undefined) next.time = (((phase % 1) + 1) % 1) * clip.duration;
    }
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    next.clampWhenFinished = !loop;
    next.timeScale = timeScale;
    next.enabled = true;
    this.back = from.get(next) ?? 0;
    from.delete(next);
    this.leaving = from;
    this.fadeT = 0;
    this.fadeLen = from.size ? fade : 0;
    this.action = next;
    this.current = name;
    this.finished = false;
    this.weigh();
    next.play();
  }

  /** The share the current clip already had when it was called back (0: a clip that was not playing). */
  private back = 0;

  private fadeK() {
    if (!(this.fadeLen > 0)) return 1;
    const x = Math.min(1, this.fadeT / this.fadeLen);
    return x * x * (3 - 2 * x);
  }

  private weigh() {
    const k = this.fadeK();
    this.action?.setEffectiveWeight(this.leaving.size ? this.back + (1 - this.back) * k : 1);
    for (const [a, w] of this.leaving) {
      if (k < 1) a.setEffectiveWeight(w * (1 - k));
      else a.stop();
    }
    if (k >= 1) this.leaving.clear();
  }

  phase() {
    const a = this.action;
    return a ? a.time / Math.max(1e-6, a.getClip().duration) : 0;
  }

  done() {
    return this.finished;
  }

  update(dt: number) {
    if (this.leaving.size) {
      this.fadeT += dt;
      this.weigh();
    }
    this.mixer.update(dt);
  }
}

interface Base { pos: THREE.Vector3; rot: THREE.Euler }

export class ProcAnimator implements Animator {
  current = '';
  private prev = '';
  private t = 0;
  private prevT = 0;
  private scale = 1;
  private prevScale = 1;
  private blend = 1;      // weight of the current clip
  private fade = 0.2;
  private loopNow = true;
  private base = new Map<THREE.Object3D, Base>();
  private a: Pose = new Map();
  private b: Pose = new Map();

  constructor(private rig: PlaceholderRig) {
    for (const o of Object.values(rig.parts)) this.base.set(o, { pos: o.position.clone(), rot: o.rotation.clone() });
  }

  has(name: string) {
    return name in this.rig.clips;
  }

  play(name: string, fade: number, loop: boolean, timeScale = 1) {
    if (name === this.current) {
      this.scale = timeScale;
      return;
    }
    if (!this.has(name)) return;
    this.prev = this.current;
    this.prevT = this.t;
    this.prevScale = this.scale;
    this.current = name;
    this.t = 0;
    this.scale = timeScale;
    this.loopNow = loop;
    this.fade = fade;
    this.blend = fade > 0 && this.prev ? 0 : 1;
  }

  done() {
    const c = this.rig.clips[this.current];
    return !!c && !this.loopNow && this.t >= c.dur;
  }

  private sample(name: string, t: number, loop: boolean, out: Pose) {
    out.clear();
    const c = this.rig.clips[name];
    if (!c) return;
    const tt = loop ? t % c.dur : Math.min(t, c.dur);
    c.fn(tt, (k, v) => out.set(k, v));
  }

  update(dt: number) {
    this.t += dt * this.scale;
    this.prevT += dt * this.prevScale;
    if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / Math.max(0.01, this.fade));
    this.sample(this.current, this.t, this.loopNow, this.a);
    if (this.blend < 1) this.sample(this.prev, this.prevT, true, this.b);
    else this.b.clear();
    for (const [o, base] of this.base) {
      o.position.copy(base.pos);
      o.rotation.copy(base.rot);
    }
    const w = this.blend;
    const keys = new Set([...this.a.keys(), ...this.b.keys()]);
    for (const key of keys) {
      const v = (this.a.get(key) ?? 0) * w + (this.b.get(key) ?? 0) * (1 - w);
      const dot = key.indexOf('.');
      const o = this.rig.parts[key.slice(0, dot)];
      if (!o) continue;
      switch (key.slice(dot + 1)) {
        case 'y': o.position.y += v; break;
        case 'rx': o.rotation.x += v; break;
        case 'ry': o.rotation.y += v; break;
        case 'rz': o.rotation.z += v; break;
      }
    }
  }
}

/** Clips that play once unless a sidecar says otherwise. */
const ONE_SHOT = new Set(['cheer', 'wave', 'pickup', 'caught', 'bark', 'jump']);

export function clipLoops(name: string, info: ClipInfo | undefined) {
  return info?.loop ?? !ONE_SHOT.has(name);
}
