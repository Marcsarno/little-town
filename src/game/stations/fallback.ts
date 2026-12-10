// Provisional station spots, used only while house.json has no entry for a station (the house
// helper adds the real `stations` array). Picked next to the matching furniture of the current
// house; the stand spot is moved to the nearest free floor at run time.
import type { StationEntry, StationId } from './types';

const N = Math.PI;          // facing north (-z)
const E = Math.PI / 2;      // facing east (+x)
const W = -Math.PI / 2;     // facing west (-x)

export const FALLBACK: Record<StationId, StationEntry> = {
  cook:   { id: 'cook',   room: 'kitchen',  pos: [6.7, -4.75],  yaw: N, focus: [6.7, 0.86, -5.45],  radius: 0.9 },
  dishes: { id: 'dishes', room: 'kitchen',  pos: [5.15, -4.75], yaw: N, focus: [5.15, 0.86, -5.45], radius: 0.9 },
  feed:   { id: 'feed',   room: 'kitchen',  pos: [6.75, -1.1],  yaw: E, focus: [7.4, 0.1, -1.1],    radius: 0.9 },
  bed:    { id: 'bed',    room: 'bedroom',  pos: [-4.2, -4.5],  yaw: W, focus: [-5.1, 0.5, -4.8],   radius: 0.9 },
  tidy:   { id: 'tidy',   room: 'bedroom',  pos: [-4.15, -2.45], yaw: E, focus: [-3.55, 0.3, -2.45], radius: 0.9 },
  teeth:  { id: 'teeth',  room: 'bathroom', pos: [-6.85, 3.25], yaw: W, focus: [-7.55, 0.86, 3.25], radius: 0.9 },
  bath:   { id: 'bath',   room: 'bathroom', pos: [-6.6, 1.45],  yaw: W, focus: [-7.4, 0.45, 1.45],  radius: 0.9 },
  mop:    { id: 'mop',    room: 'hall',     pos: [-3.55, 2.55], yaw: E, focus: [-2.85, 0.05, 2.55], radius: 0.9 },
  tree:   { id: 'tree',   room: 'living',   pos: [2.05, -3.15], yaw: N, focus: [2.05, 0.95, -4.4],  radius: 0.9 },
  piano:  { id: 'piano',  room: 'playroom', pos: [2.25, 3.1],   yaw: E, focus: [2.9, 0.45, 3.1],    radius: 0.9 },
  water:  { id: 'water',  room: 'yard',     pos: [11.0, 1.55],  yaw: E, focus: [11.7, 0.3, 1.55],   radius: 0.9 },
  swing:  { id: 'swing',  room: 'yard',     pos: [9.3, 5.0],    yaw: N, focus: [9.3, 1.0, 4.4],     radius: 0.9 },
  fetch:  { id: 'fetch',  room: 'yard',     pos: [9.3, 2.7],    yaw: N, focus: [9.3, 0.3, 1.1],     radius: 0.9 },
};
