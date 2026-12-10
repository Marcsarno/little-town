// A built-in grey-box house (plain boxes) used until public/models/house.glb exists. It follows the
// house contract: walls that would hide a room from the south camera are split into stub_* (0.25 m,
// shown) and cut_* (hidden by the game), furniture is named and pokeable, and it produces the same
// house.json shape (rooms, colliders, spawns, elf spots, squishy spots, doors).
import * as THREE from 'three';
import type { Collider, ElfSpot, HouseData, Room, SquishySpot } from './house-data';

const WALL_H = 2.4;
const STUB_H = 0.25;
const T = 0.15;          // wall thickness
const DOOR = 1.1;        // door gap width

const C = {
  wall: 0xfbf1e4, stub: 0xe9d6c2, fence: 0xf7e6cf,
  bedroom: 0xdccbf0, bathroom: 0xc8eae1, kitchen: 0xf4e4c4, living: 0xe6be93, hallway: 0xebd3b5, garage: 0xcfcac5, backyard: 0xa3d57e,
  lawn: 0xb5dc8f,
};

const ROOMS: Room[] = [
  { id: 'bedroom', name: "Arianna's room", rect: [-8, -6, -2, 0] },
  { id: 'bathroom', name: 'Bathroom', rect: [-2, -6, 2, -2] },
  { id: 'kitchen', name: 'Kitchen', rect: [2, -6, 8, 0] },
  { id: 'living', name: 'Living room', rect: [-8, 0, -2, 6] },
  { id: 'hallway', name: 'Hallway', rect: [-2, -2, 2, 6] },
  { id: 'garage', name: 'Garage', rect: [2, 0, 8, 6] },
  { id: 'backyard', name: 'Backyard', rect: [-8, -10, 8, -6] },
];

interface Furniture {
  name: string;
  x: number; z: number; w: number; d: number; h: number;
  color: number;
  rot?: number;
  round?: boolean;   // circle collider (r = w / 2) and a cylinder mesh
  solid?: boolean;   // false: no collider (rugs, the dog bed)
}

