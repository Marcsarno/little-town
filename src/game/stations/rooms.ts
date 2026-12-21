// Bedroom, bathroom and hallway activities: make the bed, tidy the toys, brush teeth, Baxter's bath,
// mop the muddy paw prints.
import { keepSolid } from './kitchen';
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import { seeded, shuffle } from '../../core/rng';
import { ball, box, cone, cyl, group, mat, setWorldPos, setWorldQuat, worldPos } from './kit';
import { at, boing, gripInHand, handPoint, hop, letGo, mouthPoint, popIn, popOut, sinkStand, STOOL, stepUp, stoolToSink, tilt, type Hold } from './moves';
import { addPackClips, packEvent, packInfo } from '../clip-pack';
import { useHands } from './hands';
import type { Activity, ActivityCtx, Step, TouchApi } from './types';
import { blob, pawPrint, WipeLayer } from './wipe';

// ------------------------------------------------------------------ bed
export const bed: Activity = {
  // looking up the bed from its foot; she stands at its side, half-way up, turned to the duvet
  id: 'bed', side: 0, pitch: 60, label: 'Make the bed', icon: '🛏️', room: 'bedroom', view: 1.6,
  // one cut once she is at the bed (easing in, she showed see-through for two frames as the camera came past her)
  cut: true,
  stand: (c) => ({ at: c.local(0.75, 0, 0.35), face: c.local(-0.2, 0, 0.7) }),
  // the bed and all of her (her head, both shoulders and her feet, with a margin: she was cut by the screen edge)
  frame: (c) => [c.part('duvet_messy'), c.part('pillow_0'), c.part('pillow_1'), c.part('teddy'),
    ...[[-0.5, 0.05], [0.5, 0.05], [-0.5, 1.1], [0.5, 1.1], [0, 1.5]].flatMap(([dx, y]) => [c.local(0.75 + dx, y, 0.35), c.local(0.75, y, 0.35 + dx)])],
  parts: () => [
    {
      name: 'duvet_messy', at: [-0.2, 0.45, 0.95],
      make: () => {
        const g = group('duvet_messy', box(0.85, 0.08, 0.9, 0xf8bbd0), ball(0.16, 0xf8bbd0).translateX(0.2).translateZ(0.15), ball(0.13, 0xf48fb1).translateX(-0.25).translateZ(-0.2));
        g.children[0].rotation.set(0.08, 0.3, -0.06);
        return g;
      },
    },
    { name: 'duvet_neat', at: [-0.2, 0.45, 0.95], hidden: true, make: () => group('duvet_neat', box(0.95, 0.06, 1.15, 0xf8bbd0), box(0.95, 0.065, 0.18, 0xffffff).translateZ(-0.0).translateX(0)) },
    { name: 'pillow_0', at: [0.55, 0.5, 0.75], rotY: 0.5, make: () => group('pillow_0', box(0.3, 0.1, 0.45, 0xffffff)) },
    { name: 'pillow_1', at: [0.62, 0.5, 1.2], rotY: -0.6, make: () => group('pillow_1', box(0.3, 0.1, 0.45, 0xe1f5fe)) },
    { name: 'teddy', at: [-0.3, 0.5, 0.6], rotY: 1.2, make: () => group('teddy', ball(0.08, 0xc68b59), ball(0.055, 0xc68b59).translateY(0.13), ball(0.02, 0xc68b59).translateY(0.21).translateX(0.04), ball(0.02, 0xc68b59).translateY(0.21).translateX(-0.04)) },
  ],
  prepare(c, done) {
    if (!done) {
      // teddy fell out of bed: he sits on the floor at its foot, clear of the pillows and the duvet
      const t = c.part('teddy');
      c.scene.attach(t);
      t.position.copy(c.local(0.05, 0, 0.2));
      t.rotation.set(0, teddyYaw(c) + Math.PI, 0.25);
      return;
    }
    c.part('duvet_messy').visible = false;
    c.part('duvet_neat').visible = true;
    for (const k of [0, 1]) straighten(c, k);
    teddyUp(c);
  },
  steps(c) {
    const messy = c.part('duvet_messy'), neat = c.part('duvet_neat');
    const pull = c.right.clone().negate();   // toward the foot of the bed... and back up to the pillows
    const s0 = messy.scale.clone(), y0 = messy.position.y;
    const h = useHands(c);
    /** Her two mittens on a thing's near edge (world x of her side), a hand's width apart. */
    const grab = (o: THREE.Object3D, up = 0.08, in_ = 0) => {
      const b = new THREE.Box3().setFromObject(o);
      const x = (): number => b.max.x - in_;
      const z = c.player.pos.z;
      for (const [s, dz] of [['R', 0.12], ['L', -0.12]] as const) h.on(s, () => new THREE.Vector3(x(), b.max.y + up, z + dz * (Math.sign(c.forward.z) || 1) * -1));
    };
    h.look(worldPos(messy));
    return [
      // three steps at most (the father: the first tasks must be short and clear): pull the duvet up (it smooths
      // itself on the way), fluff both pillows with one tap, teddy back to bed
      {
        gesture: { kind: 'swipe', dir: pull }, target: messy, caption: 'Pull it up!', icon: '🛏️',
        async react() {
          grab(messy, 0, 0.1);
          h.lean(0.25);
          await c.wait(0.25);
          audio.whoosh(0.8);
          await c.tween(0.25, (k) => {
            messy.scale.set(s0.x * (1 + 0.15 * k), s0.y * (1 - 0.4 * k), s0.z * (1 + 0.1 * k));
            messy.position.y = y0 + 0.04 * k;
          });
          grab(neat, 0.03, 0.12);
          audio.whoosh(1.1);
          messy.visible = false;
          messy.scale.copy(s0);
          messy.position.y = y0;
          const n0 = neat.position.clone();
          neat.visible = true;
          await c.tween(0.4, (k) => neat.position.copy(n0).addScaledVector(c.right, (1 - k) * 0.25));
          c.fx.burst(at(worldPos(neat), worldPos(neat).y + 0.1), 0xffffff, 14);
          h.off('L');
          h.off('R');
          h.lean(0);
        },
      },
      {
        gesture: { kind: 'tap' }, target: c.part('pillow_0'), targets: () => [c.part('pillow_0'), c.part('pillow_1')], caption: 'Fluff pillows!', icon: '☁️',
        async react() {
          h.look(worldPos(c.part('pillow_1')));
          h.lean(0.25);
          h.on('L', c.part('pillow_1'), new THREE.Vector3(0.1, 0.1, 0.05));
          h.on('R', c.part('pillow_1'), new THREE.Vector3(0.18, 0.1, 0.14));
          await c.wait(0.22);
          audio.pop(0.9);
          void boing(c, c.part('pillow_0'), 0.45);
          void c.wait(0.12).then(() => { audio.pop(1.1); void boing(c, c.part('pillow_1'), 0.45); });
          for (const k of [0, 1]) c.fx.burst(at(worldPos(c.part(`pillow_${k}`)), worldPos(c.part(`pillow_${k}`)).y + 0.12), 0xffffff, 8);
          await Promise.all([straightenAnim(c, 0), c.wait(0.12).then(() => straightenAnim(c, 1))]);
        },
      },
      {
        gesture: { kind: 'tap' }, target: c.part('teddy'), caption: 'Teddy on bed!', icon: '🧸',
        async react() {
          audio.squeak(0.8);
          const t = c.part('teddy');
          const r0 = t.rotation.clone();
          const to = teddySpot(c);
          h.off('L');
          h.look(worldPos(t));
          h.on('R', t, new THREE.Vector3(0.05, 0.14, 0));
          await c.wait(0.25);
          const from = worldPos(t);
          c.scene.attach(t);
          await c.tween(0.5, (k) => {
            t.position.lerpVectors(from, to, k);
            t.position.y += Math.sin(Math.PI * k) * 0.2;
            t.rotation.set(r0.x * (1 - k), r0.y + (teddyYaw(c) - r0.y) * k, r0.z * (1 - k));
          });
          h.free();
        },
      },
    ];
  },
};

