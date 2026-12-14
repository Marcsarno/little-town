// The school's two areas in one object: school.glb (classroom at the origin, playground 30 m east)
// with its sidecar, or the grey-box classroom + playground built in code with the spec's numbers.
// Walls that would hide a room from the south camera are split stub_* / cut_* (docs/CONTRACTS.md):
// cut_* are hidden here. The board's face gets the board canvas.
import * as THREE from 'three';
import { cloneModel, loadJson, modelStatus, type ModelAsset } from '../../core/models';
import { Board } from './board';
import { buildClassroom, type Classroom } from './classroom';
import { readLayout, defaultLayout, type SchoolLayout, type Spawn } from './layout';
import { buildPlayground } from './playground';

export interface Room {
  root: THREE.Object3D;
  /** true: school.glb; false: the grey-box. */
  real: boolean;
  layout: SchoolLayout;
  board: Board;
  bell: THREE.Object3D | null;
  /** The swing seats' pivot objects (they turn about their local X), in layout.swings order. */
  swings: THREE.Object3D[];
  /** The ball on the playground (origin at its bottom), if any. */
  ball: THREE.Object3D | null;
  /** Names of the hidden cut_* walls. */
  cut: string[];
  spawn(name: string): Spawn;
  /** Height of the sitting surface of the chair at (x, z) (a ray down onto it), or `fallback`. */
  chairTop(x: number, z: number, fallback?: number): number;
  dispose(): void;
}

const BALL_R = 0.11;
export { BALL_R };

export async function loadRoom(asset: ModelAsset | null): Promise<Room> {
  const board = new Board(false);
  let root: THREE.Object3D;
  let layout: SchoolLayout;
  let grey: Classroom | null = null;
  let real = false;
  if (asset) {
    const json = await loadJson<Partial<SchoolLayout>>('school.json');
    const r = readLayout(json);
    for (const p of r.problems) console.warn('[art] school.json: ' + p);
    layout = r.layout;
    root = cloneModel(asset);
    real = true;
  } else {
    modelStatus.school = 'placeholder';
    layout = defaultLayout();
    board.texture.flipY = true;
    grey = buildClassroom(board.texture);
    root = new THREE.Group();
    root.add(grey.root, buildPlayground(layout));
  }
  root.updateMatrixWorld(true);
  const cut: string[] = [];
  root.traverse((o) => {
    if (o.name.startsWith('cut_')) { o.visible = false; cut.push(o.name); }
  });
  // the board canvas on the model's board_face material
  if (real) {
    let found = false;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mm, i) => {
        if (mm.name !== 'board_face') return;
        const basic = new THREE.MeshBasicMaterial({ map: board.texture, toneMapped: false, name: 'board_face' });
        if (Array.isArray(m.material)) m.material[i] = basic;
        else m.material = basic;
        found = true;
      });
    });
    if (!found) console.warn('[art] school.glb: no board_face material; the board stays blank');
  }
  const swings = layout.swings.map((s) => root.getObjectByName(s.id) ?? new THREE.Group());
  const ray = new THREE.Raycaster();
  return {
    root, real, layout, board, swings, cut,
    bell: root.getObjectByName('bell') ?? null,
    ball: root.getObjectByName('ball') ?? null,
    spawn: (name) => layout.spawns[name] ?? defaultLayout().spawns[name] ?? [0, 0, 0, 0],
    chairTop(x, z, fallback = 0.26) {
      ray.set(new THREE.Vector3(x, 0.6, z), new THREE.Vector3(0, -1, 0));
      ray.far = 0.58;
      const hit = ray.intersectObject(root, true).find((h) => (h.object as THREE.Mesh).isMesh && h.object.visible);
      return hit ? hit.point.y : fallback;
    },
    dispose() {
      board.dispose();
      grey?.dispose();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || real) return;
        m.geometry.dispose();
      });
    },
  };
}
