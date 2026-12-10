// Kitchen activities: pancakes at the stove, washing up at the sink, feeding Baxter.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { ball, box, cyl, disc, group, worldPos } from './kit';
import { at, boing, hop, popIn, tilt } from './moves';
import type { Activity, ActivityCtx, Step } from './types';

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

export const cook: Activity = {
  id: 'cook', side: 35, pitch: 56,  label: 'Make pancakes', icon: '🥞', room: 'kitchen', view: 1.25,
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
  steps(c) {
    const pan = c.part('pan'), bowl = c.part('bowl'), ladle = c.part('ladle'), plate = c.part('plate');
    const panTop = () => at(worldPos(pan), worldPos(pan).y + 0.035);
    const out: Step[] = [];
    for (let i = 0; i < 3; i++) {
      const cake = c.part(`pancake_${i}`);
      out.push({
        gesture: { kind: 'tap' }, target: bowl,
        async react() {
          const l0 = worldPos(ladle);
          void boing(c, bowl);
          await hop(c, ladle, at(panTop(), panTop().y + 0.12), 0.12, 0.35);
          audio.sizzle(1.2);
          cake.visible = true;
          c.scene.attach(cake);
          cake.position.copy(panTop());
          cake.rotation.set(0, 0, 0);
          const s0 = new THREE.Vector3(1, 1, 1);
          await c.tween(1.0, (k) => cake.scale.set(0.15 + 0.85 * k, 0.4 + 0.6 * k, 0.15 + 0.85 * k).multiply(s0));
          await hop(c, ladle, l0, 0.1, 0.3);
        },
      });
      out.push({
        gesture: { kind: 'swipe', dir: 'up' }, target: pan,
        async react() {
          audio.whoosh(1.4);
          const p0 = panTop();
          await c.tween(0.6, (k) => {
            cake.position.set(p0.x, p0.y + Math.sin(Math.PI * k) * 0.32, p0.z);
            cake.rotation.x = Math.PI * 2 * k;
          });
          cake.rotation.x = 0;
          audio.sizzle(0.6);
          void boing(c, pan, 0.25);
          c.fx.burst(at(p0, p0.y + 0.03), 0xffe2a0, 6);
          await c.wait(0.25);
        },
      });
      out.push({
        gesture: { kind: 'tap' }, target: plate,
        async react() {
          const top = worldPos(plate);
          await hop(c, cake, at(top, top.y + stackY(i)), 0.2, 0.45);
          cake.rotation.y = i * 0.7;
          audio.pop(1.2 + i * 0.15);
          void boing(c, cake, 0.25);
        },
      });
    }
    return out;
  },
};

// ------------------------------------------------------------------ dishes
const dirtyPlate = (i: number) => group(`plate_${i}`, disc(0.11, 0xffffff, 0.014), disc(0.085, [0xcfe8ff, 0xffd6e6, 0xe2f5d0][i], 0.016));
const dirt = () => group('dirt', disc(0.05, 0x9b7653, 0.005), disc(0.03, 0x7d5b3d, 0.005).translateX(0.04).translateZ(0.02));

