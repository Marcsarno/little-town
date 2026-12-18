// Contact sheets of pack clips, drawn by the game itself (three.js, the game's light and skinning, the
// run-time fitting of src/game/clip-pack.ts, played through Actor) on ANY person model: the gi kids and
// the coach too, and both people of a pair clip placed as the gym places them.
//
//   node blender/people/anim/sheet.mjs --dist DIR | --url http://127.0.0.1:5199/
//        [--clips a,b,...|all] [--people arianna_gi,sam_gi,coach_dojo] [--views front,side,dojo] [--n 10]
//        [--out art/review/anim] [--partner maya_gi] [--tile 300] [--suffix _after] [--per-person] [--props]
//
// One PNG per clip: rows = person x view, columns = n frames spread evenly over the whole clip (the json's
// event times replace the nearest frame and are named). Views: front, side (her left side), back, q
// (three-quarter), dojo (the gym's warm-up camera: 44 degrees off her front, 26 degrees up), top, game (the
// home follow camera: straight in front, 52 degrees up, with the chin tip the Actor adds for it), gq (the same
// height, 40 degrees off her front).
// A pair clip (json `pair`) shows the person with a partner (--partner, default the same model) doing the
// partner clip. --per-person writes <clip>_<person>.png instead of one sheet with every person.
// --props also puts the tennis place's racket in the right hand for clips whose json says `props: {R: racket}` (--racket: for
// every clip, a person's own run too), and the real model of a clip's `attach` (the iPad: models/<model>.glb of the build,
// in the socket at the json's position and quaternion, from the `show` event on / until `hide`).
// --props draws a plain stand-in for the prop of a clip whose json has `hold` (a pan, a broom, a board, a
// spoon, a small thing: grey sticks and plates, placed from `hold` the way the game should place the real one).
// --stage draws plain stand-ins for what a clip is done AT (STAGE below: the tub's rim and a dog-sized lump for
// scrub_pet, a bowl on the floor for pour_bag, a trunk for shake_tree...), at their real sizes, the same for every
// person. --with model:clip:metres stands a second person that far in front of the first, facing them, doing that
// clip (a child in front of a grown-up for hug_low and high_five_low).
// Needs a build opened with ?audit=1 (window.__pack) and the clip viewer place.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const require = createRequire(path.join(ROOT, 'tools', 'lib.mjs'));
const { chromium } = require('playwright');
const { serveDist, GL_ARGS } = await import(path.join(ROOT, 'tools', 'lib.mjs'));

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const out = path.resolve(opt('--out', path.join(ROOT, 'art', 'review', 'anim')));
const people = opt('--people', 'arianna_gi,sam_gi,coach_dojo').split(',');
const views = opt('--views', 'front,side,dojo').split(',');
const n = Number(opt('--n', 10));
const tile = Number(opt('--tile', 300));
const suffix = opt('--suffix', '');
const partnerOpt = opt('--partner', null);
const perPerson = args.includes('--per-person');
const showProps = args.includes('--props');
const showStage = args.includes('--stage');
const stageAll = args.includes('--stage-all');     // the stage for every person (default: only for Arianna, whose sizes it has)
const withOpt = opt('--with', null)?.split(':') ?? null;      // [model, clip, metres, 'beside'?]
const racketAll = args.includes('--racket');     // the tennis racket in the right hand for every clip (default with --props: clips whose json props say racket)
/** What a clip is done at, as plain shapes in the first person's frame (three.js: x = her left, y up, z = her front),
 *  metres: box [cx, cy, cz, sx, sy, sz], ball [cx, cy, cz, rx, ry, rz], cyl [cx, cy, cz, radius, height]. */
const TUB = [{ box: [0, 0.28, 0.165, 1.0, 0.56, 0.07], color: 0xffffff, opacity: 0.55 }, { box: [0, 0.25, 0.52, 1.0, 0.5, 0.62], color: 0x9fd6f0, opacity: 0.25 },
  { ball: [0, 0.42, 0.33, 0.2, 0.125, 0.09], color: 0xf3ead8 }, { ball: [-0.2, 0.6, 0.33, 0.075, 0.075, 0.075], color: 0xf3ead8 }];
