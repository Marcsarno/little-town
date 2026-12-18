// The Giant Squishy (docs/QUESTS.md 16, quest `bigsquish`): the town's part of it. Pippa waits on the sidewalk in
// front of the squishy shop, where a squishy as big as the car is stuck in the door (the "!" over her; the strip
// calls her there); then four steps, one big button each, the quest strip at the top:
//   - "Push! 1, 2, 3!": she hops out of the car and pushes with Pippa ("Push!" three times, Pippa counts, the squishy
//     squeaks thinner each time); on THREE it springs back out of the door: CAM `slowmo` while it flies over their
//     heads (they duck), and it bounces away down the street;
//   - "Follow that squishy!": "Follow it!" sends the car after it by itself (or she drives); it bounces along the
//     way to the park a car-length or two ahead; on the long straight CAM `dolly`, a low chase shot from in front of
//     it (the squishy big and bouncing, her car right behind it); at the park it takes one giant leap over the
//     fence into the pond: SPLASH;
//   - "Squeeze it!": on foot at the pond the squishy has drunk the pond (it is bigger); "Squeeze!" three times (her
//     `squeeze_hug`): each squeeze squirts a rainbow arc over the pond's ducks, Harper (beside it) gets the drips and
//     loves it; the third is the big one: CAM `orbit` + `slowmo`; it shrinks back to its size;
//   - "Take it back to Pippa": back in the car it hops onto the roof; at the shop it hops down and Pippa hugs it.
// Nothing can be failed. While a step runs on foot the quest walks her (TownScene.questFoot), as in Kite Day.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import type { Capture } from '../../core/input';
import type { Stage } from '../../core/stage';
import { Actor } from '../../game/actor';
import { addPackClips, packEvent } from '../../game/clip-pack';
import { LOOKS, makePerson } from '../../game/placeholder';
import { QuestCam, type CamPose, type CamRig } from '../../game/quests/camkit';
import { loadQuestProps, makeProp } from '../../game/quests/props';
import { TEXT, type Line } from '../../game/quests/text';
import type { Who } from '../../game/quests/types';
import { PlaceHint } from '../tennis/place-hint';
import { freeObject } from './park';
import { FRIEND_HEIGHT, POND } from './park-data';
import type { TownScene } from './scene';
import { REAL_TREE, greyTree, type TreeSpec } from './xmas-tree';

type P = { x: number; z: number };
type V3 = THREE.Vector3;

const PIPPA_H = 1.52;
/** The giant squishy's sizes (the prop is 1 m across): stuck in the door, bouncing about, full of pond, on the roof. */
const S_STUCK = 2.2;
const S_RUN = 2.0;
const S_SOAK = 2.6;
const S_ROOF = 1.6;
/** The prop's bottom and front (m from its middle, at size 1). */
const SQ_BOTTOM = 0.299;
const SQ_FRONT = 0.492;
/** How far ahead of the car it bounces on the way to the park (m along the road). */
const LEAD = 7;
const LEAD_V = 6.5;
/** The push shot: from the east, a little in front of them (she is nearest the camera, Pippa beyond her). */
const PUSH_AZ = 104;
/** The squeeze shot: from the south-south-east (she hugs its west side: three-quarters from the front). */
const SQUEEZE_AZ = 20;
const DUCK_HOP = 0.7;
const RAINBOW = [0xff5d5d, 0xffa23a, 0xffe14d, 0x6fd86a, 0x58a8ff, 0xb07cff];

export interface SquishHost {
  town: TownScene;
  kit: ReturnType<TownScene['questKit']>;
  stage: Stage;
  live(): boolean;
  talk(lines: Line[]): Promise<void>;
  say(who: Who, text: string, secs?: number): void;
  wait(s: number): Promise<void>;
  until(test: () => boolean): Promise<void>;
  anim(dur: number, f: (k: number) => void): Promise<void>;
  count(c: string | null): void;
  /** The step is done (saved), the strip shows the next one. */
  done(index: number): void;
  /** Hold the car (a key per reason). */
  hold(on: boolean): void;
  /** Where the arrows lead (null: nowhere) and the place Baxter's "Let's go!" takes her (null: none). */
  target(p: P | null, place?: string | null): void;
}

type SqMode = 'none' | 'stuck' | 'pop' | 'lead' | 'leap' | 'soak' | 'hop' | 'roof' | 'home';
interface Bow { g: THREE.Group; t: number; grow: number; life: number; end: V3; landed: boolean; onLand: (() => void) | null }

export class BigSquish {
  pippa: Actor | null = null;
  private pippaP: Promise<Actor | null> | null = null;
  private propsP: Promise<void> | null = null;
  private herP: Promise<unknown> | null = null;
  /** The squishy: a group with its origin on the ground under the middle (so scaling squashes it on the ground). */
  private sq: THREE.Group | null = null;
  private mode: SqMode = 'none';
  private modeT = 0;
  private scale = new THREE.Vector3(1, 1, 1);
  private size = S_STUCK;
  /** Squeezed in the door (0..1, 1 the moment before the pop). */
  private squeeze = 0;
  private squeezeWant = 0;
  private wob = 0;
  private hug = 0;
  private arc: { from: V3; to: V3; peak: number; dur: number; spin: number; next: SqMode; size0: number; size1: number } | null = null;
  /** The way to the park (road points from the shop, then the park gate) and where along it the squishy is. */
  private way: P[] = [];
  private cum: number[] = [];
  private s = 0;
  private hopT = 0;
  private boingT = 0;
  private bows: Bow[] = [];
  private duckHop = 0;
  private cam: QuestCam;
  private beatView: CamPose | null = null;
  private beatOn = false;
  private chased = false;
  private hint: PlaceHint;
  private wantBtn: { id: string; icon: string; label: string } | null = null;
  private press: (() => void) | null = null;
  private onFoot = false;
  private harperHeld = false;
  private focus: (() => V3[]) | null = null;
  private focusPx = 96;
  private shot: CamPose | null = null;
  private shotK = 0;
  private shotLast: CamPose | null = null;
  /** A move from one held shot to the next (the pop widens out of the push shot). */
  private shotFrom: CamPose | null = null;
  private shotMix = 1;
  /** How far ahead of the car it bounces (close while they talk at the shop, LEAD on the road). */
  private lead = LEAD;
  private roadLead = false;
  private leaned = false;
  /** Squeezed dry (her "Get in" is back). */
  private dry = false;
  private ringHid = false;
  private fitCam = new THREE.PerspectiveCamera();
  private faces = new Map<Actor, number>();
  private wroteView = false;
  private wroteFocus = false;
  private tree: TreeSpec;
  private roofY = 1.2;
  private things: THREE.Object3D[] = [];
  readonly log: string[] = [];
  // the shop (from the town's data: the door and the parking spot in front of it)
  private door: P;
  private out: P;
  private side: P;
  readonly carSpot: P;

  constructor(private h: SquishHost) {
    const t = h.town;
    const shop = t.data.places.find((p) => p.id === 'squishy_shop');
    this.door = shop ? { x: shop.door[0], z: shop.door[1] } : { x: -14, z: 28.1 };
    this.carSpot = shop ? { x: shop.park[0], z: shop.park[1] } : { x: -14, z: 33.25 };
    const dx = this.carSpot.x - this.door.x, dz = this.carSpot.z - this.door.z, L = Math.hypot(dx, dz) || 1;
    this.out = { x: dx / L, z: dz / L };
    this.side = { x: this.out.z, z: -this.out.x };
    const area = t.data.areas.find((a) => a.id === 'park')?.rect as [number, number, number, number] | undefined;
    this.tree = t.usingModel || !area ? REAL_TREE : greyTree(area);
    this.cam = new QuestCam(this.rig());
    this.hint = new PlaceHint(h.stage.container);
  }

  // ------------------------------------------------------------------ places
  /** A point `f` m out of the door (toward the road) and `s` m to the side (east of it for the real shop). */
  private shop(f: number, s: number): P {
    return { x: this.door.x + this.out.x * f + this.side.x * s, z: this.door.z + this.out.z * f + this.side.z * s };
  }
  private get stuckAt() { return this.shop(0.25, 0); }
  /** Its front while stuck (m out of the door). */
  private get front() { return 0.25 + SQ_FRONT * S_STUCK * 0.9; }
  private get herPush() { return this.shop(this.front + 0.42, 0.55); }
  private get pippaPush() { return this.shop(this.front + 0.42, -0.62); }
  private get pippaWait() { return this.shop(1.7, 2.3); }
  /** Where Pippa takes it back (and the squishy lands). */
  private get homeAt() { return this.shop(1.5, 0.6); }
  private get pippaHome() { return this.shop(1.55, -0.9); }
  private outYaw() { return Math.atan2(this.out.x, this.out.z); }

