// Kitchen activities: pancakes at the stove, washing up at the sink, feeding Baxter.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import { seeded, shuffle, type Rng } from '../../core/rng';
import { ball, box, cyl, disc, group, setWorldPos, setWorldQuat, worldPos } from './kit';
import { at, boing, gripInHand, handPoint, hop, letGo, tilt } from './moves';
import { addPackClips, packEvent, packInfo } from '../clip-pack';
import { onStool, useHands } from './hands';
import type { Activity, ActivityCtx, Step, TouchApi } from './types';
import { blob, WipeLayer } from './wipe';

const S = 0.86;  // worktop height used by the placeholders

// ------------------------------------------------------------------ cook
const pancake = () => group('pancake', cyl(0.085, 0.09, 0.02, 0xe9b25c));

/** Where the plate of pancakes rests for the rest of the day. */
function tableSpot(c: ActivityCtx) {
  const mark = c.house.getObjectByName('station_cook_table');
  if (mark) return worldPos(mark);
  const table = c.house.getObjectByName('breakfast_table');
  if (table) {
    const b = new THREE.Box3().setFromObject(table);
    const centre = b.getCenter(new THREE.Vector3());
    return new THREE.Vector3(centre.x + 0.15, b.max.y + 0.005, centre.z + 0.1);
  }
  return c.local(0.4, 0.62, -1.6);
}

const stackY = (i: number) => 0.018 + i * 0.021;

/** The quest version of this run of the stove (for the count's picture) and how many are on the plate. */
const cookRun = new WeakMap<ActivityCtx, { variant: string; served: number }>();
const COOK_ICON: Record<string, string> = { cookies: '🍪', pierogi: '🥟', cake: '🎂' };

/** The working picture at the stove: from across it (the wall hides itself), so her face, her hands and the pan all show. */
const COOK_CAM = { side: 180, pitch: 47, fov: 38 };
/** How high she stands on her stool at the worktops (m). */
export const LIFT = 0.24;
/** The bowl and the plate come in beside the pan while she cooks (they stand far along the worktop for the rest of the day). */
const cookSpot = (c: ActivityCtx) => {
  const pan = worldPos(c.part('pan'));
  return { bowl: pan.clone().addScaledVector(c.right, -0.36).setY(worldPos(c.part('bowl')).y), plate: pan.clone().addScaledVector(c.right, 0.45).setY(worldPos(c.part('plate')).y) };
};
const cookFrame = (c: ActivityCtx) => {
  const p = worldPos(c.part('pan'));
  return [-0.54, 0.62].flatMap((x) => [p.clone().addScaledVector(c.right, x), p.clone().addScaledVector(c.right, x).addScaledVector(c.forward, 0.16)]).concat([p.clone().addScaledVector(c.forward, -0.45).setY(1.42)]);
};

