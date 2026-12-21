// Quest-only stations of quests 11 to 20 (StationSystem.addQuest; docs/QUESTS.md "The next ten quests"): each is
// offered only while its quest step is on, with the feel of the house's own stations (a ring and the hand on the
// thing to touch, the one big button does the step, nothing can go wrong).
//   towel   (bathrun) Baxter sits on the bathroom floor: grab the towel, rub him dry, whip it off: a puffball.
//   batter  (pancake) the kitchen counter: tap the flour in, stir the batter round.
//   griddle (pancake) the stove: three flips (swipe up), each higher; Djadju counts.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { box, cyl, disc, group, setWorldPos, worldPos } from '../stations/kit';
import { boing, gripInHand, hop, letGo, popIn, popOut } from '../stations/moves';
import { addPackClips, packEvent, packInfo } from '../clip-pack';
import { onStool, useHands } from '../stations/hands';
import { keepSolid, LIFT } from '../stations/kitchen';
import type { Activity, ActivityCtx, StationEntry, StationId } from '../stations/types';
import type { Actor } from '../actor';

/** What the quest gives a station: its props (quest_props_2), and what happens in the house when a step lands. */
export interface StationHooks {
  prop(name: string): THREE.Object3D;
  /** Baxter's puff after the towel (0..1). */
  puff(k: number): void;
  /** Something for the quest to show or say (a count, a joke). */
  event(name: string, n?: number): void;
  /** The third flip: the quest's pancake takes off from `from` (the station's own hides). */
  launch?(from: THREE.Vector3): void;
}

const sid = (s: string) => s as StationId;

/** A clip's `hold` (the sidecar): the way out of the hand, the way the thing looks, how far out its working end is. */
export interface HoldInfo { axis: [number, number, number]; face?: [number, number, number]; reach?: number }
export const holdOf = (clip: string) => ((packInfo(clip) as unknown as { hold?: HoldInfo } | undefined)?.hold ?? null);

/**
 * A thing into a hand the way a clip's `hold` says: the thing's own `along` (its local direction from the grip to its
 * working end) on the hold's axis, its `look` on the hold's face, and its local point `end` (the working end: the
 * pan's middle, the spoon's bowl) `reach` m out from the socket along the axis. Its world size is kept.
 */
export function inHand(a: Actor, o: THREE.Object3D, side: 'R' | 'L', hold: HoldInfo, along: THREE.Vector3, look: THREE.Vector3, end: THREE.Vector3) {
  const sock = a.model.getObjectByName(`socket_hand_${side}`);
  if (!sock) return false;
  const size = o.getWorldScale(new THREE.Vector3()).x;
  sock.updateWorldMatrix(true, false);
  const ss = sock.getWorldScale(new THREE.Vector3()).x || 1;
  sock.add(o);
  o.scale.setScalar(size / ss);
  const A = new THREE.Vector3(...hold.axis).normalize();
  const F = (hold.face ? new THREE.Vector3(...hold.face) : new THREE.Vector3(0, 1, 0)).addScaledVector(A, 0);
  F.addScaledVector(A, -F.dot(A)).normalize();
  const u = along.clone().normalize(), f = look.clone().addScaledVector(u, -look.dot(u)).normalize();
  const from = new THREE.Matrix4().makeBasis(u, f, new THREE.Vector3().crossVectors(u, f));
  const to = new THREE.Matrix4().makeBasis(A, F, new THREE.Vector3().crossVectors(A, F));
  o.quaternion.setFromRotationMatrix(to.multiply(from.transpose()));
  const e = end.clone().multiplyScalar(size / ss).applyQuaternion(o.quaternion);
  o.position.copy(A.multiplyScalar((hold.reach ?? 0) / ss)).sub(e);
  o.visible = true;
  return true;
}

/** A thing's box in its own frame (no turn, no scale): for the ends to hold it by. */
export function ownBox(o: THREE.Object3D) {
  const q = o.quaternion.clone(), p = o.position.clone(), sc = o.scale.clone(), parent = o.parent;
  o.removeFromParent();
  o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
  o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o);
  if (parent) parent.add(o);
  o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc);
  return b;
}

// ------------------------------------------------------------------ towel (bathrun)
/** Where she kneels to dry him: the open bathroom floor, facing west (Baxter sits 0.42 m in front of her). */
export const TOWEL_ENTRY: StationEntry = { id: 'towel', room: 'bathroom', pos: [-5.75, 3.7], yaw: -Math.PI / 2, focus: [-6.17, 0.3, 3.7], radius: 0.9 };
const DOG_AHEAD = 0.44;
const DRAPE = new THREE.Vector3(0.75, 0.5, 1);

