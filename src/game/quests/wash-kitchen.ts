// "First, wash your hands!" (Dec 21): the opening step of Pierogi with Babcia, at the kitchen sink. Babcia used to
// say it with nothing behind it, so a child who did as she was told walked to the sink and got "Wash dishes".
// A quest-only station on the dishes' spot (it wins the spot while its step is on): soap, rub, rinse, seen from the
// window's side with her face, her two hands and the suds in the picture. Her own finger rubs the hands together.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import { box, cyl, group, setWorldPos, worldPos } from '../stations/kit';
import { hop } from '../stations/moves';
import { onStool, useHands } from '../stations/hands';
import { Bubbles, LIFT, SINK_Z, sinkSuds } from '../stations/kitchen';
import type { Activity, ActivityCtx, StationEntry, StationId } from '../stations/types';

export const KWASH_FALLBACK: StationEntry = { id: 'kwash', room: 'kitchen', pos: [5.15, -4.75], yaw: Math.PI, focus: [5.15, 0.85, -5.575], radius: 1.2 };
export const kwashEntry = (sink: StationEntry | null): StationEntry => (sink ? { ...sink, id: 'kwash', radius: 1.2 } : KWASH_FALLBACK);

const over = (c: ActivityCtx, y = 0.98, z = 0.72) => c.local(0, y, z);

export const kwash: Activity = {
  id: 'kwash' as StationId, side: 180, pitch: 46, fov: 36, label: 'Wash hands', icon: '🧼', room: 'kitchen', view: 0.7,
  girlInFrame: false,
  cut: true,
  settle: (c) => onStool(c, LIFT),
  stand: (c) => ({ at: c.local(0, 0, SINK_Z), face: c.local(0, 0, 2) }),
  frame: (c) => [c.local(0.3, 0.85, 0.72), c.local(-0.3, 0.85, 0.72), c.local(0, 1.42, SINK_Z), c.local(0, 0.78, 1.05)],
  parts: () => [
    { name: 'soap', at: [0.22, 0.8, 0.7], rotY: 0.4, code: true, hidden: true, make: () => group('soap', box(0.1, 0.045, 0.065, 0xff9ec4), box(0.055, 0.008, 0.034, 0xffd6e6).translateY(0.045)) },
    { name: 'stream', at: [0, 0.8, 0.92], hidden: true, code: true, make: () => group('stream', cyl(0.018, 0.022, 0.26, new THREE.MeshStandardMaterial({ color: 0x9be3ff, transparent: true, opacity: 0.8, roughness: 0.2 }))) },
    { name: 'hands', at: [0, 0.98, 0.72], code: true, make: () => new THREE.Group() },   // the middle of her two hands: what she rubs
  ],
  props: (c) => [c.part('soap'), c.part('stream')],
  steps(c) {
    const soap = c.part('soap'), stream = c.part('stream'), mid = c.part('hands');
    soap.visible = true;
    // the dirty plates are for another time: out of the sink while she washes her hands
    for (const n of [0, 1, 2]) {
      const p = c.house.getObjectByName(`st_dishes_plate_${n}`);
      if (p?.visible && !save.stationsToday.includes('dishes')) { p.visible = false; c.cleanup(() => { p.visible = true; }); }
    }
    setWorldPos(mid, over(c));
    sinkSuds(c, false);
    const h = useHands(c);
    const bubbles = new Bubbles(() => {});
    c.scene.add(bubbles.group);
    c.every((dt) => bubbles.update(dt));
    c.cleanup(() => bubbles.dispose());
    // the lather: a cluster of foam on her hands that grows with her rubbing
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const geo = new THREE.SphereGeometry(1, 14, 10);
    const lather = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(geo, foamMat), a = i * 2.4, r = i ? 0.03 + (i % 3) * 0.012 : 0;
      m.position.set(Math.cos(a) * r * 1.4, 0.035 + (i % 2) * 0.014, Math.sin(a) * r);
      m.scale.setScalar(0.022 + (i % 4) * 0.005);
      lather.add(m);
    }
    lather.visible = false;
    c.scene.add(lather);
    c.cleanup(() => { lather.removeFromParent(); geo.dispose(); foamMat.dispose(); });
    let rub = 0, on = false;   // how far round the rubbing is
    const pt = (s: number) => () => worldPos(mid).addScaledVector(c.right, s * (0.045 + Math.sin(rub) * 0.03)).add(new THREE.Vector3(0, s * Math.cos(rub) * 0.018, 0));
    h.look(over(c));
    h.lean(0.1);
    return [
      {
        gesture: { kind: 'tap' }, target: soap, caption: 'Grab the soap!', icon: '🧼',
        async react() {
          audio.pop(1.4);
          h.on('R', soap, new THREE.Vector3(0, 0.03, 0));
          await c.wait(0.25);
          h.on('L', pt(-1));
          await hop(c, soap, over(c), 0.1, 0.4);
          h.on('R', pt(1));
          on = true;
        },
      },
      {
        gesture: { kind: 'rub', amount: 700 }, target: mid, caption: 'Rub your hands!', icon: '🫧',
        begin() { lather.visible = true; lather.scale.setScalar(0.01); },
        progress(k) {
          if (!on) return;
          rub = k * 34;
          setWorldPos(soap, over(c).addScaledVector(c.right, Math.sin(rub) * 0.02));
          lather.position.copy(over(c));
          lather.scale.setScalar(Math.max(0.01, 0.3 + k * 1.1));
          if (Math.random() < 0.3) bubbles.spawn(over(c, 1.02));
          if (Math.random() < 0.2) audio.scrub();
        },
        async react() {
          audio.bubbles(4);
          bubbles.spawn(over(c, 1.02), 12);
          await hop(c, soap, c.local(0.22, 0.8, 0.7), 0.12, 0.35);
        },
      },
      {
        gesture: { kind: 'hold', seconds: 1.2 }, target: mid, caption: 'Hold to rinse!', icon: '🚰',
        begin() { setWorldPos(mid, over(c, 0.95, 0.82)); lather.position.copy(over(c, 0.95, 0.82)); h.lean(0.24); },
        progress(k) {
          stream.visible = true;
          rub += 0.25;
          lather.scale.setScalar(Math.max(0.01, 1.4 * (1 - k)));
          if (Math.random() < 0.2) bubbles.spawn(over(c, 0.86, 0.86));
          if (Math.random() < 0.08) audio.splash(0.1, 0.4);
        },
        async react() {
          lather.visible = false;
          stream.visible = false;
          // two flicks and up go two clean hands
          h.lean(0);
          for (let i = 0; i < 2; i++) {
            await c.tween(0.16, (k) => setWorldPos(mid, over(c, 1.02 - 0.05 * Math.sin(k * Math.PI), 0.72)));
            c.fx.burst(over(c, 0.94), 0x9be3ff, 2);
            audio.splash(0.08, 0.2);
          }
          h.on('R', () => c.local(0.2, 1.16, 0.62));
          h.on('L', () => c.local(-0.2, 1.16, 0.62));
          h.look(null);
          audio.sparkle(0.16);
          for (const s of [-1, 1]) c.fx.burst(c.local(0.2 * s, 1.2, 0.62), 0xffd75e, 3);
          await c.wait(0.8);
          h.free();
        },
      },
    ];
  },
};
