// The clip viewer: one person (or two, for the pair clips) on a round floor, every clip of the clip
// pack (src/game/clip-pack.ts) and the ten contract clips. Portrait (docs/PORTRAIT.md): the clip's
// name at the top of the play rect, the person in the middle, big previous / next buttons for the
// clip and for the person in the thumb zone. One-shot clips replay after a short pause.
//   ?place=clips&nosave=1[&person=dad][&clip=tennis_serve][&view=side|q|front|back|game]
// Test hook window.__clips: list(), play(person, clip), state(), pose(person, clip, t, view),
// measure(person, clip), runOnce(person, clip), view(name), boxes().
import * as THREE from 'three';
import { Daylight } from '../../core/lights';
import { loadJson, type Sidecar } from '../../core/models';
import { params } from '../../core/params';
import { save } from '../../core/save';
import { Actor } from '../../game/actor';
import { addPackClips, loadClipPack, packFit, type ClipPack, type PackClipInfo } from '../../game/clip-pack';
import { makePerson, LOOKS } from '../../game/placeholder';
import type { GameScene } from '../../game/scene-manager';
import type { PlaceContext } from '../registry';
import { attachProps } from './props';
import './style.css';

/** People to show, in this order, when their model exists (more join as their GLBs are made). */
const PEOPLE = ['arianna', 'lilah', 'mom', 'dad', 'djadju', 'babcia', 'kayla', 'harper', 'chris'];
const CONTRACT = ['idle', 'walk', 'run', 'cheer', 'wave', 'sit', 'look_around', 'pickup', 'sleep', 'drive'];
type View = 'q' | 'side' | 'front' | 'back' | 'game';
const VIEWS: Record<Exclude<View, 'game'>, THREE.Vector3> = {
  q: new THREE.Vector3(-0.75, 0, 1).normalize(),
  side: new THREE.Vector3(-1, 0, 0),
  front: new THREE.Vector3(0, 0, 1),
  back: new THREE.Vector3(0, 0, -1),
};
const REPLAY_PAUSE = 0.6;

interface Person { id: string; height: number; actor: Actor; partner: Actor | null; feet: Map<THREE.SkinnedMesh, number[]> }