export const cook: Activity = {
  id: 'cook', ...COOK_CAM, label: 'Make pancakes', icon: '🥞', room: 'kitchen', view: 1.0,
  girlInFrame: false,
  cut: true,
  settle: (c) => onStool(c, LIFT),
  stand: (c) => { const p = worldPos(c.part('pan')); return { at: p.clone().addScaledVector(c.forward, -0.47).addScaledVector(c.right, 0.04).setY(0), face: p.clone().addScaledVector(c.right, 0.04) }; },
  frame: cookFrame,
  props: (c) => [c.part('ladle'), c.part('spatula'), ...[0, 1, 2].map((i) => c.part(`pancake_${i}`))],
  parts: () => [
    { name: 'pan', at: [0, S, 0.7], make: () => group('pan', disc(0.15, 0x3b3640, 0.03), box(0.2, 0.02, 0.03, 0x3b3640).translateZ(-0.22)) },
    { name: 'bowl', at: [0.42, S, 0.66], make: () => group('bowl', cyl(0.11, 0.08, 0.09, 0xf4efe6), disc(0.095, 0xf6dc9a).translateY(0.08)) },
    { name: 'ladle', at: [0.42, S + 0.1, 0.66], make: () => group('ladle', ball(0.03, 0xc7ccd6), cyl(0.008, 0.008, 0.22, 0xc7ccd6).translateY(0.03)) },
    { name: 'spatula', at: [-0.3, S, 0.55], make: () => group('spatula', box(0.08, 0.01, 0.1, 0xff8a65), box(0.02, 0.015, 0.18, 0x8d6e63).translateZ(-0.13)) },
    { name: 'plate', at: [-0.42, S, 0.72], make: () => group('plate', disc(0.13, 0xffffff, 0.015), disc(0.1, 0xf1e9ff, 0.017)) },
    ...[0, 1, 2].map((i) => ({ name: `pancake_${i}`, at: [0, S + 0.03, 0.7] as [number, number, number], hidden: true, make: pancake })),
  ],
  prepare(c, done) {
    if (!done) {
      for (let i = 0; i < 3; i++) c.part(`pancake_${i}`).visible = false;
      return;
    }
    // breakfast is served: the plate with the stack stays on the kitchen table today
    const plate = c.part('plate');
    const spot = tableSpot(c);
    c.scene.attach(plate);
    plate.position.copy(spot);
    for (let i = 0; i < 3; i++) {
      const p = c.part(`pancake_${i}`);
      p.visible = true;
      c.scene.attach(p);
      p.position.set(spot.x, spot.y + stackY(i), spot.z);
      p.rotation.set(0, i * 0.7, 0);
      p.scale.setScalar(1);
    }
  },
  tally: (c) => {
    const run = cookRun.get(c);
    return { icon: COOK_ICON[run?.variant ?? ''] ?? '🥞', of: 3, done: () => run?.served ?? 0 };
  },
  variant(c, name) {
    // a quest bakes cookies or cooks pierogi: the three pancakes look like that for this run only
    cookRun.set(c, { variant: name, served: 0 });
    const look = VARIANTS[name];
    if (!look) return;
    for (let i = 0; i < 3; i++) {
      const cake = c.part(`pancake_${i}`);
      const swapped: { m: THREE.Mesh; g: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[] }[] = [];
      cake.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        swapped.push({ m, g: m.geometry, mat: m.material });
        m.geometry = look.geo;
        m.material = look.mat;
      });
      const extra = look.extra(i);
      cake.add(extra);
      c.cleanup(() => {
        for (const w of swapped) { w.m.geometry = w.g; w.m.material = w.mat; }
        cake.remove(extra);
      });
    }
  },
  steps(c) {
    const pan = c.part('pan'), bowl = c.part('bowl'), ladle = c.part('ladle'), plate = c.part('plate'), spat = c.part('spatula');
    const run = cookRun.get(c) ?? { variant: '', served: 0 };
    run.served = 0;
    cookRun.set(c, run);
    const bakes = run.variant === 'cookies' || run.variant === 'cake';   // cookies and cake layers rise in the pan; only pancakes flip
    keepSolid(c, 'stove', 'counter_left', 'counter_right');
    // the bowl (with its ladle) and the plate come in beside the pan
    const spot = cookSpot(c);
    const ladleOff = worldPos(ladle).sub(worldPos(bowl));
    setWorldPos(bowl, spot.bowl);
    setWorldPos(ladle, spot.bowl.clone().add(ladleOff));
    setWorldPos(plate, spot.plate);
    setWorldPos(spat, spot.plate.clone().addScaledVector(c.forward, -0.2).setY(spot.plate.y + 0.005));
    const panAt = worldPos(pan), panQ = pan.getWorldQuaternion(new THREE.Quaternion());
    const inPan = (y = 0.035) => at(panAt, panAt.y + y);
    const h = useHands(c);
    const panBox = new THREE.Box3().setFromObject(pan);
    // the handle's end: her left hand holds the pan the whole time
    const handle = pan.worldToLocal(new THREE.Vector3(panBox.min.x + 0.03, panBox.max.y - 0.005, (panBox.min.z + panBox.max.z) / 2 + 0.06));
    const holdPan = () => h.on('L', () => pan.localToWorld(handle.clone()));
    const rest = () => { holdPan(); h.off('R'); h.look(panAt); h.lean(0.12); };
    rest();
    // a little steam off the pan while something is in it
    let hot: THREE.Object3D | null = null, puff = 0;
    c.every((dt) => { puff += dt; if (hot && puff > 0.22) { puff = 0; c.fx.burst(inPan(0.06).add(new THREE.Vector3((Math.random() - 0.5) * 0.08, 0, 0)), 0xfff6e8, 1); } });
    const axis = c.right.clone();
    const out: Step[] = [];
    for (let i = 0; i < 3; i++) {
      const cake = c.part(`pancake_${i}`);
      const size = cake.scale.clone();
      const top = browning(c, cake);
      out.push({
        gesture: { kind: 'tap' }, target: bowl, caption: run.variant === 'cookies' ? 'Scoop dough!' : 'Scoop batter!', icon: '🥣',
        async react() {
          const l0 = worldPos(ladle);
          h.on('R', ladle, new THREE.Vector3(0, 0.12, 0));
          h.look(l0);
          h.lean(0.18, 0.35);
          await c.wait(0.22);
          await hop(c, ladle, inPan(0.14), 0.12, 0.45);
          h.look(panAt);
          audio.sizzle(1.2);
          cake.visible = true;
          c.scene.attach(cake);
          cake.position.copy(inPan());
          cake.rotation.set(0, 0, 0);
          top(0);
          hot = cake;
          await c.tween(0.65, (k) => cake.scale.set(size.x * (0.15 + 0.85 * k), size.y * (0.4 + 0.6 * k), size.z * (0.15 + 0.85 * k)));
          await hop(c, ladle, l0, 0.1, 0.35);
          rest();
        },
      });
      if (bakes) {
        out.push({
          gesture: { kind: 'hold', seconds: 1.3 }, target: pan, caption: run.variant === 'cake' ? 'Bake the cake!' : 'Bake it!', icon: COOK_ICON[run.variant],
          progress(k) {
            // it puffs up and turns golden under her finger
            cake.scale.set(size.x, size.y * (1 + 0.5 * Math.sin(k * Math.PI * 0.75)), size.z);
            top(k);
            if (Math.random() < 0.08) audio.sizzle(0.25);
          },
          async react() {
            audio.ding(1.3);
            cake.scale.copy(size);
            c.fx.burst(inPan(0.05), 0xffe2a0, 8);
            await boing(c, cake, 0.35);
          },
        });
      } else {
        out.push({
          gesture: { kind: 'swipe', dir: 'up' }, target: pan, caption: 'Flip it!', icon: '🥞',
          async react() {
            // she dips the pan and flicks it: the pancake sails up past her nose and she watches it all the way
            hot = null;
            h.lean(0.2);
            const tip = (a: number, y: number) => {
              setWorldQuat(pan, new THREE.Quaternion().setFromAxisAngle(axis, a).multiply(panQ));
              setWorldPos(pan, at(panAt, panAt.y + y));
            };
            await c.tween(0.13, (k) => { tip(0.1 * k, -0.0 * k); cake.position.copy(inPan()); });
            audio.whoosh(1.4);
            const high = 0.42 + i * 0.09;   // each one flies higher
            h.lean(-0.06);
            void c.tween(0.16, (k) => tip(0.1 - 0.4 * k, 0.09 * k)).then(() => c.tween(0.3, (k) => tip(-0.3 * (1 - k), 0.09 * (1 - k))));
            await c.tween(0.85, (k) => {
              // up fast, a hang at the top, down
              cake.position.copy(inPan(0.035 + 4 * k * (1 - k) * high));
              cake.quaternion.setFromAxisAngle(axis, -Math.PI * (2 * i + 3) * k);
              h.look(cake.position);
              if (k > 0.5) top(1);
            });
            cake.rotation.set(0, 0, 0);
            cake.position.copy(inPan());
            hot = cake;
            audio.sizzle(0.8);
            audio.pop(0.8);
            c.fx.burst(inPan(0.03), 0xffe2a0, 8);
            h.look(panAt);
            h.lean(0.12);
            await c.tween(0.28, (k) => { const q = Math.sin(k * Math.PI) * 0.3; cake.scale.set(size.x * (1 + q * 0.5), size.y * (1 - q), size.z * (1 + q * 0.5)); });
            cake.scale.copy(size);
          },
        });
      }
      out.push({
        gesture: { kind: 'tap' }, target: plate, caption: 'On the plate!', icon: '🍽️',
        async react() {
          const topAt = worldPos(plate);
          const s0 = worldPos(spat);
          h.on('R', spat, new THREE.Vector3(0, 0.05, 0));
          h.lean(0.16, -0.25);
          await hop(c, spat, inPan(0.02).addScaledVector(c.forward, -0.12), 0.08, 0.28);
          hot = null;
          const to = at(topAt, topAt.y + stackY(i));
          h.look(to);
          const side = spat.position.clone().sub(cake.position);
          void hop(c, spat, to.clone().add(side), 0.2, 0.45);
          await hop(c, cake, to, 0.2, 0.45);
          run.served = i + 1;
          cake.rotation.y = i * 0.7;
          audio.pop(1.2 + i * 0.15);
          void boing(c, cake, 0.35);
          c.fx.burst(at(to, to.y + 0.05), 0xfff2a8, 6);
          await hop(c, spat, s0, 0.08, 0.28);
          if (i === 2) { h.free(); h.look(to); } else rest();
        },
      });
    }
    return out;
  },
};

