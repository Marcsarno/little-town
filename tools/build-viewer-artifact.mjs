// A second, self-contained build of the character viewer, for hosting inside the build diary's claude.ai artifact (diary/viewer/):
// a page that is index.html plus its own files, loaded by relative path, with no other host and no wasm / storage / history tricks.
//   node tools/build-viewer-artifact.mjs --out <dir> [--plain]      (the diary's copy: --out diary/viewer)
//     --out <dir>   the folder to write (emptied first); open <dir>/index.html or serve the folder from any sub-path
//     --plain       models that need no WebAssembly: the original files without EXT_meshopt_compression, de-duplicated and
//                   quantized (KHR_mesh_quantization, which three's GLTFLoader reads by itself); about 3 times bigger
//                   (default: the models run through tools/optimize-models.mjs, which the page unpacks with the meshopt
//                   decoder = WebAssembly; the page checks first and says so if WebAssembly is blocked)
// What is in the folder: index.html (the viewer page), viewer.js (one classic script, no modules), viewer.css, and models/<name>.json
// for the 23 characters, anim_people and wardrobe_items. The host serves no .glb files, so each model is
// { "glb": "<base64>", "json": <its side file> } and src/viewer/artifact-fetch.ts answers the game's loader from it.
// No manifest, no icons, no game index.html. The normal viewer.html build for the game site (vite.config.ts) is not touched.
//
// Differences from the game site's viewer, all made here at build time (no game file is edited):
//   * core/params.ts gets nosave = true (the page cannot use ?nosave=1: no history.replaceState with a query), so core/save.ts
//     never reads or writes the save;
//   * the models' cache keys are skipped (no fetch of the game's index.html);
//   * src/viewer/storage-guard.ts makes a throwing localStorage / sessionStorage harmless;
//   * one script file in IIFE form (no module scripts, no dynamic import, no import.meta): it also loads in a frame without
//     an origin of its own. A tiny inline script loads it, after checking that WebAssembly works (optimized variant).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, quantize } from '@gltf-transform/functions';
import { build } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const plain = args.includes('--plain');
const outArg = opt('--out');
if (!outArg) {
  console.error('usage: node tools/build-viewer-artifact.mjs --out <dir> [--plain]');
  process.exit(2);
}
const OUT = path.resolve(outArg);
if (OUT === ROOT || OUT === path.join(ROOT, 'dist') || ROOT.startsWith(OUT + path.sep)) throw new Error('refusing to empty ' + OUT);

// ------------------------------------------------------------------ which models
const roster = fs.readFileSync(path.join(ROOT, 'src/viewer/roster.ts'), 'utf8');
const characters = [...roster.matchAll(/\{ id: '([a-z_]+)', name:/g)].map((m) => m[1]);
if (characters.length !== 23) throw new Error(`expected 23 characters in src/viewer/roster.ts, found ${characters.length}`);
const MODELS = [...characters, 'anim_people', 'wardrobe_items'];

// ------------------------------------------------------------------ the one script and the style sheet
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-artifact-'));
const SRC = (f) => path.join(ROOT, f).split(path.sep).join('/');
/** Build-time patches of game modules (the files themselves are not edited). */
const patches = {
  name: 'viewer-artifact-patches',
  enforce: 'pre',
  transform(code, id) {
    if (id.split(path.sep).join('/').endsWith('/src/core/params.ts')) {
      const from = "nosave: q.get('nosave') === '1',";
      if (!code.includes(from)) throw new Error('core/params.ts changed: the nosave line was not found, update tools/build-viewer-artifact.mjs');
      return code.replace(from, 'nosave: true,');
    }
    return null;
  },
  resolveId(id) {
    // plain variant: no decoder. The un-optimized models do not use EXT_meshopt_compression (checked below).
    if (plain && id === 'three/examples/jsm/libs/meshopt_decoder.module.js') return '\0meshopt-stub';
    return null;
  },
  load(id) {
    if (id === '\0meshopt-stub') return 'export const MeshoptDecoder = { supported: false, ready: Promise.resolve() };';
    return null;
  },
};
await build({
  configFile: false,
  root: ROOT,
  base: './',
  publicDir: false,
  logLevel: 'warn',
  plugins: [patches],
  build: {
    target: 'es2020',
    outDir: tmp,
    emptyOutDir: true,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: SRC('src/viewer/main-artifact.ts'),
      output: { format: 'iife', inlineDynamicImports: true, entryFileNames: 'viewer.js', assetFileNames: 'viewer[extname]' },
    },
  },
});
const built = fs.readdirSync(tmp);
if (!built.includes('viewer.js') || !built.includes('viewer.css') || built.length !== 2) throw new Error('unexpected build output: ' + built.join(', '));

// ------------------------------------------------------------------ the folder
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'models'), { recursive: true });
fs.copyFileSync(path.join(tmp, 'viewer.js'), path.join(OUT, 'viewer.js'));
fs.copyFileSync(path.join(tmp, 'viewer.css'), path.join(OUT, 'viewer.css'));
fs.rmSync(tmp, { recursive: true, force: true });

