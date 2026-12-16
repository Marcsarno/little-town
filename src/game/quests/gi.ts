// Stinky Gi Day (docs/QUESTS.md 3, quest 8): the two quest-only stations on the yard side of the house.
//   washer: the washing machine against the house wall just inside the yard (left of the yard door as she comes
//     out): the door is open, a tap on the gi and it hops in (the door shuts), a tap on the soap, then it spins by
//     itself and the bubbles overflow a little; a tap on the door and the clean gi pops out.
//   hang: the clothesline in the open middle of the yard: the gi flies onto the line, then one tap per peg (three).
// The machine, the line and the gi are the home's quest things (home.ts owns them, they stay while the quest is on);
// these activities only move them, so a station's end (StationSystem.restore) leaves them where the quest put them.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { hop } from '../stations/moves';
import type { Activity, ActivityCtx, StationEntry, StationId } from '../stations/types';

/** The washer: back to the yard wall of the house (x 8.0), its door facing east into the yard. */
export const WASHER = { x: 8.48, z: 1.55, yaw: Math.PI / 2 };
export const WASHER_ENTRY: StationEntry = { id: 'washer', room: 'yard', pos: [9.3, 1.55], yaw: -Math.PI / 2, focus: [8.5, 0.45, 1.55], radius: 0.9 };
/** The clothesline across the open middle of the yard (east-west), she stands south of it. */
export const LINE = { x: 11.0, z: 0.5, yaw: Math.PI };
export const HANG_ENTRY: StationEntry = { id: 'hang', room: 'yard', pos: [11.0, 1.35], yaw: Math.PI, focus: [11.0, 0.75, 0.5], radius: 0.9 };
/** How far a peg sits above its place on the line until it is tapped down (m), and its tilt. */
export const PEG_UP = 0.13;
export const PEG_TILT = 0.55;

/** The home's gi-quest things the stations move. */
export interface GiWorld {
  washer: THREE.Object3D;
  door: THREE.Object3D | null;
  drum: THREE.Object3D | null;
  soap: THREE.Object3D;
  /** The stinky gi on top of the washer (the washer's first target). */
  gi: THREE.Object3D;
  line: THREE.Object3D;
  pegs: THREE.Object3D[];
  /** The gi hanging from the line (hidden until it flies there). */
  hung: THREE.Object3D;
  /** The belt over the line next to it (Baxter's toy, the next step). */
  belt: THREE.Object3D;
  /** The quest's hold on the carried thing: hide it while the station has it on the machine or the line. */
  carry(show: boolean): void;
}

/** An empty marker group (kit's group() wants children: three.js logs an error for an empty add()). */
const spot = (name: string) => Object.assign(new THREE.Group(), { name });

const v3 = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

/** Put an object (anywhere in the tree) at a world point. */
function moveTo(o: THREE.Object3D, w: THREE.Vector3) {
  if (o.parent) o.position.copy(o.parent.worldToLocal(w.clone()));
  else o.position.copy(w);
}

/** Open (k = 1) or shut the washer door (it turns on its hinge at the left edge). */
export function setDoor(w: GiWorld, k: number) {
  if (w.door) w.door.rotation.y = -1.7 * k;
}

/** Soap bubbles: soft white balls (they grow out of the door and spill a little onto the grass). */
function bubble(r: number) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, transparent: true, opacity: 0.9 }));
  m.name = 'gi_bubble';
  return m;
}

