// A character on the floor: its model (real GLB or placeholder), animation with cross-fades between
// the contract's clip names, facing, and simple scripted moves. Position lives on `object`
// (feet on the floor), yaw 0 = facing +Z.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { cloneModel, loadModel, type ClipInfo, type Sidecar } from '../core/models';
import { angleDelta, damp } from '../core/tween';
import { clipLoops, MixerAnimator, ProcAnimator, type Animator } from './animator';
import type { PlaceholderRig } from './placeholder';
import type { P2, World } from './collision';

const FADE = 0.2;
/** Highest playback rate for walk/run: past it the feet slide a little instead of buzzing. */
const MAX_RATE = 1.6;

interface Move {
  to: P2;
  speed: number;
  world: World | null;
  resolve: () => void;
  stuck: number;
}

/** How far people tip their chin up (radians): from 50 degrees above, a level head hides the face. */
const CHIN_UP = THREE.MathUtils.degToRad(15);
/** Characters whose head stays as animated. */
const NO_CHIN_UP: Record<string, true> = { baxter: true, gumdrop: true };

export class Actor {
  readonly object = new THREE.Group();
  yaw = 0;
  /** Clip used when standing still (idle, sit, sleep...). */
  rest = 'idle';
  private oneShot: { name: string; resolve: () => void } | null = null;
  private move: Move | null = null;
  /** Speed the actor is moving at (set by locomote). */
  speed = 0;
  /** A clip that replaces walk, run and standing still while something is carried in both arms (quests: `carry`); null = the usual clips. */
  carry: string | null = null;
  /** The head bone of a person, tipped chin-up a little so the face shows from the high camera. */
  private head: THREE.Object3D | null = null;
  private headRest = new THREE.Quaternion();
  private headTipped = false;
  /** Clips that keep the head as animated (lying down: no chin-up tip). */
  private flatHead = new Set(['sleep']);

  private constructor(readonly name: string, readonly model: THREE.Object3D, private anim: Animator, readonly sidecar: Sidecar) {
    this.object.name = 'actor_' + name;
    this.object.add(model);
    if (!(name in NO_CHIN_UP)) this.head = model.getObjectByName('head') ?? null;
    this.play('idle');
  }

  /** Load `models/<name>.glb`; if it is not there, build the placeholder instead. */
  static async create(name: string, height: number, placeholder: () => PlaceholderRig, defaults: Record<string, ClipInfo>): Promise<Actor> {
    const asset = await loadModel(name);
    if (asset) {
      const model = cloneModel(asset);
      const clips: Record<string, ClipInfo> = { ...defaults };
      for (const [clip, info] of Object.entries(asset.sidecar?.clips ?? {})) {
        clips[clip] = { ...info };
        if (info.speed !== undefined && !(info.speed > 0)) {
          // a ground speed must be positive: use its size (or the default) and say so
          console.warn(`[art] ${name}.json: clip "${clip}" has speed ${info.speed}; expected m/s > 0`);
          clips[clip].speed = Math.abs(info.speed) || defaults[clip]?.speed;
        }
      }
      const a = new Actor(name, model, new MixerAnimator(model, asset.animations), { height: asset.sidecar?.height ?? height, clips, seat_height: asset.sidecar?.seat_height });
      const missing = Object.keys(defaults).filter((c) => !a.anim.has(c));
      if (missing.length) console.warn(`[art] ${name}.glb has no clip(s): ${missing.join(', ')}`);
      return a;
    }
    const rig = placeholder();
    return new Actor(name, rig.root, new ProcAnimator(rig), { height, clips: defaults });
  }

  clip(name: string): ClipInfo {
    return this.sidecar.clips?.[name] ?? {};
  }

  get current() {
    return this.anim.current;
  }

  /**
   * Add clips to a real model (the clip pack, src/game/clip-pack.ts); `info` gives each one's loop
   * flag and `chinUp: false` for clips that keep the head as animated. Returns how many were added
   * (0 for a placeholder figure).
   */
  addClips(clips: THREE.AnimationClip[], info: Record<string, ClipInfo & { chinUp?: boolean }>) {
    if (!this.anim.addClip) return 0;
    const table = (this.sidecar.clips ??= {});
    for (const c of clips) {
      this.anim.addClip(c);
      const i = info[c.name] ?? {};
      table[c.name] = { ...table[c.name], loop: i.loop };
      if (i.chinUp === false) this.flatHead.add(c.name);
    }
    return clips.length;
  }

  /** Does the model have this clip? */
  has(name: string) {
    return this.anim.has(name);
  }

  /** Play a clip (falls back to idle if this model does not have it). */
  play(name: string, timeScale = 1, fade = FADE) {
    const n = this.anim.has(name) ? name : 'idle';
    this.anim.play(n, fade, clipLoops(n, this.clip(n)), timeScale);
  }

