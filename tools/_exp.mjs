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
//   * Idempotent: an optimized file is marked in the glTF asset and skipped on the next run; a file that
//     does not come out smaller is left as it is.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

export const MARK = 'little-town-optimize-v1';
const args = process.argv.slice(2);
const opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);

const POS_GRID = 1 / Number(process.env.PG ?? 8192);     // metres
const COLOUR_GRID = 1 / 4096;

const kb = (n) => (n / 1024).toFixed(0).padStart(7);
const mb = (n) => (n / 1048576).toFixed(2);
const gz = (buf) => zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }).length;

export async function makeIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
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
  for (const a of col) { const arr = a.getArray(); if (process.env.COL === 'u8' && arr instanceof Float32Array) { const o = new Uint8Array(arr.length); for (let i = 0; i < arr.length; i++) o[i] = Math.round(Math.min(1, Math.max(0, arr[i])) * 255); a.setArray(o).setNormalized(true); } else if (process.env.COL === 'u16' && arr instanceof Float32Array) { const o = new Uint16Array(arr.length); for (let i = 0; i < arr.length; i++) o[i] = Math.round(Math.min(1, Math.max(0, arr[i])) * 65535); a.setArray(o).setNormalized(true);} else snap(a, process.env.CG ? 1/Number(process.env.CG) : COLOUR_GRID); }
  for (const a of wgt) packWeights(a);
  // animation: drop keys that a straight line between their neighbours already gives (first and last key stay)
  if (root.listAnimations().length) await doc.transform(resample({ tolerance: 1e-4 }));
  // vertex cache order: smaller indices and tighter vertex streams
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  if (!root.listExtensionsUsed().some((e) => e.extensionName === 'KHR_mesh_quantization')) doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  root.getAsset().generator = `${root.getAsset().generator ?? ''} ${MARK}`.trim();
}

async function main() {
  const dir = opt('--dir');
  if (!dir) throw new Error('usage: node tools/optimize-models.mjs --dir <outDir>/models [--only a,b] [--quiet]');
  const only = opt('--only')?.split(',') ?? null;
  const quiet = args.includes('--quiet');
  const io = await makeIO();
  const rows = [];
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.glb')).sort()) {
    if (only && !only.includes(f.replace(/\.glb$/, ''))) continue;
    const file = path.join(dir, f);
    const before = fs.readFileSync(file);
    const doc = await io.readBinary(before);
    if ((doc.getRoot().getAsset().generator ?? '').includes(MARK)) {
      rows.push({ f, before: before.length, after: before.length, bz: gz(before), az: gz(before), note: 'already optimized' });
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
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  console.log(`TOTAL ${rows.length} files: ${mb(sum('before'))} MB -> ${mb(sum('after'))} MB (${(100 * sum('after') / sum('before')).toFixed(0)}%), brotli ${mb(sum('bz'))} MB -> ${mb(sum('az'))} MB`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