const pillowYaw = (c: ActivityCtx) => Math.atan2(c.forward.x, c.forward.z);
function straighten(c: ActivityCtx, k: number) {
  const p = c.part(`pillow_${k}`);
  p.rotation.y = pillowYaw(c);
}
async function straightenAnim(c: ActivityCtx, k: number) {
  const p = c.part(`pillow_${k}`);
  const y0 = p.rotation.y, y1 = pillowYaw(c);
  await c.tween(0.3, (t) => (p.rotation.y = y0 + (y1 - y0) * t));
}
/** The teddy sits up between the pillows, looking at the room. */
const teddySpot = (c: ActivityCtx) => {
  const a = worldPos(c.part('pillow_0')), b = worldPos(c.part('pillow_1'));
  return a.add(b).multiplyScalar(0.5).addScaledVector(c.right, -0.2).setY(Math.max(a.y, b.y) + 0.06);
};
const teddyYaw = (c: ActivityCtx) => Math.atan2(-c.right.x, -c.right.z);
function teddyUp(c: ActivityCtx) {
  const t = c.part('teddy');
  c.scene.attach(t);
  t.position.copy(teddySpot(c));
  t.rotation.set(0, teddyYaw(c), 0);
}

// ------------------------------------------------------------------ tidy
// Seven toys lie spread over the floor in front of the toy box (other toys, other spots each day).
// The camera looks over the floor at the box, so the box is at the top of the picture and the toys
// fill the rest; Arianna stands beside the box and cheers every time one lands. Touch a toy and it
// hops into the box (or drag it there): a pop, the box bounces, a sparkle. The last toy or two are
// cheeky and roll away once before they let her catch them. Then the lid shuts.
const TOY_NAMES = [0, 1, 2, 3, 4].map((i) => `toy_${i}`);
const TOYS = 7;
/** The floor the toys lie on (station-local: right, forward), in front of the box. */
const TOY_FLOOR = { r: 0.7, near: -1.65, far: 0.02 };
/** Where she stands: beside the box (to its right), facing the room and the toys. */
const TIDY_STAND = { r: 0.74, f: 0.6 };

/** Extra toys of the game's own (the house has five): a duck, stacking rings, a ball, a block tower. */
function makeExtraToys(): THREE.Object3D[] {
  const duck = group('xtoy_duck', ball(0.08, 0xffd740), ball(0.055, 0xffd740).translateY(0.1).translateZ(0.04), cone(0.025, 0.05, 0xff8f00).translateY(0.12).translateZ(0.11).rotateX(Math.PI / 2));
  const rings = group('xtoy_rings', cyl(0.1, 0.11, 0.04, 0xef5350), cyl(0.085, 0.095, 0.04, 0xffb300).translateY(0.04), cyl(0.07, 0.08, 0.04, 0x66bb6a).translateY(0.08), cyl(0.055, 0.065, 0.04, 0x42a5f5).translateY(0.12), cyl(0.015, 0.015, 0.2, 0xffffff));
  const beach = group('xtoy_ball', ball(0.1, 0xffffff), ball(0.101, mat(0xff5c8a)).translateX(0.0).rotateZ(0.5), ball(0.035, 0x42a5f5).translateY(0.17));
  (beach.children[1] as THREE.Mesh).scale.set(1, 1, 0.35);
  const tower = group('xtoy_blocks', box(0.12, 0.12, 0.12, 0x7e57c2), box(0.1, 0.1, 0.1, 0xffca28).translateY(0.12).rotateY(0.4), box(0.08, 0.08, 0.08, 0x26c6da).translateY(0.22).rotateY(-0.3));
  return [duck, rings, beach, tower];
}
const extraToys = new WeakMap<THREE.Scene, THREE.Object3D[]>();
function extras(c: ActivityCtx) {
  let list = extraToys.get(c.scene);
  if (!list) {
    list = makeExtraToys();
    for (const t of list) { t.visible = false; c.scene.add(t); }
    extraToys.set(c.scene, list);
  }
  return list;
}

/** The toy box: its top middle, its footprint radius and its inside (for the toys that land). */
function toyBox(c: ActivityCtx) {
  const tb = c.house.getObjectByName('toy_box');
  const lid = worldPos(c.part('lid'));
  if (tb) {
    const b = new THREE.Box3().setFromObject(tb);
    const mid = b.getCenter(new THREE.Vector3());
    return { obj: tb as THREE.Object3D | null, top: new THREE.Vector3(mid.x, Math.min(b.max.y, lid.y + 0.02), mid.z), r: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2, box: b };
  }
  const top = lid.clone().addScaledVector(c.forward, -0.22);
  return { obj: null, top, r: 0.4, box: new THREE.Box3(top.clone().add(new THREE.Vector3(-0.3, -0.43, -0.2)), top.clone().add(new THREE.Vector3(0.3, 0, 0.2))) };
}

/** A free spot on the toy floor (station-local cell bounds), or null. */
function floorSpot(c: ActivityCtx, rng: () => number, r0: number, r1: number, f0: number, f1: number, taken: THREE.Vector3[]) {
  const me = c.local(TIDY_STAND.r, 0, TIDY_STAND.f);
  const bx = toyBox(c);
  for (let tries = 0; tries < 40; tries++) {
    const p = c.local(r0 + rng() * (r1 - r0), 0, f0 + rng() * (f1 - f0));
    if (Math.hypot(p.x - me.x, p.z - me.z) < 0.42) continue;
    if (Math.hypot(p.x - bx.top.x, p.z - bx.top.z) < bx.r + 0.16) continue;
    if (c.world.overlap(p.x, p.z, 0.1) > 0) continue;
    if (taken.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.34)) continue;
    return p;
  }
  return null;
}

/** Today's toys and where they lie (the same all day; a new mix tomorrow): spread over the floor. */
function tidyLayout(c: ActivityCtx) {
  const rng = seeded(0x7d1 + save.day * 7349);
  const pool = [...TOY_NAMES.map((n) => c.part(n)), ...shuffle(extras(c), rng)];
  const toys = shuffle(pool.slice(0, TOYS), rng);
  // a 3 x 3 grid over the floor; seven of its cells get a toy, somewhere inside the cell
  const cells: [number, number][] = [];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) cells.push([row, col]);
  const order = shuffle(cells, rng);
  const spots: THREE.Vector3[] = [];
  const { r, near, far } = TOY_FLOOR;
  const cw = (2 * r) / 3, ch = (far - near) / 3;
  for (const [row, col] of order) {
    if (spots.length >= TOYS) break;
    const p = floorSpot(c, rng, -r + col * cw + 0.04, -r + (col + 1) * cw - 0.04, near + row * ch + 0.04, near + (row + 1) * ch - 0.04, spots);
    if (p) spots.push(p);
  }
  for (let tries = 0; spots.length < TOYS && tries < 20; tries++) {
    const p = floorSpot(c, rng, -r, r, near, far, spots);
    if (p) spots.push(p);
  }
  return toys.slice(0, spots.length).map((t, i) => ({ toy: t, at: spots[i], yaw: rng() * Math.PI * 2 }));
}

/** Toys are shown a size up, so each one reads at a glance on the phone. */
const toyScale = (t: THREE.Object3D) => (t.name.startsWith('xtoy') ? 1.35 : 1.55);