  private pond() {
    return this.h.town.park?.spots.pond ?? POND;
  }
  /**
   * The soaked squishy sits on the pond's far (north) shore, half in the water: from the lawn south of the pond the
   * camera looks over the water and the ducks at it, clear of the bench and the people by it.
   */
  private soakAt(): P {
    const p = this.pond();
    return { x: p.x, z: p.z - p.rz - 0.1 };
  }
  /**
   * She hugs its west side (side-on to the camera); Harper stands just beside her on the shore (both of them and the
   * squishy fit across the portrait picture with her still big).
   */
  private herSqueeze(): P {
    const s = this.soakAt();
    return { x: s.x - S_SOAK * 0.5 - 0.42, z: s.z + 0.25 };
  }
  private harperSpot(): P {
    const s = this.soakAt();
    return { x: s.x - 2.4, z: s.z + 0.6 };
  }
  /** Where the rainbows come down: on a duck (the park's own, where it swims now), and the big one over everyone. */
  private duckLand(i: number): V3 {
    const p = this.pond(), ducks = this.h.town.park?.items.ducks ?? [];
    const d = ducks.length ? ducks[i % ducks.length].position : null;
    return d ? new THREE.Vector3(d.x, p.y, d.z) : new THREE.Vector3(p.x + 1.4 - i * 0.6, p.y, p.z + p.rz * 0.2);
  }

  // ------------------------------------------------------------------ the camera kit on the town camera
  private rig(): CamRig {
    const t = this.h.town;
    return {
      // a beat starts from what shows now (the held shot, if one is up), never from behind it
      base: (): CamPose => (this.shotK > 0.001 ? this.shotPose() : { pos: t.questBase.pos.clone(), look: t.questBase.look.clone(), fov: t.questBase.fov, shift: t.questBase.shift }),
      show: (p) => { this.beatView = p; },
      safe: (pos) => {
        pos.y = Math.max(pos.y, 0.9);
        this.clearTree(pos);
        for (const a of [t.girl, this.pippa, this.harper()]) {
          if (!a) continue;
          const o = a.object.getWorldPosition(new THREE.Vector3()), ex = pos.x - o.x, ez = pos.z - o.z, e = Math.hypot(ex, ez);
          if (e < 1.0 && pos.y < 2.2) { const k = 1.0 / Math.max(e, 1e-3); pos.x = o.x + ex * k; pos.z = o.z + ez * k; }
        }
        // never inside the squishy
        if (this.sq) {
          const c = this.sq.position, r = this.size * 0.75 + 0.5, ex = pos.x - c.x, ez = pos.z - c.z, e = Math.hypot(ex, ez);
          if (e < r && pos.y < c.y + this.size) { const k = r / Math.max(e, 1e-3); pos.x = c.x + ex * k; pos.z = c.z + ez * k; }
        }
      },
      hud: (hidden) => this.h.stage.container.classList.toggle('q-cine', hidden),
    };
  }

  private clearTree(pos: V3) {
    const tr = this.tree, dx = pos.x - tr.x, dz = pos.z - tr.z, d = Math.hypot(dx, dz);
    const r = (pos.y < tr.y0 ? tr.R0 : Math.max(0, tr.R0 * (1 - (pos.y - tr.y0) / Math.max(0.1, tr.top - tr.y0)))) + 1.4;
    if (pos.y < tr.top + 1.6 && d < r) { const k = r / Math.max(d, 1e-3); pos.x = tr.x + dx * k; pos.z = tr.z + dz * k; }
  }

  private get her() {
    return this.h.town.girl;
  }

  private harper(): Actor | null {
    const p = this.h.town.park;
    return p ? p.friend('harper').actor : null;
  }

  // ------------------------------------------------------------------ loading
  loadPippa() {
    if (!this.pippaP) this.pippaP = (async () => {
      const defaults: Record<string, { speed?: number }> = {};
      for (const n of ['idle', 'walk', 'run', 'cheer', 'wave', 'look_around']) defaults[n] = n === 'walk' ? { speed: 0.8 } : n === 'run' ? { speed: 2.2 } : {};
      const a = await Actor.create('clerk', PIPPA_H, () => makePerson({ ...LOOKS.arianna, top: 0xe8505b, bottom: 0x3a4f7a, hair: 0x2c1d17 }, PIPPA_H), defaults);
      try { await addPackClips(a, ['talk', 'clap', 'push', 'squeeze_hug', 'shield_face']); } catch (e) { console.warn('[quests] Pippa: pack clips', e); }
      if (!this.h.live()) { freeObject(a.object); return null; }
      const w = this.pippaWait;
      a.object.position.set(w.x, 0, w.z);
      a.yaw = Math.atan2(this.carSpot.x - w.x, this.carSpot.z - w.z);
      a.object.rotation.y = a.yaw;
      this.h.town.scene.add(a.object);
      this.pippa = a;
      return a;
    })().catch((e) => { console.warn('[quests] Pippa could not be set up', e); return null; });
    return this.pippaP;
  }

  private loadProps() {
    if (!this.propsP) this.propsP = (async () => {
      const q = await loadQuestProps('bigsquish');
      if (!this.h.live()) return;
      const g = new THREE.Group();
      g.name = 'quest_giant_squishy';
      const body = makeProp(q, 'giant_squishy');
      body.position.y = SQ_BOTTOM;
      body.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      g.add(body);
      g.visible = false;
      this.h.town.scene.add(g);
      this.sq = g;
      this.things.push(g);
    })().catch((e) => console.warn('[quests] giant squishy', e));
    return this.propsP;
  }

  private loadHer() {
    this.herP ??= addPackClips(this.her, ['push', 'squeeze_hug', 'shield_face']).catch(() => []);
    return this.herP;
  }

  loadAll() {
    return Promise.all([this.loadPippa(), this.loadProps(), this.loadHer()]);
  }

  /** On offer (and the first step): Pippa by the door, the squishy stuck in it. */
  async stage() {
    await this.loadAll();
    if (!this.h.live()) return;
    if (this.mode === 'none') this.setStuck();
  }

  private setStuck() {
    const s = this.stuckAt;
    this.size = S_STUCK;
    this.squeeze = this.squeezeWant = 0;
    this.roadLead = false;
    this.lead = LEAD;
    this.setMode('stuck');
    if (this.sq) {
      this.sq.visible = true;
      this.sq.position.set(s.x, 0, s.z);
      this.sq.rotation.set(0, this.outYaw(), 0);
    }
  }

  private setMode(m: SqMode) {
    this.mode = m;
    this.modeT = 0;
    this.log.push('sq:' + m);
  }

  // ------------------------------------------------------------------ helpers
  private carDist(p: P) {
    const d = this.h.town.driver;
    return Math.hypot(p.x - d.x, p.z - d.z);
  }

  /** The car stands at the shop (she drove up to Pippa). */
  private atShop() {
    const t = this.h.town;
    return t.mode === 'drive' && this.carDist(this.carSpot) < 2.4 && Math.abs(t.driver.v) < 0.8;
  }

  /** She sits in the car and may drive. */
  private seated() {
    const t = this.h.town;
    return t.mode === 'drive' && t.girl.object.parent === t.car.seat;
  }

  /** The car is near the shop (its ring must not catch it: the quest stops the car there itself). */
  nearShop() {
    return this.carDist(this.carSpot) < 14;
  }

  /** She is in the park on foot. */
  atPark() {
    const t = this.h.town;
    if (t.mode !== 'foot' || !t.park) return false;
    const p = this.her.object.position;
    const a = t.data.areas.find((q) => q.id === 'park')?.rect;
    return !a || (p.x > a[0] - 6 && p.x < a[2] + 6 && p.z > a[1] - 6 && p.z < a[3] + 8);
  }

  private take() {
    this.h.town.questFoot = true;
    this.onFoot = true;
    if (this.h.kit.ui.actionId === 'backcar') this.h.kit.ui.setAction(null);
  }

