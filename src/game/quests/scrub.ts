// The art quest's scribbled wall (docs/QUESTS.md 3, quest 5): a quest-only station (StationSystem.addQuest)
// on the playroom's art wall, the east wall above and beside the toy piano (the room camera sees it, and the
// family's drawings already hang there). Lilah's crayon scribbles are a WipeLayer standing on the wall; she
// rubs them off with a sponge stroke by stroke, the same feel as the mop and the dishes. The scribbles stay
// on the wall (in the house, outside the close-up) until the step is done, so she sees what she has to clean.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { seeded } from '../../core/rng';
import { box, group } from '../stations/kit';
import { hop } from '../stations/moves';
import { useHands } from '../stations/hands';
import type { Activity, ActivityCtx, StationEntry, StationId, TouchApi } from '../stations/types';
import { WipeLayer } from '../stations/wipe';

/** The wall (inner face, x) and the scribbled stretch on it (z along the wall, y up), metres. */
export const ART_WALL = { x: 3.118, z0: 1.95, z1: 2.95, y0: 0.12, y1: 1.12 };
/** Where the framed drawing hangs afterwards: above the piano, between the two drawings already there. */
export const FRAME_SPOT = { x: 3.1, y: 0.98, z: 3.12, floor: { x: 2.45, z: 3.1 } };
/** The toy piano stands in front of the lower wall: no scribbles behind it (they could not be seen). */
const PIANO = { z0: 2.68, z1: 3.52, y1: 0.62 };

export const SCRUB_ENTRY: StationEntry = { id: 'scrub', room: 'playroom', pos: [2.3, 2.15], yaw: Math.PI / 2, focus: [ART_WALL.x, 0.6, 2.75], radius: 0.9 };

const BRUSH = 0.12;        // m, the sponge's wiping radius (was 0.09: too many strokes for her)
const CLEAN_ENOUGH = 0.8;  // the rest sparkles away (was 0.9)

