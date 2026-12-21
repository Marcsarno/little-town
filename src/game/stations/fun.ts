// Living room, playroom and yard activities: decorate the tree, the toy piano, water the garden,
// the swing, fetch with Baxter.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save, writeSave, PLANTS } from '../../core/save';
import { starTexture } from '../fx';
import { ball, box, cone, cyl, empty, glow, group, mat, worldPos } from './kit';
import { at, boing, handPoint, hop, popIn } from './moves';
import { useHands } from './hands';
import type { Activity, ActivityCtx, Step, TouchApi } from './types';

// ------------------------------------------------------------------ tree
const BAUBLE_COLORS = [0xe53935, 0xfdd835, 0x1e88e5, 0x8e24aa, 0x43a047, 0xff7043];
const TREE_Z = 1.3;      // tree centre ahead of her (placeholder layout)
const SLOTS: [number, number][] = [[-0.32, 0.55], [0.3, 0.6], [-0.2, 0.95], [0.22, 1.0], [0, 1.3], [0.05, 0.75]];
const slotR = (y: number) => 0.72 * (1 - y / 2.0) + 0.04;

/** A big twinkling star that shows where the next bauble goes (drawn over the tree's own lights). */
function makeGlowDot() {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), color: 0xff5fa2, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  m.scale.setScalar(0.42);
  m.renderOrder = 6;
  return m;
}

export const tree: Activity = {
  id: 'tree', side: -20, pitch: 52, girlInFrame: false, label: 'Decorate the tree', icon: '🎄', room: 'living', view: 1.9,
  // the baubles lie in the box she taps: they are its contents, not in its way
  props: (c) => [0, 1, 2, 3, 4, 5].map((i) => c.part(`bauble_${i}`)),
  frame: (c) => [c.part('box'), ...[0, 1, 2, 3, 4, 5].map((i) => c.part(`slot_${i}`)), c.part('star'), handPoint(c, 1.0, 0.35)],
  parts: () => [
    { name: 'box', at: [0.6, 0, 0.35], make: () => group('box', box(0.32, 0.1, 0.22, 0xc62828), box(0.34, 0.012, 0.24, 0xffd54f).translateY(0.1)) },
    ...BAUBLE_COLORS.map((col, i) => ({
      name: `bauble_${i}`, at: [0.6 + ((i % 3) - 1) * 0.09, 0.1, 0.35 + (i < 3 ? -0.05 : 0.05)] as [number, number, number],
      make: () => group(`bauble_${i}`, ball(0.04, mat(col, { metalness: 0.3, roughness: 0.3 }))),
    })),
    ...SLOTS.map(([x, y], i) => ({ name: `slot_${i}`, at: [x, y, TREE_Z - slotR(y)] as [number, number, number], make: () => empty(`slot_${i}`) })),
    { name: 'star', at: [0, 1.98, TREE_Z], make: () => group('star', cone(0.09, 0.14, mat(0xffd54f, { emissive: 0x000000 })), cone(0.09, 0.14, mat(0xffd54f, { emissive: 0x000000 })).rotateZ(Math.PI).translateY(-0.12)) },
  ],
  prepare(c, done) {
    glow(c.part('star'), 0);
    if (!done) return;
    for (let i = 0; i < 6; i++) {
      const b = c.part(`bauble_${i}`);
      c.scene.attach(b);
      b.position.copy(worldPos(c.part(`slot_${i}`)).add(new THREE.Vector3(0, -0.04, 0)));
    }
    glow(c.part('star'), 1.6);
  },
  tally: (c) => ({ icon: '🎄', of: 7, done: () => treeHung.get(c) ?? 0 }),
  steps(c) {
    // tap the glowing spot on the tree: the next bauble jumps out of the box, up into her hand and onto that
    // spot (it was two taps a bauble, the box and then the spot: thirteen taps, and "tap the box" was not clear)
    treeHung.set(c, 0);
    const dot = makeGlowDot();
    dot.visible = false;
    c.scene.add(dot);
    c.cleanup(() => dot.removeFromParent());
    c.every(() => {
      const t = performance.now() / 1000;
      (dot.material as THREE.SpriteMaterial).opacity = 0.8 + Math.sin(t * 6) * 0.2;
      dot.scale.setScalar(0.42 * (1 + Math.sin(t * 4) * 0.18));
      dot.material.rotation = t * 0.8;
    });
    const box = c.part('box');
    const out: Step[] = [];
    for (let i = 0; i < 6; i++) {
      const b = c.part(`bauble_${i}`), slot = c.part(`slot_${i}`);
      out.push({
        gesture: { kind: 'tap' }, target: dot, caption: i === 0 ? 'Pick a ball!' : 'Hang it up!',
        begin() {
          dot.position.copy(worldPos(slot));
          dot.visible = true;
        },
        async react() {
          dot.visible = false;
          audio.pop(1 + i * 0.08);
          void boing(c, box, 0.3);
          // out of the box, a quick stop in her hand, then onto the spot
          const s0 = b.scale.clone();
          await Promise.all([hop(c, b, handPoint(c, 1.0, 0.35), 0.2, 0.25), c.tween(0.25, (k) => b.scale.copy(s0).multiplyScalar(1 + 0.4 * k))]);
          glow(b, 0.4);
          const s1 = b.scale.clone();
          await Promise.all([hop(c, b, worldPos(slot).add(new THREE.Vector3(0, -0.04, 0)), 0.15, 0.35), c.tween(0.35, (k) => b.scale.copy(s1).multiplyScalar(1 / 1.4 + (1 - 1 / 1.4) * (1 - k)))]);
          b.scale.copy(s0);
          glow(b, 0);
          audio.ding(0.9 + i * 0.05);
          c.fx.burst(worldPos(slot), BAUBLE_COLORS[i], 8);
          treeHung.set(c, i + 1);
        },
      });
    }
    const star = c.part('star');
    out.push({
      gesture: { kind: 'tap' }, target: star, caption: 'Light the star!',
      async react() {
        audio.sparkle(0.12);
        treeHung.set(c, 7);
        await c.tween(0.8, (k) => glow(star, k * 1.6));
        c.fx.burst(worldPos(star), 0xfff176, 30);
      },
    });
    return out;
  },
};

