// Page for tools/export-character.mjs: builds one character's own clips + the clip pack fitted to its body
// (the same tracks the game plays) and exports them as one binary glTF. Not part of the game.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { loadModel } from '../core/models';
import { loadClipPack } from '../game/clip-pack';

async function run(name: string) {
  const asset = await loadModel(name);
  if (!asset) throw new Error('no model ' + name);
  const pack = await loadClipPack();
  if (!pack) throw new Error('no clip pack');
  const height = asset.sidecar?.height ?? 1.2;
  const own = asset.animations.map((a) => { const c = a.clone(); c.name = a.name.split('|').pop()!; return c; });
  const fitted = pack.clipsFor(asset.scene, height, name) ?? [];
  const ownNames = new Set(own.map((c) => c.name));
  const clips = [...own, ...fitted.filter((c) => !ownNames.has(c.name))];
  const bad = clips.flatMap((c) => c.tracks.filter((t) => !/\.(position|quaternion|scale)$/.test(t.name)).map((t) => c.name + ':' + t.name));
  if (bad.length) throw new Error('non TRS tracks: ' + bad.join(','));
  const buf = (await new GLTFExporter().parseAsync(asset.scene, { binary: true, animations: clips, onlyVisible: false })) as ArrayBuffer;
  let s = '';
  const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return { b64: btoa(s), own: own.length, pack: fitted.length, total: clips.length };
}
(window as unknown as { exportCharacter: typeof run }).exportCharacter = run;
(window as unknown as { ready: boolean }).ready = true;