export class ClipsScene implements GameScene {
  readonly id = 'clips';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 390 / 844, 0.1, 60);
  private pack: ClipPack | null = null;
  private people: string[] = [];
  private heights: Record<string, number> = {};
  private loaded = new Map<string, Promise<Person | null>>();
  private cur: Person | null = null;
  private clips: string[] = [];
  private clipName = 'idle';
  private viewName: View = 'q';
  private t = 0;
  private wait = 0;
  private paused = false;
  private props: THREE.Object3D[] = [];
  private root = document.createElement('div');
  private label!: HTMLElement;
  private sub!: HTMLElement;
  private light!: Daylight;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(private ctx: PlaceContext) {}

  // ------------------------------------------------------------------ load
  async load() {
    this.scene.background = new THREE.Color(0xf6e7da);
    this.light = new Daylight(this.scene, 4);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64), new THREE.MeshStandardMaterial({ color: 0xe9c9a6, roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.32, 48), new THREE.MeshBasicMaterial({ color: 0xd8a98a }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    this.scene.add(ring);

    this.pack = await loadClipPack();
    const found = await Promise.all(PEOPLE.map((id) => loadJson<Sidecar>(`${id}.json`)));
    PEOPLE.forEach((id, i) => {
      const s = found[i];
      if (s && typeof s.height === 'number') { this.people.push(id); this.heights[id] = s.height; }
    });
    this.clips = [...(this.pack?.names() ?? []), ...CONTRACT];
    const want = params.raw.get('person');
    const first = want && this.people.includes(want) ? want : this.people[0] ?? 'arianna';
    const c = params.raw.get('clip');
    if (c && this.clips.includes(c)) this.clipName = c;
    else if (this.clips.length) this.clipName = this.clips[0];
    const v = params.raw.get('view') as View | null;
    if (v && (v === 'game' || v in VIEWS)) this.viewName = v;
    this.buildUi();
    await this.show(first, this.clipName);
  }

  private person(id: string): Promise<Person | null> {
    let p = this.loaded.get(id);
    if (!p) {
      p = (async () => {
        const h = this.heights[id] ?? 1.2;
        const make = () => Actor.create(id, h, () => makePerson(LOOKS.arianna, h), Object.fromEntries(CONTRACT.map((c) => [c, {}])));
        const [actor, partner] = await Promise.all([make(), make()]);
        await Promise.all([addPackClips(actor), addPackClips(partner)]);
        return { id, height: h, actor, partner, feet: footVerts(actor.model) };
      })();
      this.loaded.set(id, p);
    }
    return p;
  }

  // ------------------------------------------------------------------ choosing
  private async show(id: string, clip: string) {
    const p = await this.person(id);
    if (!p) return;
    if (this.cur && this.cur !== p) {
      this.cur.actor.object.removeFromParent();
      this.cur.partner?.object.removeFromParent();
    }
    this.cur = p;
    this.scene.add(p.actor.object);
    this.setClip(clip);
  }

  private info(name = this.clipName): PackClipInfo | undefined {
    return this.pack?.info(name);
  }

  private setClip(name: string) {
    const p = this.cur!;
    this.clipName = name;
    for (const o of this.props) o.removeFromParent();
    this.props = [];
    const info = this.info();
    const a = p.actor;
    a.object.position.set(0, 0, 0);
    a.yaw = 0;
    const pair = info?.pair;
    if (pair && p.partner) {
      // the first person stands so the pair is centred on the floor
      const off = packFit(a, this.clipName)?.offset ?? new THREE.Vector3(...pair.offset);
      a.object.position.copy(off).multiplyScalar(-0.5);
      p.partner.object.position.copy(off).multiplyScalar(0.5);
      p.partner.yaw = pair.yaw;
      this.scene.add(p.partner.object);
      this.props.push(...attachProps(p.partner.model, this.info(pair.partner)?.props, p.height));
    } else p.partner?.object.removeFromParent();
    this.props.push(...attachProps(a.model, info?.props, p.height));
    this.t = 0;
    this.wait = 0;
    this.applyTime(0);
    this.frame();
    this.refreshUi();
  }

  private get partnerClip() {
    return this.info()?.pair?.partner ?? null;
  }

  private duration(name = this.clipName) {
    const i = this.info(name);
    if (i) return i.length;
    const c = this.cur?.actor.sidecar.clips?.[name] as { length?: number } | undefined;
    return c?.length ?? 1;
  }

  private loops(name = this.clipName) {
    const i = this.info(name);
    if (i) return i.loop;
    return this.cur?.actor.clip(name).loop ?? true;
  }

  /** Pose the person (and partner) at time t of the current clip. */
  private applyTime(t: number) {
    const p = this.cur;
    if (!p) return;
    const run = (a: Actor, name: string) => {
      a.play(name === 'idle' ? 'walk' : 'idle', 1, 0);   // restart even if it is the same clip
      a.play(name, 1, 0);
      a.update(t);
    };
    run(p.actor, this.clipName);
    const pc = this.partnerClip;
    if (pc && p.partner) run(p.partner, pc);
    p.actor.object.updateMatrixWorld(true);
    p.partner?.object.updateMatrixWorld(true);
  }

  // ------------------------------------------------------------------ camera
  private frame() {
    const p = this.cur;
    if (!p) return;
    const st = this.ctx.stage;
    const cam = this.camera;
    const play = st.playRect();
    cam.aspect = st.width / st.height;
    cam.fov = 30;
    // the play rect's centre is where the picture's centre goes
    const dy = play.y + play.h / 2 - st.height / 2;
    cam.setViewOffset(st.width, st.height, 0, -dy, st.width, st.height);
    if (this.viewName === 'game') {
      const pitch = THREE.MathUtils.degToRad(52);
      const dist = 5.6 / 2 / Math.tan(THREE.MathUtils.degToRad(15));
      // follows her, as the game's camera does (clips that travel stay in the picture)
      const at = p.actor.model.getObjectByName('hips')?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
      const target = new THREE.Vector3(at.x, 0.55 * p.height / 1.2, at.z);
      cam.position.copy(target).addScaledVector(new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)), dist);
      cam.lookAt(target);
      cam.updateProjectionMatrix();
      return;
    }
    // every point the clip reaches (sampled), so the whole move fits the play rect
    const pts: THREE.Vector3[] = [];
    const n = 12;
    const dur = this.duration();
    for (let i = 0; i <= n; i++) {
      this.applyTime((dur * i) / n);
      for (const a of [p.actor, this.partnerClip ? p.partner : null]) {
        if (!a) continue;
        a.model.traverse((o) => {
          if ((o as THREE.Bone).isBone || o.name.startsWith('socket_')) pts.push(o.getWorldPosition(new THREE.Vector3()));
        });
      }
    }
    this.applyTime(this.t);
    const dir = VIEWS[this.viewName];
    const tilt = THREE.MathUtils.degToRad(8);
    const back = new THREE.Vector3(dir.x * Math.cos(tilt), Math.sin(tilt), dir.z * Math.cos(tilt)).normalize();
    // bounds in the camera's frame (right, up)
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), back).normalize();
    const up = new THREE.Vector3().crossVectors(back, right).normalize();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const pad = 0.2 * p.height;   // bones are inside the body: leave room for the head, shoes, hands
    for (const q of pts) {
      const x = q.dot(right), y = q.dot(up);
      x0 = Math.min(x0, x - pad); x1 = Math.max(x1, x + pad);
      y0 = Math.min(y0, y - pad * 0.5); y1 = Math.max(y1, y + pad);
    }
    y0 = Math.min(y0, -0.02);
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const hNeed = (y1 - y0) * 1.12, wNeed = (x1 - x0) * 1.12;
    const visH = play.h / st.height;     // share of the picture height that is the play rect
    const dist = Math.max(hNeed / (2 * half * visH), wNeed / (2 * half * cam.aspect));
    const target = right.clone().multiplyScalar((x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
    cam.position.copy(target).addScaledVector(back, dist);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ ui
  private buildUi() {
    const r = this.root;
    r.className = 'pl-clips';
    r.innerHTML = `
      <div class="pl-clips-top"><h2 class="pl-clips-name"></h2><p class="pl-clips-sub"></p></div>
      <div class="pl-clips-pad">
        <button data-act="clip-" aria-label="Previous clip"><b>◀</b><span>Clip</span></button>
        <button data-act="clip+" aria-label="Next clip"><span>Clip</span><b>▶</b></button>
        <button data-act="who-" aria-label="Previous person"><b>◀</b><span>Person</span></button>
        <button data-act="who+" aria-label="Next person"><span>Person</span><b>▶</b></button>
      </div>`;
    const hud = this.ctx.stage.container.querySelector('.hud');
    this.ctx.stage.container.insertBefore(r, hud);
    this.label = r.querySelector('.pl-clips-name')!;
    this.sub = r.querySelector('.pl-clips-sub')!;
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-act]')) {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.press(b.dataset.act!);
      });
    }
  }

  private press(act: string) {
    if (!this.cur) return;
    const step = act.endsWith('+') ? 1 : -1;
    if (act.startsWith('clip')) {
      const i = this.clips.indexOf(this.clipName);
      this.setClip(this.clips[(i + step + this.clips.length) % this.clips.length]);
    } else {
      const i = this.people.indexOf(this.cur.id);
      const id = this.people[(i + step + this.people.length) % this.people.length];
      this.busy = this.show(id, this.clipName);
    }
  }

  private refreshUi() {
    const info = this.info();
    this.label.textContent = this.clipName;
    const ev = info ? Object.entries(info.events).map(([k, v]) => `${k} ${v.toFixed(2)}s`).join(', ') : '';
    const who = this.cur ? this.cur.id[0].toUpperCase() + this.cur.id.slice(1) : '';
    this.sub.textContent = `${who} · ${this.duration().toFixed(2)} s · ${this.loops() ? 'loop' : 'once'}${ev ? ' · ' + ev : ''}${this.partnerClip ? ' · with ' + this.partnerClip : ''}`;
  }

  // ------------------------------------------------------------------ the scene
  enter() {
    this.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    (window as unknown as { __clips: unknown }).__clips = this.hooks();
  }

  update(dt: number) {
    if (!this.cur || this.paused) return;
    const dur = this.duration();
    if (this.loops()) this.t = (this.t + dt) % dur;
    else if (this.t < dur) this.t = Math.min(dur, this.t + dt);
    else if ((this.wait += dt) > REPLAY_PAUSE) { this.t = 0; this.wait = 0; }
    this.applyTime(this.t);
    if (this.viewName !== 'game') {
      const st = this.ctx.stage;
      if (Math.abs(this.camera.aspect - st.width / st.height) > 1e-3) this.frame();
    }
  }

  exit() {
    this.ctx.input.release();
  }

  dispose() {
    this.root.remove();
    this.light.sun.shadow.map?.dispose();
    const w = window as unknown as { __clips?: { scene: unknown } };
    if (w.__clips && w.__clips.scene === this) delete w.__clips;
  }

  snapshot() {
    return { person: this.cur?.id ?? null, clip: this.clipName, t: this.t, view: this.viewName };
  }

  // ------------------------------------------------------------------ measuring (tests)
  /** Lowest point of the shoes (skinned vertices of the feet), metres above the floor. */
  private soleLow(p: Person, a: Actor) {
    let low = Infinity;
    const v = new THREE.Vector3();
    for (const [mesh, idx] of p.feet) {
      if (!a.model.getObjectById(mesh.id)) continue;
      for (const i of idx) {
        mesh.getVertexPosition(i, v);
        mesh.localToWorld(v);
        if (v.y < low) low = v.y;
      }
    }
    return low;
  }

  private hooks() {
    const self = this;
    const st = this.ctx.stage;
    const project = (v: THREE.Vector3) => {
      const q = v.clone().project(self.camera);
      return { x: (q.x * 0.5 + 0.5) * st.width, y: (-q.y * 0.5 + 0.5) * st.height };
    };
    const ready = async (person: string, clip: string, view?: View) => {
      await self.busy;
      if (view) self.viewName = view;
      if (!self.cur || self.cur.id !== person) await self.show(person, clip);
      else self.setClip(clip);
      if (view) self.frame();
    };
    return {
      scene: this,
      list: () => ({ people: [...self.people], clips: [...self.clips], pack: self.pack?.names() ?? [], info: self.pack ? Object.fromEntries(self.pack.names().map((n) => [n, self.pack!.info(n)])) : {} }),
      async play(person: string, clip: string) {
        self.paused = false;
        await ready(person, clip);
        return this.state();
      },
      state: () => ({
        person: self.cur?.id ?? null, clip: self.clipName, t: self.t, duration: self.duration(), loop: self.loops(),
        events: self.info()?.events ?? {}, pair: self.partnerClip, view: self.viewName, current: self.cur?.actor.current ?? null,
        has: self.cur ? self.cur.actor.has(self.clipName) : false,
      }),
      /** Freeze at time t (seconds) of a clip, framed for a view; renders once. */
      async pose(person: string, clip: string, t: number, view: View = 'q') {
        await ready(person, clip, view);
        self.paused = true;
        self.t = t;
        self.applyTime(t);
        if (self.viewName === 'game') self.frame();
        st.render(self.scene, self.camera);
        return this.state();
      },
      resume() { self.paused = false; },
      view(v: View) { self.viewName = v; self.frame(); },
      /**
       * Sample a clip every 1/30 s: lowest shoe point, lowest ankle, how many frames the head (or its
       * top) leaves the play rect, the gap between the two hands' skins at each event, the AnimationClip length.
       */
      async measure(person: string, clip: string) {
        await ready(person, clip, self.viewName);
        self.paused = true;
        const p = self.cur!;
        const a = p.actor;
        const dur = self.duration();
        const play = st.playRect();
        let sole = Infinity, soleAt = 0, ankle = Infinity, headOut = 0, frames = 0, soleRest = Infinity;
        const head = a.model.getObjectByName('head')!, top = a.model.getObjectByName('socket_head') ?? head;
        const fL = a.model.getObjectByName('footL')!, fR = a.model.getObjectByName('footR')!;
        const hR = a.model.getObjectByName('socket_hand_R')!, hL = a.model.getObjectByName('socket_hand_L')!;
        const v = new THREE.Vector3();
        self.applyTime(0);
        a.play('walk', 1, 0); a.play('idle', 1, 0); a.update(0); a.object.updateMatrixWorld(true);
        soleRest = self.soleLow(p, a);
        const gaps: Record<string, number> = {};
        const at = (t: number) => { self.applyTime(t); return a; };
        for (let f = 0; f <= Math.round(dur * 30); f++) {
          const t = Math.min(dur, f / 30);
          at(t);
          frames++;
          const s = self.soleLow(p, a);
          if (s < sole) { sole = s; soleAt = t; }
          ankle = Math.min(ankle, fL.getWorldPosition(v).y, fR.getWorldPosition(v).y);
          for (const o of [head, top]) {
            const q = project(o.getWorldPosition(v));
            if (q.x < play.x || q.x > play.x + play.w || q.y < play.y || q.y > play.y + play.h) { headOut++; break; }
          }
        }
        // the gap between the hands' skins (closest points) at each event
        const handPts = (bone: string) => {
          const pts: THREE.Vector3[] = [];
          for (const [mesh, idx] of footVerts(a.model, [bone], 2)) for (const i of idx) pts.push(mesh.localToWorld(mesh.getVertexPosition(i, new THREE.Vector3())));
          return pts;
        };
        for (const [k, t] of Object.entries(self.info()?.events ?? {})) {
          at(t);
          a.model.updateMatrixWorld(true);
          const R = handPts('handR'), L = handPts('handL');
          let g = Infinity;
          for (const x of R) for (const y of L) g = Math.min(g, x.distanceToSquared(y));
          gaps[k] = R.length && L.length ? Math.sqrt(g) : hR.getWorldPosition(new THREE.Vector3()).distanceTo(hL.getWorldPosition(v));
        }
        const src = a.model && (a as unknown as { anim: { sourceClip?: (n: string) => THREE.AnimationClip | null } }).anim.sourceClip?.(clip);
        self.applyTime(self.t);
        self.paused = false;
        return { person, clip, frames, declared: dur, clipLength: src ? src.duration : null, sole, soleAt, soleRest, ankle, headOut, gaps, height: p.height };
      },
      /** Play a one-shot clip through Actor.playOnce on fixed 1/60 s steps; seconds until it resolved. */
      async runOnce(person: string, clip: string) {
        await ready(person, clip);
        self.paused = true;
        const a = self.cur!.actor;
        let done = false;
        a.play('idle', 1, 0);
        a.update(0.3);
        const p = a.playOnce(clip).then(() => { done = true; });
        let t = 0;
        for (let i = 0; i < 60 * 30 && !done; i++) {
          a.update(1 / 60);
          t += 1 / 60;
          await null;
        }
        await Promise.race([p, null]);
        self.paused = false;
        return { done, seconds: t, current: a.current };
      },
      /** Boxes of the four buttons (column px). */
      boxes: () => [...self.root.querySelectorAll<HTMLButtonElement>('[data-act]')].map((b) => {
        const r = b.getBoundingClientRect();
        const col = st.container.getBoundingClientRect();
        return { name: b.dataset.act!, x: r.left - col.left, y: r.top - col.top, w: r.width, h: r.height };
      }),
      /** Screen (column px) box of the top label. */
      label: () => { const r = self.label.getBoundingClientRect(), col = st.container.getBoundingClientRect(); return { x: r.left - col.left, y: r.top - col.top, w: r.width, h: r.height, text: self.label.textContent }; },
    };
  }
}

/** Vertices of each skinned mesh that mostly follow a foot bone (the shoes). */
function footVerts(model: THREE.Object3D, bones = ['footL', 'footR'], every = 3) {
  const out = new Map<THREE.SkinnedMesh, number[]>();
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const feet = new Set(m.skeleton.bones.map((b, i) => (bones.includes(b.name) ? i : -1)).filter((i) => i >= 0));
    const si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
    if (!si || !sw) return;
    const idx: number[] = [];
    for (let i = 0; i < si.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (feet.has(si.getComponent(i, k))) w += sw.getComponent(i, k);
      if (w > 0.5) idx.push(i);
    }
    // every 3rd is plenty to find the lowest point
    out.set(m, idx.filter((_, j) => j % every === 0));
  });
  return out;
}