/** The open towel folded over a back: two halves from one top edge (its local X along the spine), tipped out. */
function drapeOf(h: StationHooks) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const half = h.prop('towel_open');
    half.rotation.x = s * 0.55;
    g.add(half);
  }
  return g;
}

function dogInFront(c: ActivityCtx) {
  const b = c.baxter;
  b.follow = false;
  const p = c.local(0, 0, DOG_AHEAD);
  b.pos.set(p.x, 0, p.z);
  b.actor.stop();
  b.actor.yaw = Math.atan2(-c.forward.x, -c.forward.z);   // facing her
  b.actor.rest = 'sit';
  b.actor.play('sit');
}

export function towelStation(h: StationHooks): Activity {
  return {
    id: sid('towel'), dog: true, side: 150, pitch: 38, fov: 50, label: 'Dry Baxter', icon: '🧺', room: 'bathroom', view: 1.2,
    cut: true,
    settle: (c) => dogInFront(c),
    frame: (c) => [c.part('towel'), c.local(0, 0.55, DOG_AHEAD), c.local(0.3, 0.05, DOG_AHEAD), c.local(-0.3, 0.05, DOG_AHEAD), c.local(0, 1.25, 0), c.local(0, 0.1, -0.1)],
    props: (c) => [c.baxter.actor.object, c.part('drape')],
    parts: () => [
      { name: 'towel', at: [0.38, 0, 0.18], rotY: 0.3, code: true, make: () => h.prop('towel') },
      { name: 'drape', at: [0, 0.5, DOG_AHEAD], hidden: true, code: true, make: () => drapeOf(h) },
      { name: 'cap', at: [0, 0.5, DOG_AHEAD], hidden: true, code: true, make: () => h.prop('shower_cap') },
    ],
    steps(c) {
      const towel = c.part('towel'), drape = c.part('drape'), cap = c.part('cap');
      const dog = c.baxter.actor, her = c.player.actor;
      let kneel = false;
      const ready = addPackClips(her, ['kneel_pet']).then((n) => { kneel = n.includes('kneel_pet'); }).catch(() => {});
      // the towel over his back: folded along his spine, a half hanging down each side (shorter: he is small)
      const back = () => dog.object.position.clone().setY(0.4);
      const placeDrape = (wig = 0) => {
        drape.position.copy(back());
        drape.rotation.set(0, Math.atan2(-c.forward.x, -c.forward.z) + Math.PI / 2, wig);
        drape.scale.copy(DRAPE);
      };
      c.cleanup(() => { drape.visible = false; cap.visible = false; towel.visible = true; });
      return [
        {
          gesture: { kind: 'tap' }, target: towel, caption: 'Grab the towel!', icon: '🧺',
          async react() {
            audio.pop(1.3);
            await hop(c, towel, back(), 0.3, 0.45);
            towel.visible = false;
            c.scene.attach(drape);
            placeDrape();
            await popIn(c, drape, 0.25, DRAPE.clone());
            await ready;
            if (kneel) her.play('kneel_pet');
          },
        },
        {
          gesture: { kind: 'rub', amount: 520 }, target: dog.object, caption: 'Dry Baxter!', icon: '🧽',
          progress(k) {
            if (kneel && her.current !== 'kneel_pet') her.play('kneel_pet');
            placeDrape(Math.sin(c.player.actor.object.position.x * 0 + performance.now() / 70) * 0.12);
            if (Math.random() < 0.3) audio.scrub();
            if (Math.random() < 0.2) c.fx.burst(back().setY(0.45), 0xffffff, 2);
            h.puff(k * 0.6);
          },
          async react() {
            placeDrape();
            audio.bubbles(4);
          },
        },
        {
          // ta-da: the towel whips off and he is one big round puffball (in a shower cap)
          gesture: { kind: 'tap' }, target: drape, caption: 'Show him!', icon: '✨',
          async react() {
            const from = worldPos(drape);
            await c.tween(0.35, (k) => { drape.position.set(from.x, from.y + k * 0.8, from.z); drape.rotation.z = k * 2; });
            await popOut(c, drape, 0.2);
            h.puff(1);
            audio.boing(0.9);
            c.fx.burst(back().setY(0.5), 0xffffff, 18);
            // the shower cap on his head
            const head = dog.model.getObjectByName('socket_head');
            if (head) {
              const p = head.getWorldPosition(new THREE.Vector3());
              cap.position.set(p.x, p.y + 0.02, p.z);
              cap.rotation.set(0, dog.yaw, 0);
              cap.scale.setScalar(0.9);
              cap.visible = true;
              head.attach(cap);
            }
            void boing(c, dog.object, 0.5);
            audio.bark();
            her.play('idle');
            void her.playOnce('cheer');
            await c.wait(0.6);
          },
        },
      ];
    },
    after(c) {
      // the cap stays on him (home2 takes it back at the end of the quest)
      const cap = c.part('cap');
      if (cap.visible) h.event('cap');
      c.baxter.actor.rest = 'idle';
      c.baxter.actor.play('idle');
    },
  };
}

