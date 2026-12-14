// The people of the gym, loaded the way the rest of the game loads people (Actor + the shared clip pack):
// Coach Rafa (coach_dojo), Arianna (arianna_gi when it exists, else her everyday arianna), the four kids
// in white gis, and the family for a graduation. Each kid gi model has a material named exactly `belt`:
// it is cloned per person and recoloured for the rank; Arianna's gi also has `stripe_1`..`stripe_4`.
// Also here: each person's posed extents per clip (measured once from the skinned mesh, so the camera
// frames what the clip really does), a seated clap/cheer made from the person's own `sit` legs and the
// pack's arms, and a kneeling bow (seiza with the spine bent forward, the pack has no kneeling bow).
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadModel, type ClipInfo } from '../../core/models';
import { Actor } from '../../game/actor';
import { addPackClips, loadClipPack } from '../../game/clip-pack';
import { makePerson, type PersonLook } from '../../game/placeholder';

const CONTRACT = ['idle', 'walk', 'run', 'cheer', 'wave', 'sit', 'look_around', 'pickup', 'sleep', 'drive'];
/** Pack clips the gym uses. */
export const PACK = [
  'bow', 'seiza', 'jj_stance', 'breakfall_back', 'roll_forward', 'shrimp', 'bridge', 'technical_standup',
  'jj_grip_pull_a', 'jj_grip_pull_b', 'jj_sweep_a', 'jj_sweep_b', 'jj_escape_a', 'jj_escape_b',
  'belt_tie', 'belt_receive', 'clap', 'high_five', 'hug', 'talk', 'nod',
];
const FAMILY_PACK = ['clap', 'hug', 'talk'];

const GI: PersonLook = { skin: 0xd9a07a, hair: 0x2a2024, top: 0xfbf8f2, bottom: 0xfbf8f2, shoes: 0xd9a07a };
const LOOK: Record<string, PersonLook> = {
  coach_dojo: { ...GI, top: 0x2c3a66, bottom: 0x2c3a66 },
  arianna: { skin: 0xf5cfb4, hair: 0x6b4128, top: 0xf27d6b, bottom: 0x2e3f73, shoes: 0xd9363e },
  arianna_gi: { ...GI, skin: 0xf5cfb4, hair: 0x6b4128, shoes: 0xf5cfb4 },
  maya_gi: { ...GI, skin: 0x8a5a3c, hair: 0x1d1410, shoes: 0x8a5a3c },
  leo_gi: { ...GI, skin: 0xe0ac88, hair: 0x2a1d18, shoes: 0xe0ac88 },
  zoe_gi: { ...GI, skin: 0xf5d2b8, hair: 0xd9a441, shoes: 0xf5d2b8 },
  sam_gi: { ...GI, skin: 0x9c6a48, hair: 0x1d1410, shoes: 0x9c6a48 },
  mom: { skin: 0xf3c7a6, hair: 0xb07c45, top: 0x5d7896, bottom: 0x6e7146, shoes: 0x7a5233 },
  dad: { skin: 0xeab48e, hair: 0x3c3a40, top: 0x7a7d4e, bottom: 0x7a5a3e, shoes: 0x5a3d2a },
  lilah: { skin: 0xf6d3bb, hair: 0xf0cf7a, top: 0xa9c29b, bottom: 0xc4a6d8, shoes: 0xf2a0b8 },
  djadju: { skin: 0xf2b98f, hair: 0xc9ad8c, top: 0x3046a8, bottom: 0x2c3160, shoes: 0x9e2a3a },
  babcia: { skin: 0xf2c09a, hair: 0xa5552e, top: 0xf3e2cf, bottom: 0xcc2d4e, shoes: 0x2f2c4a },
};

function contractClips(): Record<string, ClipInfo> {
  const out: Record<string, ClipInfo> = {};
  for (const n of CONTRACT) out[n] = n === 'walk' ? { speed: 0.6 } : n === 'run' ? { speed: 1.6 } : {};
  return out;
}

const LEG_BONES = /^(root|hips|thigh[LR]|shin[LR]|foot[LR])\./;

export class Person {
  /** Where the person stands (feet), the way they face; the update moves the actor toward these. */
  goal = new THREE.Vector3();
  goalYaw = 0;
  /** Kneeling bow (0 = upright, 1 = all the way down); a procedural bend over the seiza clip. */
  kneelBow = 0;
  private beltMats: THREE.MeshStandardMaterial[] = [];
  private stripes: THREE.Object3D[] = [];
  private stripeMat: THREE.MeshStandardMaterial | null = null;
  private bend: THREE.Object3D[] = [];
  private ext = new Map<string, THREE.Box3>();

