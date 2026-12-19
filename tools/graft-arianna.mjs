// Puts a newly skinned body into the game's arianna.glb: same nodes, names, sockets, rest rotations and clips; only
// the joint places (rest translations, inverse bind matrices, and the clips' translation keys by the same amount),
// the mesh and the material change. Used for the user's Tripo-made Arianna (blender/people/arianna_tripo/skin.py
// makes SKINNED.glb: her mesh with weights on an armature of the same bone names at the joints of her body).
//   node tools/graft-arianna.mjs OLD.glb SKINNED.glb OUT.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import * as THREE from 'three';

const [oldPath, skinPath, outPath] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(oldPath);
const src = await io.read(skinPath);
const root = doc.getRoot(), sroot = src.getRoot();
const buffer = root.listBuffers()[0];
const M = (a) => new THREE.Matrix4().fromArray(a);

const skin = root.listSkins()[0];
const joints = skin.listJoints();
const sskin = sroot.listSkins()[0];
const sjoints = sskin.listJoints();
const sByName = new Map(sjoints.map((n) => [n.getName(), n]));

// ---- the new rest: old world rotations, new world places (top-down so parents are done first)
const Wold = new Map(), Wnew = new Map();
for (const j of joints) Wold.set(j, M(j.getWorldMatrix()));
const depth = (n) => { let d = 0; for (let p = n.getParentNode(); p; p = p.getParentNode()) d++; return d; };
const order = [...joints].sort((a, b) => depth(a) - depth(b));
const delta = new Map();
let rotErr = 0;
for (const j of order) {
  const s = sByName.get(j.getName());
  if (!s) throw new Error(`no ${j.getName()} in ${skinPath}`);
  const pos = new THREE.Vector3().setFromMatrixPosition(M(s.getWorldMatrix()));
  const q = new THREE.Quaternion(), sc = new THREE.Vector3(), t = new THREE.Vector3();
  Wold.get(j).decompose(t, q, sc);
  const w = new THREE.Matrix4().compose(pos, q, sc);
  Wnew.set(j, w);
  const p = j.getParentNode();
  const Wp = p && Wnew.has(p) ? Wnew.get(p) : p ? M(p.getWorldMatrix()) : new THREE.Matrix4();
  const local = Wp.clone().invert().multiply(w);
  const lt = new THREE.Vector3(), lq = new THREE.Quaternion(), ls = new THREE.Vector3();
  local.decompose(lt, lq, ls);
  const oq = new THREE.Quaternion().fromArray(j.getRotation());
  rotErr = Math.max(rotErr, 1 - Math.abs(oq.dot(lq)));
  const old = new THREE.Vector3().fromArray(j.getTranslation());
  delta.set(j, lt.clone().sub(old));
  j.setTranslation(lt.toArray());
}
console.log('rest rotations kept (max 1-|dot|):', rotErr.toExponential(2));
for (const j of joints) {
  const d = delta.get(j);
  if (d.length() > 0.004) console.log(`  ${j.getName().padEnd(12)} moved ${(d.length() * 100).toFixed(1)} cm (local)`);
}

// ---- inverse bind matrices (check the old ones were plain inverses of the world rest, as Blender writes them)
const ibm = skin.getInverseBindMatrices();
const arr = ibm.getArray();
let ibmErr = 0;
joints.forEach((j, i) => {
  const was = new THREE.Matrix4().fromArray(arr, i * 16);
  const want = Wold.get(j).clone().invert();
  for (let k = 0; k < 16; k++) ibmErr = Math.max(ibmErr, Math.abs(was.elements[k] - want.elements[k]));
  Wnew.get(j).clone().invert().toArray(arr, i * 16);
});
console.log('old inverse binds = inverse world rest (max diff):', ibmErr.toExponential(2));
ibm.setArray(arr);
// and the new body: its binds must be the inverse of its armature's world rest too
let sErr = 0;
const sarr = sskin.getInverseBindMatrices().getArray();
sjoints.forEach((j, i) => {
  const was = new THREE.Matrix4().fromArray(sarr, i * 16), want = M(j.getWorldMatrix()).invert();
  for (let k = 0; k < 16; k++) sErr = Math.max(sErr, Math.abs(was.elements[k] - want.elements[k]));
});
console.log('new body binds = inverse world rest (max diff):', sErr.toExponential(2));

// ---- the clips: every translation key of a joint moves by its rest change
const jset = new Set(joints);
let keys = 0;
const seen = new Set();
for (const anim of root.listAnimations()) {
  for (const ch of anim.listChannels()) {
    const n = ch.getTargetNode();
    if (!jset.has(n) || ch.getTargetPath() !== 'translation') continue;
    const out = ch.getSampler().getOutput();
    if (seen.has(out)) continue;
    seen.add(out);
    const d = delta.get(n), a = out.getArray(), cubic = ch.getSampler().getInterpolation() === 'CUBICSPLINE';
    const stride = cubic ? 9 : 3, off = cubic ? 3 : 0;
    for (let i = 0; i + stride <= a.length; i += stride) { a[i + off] += d.x; a[i + off + 1] += d.y; a[i + off + 2] += d.z; keys++; }
    out.setArray(a);
  }
}
console.log('translation keys moved:', keys);

// ---- the mesh: her new body in place of the old one, joints remapped by name
const sprim = sroot.listMeshes()[0].listPrimitives()[0];
const smesh = sroot.listMeshes()[0];
const sNode = sroot.listNodes().find((n) => n.getMesh() === smesh);
const sm = M(sNode.getWorldMatrix());
console.log('new body mesh node world is identity:', sm.equals(new THREE.Matrix4()));
const remap = sjoints.map((n) => joints.findIndex((j) => j.getName() === n.getName()));
const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
const sj = sprim.getAttribute('JOINTS_0').getArray();
const jn = new Uint8Array(sj.length);
for (let i = 0; i < sj.length; i++) jn[i] = remap[sj[i]];
const stex = sprim.getMaterial().getBaseColorTexture();
const tex = doc.createTexture('arianna_new').setImage(stex.getImage()).setMimeType(stex.getMimeType());
const mat = doc.createMaterial('body_tex').setBaseColorTexture(tex).setMetallicFactor(0).setRoughnessFactor(0.82);
const prim = doc.createPrimitive()
  .setAttribute('POSITION', acc('VEC3', sprim.getAttribute('POSITION').getArray().slice()))
  .setAttribute('NORMAL', acc('VEC3', sprim.getAttribute('NORMAL').getArray().slice()))
  .setAttribute('TEXCOORD_0', acc('VEC2', sprim.getAttribute('TEXCOORD_0').getArray().slice()))
  .setAttribute('JOINTS_0', acc('VEC4', jn))
  .setAttribute('WEIGHTS_0', acc('VEC4', sprim.getAttribute('WEIGHTS_0').getArray().slice()))
  .setIndices(acc('SCALAR', sprim.getIndices().getArray().slice()))
  .setMaterial(mat);
const mesh = root.listMeshes()[0];
for (const p of mesh.listPrimitives()) { mesh.removePrimitive(p); p.dispose(); }
mesh.addPrimitive(prim);
await doc.transform(prune({ keepLeaves: true }));   // keepLeaves: the socket empties stay
await io.write(outPath, doc);
console.log('wrote', outPath, 'verts', prim.getAttribute('POSITION').getCount());