const STAGE = {
  scrub_pet: TUB, rinse_pet: TUB,
  pour_bag: [{ cyl: [0, 0.03, 0.42, 0.11, 0.06], color: 0xef5350 }],
  shake_tree: [{ cyl: [0, 0.8, 0.245 + 0.07 + 0.16, 0.16, 1.6], color: 0x9a6b43 }],
  push: [{ ball: [0, 0.5, 0.36 + 0.07 + 0.5, 0.5, 0.5, 0.5], color: 0xf48fb1, opacity: 0.8 }],
  squeeze_hug: [{ ball: [0, 0.6, 0.45, 0.22, 0.22, 0.22], color: 0xf48fb1, opacity: 0.8 }],
  eat_sit: [{ box: [0, 0.2, -0.02, 0.3, 0.04, 0.3], color: 0xb08a58 }, { box: [0, 0.5, 0.42, 0.7, 0.04, 0.4], color: 0xd8b88a, opacity: 0.7 }],
  read_sit: [{ box: [0, 0.2, -0.02, 0.3, 0.04, 0.3], color: 0xb08a58 }],
};
const tmp = opt('--tmp', '/tmp/claude-0/s/015063221998/scratchpad/anim/frames');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(tmp, { recursive: true });

let url = opt('--url', null), srv = null;
if (!url) { srv = await serveDist({ dir: opt('--dist', null) }); url = srv.url; }
const browser = await chromium.launch({ args: GL_ARGS });
const page = await browser.newPage({ viewport: { width: tile, height: Math.round(tile * 2.2) }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()); });
await page.goto(url + '?place=clips&nosave=1&scale=1&audit=1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__lt, null, { timeout: 120000 });
await page.evaluate(() => window.__lt.ready);
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); for (let i = 0; i < 40; i++) __lt.tick(1 / 30, false); });
await page.waitForFunction(() => window.__clips && window.__pack, null, { timeout: 120000 });
// only the 3D view is in the picture; the viewer's own person steps aside
await page.addStyleTag({ content: '.pl-clips, .hud, .sound-toggle { display: none !important; }' });
const info = await page.evaluate(async () => (await __pack.load()).json.clips);
const clips = opt('--clips', 'all') === 'all' ? Object.keys(info) : opt('--clips').split(',');

