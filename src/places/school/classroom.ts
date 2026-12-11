// The classroom, built in code (no school.glb yet): soft toy-like boxes using the numbers of the
// model spec in docs/places/school.md (room 10 x 8 m, origin at the middle of the floor, the
// whiteboard on the north wall, Arianna's desk in the front row, row 0 col 2).
import * as THREE from 'three';

const mat = (color: number, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough });

function box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function boardTexture() {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 280;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fdfdf8';
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#3b6fc4';
  g.font = 'bold 74px system-ui, sans-serif';
  g.fillText('Good morning!', 320, 92);
  g.fillStyle = '#e0566b';
  g.font = 'bold 54px system-ui, sans-serif';
  g.fillText('A B C   1 2 3', 320, 190);
  g.strokeStyle = '#f2c14e';
  g.lineWidth = 8;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(80, 246);
  g.bezierCurveTo(200, 222, 440, 270, 560, 240);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface Classroom {
  root: THREE.Group;
  /** where things stand (x, z) */
  spots: { arianna: [number, number]; teacher: [number, number] };
  /** classmates' chairs (x, z) */
  seats: [number, number][];
  dispose(): void;
}

export function buildClassroom(): Classroom {
  const root = new THREE.Group();
  root.name = 'classroom';
  const wallM = mat(0xfff0d6);
  const trimM = mat(0xe8a5b8);
  const floorM = mat(0xe3c391, 0.9);
  const rugM = mat(0xa7d8e8);
  const woodM = mat(0xd9a066);
  const topM = mat(0xf6d9a8);
  const chairM = [mat(0xf27d6b), mat(0x7fc8a9), mat(0x7aa7e0), mat(0xf5c453)];

  box(10, 0.1, 8, 0, -0.05, 0, floorM, root);
  // walls stand outside the rect; the south wall is left out (the camera stands there)
  box(10.3, 2.6, 0.15, 0, 1.3, -4.075, wallM, root);
  box(0.15, 2.6, 8, -5.075, 1.3, 0, wallM, root);
  box(0.15, 2.6, 8, 5.075, 1.3, 0, wallM, root);
  box(10.3, 0.35, 0.18, 0, 0.175, -4.07, trimM, root);
  box(0.18, 0.35, 8, -5.07, 0.175, 0, trimM, root);
  box(0.18, 0.35, 8, 5.07, 0.175, 0, trimM, root);
  box(10, 0.12, 0.3, 0, 0.06, 4.05, trimM, root);  // low kerb where the south wall would stand

  // whiteboard
  box(3.4, 1.6, 0.08, 0, 1.45, -3.98, mat(0xb9b9c4), root);
  const tex = boardTexture();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.set(0, 1.45, -3.93);
  face.name = 'board';
  root.add(face);
  // clock
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 28).rotateX(Math.PI / 2), mat(0xffffff, 0.4));
  clock.position.set(0, 2.35, -3.95);
  root.add(clock);
  box(0.025, 0.14, 0.02, 0, 2.39, -3.91, mat(0x4a2f3c), root);
  box(0.1, 0.025, 0.02, 0.04, 2.35, -3.91, mat(0x4a2f3c), root);

  // windows on the east wall
  for (const z of [-1.8, 1.4]) {
    box(0.06, 1.1, 1.4, 4.97, 1.5, z, mat(0xbfe6ff, 0.3), root);
    box(0.08, 0.06, 1.5, 4.96, 2.08, z, trimM, root);
    box(0.08, 0.06, 1.5, 4.96, 0.92, z, trimM, root);
  }
  // paper-chain and lights over the board (it is December)
  const bulbColors = [0xf27d6b, 0xf5c453, 0x7fc8a9, 0x7aa7e0, 0xe8a5b8];
  for (let i = 0; i < 17; i++) {
    const x = -4.3 + i * 0.54;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: bulbColors[i % bulbColors.length], toneMapped: false }));
    bulb.position.set(x, 2.5 - Math.sin((i / 16) * Math.PI) * 0.18, -3.9);
    root.add(bulb);
  }

  // teacher's desk and a globe
  box(1.2, 0.08, 0.6, -3.6, 0.72, -2.2, topM, root);
  box(1.1, 0.68, 0.5, -3.6, 0.34, -2.2, woodM, root);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat(0x7aa7e0));
  globe.position.set(-3.3, 0.9, -2.2);
  root.add(globe);

  // kid desks: 3 rows x 4 columns, a chair 0.45 south of each desk
  const seats: [number, number][] = [];
  let k = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const x = [-2.4, -0.8, 0.8, 2.4][col], z = [-0.9, 0.5, 1.9][row];
      box(0.7, 0.05, 0.5, x, 0.55, z, topM, root);
      for (const [lx, lz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) box(0.05, 0.53, 0.05, x + lx, 0.265, z + lz, woodM, root);
      const cm = chairM[k++ % chairM.length];
      box(0.4, 0.05, 0.4, x, 0.32, z + 0.45, cm, root);
      box(0.4, 0.4, 0.05, x, 0.55, z + 0.65, cm, root);
      for (const [lx, lz] of [[-0.17, 0.28], [0.17, 0.28], [-0.17, 0.62], [0.17, 0.62]]) box(0.04, 0.3, 0.04, x + lx, 0.15, z + lz, woodM, root);
      if (!(row === 0 && col === 2)) seats.push([x, z + 0.45]);
    }
  }
  // her name tag and a pencil cup
  box(0.28, 0.01, 0.12, 0.8, 0.585, -0.76, mat(0xffffff), root);
  box(0.07, 0.1, 0.07, 1.0, 0.63, -1.05, mat(0xe0566b), root);

  // cubbies along the west wall, with little bags
  box(0.4, 1.1, 3.0, -4.75, 0.55, 1.5, woodM, root);
  bulbColors.concat(bulbColors).slice(0, 9).forEach((c, i) => {
    box(0.1, 0.22, 0.26, -4.52, 0.3 + Math.floor(i / 5) * 0.5, 0.2 + (i % 5) * 0.55, mat(c), root);
  });

  // a round reading rug and a bookshelf in the north-east corner
  const rug = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.02, 32), rugM);
  rug.position.set(3.4, 0.01, -2.6);
  root.add(rug);
  box(1.2, 1.0, 0.35, 3.6, 0.5, -3.7, woodM, root);
  [0xf27d6b, 0x7fc8a9, 0xf5c453, 0x7aa7e0].forEach((c, i) => box(0.18, 0.28, 0.2, 3.25 + i * 0.25, 0.64, -3.7, mat(c), root));

  return {
    root,
    spots: { arianna: [0.8, -0.45], teacher: [-2.3, -3.1] },
    seats,
    dispose() {
      tex.dispose();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose();
      });
    },
  };
}