/** Baubles hung (and the star) so far this run (the count). */
const treeHung = new WeakMap<ActivityCtx, number>();

// ------------------------------------------------------------------ piano
const TUNE = [0, 2, 4, 2, 0];   // C E G E C
const KEY_W = 0.05;

export const piano: Activity = {
  // looking along the keyboard from her right, so the keys run straight down the tall screen, a
  // finger wide each; she stands back a little, out of the picture
  id: 'piano', side: 90, pitch: 70, label: 'Play the piano', icon: '🎹', room: 'playroom', view: 0.9, freePlay: true,
  girlInFrame: false, margin: 6,
  stand: (c) => ({ at: c.local(0, 0, -0.45), face: c.local(0, 0, 1) }),
  frame: (c) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => c.part(`key_${i}`)),
  props: (c) => [c.house.getObjectByName('toy_piano')].filter((o): o is THREE.Object3D => !!o),
  tally: (c) => ({ icon: '🎵', of: TUNE.length, done: () => pianoNotes.get(c) ?? 0 }),
  parts: () => [
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
      name: `key_${i}`, at: [(i - 3.5) * KEY_W, 0.43, 0.62] as [number, number, number],
      // pivot at the back edge: the key reaches toward her
      make: () => group(`key_${i}`, box(KEY_W - 0.006, 0.025, 0.12, mat([0xff8a80, 0xffcc80, 0xfff59d, 0xc5e1a5, 0x80deea, 0x90caf9, 0xce93d8, 0xf48fb1][i], { emissive: 0x000000 })).translateZ(-0.06)),
    })),
  ],
  steps(c) {
    const keys = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => c.part(`key_${i}`));
    const r0 = keys.map((k) => k.rotation.x);
    let lit = -1;
    c.every(() => {
      keys.forEach((k, i) => glow(k, i === lit ? 0.5 + 0.4 * Math.sin(performance.now() / 150) : 0));
    });
    const press = (i: number) => {
      audio.note(i);
      const k = keys[i];
      void c.tween(0.25, (t) => (k.rotation.x = r0[i] - 0.14 * Math.sin(Math.PI * t)));
      c.fx.burst(worldPos(k).add(new THREE.Vector3(0, 0.06, 0)), [0xff8a80, 0xffcc80, 0xfff59d, 0xc5e1a5, 0x80deea, 0x90caf9, 0xce93d8, 0xf48fb1][i], 4);
    };
    const nearest = (x: number, y: number, api: TouchApi) => {
      let best = -1, bd = Infinity;
      keys.forEach((k, i) => {
        if (api.hit(k, x, y, 18) === null) return;
        const b = api.box(k);
        const d = Math.hypot(x - (b.x + b.w / 2), y - (b.y + b.h / 2));
        if (d < bd) { bd = d; best = i; }
      });
      return best;
    };
    pianoNotes.set(c, 0);
    return TUNE.map((n, j): Step => ({
      gesture: { kind: 'tap' }, target: keys[n], caption: 'Play the key!',
      begin() { lit = n; },
      touch(x, y, api) {
        // the glowing key wins inside its own touch box; elsewhere the nearest key plays
        const i = api.hit(keys[n], x, y, 0) !== null ? n : nearest(x, y, api);
        if (i < 0) return false;
        press(i);
        if (i === n) {
          lit = -1;
          pianoNotes.set(c, j + 1);
          api.done();
        }
        return true;
      },
      async react() {
        lit = -1;
        await c.wait(0.15);
      },
    })).concat([{
      // free play until "back": every key plays
      gesture: { kind: 'tap' }, target: null,
      touch(x, y, api) {
        const i = nearest(x, y, api);
        if (i >= 0) press(i);
        return i >= 0;
      },
    }]);
  },
};

