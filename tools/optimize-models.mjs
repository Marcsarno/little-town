// Post-build step: writes smaller copies of the GLB models into the BUILD output (never into
// public/models/, which the Blender scripts own).
//   node tools/optimize-models.mjs --dir dist/models [--only house,town] [--quiet]
//
// What it does (and why it is safe for the game code, see docs/PERF.md):
//   * EXT_meshopt_compression (three's GLTFLoader already has the MeshoptDecoder): indices, vertices,
//     and animation data are stored with the meshopt codecs.
//   * POSITION stays FLOAT32 and every node keeps its exact transform: positions are only snapped to a
//     0.12 mm grid (2^-13 m) so the meshopt codec can pack them. NO KHR_mesh_quantization offset/scale is
//     moved into node transforms, so named empties, anchors and bones read exactly as before.
//   * NORMAL: octahedral 8 bit (meshopt filter), COLOR_0 stays FLOAT32 (snapped to 1/4096), skin
//     WEIGHTS become normalised ushort, animation rotation/translation/scale use meshopt filters.
//   * Nothing is renamed, merged, pruned, de-duplicated, re-parented, joined or simplified. Clip names,
//     durations, bone names, rest poses, materials and custom properties (extras) are untouched.
//   * Idempotent: an optimized file is marked in the glTF root extras and skipped on the next run; a file that
//     does not come out smaller is left as it is.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

export const MARK = 'little-town-optimize-v1';
const args = process.argv.slice(2);
const opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);

const POS_GRID = 1 / 8192;     // metres
const COLOUR_GRID = 1 / 1024;

const kb = (n) => (n / 1024).toFixed(0).padStart(7);
const mb = (n) => (n / 1048576).toFixed(2);
const gz = (buf) => zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }).length;

export async function makeIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
}

/** Snap every value of a FLOAT accessor to a grid (the meshopt codec then packs the zero bits). */
function snap(accessor, grid) {
  const a = accessor.getArray();
  if (!(a instanceof Float32Array)) return;
  for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] / grid) * grid;
  accessor.setArray(a);
}

/** Skin weights as normalised ushort that still add up to exactly 65535. */
function packWeights(accessor) {
  const a = accessor.getArray();
  if (!(a instanceof Float32Array)) return;
  const out = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i += 4) {
    let sum = 0, big = 0;
    for (let k = 0; k < 4; k++) {
      out[i + k] = Math.round(Math.min(1, Math.max(0, a[i + k])) * 65535);
      sum += out[i + k];
      if (out[i + k] > out[i + big]) big = k;
    }
    if (sum > 0) out[i + big] += 65535 - sum;
  }
  accessor.setArray(out).setNormalized(true);
}

export async function optimizeDocument(doc) {
  const root = doc.getRoot();
  const pos = new Set(), nrm = new Set(), col = new Set(), wgt = new Set();
  for (const mesh of root.listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4) continue;
      const g = (s) => p.getAttribute(s);
      if (g('POSITION')) pos.add(g('POSITION'));
      if (g('NORMAL')) nrm.add(g('NORMAL'));
      if (g('COLOR_0')) col.add(g('COLOR_0'));
      if (g('WEIGHTS_0')) wgt.add(g('WEIGHTS_0'));
    }
  }
  for (const a of pos) snap(a, POS_GRID);
  for (const a of col) snap(a, COLOUR_GRID);
  for (const a of wgt) packWeights(a);
  // animation keys are NOT resampled or dropped (clips stay key for key); the meshopt filters below only
  // pack the values (rotation 16 bit quaternions: about 0.005 degrees, translation / scale 12 bit mantissas)
  // vertex cache order: smaller indices and tighter vertex streams
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  if (!root.listExtensionsUsed().some((e) => e.extensionName === 'KHR_mesh_quantization')) doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  root.setExtras({ ...root.getExtras(), optimizedBy: MARK });
}

/** Files in the models folder and in its subfolders one level down (e.g. polish/mom.glb, the test versions
 * behind ?polish=1), as paths relative to it, sorted; hidden files and folders are left out. */
