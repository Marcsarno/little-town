// A character on the floor: its model (real GLB or placeholder), animation with cross-fades between
// the contract's clip names, facing, and simple scripted moves. Position lives on `object`
// (feet on the floor), yaw 0 = facing +Z.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { cloneModel, loadModel, type ClipInfo, type Sidecar } from '../core/models';
import { angleDelta, damp } from '../core/tween';
import { clipLoops, MixerAnimator, ProcAnimator, type Animator } from './animator';
import { CLEAN_OWN_CLIPS, GUARD_BONES, guardFor, guardOwnClip, type Guard } from './clip-pack';
import { canBeSeen, FollowThrough, gaze, Gaze, type Gazer } from './follow-through';
import type { PlaceholderRig } from './placeholder';
import type { P2, World } from './collision';

const FADE = 0.2;
/** Highest playback rate for walk/run: past it the feet slide a little instead of buzzing. */
const MAX_RATE = 1.6;
/**
 * Steps go on through a change of gait: the clips that are a walk or a run, and where in each one the left foot is
 * furthest in front (a share of the clip; measured on all 21 bodies: walk 0.46 to 0.52, run 0.38 to 0.41).
 */
const GAIT: Record<string, number> = { walk: 0.49, run: 0.39, carry: 0.49, carry_far: 0.49 };
/** The same for the dog (when his left front paw comes down). */
const DOG_GAIT: Record<string, number> = { walk: 0.25, trot: 0, run: 0.49 };
/** Setting off from standing begins as one foot passes the other (a quarter cycle before it is furthest in front). */
const SET_OFF = -0.27;
/** Clips done lying down or carried by something: no lean, no swing of its own. */
const OFF_FEET = new Set(['drive', 'swing_sit', 'slide_sit', 'seiza', 'breakfall_back', 'roll_forward', 'shrimp', 'bridge', 'flop', 'flop_up', 'sleep_sit']);
const FADE_GAIT = 0.24, FADE_START = 0.16, FADE_STOP = 0.28;

interface Move {
  to: P2;
  speed: number;
  world: World | null;
  resolve: () => void;
  stuck: number;
  /** The speed now (it starts slower and gets up to `speed`). */
  v?: number;
}

/**
 * The chin tip for a camera that looks down at a person's face. From 52 degrees above (the home
 * follow camera) a level head hides the mouth, so the head tips up to that camera by CHIN_UP_MAX.
 * It used to be a constant 15 degrees for every person in every clip, which in profile, from
 * behind and from any level camera (the clip viewer, the dojo, a close-up) read as everybody
 * always looking up at something. Now it follows the camera that last drew the person: nothing
 * while the camera is less than CHIN_EL0 above the head or she is side-on or turned away from it
 * (CHIN_FACE0), all of it from CHIN_EL1 up when she faces it within about 45 degrees (CHIN_FACE1),
 * eased in between and over time. CHIN_UP_MAX = 0 turns it off.
 */
const CHIN_UP_MAX = THREE.MathUtils.degToRad(15);
/** Arianna's face is modelled upright (the others still lean back a little), so hers tips further to show the same smile. */
const CHIN_UP_ARIANNA = THREE.MathUtils.degToRad(20);
const CHIN_EL0 = THREE.MathUtils.degToRad(24);
const CHIN_EL1 = THREE.MathUtils.degToRad(46);
/** Cosine of the angle between her facing and the way to the camera (on the floor): no tip below the first, all of it from the second. */
const CHIN_FACE0 = 0.05;
const CHIN_FACE1 = 0.7;
const CHIN_RATE = 6;       // 1/s: how fast the tip follows a change of camera
/** Characters whose head stays as animated. */
const NO_CHIN_UP: Record<string, true> = { baxter: true, gumdrop: true };
// scratch for the guard's live pass (one skeleton at a time)
const LIVE_W = GUARD_BONES.map(() => new THREE.Quaternion());
const LIVE_P = GUARD_BONES.map(() => new THREE.Vector3());