/** In the page: pose `model` (and a partner) at time t of a clip, frame the whole clip for a view, draw. */
async function draw([model, partner, clip, t, view, first, showProps, stageDef, withOpt, racketAll]) {
  const P = window.__pack, T = P.THREE, sc = window.__clips.scene;
  const S = (window.__sheet ??= { actors: {}, frames: {}, glb: {} });
  /** A plain GLB (static meshes, vertex colours or flat materials) as a Group: enough for a prop of ours. */
  const loadGlb = async (url) => {
    const buf = await (await fetch(url)).arrayBuffer();
    const dv = new DataView(buf);
    const jl = dv.getUint32(12, true);
    const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
    const bin = buf.slice(20 + jl + 8);
    const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
    const acc = (i) => {
      const a = j.accessors[i], bv = j.bufferViews[a.bufferView];
      const C = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array }[a.componentType];
      const n = N[a.type], off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
      if (bv.byteStride && bv.byteStride !== n * C.BYTES_PER_ELEMENT) throw new Error('interleaved glb');
      return { arr: new C(bin.slice(off, off + a.count * n * C.BYTES_PER_ELEMENT)), n, norm: !!a.normalized };
    };
    const node = (i) => {
      const nd = j.nodes[i];
      const g = new T.Group();
      g.name = nd.name ?? '';
      if (nd.translation) g.position.fromArray(nd.translation);
      if (nd.rotation) g.quaternion.fromArray(nd.rotation);
      if (nd.scale) g.scale.fromArray(nd.scale);
      if (nd.mesh !== undefined) for (const pr of j.meshes[nd.mesh].primitives) {
        const geo = new T.BufferGeometry();
        for (const [k, name] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['TEXCOORD_0', 'uv'], ['COLOR_0', 'color']]) {
          if (pr.attributes[k] === undefined) continue;
          const a = acc(pr.attributes[k]);
          geo.setAttribute(name, new T.BufferAttribute(a.arr, a.n, a.norm));
        }
        if (pr.indices !== undefined) geo.setIndex(new T.BufferAttribute(acc(pr.indices).arr, 1));
        const pm = j.materials?.[pr.material]?.pbrMetallicRoughness ?? {};
        const mat = new T.MeshStandardMaterial({ roughness: pm.roughnessFactor ?? 0.6, metalness: 0, vertexColors: !!geo.getAttribute('color') });
        if (pm.baseColorFactor) mat.color.setRGB(pm.baseColorFactor[0], pm.baseColorFactor[1], pm.baseColorFactor[2]);
        const m = new T.Mesh(geo, mat);
        m.castShadow = true;
        g.add(m);
      }
      for (const c of nd.children ?? []) g.add(node(c));
      return g;
    };
    const root = new T.Group();
    for (const i of j.scenes[j.scene ?? 0].nodes) root.add(node(i));
    return root;
  };
  const makeRacket = (scale) => {
    // src/places/tennis/strokes.ts makeRacket, shape for shape
    const g = new T.Group();
    const mat = (c, extra = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.6, ...extra });
    const handle = new T.Mesh(new T.CylinderGeometry(0.017, 0.015, 0.17, 10), mat(0x3d3a66)); handle.position.y = -0.085;
    const tl = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.09, 6), mat(0xff6f91)); tl.position.set(-0.03, -0.205, 0); tl.rotation.z = -0.4;
    const tr = tl.clone(); tr.position.x = 0.03; tr.rotation.z = 0.4;
    const rim = new T.Mesh(new T.TorusGeometry(1, 0.11, 8, 28), mat(0xff6f91)); rim.scale.set(0.1, 0.13, 0.1); rim.position.y = -0.37;
    const strings = new T.Mesh(new T.CircleGeometry(1, 24), mat(0xfff8ee, { transparent: true, opacity: 0.55, side: T.DoubleSide }));
    strings.scale.set(0.095, 0.125, 1); strings.position.y = -0.37;
    g.add(handle, tl, tr, rim, strings);
    g.scale.setScalar(scale);
    g.rotation.x = -0.6;
    return g;
  };
  const get = async (m, slot) => (S.actors[m + slot] ??= await P.actor(m));
  const a = await get(model, 'a');
  // (a person's own clip, walk or run, is not in the pack: its length is in the person's sidecar)
  const inf = P.info(clip) ?? { length: a.clip(clip).length, loop: true };
  const b = inf.pair ? await get(partner ?? model, 'b') : withOpt ? await get(withOpt[0], 'b') : null;
  sc.paused = true;
  for (const o of [...sc.scene.children]) if (o.name?.startsWith('actor_')) o.removeFromParent();
  sc.scene.add(a.object);
  a.object.position.set(0, 0, 0);
  a.yaw = 0;
  let bc = null;
  if (b && inf.pair) {
    // as the gym places a pair (src/places/dojo/scene.ts pairSpots): the two fitted offsets averaged
    bc = inf.pair.partner;
    const oa = P.fit(a, clip).offset, ob = P.fit(b, bc).offset;
    const off = oa.clone().setLength((oa.length() + ob.length()) / 2);
    a.object.position.copy(off).multiplyScalar(-0.5);
    b.object.position.copy(off).multiplyScalar(0.5);
    b.yaw = inf.pair.yaw;
    sc.scene.add(b.object);
  }
  if (b && !inf.pair) {
    // --with: a second person in front of the first, facing them
    bc = withOpt[1];
    // (a fourth field `beside`: beside the first instead, facing the same way, for comparing sizes)
    if (withOpt[3] === 'beside') { b.object.position.set(Number(withOpt[2]), 0, 0); b.yaw = 0; }
    else { b.object.position.set(0, 0, Number(withOpt[2])); b.yaw = Math.PI; }
    sc.scene.add(b.object);
  }
  if (stageDef) {
    const g = new T.Group();
    g.name = 'actor_stage';
    for (const d of stageDef) {
      const mat = new T.MeshStandardMaterial({ color: d.color ?? 0xcccccc, roughness: 0.8, transparent: (d.opacity ?? 1) < 1, opacity: d.opacity ?? 1 });
      let m;
      if (d.box) { m = new T.Mesh(new T.BoxGeometry(d.box[3], d.box[4], d.box[5]), mat); m.position.set(d.box[0], d.box[1], d.box[2]); }
      else if (d.ball) { m = new T.Mesh(new T.SphereGeometry(1, 20, 14), mat); m.scale.set(d.ball[3], d.ball[4], d.ball[5]); m.position.set(d.ball[0], d.ball[1], d.ball[2]); }
      else { m = new T.Mesh(new T.CylinderGeometry(d.cyl[3], d.cyl[3], d.cyl[4], 20), mat); m.position.set(d.cyl[0], d.cyl[1], d.cyl[2]); }
      g.add(m);
    }
    sc.scene.add(g);
  }
  const pose = (tt) => {
    for (const [x, c] of [[a, clip], [b, bc]]) {
      if (!x) continue;
      const len = x === a ? inf.length : (P.info(c)?.length ?? inf.length);
      x.play('idle', 1, 0); x.play(c, 1, 0); x.update(Math.min(tt, len - 1e-4)); x.object.updateMatrixWorld(true);
    }
  };
  // a stand-in for the held prop, from the json's `hold` (axis and face in the socket's own axes)
  const att = showProps ? inf.attach : null;
  if (att && !S.glb[att.model]) S.glb[att.model] = await loadGlb(`models/${att.model}.glb`);
  const prop = () => {
    for (const o of [...sc.scene.children]) if (o.name === 'actor_prop') o.removeFromParent();
    const h = inf.hold;
    const hgt = a.sidecar?.height ?? 1.2;
    // the racket, as the tennis place puts it in the hand (holdRacket: socket_hand_R, tipped 0.6 rad)
    for (const x of [a, b]) {
      if (!x) continue;
      x.model.getObjectByName('sheet_racket')?.removeFromParent();
      if (racketAll || (showProps && inf.props?.R === 'racket')) {
        const sockR = x.model.getObjectByName('socket_hand_R');
        if (sockR) { const r = makeRacket(Math.max(0.8, Math.min(1.25, (x.sidecar?.height ?? 1.2) / 1.2))); r.name = 'sheet_racket'; sockR.add(r); x.object.updateMatrixWorld(true); }
      }
    }
    // a thing rigid in a socket (the json's `attach`): the real model, there from `show` on and until `hide`
    a.model.getObjectByName('sheet_attach')?.removeFromParent();
    if (att && (inf.events?.show === undefined || t >= inf.events.show - 1e-6) && (inf.events?.hide === undefined || t <= inf.events.hide + 1e-6)) {
      const so = a.model.getObjectByName(att.socket);
      if (so) {
        const g = S.glb[att.model].clone(true);
        g.name = 'sheet_attach';
        g.position.fromArray(att.position).multiplyScalar(hgt / 1.2);
        g.quaternion.fromArray(att.quaternion);
        so.add(g);
        a.object.updateMatrixWorld(true);
      }
    }
    // the book of read_sit: the game's own book (src/places/clips/props.ts), in the left hand's socket as the game puts it
    a.model.getObjectByName('sheet_book')?.removeFromParent();
    if (showProps && Object.values(inf.props ?? {})[0] === 'book') {
      const sockL = a.model.getObjectByName('socket_hand_L');
      if (sockL) {
        const bk = new T.Group();
        bk.name = 'sheet_book';
        const pm = new T.MeshStandardMaterial({ color: 0x6fa8dc, roughness: 0.7 });
        const pa = new T.Mesh(new T.BoxGeometry(0.17, 0.012, 0.22), pm); pa.position.set(0.085, 0, 0);
        const pb = pa.clone(); pb.position.x = -0.085;
        bk.add(pa, pb);
        bk.rotation.x = -1.2;
        bk.position.set(0.09, 0.02, 0.05);
        bk.scale.setScalar((a.sidecar?.height ?? 1.2) / 1.2);
        sockL.add(bk);
        a.object.updateMatrixWorld(true);
      }
    }
    if (!showProps || !h || !h.axis) return;
    const sock = a.model.getObjectByName(h.socket);
    if (!sock) return;
    const q = sock.getWorldQuaternion(new T.Quaternion()), p0 = sock.getWorldPosition(new T.Vector3());
    const ax = new T.Vector3(...h.axis).applyQuaternion(q).normalize();
    let fc = new T.Vector3(...h.face).applyQuaternion(q);
    fc.addScaledVector(ax, -fc.dot(ax)).normalize();
    const sd = new T.Vector3().crossVectors(ax, fc).normalize();
    const g = new T.Group();
    g.name = 'actor_prop';
    // the group's axes: X = side, Y = along the prop, Z = the way its face looks
    g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(sd, ax, fc));
    g.position.copy(p0);
    const mat = (c) => new T.MeshStandardMaterial({ color: c, roughness: 0.7 });
    const stick = (y0, y1, r, c = 0x8a8f98) => { const m = new T.Mesh(new T.CylinderGeometry(r, r, y1 - y0, 10), mat(c)); m.position.y = (y0 + y1) / 2; g.add(m); };
    const kind = Object.values(inf.props ?? {})[0] ?? '';
    const other = h.other ? a.model.getObjectByName(h.other) : null;
    if (kind === 'pan') {
      stick(-0.02, h.reach - 0.085, 0.009, 0x3a3d44);
      const d = new T.Mesh(new T.CylinderGeometry(0.09, 0.08, 0.022, 20), mat(0x3a3d44));
      d.rotation.x = Math.PI / 2; d.position.set(0, h.reach, 0); g.add(d);
      const c = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 0.012, 20), mat(0xe9c27a));
      c.rotation.x = Math.PI / 2; c.position.set(0, h.reach, 0.014); g.add(c);
    } else if (kind === 'broom') {
      stick(-0.03, 0.78, 0.009, 0xb08a58);
      const b = new T.Mesh(new T.BoxGeometry(0.16, 0.07, 0.04), mat(0xd9b34a)); b.position.y = 0.80; g.add(b);
    } else if (kind === 'board') {
      const span = other ? other.getWorldPosition(new T.Vector3()).sub(p0).dot(ax) : h.reach * 2;
      const b = new T.Mesh(new T.BoxGeometry(0.26, span, 0.018), mat(0xd8b88a)); b.position.y = span / 2; g.add(b);
    } else if (kind === 'bag') {
      // a food bag between the hands: its width along the axis, its open top the way `face` looks
      const span = other ? other.getWorldPosition(new T.Vector3()).sub(p0).dot(ax) : h.reach * 2;
      const b = new T.Mesh(new T.BoxGeometry(0.1, Math.max(0.05, span - 0.13), 0.25), mat(0x7e57c2)); b.position.set(0, span / 2, 0.075); g.add(b);
      const top = new T.Mesh(new T.BoxGeometry(0.104, Math.max(0.05, span - 0.126), 0.03), mat(0xffd54f)); top.position.set(0, span / 2, 0.195); g.add(top);
    } else if (kind === 'sprayer') {
      // a hand shower: the handle along the axis, the head at `reach`, the water leaving it along `face`
      stick(-0.03, h.reach, 0.011, 0xb0bec5);
      const d = new T.Mesh(new T.CylinderGeometry(0.036, 0.03, 0.022, 16), mat(0xcfd8dc)); d.rotation.x = Math.PI / 2; d.position.set(0, h.reach, 0.008); g.add(d);
      const w = new T.Mesh(new T.ConeGeometry(0.05, 0.13, 12, 1, true), new T.MeshStandardMaterial({ color: 0x6fc8ff, transparent: true, opacity: 0.45, side: T.DoubleSide }));
      w.rotation.x = -Math.PI / 2; w.position.set(0, h.reach, 0.085); g.add(w);
    } else if (kind === 'spoon') {
      stick(-0.02, h.reach - 0.012, 0.004);
      const b = new T.Mesh(new T.SphereGeometry(0.014, 10, 8), mat(0x8a8f98)); b.scale.z = 0.5; b.position.y = h.reach; g.add(b);
    } else {
      const b = new T.Mesh(new T.SphereGeometry(kind === 'tooth' ? 0.016 : 0.035, 12, 10), mat(kind === 'tooth' ? 0xffffff : 0xe2577a));
      b.position.y = h.reach + (kind === 'tooth' ? 0 : 0.03); g.add(b);
    }
    sc.scene.add(g);
  };
  const DIR = {
    front: [0, 0.14, 1], side: [1, 0.14, 0], back: [0, 0.14, -1], q: [0.75, 0.14, 1], top: [0, 1, 0.001],
    dojo: [Math.sin(0.77) * Math.cos(0.46), Math.sin(0.46), Math.cos(0.77) * Math.cos(0.46)],
    game: [0, Math.sin(0.9076), Math.cos(0.9076)],
    gq: [Math.sin(0.7) * Math.cos(0.9076), Math.sin(0.9076), Math.cos(0.7) * Math.cos(0.9076)],
  };
  const back = new T.Vector3(...DIR[view]).normalize();
  const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), back).normalize();
  const up = new T.Vector3().crossVectors(back, right).normalize();
  const key = [model, partner, clip, view].join('|');
  if (first || !S.frames[key]) {
    // everything the clip reaches (all bones, 16 moments), padded for the head, hands and shoes
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const v = new T.Vector3();
    const h = a.sidecar.height ?? 1.2;
    for (let i = 0; i <= 16; i++) {
      pose((inf.length * i) / 16);
      for (const x of [a, b]) x?.model.traverse((o) => {
        if (!o.isBone) return;
        o.getWorldPosition(v);
        const pad = (o.name === 'head' ? 0.3 : 0.12) * h;
        const px = v.dot(right), py = v.dot(up) + (o.name === 'head' ? 0.16 * h : 0);
        x0 = Math.min(x0, px - pad); x1 = Math.max(x1, px + pad); y0 = Math.min(y0, py - pad); y1 = Math.max(y1, py + pad);
      });
    }
    S.frames[key] = { x0, x1, y0, y1 };
  }
  const f = S.frames[key];
  const cam = sc.camera;
  const st = sc.ctx.stage;
  cam.clearViewOffset();
  cam.fov = 24;
  cam.aspect = st.width / st.height;
  const half = Math.tan((cam.fov / 2) * Math.PI / 180);
  // the clip's box must fit a square the width of the picture, in its middle
  const size = Math.max(f.x1 - f.x0, f.y1 - f.y0) * 1.04;
  const dist = size / (2 * half * cam.aspect);
  const target = right.clone().multiplyScalar((f.x0 + f.x1) / 2).addScaledVector(up, (f.y0 + f.y1) / 2);
  cam.position.copy(target).addScaledVector(back, dist);
  cam.up.set(0, 1, 0);
  cam.lookAt(target);
  cam.updateProjectionMatrix();
  pose(t);
  prop();
  st.render(sc.scene, cam);
  if (view === 'game' || view === 'gq') {
    // the chin tip follows the camera that last drew her: take it for this camera at once, and draw again
    a.snapHead(); b?.snapHead();
    pose(t);
    prop();
    st.render(sc.scene, cam);
  }
  return { w: st.width, h: st.height };
}