/** A pancake starts pale and turns golden: top(k) sets how brown it is (its own materials, for this run). */
function browning(c: ActivityCtx, cake: THREE.Object3D) {
  const mine: { m: THREE.MeshStandardMaterial; to: THREE.Color }[] = [];
  cake.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const old = m.material;
    const own = (x: THREE.Material) => { const k = x.clone() as THREE.MeshStandardMaterial; if (k.color) mine.push({ m: k, to: k.color.clone() }); return k; };
    m.material = Array.isArray(old) ? old.map(own) : own(old);
    c.cleanup(() => { m.material = old; });
  });
  return (k: number) => { for (const x of mine) x.m.color.copy(x.to).lerp(new THREE.Color(1.25, 1.3, 1.45).multiply(x.to), 1 - k); };
}

/** Quest versions of the pancakes (src/game/quests): made once, shared by the three. */
const VARIANTS: Record<string, { geo: THREE.BufferGeometry; mat: THREE.Material; extra: (i: number) => THREE.Object3D }> = {
  cookies: {
    geo: new THREE.CylinderGeometry(0.068, 0.072, 0.024, 22).translate(0, 0.012, 0),
    mat: new THREE.MeshStandardMaterial({ color: 0xdca060, roughness: 0.85 }),
    extra: (i) => {
      const g = new THREE.Group();
      const chip = new THREE.MeshStandardMaterial({ color: 0x5b3420, roughness: 0.7 });
      for (let k = 0; k < 6; k++) {
        const a = k * 2.1 + i, r = 0.018 + ((k * 7 + i) % 4) * 0.011;
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), chip);
        m.position.set(Math.cos(a) * r, 0.025, Math.sin(a) * r);
        g.add(m);
      }
      return g;
    },
  },
  cake: {
    // a birthday cake in three pink and white layers (stacked on the plate it is a tall party cake)
    geo: new THREE.CylinderGeometry(0.1, 0.1, 0.045, 26).translate(0, 0.0225, 0),
    mat: new THREE.MeshStandardMaterial({ color: 0xffb3d1, roughness: 0.75 }),
    extra: (i) => {
      const g = new THREE.Group();
      const icing = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.102, 0.012, 26), new THREE.MeshStandardMaterial({ color: 0xfff4f8, roughness: 0.6 }));
      icing.position.y = 0.045;
      g.add(icing);
      if (i === 2) {
        // the top layer: four candles
        for (let k = 0; k < 4; k++) {
          const cnd = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.06, 8), new THREE.MeshStandardMaterial({ color: [0x7cc8ff, 0xffd34d, 0x8fe08a, 0xc79bff][k] }));
          cnd.position.set(Math.cos(k * 1.57) * 0.05, 0.08, Math.sin(k * 1.57) * 0.05);
          const flame = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6).scale(1, 1.6, 1), new THREE.MeshBasicMaterial({ color: 0xffb000 }));
          flame.position.y = 0.04;
          cnd.add(flame);
          g.add(cnd);
        }
      }
      return g;
    },
  },
  pierogi: {
    // a plump dumpling lying flat, with a pinched edge along one side
    geo: new THREE.SphereGeometry(0.072, 22, 12).scale(1, 0.32, 0.62).translate(0, 0.023, 0),
    mat: new THREE.MeshStandardMaterial({ color: 0xf7e6bd, roughness: 0.8 }),
    extra: () => {
      // the pinched edge
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.007, 6, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0xeed49a, roughness: 0.8 }));
      m.rotation.x = Math.PI / 2;
      m.scale.set(1, 0.62, 1);
      m.position.set(0, 0.03, 0);
      return m;
    },
  },
};

// ------------------------------------------------------------------ dishes
// Three or four dirty plates (other food on them every day), one at a time: the plate comes up out
// of the sink and is held up big in front of the rack, facing her; she rubs it with a finger, the
// food wipes off under the sponge while little bubbles float up and pop, it squeaks clean and
// sparkles and goes up into the rack, where the clean plates stand in a row one by one.
const dirtyPlate = (i: number) => group(`plate_${i}`, disc(0.11, 0xffffff, 0.014), disc(0.085, [0xcfe8ff, 0xffd6e6, 0xe2f5d0][i], 0.016));
const dirt = () => group('dirt', disc(0.05, 0x9b7653, 0.005), disc(0.03, 0x7d5b3d, 0.005).translateX(0.04).translateZ(0.02));
const COUNTER = 0.78;    // m, kitchen worktop height
const SCRUB = 0.042;     // m, the sponge's wiping radius on a plate
const SPARKLING = 0.8;     // clean enough: the rest sparkles away (shorter for small hands; was 0.88)

const FOODS: ((g: CanvasRenderingContext2D, W: number, H: number, rng: Rng) => void)[] = [
  // ketchup and fries crumbs
  (g, W, H, rng) => { for (let k = 0; k < 3; k++) blob(g, rng, W * (0.3 + rng() * 0.4), H * (0.3 + rng() * 0.4), W * (0.1 + rng() * 0.06), '#d63a2f'); crumbs(g, W, H, rng, '#f2c14e', 18); },
  // peas and mash
  (g, W, H, rng) => { blob(g, rng, W * 0.45, H * 0.5, W * 0.2, '#f3e3b5'); for (let k = 0; k < 14; k++) dot(g, W * (0.25 + rng() * 0.5), H * (0.25 + rng() * 0.5), W * 0.035, '#5fae3c'); },
  // spaghetti sauce
  (g, W, H, rng) => { blob(g, rng, W * 0.5, H * 0.5, W * 0.24, '#e0632e'); g.strokeStyle = '#f5d27a'; g.lineWidth = W * 0.02; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(W * (0.35 + rng() * 0.3), H * (0.35 + rng() * 0.3), W * (0.06 + rng() * 0.08), rng() * 6, rng() * 6 + 3); g.stroke(); } },
  // syrup and pancake crumbs
  (g, W, H, rng) => { blob(g, rng, W * 0.5, H * 0.48, W * 0.26, 'rgba(176,96,20,0.92)'); crumbs(g, W, H, rng, '#e9b25c', 22); },
  // chocolate cake smears
  (g, W, H, rng) => { for (let k = 0; k < 4; k++) blob(g, rng, W * (0.28 + rng() * 0.44), H * (0.28 + rng() * 0.44), W * (0.08 + rng() * 0.08), '#5b3420'); crumbs(g, W, H, rng, '#7a4a2e', 16); },
];
function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
function crumbs(g: CanvasRenderingContext2D, W: number, H: number, rng: Rng, color: string, n: number) {
  for (let k = 0; k < n; k++) dot(g, W * (0.2 + rng() * 0.6), H * (0.2 + rng() * 0.6), W * (0.012 + rng() * 0.02), color);
}

