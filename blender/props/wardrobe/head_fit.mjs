// Measures Arianna's hair surface for the head items (build.py reads head_surface.json).
//   node blender/props/wardrobe/head_fit.mjs        (reads public/models/arianna.glb, writes head_surface.json beside this file)
// Points are taken in the model's rest pose, converted to the build's axes (x east, y north = glTF -z, z up = glTF y), and
// binned by direction from the head centre C: for every 10 degrees of azimuth x 5 degrees of elevation the table keeps the
// farthest hair vertex (radius in metres), lightly smoothed. The items then sit on that surface instead of on an ellipsoid.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'head_surface.json');
const C = [0.0, 0.02, 0.99];                       // head centre (build axes)
const DAZ = 10, DEL = 5, EL0 = -10, EL1 = 90;      // bin sizes, lowest and highest elevation row (degrees)
const buf = fs.readFileSync(path.join(ROOT, 'public/models/arianna.glb'));
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const g = await new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
g.scene.updateMatrixWorld(true);
const pts = [];
const v = new THREE.Vector3();
g.scene.traverse((o) => {
  if (!o.isSkinnedMesh) return;
  const p = o.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
    if (v.y > 0.8) pts.push([v.x, -v.z, v.y]);
  }
});
const nAz = 360 / DAZ, nEl = (EL1 - EL0) / DEL + 1;
const R = Array.from({ length: nEl }, () => new Array(nAz).fill(0));
for (let ie = 0; ie < nEl; ie++) {
  for (let ia = 0; ia < nAz; ia++) {
    const el = EL0 + ie * DEL, az = ia * DAZ;
    let best = 0;
    for (const p of pts) {
      const dx = p[0] - C[0], dy = p[1] - C[1], dz = p[2] - C[2];
      const r = Math.hypot(dx, dy, dz);
      const pe = (Math.asin(dz / r) * 180) / Math.PI;
      if (Math.abs(pe - el) > DEL * 0.75) continue;
      if (el < 85) {
        const pa = (Math.atan2(dy, dx) * 180) / Math.PI;
        const d = Math.abs(((pa - az + 540) % 360) - 180);
        if (d > DAZ * 0.75) continue;
      }
      if (r > best) best = r;
    }
    R[ie][ia] = best;
  }
}
// the pole row has no azimuth: use the one value everywhere; smooth the rest (3 x 3 mean, azimuth wraps)
const smooth = R.map((row, ie) => row.map((_, ia) => {
  let s = 0, n = 0;
  for (let de = -1; de <= 1; de++) for (let da = -1; da <= 1; da++) {
    const e = ie + de;
    if (e < 0 || e >= nEl) continue;
    const r = R[e][(ia + da + nAz) % nAz];
    if (r > 0) { s += r; n++; }
  }
  return n ? s / n : 0;
}));
const pole = smooth[nEl - 1].reduce((a, b) => a + b, 0) / nAz;
smooth[nEl - 1] = smooth[nEl - 1].map(() => pole);
fs.writeFileSync(OUT, JSON.stringify({
  note: 'Made by head_fit.mjs from public/models/arianna.glb: hair surface radius (m) from C by azimuth (columns, deg from +x towards +y) and elevation (rows).',
  C, DAZ, DEL, EL0, r: smooth.map((row) => row.map((x) => Math.round(x * 1e4) / 1e4)),
}));
console.log('wrote', path.relative(ROOT, OUT), `${nEl} x ${nAz}`, 'points', pts.length);