function layToys(c: ActivityCtx, done: boolean) {
  for (const n of TOY_NAMES) c.part(n).visible = false;
  for (const t of extras(c)) t.visible = false;
  if (done) return [];
  const lay = tidyLayout(c);
  for (const { toy, at, yaw } of lay) {
    c.scene.attach(toy);
    toy.position.copy(at);
    toy.rotation.set(0, yaw, 0);
    toy.scale.setScalar(toyScale(toy));
    toy.visible = true;
  }
  return lay.map((l) => l.toy);
}

/** Turn the lid about its hinge (world axis along the box's side): 0 = as the house has it (open), 1 = shut. */
function lidSwing(c: ActivityCtx) {
  const lid = c.part('lid');
  const q0 = lid.quaternion.clone();
  const parentQ = lid.parent ? lid.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
  const worldQ0 = parentQ.clone().multiply(q0);
  const centre = () => new THREE.Box3().setFromObject(lid).getCenter(new THREE.Vector3());
  const set = (k: number, sign: number) => {
    const turn = new THREE.Quaternion().setFromAxisAngle(c.right, sign * k * Math.PI / 2);
    lid.quaternion.copy(parentQ.clone().invert().multiply(turn.multiply(worldQ0)));
  };
  // shut means the lid comes down toward her: pick the turn that moves it that way
  const c0 = centre();
  set(1, 1);
  const towardHer = centre().sub(c0).dot(c.forward) < 0;
  set(0, 1);
  const sign = towardHer ? 1 : -1;
  return (k: number) => set(k, sign);
}

/**
 * How far the lid can come down (0..1 of a quarter turn): it comes to rest on whatever sticks up
 * above the rim (Gumdrop, some days!).
 */
function lidRoom(c: ActivityCtx) {
  const bx = toyBox(c);
  const hinge = worldPos(c.part('lid'));
  let top = bx.obj ? bx.box.max.y : hinge.y;
  const lid = c.part('lid');
  for (const o of c.scene.children) {
    if (o === c.house || o === lid || o.name.startsWith('ph_') || o.name.startsWith('xtoy') || o.name.startsWith('st_tidy_') || o.name === 'tidy_inside' || !o.visible) continue;
    const b = new THREE.Box3().setFromObject(o);
    if (b.isEmpty() || b.max.y > 2) continue;
    const m = b.getCenter(new THREE.Vector3());
    if (Math.hypot(m.x - bx.top.x, m.z - bx.top.z) < bx.r * 0.8 && b.min.y < hinge.y + 0.2) top = Math.max(top, b.max.y);
  }
  const above = top - hinge.y + 0.03;
  const reach = Math.hypot(bx.top.x - hinge.x, bx.top.z - hinge.z) + 0.05;
  const phi = above <= 0 ? Math.PI / 2 : Math.atan2(reach, above);
  return THREE.MathUtils.clamp(phi / (Math.PI / 2), 0.5, 1);
}

/** A floor inside the box just under the rim, so it starts empty (the house's box has toys drawn into it). */
function boxInside(c: ActivityCtx, depth: number) {
  const bx = toyBox(c);
  const b = bx.box;
  const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.05, w - 0.1), 0.01, Math.max(0.05, d - 0.1)), mat(0x24306e, { roughness: 0.9 }));
  m.name = 'tidy_inside';
  m.position.set((b.min.x + b.max.x) / 2, b.max.y - depth, (b.min.z + b.max.z) / 2);
  m.receiveShadow = true;
  return m;
}
const INSIDE_DEPTH = 0.17;

export const tidy: Activity = {
  id: 'tidy', side: 0, pitch: 60, label: 'Tidy toys', icon: '🧸', room: 'bedroom', view: 1.8,
  stand: (c) => ({ at: c.local(TIDY_STAND.r, 0, TIDY_STAND.f), face: c.local(TIDY_STAND.r, 0, -1) }),
  parts: () => [
    ...[0, 1, 2, 3, 4].map((i) => ({ name: `toy_${i}`, at: [(i - 2) * 0.3, 0, 0.4] as [number, number, number], rotY: i * 1.3, make: () => toyPh(i) })),
    // hinge at the back edge: the lid reaches toward her and opens by turning up about its x axis
    { name: 'lid', at: [0, 0.43, 0.98], make: () => group('lid', box(0.62, 0.04, 0.4, 0xff8a80).translateZ(-0.2)) },
  ],
  frame(c) {
    // the box at the top, the whole toy floor below it
    const bx = toyBox(c);
    const pts: THREE.Vector3[] = [bx.top.clone().setY(bx.box.max.y + 0.05)];
    for (const x of [bx.box.min.x, bx.box.max.x]) for (const z of [bx.box.min.z, bx.box.max.z]) pts.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, bx.box.max.y, z));
    for (const r of [-TOY_FLOOR.r, TOY_FLOOR.r]) for (const f of [TOY_FLOOR.near, TOY_FLOOR.far]) pts.push(c.local(r, 0, f), c.local(r, 0.15, f));
    return pts;
  },
  props: (c) => [c.part('lid')],
  tally: (c) => ({ icon: '🧸', of: 5, done: () => tidyIn.get(c) ?? 0 }),
  prepare(c, done) {
    layToys(c, done);
    if (done) lidSwing(c)(lidRoom(c));
  },
  steps(c) {
    const toys = layToys(c, false);
    const left = new Set(toys);
    const bx = toyBox(c);
    const shut = lidSwing(c);
    const inside = boxInside(c, INSIDE_DEPTH);
    c.scene.add(inside);
    c.cleanup(() => { inside.removeFromParent(); inside.geometry.dispose(); });
    const flights = new Set<Promise<void>>();
    const rolled = new Set<THREE.Object3D>();
    const cheeky = save.day % 2 === 0 ? 2 : 1;   // how many of the last toys roll away once
    let landed = 0;
    tidyIn.set(c, 0);
    let held: { toy: THREE.Object3D; x: number; y: number; drag: boolean } | null = null;
    const me = c.player.actor;
    // where each toy comes to rest in the box (a little heap on its inside floor)
    const floorY = bx.box.max.y - INSIDE_DEPTH + 0.005;
    const slot = (k: number) => {
      const a = k * 2.4, rr = 0.05 + (k % 3) * 0.06;
      return new THREE.Vector3(bx.top.x, floorY, bx.top.z).addScaledVector(c.right, Math.cos(a) * rr * 1.4).addScaledVector(c.forward, Math.sin(a) * rr * 0.6);
    };
    const cheer = () => {
      if (me.current !== 'cheer') void me.playOnce('cheer');
    };
    const fly = (t: THREE.Object3D, api?: TouchApi) => {
      left.delete(t);
      const k = landed + flights.size;
      const p = (async () => {
        audio.whoosh(1.3 + Math.random() * 0.3);
        const s0 = t.scale.x;
        await Promise.all([hop(c, t, slot(k), 0.45 + Math.random() * 0.15, 0.55, Math.PI * 2), c.tween(0.55, (q) => t.scale.setScalar(s0 * (1 - 0.3 * q)))]);
        if (!c.live) return;
        landed++;
        tidyIn.set(c, landed);
        audio.pop(0.9 + landed * 0.12);
        c.fx.burst(bx.top.clone().setY(bx.top.y + 0.12), [0xfff2a8, 0xffc1e3, 0xb3e5fc][landed % 3], 10);
        if (bx.obj) void boing(c, bx.obj, 0.3);
        void boing(c, c.part('lid'), 0.3);
        cheer();
        if (!left.size && !held && api && flights.size <= 1) api.done();
      })();
      flights.add(p);
      void p.then(() => flights.delete(p));
    };
    /** A cheeky toy rolls (or scoots) to another free spot on the floor, once. */
    const roll = async (t: THREE.Object3D) => {
      rolled.add(t);
      const others = [...left].filter((o) => o !== t).map((o) => worldPos(o));
      const here = worldPos(t);
      const rng = seeded(Math.floor(here.x * 1000 + here.z * 7919 + save.day));
      let to: THREE.Vector3 | null = null;
      for (let k = 0; k < 8 && !to; k++) {
        const p = floorSpot(c, rng, -TOY_FLOOR.r, TOY_FLOOR.r, TOY_FLOOR.near, TOY_FLOOR.far, others);
        if (p && p.distanceTo(here) > 0.45) to = p;
      }
      if (!to) to = c.local(0, 0, (TOY_FLOOR.near + TOY_FLOOR.far) / 2);
      audio.squeak(1.9);
      audio.whoosh(1.7);
      const dir = to.clone().sub(here).setY(0);
      const axis = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
      const q0 = t.quaternion.clone();
      const turns = dir.length() / 0.12;
      await c.tween(0.7, (k) => {
        const e = 1 - (1 - k) * (1 - k);
        t.position.lerpVectors(here, to!, e);
        t.position.y = here.y + Math.abs(Math.sin(e * Math.PI * 3)) * 0.06 * (1 - e);
        t.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(axis, e * turns).multiply(q0));
      });
      t.quaternion.copy(q0);
      t.position.copy(to);
      void boing(c, t, 0.3);
    };
    const step: Step = {
      gesture: { kind: 'tap' }, caption: 'Toys in the box!',
      get target() { return [...left][0] ?? null; },
      targets: () => [...left].filter((t) => t !== held?.toy),
      touch(x, y, api) {
        let best: THREE.Object3D | null = null, bd = Infinity;
        for (const t of left) {
          const d = api.hit(t, x, y);
          if (d === null) continue;
          const b = api.box(t);
          const dd = d * 1000 + Math.hypot(x - (b.x + b.w / 2), y - (b.y + b.h / 2));
          if (dd < bd) { bd = dd; best = t; }
        }
        if (!best) {
          // a touch on the floor: a little twinkle there
          const f = api.floor(x, y, 0);
          if (f) c.fx.burst(f.setY(0.05), 0xffffff, 3);
          return false;
        }
        api.progress();
        held = { toy: best, x, y, drag: false };
        audio.squeak(1.4 + Math.random() * 0.3);
        void boing(c, best, 0.25);
        return true;
      },
      move(x, y, api) {
        if (!held) return;
        if (!held.drag && Math.hypot(x - held.x, y - held.y) < 12) return;
        held.drag = true;
        api.progress();
        const p = api.floor(x, y, 0.12);
        if (p) setWorldPos(held.toy, p);
      },
      up(_x, _y, api) {
        if (!held) return;
        const { toy: t, drag } = held;
        held = null;
        if (!drag && left.size <= cheeky && !rolled.has(t)) void roll(t);
        else fly(t, api);
      },
      aim(api) {
        const t = [...left][0];
        if (!t) return null;
        const b = api.box(t);
        return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      },
      async react() {
        // the test hook (or the last toy): whatever is still out hops in
        held = null;
        for (const t of [...left]) { fly(t); await c.wait(0.12); }
        await Promise.all([...flights]);
        if (!c.live) return;
        await c.wait(0.15);
        audio.whoosh(0.8);
        const room = lidRoom(c);
        await c.tween(0.4, (k) => shut(k * k * room));
        audio.boing(0.8);
        if (bx.obj) void boing(c, bx.obj, 0.4);
        c.fx.burst(bx.top.clone().setY(bx.top.y + 0.2), 0xfff2a8, 20);
        audio.sparkle(0.12);
        await c.wait(0.2);
      },
    };
    return [step];
  },
};

