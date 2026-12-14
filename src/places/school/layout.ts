// The school's layout: `models/school.json` when it is there, else the same numbers built in (the
// grey-box classroom and playground use them). docs/places/school.md has the spec.
import type { Collider } from '../../game/house-data';

/** [x, y, z, yaw] (yaw 0 = facing +Z, south). */
export type Spawn = [number, number, number, number];

export interface SchoolLayout {
  rooms: { id: string; name: string; rect: [number, number, number, number] }[];
  colliders: Collider[];
  spawns: Record<string, Spawn>;
  seats: { id: string; pos: [number, number]; yaw: number }[];
  board: { center: [number, number, number]; w: number; h: number };
  /** Points on the slide's surface, top to bottom. */
  slidePath: [number, number, number][];
  /** Swing seats: object name, pivot (top bar), seat surface height, the sit empty. */
  swings: { id: string; pivot: [number, number, number]; seat: number; sit: string }[];
  /** Hopscotch squares 1..10 (x, z). */
  hopscotch: [number, number][];
}

const SPAWNS: Record<string, Spawn> = {
  door: [3.5, 0, 3.4, Math.PI],
  desk_arianna: [0.8, 0, -0.45, Math.PI],
  desk_arianna_stand: [1.6, 0, -0.45, Math.PI],
  teacher_spot: [-2.3, 0, -3.1, 0],
  playground_spawn: [30, 0, 5.5, Math.PI],
  jump_spot: [30, 0, -1.5, 0],
  rope_end_l: [28.2, 0, -1.5, Math.PI / 2],
  rope_end_r: [31.8, 0, -1.5, -Math.PI / 2],
  slide_top: [24, 0.95, -4.4, 0],
  slide_bottom: [24, 0, -2.6, 0],
  seat_swing_0: [35.4, 0.344, -4.5, 0],
  seat_swing_1: [36.6, 0.344, -4.5, 0],
  kick_spot: [36.8, 0, 0, Math.PI / 2],
};

function slidePath(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const z = -4.35 + t * 1.3;
    const y = 0.22 + 0.74 * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, t * 1.15)));
    out.push([24, y, z]);
  }
  return out;
}

const HOPS: [number, number][] = [[25, 4.275], [25, 3.825], [25, 3.375], [24.775, 2.925], [25.225, 2.925], [25, 2.475], [24.775, 2.025], [25.225, 2.025], [25, 1.575], [25, 1.125]];

function greyColliders(): Collider[] {
  const c: Collider[] = [
    { t: 'box', x: 0, z: -4.075, w: 10.3, d: 0.15, rot: 0 },
    { t: 'box', x: -5.075, z: 0, w: 0.15, d: 8.3, rot: 0 },
    { t: 'box', x: 5.075, z: 0, w: 0.15, d: 8.3, rot: 0 },
    { t: 'box', x: -3.6, z: -2.2, w: 1.2, d: 0.6, rot: 0 },
  ];
  for (const z of [-0.9, 0.5, 1.9]) for (const x of [-2.4, -0.8, 0.8, 2.4]) c.push({ t: 'box', x, z: z + 0.22, w: 0.7, d: 0.95, rot: 0 });
  // the playground: fence, slide, swing posts, the goal, monkey-bar posts
  c.push({ t: 'box', x: 30, z: -7.1, w: 20.4, d: 0.15, rot: 0 }, { t: 'box', x: 30, z: 7.1, w: 20.4, d: 0.15, rot: 0 });
  c.push({ t: 'box', x: 19.9, z: 0, w: 0.15, d: 14.4, rot: 0 }, { t: 'box', x: 40.1, z: 0, w: 0.15, d: 14.4, rot: 0 });
  c.push({ t: 'box', x: 24, z: -4.2, w: 0.8, d: 2.2, rot: 0 });
  for (const x of [34.8, 37.2]) for (const z of [-5.1, -3.9]) c.push({ t: 'circle', x, z, r: 0.12 });
  c.push({ t: 'box', x: 39.1, z: 0, w: 0.9, d: 2.4, rot: 0 });
  for (const x of [34.3, 36.7]) c.push({ t: 'circle', x, z: 3.9, r: 0.12 });
  return c;
}

/** The built-in numbers (no school.json): exactly the spec. */
export function defaultLayout(): SchoolLayout {
  const seats: SchoolLayout['seats'] = [];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
    if (row === 0 && col === 2) continue;
    seats.push({ id: `seat_${row}_${col}`, pos: [[-2.4, -0.8, 0.8, 2.4][col], [-0.9, 0.5, 1.9][row] + 0.45], yaw: Math.PI });
  }
  return {
    rooms: [{ id: 'classroom', name: 'Classroom', rect: [-5, -4, 5, 4] }, { id: 'playground', name: 'Playground', rect: [20, -7, 40, 7] }],
    colliders: greyColliders(),
    spawns: { ...SPAWNS },
    seats,
    board: { center: [0, 1.45, -3.9], w: 3.2, h: 1.4 },
    slidePath: slidePath(),
    swings: [
      { id: 'swing_seat_0', pivot: [35.4, 2, -4.5], seat: 0.344, sit: 'seat_swing_0' },
      { id: 'swing_seat_1', pivot: [36.6, 2, -4.5], seat: 0.344, sit: 'seat_swing_1' },
    ],
    hopscotch: HOPS.map((h) => [...h] as [number, number]),
  };
}

const REQUIRED = ['desk_arianna', 'teacher_spot', 'playground_spawn', 'slide_top', 'slide_bottom', 'seat_swing_0', 'seat_swing_1', 'kick_spot'];

/** Read school.json over the defaults; returns the problems that make it unusable (empty = fine). */
export function readLayout(json: Partial<SchoolLayout> | null): { layout: SchoolLayout; problems: string[] } {
  const d = defaultLayout();
  if (!json) return { layout: d, problems: ['school.json is missing'] };
  const problems: string[] = [];
  const spawns = { ...d.spawns, ...(json.spawns ?? {}) };
  for (const k of REQUIRED) if (!json.spawns?.[k]) problems.push(`spawn "${k}" is missing (using the spec's)`);
  if (!Array.isArray(json.colliders)) problems.push('no colliders');
  return {
    layout: {
      rooms: json.rooms ?? d.rooms,
      colliders: Array.isArray(json.colliders) ? json.colliders : d.colliders,
      spawns,
      seats: Array.isArray(json.seats) && json.seats.length ? json.seats : d.seats,
      board: json.board ?? d.board,
      slidePath: Array.isArray(json.slidePath) && json.slidePath.length > 2 ? json.slidePath : d.slidePath,
      swings: Array.isArray(json.swings) && json.swings.length >= 2 ? json.swings : d.swings,
      hopscotch: Array.isArray(json.hopscotch) && json.hopscotch.length === 10 ? json.hopscotch : d.hopscotch,
    },
    problems,
  };
}