export class Actor {
  readonly object = new THREE.Group();
  yaw = 0;
  /** Clip used when standing still (idle, sit, sleep...). */
  rest = 'idle';
  private oneShot: { name: string; resolve: () => void } | null = null;
  private move: Move | null = null;
  /** The last move has just ended and no other has begun yet. */
  private arrived = false;
  /** Speed the actor is moving at (set by locomote). */
  speed = 0;
  /** A clip that replaces walk, run and standing still while something is carried in both arms (quests: `carry`); null = the usual clips. */
  carry: string | null = null;
  /** The carry clip's own walking speed (m/s) when it is not a walk's (a quest's tiptoe, `sneak`); null: the walk's. */
  carrySpeed: number | null = null;
  /** The head bone of a person, tipped chin-up a little while a high camera looks down at her (CHIN_UP_MAX). */
  private head: THREE.Object3D | null = null;
  /**
   * Every bone of the model, and each one's turn as the animation last left it (x, y, z, w a bone;
   * empty until the first clip starts). See unpose(): what is added to a bone on top of a clip lasts one frame.
   */
  private bones: THREE.Object3D[] = [];
  private clipPose = new Float64Array(0);
  /** How high above her head the camera that last drew her was (radians), how squarely she faced it (cosine), and the tip in use now. */
  private viewEl = 0;
  private viewFace = 0;
  private tipMax = CHIN_UP_MAX;
  private tip = 0;
  /** Clips that keep the head as animated (lying down: no chin-up tip). */
  private flatHead = new Set(['sleep']);
  /** The hair's swing, the lean into a turn (people only). */
  private follow: FollowThrough | null = null;
  /** Looking at each other. */
  private gaze: Gaze | null = null;
  private seen: Gazer;
  /** Asleep in a chair: she looks at nobody. */
  dozing = false;
  private static made = 0;
  /**
   * The guard (src/game/clip-pack.ts): no arm goes into the body. A clip's own answer is baked into its tracks
   * (the pack's when it is fitted, the model's own clips here, the first time each one plays: `guarded`); a
   * cross-fade between two clips is nobody's clip, so while one runs (`fading` seconds left) the arms are
   * checked live, after the mixer, and moved out for that frame. `guard`: undefined until first asked for,
   * null for a model that is not a person.
   */
  private guard: Guard | null | undefined;
  private guardBones: (THREE.Object3D | null)[] | null = null;
  private guarded = new Set<string>();
  private fading = 0;
  /** The live guard's push on each elbow and wrist (it is eased from frame to frame), and whether one is still on. */
  private livePush = new Float32Array(12);
  private liveOn = false;
  /**
   * Run after the pose is complete each frame (clip, chin tip, guard, facing): a quest puts hands exactly on a
   * thing in the world (src/game/quests/pierogi/reach.ts). What it adds to the bones lasts that one frame (unpose).
   */
  afterPose: ((dt: number) => void) | null = null;

  private constructor(readonly name: string, readonly model: THREE.Object3D, private anim: Animator, readonly sidecar: Sidecar) {
    this.object.name = 'actor_' + name;
    this.object.add(model);
    if (!(name in NO_CHIN_UP)) this.head = model.getObjectByName('head') ?? null;
    model.traverse((o) => { if ((o as THREE.Bone).isBone) this.bones.push(o); });
    if (this.head && !this.bones.includes(this.head)) this.bones.push(this.head);
    if (name.startsWith('arianna')) this.tipMax = CHIN_UP_ARIANNA;
    if (this.head) { this.watchCamera(); this.follow = new FollowThrough(model); }
    this.seen = { name, object: this.object, eyes: (sidecar.height ?? 1.2) * 0.8, yaw: 0, clip: 'idle', moving: false };
    if (this.head && name !== 'gumdrop') this.gaze = new Gaze(this.seen, model, (Actor.made * 0.618) % 1);
    // (each person starts somewhere else in the clip, so a room of people does not breathe as one)
    this.start('idle', 0, true, 1, name.startsWith('arianna') ? 0 : (++Actor.made * 0.382) % 1);
  }