/** Toys in the box so far this run (the count). */
const tidyIn = new WeakMap<ActivityCtx, number>();

const toyPh = (i: number) => {
  switch (i) {
    case 0: return group('toy_0', ball(0.07, 0xff7043));
    case 1: return group('toy_1', box(0.1, 0.1, 0.1, 0x42a5f5), box(0.06, 0.06, 0.06, 0xffee58).translateY(0.1));
    case 2: return group('toy_2', ball(0.06, 0xffd54f), ball(0.035, 0xffd54f).translateY(0.08).translateZ(0.03), cone(0.015, 0.03, 0xff8f00).translateY(0.1).translateZ(0.065).rotateX(Math.PI / 2));
    case 3: return group('toy_3', ball(0.06, 0xa1887f), ball(0.045, 0xa1887f).translateY(0.1));
    default: return group('toy_4', cyl(0.06, 0.06, 0.03, 0xab47bc), cyl(0.03, 0.03, 0.05, 0xffffff).translateY(0.02));
  }
};

// ------------------------------------------------------------------ teeth
/** The toothpaste foam: how far under the mouth point it sits (m) and its biggest scale (was 1.4: a blob on her nose). */
const FOAM_DOWN = 0.058, FOAM_MAX = 0.7;
/** How much of the way toward the camera she turns her body for the "done" smile (the clip turns her head away from it). */
const SMILE_TURN = 0.6;
export const teeth: Activity = {
  id: 'teeth', side: -150, pitch: 22, fov: 60, girlInFrame: false, label: 'Brush teeth', icon: '🪥', room: 'bathroom', view: 1.25,
  // one cut to the close-up once she is on the stool (the camera easing in went through the wall on the way)
  cut: true,
  settle: (c) => stepUp(c),
  // seen from her front right (side -150): the brush in her right hand at her mouth faces the camera (from the
  // left her head hid it). The sink things and her face (she is the show); she stands on the step stool (STOOL: the clips are made
  // for that), so her head is STOOL.up higher and STOOL.toward nearer the sink than the station's spot
  // the brush lies by the cup: her tool, not in its way; the foam on her mouth sits on the brush's bristles
  props: (c) => [c.part('brush'), c.part('foam')],
  frame: (c) => {
    const z = STOOL.toward, y = STOOL.up;
    // her head and both shoulders (the right edge cut her arm off), the brush and the cup
    return [c.part('brush'), c.part('cup'), c.local(-0.16, 1.28 + y, z), c.local(0.16, 1.28 + y, z), c.local(0, 1.28 + y, z + 0.16), c.local(0, 1.28 + y, z - 0.12), c.local(0, 0.7 + y, z + 0.2),
      c.local(0.26, 0.95 + y, z), c.local(-0.26, 0.95 + y, z)];
  },
  stand: sinkStand,
  prepare: (c) => stoolToSink(c),
  parts: () => [
    { name: 'brush', at: [0.22, 0.86, 0.55], rotY: 1.2, make: () => group('brush', box(0.015, 0.012, 0.16, 0x4dd0e1), box(0.018, 0.02, 0.035, 0xffffff).translateZ(0.07).translateY(0.01)) },
    { name: 'cup', at: [-0.2, 0.86, 0.6], make: () => group('cup', cyl(0.035, 0.03, 0.09, 0xff80ab)) },
    { name: 'foam', at: [0, 0.9, 0.3], hidden: true, make: () => group('foam', ball(0.025, 0xffffff), ball(0.02, 0xffffff).translateX(0.025), ball(0.018, 0xffffff).translateX(-0.022).translateY(0.008)) },
    { name: 'tap_water', at: [0, 0.9, 0.7], hidden: true, make: () => group('tap_water', cyl(0.012, 0.012, 0.14, new THREE.MeshStandardMaterial({ color: 0x9be3ff, transparent: true, opacity: 0.7 }))) },
  ],
  steps(c) {
    const brush = c.part('brush'), cup = c.part('cup'), foam = c.part('foam'), tap = c.part('tap_water');
    keepSolid(c, 'bath_sink');   // seen through, the cup and the toothpaste hung in the air
    // her mouth from her head bone (not a fixed height: the old 0.93 was at her eyes)
    const mouth = () => mouthPoint(c);
    // the foam sits on her lips, its middle a little toward the camera from the mouth point (else, small at the
    // start, it is inside her face while her head tips side to side)
    // (small, and a little under the mouth point: at full size on the mouth point it sat on her nose)
    const foamAt = () => mouth().add(new THREE.Vector3(0, -FOAM_DOWN, 0)).addScaledVector(c.toCamera(), 0.045);
    const brushHome = worldPos(brush), cupHome = worldPos(cup);
    const bq0 = brush.getWorldQuaternion(new THREE.Quaternion());
    // the brushing clip when the pack has it (another builder is making `brush_teeth`); 'wave' as today until then
    let clip = 'wave', done = false;
    const ready = addPackClips(c.player.actor, ['brush_teeth', 'brush_teeth_done']).then((n) => {
      if (n.includes('brush_teeth')) clip = 'brush_teeth';
      done = n.includes('brush_teeth_done');
    }).catch(() => {});
    let held = false;
    let r0 = new THREE.Euler();
    return [
      {
        gesture: { kind: 'tap' }, target: brush, caption: 'Grab the brush!', icon: '🪥',
        begin: () => void stepUp(c),
        async react() {
          audio.pop(1.3);
          await ready;
          // the brush hops into her right hand and stays there (in the hand socket): it never floats at her face
          const hand = c.player.actor.model.getObjectByName('socket_hand_R');
          if (hand) await hop(c, brush, hand.getWorldPosition(new THREE.Vector3()), 0.12, 0.3);
          // with the clip: its own grip (the pack json's `hold`: the bristles at her mouth); else out of her fist
          const hold = clip === 'brush_teeth' ? ((packInfo('brush_teeth') as unknown as { hold?: Hold } | undefined)?.hold ?? null) : null;
          held = gripInHand(c, brush, 'R', 0.3, hold);
          r0 = brush.rotation.clone();
          c.player.actor.play(clip);
          if (!held) await hop(c, brush, handPoint(c, 0.85, 0.2), 0.15, 0.3);
        },
      },
      {
        // scrub on the foam at her mouth (it grows as she rubs): the brush is in her fist, which the camera
        // cannot see past from any side
        // the hint is on the big button (press and hold): a ring on her mouth covered her face
        gesture: { kind: 'rub', amount: 520 }, target: foam, caption: 'Brush teeth!', icon: '🫧', hintOn: 'button',
        begin() {
          c.player.actor.play(clip);
          c.scene.attach(foam);
          foam.position.copy(foamAt());
          foam.visible = true;
          foam.scale.setScalar(0.01);
          // the foam stays on her mouth while she moves (the smile at the mirror) until she rinses
          c.every(() => { if (foam.visible) foam.position.copy(foamAt()); });
        },
        progress(k) {
          // with the clip her hand does the scrubbing; without it the brush wiggles in her hand
          if (held && clip !== 'brush_teeth') brush.rotation.set(r0.x + Math.sin(k * 60) * 0.25, r0.y, r0.z);
          foam.position.copy(foamAt());
          foam.scale.setScalar(Math.max(0.01, Math.min(FOAM_MAX, k * 1.2)));
          if (Math.random() < 0.25) audio.scrub();
        },
        async react() {
          if (held) brush.rotation.copy(r0);
          audio.sparkle(0.06);
          // no sparkles here: at her mouth, beside it or at the cup, they puffed up over her face
          if (clip === 'brush_teeth' && done && held) {
            // brush out, held up, a big smile at the mirror (event `smile`), then the brush goes back
            const smile = packEvent('brush_teeth_done', 'smile') ?? 0.5;
            void c.wait(smile).then(() => audio.sparkle(0.1));
            // the clip turns her head to the mirror, away from the camera: she turns her body toward the camera
            // (SMILE_TURN of the way) for the smile, so the smile faces the picture, and back after
            const a = c.player.actor, y0 = a.yaw, cam = c.toCamera();
            const dy = Math.atan2(Math.sin(Math.atan2(cam.x, cam.z) - y0), Math.cos(Math.atan2(cam.x, cam.z) - y0)) * SMILE_TURN;
            await c.tween(0.3, (k) => a.turnTo(y0 + dy * k, 1, 1e9));
            await a.playOnce('brush_teeth_done');
            await c.tween(0.3, (k) => a.turnTo(y0 + dy * (1 - k), 1, 1e9));
            a.yaw = y0;
          }
          letGo(c, brush);
          held = false;
          const bq = brush.getWorldQuaternion(new THREE.Quaternion());
          await Promise.all([hop(c, brush, brushHome, 0.15, 0.4), c.tween(0.4, (k) => setWorldQuat(brush, bq.clone().slerp(bq0, k)))]);
          c.player.actor.play('idle');
        },
      },
      {
        gesture: { kind: 'tap' }, target: cup, caption: 'Rinse mouth!', icon: '🥤',
        async react() {
          tap.visible = true;
          audio.splash(0.15, 0.8);
          await c.wait(0.5);
          tap.visible = false;
          // held under her chin, a little in front of her (no clip brings a cup to the mouth; nearer, it covered her
          // nose, then her eye and cheek): its rim stays below her mouth
          await hop(c, cup, mouth().add(new THREE.Vector3(0, -0.2, 0)).addScaledVector(c.toCamera(), 0.08), 0.12, 0.4);
          await tilt(c, cup, 0.9, 0.35, 'z');
          audio.bubbles(5);
          await popOut(c, foam, 0.3);
          await hop(c, cup, cupHome, 0.12, 0.4);
          c.player.actor.play('idle');
        },
      },
    ];
  },
};