  /** She is free again on foot (her "Get in" back). */
  private letGo() {
    const t = this.h.town;
    if (this.harperHeld) { t.park?.release('harper'); this.harperHeld = false; }
    if (!this.onFoot) return;
    this.onFoot = false;
    t.questFoot = false;
    this.focus = null;
    this.shot = null;
    this.setButton(null);
    if (t.mode === 'foot') this.h.kit.ui.setAction('backcar', '🚗', 'Get in');
  }

  /** After the reward card. */
  release() {
    const t = this.h.town;
    this.letGo();
    this.shot = null;
    t.questLook = null;
    this.h.hold(false);
    this.pippa?.play('idle', 1, 0.3);
  }

  private frameOn(fn: () => V3[], px = 96) {
    this.focus = fn;
    this.focusPx = px;
  }

  private body(a: Actor | null, hh: number): V3[] {
    if (!a) return [];
    const p = a.object.getWorldPosition(new THREE.Vector3());
    return [new THREE.Vector3(p.x, 0, p.z), new THREE.Vector3(p.x, hh + 0.25, p.z)];
  }

  /** The squishy's box corners (for framing). */
  private sqPts(): V3[] {
    const s = this.sq;
    if (!s) return [];
    const p = s.position, r = this.size * 0.5;
    return [new THREE.Vector3(p.x - r, p.y, p.z), new THREE.Vector3(p.x + r, p.y, p.z), new THREE.Vector3(p.x, p.y + this.size * 0.8 * this.scale.y, p.z)];
  }

  private face(a: Actor, x: number, z: number) {
    const p = a.object.getWorldPosition(new THREE.Vector3());
    this.faces.set(a, Math.atan2(x - p.x, z - p.z));
  }

  private async walk(a: Actor, to: P, speed: number) {
    const w = this.h.kit.foot();
    const p = a.object.position;
    const way = w ? w.path({ x: p.x, z: p.z }, to) : [];
    for (const q of way.length ? way : [to]) {
      await Promise.race([a.moveTo(q.x, q.z, speed, w), this.h.wait(Math.hypot(q.x - p.x, q.z - p.z) / speed + 2)]);
      if (!this.h.live()) return;
    }
    a.stop();
    if (Math.hypot(p.x - to.x, p.z - to.z) > 0.3) { p.x = to.x; p.z = to.z; }
  }

  // ------------------------------------------------------------------ the one button
  private button(id: string, icon: string, label: string) {
    return new Promise<void>((res) => {
      this.setButton({ id, icon, label });
      this.press = () => { this.setButton(null); res(); };
    });
  }

  private setButton(b: { id: string; icon: string; label: string } | null) {
    this.wantBtn = b;
    const ui = this.h.kit.ui;
    if (b) {
      ui.setAction(b.id, b.icon, b.label);
      ui.hideHorn(true);
      this.hint.set({ at: () => { const bb = this.h.kit.ui.actionBox(); return bb && bb.w > 0 ? { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 } : null; }, gesture: 'tap', ring: false });
    } else {
      this.press = null;
      if (ui.actionId?.startsWith('q:bs')) { ui.setAction(null); ui.hideHorn(false); }
      this.hint.set(null);
    }
  }

  action(id: string) {
    if (this.wantBtn && this.wantBtn.id === id && this.press) { this.hint.done(); this.press(); return true; }
    return false;
  }

  get buttonUp() {
    return this.wantBtn !== null;
  }

  private capture(c: Capture | null) {
    this.h.kit.input.capture = c;
  }

  private skipper() {
    this.capture({ down: () => this.cam.skip(), move: () => {}, up: () => {} });
  }

  // ------------------------------------------------------------------ out of the car and back in
  private async hopOut(to: P) {
    const t = this.h.town, g = this.her;
    const from = g.object.getWorldPosition(new THREE.Vector3());
    t.scene.attach(g.object);
    g.object.rotation.set(0, 0, 0);
    g.yaw = t.driver.yaw;
    g.rest = 'idle';
    g.play('idle', 1, 0.2);
    audio.whoosh(1.2);
    await this.h.anim(0.55, (k) => {
      g.object.position.set(from.x + (to.x - from.x) * k, from.y * (1 - k) + Math.sin(Math.PI * k) * 0.5, from.z + (to.z - from.z) * k);
    });
    audio.pop(0.9);
  }

  private async hopIn() {
    const t = this.h.town, g = this.her;
    if (g.object.parent === t.car.seat) return;
    g.stop();
    const from = g.object.position.clone();
    const seat = t.car.seat.getWorldPosition(new THREE.Vector3());
    g.yaw = t.driver.yaw;
    audio.whoosh(1.4);
    await this.h.anim(0.5, (k) => {
      g.object.position.lerpVectors(from, seat, k).y += Math.sin(Math.PI * k) * 0.5;
    });
    t.questSeat();
    audio.pop(1.1);
  }

  // ------------------------------------------------------------------ step 1: push
  async push(index: number) {
    await this.stage();
    if (!this.h.live()) return;
    const t = this.h.town, her = this.her, pip = this.pippa;
    // a step resumed elsewhere (a reload): back to the shop first
    if (!this.atShop()) {
      this.h.target(this.carSpot, 'squishy_shop');
      await this.h.until(() => !this.h.live() || this.atShop());
      if (!this.h.live()) return;
    }
    this.h.target(null, null);
    if (t.auto.active) t.auto.stop('quest');
    if (this.h.kit.ui.selected) this.h.kit.ui.toggleWhere(null);
    this.h.hold(true);
    if (this.mode !== 'stuck') this.setStuck();
    await this.h.wait(0.25);
    if (!this.h.live()) return;
    // out of the car, up to the squishy; Pippa beside her
    const hp = this.herPush, pp = this.pippaPush;
    this.shot = this.pushShot();
    const walkP = pip ? Promise.race([pip.moveTo(pp.x, pp.z, 1.4), this.h.wait(3)]) : null;
    await this.hopOut(hp);
    if (!this.h.live()) return;
    const at = this.door;
    this.face(her, at.x, at.z);
    await walkP;
    if (!this.h.live()) return;
    pip?.stop();
    if (pip) this.face(pip, at.x + (pp.x - hp.x) * 0.1, at.z);
    await this.h.wait(0.4);
    if (!this.h.live()) return;
    // "Push!" three times, Pippa counting
    const n = TEXT.bigsquish.push.count.length;
    for (let i = 0; i < n; i++) {
      this.h.count(`${i}/${n}`);
      await this.button('q:bs_push', '👐', TEXT.bigsquish.push.button);
      if (!this.h.live()) return;
      this.log.push('push' + (i + 1));
      for (const a of [her, pip]) { if (!a) continue; a.rest = 'push'; a.play('push', 1, 0.15); }
      this.h.say('pippa', TEXT.bigsquish.push.count[i], 1.4);
      await this.h.wait(packEvent('push', 'heave') ?? 0.45);
      if (!this.h.live()) return;
      this.squeezeWant = (i + 1) / n;
      audio.squeak(1.3 - i * 0.2);
      audio.squish();
      this.h.count(`${i + 1}/${n}`);
      await this.h.wait(0.75);
      if (!this.h.live()) return;
    }
    this.h.count(null);
    // ...and it springs back out: they duck, it flies over them (slowmo) and bounces away down the street
    this.wob = 0.5;
    await this.h.wait(0.35);
    if (!this.h.live()) return;
    for (const a of [her, pip]) { if (!a) continue; a.rest = 'idle'; void a.playOnce('shield_face'); }
    audio.boing(1);
    audio.pop(0.6, 0.4);
    this.planWay();
    this.lead = 3.5;
    // it flies out over their heads and away from the camera (across the road, west of the car); the camera stays
    // where it is (under the shop's awning) and only opens up a little
    const cs = this.carSpot;
    const land = new THREE.Vector3(cs.x + this.out.x * 2.6 - this.side.x * 4, 0, cs.z + this.out.z * 2.6 - this.side.z * 4);
    this.setShot(this.popShot());
    const s = this.sq!.position;
    const sp = this.h.kit.project(s.x, s.y + this.size * 0.9, s.z);
    const st = this.h.stage, play = st.playRect();
    if (sp) this.hint.good(THREE.MathUtils.clamp(sp.x, 80, st.width - 80), THREE.MathUtils.clamp(sp.y, play.y + 150, play.y + play.h * 0.5), TEXT.bigsquish.push.pop);
    this.flyTo(land, 3.6, 1.1, 'home', S_STUCK, S_RUN, 1);
    this.beatOn = true;
    this.skipper();
    void this.dogBark();
    await this.cam.slowmo(0.9, 0.25);
    this.capture(null);
    this.beatOn = false;
    if (!this.h.live()) return;
    await this.h.until(() => !this.h.live() || this.mode === 'home');
    if (!this.h.live()) return;
    // the town view again; it bounces onto the way to the park and waits there, looking back at them
    this.shot = null;
    this.s = Math.min(3.5, this.total());
    const w0 = this.wayAt(this.s);
    t.questLook = { x: (w0.x + t.driver.x) / 2, z: (w0.z + t.driver.z) / 2 };
    this.flyTo(new THREE.Vector3(w0.x, 0, w0.z), 1.4, 0.55, 'lead', S_RUN, S_RUN, 0);
    this.face(her, w0.x, w0.z);
    if (pip) this.face(pip, w0.x, w0.z);
    await this.h.wait(1.2);
    if (!this.h.live()) return;
    this.h.done(index);
    await this.h.talk(TEXT.bigsquish.push.after);
    if (!this.h.live()) return;
    await this.hopIn();
    t.questLook = null;
    if (pip) this.face(pip, t.driver.x, t.driver.z);
  }