/** Notes of the tune played so far (the count). */
const pianoNotes = new WeakMap<ActivityCtx, number>();

// ------------------------------------------------------------------ water
const STAGE_COLORS = [0x8bc34a, 0x66bb6a, 0x43a047];
const plantStage = (i: number, s: number) => {
  if (s === 0) return group(`plant_${i}_s0`, cone(0.03, 0.08, STAGE_COLORS[0]));
  if (s === 1) return group(`plant_${i}_s1`, cyl(0.01, 0.01, 0.16, 0x558b2f), ball(0.04, STAGE_COLORS[1]).translateY(0.14), ball(0.035, STAGE_COLORS[1]).translateY(0.1).translateX(0.04));
  return group(`plant_${i}_s2`, cyl(0.012, 0.012, 0.26, 0x558b2f), ball(0.05, STAGE_COLORS[2]).translateY(0.16), ball(0.06, [0xff5252, 0xffd740, 0xe040fb, 0xff6e40][i]).translateY(0.26));
};

export const water: Activity = {
  // from across the bed, low enough for her face: she walks along it with the can in her hands and the picture goes with her
  id: 'water', side: 180, pitch: 44, fov: 38, girlInFrame: false, label: 'Water the plants', icon: '🌱', room: 'yard', view: 1.4,
  frame: (c) => [c.part('can'), ...[0, 1, 2, 3].map((i) => c.part(`plant_${i}`)), c.local(0, 1.2, 0)],
  stand: (c) => ({ at: c.local(0, 0, 0.12), face: c.local(0, 0, 2) }),
  // the can she waters with hovers over each plant: her tool, not in its way
  props: (c) => [c.part('can')],
  tally: (c) => ({ icon: '🌱', of: PLANTS, done: () => watered.get(c) ?? 0 }),
  parts: () => [
    { name: 'can', at: [-0.4, 0, 0.25], make: () => group('can', cyl(0.07, 0.08, 0.16, 0x4fc3f7), box(0.02, 0.02, 0.14, 0x4fc3f7).translateY(0.1).translateZ(0.1).rotateX(-0.6)) },
    { name: 'tap', at: [-0.6, 0, 0.6], make: () => group('tap', box(0.06, 0.45, 0.06, 0x8d6e63), box(0.05, 0.04, 0.08, 0xb0bec5).translateY(0.4).translateZ(0.05)) },
    ...[0, 1, 2, 3].map((i) => ({ name: `plant_${i}`, at: [(i - 1.5) * 0.25, 0.02, 0.75] as [number, number, number], make: () => group(`plant_${i}`, cyl(0.07, 0.06, 0.02, 0x6d4c41)) })),
    ...[0, 1, 2, 3].flatMap((i) => [0, 1, 2].map((s) => ({
      name: `plant_${i}_s${s}`, parent: `plant_${i}`, at: [0, 0.02, 0] as [number, number, number], hidden: s > 0, make: () => plantStage(i, s),
    }))),
  ],
  prepare(c) {
    for (let i = 0; i < PLANTS; i++) showStage(c, i, save.plants[i] ?? 0);
  },
  steps(c) {
    const can = c.part('can'), tap = c.part('tap');
    const canHome = worldPos(can);
    const canQ = can.quaternion.clone();
    const heldQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2).multiply(canQ);   // the spout toward the bed
    const h = useHands(c);
    // the can by its handle: both mittens on it, and she keeps her eyes on the plant
    const carry = () => {
      h.on('R', () => worldPos(can).add(new THREE.Vector3(0, 0.2, 0)).addScaledVector(c.right, 0.05));
      h.on('L', () => worldPos(can).add(new THREE.Vector3(0, 0.12, 0)).addScaledVector(c.right, -0.08));
    };
    const her = c.player.actor;
    const beside = (p: THREE.Vector3) => { const q = c.local(0, 0, 0); return p.clone().addScaledVector(c.forward, -p.clone().sub(q).dot(c.forward) + 0.12).setY(0); };
    /** Drops falling from the rose onto the plant while she pours. */
    const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 8, 6), new THREE.MeshStandardMaterial({ color: 0x7fd0ff, roughness: 0.2 }), 18);
    drops.frustumCulled = false;
    drops.visible = false;
    c.scene.add(drops);
    c.cleanup(() => { drops.removeFromParent(); drops.geometry.dispose(); (drops.material as THREE.Material).dispose(); can.quaternion.copy(canQ); });
    let rain = 0, dt0 = 0;
    const m4 = new THREE.Matrix4();
    let on = new THREE.Vector3();
    c.every((dt) => {
      dt0 += dt; rain -= dt;
      drops.visible = rain > 0;
      if (!drops.visible) return;
      for (let k = 0; k < 18; k++) {
        const f = (dt0 * 2.2 + k / 18) % 1, a = k * 2.4, sp = 0.02 + 0.05 * f;
        drops.setMatrixAt(k, m4.makeTranslation(on.x + Math.cos(a) * sp, on.y + 0.3 - 0.28 * f * f - 0.02, on.z + Math.sin(a) * sp));
      }
      drops.instanceMatrix.needsUpdate = true;
    });
    // tap the can: it hops to the garden tap, fills up and comes back
    watered.set(c, 0);
    const out: Step[] = [{
      gesture: { kind: 'tap' }, target: can, caption: 'Fill the can!',
      async react() {
        const t = worldPos(tap);
        h.look(worldPos(can));
        await hop(c, can, at(t, 0).addScaledVector(c.right, 0.12).addScaledVector(c.forward, -0.1), 0.2, 0.4);
        audio.splash(0.18, 1.0);
        await c.tween(0.9, () => { if (Math.random() < 0.4) c.fx.burst(at(t, 0.35), 0x8fd8ff, 2); });
        await hop(c, can, c.local(0.05, 0.62, 0.4), 0.2, 0.45);
        can.quaternion.copy(heldQ);
        carry();
        void boing(c, can);
      },
    }];
    for (let i = 0; i < PLANTS; i++) {
      const plant = c.part(`plant_${i}`);
      let p = new THREE.Vector3();
      out.push({
        gesture: { kind: 'hold', seconds: 1.1 }, target: plant, caption: 'Hold to water!',
        begin() {
          p = worldPos(plant);
          on = p.clone();
          // a few steps along the bed, the can over the plant
          const to = beside(p), from = her.object.position.clone();
          c.reframe({ side: 180, pitch: 42, frame: [p.clone().addScaledVector(c.right, 0.42), p.clone().addScaledVector(c.right, -0.42), p.clone().addScaledVector(c.forward, 0.22), to.clone().setY(1.22)] });
          h.look(p);
          h.lean(0.16);
          const far = from.distanceTo(to);
          if (far > 0.05) her.play('walk');
          void c.tween(Math.max(0.2, far / 1.1), (k) => { her.object.position.lerpVectors(from, to, k); }).then(() => her.play('idle'));
          void hop(c, can, at(p, p.y + 0.36).addScaledVector(c.forward, -0.2), 0.05, Math.max(0.35, far / 1.1));
        },
        progress(k) {
          rain = 0.15;
          can.quaternion.copy(heldQ).premultiply(new THREE.Quaternion().setFromAxisAngle(c.right, -Math.min(1, k * 5) * 0.55));
          plant.scale.setScalar(1 + 0.35 * k);   // it perks up as it drinks
          if (Math.random() < 0.08) audio.splash(0.06, 0.3);
        },
        async react() {
          can.quaternion.copy(heldQ);
          void boing(c, plant, 0.4);
          watered.set(c, i + 1);
          audio.ding(1 + i * 0.06);
          c.fx.burst(at(p, p.y + 0.1), 0xa5d6a7, 6);
          await c.wait(0.1);
        },
      });
    }
    out[out.length - 1].react = async () => {
      can.quaternion.copy(canQ);
      watered.set(c, PLANTS);
      audio.ding(1.2);
      h.free();
      await hop(c, can, canHome, 0.2, 0.4);
      c.reframe({ side: 180, pitch: 44, frame: [...[0, 1, 2, 3].map((k) => c.part(`plant_${k}`)), c.player.pos.clone().setY(1.2)] });
      // the garden grows a stage per day it is watered (only once a day counts)
      if (save.wateredDay !== save.day) {
        save.wateredDay = save.day;
        for (let i = 0; i < PLANTS; i++) {
          const s = Math.min(2, (save.plants[i] ?? 0) + 1);
          if (s !== save.plants[i]) {
            save.plants[i] = s;
            showStage(c, i, s);
            void popIn(c, c.part(`plant_${i}_s${s}`), 0.5);
            c.fx.burst(worldPos(c.part(`plant_${i}`)).add(new THREE.Vector3(0, 0.15, 0)), 0xc5e1a5, 12);
          }
        }
        writeSave();
        audio.sparkle(0.1);
      }
      await c.wait(0.6);
    };
    return out;
  },
};