// ------------------------------------------------------------------ bath
const bubbleCluster = (i: number) => group(`bubbles_${i}`, ball(0.07, 0xf3faff), ball(0.05, 0xe3f2fd).translateX(0.07), ball(0.045, 0xffffff).translateX(-0.05).translateZ(0.04));
const BUBBLES: [number, number][] = [[-0.25, 0.8], [0.1, 0.85], [0.3, 0.95], [-0.1, 1.05], [0.2, 0.7], [-0.3, 1.0]];

/** Where Baxter sits in the tub: the house's mark, a little nearer her side (so her hands reach him over the rim). */
function dogInTub(c: ActivityCtx) {
  const mark = c.house.getObjectByName('station_bath_dog');
  const p = mark ? worldPos(mark) : (() => { const w = worldPos(c.part('water')); return new THREE.Vector3(w.x, Math.max(0, w.y - 0.22), w.z); })();
  return p.addScaledVector(c.forward, -BATH_NEAR).addScaledVector(c.right, BATH_SIDE);
}
/** How much nearer her the dog sits than the house's mark (m), and how far to her right (his head clear of her face). */
const BATH_NEAR = 0.06, BATH_SIDE = 0.18;
/** Where she stands: at the tub's rim, level with Baxter, facing him over the water (station-local). */
const BATH_STAND = { x: -0.1, z: 0.23 };

/**
 * Her arms do the step with clips the pack has (anim_people.json): `stir` (one hand swirls, the other holds a
 * bottle) pours the bubbles, `scrub_pet` (leaning over the rim, both hands scrubbing his back) scrubs while the button
 * is held, `rinse_pet` (the hand shower in her right hand, the left on his back) rinses. Both are made for this tub's
 * rim: his back goes where their `hands` say (scrubSpot). Without them: `wash_hands` and `stir`, as before.
 */
const BATH_CLIPS = ['stir', 'wash_hands', 'scrub_pet', 'rinse_pet'];
/** Where his back is from his origin while he sits (m): up, and back along his length (measured on the model). */
const DOG_BACK = { up: 0.3, back: 0.06 };
/** How far ahead of her scrubbing hands his origin goes (his back toward the hips under them, m). */
const HANDS_TO_HIPS = 0.15;