/** A person's own clip (walk, run: every person has their own, made for their legs). */
const ownLength = (person, clip) => page.evaluate(async ([m, c]) => { const a = await __pack.actor(m); return a && a.has(c) ? a.clip(c).length : null; }, [person, clip]);
for (const clip of clips) {
  let i = info[clip];
  if (!i) {
    const len = await ownLength(people[0], clip);
    if (!len) { console.log('no clip', clip); continue; }
    i = { length: len, loop: true, own: true };
  }
  const dur = i.length;
  const ts = [...Array(n).keys()].map((k) => (i.loop ? (dur * k) / n : (dur * k) / (n - 1)));
  const marks = {};
  for (const [k, t] of Object.entries(i.events ?? {})) {
    let best = 0;
    ts.forEach((x, j) => { if (Math.abs(x - t) < Math.abs(ts[best] - t)) best = j; });
    ts[best] = t; marks[best] = k;
  }
  const rowsBy = {};
  for (const person of people) {
    const cells = (rowsBy[person] = []);
    // an own clip has its own length on every person: the same phases of the cycle
    const k = i.own ? ((await ownLength(person, clip)) ?? dur) / dur : 1;
    for (const view of views) {
      const row = [];
      for (const [j, t0] of ts.entries()) {
        const t = t0 * k;
        const f = `${tmp}/${clip}_${person}_${view}_${j}.png`;
        const size = await page.evaluate(draw, [person, partnerOpt, clip, t, view, j === 0, showProps, showStage && (stageAll || person.startsWith('arianna')) ? STAGE[clip] ?? null : null, withOpt, racketAll]);
        const col = await page.evaluate(() => { const r = __lt.layout().column; return { x: r.x, y: r.y }; });
        await page.screenshot({ path: f, clip: { x: col.x, y: col.y + (size.h - size.w) / 2, width: size.w, height: size.w } });
        row.push(`${t.toFixed(2)}s${marks[j] ? ' ' + marks[j] : ''}`, f);
      }
      cells.push(`${person} ${view}`, ...row);
    }
  }
  const title = `${clip}${suffix ? ' ' + suffix.replace(/^_/, '') : ''}  (${dur}s, ${i.loop ? 'loop' : 'once'}${i.pair ? ', with ' + i.pair.partner : ''})`;
  const compose = (file, cells) => execFileSync('python3', [path.join(HERE, 'compose_sheet.py'), file, title, String(n), ...cells], { stdio: 'inherit' });
  if (perPerson) for (const person of people) compose(path.join(out, `${clip}_${person}${suffix}.png`), rowsBy[person]);
  else compose(path.join(out, `${clip}${suffix}.png`), people.flatMap((p) => rowsBy[p]));
}
await browser.close();
srv?.close();