/** Plants watered so far this run (the count). */
const watered = new WeakMap<ActivityCtx, number>();

function showStage(c: ActivityCtx, i: number, s: number) {
  for (let k = 0; k < 3; k++) c.part(`plant_${i}_s${k}`).visible = k === s;
}

// ------------------------------------------------------------------ swing
const PIVOT_H = 2.3;
const ROPE = 1.85;

export const swing: Activity = {
  id: 'swing', side: 25, pitch: 38, label: 'Ride the swing', icon: '🌳', room: 'yard', view: 2.6,
  frame: (c) => [c.part('seat'), c.local(0, 1.25, 0), c.local(0, 0, 0)],
  tally: (c) => ({ icon: '💨', of: 6, done: () => swingPushes.get(c) ?? 0 }),
  parts: () => [
    {
      name: 'tree', at: [0, 0, 0.6],
      make: () => group('tree', box(0.08, PIVOT_H + 0.1, 0.08, 0x8d6e63).translateX(-0.55), box(0.08, PIVOT_H + 0.1, 0.08, 0x8d6e63).translateX(0.55), box(1.2, 0.08, 0.08, 0x8d6e63).translateY(PIVOT_H)),
    },
    {
      name: 'seat', at: [0, PIVOT_H, 0.6],
      make: () => {
        const sit = empty('sit_ph');
        sit.position.set(0, -ROPE + 0.05, 0);
        return group('seat', box(0.45, 0.04, 0.2, 0xff7043).translateY(-ROPE), cyl(0.008, 0.008, ROPE, 0xd7ccc8).translateY(-ROPE).translateX(-0.2), cyl(0.008, 0.008, ROPE, 0xd7ccc8).translateY(-ROPE).translateX(0.2), sit);
      },
    },
  ],
  steps(c) {
    const seat = c.part('seat');
    const sitMark = c.house.getObjectByName('st_swing_sit') ?? seat.getObjectByName('sit_ph');
    const sitPoint = () => {
      if (sitMark) return worldPos(sitMark);
      const b = new THREE.Box3().setFromObject(seat);
      return new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y + 0.05, (b.min.z + b.max.z) / 2);
    };
    const r0 = seat.rotation.x;
    const actor = c.player.actor;
    const faceYaw = Math.atan2(-c.forward.x, -c.forward.z);
    let amp = 0, phase = 0, pushes = 0, lastPush = -9, t = 0, seated = false, topSide = 0;
    const W = Math.sqrt(9.8 / ROPE);
    (c as unknown as { swingStop?: () => void }).swingStop = () => {
      seated = false;
      amp = 0;
      seat.rotation.x = r0;
      actor.object.rotation.x = 0;
      actor.object.rotation.order = 'XYZ';
      actor.play('idle');
    };
    c.every((dt) => {
      t += dt;
      phase += dt * W;
      const a = amp * Math.sin(phase);
      seat.rotation.x = r0 + a;
      if (seated) {
        const p = sitPoint();
        actor.object.position.set(p.x, p.y - (actor.sidecar.seat_height ?? 0.42), p.z);
        actor.object.rotation.order = 'YXZ';
        actor.yaw = faceYaw;
        actor.object.rotation.x = a;
        c.look(p.clone().setY(p.y + 0.2));
      }
      const side = Math.sign(Math.cos(phase));
      if (amp > 0.45 && side !== topSide && Math.abs(Math.sin(phase)) > 0.95) {
        topSide = side;
        audio.whee();
        c.fx.burst(sitPoint().add(new THREE.Vector3(0, 0.5, 0)), 0xfff59d, 10);
      }
    });
    swingPushes.set(c, 0);
    const push: Step = {
      // a tap anywhere pushes; the ring and the hand show it on her, on the seat
      gesture: { kind: 'tap' }, target: null, caption: 'Push!',
      aim: (api) => api.screen(sitPoint().add(new THREE.Vector3(0, 0.35, 0))),
      touch(_x, _y, api) {
        if (t - lastPush < 0.45) return true;   // too quick: just keep swinging
        api.done();
        return true;
      },
      async react() {
        lastPush = t;
        pushes++;
        swingPushes.set(c, pushes);
        amp = Math.min(0.75, amp + 0.13);
        audio.whoosh(0.7 + pushes * 0.08);
        await c.wait(0.1);
      },
    };
    return [
      {
        gesture: { kind: 'tap' }, target: seat, caption: 'Hop on!',
        // the ring on the seat board itself (the seat part also holds the long ropes)
        aim: (api) => api.screen(sitPoint()),
        async react() {
          // climb on: turn round, sit, and the seat carries her
          const from = actor.object.position.clone();
          const to = sitPoint();
          await c.tween(0.45, (k) => {
            actor.object.position.lerpVectors(from, new THREE.Vector3(to.x, to.y - 0.42, to.z), k);
            actor.object.position.y += Math.sin(Math.PI * k) * 0.2;
          });
          actor.yaw = faceYaw;
          actor.play('sit');
          seated = true;
          audio.pop(1);
        },
      },
      ...[0, 1, 2, 3, 4, 5].map(() => ({ ...push })),
      // a little glide at full height before the cheer
      { gesture: { kind: 'tap' }, target: null, auto: 2.4, touch: () => true },
    ];
  },
  async finish(c) {
    // slow down, then hop off back to the spot in front of the swing
    const seat = c.part('seat');
    await c.wait(0.8);
    swingStop(c);
    const actor = c.player.actor;
    const from = actor.object.position.clone();
    const to = c.local(0, 0, 0);
    await c.tween(0.45, (k) => {
      actor.object.position.lerpVectors(from, to, k);
      actor.object.position.y = from.y * (1 - k) + Math.sin(Math.PI * k) * 0.2;
    });
    void seat;
  },
};

