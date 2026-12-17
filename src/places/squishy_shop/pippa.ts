// Pippa, the shop clerk (model `clerk`, 1.52 m), behind a small counter with a till at the right of the
// surprise machine. The shop is one flat picture (a wall, the shelf, the machine), so the counter and Pippa
// stand in the free corner beside the machine's foot, in front of the "dim" plane that the reveal draws, so
// she can clap and cheer while the squishy is shown. She never covers a shelf cell, a button or the squishy
// in her hands: the scene gives her the free width (layout) and the test checks the boxes.
//   idle (now and then a look around), waves and says one line when Arianna comes in, claps when a go on the
//   machine is paid, cheers when a new squishy comes out, nods when she picks one from the collection.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { audio } from '../../core/audio';
import type { ClipInfo } from '../../core/models';
import { Actor } from '../../game/actor';
import { addPackClips } from '../../game/clip-pack';
import { LOOKS, makePerson } from '../../game/placeholder';

const HEIGHT = 1.52;
const CONTRACT = ['idle', 'walk', 'run', 'cheer', 'wave', 'sit', 'look_around', 'pickup', 'sleep', 'drive'];
const PACK = ['talk', 'nod', 'clap'];
/** Her depth: in front of the reveal's dim plane (z 1.9), behind the squishy in her hands (z 2.5). */
export const PIPPA_Z = 2.0;
const COUNTER_Z = 2.3;

export const PIPPA_LINES = {
  greet: 'Hi, Arianna! New squishies today!',
  bought: 'Yay, a squishy!',
  fresh: 'A new one! Wow!',
  again: 'Nice one!',
  look: 'Ooh, pretty!',
  tap: 'Squish squish!',
};

export interface PippaLayout {
  /** Centre of her spot and the floor line, column px. */
  cx: number;
  floorY: number;
  /** Her height and the counter's width, column px. */
  heightPx: number;
  counterW: number;
  /** The right edge she must stay inside (column px): her waving arm reaches about 0.32 of her height to the side. */
  maxRight?: number;
}

export type PippaConvert = (px: number, py: number, z: number) => THREE.Vector3;

function defaults(): Record<string, ClipInfo> {
  const out: Record<string, ClipInfo> = {};
  for (const n of CONTRACT) out[n] = n === 'walk' ? { speed: 0.8 } : n === 'run' ? { speed: 2.2 } : {};
  return out;
}

export class Pippa {
  readonly group = new THREE.Group();
  actor: Actor | null = null;
  /** True once the model and her extra clips are in. */
  ready = false;
  real = false;
  private disposed = false;
  private counter = new THREE.Group();
  private till = new THREE.Group();
  private drawer = new THREE.Mesh();
  private dingT = 0;
  private lay: PippaLayout | null = null;
  private convert: PippaConvert | null = null;
  private pxPerMetre = 100;
  private say: HTMLDivElement;
  private sayT = 0;
  private sayText = '';
  private timer = 3;
  private want = 'idle';
  private greeted = false;
  private busyT = 0;
  private bits: { dispose(): void }[] = [];
  /** What she did last (tests). */
  last = { clip: 'idle', line: '' };

  constructor(private scene: THREE.Scene, root: HTMLElement) {
    this.say = document.createElement('div');
    this.say.className = 'pl-squishy_shop-say';
    this.say.hidden = true;
    root.appendChild(this.say);
    this.buildCounter();
    this.group.position.z = PIPPA_Z;
    scene.add(this.group, this.counter);
  }

  private track<T extends { dispose(): void }>(o: T) {
    this.bits.push(o);
    return o;
  }

