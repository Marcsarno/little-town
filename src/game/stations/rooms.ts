// Bedroom, bathroom and hallway activities: make the bed, tidy the toys, brush teeth, Baxter's bath,
// mop the muddy paw prints.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { ball, box, cone, cyl, disc, group, setOpacity, worldPos } from './kit';
import { at, boing, handPoint, hop, popIn, popOut, tilt } from './moves';
import type { Activity, ActivityCtx, Step } from './types';

// ------------------------------------------------------------------ bed
export const bed: Activity = {
  id: 'bed', label: 'Make the bed', icon: '🛏️', room: 'bedroom', view: 1.6,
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
    if (!done) return;
    c.part('duvet_messy').visible = false;
    c.part('duvet_neat').visible = true;
    for (const k of [0, 1]) straighten(c, k);
    teddyUp(c);
  },
  steps(c) {
    const messy = c.part('duvet_messy'), neat = c.part('duvet_neat');
    const pull = c.right.clone().negate();   // toward the foot of the bed... and back up to the pillows
    const s0 = messy.scale.clone();
    return [
      {
        gesture: { kind: 'swipe', dir: c.right.clone() }, target: messy,
        async react() {
          audio.whoosh(0.8);
          await c.tween(0.4, (k) => messy.scale.set(s0.x * (1 + 0.15 * k), s0.y * (1 - 0.4 * k), s0.z * (1 + 0.1 * k)));
        },
      },
      {
        gesture: { kind: 'swipe', dir: pull }, target: messy,
        async react() {
          audio.whoosh(1.1);
          messy.visible = false;
          messy.scale.copy(s0);
          const n0 = neat.position.clone();
          neat.visible = true;
          await c.tween(0.45, (k) => neat.position.copy(n0).addScaledVector(c.right, (1 - k) * 0.25));
          c.fx.burst(at(worldPos(neat), worldPos(neat).y + 0.1), 0xffffff, 10);
        },
      },
      ...[0, 1].map((k): Step => ({
        gesture: { kind: 'tap' }, target: c.part(`pillow_${k}`),
        async react() {
          audio.pop(0.9 + k * 0.2);
          void boing(c, c.part(`pillow_${k}`), 0.45);
          await straightenAnim(c, k);
        },
      })),
      {
        gesture: { kind: 'tap' }, target: c.part('teddy'),
        async react() {
          audio.squeak(0.8);
          const t = c.part('teddy');
          const r0 = t.rotation.clone();
          const to = teddySpot(c);
          const from = worldPos(t);
          c.scene.attach(t);
          await c.tween(0.5, (k) => {
            t.position.lerpVectors(from, to, k);
            t.position.y += Math.sin(Math.PI * k) * 0.2;
            t.rotation.set(r0.x * (1 - k), r0.y + (teddyYaw(c) - r0.y) * k, r0.z * (1 - k));
          });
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
const TOYS: [number, number][] = [[-0.6, 0.25], [0.6, 0.3], [-0.5, 0.72], [0.55, 0.75], [0.05, 0.38]];
const toy = (i: number) => {
  switch (i) {
    case 0: return group('toy_0', ball(0.07, 0xff7043));
    case 1: return group('toy_1', box(0.1, 0.1, 0.1, 0x42a5f5), box(0.06, 0.06, 0.06, 0xffee58).translateY(0.1));
    case 2: return group('toy_2', ball(0.06, 0xffd54f), ball(0.035, 0xffd54f).translateY(0.08).translateZ(0.03), cone(0.015, 0.03, 0xff8f00).translateY(0.1).translateZ(0.065).rotateX(Math.PI / 2));
    case 3: return group('toy_3', ball(0.06, 0xa1887f), ball(0.045, 0xa1887f).translateY(0.1));
    default: return group('toy_4', cyl(0.06, 0.06, 0.03, 0xab47bc), cyl(0.03, 0.03, 0.05, 0xffffff).translateY(0.02));
  }
};
const LID_OPEN = 1.25;

export const tidy: Activity = {
  id: 'tidy', side: 70, pitch: 58,  label: 'Tidy up toys', icon: '🧸', room: 'bedroom', view: 1.7,
  parts: () => [
    ...TOYS.map(([x, z], i) => ({ name: `toy_${i}`, at: [x, 0, z] as [number, number, number], rotY: i * 1.3, make: () => toy(i) })),
    // hinge at the back edge: the lid reaches toward her and opens by turning up about its x axis
    { name: 'lid', at: [0, 0.43, 0.98], make: () => group('lid', box(0.62, 0.04, 0.4, 0xff8a80).translateZ(-0.2)) },
  ],
  prepare(c, done) {
    if (!done) return;
    for (let i = 0; i < 5; i++) c.part(`toy_${i}`).visible = false;
  },
  steps(c) {
    const lid = c.part('lid');
    const r0 = lid.rotation.x;
    const left = new Set([0, 1, 2, 3, 4]);
    const into = () => worldPos(lid).addScaledVector(c.forward, -0.2).add(new THREE.Vector3(0, -0.12, 0));
    const steps: Step[] = [];
    for (let n = 0; n < 5; n++) {
      let picked = -1;
      steps.push({
        gesture: { kind: 'tap' },
        get target() { return c.part(`toy_${[...left][0] ?? 0}`); },
        begin() {
          if (n === 0) void c.tween(0.4, (k) => (lid.rotation.x = r0 + LID_OPEN * k));
        },
        touch(x, y, api) {
          let best = Infinity;
          for (const i of left) {
            const d = api.hit(c.part(`toy_${i}`), x, y);
            if (d !== null && d < best) { best = d; picked = i; }
          }
          if (picked < 0) return false;
          left.delete(picked);
          api.done();
          return true;
        },
        async react() {
          if (picked < 0) picked = [...left][0] ?? 0;   // test hook: any toy
          left.delete(picked);
          const t = c.part(`toy_${picked}`);
          audio.pop(0.8 + picked * 0.12);
          await hop(c, t, into(), 0.45, 0.55, 3);
          t.visible = false;
          audio.squeak(1.3);
          c.fx.burst(at(worldPos(lid), worldPos(lid).y + 0.1), 0xfff2a8, 6);
          if (left.size === 0) {
            await c.tween(0.35, (k) => (lid.rotation.x = r0 + LID_OPEN * (1 - k)));
            audio.pop(0.6);
          }
        },
      } as Step);
    }
    return steps;
  },
};

// ------------------------------------------------------------------ teeth
export const teeth: Activity = {
  id: 'teeth', side: 95, pitch: 30, lookGirl: 0.45, showGirl: true,  label: 'Brush teeth', icon: '🪥', room: 'bathroom', view: 1.25,
  parts: () => [
    { name: 'brush', at: [0.22, 0.86, 0.55], rotY: 1.2, make: () => group('brush', box(0.015, 0.012, 0.16, 0x4dd0e1), box(0.018, 0.02, 0.035, 0xffffff).translateZ(0.07).translateY(0.01)) },
    { name: 'cup', at: [-0.2, 0.86, 0.6], make: () => group('cup', cyl(0.035, 0.03, 0.09, 0xff80ab)) },
    { name: 'foam', at: [0, 0.9, 0.3], hidden: true, make: () => group('foam', ball(0.025, 0xffffff), ball(0.02, 0xffffff).translateX(0.025), ball(0.018, 0xffffff).translateX(-0.022).translateY(0.008)) },
    { name: 'tap_water', at: [0, 0.9, 0.7], hidden: true, make: () => group('tap_water', cyl(0.012, 0.012, 0.14, new THREE.MeshStandardMaterial({ color: 0x9be3ff, transparent: true, opacity: 0.7 }))) },
  ],
  steps(c) {
    const brush = c.part('brush'), cup = c.part('cup'), foam = c.part('foam'), tap = c.part('tap_water');
    const mouth = () => handPoint(c, 0.98, 0.16);
    const brushHome = worldPos(brush), cupHome = worldPos(cup);
    const b0 = brush.position.clone();
    return [
      {
        gesture: { kind: 'tap' }, target: brush,
        async react() {
          audio.pop(1.3);
          c.player.actor.play('wave');
          await hop(c, brush, mouth().addScaledVector(c.right, 0.06), 0.15, 0.45);
        },
      },
      {
        gesture: { kind: 'rub', amount: 650 }, target: brush,
        begin() {
          b0.copy(brush.position);
          c.scene.attach(foam);
          foam.position.copy(mouth());
          foam.visible = true;
          foam.scale.setScalar(0.01);
        },
        progress(k) {
          brush.position.copy(b0).addScaledVector(c.right, Math.sin(k * 60) * 0.035);
          foam.scale.setScalar(Math.max(0.01, Math.min(1.4, k * 1.6)));
          if (Math.random() < 0.25) audio.scrub();
          if (Math.random() < 0.08) c.fx.burst(mouth(), 0xffffff, 2);
        },
        async react() {
          brush.position.copy(b0);
          audio.sparkle(0.06);
          c.fx.burst(mouth(), 0xffffff, 10);
          await hop(c, brush, brushHome, 0.15, 0.4);
        },
      },
      {
        gesture: { kind: 'tap' }, target: cup,
        async react() {
          tap.visible = true;
          audio.splash(0.15, 0.8);
          await c.wait(0.5);
          tap.visible = false;
          await hop(c, cup, mouth(), 0.12, 0.4);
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

/** Where Baxter sits in the tub. */
function dogInTub(c: ActivityCtx) {
  const mark = c.house.getObjectByName('station_bath_dog');
  if (mark) return worldPos(mark);
  const w = worldPos(c.part('water'));
  return new THREE.Vector3(w.x, Math.max(0, w.y - 0.22), w.z);
}

export const bath: Activity = {
  id: 'bath', side: 70, pitch: 55,  label: "Baxter's bath", icon: '🛁', room: 'bathroom', view: 1.5,
  parts: () => [
    { name: 'water', at: [0, 0.38, 0.85], make: () => group('water', box(0.5, 0.02, 1.1, new THREE.MeshStandardMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.75 }))) },
    ...BUBBLES.map(([x, z], i) => ({ name: `bubbles_${i}`, at: [x, 0.39, z] as [number, number, number], hidden: true, make: () => bubbleCluster(i) })),
    { name: 'shower', at: [0.5, 0.55, 1.15], make: () => group('shower', cyl(0.012, 0.012, 0.5, 0xb0bec5), cyl(0.05, 0.03, 0.04, 0xb0bec5).translateY(0.5)) },
    { name: 'duck', at: [-0.15, 0.39, 0.6], make: () => group('duck', ball(0.045, 0xffeb3b), ball(0.03, 0xffeb3b).translateY(0.05).translateZ(0.03)) },
    { name: 'towel', at: [0.7, 0, 0.1], make: () => group('towel', box(0.35, 0.02, 0.25, 0x80cbc4)) },
  ],
  steps(c) {
    const water = c.part('water'), shower = c.part('shower'), duck = c.part('duck');
    const dog = c.baxter.actor;
    const bub = (i: number) => c.part(`bubbles_${i}`);
    let dogReady: Promise<void> = Promise.resolve();
    return [
      {
        gesture: { kind: 'tap' }, target: water,
        begin() {
          dogReady = dogIn(c);
        },
        async react() {
          await dogReady;   // the scrubbing waits until he is sitting in the tub
          audio.bubbles(5);
          await Promise.all([popIn(c, bub(0)), popIn(c, bub(1)), popIn(c, bub(2))]);
        },
      },
      {
        gesture: { kind: 'tap' }, target: water,
        async react() {
          audio.bubbles(6);
          void boing(c, duck);
          audio.squeak(0.7);
          await Promise.all([popIn(c, bub(3)), popIn(c, bub(4)), popIn(c, bub(5))]);
        },
      },
      {
        gesture: { kind: 'rub', amount: 700 }, target: dog.object,
        progress(k) {
          if (Math.random() < 0.3) {
            audio.scrub();
            const p = dog.object.position;
            c.fx.burst(new THREE.Vector3(p.x, p.y + 0.35, p.z), 0xffffff, 3);
          }
          if (k > 0.5 && dog.current !== 'jump' && Math.random() < 0.01) void dog.playOnce('jump');
        },
        async react() {
          audio.bubbles(8);
          audio.bark();
          await c.wait(0.3);
        },
      },
      {
        gesture: { kind: 'tap' }, target: shower,
        async react() {
          const head = worldPos(shower).add(new THREE.Vector3(0, 0.5, 0));
          const tilted = tilt(c, shower, -0.5, 1.4, 'z');
          audio.splash(0.22, 1.5);
          const done = c.tween(1.8, (k) => {
            if (Math.random() < 0.6) c.fx.burst(head.clone().lerp(dog.object.position.clone().setY(0.6), 0.6), 0x8fd8ff, 3);
            for (let i = 0; i < 6; i++) bub(i).scale.setScalar(Math.max(0.001, 1 - k));
          });
          await Promise.all([tilted, done]);
          for (let i = 0; i < 6; i++) { bub(i).visible = false; bub(i).scale.setScalar(1); }
          await dogOut(c);
          audio.bark();
          c.fx.burst(dog.object.position.clone().setY(0.4), 0x8fd8ff, 20);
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
  b.actor.yaw = Math.atan2(-c.forward.x, -c.forward.z);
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
const PRINTS: [number, number][] = [[-0.25, 0.55], [0.2, 0.8], [-0.15, 1.1], [0.25, 1.35]];
const paw = (i: number) =>
  group(`print_${i}`, disc(0.05, 0x7a5230, 0.004), ...[-1.5, -0.5, 0.5, 1.5].map((k) => disc(0.018, 0x7a5230, 0.004).translateX(k * 0.028).translateZ(0.055 - Math.abs(k) * 0.01)));

export const mop: Activity = {
  id: 'mop', side: 60, pitch: 60,  label: 'Mop the floor', icon: '🧹', room: 'hall', view: 2.0,
  parts: () => [
    ...PRINTS.map(([x, z], i) => ({ name: `print_${i}`, at: [x, 0.003, z] as [number, number, number], rotY: i * 0.5 - 0.6, make: () => paw(i) })),
    { name: 'mop', at: [0.35, 0, 0.2], make: () => group('mop', box(0.22, 0.03, 0.08, 0x90caf9), cyl(0.012, 0.012, 1.0, 0xa1887f).translateY(0.03)) },
    { name: 'bucket', at: [-0.45, 0, 0.2], make: () => group('bucket', cyl(0.12, 0.1, 0.22, 0xffb74d), disc(0.105, 0x81d4fa, 0.01).translateY(0.2)) },
  ],
  prepare(c, done) {
    if (!done) return;
    for (let i = 0; i < 4; i++) c.part(`print_${i}`).visible = false;
  },
  steps(c) {
    const m = c.part('mop');
    return PRINTS.map((_, i): Step => {
      const p = c.part(`print_${i}`);
      let last = 0;
      let base = new THREE.Vector3();
      return {
        gesture: { kind: 'rub', amount: 420 }, target: p,
        begin() {
          base = worldPos(p);
          void hop(c, m, base.clone().setY(0), 0.1, 0.35);
          setOpacity(p, 1);
        },
        progress(k) {
          setOpacity(p, Math.max(0.02, 1 - k));
          m.position.copy(m.parent ? m.parent.worldToLocal(base.clone().setY(0).addScaledVector(c.right, Math.sin(k * 30) * 0.12)) : base);
          if (k - last > 0.1) {
            last = k;
            audio.scrub();
          }
        },
        async react() {
          p.visible = false;
          setOpacity(p, 1);
          audio.squeak(1.2 + i * 0.1);
          c.fx.burst(base.clone().setY(0.08), 0xfff8c4, 12);
          await c.wait(0.2);
        },
      };
    });
  },
};