/** A soap bubble's look: a see-through sphere with a bright rim of light. */
function bubbleTexture() {
  const cv = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const g = cv.getContext('2d')!;
  const rad = g.createRadialGradient(32, 32, 8, 32, 32, 31);
  rad.addColorStop(0, 'rgba(255,255,255,0.08)');
  rad.addColorStop(0.75, 'rgba(200,235,255,0.25)');
  rad.addColorStop(0.93, 'rgba(255,255,255,0.95)');
  rad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 64, 64);
  // a little window highlight and a hint of rainbow
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.ellipse(22, 20, 7, 4, -0.7, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255,170,230,0.45)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(32, 32, 26, 0.3, 1.6);
  g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Little soap bubbles that float up from where she scrubs, wobble, and pop. */
export class Bubbles {
  readonly group = new THREE.Group();
  private items: { m: THREE.Sprite; v: THREE.Vector3; life: number; max: number; s: number }[] = [];
  private tex = bubbleTexture();
  private mat = new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false });
  constructor(private onPop: (p: THREE.Vector3) => void) {}
  spawn(p: THREE.Vector3, n = 1) {
    for (let i = 0; i < n; i++) {
      let it = this.items.find((x) => x.life <= 0);
      if (!it) {
        if (this.items.length >= 40) return;
        it = { m: new THREE.Sprite(this.mat), v: new THREE.Vector3(), life: 0, max: 1, s: 0.01 };
        it.m.userData.noOcclude = true;
        it.m.renderOrder = 5;
        this.items.push(it);
        this.group.add(it.m);
      }
      it.m.position.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 0.05, 0, (Math.random() - 0.5) * 0.05));
      it.v.set((Math.random() - 0.5) * 0.04, 0.1 + Math.random() * 0.12, (Math.random() - 0.5) * 0.04);
      it.max = it.life = 0.9 + Math.random() * 0.9;
      it.s = 0.012 + Math.random() * 0.02;
      it.m.visible = true;
    }
  }
  update(dt: number) {
    const t = performance.now() / 1000;
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      it.m.position.addScaledVector(it.v, dt);
      it.m.position.x += Math.sin(t * 5 + it.max * 9) * 0.03 * dt;
      const k = 1 - it.life / it.max;
      // grows a little as it rises; swells just before it pops
      const swell = it.life < 0.1 ? 1 + (0.1 - it.life) * 5 : 1;
      it.m.scale.setScalar(it.s * (0.7 + k * 0.5) * swell);
      if (it.life <= 0) {
        it.m.visible = false;
        this.onPop(it.m.position);
      }
    }
  }
  dispose() {
    this.group.removeFromParent();
    this.tex.dispose();
    this.mat.dispose();
  }
}

/** A fourth plate on some days (a copy of a house plate, so it looks the same). */
const extraPlates = new WeakMap<THREE.Scene, THREE.Object3D>();
function extraPlate(c: ActivityCtx) {
  let p = extraPlates.get(c.scene);
  if (!p) {
    p = c.part('plate_0').clone(true);
    p.traverse((o) => { if (o.name) o.name = `x_${o.name}`; if (/dirt/.test(o.name)) o.userData.isDirt = true; });
    p.name = 'dishes_plate_extra';
    p.visible = false;
    c.scene.add(p);
    extraPlates.set(c.scene, p);
  }
  return p;
}

/** Today's plates, bottom of the stack first. */
function todaysPlates(c: ActivityCtx) {
  // three plates every day (a fourth on even days made the job too long for her)
  return [0, 1, 2].map((i) => c.part(`plate_${i}`));
}
const dirtOf = (c: ActivityCtx, plate: THREE.Object3D): THREE.Object3D[] => {
  const i = [0, 1, 2].find((k) => c.part(`plate_${k}`) === plate);
  if (i !== undefined) return [c.part(`dirt_${i}`)];
  const out: THREE.Object3D[] = [];
  plate.traverse((o) => { if (o.userData.isDirt) out.push(o); });
  return out;
};

/** The rack sits on the worktop (lift it if the house has it on the floor). */
function liftRack(c: ActivityCtx) {
  const rack = c.part('rack');
  const b = new THREE.Box3().setFromObject(rack);
  if (b.min.y < COUNTER - 0.2) setWorldPos(rack, worldPos(rack).add(new THREE.Vector3(0, COUNTER - b.min.y, 0)));
}

/** Plates in the rack so far this run (the count). */
const dishesClean = new WeakMap<ActivityCtx, number>();

const rackBox = (c: ActivityCtx) => new THREE.Box3().setFromObject(c.part('rack'));
const UP = new THREE.Vector3(0, 1, 0);

/** Where plate i stands in the rack: a row of plates seen face-on, each a little in front of the last. */
function rackSpot(c: ActivityCtx, i: number) {
  const b = rackBox(c);
  const mid = b.getCenter(new THREE.Vector3());
  return new THREE.Vector3(mid.x, b.min.y + 0.115, mid.z).addScaledVector(c.right, -0.075 + i * 0.05).addScaledVector(c.forward, 0.05 - i * 0.03);
}

/** Standing in the rack, face toward her, leaning back a little. */
const rackQuat = (c: ActivityCtx, flat: THREE.Quaternion) => new THREE.Quaternion().setFromUnitVectors(UP, c.forward.clone().negate().add(new THREE.Vector3(0, 0.3, 0)).normalize()).multiply(flat);

function inRack(c: ActivityCtx, plate: THREE.Object3D, i: number) {
  const flat = plate.getWorldQuaternion(new THREE.Quaternion());
  setWorldPos(plate, rackSpot(c, i));
  setWorldQuat(plate, rackQuat(c, flat));
}

/** Where the plate she washes is held: over the sink, in her left hand, tipped to the camera. */
const washSpot = (c: ActivityCtx) => c.local(0, COUNTER + 0.23, 0.74);
/** The plate in her hands is this much bigger than in the stack: a whole finger fits on it to scrub. */
const BIG = 1.75;
/** Where she stands on her stool at the sink (m ahead of the station's spot). */
export const SINK_Z = 0.37;