/** Lilah's crayons: loops, zigzags, a sun, a stick dog, hearts and her name. Drawn in wall terms (p right, q down, px). */
function drawScribbles(g: CanvasRenderingContext2D, W: number, H: number) {
  const a = ART_WALL;
  const PW = H, PH = W;   // the layer stands on the wall turned a quarter: canvas y runs along the wall, canvas x up it
  g.setTransform(0, 1, -1, 0, W, 0);
  const P = (z: number) => ((z - a.z0) / (a.z1 - a.z0)) * PW;
  const Q = (y: number) => ((a.y1 - y) / (a.y1 - a.y0)) * PH;
  const k = PW / (a.z1 - a.z0);   // px per metre
  const rng = seeded(52021);
  const behindPiano = (p: number, q: number) => p > P(PIANO.z0) && p < P(PIANO.z1) && q > Q(PIANO.y1);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const colors = ['#ff4f8b', '#ff9f1c', '#ffd60a', '#3ec46d', '#2f9bff', '#9b5de5'];
  // loopy scribbles
  for (let n = 0; n < 7; n++) {
    let p = P(a.z0 + 0.12 + rng() * (a.z1 - a.z0 - 0.24)), q = Q(a.y0 + 0.12 + rng() * (a.y1 - a.y0 - 0.25));
    if (behindPiano(p, q)) p = P(PIANO.z0 - 0.15);
    g.strokeStyle = colors[n % colors.length];
    g.lineWidth = 0.018 * k;
    g.beginPath();
    g.moveTo(p, q);
    let ang = rng() * 6;
    for (let s = 0; s < 26; s++) {
      ang += 0.9 + rng() * 0.6;
      p += Math.cos(ang) * 0.05 * k + 0.012 * k;
      q += Math.sin(ang) * 0.05 * k;
      if (behindPiano(p, q)) q = Q(PIANO.y1) - 4;
      g.lineTo(p, Math.max(6, Math.min(PH - 6, q)));
    }
    g.stroke();
  }
  // a big sun up high (left)
  g.strokeStyle = '#ffb703';
  g.lineWidth = 0.02 * k;
  const sx = P(2.15), sy = Q(0.86);
  g.beginPath(); g.arc(sx, sy, 0.08 * k, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 8; i++) {
    const t = (i / 8) * Math.PI * 2;
    g.beginPath(); g.moveTo(sx + Math.cos(t) * 0.11 * k, sy + Math.sin(t) * 0.11 * k); g.lineTo(sx + Math.cos(t) * 0.16 * k, sy + Math.sin(t) * 0.16 * k); g.stroke();
  }
  // a stick dog (Baxter!) low on the left
  g.strokeStyle = '#8d5524';
  g.lineWidth = 0.016 * k;
  const dx = P(2.3), dy = Q(0.36);
  g.beginPath();
  g.ellipse(dx, dy, 0.1 * k, 0.05 * k, 0, 0, Math.PI * 2);
  g.moveTo(dx + 0.1 * k, dy - 0.02 * k); g.arc(dx + 0.14 * k, dy - 0.06 * k, 0.04 * k, Math.PI, Math.PI * 3);
  for (const o of [-0.07, -0.03, 0.03, 0.07]) { g.moveTo(dx + o * k, dy + 0.04 * k); g.lineTo(dx + o * k, dy + 0.11 * k); }
  g.moveTo(dx - 0.1 * k, dy); g.lineTo(dx - 0.16 * k, dy - 0.06 * k);
  g.stroke();
  // hearts
  g.fillStyle = '#ff4f8b';
  for (const [z, y] of [[2.5, 0.97], [2.68, 0.88], [2.84, 1.0]]) {
    const hx = P(z), hy = Q(y), r = 0.035 * k;
    g.beginPath();
    g.moveTo(hx, hy + r * 1.2);
    g.bezierCurveTo(hx - r * 2, hy - r * 0.2, hx - r * 0.8, hy - r * 1.6, hx, hy - r * 0.5);
    g.bezierCurveTo(hx + r * 0.8, hy - r * 1.6, hx + r * 2, hy - r * 0.2, hx, hy + r * 1.2);
    g.fill();
  }
  // her name, big and wobbly
  g.fillStyle = '#9b5de5';
  g.font = `900 ${Math.round(0.15 * k)}px ui-rounded, Arial Rounded MT Bold, sans-serif`;
  g.textBaseline = 'middle';
  g.fillText('LILAH', P(2.44), Q(0.7));
  g.setTransform(1, 0, 0, 1, 0, 0);
}

const sponge = () => group('sponge', box(0.11, 0.05, 0.07, 0xffe066), box(0.11, 0.012, 0.07, 0x7ad37a).translateY(0.031));
const bucket = () => group('bucket', box(0.2, 0.2, 0.2, 0x7cc8ff).translateY(0.1), box(0.18, 0.01, 0.18, 0xd8f3ff).translateY(0.19));

/** The scribbles in the house before the close-up (and while she walks there): the same picture, not wipeable. */
export function scribbleLayer() {
  const a = ART_WALL;
  const layer = new WipeLayer(a.y1 - a.y0, a.z1 - a.z0, drawScribbles, 512);
  layer.mesh.position.set(a.x, (a.y0 + a.y1) / 2, (a.z0 + a.z1) / 2);
  layer.mesh.rotation.z = Math.PI / 2;   // the layer's local y (its face) turns to -x: into the room
  return layer;
}