const FURNITURE: Furniture[] = [
  // bedroom
  { name: 'bed', x: -6.9, z: -4.6, w: 1.1, d: 2.0, h: 0.4, color: 0xf5a8c0 },
  { name: 'pillow', x: -6.9, z: -5.35, w: 0.8, d: 0.35, h: 0.52, color: 0xffffff, solid: false },
  { name: 'desk', x: -3.0, z: -5.55, w: 1.2, d: 0.6, h: 0.62, color: 0xf6d37a },
  { name: 'toy_chest', x: -4.6, z: -5.6, w: 0.8, d: 0.5, h: 0.45, color: 0x8fc7f0 },
  { name: 'dresser', x: -7.65, z: -1.2, w: 0.6, d: 1.0, h: 0.9, color: 0xf2b88c },
  { name: 'rug_bedroom', x: -4.6, z: -2.8, w: 2.2, d: 1.5, h: 0.01, color: 0xf3d2ea, solid: false },
  // living room
  { name: 'tv_stand', x: -7.7, z: 3.0, w: 0.5, d: 1.6, h: 0.5, color: 0x9a7a62 },
  { name: 'couch', x: -4.6, z: 3.0, w: 0.9, d: 2.2, h: 0.5, color: 0x6fb0a6 },
  { name: 'coffee_table', x: -6.0, z: 3.0, w: 0.8, d: 0.8, h: 0.4, color: 0xc99a6e, round: true },
  { name: 'christmas_tree', x: -3.0, z: 5.2, w: 1.1, d: 1.1, h: 2.0, color: 0x3f9a5a, round: true },
  { name: 'armchair', x: -7.2, z: 5.2, w: 0.9, d: 0.9, h: 0.45, color: 0xe58f7e },
  { name: 'dog_bed', x: -3.2, z: 1.0, w: 0.8, d: 0.6, h: 0.12, color: 0xd9624f, solid: false },
  // kitchen
  { name: 'counter', x: 3.3, z: -5.6, w: 2.4, d: 0.6, h: 0.78, color: 0xf7f2ea },
  { name: 'counter_east', x: 7.65, z: -3.6, w: 0.6, d: 2.6, h: 0.78, color: 0xf7f2ea },
  { name: 'fridge', x: 7.5, z: -5.55, w: 0.75, d: 0.7, h: 1.7, color: 0xdfeef5 },
  { name: 'kitchen_table', x: 4.8, z: -2.6, w: 1.2, d: 1.2, h: 0.62, color: 0xe0b07c, round: true },
  { name: 'chair_west', x: 3.95, z: -2.6, w: 0.44, d: 0.44, h: 0.4, color: 0xf09a6a, round: true },
  { name: 'chair_east', x: 5.65, z: -2.6, w: 0.44, d: 0.44, h: 0.4, color: 0xf09a6a, round: true },
  // bathroom
  { name: 'bathtub', x: -1.05, z: -5.2, w: 1.6, d: 0.75, h: 0.5, color: 0xffffff },
  { name: 'sink', x: 1.5, z: -5.6, w: 0.6, d: 0.45, h: 0.8, color: 0xffffff },
  { name: 'toilet', x: 1.55, z: -3.8, w: 0.45, d: 0.65, h: 0.45, color: 0xffffff },
  // hallway
  { name: 'shoe_bench', x: 1.6, z: 5.0, w: 0.45, d: 1.0, h: 0.45, color: 0xb98d68 },
  { name: 'coat_rack', x: -1.55, z: 5.5, w: 0.4, d: 0.4, h: 1.6, color: 0x8a6a52, round: true },
  { name: 'plant', x: -1.5, z: 0.8, w: 0.5, d: 0.5, h: 0.8, color: 0x5fae62, round: true },
  // garage
  { name: 'kid_car', x: 5.0, z: 3.5, w: 1.0, d: 1.6, h: 0.7, color: 0xf27fae },
  { name: 'workbench', x: 7.6, z: 2.0, w: 0.6, d: 1.8, h: 0.85, color: 0xb3896a },
  { name: 'shelf', x: 5.0, z: 0.4, w: 2.0, d: 0.45, h: 1.4, color: 0x9ab0c0 },
  // backyard
  { name: 'doghouse', x: -6.0, z: -8.5, w: 1.0, d: 0.9, h: 0.9, color: 0xd9624f },
  { name: 'tree', x: 1.5, z: -8.6, w: 0.9, d: 0.9, h: 2.6, color: 0x4d9b4a, round: true },
  { name: 'slide', x: 5.5, z: -8.6, w: 0.7, d: 1.8, h: 1.2, color: 0xf6c344, rot: 0.3 },
  { name: 'flower_bed', x: -2.5, z: -9.6, w: 2.0, d: 0.4, h: 0.3, color: 0xe889b5 },
];