/** House things that stay solid while the camera looks from across them (occluders.ts), for this run. */
export function keepSolid(c: ActivityCtx, ...names: string[]) {
  for (const n of names) {
    const o = c.house.getObjectByName(n);
    if (!o) continue;
    o.userData.keepSolid = true;
    c.cleanup(() => { o.userData.keepSolid = false; });
  }
}

/** Warm water and a bank of suds in the sink, in front of the plate and round it. */
export function sinkSuds(c: ActivityCtx, back = true) {
  keepSolid(c, 'sink', 'counter_left');
  const g = new THREE.Group();
  g.name = 'sink_suds';
  const w = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8fd6f2, roughness: 0.15, transparent: true, opacity: 0.9 }));
  w.position.copy(c.local(0, COUNTER + 0.02, 0.86));
  w.receiveShadow = true;
  g.add(w);
  const foam = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const geo = new THREE.SphereGeometry(1, 14, 10);
  const rng = seeded(77);
  for (let k = 0; k < 26; k++) {
    const x = -0.24 + (k % 13) * 0.04 + (rng() - 0.5) * 0.03, far = k >= 13;
    if (far && !back) break;
    const m = new THREE.Mesh(geo, foam);
    const r = 0.022 + rng() * 0.022;
    m.scale.setScalar(r);
    m.position.copy(c.local(x, COUNTER + 0.02 + r * 0.4, far ? 0.72 + rng() * 0.04 : 1.0 - rng() * 0.05));
    g.add(m);
  }
  g.traverse((o) => { o.userData.noOcclude = true; });
  c.scene.add(g);
  c.cleanup(() => { g.removeFromParent(); w.geometry.dispose(); (w.material as THREE.Material).dispose(); geo.dispose(); foam.dispose(); });
  let t = 0;
  c.every((dt) => { t += dt; g.position.y = Math.sin(t * 2.2) * 0.003; });
  return g;
}