  /** The pop: the push shot, opened up a little (more sky over their heads for it to fly through). */
  private popShot(): CamPose {
    const p = this.pushShot();
    return { pos: p.pos, look: p.look.clone().setY(p.look.y + 0.5), fov: 50, shift: 0 };
  }

  private async dogBark() {
    await this.h.wait(0.15);
    audio.bark();
    void this.h.town.dog.playOnce('bark');
  }

  /**
   * The push shot: from the east and a little in front of them, low, as close as fits the two of them (feet to over
   * the heads), the squishy in the door and where it flies over them, between the strip and the big button.
   */
  private pushShot(): CamPose {
    const hp = this.herPush, pp = this.pippaPush, s = this.stuckAt;
    const r = S_STUCK * 0.45;
    const pts = [
      new THREE.Vector3(hp.x, 0, hp.z), new THREE.Vector3(hp.x, 1.45, hp.z),
      new THREE.Vector3(pp.x, 0, pp.z), new THREE.Vector3(pp.x, PIPPA_H + 0.2, pp.z),
      new THREE.Vector3(s.x + this.side.x * r, S_STUCK * 0.95, s.z + this.side.z * r),
      new THREE.Vector3(s.x - this.side.x * r, 0, s.z - this.side.z * r),
    ];
    const pose = this.fit(pts, PUSH_AZ + THREE.MathUtils.radToDeg(this.outYaw()), 10, 38);
    // never behind the shop's front (the camera stays on the sidewalk side of the door)
    const f = (pose.pos.x - this.door.x) * this.out.x + (pose.pos.z - this.door.z) * this.out.z;
    if (f < 0.4) pose.pos.add(new THREE.Vector3(this.out.x, 0, this.out.z).multiplyScalar(0.4 - f));
    return pose;
  }

  /** (kite.ts fit) A pose that looks at `pts` from azimuth `azDeg` (0: from the south), as close as fits them. */
  private fit(pts: V3[], azDeg: number, pitchDeg: number, fov: number): CamPose {
    const st = this.h.stage, play = st.playRect(), W = st.width, H = st.height;
    const top = play.y + 96, bottom = Math.max(play.y + play.h, H * 0.8), M = 24;
    const cam = this.fitCam;
    cam.fov = fov;
    cam.aspect = W / Math.max(1, H);
    cam.near = 0.1;
    cam.far = 200;
    cam.updateProjectionMatrix();
    const az = THREE.MathUtils.degToRad(azDeg), pitch = THREE.MathUtils.degToRad(pitchDeg);
    const back = new THREE.Vector3(Math.sin(az) * Math.cos(pitch), Math.sin(pitch), Math.cos(az) * Math.cos(pitch));
    const look = new THREE.Vector3();
    for (const p of pts) look.add(p);
    look.divideScalar(Math.max(1, pts.length));
    const v = new THREE.Vector3();
    const box = (d: number) => {
      cam.position.copy(look).addScaledVector(back, d);
      cam.lookAt(look);
      cam.updateMatrixWorld();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) {
        v.copy(p).project(cam);
        const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      return { x0, x1, y0, y1 };
    };
    let d = 8;
    for (let it = 0; it < 4; it++) {
      let lo = 2, hi = 40;
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2, b = box(m);
        if (b.x1 - b.x0 <= W - 2 * M && b.y1 - b.y0 <= bottom - top) hi = m; else lo = m;
      }
      d = hi;
      const b = box(d);
      const pxPerM = H / (2 * d * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
      const dx = ((b.x0 + b.x1) / 2 - W / 2) / pxPerM, dy = ((b.y0 + b.y1) / 2 - (top + bottom) / 2) / pxPerM;
      const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = new THREE.Vector3().crossVectors(right, back.clone().negate()).normalize();
      look.addScaledVector(right, dx).addScaledVector(up, -dy);
    }
    return { pos: look.clone().addScaledVector(back, d), look: look.clone(), fov, shift: 0 };
  }

