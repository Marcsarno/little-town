// Compress a GLB's vertex and index buffers with EXT_meshopt_compression (the game's GLTFLoader has
// the meshopt decoder: src/core/models.ts). Run after blender/places/park/glbpack.py, which already
// turned colours into bytes and normals into int8 (every attribute stride is then a multiple of 4).
//   node blender/props/room_decor/meshopt_pack.mjs <in.glb> [<out.glb>]
// Positions and indices are kept exact (lossless meshopt codecs); only the bytes shrink.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(path.join(ROOT, 'package.json'));
// meshoptimizer 1.x exports the encoder as 'meshoptimizer/encoder'; 0.x had meshopt_encoder.module.js
const { MeshoptEncoder } = await (async () => {
  for (const sub of ['meshoptimizer/encoder', 'meshoptimizer/meshopt_encoder.module.js', 'meshoptimizer']) {
    try { const m = await import(require.resolve(sub)); return m.MeshoptEncoder ? m : m.default; } catch { /* next */ }
  }
  throw new Error('meshoptimizer is not installed (npm install)');
})();
await MeshoptEncoder.ready;

const [src, dst = src] = process.argv.slice(2);
const b = fs.readFileSync(src);
const jl = b.readUInt32LE(12);
const j = JSON.parse(b.subarray(20, 20 + jl).toString());
const bl = b.readUInt32LE(20 + jl);
const bin = b.subarray(28 + jl, 28 + jl + bl);
if (j.extensionsUsed?.includes('EXT_meshopt_compression')) { console.log('already compressed'); process.exit(0); }

const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
// what each buffer view holds: vertex attributes (stride, count) or triangle indices
const role = new Map();
for (const m of j.meshes) for (const p of m.primitives) {
  for (const a of Object.values(p.attributes)) {
    const acc = j.accessors[a];
    const v = j.bufferViews[acc.bufferView];
    const size = SIZE[acc.componentType] * N[acc.type];
    role.set(acc.bufferView, { mode: 'ATTRIBUTES', stride: v.byteStride ?? size, count: acc.count, acc });
  }
  if (p.indices !== undefined && (p.mode ?? 4) === 4) {
    const acc = j.accessors[p.indices];
    role.set(acc.bufferView, { mode: 'TRIANGLES', stride: SIZE[acc.componentType], count: acc.count, acc });
  }
}

const out = [];
let outLen = 0;
const push = (u8) => {
  const pad = (4 - (outLen % 4)) % 4;
  if (pad) { out.push(new Uint8Array(pad)); outLen += pad; }
  const off = outLen;
  out.push(u8);
  outLen += u8.length;
  return off;
};
let raw = 0, packed = 0;
j.bufferViews = j.bufferViews.map((v, i) => {
  const data = new Uint8Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0), v.byteLength);
  const r = role.get(i);
  const ok = r && (r.mode === 'TRIANGLES' ? r.count % 3 === 0 && (r.stride === 2 || r.stride === 4) && (r.acc.byteOffset ?? 0) === 0
    : r.stride % 4 === 0 && r.stride <= 256 && (r.acc.byteOffset ?? 0) === 0 && v.byteLength === r.stride * r.count);
  if (!ok) {
    return { ...v, buffer: 0, byteOffset: push(data.slice()) };
  }
  const enc = MeshoptEncoder.encodeGltfBuffer(data.slice(), r.count, r.stride, r.mode);
  raw += data.length;
  packed += enc.length;
  const off = push(enc);
  const nv = { buffer: 1, byteOffset: raw - data.length, byteLength: v.byteLength,
    extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: off, byteLength: enc.length, byteStride: r.stride, count: r.count, mode: r.mode } } };
  if (r.mode === 'ATTRIBUTES') nv.byteStride = r.stride;
  if (v.target) nv.target = v.target;
  return nv;
});
const body = new Uint8Array(outLen);
let o = 0;
for (const u of out) { body.set(u, o); o += u.length; }
j.buffers = [{ byteLength: body.length }, { byteLength: raw, extensions: { EXT_meshopt_compression: { fallback: true } } }];
for (const k of ['extensionsUsed', 'extensionsRequired']) {
  j[k] = j[k] ?? [];
  if (!j[k].includes('EXT_meshopt_compression')) j[k].push('EXT_meshopt_compression');
}
let js = Buffer.from(JSON.stringify(j));
if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
const total = 12 + 8 + js.length + 8 + body.length;
const head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(body.length, 0); bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(dst, Buffer.concat([head, jh, js, bh, Buffer.from(body)]));
console.log(`meshopt: ${b.length} -> ${total} bytes (vertex/index data ${raw} -> ${packed})`);