export const dishes: Activity = {
  // from the window's side, high: the plate big in her hands over the suds, her face above it, the rack at the side
  id: 'dishes', side: 180, pitch: 50, fov: 36, label: 'Wash dishes', icon: '🍽️', room: 'kitchen', view: 0.8,
  girlInFrame: false,
  cut: true,
  settle: (c) => onStool(c, LIFT),
  tally: (c) => ({ icon: '🍽️', of: todaysPlates(c).length, done: () => dishesClean.get(c) ?? 0 }),
  stand: (c) => ({ at: c.local(0, 0, SINK_Z), face: c.local(0, 0, 2) }),
  parts: () => [
    ...[0, 1, 2].map((i) => ({ name: `plate_${i}`, at: [-0.04 + i * 0.03, S - 0.06 + i * 0.022, 0.68] as [number, number, number], make: () => dirtyPlate(i) })),
    ...[0, 1, 2].map((i) => ({ name: `dirt_${i}`, parent: `plate_${i}`, at: [0, 0.017, 0] as [number, number, number], make: dirt })),
    { name: 'sponge', at: [-0.32, S, 0.56], make: () => group('sponge', box(0.09, 0.035, 0.06, 0xffd54f), box(0.09, 0.012, 0.06, 0x66bb6a).translateY(0.035)) },
    { name: 'rack', at: [0.48, S, 0.66], make: () => group('rack', box(0.3, 0.02, 0.18, 0xb0bec5), box(0.3, 0.16, 0.01, 0xb0bec5).translateZ(0.08)) },
    { name: 'bubbles', at: [0, S - 0.02, 0.68], hidden: true, make: () => group('bubbles', ...[0, 1, 2, 3, 4, 5].map((k) => ball(0.025 + (k % 3) * 0.01, 0xeaf6ff).translateX((k - 2.5) * 0.04).translateZ((k % 2) * 0.05 - 0.02))) },
  ],
  frame(c) {
    // the plate over the sink, her face above it, a slice of the rack where the clean ones go
    const w = washSpot(c);
    return [w.clone().addScaledVector(c.right, 0.34), w.clone().addScaledVector(c.right, -0.36), c.local(0, 1.4, SINK_Z), w.clone().addScaledVector(c.forward, 0.3).setY(COUNTER)];
  },
  prepare(c, done) {
    liftRack(c);
    c.part('bubbles').visible = false;   // the house's suds: the close-up makes its own bubbles
    const plates = todaysPlates(c);
    const extra = extraPlate(c);
    extra.visible = plates.includes(extra);
    if (extra.visible) {
      // on top of the stack
      setWorldPos(extra, worldPos(c.part('plate_2')).add(new THREE.Vector3(0, 0.022, 0)));
      extra.quaternion.copy(c.part('plate_2').getWorldQuaternion(new THREE.Quaternion()));
    }
    for (const p of plates) for (const d of dirtOf(c, p)) d.visible = !done;
    if (done) plates.forEach((p, i) => inRack(c, p, i));
  },
  steps(c) {
    const sponge = c.part('sponge');
    const plates = todaysPlates(c).reverse();   // top of the stack first
    const rng = seeded(0xd15 + save.day * 9173);
    const foods = shuffle(FOODS, rng);
    let pops = 0;
    const bubbles = new Bubbles(() => {
      if (pops++ % 3 === 0) audio.pop(2.4 + Math.random() * 0.4, 0.03);   // the bubble itself swells and pops: no flash over the plate
    });
    c.scene.add(bubbles.group);
    c.every((dt) => bubbles.update(dt));
    c.cleanup(() => bubbles.dispose());
    const spongeHome = worldPos(sponge), spongeQ = sponge.getWorldQuaternion(new THREE.Quaternion()), spongeS = sponge.scale.clone();
    let rackSlot = 0;
    dishesClean.set(c, 0);
    sinkSuds(c);
    const h = useHands(c);
    const out = c.toCamera();
    const sizes = plates.map((p) => p.scale.clone());
    // the dirty ones wait in a pile at the side: she sees how many are left, and the sink is free for the one she washes
    plates.forEach((p, i) => setWorldPos(p, c.local(0.44, COUNTER + 0.012 + (plates.length - 1 - i) * 0.022, 0.72)));
    c.cleanup(() => plates.forEach((p, i) => p.scale.copy(sizes[i])));
    // her right mitten on the back of the sponge; her left holds the plate's rim
    h.on('R', () => worldPos(sponge).addScaledVector(out, 0.03).addScaledVector(c.forward, -0.03));
    h.lean(0.1);
    // each plate gets today's food painted on while it still lies flat in the sink, then comes up out
    // of the sink to face her; the next one comes up while the last goes to the rack, so the step it
    // belongs to never starts with its plate out of the picture
    const flats = plates.map((p) => p.getWorldQuaternion(new THREE.Quaternion()));
    const layers: (WipeLayer | null)[] = plates.map(() => null);
    const lifting: (Promise<void> | null)[] = plates.map(() => null);
    const lift = (n: number) => {
      if (lifting[n]) return lifting[n]!;
      const plate = plates[n], flat = flats[n];
      for (const d of dirtOf(c, plate)) d.visible = false;
      const b = new THREE.Box3().setFromObject(plate);
      const size = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) * 0.82;
      const food = foods[n % foods.length];
      const r2 = seeded(Math.floor(rng() * 1e9));
      const layer = new WipeLayer(size, size, (g, W, H) => food(g, W, H, r2), 256, true);
      const mid = b.getCenter(new THREE.Vector3());
      layer.mesh.position.set(mid.x, b.max.y + 0.002, mid.z);
      layer.mesh.quaternion.copy(flat);
      c.scene.add(layer.mesh);
      plate.attach(layer.mesh);
      layers[n] = layer;
      layer.glow(0.35);   // a soft wet gleam: at full strength it blew the white plate out
      c.cleanup(() => layer.dispose());
      audio.splash(0.1, 0.4);
      const face = new THREE.Quaternion().setFromUnitVectors(UP, c.toCamera()).multiply(flat);
      const q0 = plate.getWorldQuaternion(new THREE.Quaternion());
      c.scene.attach(plate);
      h.on('L', () => worldPos(plate).addScaledVector(c.right, -0.19).add(new THREE.Vector3(0, -0.03, 0)));
      h.look(washSpot(c));
      return (lifting[n] = Promise.all([
        hop(c, plate, washSpot(c), 0.1, 0.45),
        c.tween(0.45, (k) => plate.scale.copy(sizes[n]).multiplyScalar(1 + (BIG - 1) * k)),
        c.tween(0.45, (k) => setWorldQuat(plate, q0.clone().slerp(face, k))),
      ]).then(() => {}));
    };
    return plates.map((plate, n): Step => {
      let last: THREE.Vector3 | null = null, travel = 0, finished = false;
      const normal = () => UP.clone().applyQuaternion(plate.getWorldQuaternion(new THREE.Quaternion()));
      const onPlate = (x: number, y: number, api: TouchApi) => { const l = layers[n]; return l ? api.plane(x, y, normal(), worldPos(l.mesh)) : null; };
      /** The sponge waits at the plate's lower right, off the food. */
      const park = () => {
        const p = washSpot(c).addScaledVector(c.right, 0.2).add(new THREE.Vector3(0, -0.03, 0));
        setWorldPos(sponge, p);
        setWorldQuat(sponge, plate.getWorldQuaternion(new THREE.Quaternion()));
      };
      /** The plate gives a little under the sponge, toward where she presses. */
      const rock = (p: THREE.Vector3 | null) => {
        const flat = new THREE.Quaternion().setFromUnitVectors(UP, out).multiply(flats[n]);
        if (!p) { setWorldQuat(plate, flat); return; }
        const d = p.clone().sub(washSpot(c));
        const ax = new THREE.Vector3().crossVectors(out, d);
        if (ax.lengthSq() < 1e-8) return;
        setWorldQuat(plate, new THREE.Quaternion().setFromAxisAngle(ax.clone().normalize(), -Math.min(0.14, d.length() * 0.8)).multiply(flat));
      };
      const finish = (api?: TouchApi) => {
        if (finished) return;
        finished = true;
        audio.squeak(1.2 + n * 0.12);
        audio.sparkle(0.1);
        bubbles.spawn(worldPos(plate), 10);
        api?.done();
      };
      return {
        gesture: { kind: 'rub', amount: 1 }, target: plate, caption: 'Scrub the plate!',
        meter: () => Math.min(1, (layers[n]?.clean ?? 0) / SPARKLING),
        begin() {
          void lift(n).then(() => { if (c.live && !last) park(); });
          sponge.scale.copy(spongeS).multiplyScalar(1.1);
        },
        area(api) {
          const b = api.box(plate);
          return { ...b, name: `plate ${n + 1}` };
        },
        aim(api) {
          const layer = layers[n];
          const d = layer?.dirtiest();
          return d && layer ? api.screen(layer.mesh.localToWorld(d)) : null;
        },
        touch(x, y, api) {
          if (finished) return true;
          const p = onPlate(x, y, api);
          const layer = layers[n];
          if (!p || !layer?.uvOf(layer.mesh.worldToLocal(p.clone()))) return false;
          last = p;
          setWorldPos(sponge, p.clone().addScaledVector(normal(), 0.015));
          setWorldQuat(sponge, plate.getWorldQuaternion(new THREE.Quaternion()));
          audio.scrub();
          return true;
        },
        move(x, y, api) {
          const layer = layers[n];
          if (finished || !last || !layer) return;
          const p = onPlate(x, y, api);
          if (!p) return;
          const l = layer.mesh;
          const got = layer.wipe(l.worldToLocal(last.clone()), l.worldToLocal(p.clone()), SCRUB);
          travel += p.distanceTo(last);
          setWorldPos(sponge, p.clone().addScaledVector(normal(), 0.015));
          rock(p);
          h.look(p);
          if (travel > 0.03) {
            travel = 0;
            bubbles.spawn(p.clone().addScaledVector(normal(), 0.03));
            if (Math.random() < 0.5) audio.scrub();
          }
          if (got > 0) api.progress();
          last = p;
          if (layer.clean >= SPARKLING) finish(api);
        },
        up() {
          last = null;
          if (!finished) { park(); rock(null); }
        },
        async react() {
          finish();
          park();
          const l = layers[n];
          rock(null);
          // a dip in the warm water, and up it comes shining
          const w0 = washSpot(c);
          audio.splash(0.16, 0.6);
          h.lean(0.24);
          await c.tween(0.3, (k) => { l?.fade(1 - k); l?.glow(0.35 * (1 - k)); setWorldPos(plate, w0.clone().add(new THREE.Vector3(0, -0.15 * k, 0)).addScaledVector(c.forward, 0.05 * k)); });
          if (!c.live) return;
          c.fx.burst(w0.clone().setY(COUNTER + 0.05), 0x9be3ff, 4);
          bubbles.spawn(w0.clone().setY(COUNTER + 0.08), 8);
          h.lean(0.1);
          await c.tween(0.3, (k) => setWorldPos(plate, w0.clone().add(new THREE.Vector3(0, -0.15 * (1 - k), 0)).addScaledVector(c.forward, 0.05 * (1 - k))));
          audio.sparkle(0.14);
          for (const [x, y] of [[-0.09, 0.06], [0.08, 0.09], [0.03, -0.07]]) c.fx.burst(w0.clone().addScaledVector(c.right, x).add(new THREE.Vector3(0, y, 0)).addScaledVector(out, 0.05), 0xffd75e, 2);
          await c.wait(0.25);
          if (!c.live) return;
          audio.pop(1.3 + n * 0.1);
          h.off('L');
          h.look(rackSpot(c, rackSlot));
          const slot = rackSlot++;
          dishesClean.set(c, rackSlot);
          const q0 = plate.getWorldQuaternion(new THREE.Quaternion());
          const qr = rackQuat(c, flats[n]);
          await Promise.all([hop(c, plate, rackSpot(c, slot), 0.12, 0.5), c.tween(0.5, (k) => { setWorldQuat(plate, q0.clone().slerp(qr, k)); plate.scale.copy(sizes[n]).multiplyScalar(BIG - (BIG - 1) * k); })]);
          audio.ding(1.1 + n * 0.08);
          c.fx.burst(rackSpot(c, slot).add(new THREE.Vector3(0, 0.12, 0)), 0x9a8c50, 4);
          if (n === plates.length - 1) {
            h.free();
            void hop(c, sponge, spongeHome, 0.1, 0.35).then(() => { setWorldQuat(sponge, spongeQ); sponge.scale.copy(spongeS); });
          } else if (c.live) await lift(n + 1);   // the next plate comes up before its step starts
        },
      };
    });
  },
};