const P = Math.PI;
const ELF_SPOTS: ElfSpot[] = [
  { id: 'bed_pillow', room: 'bedroom', pos: [-6.9, 0.52, -5.2], yaw: 0, pose: 'pose_lie', hint: 'Somebody needed a nap...' },
  { id: 'desk', room: 'bedroom', pos: [-3.0, 0.62, -5.55], yaw: 0, pose: 'pose_sit', hint: 'Time for homework!' },
  { id: 'toy_chest', room: 'bedroom', pos: [-4.6, 0.45, -5.6], yaw: 0, pose: 'pose_peek', hint: 'I wanted to play with your toys!' },
  { id: 'dresser', room: 'bedroom', pos: [-7.65, 0.9, -1.2], yaw: P / 2, pose: 'pose_handstand', hint: 'Look at my handstand!' },
  { id: 'couch_arm', room: 'living', pos: [-4.6, 0.5, 2.1], yaw: P / 2, pose: 'pose_sit', hint: 'This couch is so comfy.' },
  { id: 'christmas_tree', room: 'living', pos: [-3.0, 1.0, 4.65], yaw: 0, pose: 'pose_hang', hint: 'Hanging out with the ornaments!' },
  { id: 'tv_stand', room: 'living', pos: [-7.7, 0.5, 3.0], yaw: P / 2, pose: 'pose_wave', hint: 'Is it cartoon time yet?' },
  { id: 'armchair', room: 'living', pos: [-7.2, 0.45, 5.2], yaw: P / 4, pose: 'pose_lie', hint: 'Just resting my elf feet.' },
  { id: 'fridge_top', room: 'kitchen', pos: [7.5, 1.7, -5.55], yaw: 0, pose: 'pose_sit', hint: 'Somebody likes snacks...' },
  { id: 'cereal_counter', room: 'kitchen', pos: [3.3, 0.78, -5.6], yaw: 0, pose: 'pose_peek', hint: 'Somebody likes cereal...' },
  { id: 'kitchen_table', room: 'kitchen', pos: [4.8, 0.62, -2.6], yaw: 0, pose: 'pose_handstand', hint: 'Breakfast acrobatics!' },
  { id: 'bathtub', room: 'bathroom', pos: [-1.05, 0.25, -5.2], yaw: P / 2, pose: 'pose_lie', hint: 'Rub-a-dub-dub!' },
  { id: 'sink', room: 'bathroom', pos: [1.5, 0.8, -5.6], yaw: 0, pose: 'pose_sit', hint: "Don't forget to brush your teeth!" },
  { id: 'coat_rack', room: 'hallway', pos: [-1.55, 1.3, 5.3], yaw: 0, pose: 'pose_hang', hint: 'Hanging around by the door.' },
  { id: 'shoe_bench', room: 'hallway', pos: [1.6, 0.45, 5.0], yaw: -P / 2, pose: 'pose_peek', hint: 'Whose shoes are these?' },
  { id: 'kid_car', room: 'garage', pos: [5.0, 0.5, 3.5], yaw: 0, pose: 'pose_wave', hint: 'Can I drive today?' },
  { id: 'workbench', room: 'garage', pos: [7.6, 0.85, 2.0], yaw: -P / 2, pose: 'pose_sit', hint: 'Fixing toys like Santa!' },
  { id: 'doghouse', room: 'backyard', pos: [-6.0, 0.9, -8.5], yaw: 0, pose: 'pose_sit', hint: "Baxter's house has a roof seat!" },
  { id: 'tree', room: 'backyard', pos: [1.5, 1.3, -8.15], yaw: 0, pose: 'pose_hang', hint: 'Swinging in the tree!' },
  { id: 'slide', room: 'backyard', pos: [5.5, 1.2, -9.1], yaw: 0, pose: 'pose_wave', hint: 'Wheee, the slide!' },
];

const SQUISHY_SPOTS: SquishySpot[] = [
  { id: 'bedroom_rug', room: 'bedroom', pos: [-4.6, 0, -2.8] },
  { id: 'by_bed', room: 'bedroom', pos: [-6.9, 0, -3.2] },
  { id: 'by_desk', room: 'bedroom', pos: [-2.6, 0, -4.6] },
  { id: 'behind_couch', room: 'living', pos: [-3.6, 0, 3.0] },
  { id: 'by_tree', room: 'living', pos: [-3.9, 0, 5.3] },
  { id: 'living_rug', room: 'living', pos: [-6.0, 0, 1.6] },
  { id: 'tv_corner', room: 'living', pos: [-7.4, 0, 0.6] },
  { id: 'kitchen_corner', room: 'kitchen', pos: [2.6, 0, -0.6] },
  { id: 'by_fridge', room: 'kitchen', pos: [6.6, 0, -5.4] },
  { id: 'under_table', room: 'kitchen', pos: [4.8, 0, -1.5] },
  { id: 'bath_mat', room: 'bathroom', pos: [0.0, 0, -4.0] },
  { id: 'hallway_rug', room: 'hallway', pos: [0.0, 0, 2.0] },
  { id: 'by_front_door', room: 'hallway', pos: [-0.9, 0, 5.5] },
  { id: 'garage_corner', room: 'garage', pos: [2.6, 0, 5.4] },
  { id: 'yard_grass', room: 'backyard', pos: [-3.5, 0, -8.0] },
  { id: 'by_doghouse', room: 'backyard', pos: [-4.8, 0, -8.5] },
];

