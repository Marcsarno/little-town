// A picture of a hero GLB drawn by three.js exactly as the game draws it: the same lights
// (src/core/lights.ts), tone mapping and exposure (src/core/stage.ts), vertex colours, soft
// shadow map, and for --cam game the same camera (src/game/follow-camera.ts).
//
//   node blender/people/heroes/gameshot.mjs OUT.png --model public/models/arianna.glb[@x,z,turnDeg] [--model ...]
//        [--cam game|close|front|side|back|q] [--size 844x390] [--scale 2] [--ppm 416] [--floorpx 20]
//        [--clip walk --t 0.25] [--clear] [--zoom 1] [--headpitch DEG] [--tele K] [--look Y] [--sheet all|clip,clip [--at 0,0.2,0.4,0.6,0.8]]
//
// front/side/back/q are framed like the concept sheet (ppm pixels per metre, floor floorpx above the
// bottom edge) on a transparent background, so compare.py can lay them beside the sheet.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(path.join(ROOT, 'tools', 'lib.mjs'));
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const out = args[0];
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const all = (k) => args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));
const models = all('--model').map((m) => {
  const [file, place] = m.split('@');
  const [x, z, turn] = (place ?? '0,0,0').split(',').map(Number);
  return { url: '/file' + path.resolve(file), x: x || 0, z: z || 0, turn: turn || 0 };
});
const cam = opt('--cam', 'game');
const [W, H] = opt('--size', cam === 'game' ? '844x390' : '340x540').split('x').map(Number);
const cfg = {
  models, cam, W, H, ppm: Number(opt('--ppm', 416)), floorpx: Number(opt('--floorpx', 20)),
  clip: opt('--clip', null), t: Number(opt('--t', 0)), zoom: Number(opt('--zoom', 1)),
  clear: args.includes('--clear') || ['front', 'side', 'back', 'q'].includes(cam),
  // --headpitch DEG: chin-up turn added on the head bone after the clip pose (the engine's constant offset)
  // --tele K: narrow the lens K times from the same camera place (a true crop of the game view); --look Y: aim height
  noshadow: args.includes('--noshadow'), headpitch: Number(opt('--headpitch', 0)), tele: Number(opt('--tele', 1)), look: opt('--look', null),
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:transparent}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
</head><body><script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const cfg = ${JSON.stringify(cfg)};
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.45;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(cfg.W, cfg.H);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
if (!cfg.clear) scene.background = new THREE.Color(0xf3e2d4);
else renderer.setClearColor(0x000000, 0);
const hemi = new THREE.HemisphereLight(0xfff6ee, 0xb0968a, 1.6);
const sun = new THREE.DirectionalLight(0xfff2e2, 2.2);
sun.castShadow = !cfg.noshadow;   // --noshadow: to tell shadow-map artefacts from the model's own shading
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
const c = sun.shadow.camera; c.left = -8; c.right = 8; c.top = 8; c.bottom = -8; c.near = 0.5; c.far = 40; c.updateProjectionMatrix();
sun.position.copy(new THREE.Vector3(-0.45, 1, 0.55).normalize().multiplyScalar(16));
scene.add(hemi, sun, sun.target);
if (!cfg.clear) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0xd8b48e, roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
}
const viewTurn = { front: 0, side: 90, back: 180, q: 28 }[cfg.cam] ?? 0;   // the figure turns, the light stays
const loader = new GLTFLoader();
const info = [];
const posers = [];
for (const m of cfg.models) {
  const gltf = await loader.loadAsync(m.url);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (o.geometry.getAttribute('color')) for (const mat of mats) mat.vertexColors = true;
    if (o.isSkinnedMesh) o.frustumCulled = false;
  });
  const holder = new THREE.Group();
  holder.add(gltf.scene);
  holder.position.set(m.x, 0, m.z);
  holder.rotation.y = THREE.MathUtils.degToRad(m.turn + viewTurn);
  scene.add(holder);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const headBone = gltf.scene.getObjectByName('head');
  let headSaved = null;
  const tip = () => {
    if (!headBone || !cfg.headpitch) return;
    headSaved = headBone.quaternion.clone();
    headBone.rotateX(-THREE.MathUtils.degToRad(cfg.headpitch));   // glTF: +Z is her front, so -X turn lifts the chin
  };
  posers.push((name, t) => {
    if (headSaved) { headBone.quaternion.copy(headSaved); headSaved = null; }
    mixer.stopAllAction();
    if (!name) { tip(); return; }
    const clip = gltf.animations.find((a) => a.name === name);
    if (!clip) throw new Error('no clip ' + name + ' in ' + m.url + ': ' + gltf.animations.map((a) => a.name));
    mixer.clipAction(clip).play();
    mixer.setTime(t * clip.duration);
    tip();
  });
  posers[posers.length - 1](cfg.clip, cfg.t);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene, true);
  info.push({ url: m.url, clips: gltf.animations.map((a) => a.name), size: box.getSize(new THREE.Vector3()).toArray() });
}
let camera;
if (cfg.cam === 'game' || cfg.cam === 'close') {
  const close = cfg.cam === 'close';
  const fov = 24, pitch = THREE.MathUtils.degToRad(close ? 18 : 50);
  const half = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(half / cfg.tele)), cfg.W / cfg.H, 1, 120);
  const viewH = close ? 1.75 : 3.9;
  const aspect = Math.max(1, camera.aspect);
  const byH = viewH / 2 / half, byW = (viewH * (19.5 / 9)) / 2 / (half * aspect);
  const dist = (close ? byH : Math.max(byH, Math.min(byW, byH * 1.35))) / cfg.zoom;
  const target = new THREE.Vector3(0, close ? 0.62 : 0.55, 0);
  camera.position.copy(target).addScaledVector(new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)), dist);
  if (cfg.look !== null) camera.position.y += Number(cfg.look) - target.y, target.y = Number(cfg.look);
  camera.lookAt(target);
} else {
  const dist = 9, zc = (cfg.H / 2 - cfg.floorpx) / cfg.ppm;
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(cfg.H / cfg.ppm / 2 / dist));
  camera = new THREE.PerspectiveCamera(fov, cfg.W / cfg.H, 1, 60);
  camera.position.set(0, zc, dist);
  camera.lookAt(0, zc, 0);
}
renderer.render(scene, camera);
window.__pose = (name, t) => { for (const p of posers) p(name, t); scene.updateMatrixWorld(true); renderer.render(scene, camera); };
window.__info = info;
window.__done = true;
</script></body></html>`;

const TYPES = { '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json', '.html': 'text/html' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
  const file = p.startsWith('/file/') ? p.slice(5) : path.join(ROOT, p);
  if (fs.existsSync(file) && fs.statSync(file).isFile()) {
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } else { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: Number(opt('--scale', 1)) });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
try {
  await page.waitForFunction(() => window.__done === true, null, { timeout: 120000 });
  const info = await page.evaluate(() => window.__info);
  if (args.includes('--sheet')) {
    // one picture per clip and moment: OUT_<clip>_<i>.png (compose them with clipsheet.py)
    const at = opt('--at', '0,0.2,0.4,0.6,0.8').split(',').map(Number);
    const want = opt('--sheet', 'all');
    for (const clip of info[0].clips) {
      if (want !== 'all' && !want.split(',').includes(clip)) continue;
      for (let i = 0; i < at.length; i++) {
        await page.evaluate(([c, t]) => window.__pose(c, t), [clip, at[i]]);
        await page.screenshot({ path: out.replace(/\.png$/, `_${clip}_${i}.png`), omitBackground: true });
      }
    }
  } else {
    await page.screenshot({ path: out, omitBackground: true });
  }
  console.log(out, JSON.stringify(info));
} catch (e) {
  console.error('gameshot failed:', e.message, errors.join('\n'));
  process.exitCode = 1;
}
await browser.close();
server.close();