/** A quest's look for the bath (bath variants other than 'rainbow'; src/game/quests sets them). */
export const bathExtras: Record<string, (c: ActivityCtx) => void> = {};

/** Her hands' spot for a clip (`hands`: her right, forward, up from between her feet), world. */
function handsSpot(c: ActivityCtx, clip: string) {
  const h = (packInfo(clip) as unknown as { hands?: [number, number, number] } | undefined)?.hands;
  if (!h) return null;
  const p = c.player.pos;
  return new THREE.Vector3(p.x, h[2], p.z).addScaledVector(c.right, h[0]).addScaledVector(c.forward, h[1]);
}

/** Baxter moves (a little slide in the water) so that his back is under her scrubbing hands. */
function dogToHands(c: ActivityCtx) {
  const spot = handsSpot(c, 'scrub_pet');
  if (!spot) return Promise.resolve();
  const b = c.baxter, from = b.pos.clone();
  const fw = new THREE.Vector3(Math.sin(b.actor.yaw), 0, Math.cos(b.actor.yaw));
  // (her hands on his back toward his hips: his head stays clear of her face as she leans over the rim)
  const to = spot.clone().addScaledVector(fw, HANDS_TO_HIPS).setY(Math.max(from.y, spot.y - DOG_BACK.up));
  return c.tween(0.3, (k) => b.pos.lerpVectors(from, to, k));
}

export const bath: Activity = {
  // seen from the far side of the tub, a little above: her face over the rim, Baxter in the water in front of her
  // (her arms reach toward the camera and away from her face, so nothing crosses it)
  id: 'bath', dog: true, side: 180, pitch: 48, fov: 46, label: 'Wash Baxter', icon: '🛁', room: 'bathroom', view: 1.5,
  // the camera is beyond the tub's wall: one cut once she is at the rim (easing in showed the wall half-faded)
  cut: true,
  stand: (c) => ({ at: c.local(BATH_STAND.x, 0, BATH_STAND.z), face: c.local(BATH_STAND.x, 0, 2) }),
  frame: (c) => {
    const d = dogInTub(c), up = new THREE.Vector3(0, 1, 0);
    const her = c.local(BATH_STAND.x, 0, BATH_STAND.z);
    return [d.clone().addScaledVector(c.right, 0.45).setY(0.5), d.clone().addScaledVector(c.right, -0.45).setY(0.5), d.clone().addScaledVector(up, 0.6),
      her.clone().setY(1.3), her.clone().setY(0.55).addScaledVector(c.right, 0.3), her.clone().setY(0.55).addScaledVector(c.right, -0.3)];
  },
  // what floats in the water or sits in it may be in front of the water
  props: (c) => [c.part('duck'), ...BUBBLES.map((_, i) => c.part(`bubbles_${i}`)), c.baxter.actor.object, c.part('bottle'), c.part('sponge'), c.part('sprayer'), ...['toy_boat', 'floating_bubbles', 'bubble_bottles'].map((n) => c.house.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o)],
  parts: () => [
    { name: 'water', at: [0, 0.38, 0.85], make: () => group('water', box(0.5, 0.02, 1.1, new THREE.MeshStandardMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.75 }))) },
    ...BUBBLES.map(([x, z], i) => ({ name: `bubbles_${i}`, at: [x, 0.39, z] as [number, number, number], hidden: true, make: () => bubbleCluster(i) })),
    { name: 'shower', at: [0.5, 0.55, 1.15], make: () => group('shower', cyl(0.012, 0.012, 0.5, 0xb0bec5), cyl(0.05, 0.03, 0.04, 0xb0bec5).translateY(0.5)) },
    { name: 'duck', at: [-0.15, 0.39, 0.6], make: () => group('duck', ball(0.045, 0xffeb3b), ball(0.03, 0xffeb3b).translateY(0.05).translateZ(0.03)) },
    { name: 'towel', at: [0.7, 0, 0.1], make: () => group('towel', box(0.35, 0.02, 0.25, 0x80cbc4)) },
    // her three bath things (in her hands only while their step plays)
    { name: 'bottle', at: [0.25, 0.5, 0.3], hidden: true, code: true, make: () => group('bottle', cyl(0.035, 0.035, 0.12, 0xff8fb1), cyl(0.015, 0.015, 0.03, 0xffffff).translateY(0.075)) },
    { name: 'sponge', at: [0.25, 0.5, 0.3], hidden: true, code: true, make: () => group('sponge', box(0.1, 0.05, 0.07, 0xffd54f)) },
    { name: 'sprayer', at: [0.25, 0.5, 0.3], hidden: true, code: true, make: () => group('sprayer', cyl(0.014, 0.014, 0.12, 0xb0bec5), cyl(0.035, 0.022, 0.035, 0xcfd8dc).translateY(0.075)) },
  ],
  variant(c, name) {
    if (bathExtras[name]) { bathExtras[name](c); return; }
    // the art quest: Baxter is covered in Lilah's crayon stripes, so the bath water turns every colour
    if (name !== 'rainbow') return;
    const swapped: { m: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
    const mats: THREE.MeshStandardMaterial[] = [];
    c.part('water').traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      swapped.push({ m, mat: m.material });
      const base = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const q = base.clone();
      if (!(q as THREE.MeshStandardMaterial).color) return;
      m.material = q;
      mats.push(q as THREE.MeshStandardMaterial);
    });
    let t = 0;
    c.every((dt) => {
      t += dt;
      mats.forEach((q, i) => q.color.setHSL((t * 0.18 + i * 0.2) % 1, 0.85, 0.62));
    });
    c.cleanup(() => {
      for (const w of swapped) w.m.material = w.mat;
      for (const q of mats) q.dispose();
    });
  },
  steps(c) {
    const water = c.part('water'), duck = c.part('duck');
    const bottle = c.part('bottle'), sponge = c.part('sponge'), sprayer = c.part('sprayer');
    const dog = c.baxter.actor;
    const her = c.player.actor;
    const bub = (i: number) => c.part(`bubbles_${i}`);
    let dogReady: Promise<void> = Promise.resolve();
    let have: string[] = [];
    const clips = addPackClips(her, BATH_CLIPS).then((n) => { have = n; }).catch(() => {});
    const play = (clip: string) => { if (have.includes(clip)) her.play(clip); else her.play('idle'); };
    const scrubClip = () => (have.includes('scrub_pet') ? 'scrub_pet' : 'wash_hands');
    /** A thing into her hand (its own size), shown. */
    const take = (o: THREE.Object3D, side: 'R' | 'L') => {
      o.visible = true;
      if (!gripInHand(c, o, side, 0.4)) setWorldPos(o, handPoint(c, 0.7, 0.3));
    };
    const putAway = (o: THREE.Object3D) => { letGo(c, o); o.visible = false; };
    c.cleanup(() => { for (const o of [bottle, sponge, sprayer]) { if (o.parent !== c.scene) letGo(c, o); o.visible = false; } });
    // scrubbing: her hands rub while the button (or her finger) keeps it going, and rest when it stops
    let rubT = -1;
    c.every((dt) => {
      if (rubT < 0) return;
      rubT += dt;
      if (rubT > 0.3 && her.current === scrubClip()) her.play('idle');
    });
    return [
      {
        // one tap: she pours the bubble bath in and swishes the water (Baxter hops in meanwhile)
        gesture: { kind: 'tap' }, target: water, caption: 'Add bubbles!', icon: '🫧',
        begin() {
          dogReady = dogIn(c);
        },
        async react() {
          await clips;
          take(bottle, 'L');
          play('stir');
          audio.bubbles(6);
          // the bubbles come out of the bottle over the water, then the tub foams up
          const mouth = () => worldPos(bottle).setY(worldPos(bottle).y + 0.08);
          for (let i = 0; i < 4; i++) void c.wait(i * 0.12).then(() => c.fx.burst(mouth(), 0xffffff, 5));
          await dogReady;   // the scrubbing waits until he is sitting in the tub
          void boing(c, duck);
          audio.squeak(0.7);
          await Promise.all([0, 1, 2, 3, 4, 5].map((i) => c.wait(i * 0.06).then(() => popIn(c, bub(i)))));
          putAway(bottle);
          her.play('idle');
        },
      },
      {
        gesture: { kind: 'rub', amount: 560 }, target: dog.object, caption: 'Scrub Baxter!', icon: '🧽',
        begin() {
          take(sponge, 'R');
          rubT = 1;
          void dogReady.then(() => (have.includes('scrub_pet') ? dogToHands(c) : undefined));
        },
        progress(k) {
          if (her.current !== scrubClip()) play(scrubClip());
          rubT = 0;
          if (Math.random() < 0.3) {
            audio.scrub();
            // foam on his back (low: sparkles rising from higher up drifted over her face)
            const p = dog.object.position;
            c.fx.burst(new THREE.Vector3(p.x, p.y + 0.22, p.z), 0xffffff, 2);
          }
          if (k > 0.5 && dog.current !== 'jump' && Math.random() < 0.01) void dog.playOnce('jump');
        },
        async react() {
          rubT = -1;
          her.play('idle');
          putAway(sponge);
          audio.bubbles(8);
          audio.bark();
          await c.wait(0.3);
        },
      },
      {
        // the little sprayer: water from her hand onto him, the bubbles wash away
        gesture: { kind: 'tap' }, target: dog.object, caption: 'Rinse Baxter!', icon: '🚿',
        async react() {
          await clips;
          const rinse = have.includes('rinse_pet');
          sprayer.visible = true;
          const hold = rinse ? (packInfo('rinse_pet') as unknown as { hold?: Hold } | undefined)?.hold ?? null : null;
          if (!gripInHand(c, sprayer, 'R', 0.4, hold)) setWorldPos(sprayer, handPoint(c, 0.7, 0.3));
          play(rinse ? 'rinse_pet' : 'stir');
          audio.splash(0.22, 1.5);
          const back = () => {
            const s = rinse ? handsSpot(c, 'scrub_pet') : null;
            return s ? s.setY(s.y - 0.02) : dog.object.position.clone().setY(dog.object.position.y + 0.25);
          };
          const done = c.tween(rinse ? 2.4 : 1.8, (k) => {
            // the spray lands on his back (not between them: drops rose over her face)
            if (Math.random() < 0.5) c.fx.burst(back(), 0x8fd8ff, 2);
            for (let i = 0; i < 6; i++) bub(i).scale.setScalar(Math.max(0.001, 1 - k));
          });
          await done;
          putAway(sprayer);
          her.play('idle');
          for (let i = 0; i < 6; i++) { bub(i).visible = false; bub(i).scale.setScalar(1); }
          await dogOut(c);
          audio.bark();
          // a small splash at his feet (a big one at 0.4 m rose over her face beside him)
          c.fx.burst(dog.object.position.clone().setY(0.1), 0x8fd8ff, 8);
          await dog.playOnce('jump');
          void water;
        },
      },
    ];
  },
};