export function buildGreyboxHouse(): { root: THREE.Group; data: HouseData } {
  const root = new THREE.Group();
  root.name = 'house_greybox';
  const colliders: Collider[] = [];
  const box = (name: string, color: number, w: number, h: number, d: number, x: number, y: number, z: number, rot = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    m.name = name;
    m.position.set(x, y + h / 2, z);
    m.rotation.y = rot;
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  // ground outside, then floors
  const lawn = box('ground', C.lawn, 40, 0.02, 34, 0, -0.06, -2);
  lawn.castShadow = false;
  for (const r of ROOMS) {
    const [x0, z0, x1, z1] = r.rect;
    const f = box('floor_' + r.id, C[r.id as keyof typeof C], x1 - x0, 0.04, z1 - z0, (x0 + x1) / 2, -0.04, (z0 + z1) / 2);
    f.castShadow = false;
  }

  // walls along X (they would hide the room north of them): stub + cut
  const wallX = (id: string, z: number, x0: number, x1: number, gaps: number[], h = WALL_H, split = true) => {
    const cuts = [x0, ...gaps.flatMap((g) => [g - DOOR / 2, g + DOOR / 2]), x1];
    for (let k = 0; k < cuts.length; k += 2) {
      const a = cuts[k], b = cuts[k + 1], w = b - a, cx = (a + b) / 2;
      if (w <= 0.01) continue;
      const n = `${id}_${k / 2}`;
      if (split) {
        box('stub_' + n, C.stub, w, STUB_H, T, cx, 0, z);
        box('cut_' + n, C.wall, w, h - STUB_H, T, cx, STUB_H, z);
      } else box('wall_' + n, C.fence, w, h, T, cx, 0, z);
      colliders.push({ t: 'box', x: cx, z, w, d: T, rot: 0 });
    }
  };
  // walls along Z (seen edge-on from the south): plain walls
  const wallZ = (id: string, x: number, z0: number, z1: number, gaps: number[], h = WALL_H) => {
    const cuts = [z0, ...gaps.flatMap((g) => [g - DOOR / 2, g + DOOR / 2]), z1];
    for (let k = 0; k < cuts.length; k += 2) {
      const a = cuts[k], b = cuts[k + 1], d = b - a, cz = (a + b) / 2;
      if (d <= 0.01) continue;
      box(`wall_${id}_${k / 2}`, h < 1.5 ? C.fence : C.wall, T, h, d, x, 0, cz);
      colliders.push({ t: 'box', x, z: cz, w: T, d, rot: 0 });
    }
  };
  wallX('south', 6, -8.075, 8.075, []);
  wallX('bed_living', 0, -8, -2, [-5]);
  wallX('kitchen_garage', 0, 2, 8, []);
  wallX('bath_hall', -2, -2, 2, [0]);
  wallX('north', -6, -8.075, 8.075, [5]);
  wallX('fence_north', -10, -8.075, 8.075, [], 0.9, false);
  wallZ('west', -8, -6, 6, []);
  wallZ('east', 8, -6, 6, []);
  wallZ('mid_west', -2, -6, 6, [-1, 3]);
  wallZ('mid_east', 2, -6, 6, [-1, 3]);
  wallZ('fence_west', -8, -10, -6, [], 0.9);
  wallZ('fence_east', 8, -10, -6, [], 0.9);
  // the front door (closed: the town comes later) sits on the stub line
  box('front_door', 0x5aa0d8, DOOR - 0.1, STUB_H + 0.02, T + 0.04, 0, 0, 6).userData.poke = 1;

  for (const f of FURNITURE) {
    let m: THREE.Mesh;
    if (f.round) {
      const geo = f.name.endsWith('tree') ? new THREE.ConeGeometry(f.w / 2, f.h, 24) : new THREE.CylinderGeometry(f.w / 2, f.w / 2, f.h, 24);
      m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.8 }));
      m.name = f.name;
      m.position.set(f.x, f.h / 2, f.z);
      m.castShadow = m.receiveShadow = true;
      root.add(m);
    } else m = box(f.name, f.color, f.w, f.h, f.d, f.x, 0, f.z, f.rot ?? 0);
    if (f.h > 0.02) m.userData.poke = 1;
    if (f.solid === false) continue;
    colliders.push(f.round ? { t: 'circle', x: f.x, z: f.z, r: f.w / 2 } : { t: 'box', x: f.x, z: f.z, w: f.w, d: f.d, rot: f.rot ?? 0 });
  }

  const data: HouseData = {
    rooms: ROOMS,
    colliders,
    spawns: {
      bed: [-5.9, 0, -4.4, 0],
      front_door: [0, 0, 5.3, P],
      garage: [4.0, 0, 3.5, 0],
      dog_bed: [-3.2, 0, 1.0, 0],
    },
    elfSpots: ELF_SPOTS,
    squishySpots: SQUISHY_SPOTS,
    doors: [{ id: 'front', pos: [0, 6], to: 'town' }],
  };
  return { root, data };
}