  /** The counter (pink, rounded) with the till on it, in unit size: layout() scales it to px. */
  private buildCounter() {
    const body = new THREE.Mesh(this.track(new RoundedBoxGeometry(1, 1, 1, 3, 0.1)), this.track(new THREE.MeshStandardMaterial({ color: 0xffb0cf, roughness: 0.6 })));
    const top = new THREE.Mesh(this.track(new RoundedBoxGeometry(1.08, 0.12, 1.1, 3, 0.05)), this.track(new THREE.MeshStandardMaterial({ color: 0xfff0dc, roughness: 0.7 })));
    top.position.y = 0.5;
    body.position.y = 0;
    const stripe = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.02, 0.12, 0.02)), this.track(new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.5 })));
    stripe.position.set(0, 0.08, 0.5);
    this.counter.add(body, top, stripe);
    // the till: a little box with a screen and a drawer that pops out on a "ding" (1 unit wide; layout() sizes it)
    const tillBody = new THREE.Mesh(this.track(new RoundedBoxGeometry(1, 0.62, 0.8, 3, 0.1)), this.track(new THREE.MeshStandardMaterial({ color: 0x7fd0ff, roughness: 0.4 })));
    tillBody.position.y = 0.31;
    const screen = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.66, 0.26, 0.04)), this.track(new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe27a, emissiveIntensity: 0.4 })));
    screen.position.set(0, 0.52, 0.41);
    screen.rotation.x = -0.4;
    this.drawer = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.86, 0.1, 0.6)), this.track(new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.4, metalness: 0.2 })));
    this.drawer.position.set(0, 0.1, 0.1);
    this.till.add(tillBody, screen, this.drawer);
    this.till.position.z = COUNTER_Z + 0.2;
    this.scene.add(this.till);
  }

  async load() {
    try {
      const actor = await Actor.create('clerk', HEIGHT, () => makePerson({ ...LOOKS.arianna, top: 0xe8505b, bottom: 0x3a4f7a, hair: 0x2c1d17 }, HEIGHT), defaults());
      if (this.disposed) return;
      this.real = actor.has('wave') && actor.sidecar.clips !== undefined && !!actor.model.getObjectByName('hips');
      await addPackClips(actor, PACK);
      if (this.disposed) return;
      this.actor = actor;
      actor.yaw = 0;
      this.group.add(actor.object);
      actor.play('idle');
      actor.update(0);
      this.place();
    } catch (e) {
      console.warn('[art] shop: Pippa could not be set up', e);
    }
    this.ready = true;
  }

  /** Where she stands: behind her counter, a little to its left when the screen's edge is near (her whole body, arms out, stays in the picture). */
  private standX(l: PippaLayout) {
    return l.maxRight === undefined ? l.cx : l.cx - Math.max(0, l.cx + 0.25 * l.heightPx - l.maxRight);
  }

  /** Where she stands (from the scene's layout); called whenever the screen changes. */
  layout(l: PippaLayout, convert: PippaConvert) {
    this.lay = l;
    this.convert = convert;
    this.place();
  }

  private place() {
    const l = this.lay, cv = this.convert;
    if (!l || !cv) return;
    const sx = this.standX(l);
    const feet = cv(sx, l.floorY, PIPPA_Z);
    const head = cv(sx, l.floorY - l.heightPx, PIPPA_Z);
    const unitsPerMetre = (head.y - feet.y) / HEIGHT;
    this.pxPerMetre = l.heightPx / HEIGHT;
    this.group.position.set(feet.x, feet.y, PIPPA_Z);
    this.group.scale.setScalar(unitsPerMetre);
    // the counter: 0.6 m tall, as wide as the space allows, in front of her legs
    const ch = 0.6 * this.pxPerMetre;
    const a = cv(l.cx, l.floorY + 10, COUNTER_Z), b = cv(l.cx, l.floorY + 10 - ch, COUNTER_Z);
    const a2 = cv(l.cx - l.counterW / 2, l.floorY, COUNTER_Z), b2 = cv(l.cx + l.counterW / 2, l.floorY, COUNTER_Z);
    const h = b.y - a.y, w = b2.x - a2.x;
    this.counter.scale.set(w, h, w * 0.5);
    this.counter.position.set(a.x, a.y + h / 2, COUNTER_Z + (w * 0.5) / 2);
    // the till keeps its shape: 0.4 of the counter's width, on its top, a little to the right
    const tw = w * 0.4;
    this.till.scale.setScalar(tw);
    this.till.position.set(a.x + w * 0.2, a.y + h + 0.06 * h, COUNTER_Z + w * 0.25);
  }

  /** Her box in column px (feet to the top of her head, arms out), for the tests. */
  box() {
    const l = this.lay;
    if (!l) return null;
    const w = Math.min(l.counterW, l.heightPx * 0.62);
    return { x: this.standX(l) - w / 2, y: l.floorY - l.heightPx, w, h: l.heightPx };
  }

  counterBox() {
    const l = this.lay;
    if (!l) return null;
    const h = 0.6 * this.pxPerMetre;
    return { x: l.cx - l.counterW / 2, y: l.floorY + 10 - h, w: l.counterW, h };
  }

  /** The bubble's box in column px (null when hidden). */
  bubbleBox(col: DOMRect) {
    if (this.say.hidden) return null;
    const r = this.say.getBoundingClientRect();
    return { x: r.left - col.left, y: r.top - col.top, w: r.width, h: r.height, text: this.sayText };
  }

  // ------------------------------------------------------------------ what she does
  private once(clip: string) {
    const a = this.actor;
    if (!a || !a.has(clip)) return;
    if (a.current === clip) a.play('idle', 1, 0);
    this.last.clip = clip;
    void a.playOnce(clip);
  }

  private speak(text: string, secs = 2.8) {
    this.sayText = text;
    this.sayT = secs;
    this.last.line = text;
    if (!this.group.visible) { this.say.hidden = true; return; }   // no room for her (a short column): no bubble either
    this.say.textContent = text;
    this.say.hidden = false;
    this.last.line = text;
    this.say.classList.remove('in');
    void this.say.offsetWidth;
    this.say.classList.add('in');
    this.placeBubble();
  }

  /** Above her head, or as far left as the screen allows, and never on the shelf (its bottom is the minimum y). */
  private minY = 0;
  setMinBubbleY(y: number) {
    this.minY = y;
  }
  private placeBubble() {
    const l = this.lay;
    if (!l || this.say.hidden) return;
    const w = this.say.offsetWidth, h = this.say.offsetHeight;
    const colW = (this.say.parentElement?.clientWidth ?? 390);
    const right = Math.min(colW - 8, l.cx + w * 0.5 + 24);
    let x = right - w;
    x = Math.max(8, x);
    let y = l.floorY - l.heightPx - h - 8;
    y = Math.max(this.minY + 4, y);
    this.say.style.left = `${x.toFixed(0)}px`;
    this.say.style.top = `${y.toFixed(0)}px`;
    this.say.style.setProperty('--tail', `${Math.max(16, Math.min(w - 16, l.cx - x)).toFixed(0)}px`);
  }

  /** She waves and says hello (once per visit unless forced). */
  greet(force = false) {
    if (this.greeted && !force) return false;
    this.greeted = true;
    this.once('wave');
    this.busyT = 2.4;
    this.speak(PIPPA_LINES.greet, 3.4);
    audio.pop(1.2, 0.12);
    return true;
  }

  /** A go on the machine was paid: a little clap and a happy line. */
  bought() {
    this.clap(1.4);
    this.speak(PIPPA_LINES.bought, 1.8);
    this.ding();
  }

  /** The squishy that came out is new: she cheers (again: a clap and a nod). */
  found(fresh: boolean) {
    if (fresh) {
      this.once('cheer');
      this.busyT = 1.8;
      this.speak(PIPPA_LINES.fresh, 2.2);
    } else {
      this.clap(1.2);
      this.speak(PIPPA_LINES.again, 1.8);
    }
  }

  /** She picked one from the collection to look at: Pippa nods and talks about it. */
  looks() {
    this.once('nod');
    this.busyT = 1.2;
    this.speak(PIPPA_LINES.look, 1.8);
  }

  /** A quest line (src/places/squishy_shop/quest.ts): she says it, with a clap (cheer) or a nod. */
  questLine(text: string, cheer = false, secs = 3) {
    if (cheer) this.clap(1.6);
    else this.once('nod');
    this.busyT = Math.max(this.busyT, 1.2);
    this.speak(text, secs);
    audio.pop(1.2, 0.12);
  }

  /** A tap on her: a wave. */
  tapped() {
    this.once('wave');
    this.busyT = 1.4;
    this.speak(PIPPA_LINES.tap, 1.4);
    audio.pop(1.3, 0.1);
  }

  private clap(secs: number) {
    const a = this.actor;
    if (!a) return;
    if (a.has('clap')) {
      this.want = 'clap';
      this.timer = secs;
      this.last.clip = 'clap';
      a.rest = 'clap';
      a.play('clap');
    } else this.once('cheer');
    this.busyT = secs;
  }

  /** The till pops its drawer (a ding). */
  ding() {
    this.dingT = 0.35;
    audio.ding(1.4);
  }

  // ------------------------------------------------------------------ frame
  update(dt: number, entered: boolean) {
    const a = this.actor;
    if (this.sayT > 0) {
      this.sayT -= dt;
      this.say.classList.toggle('out', this.sayT < 0.25);
      if (this.sayT <= 0) this.say.hidden = true;
    }
    if (this.dingT > 0) this.dingT = Math.max(0, this.dingT - dt);
    this.drawer.position.z = 0.1 + Math.sin((this.dingT / 0.35) * Math.PI) * 0.4;
    if (!a) return;
    if (entered && !this.greeted && this.ready) this.greet();
    this.busyT = Math.max(0, this.busyT - dt);
    // everyday: mostly idle, now and then a look round
    this.timer -= dt;
    if (this.timer <= 0 && this.busyT <= 0 && !a.busy) {
      if (this.want === 'idle' && a.has('look_around') && Math.random() < 0.6) { this.want = 'look_around'; this.timer = 2.8; }
      else { this.want = 'idle'; this.timer = 3 + Math.random() * 3; }
    } else if (this.want === 'clap' && this.timer <= 0) {
      this.want = 'idle';
      this.timer = 2;
    }
    if (!a.busy && a.current !== this.want) { a.rest = this.want; a.play(this.want); this.last.clip = this.want; }
    else if (!a.busy) a.rest = this.want;
    a.update(dt);
    if (!this.say.hidden) this.placeBubble();
  }

  dispose() {
    this.disposed = true;
    this.say.remove();
    this.scene.remove(this.group, this.counter, this.till);
    if (this.actor) {
      this.actor.stop();
      this.actor.object.traverse((n) => {
        const m = n as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (!mat) continue;
          for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
          mat.dispose();
        }
      });
    }
    for (const b of this.bits) b.dispose();
  }
}