// ------------------------------------------------------------------ batter (pancake)
/** The kitchen counter left of the stove (the cook station's bowl), she faces north. */
export const BATTER_ENTRY: StationEntry = { id: 'batter', room: 'kitchen', pos: [5.95, -4.75], yaw: Math.PI, focus: [5.95, 0.85, -5.5], radius: 0.9 };

export function batterStation(h: StationHooks): Activity {
  return {
    // from the window's side (Dec 21): her face, both mittens and the inside of the bowl; from behind her back she hid it all
    id: sid('batter'), side: 180, pitch: 47, fov: 38, label: 'Mix the batter', icon: '🥣', room: 'kitchen', view: 0.8,
    girlInFrame: false,
    cut: true,
    settle: (c) => onStool(c, LIFT),
    stand: (c) => ({ at: c.local(0, 0, 0.28), face: c.local(0, 0, 2) }),
    frame: (c) => [c.local(-0.36, 0.8, 0.62), c.local(0.36, 0.8, 0.62), c.local(0, 1.42, 0.28), c.local(0, 0.79, 0.86)],
    parts: () => [
      { name: 'bowl', at: [0, 0.79, 0.68], code: true, make: () => group('bowl', cyl(0.17, 0.11, 0.12, 0x7fc8d8), disc(0.155, 0xfffaf0, 0.122)) },
      { name: 'flour', at: [-0.3, 0.79, 0.68], code: true, make: () => group('flour', box(0.12, 0.19, 0.08, 0xf5ecd8), box(0.124, 0.06, 0.084, 0x6fb3e0).translateY(0.07)) },
      { name: 'egg', at: [0.28, 0.79, 0.7], code: true, make: () => group('egg', new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12).scale(1, 1.3, 1).translate(0, 0.046, 0), new THREE.MeshStandardMaterial({ color: 0xf3c9a0, roughness: 0.6 }))) },
      { name: 'batter', at: [0, 0.79, 0.68], hidden: true, code: true, make: () => {
        // a ribbon of paler batter in it, so the stirring can be seen going round
        const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.009, 6, 28, 4.6).rotateX(-Math.PI / 2).translate(0, 0.127, 0), new THREE.MeshStandardMaterial({ color: 0xfff3cf, roughness: 0.6 }));
        return group('batter', disc(0.147, 0xf9d98c, 0.125), swirl);
      } },
      { name: 'spoon', at: [0.32, 0.8, 0.86], code: true, make: () => group('spoon', new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8).scale(1, 0.5, 1.3).translate(0, 0.012, 0), new THREE.MeshStandardMaterial({ color: 0xc98a4b, roughness: 0.7 })), cyl(0.008, 0.008, 0.24, 0xc98a4b).translateY(0.02)) },
    ],
    steps(c) {
      const bowl = c.part('bowl'), flour = c.part('flour'), egg = c.part('egg'), batter = c.part('batter'), spoon = c.part('spoon');
      keepSolid(c, 'counter_left', 'sink', 'stove');
      const hands = useHands(c);
      const mid = worldPos(bowl), over = (y: number, s = 0) => mid.clone().addScaledVector(c.right, s).setY(mid.y + y);
      const rim = () => hands.on('L', () => over(0.12, -0.17));
      hands.look(mid);
      hands.lean(0.08);
      // white flour heaped in the bowl
      const heap = group('heap', new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 })));
      const yolk = group('yolk', new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 8).scale(1, 0.55, 1), new THREE.MeshStandardMaterial({ color: 0xffb01f, roughness: 0.35 })));
      for (const o of [heap, yolk]) { o.visible = false; c.scene.add(o); c.cleanup(() => o.removeFromParent()); }
      setWorldPos(heap, over(0.12));
      // the breakfast bowl stands on the same bit of counter: put away meanwhile
      for (const n of ['bowl', 'ladle']) {
        const o = c.house.getObjectByName(`st_cook_${n}`);
        if (o?.visible) { o.visible = false; c.cleanup(() => { o.visible = true; }); }
      }
      let turn = 0;
      return [
        {
          gesture: { kind: 'tap' }, target: flour, caption: 'Add flour!', icon: '🌾',
          async react() {
            audio.pop(1.1);
            // she picks the bag up, tips it over the bowl and the heap grows
            hands.on('L', flour, new THREE.Vector3(0, 0.1, 0));
            await c.wait(0.22);
            await hop(c, flour, over(0.24, -0.13), 0.08, 0.4);
            const q0 = flour.quaternion.clone(), tip = new THREE.Vector3().copy(c.forward);
            heap.visible = true;
            await c.tween(1.0, (k) => {
              flour.quaternion.copy(q0).premultiply(new THREE.Quaternion().setFromAxisAngle(tip, Math.min(1, k * 3) * 1.9));
              heap.scale.setScalar(Math.max(0.05, k));
              if (Math.random() < 0.5) c.fx.burst(over(0.2, 0), 0xffffff, 2);
              if (Math.random() < 0.15) audio.scrub();
            });
            await popOut(c, flour);
            rim();
          },
        },
        {
          gesture: { kind: 'tap' }, target: egg, caption: 'Crack the egg!', icon: '🥚',
          async react() {
            hands.on('R', egg, new THREE.Vector3(0, 0.06, 0));
            await c.wait(0.22);
            await hop(c, egg, over(0.13, 0.15), 0.1, 0.35);
            for (let i = 0; i < 2; i++) {   // tap, tap on the rim
              await c.tween(0.18, (k) => setWorldPos(egg, over(0.13 + 0.05 * Math.sin(k * Math.PI), 0.15)));
              audio.pop(1.7, 0.16);
            }
            await hop(c, egg, over(0.26), 0.04, 0.25);
            c.fx.burst(over(0.26), 0xfff2dc, 8);
            egg.visible = false;
            yolk.visible = true;
            hands.off('R');
            await c.tween(0.28, (k) => setWorldPos(yolk, over(0.27 - 0.08 * k * k)));
            audio.squish();
            void boing(c, yolk);
          },
        },
        {
          gesture: { kind: 'rub', amount: 620 }, target: bowl, caption: 'Stir the bowl!', icon: '🥄',
          begin() {
            rim();
            hands.on('R', spoon, new THREE.Vector3(0, 0.2, 0));
            void hop(c, spoon, over(0.12, 0.07), 0.12, 0.35);
            batter.visible = true;
            batter.scale.setScalar(0.2);
          },
          progress(k) {
            // the spoon goes round with her finger; the heap melts into yellow batter
            turn = k * 30;
            const p = over(0.12).add(new THREE.Vector3(Math.cos(turn) * 0.075, 0, Math.sin(turn) * 0.075));
            setWorldPos(spoon, p);
            spoon.rotation.set(Math.sin(turn) * 0.25, 0, -Math.cos(turn) * 0.25);
            batter.scale.set(0.2 + 0.8 * Math.min(1, k * 1.6), 1, 0.2 + 0.8 * Math.min(1, k * 1.6));
            batter.rotation.y = -turn;
            const left = Math.max(0, 1 - k * 1.7);
            heap.scale.set(Math.max(0.05, left), Math.max(0.02, left), Math.max(0.05, left));
            heap.visible = left > 0.03;
            yolk.scale.setScalar(Math.max(0.01, 1 - k * 2.5));
            yolk.visible = k < 0.4;
            if (Math.random() < 0.2) audio.scrub();
          },
          async react() {
            hands.free();
            void boing(c, bowl);
            c.fx.burst(over(0.18), 0xffd75e, 12);
            audio.sparkle(0.1);
            h.event('mixed');
          },
        },
      ];
    },
  };
}

