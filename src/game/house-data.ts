// The house.json sidecar (docs/CONTRACTS.md). The grey-box house produces exactly this shape too.

export type Vec3 = [number, number, number];
/** [x, y, z, yaw] */
export type Spawn = [number, number, number, number];

export interface BoxCollider { t: 'box'; x: number; z: number; w: number; d: number; rot: number }
export interface CircleCollider { t: 'circle'; x: number; z: number; r: number }
export type Collider = BoxCollider | CircleCollider;

export interface Room { id: string; name: string; rect: [number, number, number, number] }

export interface ElfSpot { id: string; room: string; pos: Vec3; yaw: number; pose: string; hint: string }
export interface SquishySpot { id: string; room: string; pos: Vec3 }
export interface Door { id: string; pos: [number, number]; to: string }

export interface HouseData {
  rooms: Room[];
  colliders: Collider[];
  spawns: Record<string, Spawn>;
  elfSpots: ElfSpot[];
  squishySpots: SquishySpot[];
  doors: Door[];
}

/** The room a point is in (first match), or null outside every room. */
export function roomAt(data: HouseData, x: number, z: number): Room | null {
  for (const r of data.rooms) {
    const [x0, z0, x1, z1] = r.rect;
    if (x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && z >= Math.min(z0, z1) && z <= Math.max(z0, z1)) return r;
  }
  return null;
}

/** Union of all room rectangles: [minX, minZ, maxX, maxZ]. */
export function houseBounds(data: HouseData): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of data.rooms) {
    const [x0, z0, x1, z1] = r.rect;
    a = Math.min(a, x0, x1); b = Math.min(b, z0, z1);
    c = Math.max(c, x0, x1); d = Math.max(d, z0, z1);
  }
  return [a, b, c, d];
}

/** Checks the parts the game relies on; returns a list of problems (empty = fine). */
export function validateHouse(data: Partial<HouseData>): string[] {
  const out: string[] = [];
  if (!Array.isArray(data.rooms) || !data.rooms.length) out.push('rooms missing');
  if (!Array.isArray(data.colliders)) out.push('colliders missing');
  if (!data.spawns || !data.spawns.bed) out.push('spawns.bed missing');
  if (!Array.isArray(data.elfSpots) || data.elfSpots.length < 1) out.push('elfSpots missing');
  if (!Array.isArray(data.squishySpots) || data.squishySpots.length < 3) out.push('fewer than 3 squishySpots');
  return out;
}

/** Gumdrop's still poses (docs/CONTRACTS.md). */
export const ELF_POSES = ['pose_sit', 'pose_hang', 'pose_lie', 'pose_peek', 'pose_handstand', 'pose_wave'];

/** Things the house contract asks for that the game can live without (reported, not fatal). */
export function contractNotes(data: HouseData): string[] {
  const out: string[] = [];
  if (data.elfSpots.length < 14) out.push(`only ${data.elfSpots.length} elf spots (contract: at least 14)`);
  if (data.squishySpots.length < 16) out.push(`only ${data.squishySpots.length} squishy spots (contract: at least 16)`);
  const odd = data.elfSpots.filter((s) => !ELF_POSES.includes(s.pose)).map((s) => `${s.id}: ${s.pose}`);
  if (odd.length) out.push(`unknown elf poses (${odd.join(', ')})`);
  for (const k of ['bed', 'front_door', 'garage', 'dog_bed']) if (!data.spawns[k]) out.push(`spawn "${k}" missing`);
  return out;
}