export const dishes: Activity = {
  id: 'dishes', side: 35, pitch: 56,  label: 'Wash up', icon: '🍽️', room: 'kitchen', view: 1.2,
  parts: () => [
    ...[0, 1, 2].map((i) => ({ name: `plate_${i}`, at: [-0.04 + i * 0.03, S - 0.06 + i * 0.022, 0.68] as [number, number, number], make: () => dirtyPlate(i) })),
    ...[0, 1, 2].map((i) => ({ name: `dirt_${i}`, parent: `plate_${i}`, at: [0, 0.017, 0] as [number, number, number], make: dirt })),
    { name: 'sponge', at: [-0.32, S, 0.56], make: () => group('sponge', box(0.09, 0.035, 0.06, 0xffd54f), box(0.09, 0.012, 0.06, 0x66bb6a).translateY(0.035)) },
    { name: 'rack', at: [0.48, S, 0.66], make: () => group('rack', box(0.3, 0.02, 0.18, 0xb0bec5), box(0.3, 0.16, 0.01, 0xb0bec5).translateZ(0.08)) },
    { name: 'bubbles', at: [0, S - 0.02, 0.68], hidden: true, make: () => group('bubbles', ...[0, 1, 2, 3, 4, 5].map((k) => ball(0.025 + (k % 3) * 0.01, 0xeaf6ff).translateX((k - 2.5) * 0.04).translateZ((k % 2) * 0.05 - 0.02))) },
  ],
  prepare(c, done) {
    if (!done) return;
    for (let i = 0; i < 3; i++) {
      c.part(`dirt_${i}`).visible = false;
      inRack(c, i);
    }
  },
  steps(c) {
    const sponge = c.part('sponge'), bubbles = c.part('bubbles');
    const out: Step[] = [];
    for (let i = 2; i >= 0; i--) {
      const plate = c.part(`plate_${i}`), mud = c.part(`dirt_${i}`);
      const s0 = mud.scale.clone();
      let last = 0;
      out.push({
        gesture: { kind: 'rub', amount: 520 }, target: plate,
        begin() {
          void hop(c, sponge, at(worldPos(plate), worldPos(plate).y + 0.03), 0.12, 0.35);
          if (!bubbles.visible) void popIn(c, bubbles);
        },
        progress(k) {
          mud.scale.copy(s0).multiplyScalar(Math.max(0.001, 1 - k));
          const sp = worldPos(plate);
          sponge.position.x += Math.sin(k * 40) * 0.004;
          if (k - last > 0.12) {
            last = k;
            audio.scrub();
            c.fx.burst(at(sp, sp.y + 0.04), 0xeaf6ff, 3);
          }
        },
        async react() {
          mud.visible = false;
          mud.scale.copy(s0);
          audio.squeak(1 + i * 0.1);
          c.fx.burst(at(worldPos(plate), worldPos(plate).y + 0.05), 0xffffff, 10);
          await c.wait(0.15);
          await hopToRack(c, i);
          audio.pop(1.3);
        },
      });
    }
    return out;
  },
};

function rackSpot(c: ActivityCtx, i: number) {
  const rack = c.part('rack');
  const r = worldPos(rack);
  return new THREE.Vector3(r.x, r.y + 0.11, r.z).addScaledVector(c.right, -0.09 + i * 0.09);
}

async function hopToRack(c: ActivityCtx, i: number) {
  const plate = c.part(`plate_${i}`);
  const r0 = plate.rotation.x;
  const to = rackSpot(c, i);
  c.scene.attach(plate);
  const from = worldPos(plate);
  await c.tween(0.5, (k) => {
    plate.position.lerpVectors(from, to, k);
    plate.position.y += Math.sin(Math.PI * k) * 0.18;
    plate.rotation.x = r0 + (Math.PI / 2) * 0.85 * k;
  });
}

function inRack(c: ActivityCtx, i: number) {
  const plate = c.part(`plate_${i}`);
  c.scene.attach(plate);
  plate.position.copy(rackSpot(c, i));
  plate.rotation.x += (Math.PI / 2) * 0.85;
}