async function dogIn(c: ActivityCtx) {
  const b = c.baxter;
  b.follow = false;
  const tub = dogInTub(c);
  const side = c.world.nearestFree(c.player.pos.x + c.right.x * 0.6, c.player.pos.z + c.right.z * 0.6);
  await b.actor.moveTo(side.x, side.z, 2.4, c.world);
  if (!c.live) return;
  const from = b.pos.clone();
  void b.actor.playOnce('jump');
  await c.tween(0.5, (k) => {
    b.pos.lerpVectors(from, tub, k);
    b.pos.y = from.y + (tub.y - from.y) * k + Math.sin(Math.PI * k) * 0.45;
  });
  // side-on to her (and the camera), so her hands on his back show and he does not hide her
  b.actor.yaw = Math.atan2(c.right.x, c.right.z);
  b.actor.rest = 'sit';
  b.actor.play('sit');
}

async function dogOut(c: ActivityCtx) {
  const b = c.baxter;
  const from = b.pos.clone();
  const to = c.world.nearestFree(c.player.pos.x + c.right.x * 0.7, c.player.pos.z + c.right.z * 0.7);
  b.actor.rest = 'idle';
  b.actor.play('idle');
  await c.tween(0.5, (k) => {
    b.pos.set(from.x + (to.x - from.x) * k, from.y * (1 - k) + Math.sin(Math.PI * k) * 0.45, from.z + (to.z - from.z) * k);
  });
  b.pos.y = 0;
}

// ------------------------------------------------------------------ mop
// Baxter walked mud through the hall (another trail and other spills every day). She stands at the
// far end of the muddy stretch, facing the camera, and wipes toward it with one finger: the mop
// follows the finger, the mud comes off under it and a soft wet gloss is left along the strokes;
// when it is nearly all clean the last bits sparkle away by themselves.
/** The muddy stretch, station-local: r along the hall (toward the camera), f across it. */
const PATCH = { r0: -1.05, r1: 0.35, f0: 0.08, f1: 0.95 };
const MOP_STAND = { r: -1.45, f: 0.52 };
const BRUSH = 0.15;      // m, the mop's wiping radius (was 0.12: too many strokes for her)
const CLEAN_ENOUGH = 0.8;   // the last bits sparkle away by themselves (was 0.9)

const pawPh = (i: number) =>
  group(`print_${i}`, ...[[0, 0, 0.05], ...[-1.5, -0.5, 0.5, 1.5].map((k) => [k * 0.028, 0.055 - Math.abs(k) * 0.01, 0.018])].map(([x, z, r]) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.004, 16), mat(0x7a5230));
    m.position.set(x, 0.002, z);
    return m;
  }));

/** Today's mess: a trail of paw prints (station-local r, f and heading) and a spill or two. */
function mopMess(day: number) {
  const rng = seeded(0x30b + day * 4243);
  const { r0, r1, f0, f1 } = PATCH;
  const prints: { r: number; f: number; a: number }[] = [];
  // the trail comes in at one side of the stretch and wanders along it to the other end
  const from = rng() < 0.5 ? -1 : 1;
  let r = from < 0 ? r0 + 0.12 : r1 - 0.12, f = f0 + 0.15 + rng() * (f1 - f0 - 0.3);
  let heading = from < 0 ? 0 : Math.PI;   // 0 = toward +r
  const n = 8 + Math.floor(rng() * 4);
  const fMid = (f0 + f1) / 2;
  for (let i = 0; i < n; i++) {
    prints.push({ r, f, a: heading });
    heading += (rng() - 0.5) * 0.9;
    heading += (f - fMid) * -1.2 * Math.sign(Math.cos(heading));   // stay inside the stretch
    r += Math.cos(heading) * 0.16 + (i % 2 ? 0.02 : -0.02);
    f += Math.sin(heading) * 0.16 + (i % 2 ? 0.035 : -0.035);
    if (r < r0 + 0.06 || r > r1 - 0.06 || f < f0 + 0.06 || f > f1 - 0.06) break;
  }
  const colors = ['#8d5a2b', '#a0522d', '#7b5ea7', '#e07a2e', '#6f4a2a'];
  const spills = Array.from({ length: 1 + Math.floor(rng() * 2) }, () => ({
    r: r0 + 0.2 + rng() * (r1 - r0 - 0.4), f: f0 + 0.15 + rng() * (f1 - f0 - 0.3), size: 0.09 + rng() * 0.06, color: colors[Math.floor(rng() * colors.length)],
  }));
  return { prints, spills, seed: rng() };
}

