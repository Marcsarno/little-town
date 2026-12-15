// One downloadable GLB per character: the model (mesh, materials, skeleton), its own clips and every clip-pack
// clip fitted to its body by src/game/clip-pack.ts (the tracks the game plays).
//   node tools/export-character.mjs --name arianna --out /path/arianna_all_animations.glb [--dist <scratch dir>] [--root <source root>]
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, v) => (x.startsWith('--') ? [...a, [x.slice(2), v[i + 1]]] : a), []));
const name = args.name ?? 'arianna';
const root = resolve(args.root ?? join(here, '..'));
const out = resolve(args.out ?? `${name}_all_animations.glb`);
const dist = resolve(args.dist ?? join(process.env.TMPDIR ?? '/tmp', 'dist-export'));
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('playwright');

if (!process.argv.includes('--no-build')) {
  execFileSync('npx', ['vite', 'build', '--config', 'vite.export.config.ts', '--outDir', dist, '--emptyOutDir'], { cwd: root, stdio: 'inherit' });
}
mkdirSync(join(dist, 'models'), { recursive: true });
cpSync(join(root, 'public/models'), join(dist, 'models'), { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json', '.css': 'text/css' };
const srv = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(dist) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' });
  res.end(readFileSync(p));
}).listen(0);
await new Promise((r) => srv.once('listening', r));
const port = srv.address().port;

// three's exporter writes one mesh + one skin per material group of a skinned mesh; viewers (Blender) then make
// two armatures. Fold them back into one mesh (several primitives), one skin, one node.
function mergeSkins(glb) {
  const n = glb.readUInt32LE(12);
  const j = JSON.parse(glb.subarray(20, 20 + n).toString());
  const sk = j.nodes.map((x, i) => [x, i]).filter(([x]) => x.skin !== undefined && x.mesh !== undefined);
  if (sk.length < 2) return glb;
  const joints = JSON.stringify(j.skins[sk[0][0].skin].joints);
  if (sk.some(([x]) => JSON.stringify(j.skins[x.skin].joints) !== joints)) return glb;
  const keep = sk[0][0], drop = new Set(sk.slice(1).map(([, i]) => i));
  const prims = sk.flatMap(([x]) => j.meshes[x.mesh].primitives);
  j.meshes = [{ name: 'body', primitives: prims }];
  keep.mesh = 0; keep.skin = 0;
  j.skins = [j.skins[keep.skin]];
  const map = []; let k = 0;
  j.nodes.forEach((_, i) => { map[i] = drop.has(i) ? -1 : k++; });
  j.nodes = j.nodes.filter((_, i) => !drop.has(i));
  for (const x of j.nodes) if (x.children) x.children = x.children.filter((c) => map[c] >= 0).map((c) => map[c]);
  for (const s of j.scenes) s.nodes = s.nodes.map((c) => map[c]);
  for (const s of j.skins) { s.joints = s.joints.map((c) => map[c]); if (s.skeleton !== undefined) s.skeleton = map[s.skeleton]; }
  for (const a of j.animations ?? []) a.channels = a.channels.filter((c) => map[c.target.node] >= 0).map((c) => ({ ...c, target: { ...c.target, node: map[c.target.node] } }));
  let json = Buffer.from(JSON.stringify(j));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const rest = glb.subarray(20 + n);
  const head = Buffer.alloc(20);
  glb.copy(head, 0, 0, 20);
  head.writeUInt32LE(12 + 8 + json.length + rest.length, 8);
  head.writeUInt32LE(json.length, 12);
  return Buffer.concat([head, json, rest]);
}

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() !== 'log') console.log('[page]', m.text()); });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://localhost:${port}/export.html`);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
  const r = await page.evaluate((n) => window.exportCharacter(n), name);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, mergeSkins(Buffer.from(r.b64, 'base64')));
  console.log(`wrote ${out} (${statSync(out).size} bytes): ${r.own} own + ${r.pack} pack = ${r.total} clips`);
} finally {
  await browser.close();
  srv.close();
}
