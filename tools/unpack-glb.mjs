// Unpacks a compressed GLB (meshopt, quantized: e.g. an AI-made model) into a plain one Blender can import.
//   node tools/unpack-glb.mjs IN.glb OUT.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(process.argv[2]);
await doc.transform(dequantize());
for (const e of doc.getRoot().listExtensionsUsed()) e.dispose();
await io.write(process.argv[3], doc);
const tex = doc.getRoot().listTextures()[0];
console.log('texture', tex?.getMimeType(), tex?.getSize());