  constructor(readonly id: string, readonly model: string, readonly actor: Actor, readonly height: number, readonly real: boolean, readonly pack: boolean) {
    const m = actor.model;
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const swap = (mat: THREE.Material) => {
        if (mat.name !== 'belt') return mat;
        const c = (mat as THREE.MeshStandardMaterial).clone();
        this.beltMats.push(c);
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
    for (let i = 1; i <= 4; i++) {
      const s = m.getObjectByName('stripe_' + i);
      if (s) this.stripes.push(s);
    }
    for (const b of ['spine', 'chest', 'neck']) {
      const o = m.getObjectByName(b);
      if (o) this.bend.push(o);
    }
  }

  get object() {
    return this.actor.object;
  }

  get pos() {
    return this.actor.object.position;
  }

  /** The model has a `belt` material to recolour. */
  get hasBelt() {
    return this.beltMats.length > 0;
  }

  get hasStripes() {
    return this.stripes.length === 4;
  }

  setBelt(color: number) {
    for (const m of this.beltMats) m.color.setHex(color);
  }

  setStripes(n: number) {
    this.stripes.forEach((s, i) => (s.visible = i < n));
  }

  /**
   * The stripes' colour. The gi model has white stripe bands on the belt itself (no black bar under them),
   * so on a white belt they would not show: they take the belt's bar colour instead (dark; red on black).
   */
  setStripeColor(color: number) {
    if (!this.stripeMat) {
      const first = this.stripes.find((s) => (s as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
      if (!first) return;
      this.stripeMat = (first.material as THREE.MeshStandardMaterial).clone();
      for (const s of this.stripes) if ((s as THREE.Mesh).isMesh) (s as THREE.Mesh).material = this.stripeMat;
    }
    this.stripeMat.color.setHex(color);
  }

  /** Stand here now, facing yaw. */
  place(x: number, z: number, yaw: number, y = 0.04) {
    this.object.position.set(x, y, z);
    this.goal.set(x, y, z);
    this.actor.yaw = yaw;
    this.goalYaw = yaw;
    this.actor.stop();
  }

  /** Run (or walk) to a spot and turn to face yaw there. */
  go(x: number, z: number, yaw: number, speed = 1.3) {
    this.goal.set(x, this.object.position.y, z);
    this.goalYaw = yaw;
    const p = this.object.position;
    if (Math.hypot(x - p.x, z - p.z) > 0.08) void this.actor.moveTo(x, z, speed);
  }

  /** At the goal and facing the goal yaw. */
  get settled() {
    const p = this.object.position;
    const d = Math.atan2(Math.sin(this.actor.yaw - this.goalYaw), Math.cos(this.actor.yaw - this.goalYaw));
    return !this.actor.moving && Math.hypot(p.x - this.goal.x, p.z - this.goal.z) < 0.1 && Math.abs(d) < 0.12;
  }

  /** Play a clip (fade s); timeScale 0 holds its first frame. */
  play(clip: string, timeScale = 1, fade = 0.25) {
    this.actor.play(clip, timeScale, fade);
  }

  /** Start the clip again from its first frame at once (seamless for clips that end as they start). */
  restart(clip: string, timeScale = 1) {
    this.actor.play(clip === 'idle' ? 'jj_stance' : 'idle', 1, 0);
    this.actor.play(clip, timeScale, 0);
  }

  update(dt: number) {
    const a = this.actor;
    if (!a.moving) a.turnTo(this.goalYaw, dt, 7);
    a.update(dt);
    if (this.kneelBow > 0.001) {
      const k = this.kneelBow;
      const bends = [0.36, 0.26, 0.16];
      this.bend.forEach((b, i) => b.rotateX(bends[i] * k));
    }
  }

  /** The clip's posed extents in the person's own frame (facing +Z), measured once at load. */
  extents(clip: string): THREE.Box3 {
    const e = this.ext.get(clip) ?? this.ext.get('idle');
    if (e) return e;
    const h = this.height;
    return new THREE.Box3(new THREE.Vector3(-0.3 * h, 0, -0.3 * h), new THREE.Vector3(0.3 * h, h, 0.3 * h));
  }

  /** Measure the clips' posed extents on a copy of the model (a few frames each, every 6th vertex). */
  async measure(clips: string[]) {
    const own = Person.cache.get(this.model);
    if (own) { for (const [k, v] of own) this.ext.set(k, v); return; }
    const out = new Map<string, THREE.Box3>();
    Person.cache.set(this.model, out);
    const copy = SkeletonUtils.clone(this.actor.model);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    const holder = new THREE.Group();
    holder.add(copy);
    const pack = await loadClipPack();
    const asset = await loadModel(this.model);
    const own2: THREE.AnimationClip[] = asset?.animations ?? [];
    const list = pack?.clipsFor(this.actor.model, this.height, this.actor.name, clips.filter((c) => pack.info(c))) ?? [];
    const idle = own2.find((c) => c.name.split('|').pop() === 'idle');
    const meshes: THREE.SkinnedMesh[] = [];
    copy.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
    const v = new THREE.Vector3();
    for (const clip of idle ? [...list, idle] : list) {
      const name = clip === idle ? 'idle' : clip.name;
      const mixer = new THREE.AnimationMixer(copy);
      const act = mixer.clipAction(clip);
      act.play();
      const box = new THREE.Box3();
      const N = 9;
      for (let i = 0; i < N; i++) {
        act.time = (clip.duration * i) / (N - 1);
        mixer.update(0);
        holder.updateMatrixWorld(true);
        for (const m of meshes) {
          const pos = m.geometry.getAttribute('position');
          for (let j = 0; j < pos.count; j += 6) {
            v.fromBufferAttribute(pos, j);
            m.applyBoneTransform(j, v);
            v.applyMatrix4(m.matrixWorld);
            box.expandByPoint(v);
          }
        }
      }
      act.stop();
      mixer.uncacheRoot(copy);
      out.set(name, box);
      this.ext.set(name, box);
    }
  }

  static cache = new Map<string, Map<string, THREE.Box3>>();
}

/** Load one person: the model when its files exist, else the placeholder figure; the pack clips fitted to them. */
export async function loadPerson(id: string, model: string, H: number, clips = PACK): Promise<Person> {
  const asset = await loadModel(model);
  const h = asset?.sidecar?.height ?? H;
  const actor = await Actor.create(model, h, () => makePerson(LOOK[model] ?? GI, h), contractClips());
  const names = await addPackClips(actor, clips);
  const p = new Person(id, model, actor, h, !!asset, names.includes(clips[0]));
  actor.rest = 'idle';
  return p;
}

/** Arianna in her gi (arianna_gi) when that model exists, else in her everyday clothes (arianna). */
export async function loadArianna(): Promise<{ her: Person; usingGi: boolean }> {
  const gi = await loadModel('arianna_gi');
  const her = await loadPerson('arianna', gi ? 'arianna_gi' : 'arianna', 1.2);
  return { her, usingGi: !!gi && her.hasBelt };
}

export async function loadFamilyMember(id: string, H: number): Promise<Person> {
  const p = await loadPerson(id, id, H, FAMILY_PACK);
  await addSeated(p);
  return p;
}

/**
 * Seated clips for the bench: `seated_clap` (loop) and `seated_cheer` (once): the legs, hips and root of
 * the person's own `sit`, the body and arms of the pack's `clap` / the person's own `cheer`.
 */
async function addSeated(p: Person) {
  const asset = await loadModel(p.model);
  const pack = await loadClipPack();
  if (!asset || !pack) return;
  const own = (n: string) => asset.animations.find((c) => c.name.split('|').pop() === n) ?? null;
  const sit = own('sit');
  const clap = pack.clipsFor(p.actor.model, p.height, p.actor.name, ['clap'])?.[0] ?? null;
  const cheer = own('cheer');
  if (!sit) return;
  const mix = (name: string, upper: THREE.AnimationClip) => {
    const tracks = [
      ...sit.tracks.filter((t) => LEG_BONES.test(t.name)).map((t) => t.clone()),
      ...upper.tracks.filter((t) => !LEG_BONES.test(t.name)).map((t) => t.clone()),
    ];
    return new THREE.AnimationClip(name, upper.duration, tracks);
  };
  const made: THREE.AnimationClip[] = [];
  if (clap) made.push(mix('seated_clap', clap));
  if (cheer) made.push(mix('seated_cheer', cheer));
  p.actor.addClips(made, { seated_clap: { loop: true }, seated_cheer: { loop: false } });
}