// ------------------------------------------------------------------ feed
export const feed: Activity = {
  id: 'feed', side: 75, pitch: 58,  label: 'Feed Baxter', icon: '🦴', room: 'kitchen', view: 1.3,
  parts: () => [
    { name: 'bowl_food', at: [-0.2, 0, 0.7], make: () => group('bowl_food', cyl(0.11, 0.09, 0.06, 0xef5350), disc(0.085, 0x8d4b3a, 0.04)) },
    { name: 'bowl_water', at: [0.2, 0, 0.7], make: () => group('bowl_water', cyl(0.11, 0.09, 0.06, 0x42a5f5), disc(0.085, 0x2c6e9e, 0.04)) },
    { name: 'kibble', at: [-0.2, 0.045, 0.7], hidden: true, make: () => group('kibble', ...[0, 1, 2, 3, 4, 5, 6].map((k) => ball(0.025, 0xa0522d).translateX(Math.cos(k) * 0.045 * (k % 3)).translateZ(Math.sin(k) * 0.045 * (k % 3)))) },
    { name: 'water', at: [0.2, 0.05, 0.7], hidden: true, make: () => group('water', disc(0.09, 0x7fd3ff, 0.01)) },
    { name: 'bag', at: [-0.55, 0, 0.5], make: () => group('bag', box(0.2, 0.3, 0.11, 0x7e57c2), box(0.12, 0.08, 0.115, 0xffd54f).translateY(0.1)) },
    { name: 'jug', at: [0.55, 0, 0.5], make: () => group('jug', cyl(0.06, 0.07, 0.2, 0x81d4fa), box(0.02, 0.1, 0.05, 0x81d4fa).translateY(0.05).translateX(0.075)) },
  ],
  prepare(c, done) {
    if (done) c.part('water').visible = true;
  },
  steps(c) {
    const bag = c.part('bag'), jug = c.part('jug'), food = c.part('bowl_food'), drink = c.part('bowl_water');
    const kib = c.part('kibble'), water = c.part('water');
    const kibS = kib.scale.clone(), watS = water.scale.clone();
    const pour = async (thing: THREE.Object3D, over: THREE.Object3D, sound: () => void, grow: (k: number) => void, color: number) => {
      const home = worldPos(thing);
      const top = worldPos(over);
      await hop(c, thing, at(top, top.y + 0.22).addScaledVector(c.forward, -0.08), 0.2, 0.4);
      sound();
      const spill = () => c.fx.burst(at(top, top.y + 0.12), color, 4);
      spill();
      await Promise.all([tilt(c, thing, 1.1, 0.6, 'z'), c.tween(1.1, (k) => { grow(k); if (Math.random() < 0.3) spill(); })]);
      await hop(c, thing, home, 0.15, 0.4);
    };
    return [
      {
        gesture: { kind: 'tap' }, target: bag,
        react: () => pour(bag, food, () => audio.rattle(), (k) => { kib.visible = true; kib.scale.copy(kibS).multiplyScalar(Math.max(0.01, k * 0.6)); }, 0xb5763d),
      },
      {
        gesture: { kind: 'tap' }, target: bag,
        react: () => pour(bag, food, () => audio.rattle(), (k) => kib.scale.copy(kibS).multiplyScalar(0.6 + 0.4 * k), 0xb5763d),
      },
      {
        gesture: { kind: 'tap' }, target: jug,
        react: () => pour(jug, drink, () => audio.splash(0.2, 0.9), (k) => { water.visible = true; water.scale.copy(watS).multiplyScalar(Math.max(0.01, k)); }, 0x9be3ff),
      },
      {
        gesture: { kind: 'tap' }, target: food,
        async react() {
          audio.bark();
          void boing(c, food);
          await c.wait(0.3);
        },
      },
    ];
  },
  after(c) {
    // Baxter trots to his bowl and eats for a few seconds, then follows her again
    const b = c.baxter, kib = c.part('kibble');
    const bowl = worldPos(c.part('bowl_food'));
    const spot = c.world.nearestFree(bowl.x - c.forward.x * 0.35, bowl.z - c.forward.z * 0.35);
    b.follow = false;
    void b.actor.moveTo(spot.x, spot.z, 2.2, c.world).then(async () => {
      b.actor.yaw = Math.atan2(bowl.x - b.pos.x, bowl.z - b.pos.z);
      b.actor.play('sniff');
      const s0 = kib.scale.clone();
      await c.tween(3.5, (k) => {
        kib.scale.copy(s0).multiplyScalar(Math.max(0.001, 1 - k));
        if (Math.random() < 0.04) audio.rattle();
      });
      kib.visible = false;
      kib.scale.copy(s0);
      b.actor.play('idle');
      b.follow = true;
    });
  },
};