export const scrub: Activity = {
  // from behind her right shoulder, low, looking at the wall
  id: 'scrub' as StationId, side: 24, pitch: 20, label: 'Scrub the wall', icon: '🧽', room: 'playroom', view: 1.0, fov: 44,
  girlInFrame: false,   // the scribbles fill the picture; she stands at their left end, her arm out to the sponge
  stand: () => ({ at: new THREE.Vector3(2.72, 0, 1.82), face: new THREE.Vector3(ART_WALL.x + 0.4, 0, 2.75) }),
  frame: () => {
    const a = ART_WALL, out: THREE.Vector3[] = [];
    for (const z of [a.z0, a.z1]) for (const y of [a.y0, a.y1]) out.push(new THREE.Vector3(a.x, y, z));
    out.push(new THREE.Vector3(2.7, 1.1, 1.62), new THREE.Vector3(2.7, 0.3, 1.62));   // and all of her
    return out;
  },
  parts: () => [
    { name: 'sponge', at: [0.25, 0.02, -0.2], make: sponge },
    { name: 'bucket', at: [0.45, 0, -0.25], make: bucket },
  ],
  steps(c: ActivityCtx) {
    const a = ART_WALL;
    const sp = c.part('sponge');
    const layer = scribbleLayer();
    c.scene.add(layer.mesh);
    c.cleanup(() => layer.dispose());
    const normal = new THREE.Vector3(-1, 0, 0), onWall = new THREE.Vector3(a.x, 0, 0);
    const local = (p: THREE.Vector3) => layer.mesh.worldToLocal(p.clone());
    const at = (p: THREE.Vector3) => { sp.position.copy(p).setX(a.x - 0.04); if (sp.parent !== c.scene) c.scene.attach(sp); sp.position.copy(p).setX(a.x - 0.04); sp.rotation.set(0, Math.PI / 2, Math.PI / 2); };
    const h = useHands(c);
    let last: THREE.Vector3 | null = null, travel = 0, finished = false;
    const finish = (api: TouchApi) => {
      if (finished) return;
      finished = true;
      audio.squeak(1.3);
      audio.sparkle(0.14);
      for (let i = 0; i < 8; i++) c.fx.burst(new THREE.Vector3(a.x - 0.05, a.y0 + Math.random() * (a.y1 - a.y0), a.z0 + Math.random() * (a.z1 - a.z0)), 0xfff8c4, 6);
      api.done();
    };
    return [{
      gesture: { kind: 'rub', amount: 1 }, target: null, caption: 'Scrub the wall!',
      meter: () => Math.min(1, layer.clean / CLEAN_ENOUGH),
      begin() {
        h.on('R', sp);
        h.look(new THREE.Vector3(a.x, 0.6, 2.4));
        void hop(c, sp, new THREE.Vector3(a.x - 0.04, 0.55, c.entry.pos[1]), 0.2, 0.45).then(() => {
          at(new THREE.Vector3(a.x, 0.55, c.entry.pos[1]));
        });
      },
      area(api) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const z of [a.z0, a.z1]) for (const y of [a.y0, a.y1]) {
          const s = api.screen(new THREE.Vector3(a.x, y, z));
          x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
        }
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, name: 'scribbled wall' };
      },
      aim(api) {
        const d = layer.dirtiest();
        return d ? api.screen(layer.mesh.localToWorld(d)) : null;
      },
      touch(x, y, api) {
        if (finished) return true;
        const p = api.plane(x, y, normal, onWall);
        if (!p || !layer.uvOf(local(p))) return false;
        last = p;
        at(p);
        audio.scrub();
        return true;
      },
      move(x, y, api) {
        if (finished || !last) return;
        const p = api.plane(x, y, normal, onWall);
        if (!p) return;
        const got = layer.wipe(local(last), local(p), BRUSH);
        travel += p.distanceTo(last);
        at(p);
        if (travel > 0.08) {
          travel = 0;
          audio.scrub();
          if (got > 0) c.fx.burst(p.clone().setX(a.x - 0.06), 0xfff8c4, 1);
        }
        if (got > 0) api.progress();
        h.look(p);
        last = p;
        if (layer.clean >= CLEAN_ENOUGH) finish(api);
      },
      up() {
        last = null;
      },
    }];
  },
};