  // ------------------------------------------------------------------ step 2: follow
  /** The way from the shop to the park: the roads, then the park's gate (where it waits for her). */
  private planWay() {
    const t = this.h.town;
    const park = t.data.places.find((p) => p.id === 'park');
    const to: P = park ? { x: park.park[0], z: park.park[1] } : { x: 10, z: -1.75 };
    const gate: P = park ? { x: park.park[0] + (park.door[0] - park.park[0]) * 0.75, z: park.park[1] + (park.door[1] - park.park[1]) * 0.75 } : { x: 10, z: -5.7 };
    const pts: P[] = [{ ...this.carSpot }, ...this.h.kit.graph.route(this.carSpot, to), gate];
    this.way = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.3);
    this.cum = [0];
    for (let i = 1; i < this.way.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.way[i].x - this.way[i - 1].x, this.way[i].z - this.way[i - 1].z));
  }

  private total() {
    return this.cum[this.cum.length - 1] ?? 0;
  }

  private wayAt(s: number): P {
    const P = this.way, C = this.cum;
    if (!P.length) return { ...this.carSpot };
    if (s <= 0) return P[0];
    for (let i = 1; i < P.length; i++) {
      if (s <= C[i]) {
        const L = C[i] - C[i - 1] || 1, k = (s - C[i - 1]) / L;
        return { x: P[i - 1].x + (P[i].x - P[i - 1].x) * k, z: P[i - 1].z + (P[i].z - P[i - 1].z) * k };
      }
    }
    return P[P.length - 1];
  }

  /** The way's direction at `s`. */
  private wayDir(s: number): P {
    const a = this.wayAt(Math.max(0, s - 0.5)), b = this.wayAt(s + 0.5), L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / L, z: (b.z - a.z) / L };
  }

  /** How far along the way the car is (the nearest point of the way). */
  private carS() {
    const d = this.h.town.driver, P = this.way;
    let best = { s: 0, d: Infinity };
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
      const k = Math.max(0, Math.min(1, ((d.x - a.x) * dx + (d.z - a.z) * dz) / L2));
      const dd = Math.hypot(d.x - (a.x + dx * k), d.z - (a.z + dz * k));
      if (dd < best.d) best = { s: this.cum[i] + Math.sqrt(L2) * k, d: dd };
    }
    return best.s;
  }

  /** Metres of straight road ahead of `s` (to the next turn of the way). */
  private straightAhead(s: number) {
    const C = this.cum;
    for (let i = 1; i < C.length; i++) if (C[i] > s + 0.5) {
      // the piece ends at a turn of more than 20 degrees (or the end)
      let end = C[i];
      for (let j = i; j < this.way.length - 1; j++) {
        const a = this.way[j - 1], b = this.way[j], c = this.way[j + 1];
        const t = Math.abs(Math.atan2(b.x - a.x, b.z - a.z) - Math.atan2(c.x - b.x, c.z - b.z)) % (Math.PI * 2);
        if (Math.min(t, Math.PI * 2 - t) > 0.35) break;
        end = C[j + 1];
      }
      return end - s;
    }
    return 0;
  }

  /** The car parked at the park (or she is already out of it there). */
  private parkedAtPark() {
    const t = this.h.town;
    const park = t.data.places.find((p) => p.id === 'park');
    if (!park) return false;
    const near = this.carDist({ x: park.park[0], z: park.park[1] }) < 3;
    return near && (t.mode === 'out' || t.mode === 'arrive' || t.mode === 'hop' || t.mode === 'foot');
  }

  async follow(index: number) {
    await this.stage();
    if (!this.h.live()) return;
    const t = this.h.town;
    if (!this.way.length) this.planWay();
    // after a reload: it waits on the way ahead of the car
    if (this.mode !== 'lead') {
      if (this.mode === 'stuck' || this.mode === 'none') {
        this.size = S_RUN;
        this.scale.set(1, 1, 1);
        this.s = Math.min(this.total(), this.carS() + 5);
        this.lead = 5;
        const p = this.wayAt(this.s);
        if (this.sq) { this.sq.visible = true; this.sq.position.set(p.x, 0, p.z); }
      }
      this.setMode('lead');
    }
    this.chased = false;
    this.roadLead = true;
    this.h.hold(false);
    const park = t.data.places.find((p) => p.id === 'park');
    this.h.target(park ? { x: park.park[0], z: park.park[1] } : null, 'park');
    // "Follow it!": the car drives itself after it (the stick takes over at once if she wants to)
    let stop = false;
    void (async () => {
      while (!stop && this.h.live()) {
        await this.h.until(() => stop || !this.h.live() || (this.seated() && !t.auto.active && !this.parkedAtPark()));
        if (stop || !this.h.live()) return;
        await this.button('q:bs_follow', '🏎️', TEXT.bigsquish.follow.button);
        if (stop || !this.h.live()) return;
        this.log.push('follow');
        audio.whee();
        t.goTo('park');
        await this.h.wait(1.5);
      }
    })();
    const offBtn = () => { if (this.wantBtn?.id === 'q:bs_follow') this.setButton(null); };
    // her button goes while the car drives itself; it comes back if she stops
    await this.h.until(() => {
      if (!this.h.live()) return true;
      if (t.auto.active || !this.seated()) offBtn();
      return this.parkedAtPark() && this.s >= this.total() - 0.05;
    });
    stop = true;
    offBtn();
    if (this.press) this.press = null;
    if (!this.h.live()) return;
    this.h.target(null);
    // one giant leap over the fence into the pond: SPLASH
    await this.h.wait(0.4);
    if (!this.h.live()) return;
    const sa = this.soakAt(), pond = this.pond();
    audio.boing(1);
    audio.whoosh(0.8);
    this.flyTo(new THREE.Vector3(sa.x, pond.y - 0.2, sa.z), 9, 1.5, 'soak', S_RUN, S_RUN, 2);
    // the camera goes on ahead to the pond: it comes down out of the sky into the water
    await this.h.wait(0.5);
    if (!this.h.live()) return;
    this.setShot(this.leapShot());
    await this.h.until(() => !this.h.live() || this.mode === 'soak');
    if (!this.h.live()) return;
    this.splash(new THREE.Vector3(sa.x, pond.y + 0.2, sa.z), 1.4);
    const st = this.h.stage, play = st.playRect();
    const sp = this.h.kit.project(sa.x, 1, sa.z);
    this.hint.good(sp ? THREE.MathUtils.clamp(sp.x, 80, st.width - 80) : st.width / 2, sp ? THREE.MathUtils.clamp(sp.y, play.y + 150, play.y + play.h * 0.5) : play.y + 150, TEXT.bigsquish.follow.pond);
    await this.h.wait(1.6);
    if (!this.h.live()) return;
    this.shot = null;
    await this.h.wait(0.6);
    if (!this.h.live()) return;
    this.h.done(index);
  }

  // ------------------------------------------------------------------ step 3: squeeze
  async squeezeIt(index: number) {
    await this.stage();
    if (!this.h.live()) return;
    const t = this.h.town;
    if (this.mode !== 'soak') {
      // after a reload: it is in the pond already
      const sa = this.soakAt();
      this.setMode('soak');
      this.size = S_SOAK;
      if (this.sq) { this.sq.visible = true; this.sq.position.set(sa.x, this.pond().y - 0.2, sa.z); this.sq.rotation.set(0, 0, 0); }
    }
    const park = t.data.places.find((p) => p.id === 'park');
    if (!this.atPark()) {
      this.h.target(park ? { x: park.park[0], z: park.park[1] } : null, 'park');
      await this.h.until(() => !this.h.live() || this.atPark());
      if (!this.h.live()) return;
    }
    this.h.target(null);
    this.take();
    const her = this.her;
    // over to the pond; it has drunk it (bigger, glug glug); Harper comes running
    const hs = this.herSqueeze(), sa = this.soakAt();
    // on the way the camera keeps to her (half-way to the squishy is the park's big tree)
    this.frameOn(() => this.body(her, 1.2), 96);
    void this.getHarper();
    await this.walk(her, hs, 2.8);
    if (!this.h.live()) return;
    this.frameOn(() => [...this.body(her, 1.2), ...this.sqPts()], 96);
    this.face(her, sa.x, sa.z);
    if (this.size < S_SOAK - 0.01) {
      audio.bubbles(6);
      await this.h.anim(1.0, (k) => { this.size = S_RUN + (S_SOAK - S_RUN) * k; });
      if (!this.h.live()) return;
    }
    this.h.say('arianna', TEXT.bigsquish.squeeze.drink, 1.8);
    await this.h.until(() => !this.h.live() || this.harperReady());
    if (!this.h.live()) return;
    const hp = this.harper();
    this.frameOn(() => [...this.body(her, 1.2), ...this.sqPts(), ...this.body(hp, FRIEND_HEIGHT.harper)], 80);
    this.shot = this.squeezeShot();
    await this.h.wait(0.6);
    if (!this.h.live()) return;
    const n = TEXT.bigsquish.squeeze.harper.length;
    for (let i = 0; i < n; i++) {
      this.h.count(`${i}/${n}`);
      await this.button('q:bs_squeeze', '🌈', TEXT.bigsquish.squeeze.button);
      if (!this.h.live()) return;
      this.log.push('squeeze' + (i + 1));
      her.rest = 'idle';
      void her.playOnce('squeeze_hug');
      await this.h.wait(packEvent('squeeze_hug', 'squeeze') ?? 0.75);
      if (!this.h.live()) return;
      this.hug = 1;
      audio.squish();
      audio.squeak(1.1 + i * 0.15);
      const big = i === n - 1;
      const top = this.sq!.position.clone().setY(this.sq!.position.y + this.size * 0.78);
      if (big) {
        // the big one: CAM orbit round her and the squishy while time slows (the rainbow over everyone)
        this.beatOn = true;
        this.skipper();
        const sub = () => this.sq!.position.clone().setY(1.1).lerp(her.object.position.clone().setY(1.1), 0.55);
        // a slow swing round her side (never so far round that the squishy hides her)
        const orbit = this.cam.orbit(sub, { deg: 25, dist: 6.6, height: 1.4, startDeg: -5, lookY: 1.3, fov: 46, secs: 2.6, hold: 0.6 });
        void this.cam.slowmo(0.9, 0.3);
        this.bow(top, this.duckLand(1).add(new THREE.Vector3(-0.3, 0, 0)), 4.6, true, () => this.ducksLove());
        this.bow(top, new THREE.Vector3(hs.x - 2.4, 0, hs.z + 0.6), 3.4, true, null);
        void this.drip(i, n);
        await orbit;
        this.capture(null);
        this.beatOn = false;
        if (!this.h.live()) return;
      } else {
        this.bow(top, this.duckLand(i * 2), 3.2 + i * 0.4, false, () => this.ducksLove());
        void this.drip(i, n);
        await this.h.wait(1.6);
        if (!this.h.live()) return;
      }
      this.h.count(`${i + 1}/${n}`);
    }
    this.h.count(null);
    // squeezed dry: back to its size
    this.dry = true;
    await this.h.wait(0.6);
    if (!this.h.live()) return;
    audio.squish();
    this.splash(this.sq!.position.clone().setY(0.3), 0.8);
    await this.h.anim(0.9, (k) => { this.size = S_SOAK + (S_RUN - S_SOAK) * k; });
    if (!this.h.live()) return;
    if (hp) void hp.playOnce('clap');
    her.play('cheer', 1, 0.3);
    this.h.done(index);
    await this.h.talk(TEXT.bigsquish.squeeze.after);
    if (!this.h.live()) return;
    her.play('idle', 1, 0.3);
    this.shot = null;
    this.letGo();
  }

  /** Harper (the park's own) comes over to the squishy; resolves when she stands there (or she never came). */
  private harperT = 0;
  private async getHarper() {
    const t = this.h.town;
    this.harperT = 0;
    await this.h.until(() => !this.h.live() || !t.park || (!!t.park.friend('harper').actor && t.park.friend('harper').appear >= 1) || this.harperT > 8);
    const p = t.park;
    if (!this.h.live() || !p) return;
    const f = p.friend('harper');
    if (!f.actor) { this.harperDone = true; return; }
    f.state = 'busy';
    f.walking = false;
    if (f.bubble) f.bubble.el.hidden = true;
    this.harperHeld = true;
    const to = this.harperSpot();
    f.actor.play('run', 1, 0.2);
    await this.walk(f.actor, to, 2.4);
    if (!this.h.live()) return;
    // she half faces the camera (south-south-west): she sees the squeeze and the drips land on her face
    this.face(f.actor, to.x - 0.3, to.z + 1);
    f.actor.play('idle', 1, 0.3);
    this.harperDone = true;
  }
  private harperDone = false;
  private harperReady() {
    return this.harperDone || this.harperT > 10;
  }

  /** Drips on Harper (she loves it: a jump, a line). */
  private async drip(i: number, n: number) {
    await this.h.wait(0.45);
    const hp = this.harper();
    if (!this.h.live()) return;
    if (hp) {
      const at = hp.object.position.clone().setY(FRIEND_HEIGHT.harper + 0.3);
      this.h.kit.fx.burst(at, 0xbfe9ff, 16);
      this.h.kit.fx.burst(at, 0xffffff, 8);
      void hp.playOnce(i === n - 1 ? 'jump' : i ? 'clap' : 'jump');
    }
    this.h.say('harper', TEXT.bigsquish.squeeze.harper[i], 1.8);
  }

  private ducksLove() {
    this.duckHop = DUCK_HOP;
    audio.squeak(1.6);
    void this.h.wait(0.18).then(() => audio.squeak(1.9));
    for (const d of this.h.town.park?.items.ducks ?? []) this.h.kit.fx.burst(d.position.clone().setY(this.pond().y + 0.4), 0xbfe9ff, 6);
  }

  /** The squeeze shot: from the south-south-east, low, her (three-quarters from the front), the squishy, Harper. */
  /** The splash: the squeeze shot's side, wider, with sky above it for the fall. */
  private leapShot(): CamPose {
    const sa = this.soakAt(), r = S_RUN * 0.7, p = this.pond();
    const pts = [
      new THREE.Vector3(sa.x - r - 1.2, 0, sa.z), new THREE.Vector3(sa.x + r + 1.2, 0, sa.z),
      new THREE.Vector3(sa.x, S_RUN + 2.6, sa.z), new THREE.Vector3(p.x, p.y, p.z + p.rz * 0.6),
    ];
    return this.fit(pts, SQUEEZE_AZ, 18, 42);
  }

  private squeezeShot(): CamPose {
    const hs = this.herSqueeze(), sa = this.soakAt(), hp = this.harperSpot(), r = S_SOAK * 0.5;
    const pts = [
      new THREE.Vector3(hs.x, 0, hs.z), new THREE.Vector3(hs.x, 1.45, hs.z),
      // the squishy's near half (its far side may leave the picture: she stays big)
      new THREE.Vector3(sa.x - r, 0, sa.z), new THREE.Vector3(sa.x + 0.3, 0, sa.z), new THREE.Vector3(sa.x, S_SOAK * 0.85, sa.z),
      new THREE.Vector3(hp.x, 0, hp.z), new THREE.Vector3(hp.x, FRIEND_HEIGHT.harper + 0.3, hp.z),
      new THREE.Vector3(sa.x, S_SOAK + 0.6, sa.z),
    ];
    return this.fit(pts, SQUEEZE_AZ, 16, 40);
  }

  // ------------------------------------------------------------------ step 4: home
  async home(index: number) {
    await this.stage();
    if (!this.h.live()) return;
    const t = this.h.town;
    if (this.mode === 'none' || this.mode === 'stuck') {
      // after a reload: it waits by the car
      this.size = S_RUN;
      if (this.sq) { this.sq.visible = true; const d = t.driver; this.sq.position.set(d.x + Math.cos(d.yaw) * 2.6, 0, d.z - Math.sin(d.yaw) * 2.6); }
      this.setMode('soak');
    }
    // back in the car: it hops onto the roof
    if (this.mode !== 'roof') {
      this.h.target(null, null);
      await this.h.until(() => !this.h.live() || this.seated());
      if (!this.h.live()) return;
      this.h.hold(true);
      this.roofY = this.carTop();
      await this.h.wait(0.3);
      if (!this.h.live()) return;
      this.h.say('arianna', TEXT.bigsquish.home.hop, 1.6);
      audio.boing(0.9);
      this.flyTo(this.roofPoint(), 6, 1.2, 'roof', this.size, S_ROOF, 1);
      await this.h.until(() => !this.h.live() || this.mode === 'roof');
      if (!this.h.live()) return;
      audio.squish();
      this.h.hold(false);
    }
    // to Pippa (the arrows, Baxter's "Let's go!"); at the shop the car stops by itself
    this.h.target(this.carSpot, 'squishy_shop');
    await this.h.until(() => !this.h.live() || this.atShop());
    if (!this.h.live()) return;
    this.h.target(null, null);
    if (t.auto.active) t.auto.stop('quest');
    if (this.h.kit.ui.selected) this.h.kit.ui.toggleWhere(null);
    this.h.hold(true);
    const pip = this.pippa, ph = this.pippaHome, ha = this.homeAt;
    t.questLook = { x: (ha.x + t.driver.x) / 2, z: (ha.z + t.driver.z) / 2 };
    if (pip) { void Promise.race([pip.moveTo(ph.x, ph.z, 1.4), this.h.wait(2.5)]).then(() => { pip.stop(); this.face(pip, ha.x, ha.z); }); }
    // a low three-quarter shot from the road side: her in the car, the squishy coming down, Pippa's hug
    this.setShot(this.homeShot());
    await this.h.wait(0.9);
    if (!this.h.live()) return;
    // down off the roof, into Pippa's arms
    audio.boing(0.8);
    this.flyTo(new THREE.Vector3(ha.x, 0, ha.z), 2.4, 0.8, 'home', S_ROOF, S_RUN, 0);
    await this.h.until(() => !this.h.live() || this.mode === 'home');
    if (!this.h.live()) return;
    if (this.sq) this.sq.rotation.y = this.outYaw();
    if (pip) {
      this.face(pip, ha.x, ha.z);
      void pip.playOnce('squeeze_hug');
      await this.h.wait(packEvent('squeeze_hug', 'squeeze') ?? 0.75);
      this.hug = 1;
      audio.squish();
      this.h.kit.fx.burst(new THREE.Vector3(ha.x, 1.8, ha.z), 0xff8fb3, 20);
    }
    await this.h.wait(0.6);
    if (!this.h.live()) return;
    this.h.done(index);
    await this.h.talk(TEXT.bigsquish.home.after);
  }

  private homeShot(): CamPose {
    const d = this.h.town.driver, ph = this.pippaHome, ha = this.homeAt;
    const pts = [
      new THREE.Vector3(d.x, 0, d.z), new THREE.Vector3(d.x, this.roofY + S_ROOF * 0.8, d.z),
      new THREE.Vector3(ph.x, 0, ph.z), new THREE.Vector3(ph.x, PIPPA_H + 0.2, ph.z),
      new THREE.Vector3(ha.x, 0, ha.z), new THREE.Vector3(ha.x, S_RUN + 0.4, ha.z),
    ];
    return this.fit(pts, -35 + THREE.MathUtils.radToDeg(this.outYaw()), 16, 40);
  }

  /** The car's top (its body, not the people in it). */
  private carTop() {
    const t = this.h.town, bb = new THREE.Box3(), skip = new Set<THREE.Object3D>([t.girl.object, t.dog.object]);
    t.car.root.updateMatrixWorld(true);
    t.car.root.traverse((o) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (skip.has(p)) return;
      if ((o as THREE.Mesh).isMesh && o.visible) bb.expandByObject(o, false);
    });
    return bb.isEmpty() ? 1.1 : bb.max.y;
  }

  /** On the car, over its back half. */
  private roofPoint() {
    const t = this.h.town, d = t.driver;
    const back = -t.car.length * 0.18;
    return new THREE.Vector3(d.x + Math.sin(d.yaw) * back, this.roofY - 0.08, d.z + Math.cos(d.yaw) * back);
  }

  // ------------------------------------------------------------------ the squishy every frame
  /** A flight (an arc, size changing on the way) into another mode. */
  private flyTo(to: V3, peak: number, dur: number, next: SqMode, size0: number, size1: number, spin: number) {
    const from = this.sq ? this.sq.position.clone() : to.clone();
    this.arc = { from, to: to.clone(), peak, dur, spin, next, size0, size1 };
    this.setMode('pop');
    this.log.push('fly:' + next);
  }

  private updateSquishy(dt: number) {
    const g = this.sq;
    if (!g) return;
    this.modeT += dt;
    this.hug = Math.max(0, this.hug - dt * 2.2);
    let sx = 1, sy = 1, sz = 1, y = 0, k: number;
    switch (this.mode) {
      case 'none':
        g.visible = false;
        return;
      case 'stuck': {
        // squeezed in the door frame (narrower than it is), wobbling; each push thinner and taller
        this.squeeze += (this.squeezeWant - this.squeeze) * Math.min(1, dt * 7);
        this.wob = Math.max(0, this.wob - dt);
        const q = this.squeeze, w = Math.sin(this.modeT * 9) * 0.02 + (this.wob > 0 ? Math.sin(this.modeT * 40) * 0.05 * this.wob : 0);
        sx = 0.78 - 0.3 * q + w;
        sy = 1.06 + 0.3 * q - w;
        sz = 0.9 - 0.12 * q;
        break;
      }
      case 'pop': {
        const a = this.arc!;
        k = Math.min(1, this.modeT / a.dur);
        g.position.lerpVectors(a.from, a.to, k);
        g.position.y = a.from.y + (a.to.y - a.from.y) * k + Math.sin(Math.PI * k) * a.peak;
        this.size = a.size0 + (a.size1 - a.size0) * k;
        g.rotation.x = Math.sin(Math.PI * k) * 0.5 * a.spin + k * Math.PI * 2 * a.spin;
        // stretched in the air
        const air = Math.sin(Math.PI * k);
        sx = 1 - 0.12 * air; sy = 1 + 0.22 * air; sz = 1 - 0.12 * air;
        y = g.position.y;
        if (k >= 1) {
          g.rotation.x = 0;
          this.arc = null;
          if (a.next !== 'roof' && a.next !== 'soak') { audio.boing(0.7); this.hopT = 0.25; }
          this.setMode(a.next);
        }
        break;
      }
      case 'lead': {
        // bouncing along the way a little ahead of the car; at the park gate it bounces on the spot
        // on the road it keeps where the top-down town camera sees it: close when the way runs across the (portrait)
        // screen, further when it runs up or down it
        if (this.roadLead) {
          const wd = this.wayDir(this.s), goal = 2.8 + 4.2 * Math.abs(wd.z);
          this.lead += THREE.MathUtils.clamp(goal - this.lead, -2 * dt, 2 * dt);
        }
        const want = Math.min(this.total(), Math.max(this.s, this.carS() + this.lead));
        const moving = want - this.s > 0.05;
        this.s = Math.min(want, this.s + LEAD_V * dt);
        const p = this.wayAt(this.s), dir = this.wayDir(this.s);
        g.position.x = p.x;
        g.position.z = p.z;
        // on the way it faces the way; waiting, it turns round to look at her (catch me!)
        const d = this.h.town.driver, faceYaw = moving ? Math.atan2(dir.x, dir.z) : Math.atan2(d.x - p.x, d.z - p.z);
        g.rotation.y += Math.atan2(Math.sin(faceYaw - g.rotation.y), Math.cos(faceYaw - g.rotation.y)) * Math.min(1, dt * 4);
        this.hopT += dt * (moving ? 1.35 : 1.1);
        const ph = this.hopT % 1, up = Math.sin(Math.PI * ph);
        const tall = moving ? 1.6 : 0.7;
        y = up * tall;
        // a squash on each landing
        const land = Math.max(0, 1 - ph / 0.12) + Math.max(0, (ph - 0.9) / 0.1);
        sx = sz = 1 + 0.16 * land - 0.06 * up;
        sy = 1 - 0.22 * land + 0.12 * up;
        if (ph < this.boingT) {
          const near = this.carDist({ x: p.x, z: p.z }) < 24;
          if (near) audio.boing(moving ? 0.35 : 0.2);
        }
        this.boingT = ph;
        break;
      }
      case 'soak': {
        // sloshing about, full of pond; the squeeze flattens it
        const w = Math.sin(this.modeT * 2.2) * 0.03;
        sx = sz = 1 + w + 0.22 * this.hug;
        sy = 1 - w - 0.3 * this.hug;
        y = g.position.y;
        break;
      }
      case 'roof': {
        const p = this.roofPoint(), d = this.h.town.driver;
        g.position.set(p.x, p.y, p.z);
        g.rotation.y = d.yaw;
        const w = Math.sin(this.modeT * 6) * 0.03 * Math.min(1, Math.abs(d.v) / 2);
        sx = sz = 1 + w;
        sy = 1 - w;
        y = p.y;
        break;
      }
      case 'home': {
        const w = Math.sin(this.modeT * 2) * 0.02;
        sx = sz = 1 + w + 0.2 * this.hug;
        sy = 1 - w - 0.28 * this.hug;
        break;
      }
    }
    g.visible = true;
    if (this.mode !== 'pop' && this.mode !== 'roof' && this.mode !== 'soak') g.position.y = y;
    this.scale.set(sx, sy, sz);
    g.scale.set(this.size * sx, this.size * sy, this.size * sz);
  }

  // ------------------------------------------------------------------ rainbows and splashes
  /** A rainbow arc from `a` to `b` (its top `peak` m up), growing out of the squishy; `onLand` when it reaches b. */
  private bow(a: V3, b: V3, peak: number, big: boolean, onLand: (() => void) | null) {
    const g = new THREE.Group();
    g.name = 'quest_rainbow';
    const w = big ? 0.15 : 0.11;
    const chord = b.clone().sub(a).setY(0), L = chord.length() || 1;
    chord.divideScalar(L);
    RAINBOW.forEach((c, i) => {
      // concentric bands: each one a little lower and shorter (red on the outside)
      const a1 = a.clone().addScaledVector(chord, i * w * 0.6), b1 = b.clone().addScaledVector(chord, -i * w * 0.6);
      const top = Math.max(a1.y, b1.y) + peak - i * w * 0.95;
      const mid = a1.clone().lerp(b1, 0.5);
      const ctrl = mid.setY(2 * top - (a1.y + b1.y) / 2);
      const curve = new THREE.QuadraticBezierCurve3(a1, ctrl, b1);
      const geo = new THREE.TubeGeometry(curve, 48, w * 0.55, 6, false);
      geo.setDrawRange(0, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
      m.renderOrder = 2;
      g.add(m);
    });
    this.h.town.scene.add(g);
    this.things.push(g);
    this.bows.push({ g, t: 0, grow: big ? 0.7 : 0.5, life: big ? 3.2 : 2.4, end: b.clone(), landed: false, onLand });
    this.h.kit.fx.burst(a.clone(), 0xbfe9ff, 18);
    audio.whoosh(1.5);
    audio.sparkle(0.12);
    this.log.push('rainbow' + (big ? ':big' : ''));
  }

  private updateBows(dt: number) {
    for (const b of this.bows) {
      b.t += dt;
      const k = Math.min(1, b.t / b.grow);
      const fade = Math.max(0, Math.min(1, (b.life - b.t) / 0.6));
      for (const o of b.g.children) {
        const m = o as THREE.Mesh, geo = m.geometry as THREE.TubeGeometry;
        const per = (geo.index?.count ?? 0) / 48;
        geo.setDrawRange(0, Math.floor(48 * k) * per);
        (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * fade;
      }
      if (k >= 1 && !b.landed) {
        b.landed = true;
        this.splash(b.end.clone().setY(b.end.y + 0.2), 0.6);
        b.onLand?.();
      }
      if (b.t >= b.life) b.g.removeFromParent();
    }
    this.bows = this.bows.filter((b) => b.t < b.life);
  }

  private splash(at: V3, k: number) {
    audio.splash(0.18 * k, 0.5);
    for (const c of [0xbfe9ff, 0xffffff, 0x7cc8ff]) this.h.kit.fx.burst(at.clone(), c, Math.round(18 * k));
  }

  // ------------------------------------------------------------------ every frame
  frame(dt: number) {
    this.cam.update(dt);
    const sdt = dt * this.cam.timeScale;
    this.harperT += dt;
    this.pippa?.update(sdt);
    for (const [a, yaw] of this.faces) {
      if (a.moving) continue;
      if (a.turnTo(yaw, dt, 8) < 0.01) this.faces.delete(a);
    }
    this.updateSquishy(sdt);
    this.updateBows(sdt);
    // the ducks hop when the rainbow lands on them (after the park placed them this frame)
    if (this.duckHop > 0) {
      this.duckHop = Math.max(0, this.duckHop - dt);
      const u = 1 - this.duckHop / DUCK_HOP;
      this.h.town.park?.items.ducks.forEach((d, i) => { d.position.y += Math.max(0, Math.sin(Math.PI * Math.min(1, u * 1.6 - i * 0.12))) * 0.28; });
    }
    // the low chase on the long straight to the park (CAM dolly from in front of the squishy, looking back at her car)
    const t = this.h.town;
    // out of the car while it soaks in the pond: the squeeze comes next, so no "Get in" (one way to play)
    if (this.mode === 'soak' && !this.dry && t.mode === 'foot' && this.h.kit.ui.actionId === 'backcar') this.h.kit.ui.setAction(null);
    // leading on the road: the town camera leans toward it so the car and the squishy both stay in the picture
    const leanOn = !!this.sq && this.mode === 'lead' && this.roadLead && t.mode === 'drive' && !this.beatView;
    if (leanOn) { t.questLook = { x: this.sq!.position.x, z: this.sq!.position.z }; t.questLookDrive = true; this.leaned = true; }
    else if (this.leaned) { t.questLookDrive = false; t.questLook = null; this.leaned = false; }
    if (this.mode === 'lead' && !this.chased && t.auto.active && this.seated() && Math.abs(t.driver.v) > 2.5) {
      const cs = this.carS();
      if (cs > 6 && this.straightAhead(cs) > 24 && this.s - cs > this.lead - 1.5) void this.chase(cs);
    }
    this.shotK = THREE.MathUtils.clamp(this.shotK + (this.shot ? 1 : -1) * dt / 0.8, 0, 1);
    // the shop's parking ring is a tall glowing band from these low shots: hidden while one of them is on
    const ring = t.rings.find((r) => r.place.id === 'squishy_shop');
    if (ring) {
      if (this.shotK > 0.01 && this.nearShop()) { ring.group.visible = false; this.ringHid = true; }
      else if (this.ringHid) { ring.group.visible = true; this.ringHid = false; }
    }
    if (this.shotMix < 1) this.shotMix = Math.min(1, this.shotMix + dt / 0.7);
    // the town camera: a beat, else the held shot; the park camera frames the step while it runs on foot
    let view: CamPose | null = null;
    if (this.beatView) view = this.beatView;
    else if (this.shotK > 0.001) view = this.shotPose();
    if (view) { t.questView = view; this.wroteView = true; }
    else if (this.wroteView) { t.questView = null; this.wroteView = false; }
    if (this.onFoot && this.focus && t.park) { t.questFocus = t.park.view(this.focus(), this.focusPx); this.wroteFocus = true; }
    else if (this.wroteFocus) { t.questFocus = null; this.wroteFocus = false; }
    this.hint.update(dt);
  }

  private async chase(cs: number) {
    this.chased = true;
    this.log.push('chase');
    const dir0 = this.wayDir(cs);
    const fwd = new THREE.Vector3(dir0.x, 0, dir0.z);
    const t = this.h.town;
    this.beatOn = true;
    this.skipper();
    // the subject: between the squishy and the car, nearer the squishy; the camera ahead of it on the road, low
    const sub = () => {
      const s = this.sq!.position, d = t.driver;
      return new THREE.Vector3(s.x + (d.x - s.x) * 0.3, 0.9, s.z + (d.z - s.z) * 0.3);
    };
    await this.cam.dolly(sub, { dir: fwd, from: 13, to: 10, height: 1.5, lookY: 1.2, fov: 40, secs: 2.8, hold: 1.2 });
    this.capture(null);
    this.beatOn = false;
  }

  /** The next held shot: a short move from the one on screen. */
  private setShot(p: CamPose) {
    if (this.shot && this.shotK > 0.5) { this.shotFrom = this.shotPose(); this.shotMix = 0; }
    this.shot = p;
  }

  private shotPose(): CamPose {
    const b = this.h.town.questBase, k = this.shotK * this.shotK * (3 - 2 * this.shotK);
    if (this.shot) this.shotLast = this.shot;
    let s = this.shotLast!;
    if (this.shotFrom && this.shotMix < 1) {
      const f = this.shotFrom, m = this.shotMix * this.shotMix * (3 - 2 * this.shotMix);
      s = { pos: f.pos.clone().lerp(s.pos, m), look: f.look.clone().lerp(s.look, m), fov: f.fov + (s.fov - f.fov) * m, shift: 0 };
    }
    const pos = b.pos.clone().lerp(s.pos, k);
    this.clearTree(pos);
    return { pos, look: b.look.clone().lerp(s.look, k), fov: b.fov + (s.fov - b.fov) * k, shift: b.shift * (1 - k) };
  }

  /** A speaker's head in the world (Pippa, and Harper while she is in the squishy's step). */
  head(who: Who): V3 | null {
    if (who === 'pippa' && this.pippa) return this.pippa.object.position.clone().setY(PIPPA_H + 0.15);
    if (who === 'harper') { const a = this.harper(); return a ? a.object.position.clone().setY(FRIEND_HEIGHT.harper + 0.12) : null; }
    return null;
  }

  describe() {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const g = this.sq, kit = this.h.kit;
    let box: { x: number; y: number; w: number; h: number } | null = null;
    if (g && g.visible) {
      const bb = new THREE.Box3().setFromObject(g);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, ok = true;
      for (let i = 0; i < 8; i++) {
        const s = kit.project(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
        if (!s) { ok = false; break; }
        x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
      }
      if (ok) box = { x: r2(x0), y: r2(y0), w: r2(x1 - x0), h: r2(y1 - y0) };
    }
    const her = this.her.object.getWorldPosition(new THREE.Vector3());
    return {
      mode: this.mode,
      squishy: g ? { x: r2(g.position.x), y: r2(g.position.y), z: r2(g.position.z), size: r2(this.size), squeeze: r2(this.squeeze), box } : null,
      s: r2(this.s), way: r2(this.total()),
      pippa: this.pippa ? { x: r2(this.pippa.object.position.x), z: r2(this.pippa.object.position.z), clip: this.pippa.current } : null,
      her: { x: r2(her.x), y: r2(her.y), z: r2(her.z), seated: this.her.object.parent === this.h.town.car.seat, clip: this.her.current },
      harper: this.harper() ? { x: r2(this.harper()!.object.position.x), z: r2(this.harper()!.object.position.z), held: this.harperHeld } : null,
      button: this.wantBtn?.id ?? null,
      rainbows: this.bows.length,
      shot: this.shotK > 0.5 ? { pos: [r2(this.shotLast!.pos.x), r2(this.shotLast!.pos.y), r2(this.shotLast!.pos.z)], look: [r2(this.shotLast!.look.x), r2(this.shotLast!.look.y), r2(this.shotLast!.look.z)], fov: this.shotLast!.fov } : null,
      herScreen: [kit.project(her.x, her.y, her.z), kit.project(her.x, her.y + 1.2, her.z)],
      beat: this.beatOn,
      chased: this.chased,
      cam: this.cam.describe(),
      log: this.log.slice(-20),
    };
  }

  dispose() {
    if (this.ringHid) { const r = this.h.town.rings.find((q) => q.place.id === 'squishy_shop'); if (r) r.group.visible = true; this.ringHid = false; }
    if (this.h.kit.input.capture) this.capture(null);
    this.cam.stop();
    this.h.stage.container.classList.remove('q-cine');
    const t = this.h.town;
    if (this.wroteView) t.questView = null;
    if (this.wroteFocus) t.questFocus = null;
    if (this.onFoot) t.questFoot = false;
    if (this.leaned) { t.questLookDrive = false; t.questLook = null; }
    if (this.harperHeld) t.park?.release('harper');
    this.hint.set(null);
    this.hint.root.remove();
    for (const o of this.things) o.removeFromParent();
    this.things = [];
    if (this.pippa) { this.pippa.object.removeFromParent(); freeObject(this.pippa.object); }
    this.pippa = null;
  }
}