// the models are worked on in a scratch folder, then packed as base64 json
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-artifact-models-'));
for (const m of MODELS) for (const ext of ['glb', 'json']) fs.copyFileSync(path.join(ROOT, 'public/models', `${m}.${ext}`), path.join(stage, `${m}.${ext}`));
const glbJson = (file) => {
  const b = fs.readFileSync(file);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
};
const needsMeshopt = (file) => (glbJson(file).extensionsUsed ?? []).includes('EXT_meshopt_compression');
if (plain) {
  // No decoder: public/models/ holds the Blender scripts' output as is (one file, wardrobe_items.glb, was committed meshopt-packed;
  // it is unpacked here). Then: duplicates merged, normals / colours / skin weights packed into 8 / 16 bit normalized integers
  // (KHR_mesh_quantization; positions stay float32 and every node keeps its transform: nothing moves), rotation keys into 16 bit.
  const { makeIO } = await import('./optimize-models.mjs');
  const io = await makeIO();
  for (const m of MODELS) {
    const file = path.join(stage, `${m}.glb`);
    const doc = await io.readBinary(fs.readFileSync(file));
    doc.createExtension(EXTMeshoptCompression).dispose();      // the document keeps the decoded meshes; written below without the extension
    await doc.transform(dedup(), quantize({ pattern: /^(NORMAL|COLOR_0|WEIGHTS_0|TEXCOORD_\d)$/, quantizeNormal: 8, quantizeColor: 16, quantizeWeight: 16, quantizeTexcoord: 16 }));
    const done = new Set();
    for (const a of doc.getRoot().listAnimations()) {
      for (const ch of a.listChannels()) {
        if (ch.getTargetPath() !== 'rotation') continue;
        const acc = ch.getSampler().getOutput();
        const src = acc.getArray();
        if (done.has(acc) || !(src instanceof Float32Array)) continue;
        done.add(acc);
        const out = new Int16Array(src.length);
        for (let i = 0; i < src.length; i++) out[i] = Math.round(Math.max(-1, Math.min(1, src[i])) * 32767);
        acc.setArray(out).setNormalized(true);
      }
    }
    fs.writeFileSync(file, Buffer.from(await io.writeBinary(doc)));
    if (needsMeshopt(file)) throw new Error(`${m}.glb still needs the meshopt decoder: it cannot be used in the plain variant`);
  }
} else {
  // the same step the game's build does (smaller files, EXT_meshopt_compression); no cache keys, no html to stamp
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/optimize-models.mjs'), '--dir', stage, '--quiet', '--no-html'], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('tools/optimize-models.mjs failed');
}
let glbBytes = 0;
for (const m of MODELS) {
  const glb = fs.readFileSync(path.join(stage, `${m}.glb`));
  glbBytes += glb.length;
  const json = JSON.parse(fs.readFileSync(path.join(stage, `${m}.json`), 'utf8'));
  fs.writeFileSync(path.join(OUT, 'models', `${m}.json`), JSON.stringify({ glb: glb.toString('base64'), json }));
}
fs.rmSync(stage, { recursive: true, force: true });
console.log(`models: ${MODELS.length} files, ${(glbBytes / 1048576).toFixed(2)} MiB of glb before base64`);

// ------------------------------------------------------------------ index.html (from viewer.html)
const SEARCH = 'A viewer for the 3D characters and animations of Little Town, a cozy life-sim game for kids. Pick one of the 23 characters, play each of its animations (loop, half speed, pause, or play them all), turn and zoom the camera, and try the outfits, hats and held items on Arianna. A note under every animation says where the game uses it.';
if (SEARCH.length >= 600) throw new Error('claude:search text too long');
let html = fs.readFileSync(path.join(ROOT, 'viewer.html'), 'utf8');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error('viewer.html changed: ' + from.slice(0, 40));
  html = html.replace(from, () => to);
};
html = html.replace(/\s*<meta name="robots"[^>]*>/, '');
html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>Little Town character viewer</title>\n    <meta name="claude:search" content="${SEARCH}">\n    <link rel="stylesheet" href="./viewer.css" />`);
const needWasm = !plain;
const gate = `<script>
      // Load the viewer. The models are packed with meshopt, which needs WebAssembly: where the page cannot run it, say so here
      // instead of showing a blank view.
      (function () {
        var needWasm = ${needWasm};
        if (needWasm) {
          try { new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); }
          catch (e) {
            var m = document.getElementById('msg');
            m.textContent = 'This page could not unpack its models here: WebAssembly is blocked. The owner can publish the plain version of this viewer, which needs no WebAssembly.';
            m.className = 'error';
            m.hidden = false;
            return;
          }
        }
        var s = document.createElement('script');
        s.src = './viewer.js';
        document.body.appendChild(s);
      })();
    </script>`;
swap('<script type="module" src="/src/viewer/main.ts"></script>', gate);
if (/src="\/|href="\/|from '\/|url\(\//.test(html)) throw new Error('an absolute path is left in index.html');
fs.writeFileSync(path.join(OUT, 'index.html'), html);

// ------------------------------------------------------------------ report
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name))));
walk(OUT);
const sizes = files.map((f) => ({ f: path.relative(OUT, f), n: fs.statSync(f).size })).sort((a, b) => b.n - a.n);
const total = sizes.reduce((n, s) => n + s.n, 0);
const mb = (n) => (n / 1048576).toFixed(2) + ' MiB';
console.log(`${plain ? 'plain' : 'optimized'} artifact: ${files.length} files, ${mb(total)} in all, largest ${sizes[0].f} ${mb(sizes[0].n)} -> ${OUT}`);
if (files.length > 256 || total > 64 * 1048576 || sizes[0].n > 32 * 1048576) throw new Error('over the artifact limits (256 files, 64 MiB in all, 32 MiB per file)');