  /** Load `models/<name>.glb`; if it is not there, build the placeholder instead. */
  static async create(name: string, height: number, placeholder: () => PlaceholderRig, defaults: Record<string, ClipInfo>): Promise<Actor> {
    gaze.on = true;       // (a new place: whatever had turned it off is over)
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

  /** Notes, each time she is drawn, how high above her head the drawing camera is (three.js calls this per mesh, not for shadows). */
  private watchCamera() {
    const head = this.head!;
    const hp = new THREE.Vector3(), cp = new THREE.Vector3(), fw = new THREE.Vector3();
    let mesh: THREE.Mesh | null = null;
    this.model.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
    if (!mesh) return;
    (mesh as THREE.Mesh).onBeforeRender = (_r, _s, camera) => {
      head.getWorldPosition(hp);
      camera.getWorldPosition(cp);
      const dx = cp.x - hp.x, dz = cp.z - hp.z, flat = Math.hypot(dx, dz);
      this.viewEl = Math.atan2(cp.y - hp.y, flat);
      this.object.getWorldDirection(fw);
      this.viewFace = flat > 1e-6 ? (fw.x * dx + fw.z * dz) / (flat * Math.max(1e-6, Math.hypot(fw.x, fw.z))) : 1;
    };
  }

  /** The chin tip the last camera asks for (radians). */
  private wantedTip() {
    const el = THREE.MathUtils.smoothstep(this.viewEl, CHIN_EL0, CHIN_EL1);
    const face = THREE.MathUtils.smoothstep(this.viewFace, CHIN_FACE0, CHIN_FACE1);
    return this.tipMax * el * face;
  }

  /** Take the chin tip for the current camera at once (after a camera cut; the picture tools). */
  snapHead() {
    this.follow?.settle();
    this.tip = this.wantedTip();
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
      this.guarded.add(c.name);   // (the pack's clips are guarded when they are fitted)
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

  /**
   * Put every bone back as the animation last left it. Whatever was added to a bone since (the chin
   * tip, a place's own bend on top of a clip: the gym's kneeling bow, a sleeper's drooping head,
   * windmill arms) so lasts one frame and has to be added again after every update. The mixer cannot
   * be left to undo it: it writes a bone only when the clip's value for it has changed since the last
   * frame, so on a bone the clip holds still (the neck in `seiza`) a turn added every frame piled up,
   * 9 degrees a frame: her head went round twice in the gym's bow and stayed crooked afterwards.
   */
  private unpose() {
    const bones = this.bones, pose = this.clipPose;
    if (pose.length === bones.length * 4) for (let i = 0; i < bones.length; i++) bones[i].quaternion.fromArray(pose, i * 4);
  }

  /** Note every bone's turn as the animation has just left it (for unpose). */
  private keepPose() {
    const bones = this.bones;
    if (this.clipPose.length !== bones.length * 4) this.clipPose = new Float64Array(bones.length * 4);
    for (let i = 0; i < bones.length; i++) bones[i].quaternion.toArray(this.clipPose, i * 4);
  }

  /**
   * Start a clip on the animator. When the clip changes, the bones are put back first: stopping a clip
   * (a cut) the mixer writes the bones' rest turns itself and takes what it finds in the bones for the
   * rest turns of the next clip, so it must find the clip's own pose there, and what it leaves is kept.
   * What had been added on top this frame goes back on, so nothing flicks on the frame of the change.
   */
  private start(name: string, fade: number, loop: boolean, timeScale: number, phase?: number) {
    if (name === this.anim.current) return this.anim.play(name, fade, loop, timeScale);
    this.own(name);
    this.fading = fade > 0 && this.anim.current ? fade + 0.02 : 0;
    const bones = this.bones, pose = this.clipPose;
    let added: (THREE.Quaternion | null)[] | null = null;
    if (pose.length === bones.length * 4) {
      added = bones.map((b, i) => {
        const q = b.quaternion, o = i * 4;
        if (q.x === pose[o] && q.y === pose[o + 1] && q.z === pose[o + 2] && q.w === pose[o + 3]) return null;
        return new THREE.Quaternion().fromArray(pose, o).normalize().invert().multiply(q);
      });
    }
    this.unpose();
    this.anim.play(name, fade, loop, timeScale, phase);
    this.keepPose();
    added?.forEach((q, i) => { if (q) bones[i].quaternion.multiply(q); });
  }

  /** This person's guard, or null (not a person, or a placeholder figure). */
  private theGuard(): Guard | null {
    if (this.guard === undefined) {
      this.guard = this.head && this.anim.addClip ? guardFor(this.model, this.sidecar.height ?? 1.2, this.name) : null;
    }
    return this.guard;
  }

  /** One of the model's own clips (walk, wave, sit...), before it first plays: its arms kept out of the body. */
  private own(name: string) {
    if (this.guarded.has(name)) return;
    this.guarded.add(name);
    if (CLEAN_OWN_CLIPS.has(name)) return;   // (drawn clear of the real skin and checked: played as drawn)
    const src = this.anim.sourceClip?.(name);
    if (!src || !this.anim.addClip || !this.theGuard()) return;
    const safe = guardOwnClip(this.model, this.sidecar.height ?? 1.2, this.name, src, name, !this.flatHead.has(name), clipLoops(name, this.clip(name)));
    if (safe !== src) this.anim.addClip(safe);
  }

  /** While two clips cross-fade: arms that the blend has put into the body are moved out, for this frame. */
  private guardLive() {
    const g = this.theGuard();
    if (!g) return;
    this.guardBones ??= GUARD_BONES.map((b) => this.model.getObjectByName(b) ?? null);
    // (once the fade into a clip the guard leaves as drawn is over, the live push eases off and stops)
    this.liveOn = g.live(this.guardBones, LIVE_W, LIVE_P, this.livePush, this.fading <= 0 && CLEAN_OWN_CLIPS.has(this.anim.current));
  }

  /** Play a clip (falls back to idle if this model does not have it). */
  play(name: string, timeScale = 1, fade?: number) {
    const n = this.anim.has(name) ? name : 'idle';
    const was = this.anim.current;
    let phase: number | undefined;
    const g = this.gait;
    if (n !== was && was && fade !== 0 && g[n] !== undefined) {
      phase = g[n] + (g[was] !== undefined ? this.footPhase() : SET_OFF);
      fade ??= g[was] !== undefined ? FADE_GAIT : FADE_START;
    } else if (n !== was && g[was] !== undefined && n === this.rest) fade ??= FADE_STOP;
    // (another clip takes the place of a one-shot still going: that one is over, or she would count as busy for good.
    // The same clip only sets its speed: a swing in time with the ball.)
    const s = this.oneShot && this.oneShot.name !== n ? this.oneShot : null;
    if (s) this.oneShot = null;
    this.start(n, fade ?? FADE, clipLoops(n, this.clip(n)), timeScale, phase);
    s?.resolve();
  }

  private get gait() {
    return this.name === 'baxter' ? DOG_GAIT : GAIT;
  }

  /** Where in her step she is: 0 (or 1) the left foot furthest in front, 0.5 the right; -1 when she is not walking or running. */
  footPhase() {
    const at = this.gait[this.anim.current];
    if (at === undefined || !this.anim.phase) return -1;
    return (this.anim.phase() - at + 1) % 1;
  }

  /** Play a one-shot clip; resolves when it ends. Locomotion takes over again afterwards. */
  playOnce(name: string): Promise<void> {
    this.oneShot?.resolve();
    return new Promise((resolve) => {
      if (!this.anim.has(name)) return resolve();
      this.oneShot = { name, resolve };
      this.start(name, FADE, false, 1);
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
      this.play(this.carry, speed < 0.05 ? 0 : Math.min(MAX_RATE, Math.max(0.5, speed / (this.carrySpeed ?? walk))));
      return;
    }
    const run = this.clip('run').speed ?? walk * 2.2;
    if (speed < 0.05) this.play(this.restClip());
    else if (this.anim.has('trot')) {
      // (the dog: the gait whose own speed is nearest, by ratio; he stays in the one he is in near the change)
      const trot = this.clip('trot').speed ?? 1.1, now = this.anim.current;
      const up = Math.sqrt(walk * trot) * (now === 'walk' ? 1.08 : 0.94), fast = Math.sqrt(trot * run) * (now === 'run' ? 0.94 : 1.08);
      const n = speed < up ? 'walk' : speed < fast ? 'trot' : 'run';
      this.play(n, Math.min(MAX_RATE, Math.max(0.6, speed / (n === 'walk' ? walk : n === 'trot' ? trot : run))));
    }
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
    if (this.arrived) {
      this.arrived = false;
      if (!m && this.speed > 0 && this.footPhase() >= 0) this.locomote(0);
    }
    if (m) {
      const p = this.object.position;
      const dx = m.to.x - p.x, dz = m.to.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.06) {
        // (the next leg of a path is asked for when this one resolves: she keeps her step until the next frame, and
        // stops then if there was none. She used to stand and set off again at every corner.)
        this.move = null;
        this.arrived = true;
        m.resolve();
      } else {
        // off with a quick start, not at full speed at once
        m.v = Math.min(m.speed, (m.v ?? Math.min(m.speed, Math.max(0.35, this.speed))) + 7 * dt);
        const step = Math.min(dist, m.v * dt);
        const pos = { x: p.x, z: p.z };
        if (m.world) m.world.move(pos, (dx / dist) * step, (dz / dist) * step);
        else { pos.x += (dx / dist) * step; pos.z += (dz / dist) * step; }
        const moved = Math.hypot(pos.x - p.x, pos.z - p.z);
        m.stuck = moved < step * 0.2 ? m.stuck + dt : 0;
        p.x = pos.x;
        p.z = pos.z;
        this.turnTo(Math.atan2(dx, dz), dt);
        this.locomote(m.v);
        if (m.stuck > 0.5) this.stop();
      }
    }
    if (this.oneShot && this.anim.done()) {
      const s = this.oneShot;
      this.oneShot = null;
      s.resolve();
      if (this.speed < 0.05) this.play(this.restClip());
    }
    // The bones as the clip left them (unpose), the clip's next frame, then the chin tip on top if a
    // camera looks down at her.
    this.unpose();
    this.anim.update(dt);
    this.keepPose();
    if (this.head) {
      this.tip += (this.wantedTip() - this.tip) * damp(CHIN_RATE, dt);
      if (!this.flatHead.has(this.anim.current) && this.tip > 1e-4) this.head.rotateX(-this.tip);
    }
    const seen = this.seen;
    seen.yaw = this.yaw; seen.clip = this.anim.current; seen.moving = this.speed > 0.05;
    if (this.gaze) this.gaze.update(dt, !this.afterPose && !this.dozing);
    else if (this.name === 'baxter') canBeSeen(seen);
    this.follow?.update(dt, this.object.position.x, this.object.position.z, this.yaw, !this.flatHead.has(this.anim.current) && !OFF_FEET.has(this.anim.current));
    // (after the fade as well, until the live push has eased back to nothing)
    if (this.fading > 0 || this.liveOn) {
      this.fading -= dt;
      this.guardLive();
    }
    this.object.rotation.y = this.yaw;
    this.afterPose?.(dt);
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