function modelFiles(dir, keep) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) {
      for (const f of fs.readdirSync(path.join(dir, e.name), { withFileTypes: true })) {
        if (f.isFile() && !f.name.startsWith('.') && keep(f.name)) out.push(e.name + '/' + f.name);
      }
    } else if (e.isFile() && keep(e.name)) out.push(e.name);
  }
  return out.sort();
}

/**
 * Cache keys: a short content hash of every file in the models folder, written into the build's
 * index.html as <script type="application/json" id="model-versions">. src/core/models.ts then asks for
 * models/house.glb?v=<hash>, which vercel.json caches for a year; a changed file gets a new key.
 */
function writeVersions(dir) {
  const html = path.join(dir, '..', 'index.html');
  if (!fs.existsSync(html)) return null;
  const versions = {};
  for (const f of modelFiles(dir, () => true)) {
    if (f === 'optimized.json') continue;
    versions[f] = crypto.createHash('sha1').update(fs.readFileSync(path.join(dir, f))).digest('hex').slice(0, 8);
  }
  const tag = `<script type="application/json" id="model-versions">${JSON.stringify(versions)}</script>`;
  let src = fs.readFileSync(html, 'utf8');
  src = /<script type="application\/json" id="model-versions">[\s\S]*?<\/script>/.test(src)
    ? src.replace(/<script type="application\/json" id="model-versions">[\s\S]*?<\/script>/, () => tag)
    : src.replace('</head>', () => `    ${tag}\n  </head>`);
  fs.writeFileSync(html, src);
  return Object.keys(versions).length;
}

async function main() {
  const dir = opt('--dir');
  if (!dir) throw new Error('usage: node tools/optimize-models.mjs --dir <outDir>/models [--only a,b] [--quiet]');
  const only = opt('--only')?.split(',') ?? null;
  const quiet = args.includes('--quiet');
  const io = await makeIO();
  const logFile = path.join(dir, 'optimized.json');
  const prev = fs.existsSync(logFile) ? JSON.parse(fs.readFileSync(logFile, 'utf8')).files ?? {} : {};
  const rows = [];
  for (const f of modelFiles(dir, (f) => f.endsWith('.glb'))) {
    if (only && !only.includes(f.replace(/\.glb$/, ''))) continue;
    const file = path.join(dir, f);
    const before = fs.readFileSync(file);
    const doc = await io.readBinary(before);
    if (doc.getRoot().getExtras()?.optimizedBy === MARK) {
      rows.push({ f, before: prev[f]?.before ?? before.length, after: before.length, bz: gz(before), az: gz(before), note: 'already optimized' });
      continue;
    }
    await optimizeDocument(doc);
    const out = Buffer.from(await io.writeBinary(doc));
    if (out.length >= before.length) {
      rows.push({ f, before: before.length, after: before.length, bz: gz(before), az: gz(before), note: 'kept (would be larger)' });
      continue;
    }
    fs.writeFileSync(file, out);
    rows.push({ f, before: before.length, after: out.length, bz: gz(before), az: gz(out), note: '' });
  }
  if (!quiet) {
    console.log('model'.padEnd(22) + '   before KB    after KB   brotli before -> after (KB)');
    for (const r of rows) console.log(`${r.f.padEnd(22)}${kb(r.before)}${kb(r.after)}   ${kb(r.bz)} ->${kb(r.az)}  ${(100 * r.after / r.before).toFixed(0).padStart(3)}%  ${r.note}`);
  }
  // optimized.json: what the build folder's models went through (tools/lib.mjs serves such a folder's own models)
  fs.writeFileSync(logFile, JSON.stringify({ tool: MARK, files: { ...prev, ...Object.fromEntries(rows.map((r) => [r.f, { before: prev[r.f]?.before ?? r.before, after: r.after }])) } }));
  const stamped = args.includes('--no-html') ? null : writeVersions(dir);
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  console.log(`TOTAL ${rows.length} files: ${mb(sum('before'))} MB -> ${mb(sum('after'))} MB (${(100 * sum('after') / sum('before')).toFixed(0)}%), brotli ${mb(sum('bz'))} MB -> ${mb(sum('az'))} MB`
    + (stamped ? `; ${stamped} cache keys written into ${path.join(dir, '..', 'index.html')}` : ''));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