  /** Play a one-shot clip; resolves when it ends. Locomotion takes over again afterwards. */
  playOnce(name: string): Promise<void> {
    this.oneShot?.resolve();
    return new Promise((resolve) => {
      if (!this.anim.has(name)) return resolve();
      this.oneShot = { name, resolve };
      this.anim.play(name, FADE, false, 1);
    });
  }

  get busy() {
    return this.oneShot !== null;
  }

  /**
   * Pick idle / walk / run for a ground speed (m/s) and set the clip speed so the feet do not
   * slide (from the sidecar's `speed`). A one-shot clip keeps playing while standing still.
   */
  locomote(speed: number) {
    this.speed = speed;
    if (this.oneShot && speed < 0.05) return;
    if (this.oneShot) { this.oneShot.resolve(); this.oneShot = null; }
    const walk = this.clip('walk').speed ?? 1;
    if (this.carry && this.anim.has(this.carry)) {
      // carrying: the carry walk at the speed she moves, held still when she stops
      this.play(this.carry, speed < 0.05 ? 0 : Math.min(MAX_RATE, Math.max(0.5, speed / walk)));
      return;
    }
    const run = this.clip('run').speed ?? walk * 2.2;
    if (speed < 0.05) this.play(this.restClip());
    else if (speed < (walk + run) / 2) this.play('walk', Math.min(MAX_RATE, Math.max(0.5, speed / walk)));
    else this.play('run', Math.min(MAX_RATE, Math.max(0.7, speed / run)));
  }

  /**
   * The clip for standing still. A one-shot rest clip (Baxter's `sit`) is followed by its
   * `<name>_idle` loop when the model has one.
   */
  private restClip() {
    const loopName = this.rest + '_idle';
    if (!this.anim.has(loopName)) return this.rest;
    if (this.anim.current === loopName || (this.anim.current === this.rest && this.anim.done())) return loopName;
    return this.rest;
  }

  /** Turn toward a yaw at `rate` (1/s); returns the remaining angle. */
  turnTo(yaw: number, dt: number, rate = 12) {
    const d = angleDelta(this.yaw, yaw);
    this.yaw += d * damp(rate, dt);
    return Math.abs(d);
  }

  faceToward(x: number, z: number, dt: number, rate = 12) {
    const dx = x - this.object.position.x, dz = z - this.object.position.z;
    if (dx * dx + dz * dz > 1e-6) this.turnTo(Math.atan2(dx, dz), dt, rate);
  }

  /** Walk (or run) to a point; resolves on arrival or when blocked. Uses the world's colliders if given. */
  moveTo(x: number, z: number, speed: number, world: World | null = null): Promise<void> {
    this.move?.resolve();
    return new Promise((resolve) => {
      this.move = { to: { x, z }, speed, world, resolve, stuck: 0 };
    });
  }

  get moving() {
    return this.move !== null;
  }

  stop() {
    this.move?.resolve();
    this.move = null;
    this.locomote(0);
  }

  update(dt: number) {
    const m = this.move;
    if (m) {
      const p = this.object.position;
      const dx = m.to.x - p.x, dz = m.to.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.06) {
        this.stop();
      } else {
        const step = Math.min(dist, m.speed * dt);
        const pos = { x: p.x, z: p.z };
        if (m.world) m.world.move(pos, (dx / dist) * step, (dz / dist) * step);
        else { pos.x += (dx / dist) * step; pos.z += (dz / dist) * step; }
        const moved = Math.hypot(pos.x - p.x, pos.z - p.z);
        m.stuck = moved < step * 0.2 ? m.stuck + dt : 0;
        p.x = pos.x;
        p.z = pos.z;
        this.turnTo(Math.atan2(dx, dz), dt);
        this.locomote(m.speed);
        if (m.stuck > 0.5) this.stop();
      }
    }
    if (this.oneShot && this.anim.done()) {
      const s = this.oneShot;
      this.oneShot = null;
      s.resolve();
      if (this.speed < 0.05) this.play(this.restClip());
    }
    // Put the head back as the clip left it (a clip without a head track would otherwise keep
    // adding the tip), play the clip, then tip the chin up for the camera that looks down at her.
    if (this.head && this.headTipped) this.head.quaternion.copy(this.headRest);
    this.anim.update(dt);
    if (this.head) {
      this.headRest.copy(this.head.quaternion);
      this.headTipped = !this.flatHead.has(this.anim.current);
      if (this.headTipped) this.head.rotateX(-CHIN_UP);
    }
    this.object.rotation.y = this.yaw;
  }

  /**
   * Measured height for reports: the skinned bounding box at frame 0 of `idle` (on a copy, so the
   * live character is not disturbed). Placeholders are measured as they stand.
   */
  measureHeight() {
    const idle = this.anim.sourceClip?.('idle');
    let target = this.model;
    if (idle) {
      target = SkeletonUtils.clone(this.model);
      const mixer = new THREE.AnimationMixer(target);
      mixer.clipAction(idle).play();
      mixer.update(0);
    }
    target.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(target, true).getSize(new THREE.Vector3()).y;
  }
}