// ------------------------------------------------------------------ feed
// She stands behind Baxter's two bowls, facing the camera, the food bag at her left and the water jug at her right;
// Baxter sits beside the food bowl from the first frame, side-on, and starts eating after the second scoop.
const FEED_STAND = { x: 0, z: 0.3 };
const FEED_DOG = { x: -0.62, z: 0.82 };
const FEED_CLIPS = ['stir', 'pour_bag'];
/** The food bag's width in her two hands (m): `pour_bag` leaves about 0.27 m between her mittens. */
const BAG_WIDE = 0.27;
/** In her hands the bag is a little shorter (share of its height) and held higher up its side (m above its bottom):
 * lifted, it reaches no higher than her chin, so her face shows through the whole pour. */
const BAG_TALL = 0.7, BAG_GRIP = 0.1;

/**
 * The food bag between her two hands as `pour_bag` holds it (anim_people.json `hold`): parented to her right hand,
 * its width along the axis to the left hand, its open top along `face`, its middle half way between the hands, the
 * hands BAG_GRIP above its bottom (and the bag BAG_TALL of its height and depth). False when the clip or her hand is missing.
 */
function bagInHands(c: ActivityCtx, bag: THREE.Object3D) {
  const hold = (packInfo('pour_bag') as unknown as { hold?: { axis: [number, number, number]; face: [number, number, number]; span?: number } } | undefined)?.hold;
  const sock = c.player.actor.model.getObjectByName('socket_hand_R');
  if (!hold || !sock) return false;
  bag.updateWorldMatrix(true, false);
  const ws = bag.getWorldScale(new THREE.Vector3());
  // its own size (no turn): width along x, height along y
  const q0 = bag.quaternion.clone(), s0 = bag.scale.clone();
  bag.quaternion.identity();
  bag.scale.set(1, 1, 1);
  bag.updateMatrix();
  const par = bag.parent;
  bag.removeFromParent();
  bag.position.set(0, 0, 0);
  bag.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(bag).getSize(new THREE.Vector3());
  if (par) par.add(bag);
  bag.quaternion.copy(q0);
  bag.scale.copy(s0);
  sock.updateWorldMatrix(true, false);
  sock.add(bag);
  const k = 1 / Math.max(1e-4, sock.getWorldScale(new THREE.Vector3()).x);
  const A = new THREE.Vector3(...hold.axis).normalize();
  const F = new THREE.Vector3(...hold.face);
  F.addScaledVector(A, -F.dot(A)).normalize();
  bag.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(A, F, new THREE.Vector3().crossVectors(A, F)));
  const wide = BAG_WIDE / Math.max(1e-3, size.x * ws.x);
  bag.scale.set(ws.x * k * wide, ws.y * k * BAG_TALL, ws.z * k * BAG_TALL);
  const span = hold.span ?? 0.407;
  bag.position.copy(A.clone().multiplyScalar(span / 2 * k)).addScaledVector(F, -BAG_GRIP * k);
  return true;
}
/** Where the food bag rests during the task (station-local): behind the food bowl, between Baxter and her feet. */
const FEED_BAG = { x: -0.34, z: 0.5 };

/** Baxter at his bowl (side-on to the camera, nose to the food), sitting. */
function dogAtBowl(c: ActivityCtx) {
  const b = c.baxter;
  b.follow = false;
  const p = c.local(FEED_DOG.x, 0, FEED_DOG.z);
  b.pos.set(p.x, 0, p.z);
  b.actor.yaw = Math.atan2(c.right.x, c.right.z);
  b.actor.rest = 'sit';
  b.actor.play('sit');
}