// ------------------------------------------------------------------ griddle (pancake)
/** At the stove (the cook station's spot): the pan in her right hand, `flip_pan`. */
export const GRIDDLE_ENTRY: StationEntry = { id: 'griddle', room: 'kitchen', pos: [6.7, -4.75], yaw: Math.PI, focus: [6.7, 0.95, -5.5], radius: 0.9 };

export function griddleStation(h: StationHooks): Activity {
  return {
    // from across the stove: her face, the pan and the pancake going up past her nose
    id: sid('griddle'), side: 165, pitch: 30, fov: 46, cut: true, label: 'Flip it!', icon: '🍳', room: 'kitchen', view: 1.2,
    // the pancake flies up out of the picture's top: the close-up keeps room above her
    frame: (c) => [c.local(0, 1.9, 0.35), c.local(0, 0.15, 0), c.local(-0.35, 0.9, 0.4), c.local(0.35, 0.9, 0.4)],
    parts: () => [
      { name: 'pan', at: [0.25, 0.9, 0.45], code: true, make: () => h.prop('pan') },
      { name: 'cake', at: [0.25, 0.92, 0.45], code: true, make: () => h.prop('pancake') },
    ],
    steps(c) {
      const pan = c.part('pan'), cake = c.part('cake');
      keepSolid(c, 'stove', 'counter_left', 'counter_right');
      const other = c.house.getObjectByName('st_cook_pan');   // the breakfast pan on the stove: one pan is enough
      if (other?.visible) { other.visible = false; c.cleanup(() => { other.visible = true; }); }
      const her = c.player.actor;
      let flip = false;
      const ready = addPackClips(her, ['flip_pan']).then((n) => { flip = n.includes('flip_pan'); }).catch(() => {});
      let held = false;
      // the pan by its handle, its middle `reach` out along the clip's axis, open side up (+Z: handle to pan, +Y: up)
      const pb = ownBox(pan), mid = new THREE.Vector3(0, 0, pb.max.z - (pb.max.x - pb.min.x) / 2);
      const take = async () => {
        await ready;
        if (held) return;
        const hold = holdOf('flip_pan');
        held = !!hold && inHand(her, pan, 'R', hold, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), mid);
        if (!held) held = gripInHand(c, pan, 'R', 0.2);
        if (!held) setWorldPos(pan, c.local(0.18, 0.85, 0.35));
      };
      // the pancake sits in the pan (the pan's middle, a little above it)
      const inPan = () => {
        pan.updateWorldMatrix(true, true);
        const b = new THREE.Box3().setFromObject(pan);
        const m = b.getCenter(new THREE.Vector3());
        return m.setY(b.max.y - 0.01);
      };
      let air: { t: number; top: number; from: THREE.Vector3 } | null = null;
      c.every((dt) => {
        if (!air) { if (held) setWorldPos(cake, inPan()); return; }
        air.t += dt;
        const up = (packEvent('flip_pan', 'catch') ?? 1.0) - (packEvent('flip_pan', 'flip') ?? 0.42);
        const k = Math.min(1, air.t / up);
        const to = inPan();
        const p = air.from.clone().lerp(to, k);
        p.y += Math.sin(Math.PI * k) * air.top;
        setWorldPos(cake, p);
        cake.rotation.x = k * Math.PI * 2;
        if (k >= 1) { air = null; cake.rotation.x = 0; audio.pop(0.9, 0.2); }
      });
      c.cleanup(() => { letGo(c, pan); });
      const flipOnce = async (n: number) => {
        await take();
        if (!flip) { her.play('idle'); }
        const t0 = packEvent('flip_pan', 'flip') ?? 0.42;
        const done = flip ? her.playOnce('flip_pan') : c.wait(1.4);
        await c.wait(t0);
        audio.whee?.();
        air = { t: 0, top: [0.35, 0.6, 0.95][n] ?? 0.4, from: inPan() };
        h.event('flip', n);
        await done;
      };
      return [0, 1, 2].map((n) => ({
        gesture: { kind: 'swipe' as const, dir: 'up' as const }, target: pan, caption: n === 0 ? 'Flip it!' : n === 1 ? 'Flip higher!' : 'Flip HIGHER!', icon: '🍳',
        begin: () => void take(),
        react: () => (n < 2 ? flipOnce(n) : (async () => {
          // the third: the pancake goes up and does not come down (the quest's camera follows it: pan_stuck)
          await take();
          const t0 = packEvent('flip_pan', 'flip') ?? 0.42;
          const done = flip ? her.playOnce('flip_pan') : c.wait(1.4);
          await c.wait(t0);
          // the quest's own pancake flies on from here (to the ceiling, the camera rising with it): this one hides
          const from = inPan();
          cake.visible = false;
          h.event('flip', 2);
          h.launch?.(from);
          await done;
          await c.wait(1.6);
        })()),
      }));
    },
  };
}
