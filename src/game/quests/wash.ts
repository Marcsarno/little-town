// The shoe quest's "Wash your hands" (docs/QUESTS.md 3, quest 1): a quest-only station (StationSystem.addQuest)
// at the bathroom sink, on the teeth station's own spot (it wins the spot while its step is on). Three easy
// steps, the feel of the other stations: tap the soap (it hops into her hands), rub (bubbles grow round her
// hands), tap the tap (the water rinses the bubbles away, sparkle). Nothing can go wrong.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { ball, box, cyl, group, setWorldPos } from '../stations/kit';
import { handPoint, hop, popOut, sinkStand, STOOL, stepUp, stoolToSink } from '../stations/moves';
import { addPackClips, packEvent } from '../clip-pack';
import type { Activity, ActivityCtx, StationEntry, StationId } from '../stations/types';

/** The sink when the house gives no teeth station (the fallback table's teeth spot). */
export const WASH_FALLBACK: StationEntry = { id: 'wash' as StationId, room: 'bathroom', pos: [-6.85, 3.25], yaw: -Math.PI / 2, focus: [-7.55, 0.86, 3.25], radius: 0.9 };

/** The wash station's spot: the teeth station's (same sink). */
export const washEntry = (teeth: StationEntry | null): StationEntry => (teeth ? { ...teeth, id: 'wash' as StationId } : WASH_FALLBACK);

const soap = () => group('soap', box(0.09, 0.035, 0.055, 0xff9ec4), box(0.05, 0.006, 0.03, 0xffd6e6).translateY(0.036));
const suds = () => group('suds', ball(0.05, 0xffffff), ball(0.04, 0xf3faff).translateX(0.06), ball(0.038, 0xffffff).translateX(-0.055).translateY(0.01), ball(0.03, 0xe3f2fd).translateY(0.045));
const water = () => group('tap_water', cyl(0.014, 0.014, 0.16, new THREE.MeshStandardMaterial({ color: 0x9be3ff, transparent: true, opacity: 0.75 })));
const knob = () => group('tap', cyl(0.03, 0.03, 0.05, 0x9aa7b8), box(0.08, 0.016, 0.02, 0xc9d3df).translateY(0.05));

export const wash: Activity = {
  id: 'wash' as StationId, side: 120, pitch: 40, fov: 50, label: 'Wash hands', icon: '🧼', room: 'bathroom', view: 1.0,
  // one cut to the close-up once she is on the stool (easing in, the camera passed through the bathroom wall)
  cut: true,
  settle: (c) => stepUp(c),
  // she stands ON the step stool, moved nearer the sink (moves.ts STOOL, docs/CLIPS_HANDOFF.md): the clip's
  // hands then meet over the basin
  frame: (c) => [c.part('soap'), c.part('tap'), c.local(-0.2, 0.86, 0.5), c.local(0.22, 0.86, 0.5), c.local(0, 1.15 + STOOL.up, 0.15 + STOOL.toward), c.local(0, 0.7 + STOOL.up, 0.15 + STOOL.toward)],
  stand: sinkStand,
  prepare: (c) => stoolToSink(c),
  parts: () => [
    { name: 'soap', at: [0.2, 0.87, 0.5], rotY: 0.4, make: soap },
    { name: 'tap', at: [0, 0.9, 0.66], make: knob },
    { name: 'tap_water', at: [0, 0.9, 0.62], hidden: true, make: water },
    { name: 'suds', at: [0, 0.85, 0.3], hidden: true, make: suds },
  ],
  steps(c: ActivityCtx) {
    const sp = c.part('soap'), tap = c.part('tap'), wat = c.part('tap_water'), sd = c.part('suds');
    // the hand-washing clip when the pack has it (another builder is making `wash_hands`); without it the soap
    // floats over the basin and rubs there, as before
    let clip = false, done = false;
    const ready = addPackClips(c.player.actor, ['wash_hands', 'wash_hands_done']).then((n) => {
      clip = n.includes('wash_hands');
      done = n.includes('wash_hands_done');
    }).catch(() => {});
    const model = c.player.actor.model;
    const sockR = () => model.getObjectByName('socket_hand_R'), sockL = () => model.getObjectByName('socket_hand_L');
    const over = () => handPoint(c, 0.92, 0.22);   // over the basin (she is on the step stool, STOOL.toward nearer)
    // between her two hands while the clip plays, else over the basin
    const hands = () => {
      const r = sockR(), l = sockL();
      if (!clip || !r || !l) return over();
      return r.getWorldPosition(new THREE.Vector3()).add(l.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
    };
    let inHand = false;
    return [
      {
        gesture: { kind: 'tap' }, target: sp, caption: 'Grab the soap!', icon: '🧼',
        begin: () => void stepUp(c),
        async react() {
          audio.pop(1.4);
          await ready;
          if (clip) c.player.actor.play('wash_hands');
          await hop(c, sp, hands(), 0.15, 0.45);
          const r = sockR();
          if (clip && r) { r.attach(sp); sp.position.set(0, 0, 0); inHand = true; }
        },
      },
      {
        gesture: { kind: 'rub', amount: 520 }, target: sp, caption: 'Rub hands!', icon: '🫧', hintOn: 'button',   // a ring on her hands sat on her chest
        begin() {
          c.scene.attach(sd);
          sd.position.copy(hands());
          sd.visible = true;
          sd.scale.setScalar(0.01);
        },
        progress(k) {
          if (!inHand) setWorldPos(sp, hands().addScaledVector(c.right, Math.sin(k * 50) * 0.04));
          sd.position.copy(hands());
          sd.scale.setScalar(Math.max(0.01, Math.min(1.6, k * 1.9)));
          if (Math.random() < 0.25) audio.scrub();
          if (Math.random() < 0.1) c.fx.burst(hands(), 0xffffff, 2);
        },
        async react() {
          audio.bubbles(4);
          c.fx.burst(hands().setY(hands().y - 0.05), 0xffffff, 4);   // small: big bursts rose over her face
          if (inHand) { c.scene.attach(sp); inHand = false; }
          await hop(c, sp, c.local(0.2, 0.87, 0.5), 0.12, 0.4);
        },
      },
      {
        gesture: { kind: 'tap' }, target: tap, caption: 'Rinse hands!', icon: '🚰',
        async react() {
          wat.visible = true;
          audio.splash(0.18, 0.9);
          tap.rotation.y += 0.8;
          await c.wait(0.4);
          await popOut(c, sd, 0.4);
          audio.sparkle(0.14);
          for (let i = 0; i < 2; i++) c.fx.burst(hands().setY(hands().y - 0.05), 0xfff8c4, 3);
          await c.wait(0.5);
          wat.visible = false;
          tap.rotation.y -= 0.8;
          if (clip && done) {
            // two flicks shake the water off (a splash at each of the clip's `shake` events)
            for (const ev of ['shake', 'shake2']) {
              const t = packEvent('wash_hands_done', ev);
              if (t !== undefined) void c.wait(t).then(() => { audio.splash(0.1, 0.25); c.fx.burst(hands(), 0x9be3ff, 3); });
            }
            await c.player.actor.playOnce('wash_hands_done');
          }
          if (clip) c.player.actor.play('idle');
        },
      },
    ];
  },
};