export const feed: Activity = {
  // seen from in front of the bowls, a little above: her face, her hands with the bag or the jug over the bowls, Baxter
  id: 'feed', dog: true, side: 180, pitch: 55, label: 'Feed Baxter', icon: '🦴', room: 'kitchen', view: 1.3,
  // one cut once she is behind the bowls and Baxter is at them (no frames of him trotting in)
  cut: true,
  settle: (c) => dogAtBowl(c),
  stand: (c) => ({ at: c.local(FEED_STAND.x, 0, FEED_STAND.z), face: c.local(FEED_STAND.x, 0, 2) }),
  frame: (c) => {
    const d = c.local(FEED_DOG.x, 0, FEED_DOG.z), her = c.local(FEED_STAND.x, 0, FEED_STAND.z);
    return [c.part('bag'), c.part('jug'), c.part('bowl_food'), c.part('bowl_water'), d.clone().setY(0.55), d.clone().addScaledVector(c.right, -0.3).setY(0.1),
      her.clone().setY(1.3)];
  },
  // the food and water in the bowls are what she pours in, not in their way; Baxter sits by them
  props: (c) => [c.part('kibble'), c.part('water'), c.baxter.actor.object],
  parts: () => [
    { name: 'bowl_food', at: [-0.2, 0, 0.75], make: () => group('bowl_food', cyl(0.11, 0.09, 0.06, 0xef5350), disc(0.085, 0x8d4b3a, 0.04)) },
    { name: 'bowl_water', at: [0.2, 0, 0.75], make: () => group('bowl_water', cyl(0.11, 0.09, 0.06, 0x42a5f5), disc(0.085, 0x2c6e9e, 0.04)) },
    { name: 'kibble', at: [-0.2, 0.045, 0.75], hidden: true, make: () => group('kibble', ...[0, 1, 2, 3, 4, 5, 6].map((k) => ball(0.025, 0xa0522d).translateX(Math.cos(k) * 0.045 * (k % 3)).translateZ(Math.sin(k) * 0.045 * (k % 3)))) },
    { name: 'water', at: [0.2, 0.05, 0.75], hidden: true, make: () => group('water', disc(0.09, 0x7fd3ff, 0.01)) },
    { name: 'bag', at: [-0.42, 0, 0.3], make: () => group('bag', box(0.2, 0.3, 0.11, 0x7e57c2), box(0.12, 0.08, 0.115, 0xffd54f).translateY(0.1)) },
    { name: 'jug', at: [0.42, 0, 0.3], make: () => group('jug', cyl(0.06, 0.07, 0.2, 0x81d4fa), box(0.02, 0.1, 0.05, 0x81d4fa).translateY(0.05).translateX(0.075)) },
  ],
  prepare(c, done) {
    if (done) c.part('water').visible = true;
  },
  steps(c) {
    const bag = c.part('bag'), jug = c.part('jug'), food = c.part('bowl_food'), drink = c.part('bowl_water');
    const kib = c.part('kibble'), water = c.part('water');
    const kibS = kib.scale.clone(), watS = water.scale.clone();
    const her = c.player.actor, dog = c.baxter.actor;
    // the house puts the food bag where Baxter sits (at her left, level with the bowls): set it on the floor behind the
    // food bowl instead, clear of him and of her feet; the station puts it back on its shelf spot when the task ends
    const bagAt = c.local(FEED_BAG.x, 0, FEED_BAG.z);
    setWorldPos(bag, bagAt.setY(worldPos(bag).y));
    let have: string[] = [];
    const clips = addPackClips(her, FEED_CLIPS).then((n) => { have = n; }).catch(() => {});
    const homes = new Map([bag, jug].map((o) => [o, { p: worldPos(o), q: o.getWorldQuaternion(new THREE.Quaternion()), s: o.scale.clone() }]));
    const putBack = (o: THREE.Object3D) => {
      letGo(c, o);
      const h = homes.get(o)!;
      setWorldPos(o, h.p);
      setWorldQuat(o, h.q);
      if (o.parent === c.scene) o.scale.copy(h.s);
    };
    c.cleanup(() => { for (const o of [bag, jug]) if (o.parent !== c.scene) putBack(o); });
    // the thing in her hand, her arm out over the bowl (the stirring clip), tipped while it pours
    // the food: the bag in both hands, `pour_bag` (the food falls from its `pour` to its `stop`)
    const pourBag = async (grow: (k: number) => void) => {
      await clips;
      if (!have.includes('pour_bag') || !bagInHands(c, bag)) return pour(bag, 'L', food, () => audio.rattle(), grow, 0xb5763d);
      const t0 = packEvent('pour_bag', 'pour') ?? 0.56, t1 = packEvent('pour_bag', 'stop') ?? 1.1;
      const top = worldPos(food);
      const mouth = () => { const m = new THREE.Vector3(); bag.updateWorldMatrix(true, true); new THREE.Box3().setFromObject(bag).getCenter(m); return m; };
      const play = her.playOnce('pour_bag');
      await c.wait(t0);
      audio.rattle();
      await c.tween(t1 - t0, (k) => {
        grow(k);
        if (Math.random() < 0.35) { const m = mouth(); c.fx.burst(new THREE.Vector3(m.x + (top.x - m.x) * 0.6, (m.y + top.y) / 2, m.z + (top.z - m.z) * 0.6), 0xb5763d, 2); }
      });
      await play;
      putBack(bag);
      her.play('idle');
    };
    const pour = async (thing: THREE.Object3D, side: 'L' | 'R', over: THREE.Object3D, sound: () => void, grow: (k: number) => void, color: number) => {
      await clips;
      if (!gripInHand(c, thing, side, 0.3)) setWorldPos(thing, handPoint(c, 0.75, 0.3));
      if (have.includes('stir')) her.play('stir');
      const top = worldPos(over);
      sound();
      const spill = () => c.fx.burst(at(top, top.y + 0.08), color, 3);
      spill();
      await Promise.all([tilt(c, thing, 1.0, 0.5, 'z'), c.tween(1.1, (k) => { grow(k); if (Math.random() < 0.25) spill(); })]);
      putBack(thing);
      her.play('idle');
    };
    return [
      {
        gesture: { kind: 'tap' }, target: bag, caption: 'Pour the food!', icon: '🥣',
        react: () => pourBag((k) => { kib.visible = true; kib.scale.copy(kibS).multiplyScalar(Math.max(0.01, k * 0.6)); }),
      },
      {
        gesture: { kind: 'tap' }, target: bag, caption: 'Pour more food!', icon: '🥣',
        react: async () => {
          await pourBag((k) => kib.scale.copy(kibS).multiplyScalar(0.6 + 0.4 * k));
          // nom nom: he gets up and puts his nose in the bowl
          dog.rest = 'idle';
          dog.play('sniff');
          audio.rattle();
        },
      },
      {
        // the water last; then Baxter barks thank you
        gesture: { kind: 'tap' }, target: jug, caption: 'Pour the water!', icon: '💧',
        react: async () => {
          await pour(jug, 'R', drink, () => audio.splash(0.2, 0.9), (k) => { water.visible = true; water.scale.copy(watS).multiplyScalar(Math.max(0.01, k)); }, 0x9be3ff);
          audio.bark();
          void boing(c, food);
        },
      },
    ];
  },
  after(c) {
    // Baxter is already at his bowl: he eats the rest for a few seconds, then follows her again
    const b = c.baxter, kib = c.part('kibble');
    const bowl = worldPos(c.part('bowl_food'));
    b.follow = false;
    b.actor.rest = 'idle';
    b.actor.yaw = Math.atan2(bowl.x - b.pos.x, bowl.z - b.pos.z);
    b.actor.play('sniff');
    const s0 = kib.scale.clone();
    void c.tween(3, (k) => {
      kib.scale.copy(s0).multiplyScalar(Math.max(0.001, 1 - k));
      if (Math.random() < 0.04) audio.rattle();
    }).then(() => {
      kib.visible = false;
      kib.scale.copy(s0);
      b.actor.play('idle');
      b.follow = true;
    });
  },
};