/** Pushes so far this run (the count). */
const swingPushes = new WeakMap<ActivityCtx, number>();

/** Ask the running swing to ease to a stop and let her go (see the every() loop above). */
function swingStop(c: ActivityCtx) {
  (c as unknown as { swingStop?: () => void }).swingStop?.();
}

// ------------------------------------------------------------------ fetch
/** Balls brought back so far this run (the count). */
const fetched = new WeakMap<ActivityCtx, number>();

/** Where the ball waits: in front of her and to her right, so her head never hides it. */
const ballSpot = (c: ActivityCtx) => c.local(0.42, 0.06, 0.42);

export const fetch: Activity = {
  // from behind her, so a swipe up throws the ball away into the garden
  id: 'fetch', dog: true, side: 0, pitch: 56, label: 'Play fetch', icon: '🎾', room: 'yard', view: 3.6,
  // the ball, and the lawn ahead where it lands
  frame: (c) => [c.part('ball'), c.local(-0.9, 0, 2.6), c.local(0.9, 0, 2.6)],
  parts: () => [{ name: 'ball', at: [0.25, 0, 0.35], make: () => group('ball', ball(0.06, 0xd4e157)) }],
  tally: (c) => ({ icon: '🎾', of: 3, done: () => fetched.get(c) ?? 0 }),
  prepare(c) {
    const b = c.part('ball');
    c.scene.attach(b);
    const box = new THREE.Box3().setFromObject(b);
    b.position.copy(ballSpot(c)).setY(b.position.y - box.min.y);
    // he is still on his way (or stuck behind a door): he arrives at once, beside her, so the first throw has a
    // dog to chase and the camera never follows him into the house
    const at = c.local(-0.55, 0, 0.45);
    if (c.baxter.pos.distanceTo(at) > 2.5) c.baxter.place(at.x, at.z, Math.atan2(c.forward.x, c.forward.z));
  },
  steps(c) {
    const b = c.part('ball');
    const dog = c.baxter;
    const mouth = dog.actor.object.getObjectByName('socket_mouth');
    let side = 0;
    const throwOnce = async (n: number) => {
      const from = worldPos(b);
      const p = c.player.pos;
      const far = 2.6 + n * 0.3;
      const want = new THREE.Vector3(p.x + c.forward.x * far + c.right.x * side * 0.8, 0, p.z + c.forward.z * far + c.right.z * side * 0.8);
      const land = c.world.nearestFree(want.x, want.z);
      const to = new THREE.Vector3(land.x, 0.06, land.z);
      void c.player.actor.playOnce('wave');
      audio.whoosh(1.2);
      c.scene.attach(b);
      dog.follow = false;
      const chase = dog.actor.moveTo(land.x, land.z, 4.0, c.world);   // quick: the wait between throws stays short
      const pt = new THREE.Vector3();
      await c.tween(1.0, (k) => {
        pt.lerpVectors(from, to, k);
        pt.y = from.y + (to.y - from.y) * k + Math.sin(Math.PI * k) * 1.1;
        b.position.copy(pt);
        c.look(pt.clone().lerp(c.player.pos.clone().setY(0.4), 0.45));
      });
      audio.pop(0.6);
      await c.tween(0.3, (k) => (b.position.y = 0.06 + Math.sin(Math.PI * k) * 0.12));
      await chase;
      if (!c.live) return;
      // pick it up
      // a quick sniff (the whole clip is about 2 s, a long wait between throws)
      await Promise.race([dog.actor.playOnce('sniff').then(() => undefined), c.wait(0.8)]);
      if (mouth) {
        mouth.attach(b);
        b.position.set(0, 0, 0);
      } else {
        dog.actor.object.attach(b);
        b.position.set(0, 0.28, 0.22);
      }
      audio.bark();
      const back = c.world.nearestFree(p.x + c.forward.x * 0.7, p.z + c.forward.z * 0.7);
      let watching = true;   // the camera follows him back, then lets go (it kept following him before)
      c.every(() => { if (watching) c.look(dog.pos.clone().setY(0.3).lerp(c.player.pos.clone().setY(0.4), 0.5)); });
      await dog.actor.moveTo(back.x, back.z, 3.8, c.world);
      dog.actor.yaw = Math.atan2(p.x - dog.pos.x, p.z - dog.pos.z);
      // drop it at her feet
      c.scene.attach(b);
      b.quaternion.identity();   // upright again: the ball's origin is its bottom, so a turned ball would sink into the lawn
      await hop(c, b, ballSpot(c), 0.15, 0.35);
      void dog.actor.playOnce('jump');
      watching = false;
      c.look(null);
    };
    fetched.set(c, 0);
    return [0, 1, 2].map((n): Step => ({
      gesture: { kind: 'swipe', dir: 'up' }, target: b, caption: 'Throw the ball!',
      swiped(dx) { side = Math.max(-1, Math.min(1, dx * 2)); },
      react: () => throwOnce(n).then(() => void fetched.set(c, n + 1)),
    }));
  },
};