/** Put the four house prints on today's trail (the rest of the trail is painted in the close-up). */
function layPrints(c: ActivityCtx) {
  const { prints } = mopMess(save.day);
  for (let i = 0; i < 4; i++) {
    const p = c.part(`print_${i}`);
    const q = prints[Math.min(prints.length - 1, Math.round((i * (prints.length - 1)) / 3))];
    c.scene.attach(p);
    p.position.copy(c.local(q.r, 0.001, q.f));
    // the print's toes point along +z in its own space: turn it to the trail's heading
    const dir = c.right.clone().multiplyScalar(Math.cos(q.a)).addScaledVector(c.forward, Math.sin(q.a));
    p.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
  }
}

export const mop: Activity = {
  // the camera looks up the hall from its near end; she is at the far end, facing it
  id: 'mop', side: 90, pitch: 64, label: 'Mop the floor', icon: '🧹', room: 'hall', view: 1.5,
  stand: (c) => ({ at: c.local(MOP_STAND.r, 0, MOP_STAND.f), face: c.local(PATCH.r1, 0, MOP_STAND.f) }),
  parts: () => [
    ...[0, 1, 2, 3].map((i) => ({ name: `print_${i}`, at: [(i - 1.5) * 0.25, 0.003, 0.6] as [number, number, number], rotY: i * 0.5 - 0.6, make: () => pawPh(i) })),
    { name: 'mop', at: [0.35, 0, 0.2], make: () => group('mop', box(0.22, 0.03, 0.08, 0x90caf9), cyl(0.012, 0.012, 1.0, 0xa1887f).translateY(0.03)) },
    { name: 'bucket', at: [-0.45, 0, 0.2], make: () => group('bucket', cyl(0.12, 0.1, 0.22, 0xffb74d), cyl(0.105, 0.105, 0.01, 0x81d4fa).translateY(0.2)) },
  ],
  frame(c) {
    const pts: THREE.Vector3[] = [];
    for (const r of [PATCH.r0, PATCH.r1]) for (const f of [PATCH.f0, PATCH.f1]) pts.push(c.local(r, 0, f), c.local(r, 0.08, f));
    return pts;
  },
  prepare(c, done) {
    layPrints(c);
    for (let i = 0; i < 4; i++) c.part(`print_${i}`).visible = !done;
  },
  steps(c) {
    const m = c.part('mop');
    const mess = mopMess(save.day);
    const { r0, r1, f0, f1 } = PATCH;
    const w = r1 - r0, h = f1 - f0;
    const cr = (r0 + r1) / 2, cf = (f0 + f1) / 2;
    // a little above the floor, so the mud shows on the hall rug too
    const centre = c.local(cr, 0.022, cf);
    // the layer's local x runs along -right, its local z forward
    const toPx = (r: number, f: number, W: number, H: number) => ({ x: ((cr - r) / w + 0.5) * W, y: ((f - cf) / h + 0.5) * H });
    const layer = new WipeLayer(w, h, (g, W, H) => {
      const rng = seeded(Math.floor(mess.seed * 1e9));
      const s = W / w;   // px per metre
      for (const sp of mess.spills) {
        const p = toPx(sp.r, sp.f, W, H);
        blob(g, rng, p.x, p.y, sp.size * s, sp.color);
        for (let k = 0; k < 4; k++) blob(g, rng, p.x + (rng() - 0.5) * sp.size * s * 2.4, p.y + (rng() - 0.5) * sp.size * s * 2, sp.size * s * (0.15 + rng() * 0.2), sp.color, 6);
      }
      for (const q of mess.prints) {
        const p = toPx(q.r, q.f, W, H);
        // the heading (r, f) = (cos a, sin a) is (-cos a, sin a) on the canvas; pawPrint's toes point to -y
        pawPrint(g, p.x, p.y, Math.atan2(-Math.cos(q.a), -Math.sin(q.a)), 0.12 * s, '#6f4a2a');
        if (rng() < 0.5) blob(g, rng, p.x + (rng() - 0.5) * 20, p.y + (rng() - 0.5) * 20, 0.02 * s, '#7d5432', 5);
      }
    }, 512);
    layer.mesh.position.copy(centre);
    layer.mesh.rotation.y = c.entry.yaw;
    c.scene.add(layer.mesh);
    c.cleanup(() => layer.dispose());
    for (let i = 0; i < 4; i++) c.part(`print_${i}`).visible = false;
    const local = (p: THREE.Vector3) => layer.mesh.worldToLocal(p.clone().setY(layer.mesh.position.y));
    // the mop stands ready in front of her, leaning back toward her hands
    const home = worldPos(m);
    const q0 = m.getWorldQuaternion(new THREE.Quaternion());
    const toHer = c.right.clone().negate();
    const leanAxis = new THREE.Vector3(0, 1, 0).cross(toHer).normalize();
    const lean = new THREE.Quaternion().setFromAxisAngle(leanAxis, 0.45);
    const place = (p: THREE.Vector3, wob = 0) => {
      setWorldPos(m, p.clone().setY(0.0));
      const pq = m.parent ? m.parent.getWorldQuaternion(new THREE.Quaternion()).invert() : new THREE.Quaternion();
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), wob);
      m.quaternion.copy(pq.multiply(yaw.multiply(lean.clone().multiply(q0))));
    };
    let last: THREE.Vector3 | null = null, travel = 0, finished = false;
    const ready = c.local(r0 + 0.02, 0, MOP_STAND.f + 0.05);
    const finish = async (api?: TouchApi) => {
      if (finished) return;
      finished = true;
      audio.squeak(1.3);
      audio.sparkle(0.14);
      for (let i = 0; i < 6; i++) c.fx.burst(c.local(r0 + Math.random() * w, 0.05, f0 + Math.random() * h), 0xfff8c4, 6);
      api?.done();
    };
    return [{
      gesture: { kind: 'rub', amount: 1 }, target: null, caption: 'Mop the mud!',
      meter: () => Math.min(1, layer.clean / CLEAN_ENOUGH),
      begin() {
        void hop(c, m, ready, 0.25, 0.5).then(() => place(ready));
      },
      area(api) {
        // the muddy stretch on screen
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const r of [r0, r1]) for (const f of [f0, f1]) {
          const s = api.screen(c.local(r, 0, f));
          x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
        }
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, name: 'muddy floor' };
      },
      aim(api) {
        const d = layer.dirtiest();
        return d ? api.screen(layer.mesh.localToWorld(d)) : null;
      },
      touch(x, y, api) {
        if (finished) return true;
        const p = api.floor(x, y, 0);
        if (!p || !layer.uvOf(local(p))) return false;
        last = p;
        place(p);
        audio.scrub();
        return true;
      },
      move(x, y, api) {
        if (finished || !last) return;
        const p = api.floor(x, y, 0);
        if (!p) return;
        const got = layer.wipe(local(last), local(p), BRUSH);
        travel += p.distanceTo(last);
        place(p, Math.sin(travel * 9) * 0.35);
        if (travel > 0.1) {
          travel = 0;
          audio.scrub();
          if (got > 0) c.fx.burst(p.clone().setY(0.05), 0xfff8c4, 1);
        }
        if (got > 0) api.progress();
        last = p;
        if (layer.clean >= CLEAN_ENOUGH) void finish(api);
      },
      up() {
        last = null;
      },
      async react() {
        await finish();
        // the last bits sparkle away and the floor gleams for a moment, then dries
        await c.tween(0.7, (k) => { layer.fade(1 - k); layer.glow(1 + k * 0.8); });
        await c.tween(0.8, (k) => layer.glow(1.8 * (1 - k)));
        await hop(c, m, home, 0.2, 0.45);
        m.quaternion.copy(m.parent ? m.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q0) : q0);
      },
    }];
  },
};