export function washerStation(get: () => GiWorld | null): Activity {
  const W = () => get()!;
  return {
    id: 'washer' as StationId, side: -55, pitch: 30, fov: 48, label: 'Wash the gi', icon: '🫧', room: 'yard', view: 1.2,
    frame: (c) => {
      const w = get();
      return w ? [w.washer, w.soap, w.gi, c.local(-0.1, 1.05, 0.8), c.local(0, 0, 1.3), c.local(0, 0, 0.2)] : [c.local(0, 0.5, 0.8)];
    },
    parts: () => [{ name: 'spot', at: [0, 0, 0.8], make: () => spot('washer_spot') }],
    steps(c: ActivityCtx) {
      const w = W();
      const drumAt = () => (w.drum ? v3(w.drum) : c.local(0, 0.3, 0.8));
      const doorAt = () => c.local(0, 0.3, 0.45);
      const foam: THREE.Mesh[] = [];
      c.cleanup(() => { for (const b of foam) { b.removeFromParent(); b.geometry.dispose(); (b.material as THREE.Material).dispose(); } });
      return [
        {
          gesture: { kind: 'tap' }, target: w.gi, caption: 'Put it in!',
          begin() {
            // the bag goes on the machine, the door swings open
            w.carry(false);
            w.gi.visible = true;
            void c.tween(0.35, (k) => setDoor(w, k));
          },
          async react() {
            audio.pop(1.2);
            await hop(c, w.gi, drumAt(), 0.35, 0.55, 2);
            w.gi.visible = false;
            audio.tone({ freq: 220, to: 140, dur: 0.15, vol: 0.12, type: 'square', lp: 800 });
            await c.tween(0.3, (k) => setDoor(w, 1 - k));
          },
        },
        {
          gesture: { kind: 'tap' }, target: w.soap, caption: 'Add the soap!',
          async react() {
            const home = v3(w.soap);
            await hop(c, w.soap, c.local(0, 0.98, 0.7), 0.2, 0.4);
            await c.tween(0.25, (k) => (w.soap.rotation.z = -1.6 * k));
            audio.bubbles(3);
            for (let i = 0; i < 3; i++) c.fx.burst(c.local(0, 0.8 - i * 0.05, 0.72), 0xbfe8ff, 8);
            await c.wait(0.35);
            await c.tween(0.25, (k) => (w.soap.rotation.z = -1.6 * (1 - k)));
            await hop(c, w.soap, home, 0.15, 0.35);
          },
        },
        {
          // it spins by itself: the drum turns, the machine shakes, the bubbles push out round the door
          gesture: { kind: 'tap' }, target: null, auto: 3.4,
          begin() {
            const base = w.washer.position.clone();
            let t = 0;
            audio.tone({ freq: 90, to: 140, dur: 3.2, vol: 0.06, type: 'sawtooth', lp: 500 });
            c.every((dt) => {
              t += dt;
              if (t > 3.4) { w.washer.position.copy(base); return; }
              if (w.drum) w.drum.rotation.z -= dt * (6 + t * 6);
              w.washer.position.set(base.x + Math.sin(t * 61) * 0.012, base.y, base.z + Math.cos(t * 47) * 0.01);
              // a bubble now and then, bigger and more as it goes; a few roll out onto the grass
              if (foam.length < 26 && Math.random() < dt * (3 + t * 4)) {
                const b = bubble(0.04 + Math.random() * 0.05);
                const d = doorAt();
                const ang = Math.random() * Math.PI * 2;
                b.position.copy(d).add(new THREE.Vector3(c.right.x * Math.cos(ang) * 0.18, Math.sin(ang) * 0.18, c.right.z * Math.cos(ang) * 0.18));
                b.userData.v = new THREE.Vector3(-c.forward.x * (0.2 + Math.random() * 0.4), 0.1 + Math.random() * 0.3, -c.forward.z * (0.2 + Math.random() * 0.4));
                b.scale.setScalar(0.01);
                c.scene.add(b);
                foam.push(b);
                if (Math.random() < 0.3) audio.pop(1.6 + Math.random(), 0.05);
              }
              for (const b of foam) {
                const vv = b.userData.v as THREE.Vector3;
                b.scale.setScalar(Math.min(1, b.scale.x + dt * 2.5));
                b.position.addScaledVector(vv, dt);
                vv.y -= dt * 0.35;
                vv.multiplyScalar(1 - dt * 1.2);
                const r = (b.geometry as THREE.SphereGeometry).parameters.radius;
                if (b.position.y < r) { b.position.y = r; vv.y = 0; }
              }
            });
          },
        },
        {
          gesture: { kind: 'tap' }, target: w.door ?? w.washer, caption: 'Open the door!',
          async react() {
            audio.tone({ freq: 180, to: 260, dur: 0.15, vol: 0.1, type: 'triangle' });
            await c.tween(0.3, (k) => setDoor(w, k));
            // the clean gi pops out: sparkle, into her arms
            w.gi.visible = true;
            moveTo(w.gi, drumAt());
            audio.sparkle(0.14);
            await hop(c, w.gi, c.local(0, 0.75, 0.25), 0.3, 0.5);
            for (let i = 0; i < 3; i++) c.fx.burst(c.local(0, 0.8 + i * 0.08, 0.25), 0xfff8c4, 10);
            w.gi.visible = false;
            w.carry(true);
            await c.tween(0.3, (k) => setDoor(w, 1 - k));
          },
        },
      ];
    },
  };
}

export function hangStation(get: () => GiWorld | null): Activity {
  const W = () => get()!;
  return {
    id: 'hang' as StationId, side: 150, pitch: 22, fov: 44, label: 'Hang the gi', icon: '👕', room: 'yard', view: 1.6,
    frame: (c) => {
      const w = get();
      return w ? [w.line, ...w.pegs, w.hung, c.local(-0.75, 1.15, 0.85), c.local(0.75, 1.15, 0.85), c.local(0, 0, 0.3)] : [c.local(0, 0.8, 0.8)];
    },
    girlInFrame: true,
    parts: () => [{ name: 'spot', at: [0, 0, 0.85], make: () => spot('hang_spot') }],
    steps(c: ActivityCtx) {
      const w = W();
      const pegStep = (i: number) => ({
        gesture: { kind: 'tap' as const }, target: w.pegs[i], caption: 'Peg it!',
        begin() {
          if (i > 0) return;
          // the gi flies from her arms onto the line
          w.carry(false);
          const to = v3(w.hung);
          w.hung.visible = true;
          w.belt.visible = true;
          w.hung.position.y += 0.6;
          const from = v3(w.hung);
          void c.tween(0.45, (k) => moveTo(w.hung, from.clone().lerp(to, k)));
          audio.pop(1.1);
        },
        async react() {
          const p = w.pegs[i];
          const y0 = p.position.y;
          audio.tone({ freq: 900, to: 600, dur: 0.06, vol: 0.12, type: 'square' });
          await c.tween(0.18, (k) => { p.position.y = y0 - PEG_UP * k; p.rotation.z = PEG_TILT * (1 - k); });
          c.fx.burst(v3(p), 0xfff2a8, 10);
          if (i === 2) { audio.sparkle(0.12); c.fx.burst(v3(w.hung).setY(0.65), 0xffffff, 18); }
        },
      });
      return [pegStep(0), pegStep(1), pegStep(2)];
    },
  };
}
