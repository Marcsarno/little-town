// Pierogi with Babcia (docs/PIEROGI.md): the snore quest's cooking step, a long quest-only station at the kitchen's
// baking island and then the stove. Arianna stands on a step stool; Babcia works beside her and does the hot steps.
// Chapters: the filling, the dough, rolling it out and through Babcia's roller, cutting rounds with a glass, filling
// folding and pinching, boiling until they float, frying golden, sour cream and dill. Every gesture is one of the
// station runner's (tap, rub, swipe, hold), the one big button does each step too, and nothing can go wrong.
//
// How it moves: the things are moved by code (the masher goes down, the pin rolls, the crank turns) and the hands
// follow them (reach.ts puts the middle of each mitten on its grip after the clip has posed the body).
import * as THREE from 'three';
import { audio } from '../../../core/audio';
import { cloneModel, loadModel, type ModelAsset } from '../../../core/models';
import type { Family, QuestPose } from '../../family';
import { arcPoint, setWorldPos, worldPos } from '../../stations/kit';
import { boing, popIn, popOut } from '../../stations/moves';
import type { Activity, ActivityCtx, Step, StationEntry, StationId, TouchApi } from '../../stations/types';
import type { Who } from '../types';
import { DoughBall, FlourHeap, Filling, FoldRound, Pinches, RolledRound, Sheet, Steam } from './dough';
import { Reach } from './reach';

/** What the quest gives the station. */
export interface PierogiHooks {
  family(): Family | null;
  /** A line over someone's head that goes on its own (HomeQuests.say). */
  say(who: Who, text: string, secs?: number): void;
  /** A quest prop by name (the plate the quest's next step carries). */
  prop(name: string): THREE.Object3D;
}

// ------------------------------------------------------------------ the kitchen, in world metres
/** The island's worktop (the house's kitchen_island; measured again at run time). */
const TOP = 0.78;
const STOOL_H = 0.26;
/** Arianna's spot at the island (on her stool), facing north (-z). */
export const PIEROGI_ENTRY: StationEntry = { id: 'pierogi', room: 'kitchen', pos: [5.62, -0.58], yaw: Math.PI, focus: [5.5, 0.85, -0.9], radius: 0.9 };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const BOARD = V(5.56, TOP, -0.9);
const BOWL = V(5.92, TOP, -0.84);
/** Babcia's roller: on the island at Arianna's right, its front (the name plate, the mouth) away from them. */
const MACHINE = V(5.96, TOP, -0.82);
/** Where the filling bowl waits while the roller is out. */
const BOWL_ASIDE = V(6.2, TOP, -0.86);
/** The back of the island: what waits there until it is used. */
const SHELF = { flour: V(6.12, TOP, -1.2), twarog: V(5.98, TOP, -1.25), salt: V(6.24, TOP, -1.06), pepper: V(6.28, TOP, -1.13), egg: V(5.86, TOP, -1.2), glass: V(5.3, TOP, -1.22), pin: V(5.55, TOP, -1.25), pot: V(6.22, TOP, -0.9), tray: V(5.0, TOP, -1.12) };
/** Babcia beside her at the board, and at the roller (facing it). */
const BAB = { board: { x: 5.13, z: -0.6, yaw: Math.PI - 0.5 }, machine: { x: 6.3, z: -0.48, yaw: Math.PI + 0.7 } };
/**
 * The working picture at the island (after the user: "many times you can't see what you're doing"): high,
 * from across the island, framing only the work, never the faces. Their heads are big and lean over the board, so
 * a low camera put her head over her own hands; from up high their faces sit at the top, past the work.
 */
const workCam = (frame: (THREE.Object3D | THREE.Vector3)[], o: { side?: number; pitch?: number; fov?: number } = {}) =>
  ({ side: o.side ?? 180, pitch: o.pitch ?? 58, fov: o.fov ?? 40, frame });
/** The roller chapter's picture: the roller and the sheet along the worktop. */
const rollerFrame = (r: { top: number }) => [V(MACHINE.x - 0.24, r.top, MACHINE.z), V(MACHINE.x + 0.24, r.top, MACHINE.z), V(MACHINE.x, r.top + 0.22, MACHINE.z + 0.1), V(MACHINE.x, r.top, -1.3)];
/** The stove (the house's, on the north wall): its front burners, and where the two stand. */
const STOVE = { pot: V(6.86, 0.79, -5.505), pan: V(6.54, 0.79, -5.505), ari: V(6.34, 0, -5.0), bab: { x: 7.14, z: -5.0, yaw: Math.PI + 0.45 }, tray: V(7.36, 0.86, -5.45), plate: V(6.1, 0.86, -5.45) };
/** The stove from across it, like the pancakes (Dec 28; from behind them, the backs of their heads covered the work): both
 * faces, the pot and the pan in front of them. */
const stoveFrame = (more: (THREE.Object3D | THREE.Vector3)[] = []) => [V(6.0, 0.86, -5.5), V(7.0, 0.86, -5.75), V(STOVE.ari.x, 1.42, STOVE.ari.z), V(STOVE.bab.x, 1.6, STOVE.bab.z), ...more];
/**
 * The pierogi are 1.4 times real size (the rounds 10.5 cm across, the glass too): her hands are a cartoon's, and at
 * real size a hand hid the whole round in the close-ups. The models and the dough parts are made at real size.
 */
const PG_S = 1.4;
const PG_R = 0.0375 * PG_S;
/** The rounds on the sheet: how many, where along it (m from its start), and across. */
const ROUNDS = 4;
const roundU = (i: number) => 0.065 + i * 0.123;
/**
 * Where her hands take a round's near half to fold it: at its two sides, just outside the round (a cartoon hand is
 * as big as the round, and on it, it hid the fold), a little toward her.
 */
const EDGE_X = PG_R + 0.022, EDGE_Z = PG_R * 0.55;
/** The middle of a spoon's bowl in the model (held at its origin). */
const SPOON_BOWL = V(0, 0, -0.135);
/** What stands on the shelf over the stove (filmed from across, the shelf goes and they hung in the air). */
const SHELF_THINGS = ['cereal_1', 'cereal_2', 'cereal_3', 'jar_1', 'jar_2'];
const STOVE_PARTS = ['stove', 'counter_left', 'counter_right'];
/** The working picture at the stove: from across it, the work in front and the cook's face over it. */
const stoveCam = (frame: (THREE.Object3D | THREE.Vector3)[], o: { side?: number; pitch?: number; fov?: number; cut?: boolean } = {}) =>
  ({ side: o.side ?? 176, pitch: o.pitch ?? 52, fov: o.fov ?? 40, cut: o.cut, facing: V(0, 0, -1), frame });
/** Where the flat sheet starts on the board (its far end is 0.5 m on, by the bowl). */
const SHEET_X0 = BOARD.x - 0.245;

const sid = (s: string) => s as StationId;

// ------------------------------------------------------------------ one run's state
interface Run {
  asset: ModelAsset | null;
  ari: Reach;
  bab: Reach | null;
  babPose: QuestPose | null;
  o: Record<string, THREE.Object3D>;
  heap: FlourHeap;
  dough: DoughBall;
  round: RolledRound;
  sheet: Sheet;
  filling: Filling;
  steam: Steam;
  folds: FoldRound[];
  pinches: Pinches[];
  done: THREE.Object3D[];
  /** Per-frame jobs by name (hands following a tool, a sheet sliding). */
  binds: Map<string, (dt: number) => void>;
  chapter: number;
  top: number;
  hidden: THREE.Object3D[];
}
const runs = new WeakMap<ActivityCtx, Run>();

/** A prop from pierogi_props.glb (a plain box of about its size if the file is missing). */
function pg(r: Run, name: string): THREE.Object3D {
  const src = r.asset?.scene.getObjectByName(name);
  let o: THREE.Object3D;
  if (src) {
    o = cloneModel({ ...r.asset!, scene: src });
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
  } else {
    o = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06).translate(0, 0.03, 0), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
  }
  o.name = name;
  if (name.startsWith('pg_pierogi')) o.scale.setScalar(PG_S);
  o.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return o;
}

const STASH = 60;
/** Put a house thing out of sight for the run (r.hidden: put back at the end). */
function stash(r: Run, o: THREE.Object3D) {
  if (r.hidden.includes(o)) return;
  o.position.y -= STASH;
  r.hidden.push(o);
}

/** Put things back that were put out of sight. */
function unstash(r: Run, list: (THREE.Object3D | undefined)[]) {
  for (const o of list) {
    const i = o ? r.hidden.indexOf(o) : -1;
    if (i < 0) continue;
    r.hidden[i].position.y += STASH;
    r.hidden.splice(i, 1);
  }
}

/** The worktop's height under a point (a ray down onto the house), or `fallback`. */
function topAt(c: ActivityCtx, x: number, z: number, fallback: number) {
  const ray = new THREE.Raycaster(V(x, 2.5, z), V(0, -1, 0), 0, 3);
  const hits = ray.intersectObject(c.house, true).filter((h) => h.object.visible && h.point.y < 1.4);
  return hits.length ? hits[0].point.y : fallback;
}

// ------------------------------------------------------------------ the station
/** Twelve places on the tray (3 across, 4 deep), for the pierogi. */
function traySpots(tray: THREE.Object3D) {
  const spots: THREE.Vector3[] = [];
  for (let j = 0; j < 12; j++) spots.push(worldPos(tray).add(V(-0.125 + (j % 3) * 0.125, 0.012, -0.0975 + Math.floor(j / 3) * 0.065)));
  return spots;
}

/** A quest's version of the session (`variant`): 'stove' (Djadju's Snore) cooks the pierogi already made. */
const variants = new WeakMap<ActivityCtx, string>();

export function pierogiStation(h: PierogiHooks): Activity {
  const fam = () => h.family();
  /** Babcia claps (her hands let go first); `both`: Arianna cheers too. */
  const cheer = (r: Run, both: boolean) => {
    if (r.bab) { r.bab.freeAll(); void fam()?.playOnce('babcia', 'cheer'); }
    if (both) { r.ari.freeAll(); void r.ari.actor.playOnce('cheer'); }
  };
  const sayB = (t: string, s = 2.4) => h.say('babcia', t, s);
  const sayA = (t: string, s = 2.0) => h.say('arianna', t, s);

  return {
    id: sid('pierogi'), label: 'Make pierogi', icon: '🥟', room: 'kitchen', view: 1.2,
    side: 160, pitch: 28, fov: 46, cut: true, girlInFrame: false,
    stand: (c) => ({ at: V(PIEROGI_ENTRY.pos[0], 0, PIEROGI_ENTRY.pos[1]), face: c.local(0, 0, 2) }),
    frame: () => [V(5.05, 0.8, -1.05), V(6.1, 0.8, -1.05), V(5.05, 0.8, -0.7), V(6.1, 0.8, -0.7), V(5.62, 1.5, -0.58), V(5.15, 1.6, -0.6)],
    parts: () => [],
    tally: (c) => ({ icon: '🥟', of: 7, done: () => runs.get(c)?.chapter ?? 0 }),
    variant(c, name) {
      variants.set(c, name);
    },

    async settle(c) {
      const asset = await loadModel('pierogi_props').catch(() => null);
      const her = c.player.actor;
      const r: Run = {
        asset, ari: new Reach(her), bab: null, babPose: null, o: {}, heap: new FlourHeap(), dough: new DoughBall(), round: new RolledRound(),
        sheet: new Sheet(), filling: new Filling(), steam: new Steam(), folds: [], pinches: [], done: [], binds: new Map(), chapter: 0,
        top: topAt(c, BOARD.x, BOARD.z - 0.15, TOP), hidden: [],
      };
      runs.set(c, r);
      // the island cleared: the gingerbread house, the cookie tray, the house's pin and the bar stools go while we cook
      // (moved out of sight, not only hidden: the camera's fading (occluders.ts) sets `visible` on things it fades)
      for (const n of ['gingerbread_house', 'cookie_tray', 'rolling_pin', 'stool_1', 'stool_2', 'stool_3']) {
        const o = c.house.getObjectByName(n);
        if (o) stash(r, o);
      }
      r.top = topAt(c, BOARD.x, BOARD.z - 0.15, TOP);
      // the island stays solid when the camera looks across it at the two of them
      const island = c.house.getObjectByName('kitchen_island');
      if (island) island.userData.keepSolid = true;
      const T = r.top;
      const add = (name: string, at: THREE.Vector3, rotY = 0, show = true) => {
        const o = pg(r, name);
        o.position.set(at.x, T + (at.y - TOP), at.z);
        o.rotation.y = rotY;
        o.visible = show;
        c.scene.add(o);
        r.o[name] = o;
        return o;
      };
      add('pg_board', BOARD).traverse((x) => {
        // a deeper wood than the model's, so the cream dough, the sheet and the rounds stand out on it
        const m = x as THREE.Mesh;
        if (!m.isMesh) return;
        const tint = (mt: THREE.Material) => { const k = mt.clone() as THREE.MeshStandardMaterial; k.color?.multiplyScalar(0.7); return k; };
        m.material = Array.isArray(m.material) ? m.material.map(tint) : tint(m.material);
      });
      add('pg_bowl', BOWL);
      add('pg_flour_bag', SHELF.flour, -0.3);
      add('pg_twarog', SHELF.twarog, 0.2);
      add('pg_salt', SHELF.salt);
      add('pg_pepper', SHELF.pepper);
      add('pg_egg', SHELF.egg.clone().setY(TOP + 0.0285)).rotation.z = Math.PI / 2;
      add('pg_glass', SHELF.glass).rotation.x = Math.PI;   // stands upright on the island (the model is rim-down for cutting)
      r.o.pg_glass.scale.setScalar(PG_S);
      r.o.pg_glass.position.y = T + 0.092 * PG_S;
      add('pg_rolling_pin', SHELF.pin.clone().setY(TOP + 0.027));
      add('pg_pot', SHELF.pot, 0, false);
      add('pg_tray', SHELF.tray, 0.2);
      add('pg_roller', MACHINE, 0, false);
      add('pg_masher', V(0, 0, 0), 0, false);
      add('pg_fork', V(0, 0, 0), 0, false);
      add('pg_spoon', V(0, 0, 0), 0, false);
      add('pg_slotted', V(0, 0, 0), 0, false);
      add('pg_egg_half', V(0, 0, 0), 0, false);
      const half2 = pg(r, 'pg_egg_half');
      half2.visible = false;
      c.scene.add(half2);
      r.o.egg_half2 = half2;
      // the step stool under her
      const stool = add('pg_stool', V(PIEROGI_ENTRY.pos[0], 0, PIEROGI_ENTRY.pos[1] + 0.03), Math.PI);
      stool.position.y = 0;
      stool.scale.y = STOOL_H / 0.22;
      // the code-drawn things, in the scene but hidden until their moment
      const boardTop = T + 0.022;
      r.o.boardTop = new THREE.Object3D();
      r.o.boardTop.position.set(BOARD.x, boardTop, BOARD.z);
      for (const m of [r.heap.mesh, r.dough.mesh, r.round.mesh, r.sheet.mesh]) { m.visible = false; c.scene.add(m); }
      r.heap.mesh.position.set(BOARD.x + 0.02, boardTop, BOARD.z + 0.02);
      r.dough.mesh.position.set(BOARD.x + 0.04, boardTop, BOARD.z + 0.04);
      r.round.mesh.position.set(BOARD.x + 0.02, boardTop, BOARD.z);
      r.filling.group.position.set(BOWL.x, T, BOWL.z);
      r.filling.group.visible = false;
      c.scene.add(r.filling.group);
      r.steam.group.visible = false;
      c.scene.add(r.steam.group);
      c.cleanup(() => {
        for (const o of Object.values(r.o)) o.removeFromParent();
        for (const m of [r.heap.mesh, r.dough.mesh, r.round.mesh, r.sheet.mesh, r.filling.group, r.steam.group, ...r.done]) m.removeFromParent();
        for (const f of r.folds) f.group.removeFromParent();
        r.dough.dispose();
        r.sheet.dispose();
        for (const o of r.hidden) o.position.y += STASH;
        if (island) island.userData.keepSolid = false;
        for (const n of STOVE_PARTS) { const o = c.house.getObjectByName(n); if (o) o.userData.keepSolid = false; }
        r.ari.dispose();
        r.bab?.dispose();
        her.object.position.y = 0;
        fam()?.questPose('babcia', null);
      });
      // every frame: the jobs, the steam
      c.every((dt) => {
        for (const f of r.binds.values()) f(dt);
        if (r.steam.group.visible) r.steam.update(dt);
      });
      // she steps up onto the stool
      her.play('idle');
      await c.tween(0.3, (k) => { her.object.position.y = STOOL_H * k + Math.sin(k * Math.PI) * 0.1; });
      her.object.position.y = STOOL_H;
      // Babcia comes to the island
      const f = fam();
      const ba = f?.actorOf('babcia') ?? null;
      if (f && ba) {
        f.stopWalk('babcia');
        r.babPose = { ...BAB.board, clip: 'idle', inShot: true };
        f.questPose('babcia', r.babPose);
        r.bab = new Reach(ba);
      }
      r.ari.look = BOARD.clone();
      if (r.bab) r.bab.look = BOARD.clone();
      // the opening shot: the two of them from across the island (the short version: straight on the full tray)
      if (variants.get(c) === 'stove') c.reframe({ side: 165, pitch: 34, fov: 44, cut: true, frame: [r.o.pg_board, r.o.pg_tray, V(5.62, 1.42, -0.58), V(5.13, 1.6, -0.6)] });
      else c.reframe({ side: 160, pitch: 28, fov: 44, cut: true, frame: [V(5.0, 0.75, -0.75), V(6.15, 0.75, -0.75), V(5.62, 1.55, -0.58), V(5.13, 1.6, -0.6), V(5.56, 0.8, -1.1)] });
    },

    steps(c) {
      const r = runs.get(c)!;
      if (variants.get(c) === 'stove') {
        // the pierogi made before are on the tray, ready to cook: only the stove part
        const tray = r.o.pg_tray;
        traySpots(tray).forEach((at, j) => {
          const o = pg(r, j % 3 === 0 ? 'pg_pierogi_frill' : 'pg_pierogi');
          o.position.copy(at);
          c.scene.add(o);
          r.done.push(o);
        });
        // nothing left to make: the makings go
        for (const n of ['pg_flour_bag', 'pg_twarog', 'pg_salt', 'pg_pepper', 'pg_egg', 'pg_glass', 'pg_rolling_pin']) if (r.o[n]) r.o[n].visible = false;
        r.chapter = 5;
        sayB('Our pierogi! Ready to cook.', 2.2);
        return chapterStove(c, r);
      }
      return [...chapterFilling(c, r), ...chapterDough(c, r), ...chapterRoll(c, r), ...chapterCut(c, r), ...chapterFill(c, r), ...chapterStove(c, r)];
    },

    async finish(c) {
      const r = runs.get(c);
      if (!r) return;
      r.chapter = 7;
      audio.sparkle(0.2);
      await c.wait(0.6);
    },
  };

  // ================================================================== helpers bound to h
  /** Babcia walks to a spot (her quest pose follows), then faces `yaw`. */
  async function babGo(c: ActivityCtx, r: Run, to: { x: number; z: number; yaw: number }, speed = 0.9) {
    const p = r.babPose;
    if (!p) return;
    const x0 = p.x, z0 = p.z, d = Math.hypot(to.x - x0, to.z - z0);
    if (d > 0.02) {
      p.clip = 'walk';
      p.yaw = Math.atan2(to.x - x0, to.z - z0);
      await c.tween(d / speed, (k) => { p.x = x0 + (to.x - x0) * k; p.z = z0 + (to.z - z0) * k; });
    }
    p.x = to.x;
    p.z = to.z;
    p.yaw = to.yaw;
    p.clip = 'idle';
  }

  /** Hand `s` of reach `who` follows a point on an object (local), each frame, until unbound. */
  function grip(r: Run, key: string, who: Reach | null, s: 'L' | 'R', o: THREE.Object3D, local: THREE.Vector3, flat = 0) {
    if (!who) return;
    r.binds.set(key, () => {
      o.updateMatrixWorld(true);
      who.hand(s, o.localToWorld(local.clone()), { flat });
    });
  }
  /** Turn a spoon (held at its origin, the bowl along the model's -Z) so its handle leans along `dir`, the hollow side up. */
  function spoonLean(o: THREE.Object3D, dir: THREE.Vector3) {
    const z = dir.clone().normalize(), x = V(0, 1, 0).cross(z).normalize();
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
  }
  /** Put a spoon with its bowl at world point `p` (as it is turned now); the hand end is then up the handle. */
  function bowlAt(o: THREE.Object3D, p: THREE.Vector3) {
    setWorldPos(o, p);
    o.updateMatrixWorld(true);
    setWorldPos(o, p.clone().multiplyScalar(2).sub(o.localToWorld(SPOON_BOWL.clone())));
  }
  function ungrip(r: Run, key: string, who: Reach | null, s?: 'L' | 'R') {
    r.binds.delete(key);
    if (who && s) who.free(s);
  }

  // ================================================================== 1. the filling
  function chapterFilling(c: ActivityCtx, r: Run): Step[] {
    const bowl = r.o.pg_bowl, pot = r.o.pg_pot, masher = r.o.pg_masher;
    const fill = r.filling;
    const inBowl = (y = 0.1) => worldPos(bowl).add(V(0, y, 0));
    return [
      {
        // Babcia: what we make, and how her own Babcia taught her
        gesture: { kind: 'tap' }, target: bowl, caption: 'Start with Babcia!', icon: '🥔',
        begin() {
          sayB('Pierogi from scratch, like my Babcia taught me!', 3);
        },
        async react() {
          // the boiled potatoes go into the bowl from Babcia's pot
          c.reframe(workCam([bowl, V(BOWL.x - 0.12, r.top, BOWL.z + 0.16), V(BOWL.x + 0.3, r.top + 0.2, BOWL.z + 0.04), SHELF.twarog, SHELF.pepper, SHELF.salt]));
          pot.visible = true;
          pot.position.set(BOWL.x + 0.2, r.top + 0.2, BOWL.z + 0.04);
          pot.rotation.y = 0.3;
          if (r.bab) {
            await babGo(c, r, { x: 6.3, z: -0.48, yaw: Math.PI + 0.3 });
            grip(r, 'potL', r.bab, 'L', pot, V(-0.16, 0.15, 0));
            grip(r, 'potR', r.bab, 'R', pot, V(0.16, 0.15, 0));
          }
          fill.group.visible = true;
          fill.mash = 0;
          fill.update();
          const chunks = fill.group.children.filter((x) => (x as THREE.Mesh).geometry?.type === 'DodecahedronGeometry');
          for (const ch of chunks) ch.visible = false;
          await c.tween(0.5, (k) => { pot.rotation.z = k * 1.2; });
          for (let i = 0; i < chunks.length; i++) {
            chunks[i].visible = true;
            const end = chunks[i].position.clone();
            const from = end.clone().add(V(0.08, 0.2, -0.12));
            void c.tween(0.35, (k) => chunks[i].position.copy(arcPoint(from, end, 0.05, k)));
            if (i % 2 === 0) audio.pop(0.9 + i * 0.05, 0.15);
            await c.wait(0.07);
          }
          await c.tween(0.4, (k) => { pot.rotation.z = 1.2 * (1 - k); });
          ungrip(r, 'potL', r.bab, 'L');
          ungrip(r, 'potR', r.bab, 'R');
          await popOut(c, pot, 0.25);
          if (r.bab) void babGo(c, r, BAB.board);
          sayB('Ziemniaki, potatoes! Now mash!', 2.2);
        },
      },
      {
        gesture: { kind: 'rub', amount: 520 }, target: bowl, caption: 'Mash the potatoes!', icon: '🥔',
        begin() {
          masher.visible = true;
          setWorldPos(masher, inBowl(0.2));
          grip(r, 'mash', r.ari, 'R', masher, V(0, 0.02, 0));
          r.ari.look = inBowl(0);
          r.ari.leanTo = 0.18;
        },
        progress(k) {
          fill.mash = Math.max(fill.mash, k);
          fill.update();
          // the masher goes down and up: one press per stretch of rubbing
          const ph = (k * 9) % 1;
          const down = ph < 0.5 ? ph * 2 : (1 - ph) * 2;
          setWorldPos(masher, inBowl(0.2 - down * 0.1 + 0.0).add(V(Math.sin(k * 23) * 0.03, 0, Math.cos(k * 17) * 0.03)));
          if (Math.random() < 0.15) audio.squish();
        },
        async react() {
          ungrip(r, 'mash', r.ari, 'R');
          r.ari.leanTo = 0;
          await popOut(c, masher, 0.2);
          void boing(c, bowl);
          audio.sparkle(0.12);
          sayB('So smooth!', 1.6);
        },
      },
      {
        gesture: { kind: 'tap' }, target: r.o.pg_twarog, caption: 'Crumble the cheese!', icon: '🧀',
        async react() {
          const ch = r.o.pg_twarog;
          sayB('Twaróg! Farmer\'s cheese.', 2.2);
          await c.tween(0.45, (k) => ch.position.copy(arcPoint(SHELF.twarog.clone().setY(r.top), inBowl(0.12), 0.15, k)));
          for (let i = 0; i < 6; i++) {
            fill.cheese = (i + 1) / 6;
            fill.update();
            ch.scale.setScalar(1 - (i + 1) / 7);
            c.fx.burst(inBowl(0.08), 0xffffff, 3);
            audio.pop(1.4 + i * 0.05, 0.12);
            await c.wait(0.12);
          }
          ch.visible = false;
        },
      },
      {
        gesture: { kind: 'tap' }, target: r.o.pg_pepper, caption: 'Salt and pepper!', icon: '🧂',
        async react() {
          for (const name of ['pg_salt', 'pg_pepper']) {
            const sh = r.o[name];
            const home = sh.position.clone();
            const over = inBowl(0.2).add(V(-0.02, 0, 0.03));
            grip(r, 'shake', r.ari, 'R', sh, V(0, 0.03, 0));
            await c.tween(0.35, (k) => sh.position.copy(arcPoint(home, over, 0.08, k)));
            for (let i = 0; i < 3; i++) {
              await c.tween(0.14, (k) => { sh.rotation.z = Math.PI * 0.85 + Math.sin(k * Math.PI) * 0.3; });
              audio.rattle();
              if (name === 'pg_pepper') { fill.pepper = (i + 1) / 3; fill.update(); }
              c.fx.burst(inBowl(0.09), name === 'pg_salt' ? 0xffffff : 0x3a3030, 3);
            }
            await c.tween(0.3, (k) => { sh.position.copy(arcPoint(over, home, 0.08, k)); sh.rotation.z = Math.PI * 0.85 * (1 - k); });
            ungrip(r, 'shake', r.ari, 'R');
          }
          // the pepper tickles Babcia's nose
          await c.wait(0.2);
          sayB('Ah... ah... APSIK!', 1.6);
          audio.boing(0.4);
          if (r.bab) { r.bab.leanTo = -0.25; await c.wait(0.25); r.bab.leanTo = 0.35; await c.wait(0.2); r.bab.leanTo = 0; }
          sayA('Na zdrowie, Babcia!', 2.0);
        },
      },
      {
        gesture: { kind: 'rub', amount: 460 }, target: bowl, caption: 'Stir it up!', icon: '🥄',
        async begin() {
          // Babcia's fried onions go in first
          fill.onion = 1;
          fill.update();
          c.fx.burst(inBowl(0.1), 0xc08040, 8);
          audio.sizzle(0.4);
          const sp = r.o.pg_spoon;
          sp.visible = true;
          sp.rotation.set(-1.1, 0, 0);
          setWorldPos(sp, inBowl(0.14));
          grip(r, 'stir', r.ari, 'R', sp, V(0, 0, 0));
          r.ari.leanTo = 0.12;
        },
        progress(k) {
          fill.mix = k;
          fill.update();
          const a = k * Math.PI * 10;
          setWorldPos(r.o.pg_spoon, inBowl(0.13).add(V(Math.cos(a) * 0.045, 0, Math.sin(a) * 0.045)));
          if (Math.random() < 0.12) audio.scrub();
        },
        async react() {
          ungrip(r, 'stir', r.ari, 'R');
          r.ari.leanTo = 0;
          await popOut(c, r.o.pg_spoon, 0.2);
          r.chapter = 1;
          audio.sparkle(0.15);
          sayB('The filling is ready. Now, the dough!', 2.4);
          cheer(r, false);
          await c.wait(0.4);
        },
      },
    ];
  }

  // ================================================================== 2. the dough
  function chapterDough(c: ActivityCtx, r: Run): Step[] {
    const heap = r.heap, dough = r.dough, bag = r.o.pg_flour_bag, egg = r.o.pg_egg, glass = r.o.pg_glass, fork = r.o.pg_fork;
    const boardY = () => r.top + 0.022;
    const heapTop = () => worldPos(heap.mesh).add(V(0, heap.height(0), 0));
    const frameBoard = () => [r.o.pg_board, V(5.3, r.top, -1.05), SHELF.egg, SHELF.flour];
    let kneads = 0;
    const COUNT = ['Raz!', 'Dwa!', 'Trzy!', 'Cztery!', 'Pięć!'];
    return [
      {
        gesture: { kind: 'hold', seconds: 1.6 }, target: bag, caption: 'Pour the flour!', icon: '🌾',
        async begin() {
          c.reframe(workCam(frameBoard()));
          r.ari.look = worldPos(heap.mesh);
          // the bag comes to her hands, over the board
          const over = V(BOARD.x + 0.02, boardY() + 0.2, BOARD.z + 0.05);
          await c.tween(0.45, (k) => bag.position.copy(arcPoint(SHELF.flour.clone().setY(r.top), over, 0.1, k)));
          grip(r, 'bagL', r.ari, 'L', bag, V(-0.055, 0.08, 0));
          grip(r, 'bagR', r.ari, 'R', bag, V(0.055, 0.08, 0));
          heap.mesh.visible = true;
          heap.amount = 0;
          heap.build();
        },
        progress(k) {
          bag.rotation.x = -Math.min(1, k * 3) * 1.9;
          heap.amount = Math.max(heap.amount, k);
          heap.build();
          if (Math.random() < 0.5) c.fx.burst(heapTop().add(V(0, 0.06, 0)), 0xffffff, 1);
        },
        async react() {
          sayB('Mąka! That means flour.', 2.2);
          await c.tween(0.3, (k) => { bag.rotation.x = -1.9 * (1 - k); });
          ungrip(r, 'bagL', r.ari, 'L');
          ungrip(r, 'bagR', r.ari, 'R');
          await c.tween(0.4, (k) => bag.position.copy(arcPoint(V(BOARD.x, boardY() + 0.2, BOARD.z + 0.05), SHELF.flour.clone().setY(r.top), 0.1, k)));
        },
      },
      {
        gesture: { kind: 'tap' }, target: heap.mesh, caption: 'Make a well!', icon: '👆',
        async react() {
          // two fingers press a hole in the top, round and round
          const top = heapTop();
          r.ari.hand('R', top.clone().add(V(0, 0.03, 0)), { flat: 0 });
          r.ari.leanTo = 0.2;
          await c.tween(0.8, (k) => {
            heap.well = k;
            heap.build();
            const a = k * Math.PI * 4;
            r.ari.hand('R', top.clone().add(V(Math.cos(a) * 0.02 * k, 0.02 - k * 0.03, Math.sin(a) * 0.02 * k)));
          });
          r.ari.free('R');
          r.ari.leanTo = 0;
          audio.squish();
        },
      },
      {
        gesture: { kind: 'tap' }, target: egg, caption: 'Crack the egg!', icon: '🥚',
        async react() {
          const h1 = r.o.pg_egg_half, h2 = r.o.egg_half2;
          const edge = V(BOARD.x + 0.2, boardY() + 0.04, BOARD.z + 0.12);
          grip(r, 'egg', r.ari, 'R', egg, V(0, 0, 0));
          await c.tween(0.4, (k) => egg.position.copy(arcPoint(SHELF.egg.clone().setY(r.top + 0.0285), edge, 0.08, k)));
          for (let i = 0; i < 2; i++) {
            await c.tween(0.12, (k) => egg.position.copy(edge).add(V(0, -0.03 * Math.sin(k * Math.PI), 0)));
            audio.pop(2.2, 0.2);
          }
          const well = heapTop().add(V(0, 0.07, 0));
          await c.tween(0.35, (k) => egg.position.lerpVectors(edge, well, k));
          ungrip(r, 'egg', r.ari, 'R');
          // it opens: two halves apart, the yolk drops into the well
          egg.visible = false;
          for (const [o, s] of [[h1, -1], [h2, 1]] as const) {
            o.visible = true;
            o.position.copy(well);
            o.rotation.set(0, 0, s * 2.2);
          }
          r.ari.hand('L', well.clone().add(V(-0.03, 0, 0)));
          r.ari.hand('R', well.clone().add(V(0.03, 0, 0)));
          void c.tween(0.3, (k) => { h1.position.x = well.x - 0.03 * k; h2.position.x = well.x + 0.03 * k; });
          await c.wait(0.15);
          heap.wet = 0.4;
          heap.build();
          audio.squish();
          sayB('Jajko! An egg.', 1.8);
          await c.wait(0.5);
          r.ari.free('L');
          r.ari.free('R');
          await Promise.all([popOut(c, h1, 0.2), popOut(c, h2, 0.2)]);
        },
      },
      {
        gesture: { kind: 'hold', seconds: 1.2 }, target: heap.mesh, caption: 'Add the water!', icon: '💧',
        begin() {
          // Babcia pours from the glass while she holds
          glass.visible = true;
          glass.position.copy(heapTop().add(V(-0.1, 0.16, 0.0)));
          glass.rotation.set(Math.PI, 0, 0);
          grip(r, 'glass', r.bab, 'R', glass, V(0, -0.045, 0));
          if (r.bab) r.bab.leanTo = 0.2;
        },
        progress(k) {
          glass.rotation.z = -Math.min(1, k * 2.5) * 1.6;
          heap.wet = Math.max(heap.wet, 0.4 + 0.5 * k);
          heap.build();
          if (Math.random() < 0.25) audio.splash(0.05, 0.2);
        },
        async react() {
          await c.tween(0.3, (k) => { glass.rotation.z = -1.6 * (1 - k); });
          ungrip(r, 'glass', r.bab, 'R');
          if (r.bab) r.bab.leanTo = 0;
          glass.position.copy(SHELF.glass).setY(r.top + 0.092 * PG_S);
        },
      },
      {
        gesture: { kind: 'rub', amount: 600 }, target: heap.mesh, caption: 'Mix with the fork!', icon: '🍴',
        begin() {
          fork.visible = true;
          fork.rotation.set(-1.2, 0, 0);
          setWorldPos(fork, heapTop().add(V(0, 0.06, 0)));
          grip(r, 'fork', r.ari, 'R', fork, V(0, 0, 0));
          r.ari.leanTo = 0.18;
          dough.mesh.visible = true;
          dough.size = 0.01;
          dough.smooth = 0;
          dough.update();
        },
        progress(k) {
          const a = k * Math.PI * 12, rr = 0.015 + 0.04 * k;
          setWorldPos(fork, heapTop().add(V(Math.cos(a) * rr, 0.045, Math.sin(a) * rr)));
          // the flour comes in from the walls of the well and the shaggy dough grows out of it
          heap.wet = 0.9 + 0.1 * k;
          heap.amount = 1 - 0.85 * k;
          heap.well = 1 - k * 0.5;
          heap.build();
          dough.size = 0.25 + 0.75 * k;
          dough.update();
          if (Math.random() < 0.12) audio.scrub();
        },
        async react() {
          ungrip(r, 'fork', r.ari, 'R');
          r.ari.leanTo = 0;
          await popOut(c, fork, 0.2);
          await c.tween(0.4, (k) => { heap.amount = 0.15 * (1 - k); heap.build(); });
          heap.mesh.visible = false;
          sayB('Shaggy! Now we knead it.', 2);
        },
      },
      ...[0, 1, 2, 3, 4].map((i): Step => ({
        gesture: { kind: 'swipe', dir: 'up' }, target: dough.mesh, caption: i === 0 ? 'Knead it! Push!' : 'Push again!', icon: '👐',
        begin() {
          // high over the board from across the island: the dough under her hands, her face above it at the top
          if (i === 0) c.reframe(workCam([dough.mesh, V(BOARD.x - 0.26, r.top, BOARD.z - 0.14), V(BOARD.x + 0.26, r.top, BOARD.z + 0.2)], { pitch: 62 }));
          const d = dough.mesh.position;
          r.ari.leanTo = 0.06;   // a deep bend put her big head over the dough
          r.ari.hand('L', V(d.x - 0.055, boardY() + 0.07, d.z + 0.03), { flat: 1 });
          r.ari.hand('R', V(d.x + 0.055, boardY() + 0.07, d.z + 0.03), { flat: 1 });
          r.ari.look = d.clone();
        },
        async react() {
          // push away with the heels of the hands (the dough stretches long), fold it back and turn it
          const d = dough.mesh.position.clone();
          await c.tween(0.35, (k) => {
            dough.squash = Math.sin(k * Math.PI / 2);
            dough.update();
            r.ari.hand('L', V(d.x - 0.055, boardY() + 0.06 - 0.02 * k, d.z + 0.02 - 0.08 * k), { flat: 1 });
            r.ari.hand('R', V(d.x + 0.055, boardY() + 0.06 - 0.02 * k, d.z + 0.02 - 0.08 * k), { flat: 1 });
          });
          audio.squish();
          c.fx.burst(d.clone().setY(boardY() + 0.05), 0xffffff, 3);
          kneads++;
          sayB(COUNT[i], 1.0);
          await c.tween(0.35, (k) => {
            dough.squash = 1 - k;
            dough.smooth = Math.min(1, (kneads - 1 + k) / 5);
            dough.dust = 0.3 - 0.2 * dough.smooth;
            dough.update();
            dough.mesh.rotation.y += 0.07;
            r.ari.hand('L', V(d.x - 0.055, boardY() + 0.07, d.z + 0.03 - 0.06 * (1 - k)), { flat: 1 });
            r.ari.hand('R', V(d.x + 0.055, boardY() + 0.07, d.z + 0.03 - 0.06 * (1 - k)), { flat: 1 });
          });
          if (i === 4) {
            r.ari.free('L');
            r.ari.free('R');
            r.ari.leanTo = 0;
            void boing(c, dough.mesh);
            audio.sparkle(0.15);
            cheer(r, true);
          }
        },
      })),
      {
        // the dough rests under the upturned bowl: thirty minutes go by in a moment
        gesture: { kind: 'tap' }, target: dough.mesh, caption: 'Let it rest!', icon: '😴', auto: undefined,
        async react() {
          sayB('Now it naps for thirty minutes.', 2.2);
          const cover = pg(r, 'pg_bowl');
          cover.rotation.x = Math.PI;
          const at = dough.mesh.position.clone().add(V(0, 0.105, 0));
          cover.position.copy(at).add(V(0, 0.25, 0));
          c.scene.add(cover);
          await c.tween(0.4, (k) => cover.position.lerpVectors(at.clone().add(V(0, 0.25, 0)), at, k));
          audio.pop(0.8);
          // a little clock turns round fast
          const clock = makeClock();
          clock.position.copy(at).add(V(0, 0.18, 0));
          c.scene.add(clock);
          await c.tween(1.6, (k) => {
            (clock.children[1] as THREE.Object3D).rotation.z = -k * Math.PI * 2 * 6;
            (clock.children[2] as THREE.Object3D).rotation.z = -k * Math.PI * 2 * 0.5;
            clock.lookAt(c.scene.getObjectByName('pg_stool')?.position.clone().setY(1.4) ?? V(5.6, 1.4, 0));
          });
          clock.removeFromParent();
          dough.smooth = 1;
          dough.dust = 0.12;
          dough.update();
          await c.tween(0.4, (k) => cover.position.lerpVectors(at, at.clone().add(V(0, 0.3, 0)), k));
          cover.removeFromParent();
          void boing(c, dough.mesh);
          r.chapter = 2;
          sayA('So soft!', 1.6);
        },
      },
    ];
  }

  // ================================================================== 3. rolling: the pin, then Babcia's roller
  function chapterRoll(c: ActivityCtx, r: Run): Step[] {
    const dough = r.dough, round = r.round, pin = r.o.pg_rolling_pin, roller = r.o.pg_roller, sheet = r.sheet, bowl = r.o.pg_bowl;
    const boardY = () => r.top + 0.022;
    const front = () => roller.getObjectByName('pg_roller_front');
    const back = () => roller.getObjectByName('pg_roller_back');
    const crank = () => roller.getObjectByName('pg_roller_crank');
    const dial = () => roller.getObjectByName('pg_roller_dial');
    const W = (n: string) => worldPos(roller.getObjectByName(n) ?? roller);
    /** How long the sheet is after each pass. */
    const LENS = [0.2, 0.3, 0.4, 0.5];
    let pass = 0, fed = 0;
    /**
     * The sheet through the roller: above the slot its end leans back to Babcia's hand (she feeds it), through the
     * rollers, out of the mouth at the front, down onto the worktop and along it away from them.
     */
    const path = () => {
      const inP = W('pg_roller_in'), nip = W('pg_roller_nip'), out = W('pg_roller_out');
      const L0 = LENS[pass], L1 = LENS[pass + 1] ?? L0;
      const upper = L0 * (1 - fed), lower = L1 * fed;
      const toBab = V(0.35, 0, 1).normalize();
      const pts = [inP.clone().add(V(0, upper * 0.85, 0)).addScaledVector(toBab, upper * 0.45), inP.clone().add(V(0, 0.02, 0)), inP, nip, out];
      const fwd = out.clone().sub(nip).setY(0).normalize();
      const flatY = r.top + 0.003;
      let p = out.clone();
      const seg = 0.015;
      for (let s = 0; s < lower; s += seg) {
        const d = p.y > flatY + 0.002 ? fwd.clone().add(V(0, -0.9, 0)).normalize() : fwd;
        p = p.clone().addScaledVector(d, seg);
        p.y = Math.max(flatY, p.y);
        pts.push(p);
      }
      sheet.len = upper * 0.95 + 0.02 + inP.distanceTo(nip) + nip.distanceTo(out) + lower;
      return pts;
    };
    const layoutInMachine = () => {
      const pts = path();
      sheet.layout(pts, V(1, 0, 0));
      if (r.bab) {
        // her right hand holds the top end up, her left steadies the sheet just above the slot
        r.bab.hand('R', pts[0].clone().add(V(0, 0.01, 0.01)), { flat: 0 });
        r.bab.hand('L', pts[1].clone().add(V(0.05, 0.03, 0.03)), { flat: 0.5 });
      }
    };
    const crankStep = (n: number): Step => ({
      gesture: { kind: 'rub', amount: 520 }, target: crank() ?? roller, caption: n === 0 ? 'Turn the crank!' : 'Crank again!', icon: '🔄',
      begin() {
        pass = n;
        fed = 0;
        sheet.mesh.visible = true;
        layoutInMachine();
        const g = roller.getObjectByName('pg_roller_grip');
        if (g) r.binds.set('crank', () => r.ari.hand('R', worldPos(g), { flat: 0 }));
        r.ari.look = W('pg_roller_out');
        r.ari.twistTo = -0.25;
        r.ari.leanTo = 0.12;
      },
      progress(k) {
        fed = k;
        const a = -k * Math.PI * 2 * 3;
        const cr = crank(), f = front(), b = back();
        if (cr) cr.rotation.x = a;
        if (f) f.rotation.x = a;
        if (b) b.rotation.x = -a;
        layoutInMachine();
        if (Math.random() < 0.18) audio.rubTick?.();
      },
      async react() {
        fed = 1;
        layoutInMachine();
        r.binds.delete('crank');
        r.ari.free('R');
        r.ari.twistTo = 0;
        r.ari.leanTo = 0;
        audio.sparkle(0.1);
        sayB(['Longer!', 'Thinner!', 'Look how long!'][n] ?? 'Good!', 1.6);
      },
    });
    const dialStep = (n: number): Step => ({
      gesture: { kind: 'tap' }, target: dial() ?? roller, caption: 'Click! Thinner!', icon: '🔘',
      async react() {
        const d = dial();
        const from = d?.rotation.x ?? 0;
        if (d) {
          r.ari.hand('L', worldPos(d).add(V(0.02, 0, 0)), { flat: 0 });
          await c.tween(0.25, (k) => { d.rotation.x = from - k * 0.6; });
          r.ari.free('L');
        }
        audio.ding(1.6 + n * 0.1);
        // Babcia lifts the end that came out and feeds it in at the top again
        const from0 = fed;
        await c.tween(0.5, (k) => { fed = from0 * (1 - k); pass = n; layoutInMachine(); });
        pass = n + 1;
        fed = 0;
        layoutInMachine();
      },
    });
    return [
      {
        gesture: { kind: 'swipe', dir: 'up' }, target: dough.mesh, caption: 'Roll it flat!', icon: '🪵',
        async begin() {
          c.reframe(workCam([r.o.pg_board, pin]));
          // the pin to her hands, across the board in front of the dough
          const d = dough.mesh.position;
          const at = V(d.x, boardY() + 0.03, d.z + 0.08);
          await c.tween(0.4, (k) => pin.position.copy(arcPoint(SHELF.pin.clone().setY(r.top + 0.027), at, 0.12, k)));
          grip(r, 'pinL', r.ari, 'L', pin, V(-0.19, 0, 0), 0.6);
          grip(r, 'pinR', r.ari, 'R', pin, V(0.19, 0, 0), 0.6);
          r.ari.leanTo = 0.15;
        },
        async react() {
          // the ball pressed down, then rolled: forward and back three times, a quarter turn between
          dough.mesh.visible = false;
          round.mesh.visible = true;
          round.mesh.position.copy(dough.mesh.position);
          const d = round.mesh.position.clone();
          for (let i = 0; i < 3; i++) {
            await c.tween(0.45, (k) => {
              const s = Math.sin(k * Math.PI);
              pin.position.set(d.x, boardY() + 0.03 + round.mesh.scale.y, d.z + 0.08 - 0.16 * s);
              pin.rotation.x = -k * 4;
              round.set(Math.min(1, (i + k) / 3));
            });
            round.mesh.rotation.y += Math.PI / 2;
            c.fx.burst(d.clone().setY(boardY() + 0.02), 0xffffff, 4);
            audio.whoosh(0.8);
          }
          ungrip(r, 'pinL', r.ari, 'L');
          ungrip(r, 'pinR', r.ari, 'R');
          r.ari.leanTo = 0;
          await c.tween(0.35, (k) => pin.position.copy(arcPoint(V(d.x, boardY() + 0.03, d.z + 0.08), SHELF.pin.clone().setY(r.top + 0.027), 0.1, k)));
        },
      },
      {
        // Babcia's roller comes out and goes on the island at Arianna's right, its crank toward her
        gesture: { kind: 'tap' }, target: round.mesh, caption: 'Get Babcia\'s roller!', icon: '⚙️',
        async react() {
          // the bowl makes room
          const b0 = bowl.position.clone(), b1 = BOWL_ASIDE.clone().setY(r.top);
          void c.tween(0.4, (k) => { bowl.position.lerpVectors(b0, b1, k); r.filling.group.position.copy(bowl.position); });
          if (r.bab) await babGo(c, r, BAB.machine);
          c.reframe(workCam(rollerFrame(r), { pitch: 54 }));
          sayB('My roller! From Kraków!', 2.2);
          roller.position.set(MACHINE.x, r.top, MACHINE.z);
          roller.rotation.y = Math.PI;
          roller.visible = true;
          roller.scale.setScalar(0.01);
          await popIn(c, roller, 0.4, V(1, 1, 1));
          // she presses it down firm: clunk
          if (r.bab) {
            const top = worldPos(roller).add(V(0, 0.16, 0));
            r.bab.hand('R', top.clone().add(V(0.04, 0, 0.03)), { flat: 1 });
            r.bab.hand('L', top.clone().add(V(-0.04, 0, 0.03)), { flat: 1 });
            r.bab.leanTo = 0.25;
            await c.wait(0.35);
            void boing(c, roller, 0.25);
            audio.pop(0.6, 0.3);
            await c.wait(0.3);
            r.bab.leanTo = 0;
          }
          // the round becomes the first piece of sheet: it goes into the top
          await popOut(c, round.mesh, 0.25);
          pass = 0;
          fed = 0;
          sheet.mesh.visible = true;
          layoutInMachine();
          r.ari.look = W('pg_roller_out');
          if (r.bab) r.bab.look = W('pg_roller_in');
        },
      },
      crankStep(0), dialStep(0), crankStep(1), dialStep(1), crankStep(2),
      {
        gesture: { kind: 'tap' }, target: sheet.mesh, caption: 'Lay it on the board!', icon: '📜',
        async react() {
          // Babcia lifts the long sheet off the worktop and lays it flat along the board
          const pts0 = path().slice(-2);
          const end0 = pts0[pts0.length - 1].clone(), start0 = W('pg_roller_out');
          const y = boardY() + 0.002;
          const a1 = V(SHEET_X0, y, BOARD.z + 0.07), b1 = V(SHEET_X0 + 0.5, y, BOARD.z + 0.07);
          sheet.len = LENS[3];
          if (r.bab) { r.bab.free('L'); r.bab.free('R'); }
          c.reframe(workCam([r.o.pg_board, roller]));
          await c.tween(0.9, (k) => {
            const e = k * k * (3 - 2 * k), lift = Math.sin(k * Math.PI) * 0.16;
            const a = start0.clone().lerp(a1, e).add(V(0, lift, 0)), b = end0.clone().lerp(b1, e).add(V(0, lift * 0.8, 0));
            const mid = a.clone().lerp(b, 0.5).add(V(0, -lift * 0.35, 0));
            sheet.layout([a, mid, b], V(0, 0, 1).lerp(V(1, 0, 0), 1 - e).normalize());
            if (r.bab) { r.bab.hand('R', b.clone().add(V(0, 0.015, 0))); r.bab.hand('L', mid.clone().add(V(0, 0.015, 0))); }
          });
          sheet.layout([a1, b1], V(0, 0, 1));
          r.bab?.freeAll();
          audio.whoosh(0.6);
          await popOut(c, roller, 0.3);
          const b0 = bowl.position.clone(), b2 = BOWL.clone().setY(r.top);
          void c.tween(0.4, (k) => { bowl.position.lerpVectors(b0, b2, k); r.filling.group.position.copy(bowl.position); });
          if (r.bab) void babGo(c, r, BAB.board);
          r.chapter = 3;
          sayB('Beautiful! Now we cut circles.', 2.2);
        },
      },
    ];
  }

  // ================================================================== 4. cutting rounds with a glass
  function chapterCut(c: ActivityCtx, r: Run): Step[] {
    const sheet = r.sheet, glass = r.o.pg_glass;
    const boardY = () => r.top + 0.022;
    const spot = (i: number) => V(SHEET_X0 + roundU(i), boardY() + 0.003, BOARD.z + 0.07);
    const markers: THREE.Object3D[] = [];
    const steps: Step[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      steps.push({
        gesture: { kind: 'tap' }, target: null, caption: i === 0 ? 'Cut a circle!' : i < ROUNDS - 1 ? 'Another circle!' : 'The last one!', icon: '🥛',
        begin() {
          if (i === 0) {
            c.reframe({ side: 180, pitch: 60, fov: 42, frame: [V(SHEET_X0, r.top, BOARD.z + 0.01), V(SHEET_X0 + 0.5, r.top, BOARD.z + 0.13), V(SHEET_X0 + 0.25, r.top + 0.18, BOARD.z + 0.07)] });
            // the glass upside down in her right hand
            glass.rotation.set(0, 0, 0);
            glass.position.copy(spot(0)).add(V(0, 0.08, 0));
            grip(r, 'glass', r.ari, 'R', glass, V(0, 0.07, 0));
            r.ari.leanTo = 0.2;
          }
          // a faint ring shows where
          const m = new THREE.Mesh(new THREE.RingGeometry(PG_R * 0.92, PG_R * 1.05, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
          m.position.copy(spot(i)).add(V(0, 0.002, 0));
          m.name = `pg_cut_${i}`;
          c.scene.add(m);
          r.done.push(m);
          markers[i] = m;
          void c.tween(0.35, (k) => glass.position.lerp(spot(i).add(V(0, 0.08, 0)), k));
        },
        targets: () => [markers[i]],
        async react() {
          const at = spot(i);
          // press, twist, lift
          await c.tween(0.18, (k) => glass.position.copy(at).add(V(0, 0.08 - 0.08 * k, 0)));
          audio.pop(0.7, 0.2);
          await c.tween(0.2, (k) => { glass.rotation.y = k * 0.8; });
          sheet.mark(roundU(i), 0, PG_R);
          await c.tween(0.18, (k) => glass.position.copy(at).add(V(0, 0.08 * k, 0)));
          markers[i].visible = false;
          c.fx.burst(at.clone().add(V(0, 0.01, 0)), 0xffffff, 3);
          if (i === ROUNDS - 1) {
            ungrip(r, 'glass', r.ari, 'R');
            r.ari.leanTo = 0;
            glass.rotation.set(Math.PI, 0, 0);
            glass.position.copy(SHELF.glass).setY(r.top + 0.092 * PG_S);
            // Babcia lifts the rounds out: holes in the sheet, the rounds in a row nearer her
            sayB('Now lift them out.', 1.8);
            for (let j = 0; j < ROUNDS; j++) {
              sheet.cut(roundU(j), 0, PG_R);
              const f = new FoldRound();
              f.group.position.copy(spot(j));
              f.group.scale.setScalar(PG_S);
              // unturned: its folding half (local +z) is the half nearest her, so she folds it away from her onto the
              // filling, her hands never cross the round, and the pinched edge ends on the far side, toward the camera
              c.scene.add(f.group);
              r.folds.push(f);
              audio.pop(1.2 + j * 0.05, 0.12);
              await c.wait(0.08);
            }
            // the scraps away (Babcia will roll them again later)
            await c.wait(0.3);
            const y = boardY() + 0.002;
            await c.tween(0.4, (k) => { sheet.mesh.position.y = 0.06 * k; sheet.mesh.scale.setScalar(1 - 0.9 * k); });
            sheet.mesh.visible = false;
            sheet.mesh.position.y = 0;
            sheet.mesh.scale.setScalar(1);
            // the rounds slide a little nearer her
            const from = r.folds.map((f) => f.group.position.clone());
            await c.tween(0.4, (k) => r.folds.forEach((f, j) => f.group.position.lerpVectors(from[j], V(BOARD.x - 0.2 + j * 0.08, y, BOARD.z + 0.03), k)));
            r.chapter = 4;
          }
        },
      });
    }
    return steps;
  }

  // ================================================================== 5. fill, fold, pinch
  function chapterFill(c: ActivityCtx, r: Run): Step[] {
    const spoon = r.o.pg_spoon;
    const steps: Step[] = [];
    const bowlTop = () => worldPos(r.o.pg_bowl).add(V(0, 0.09, 0));
    /** Arianna does the three rounds at the right end, nearest her; Babcia shows hers on the first. */
    const mine = [3, 2, 1];
    for (let n = 0; n < mine.length; n++) {
      const fi = () => r.folds[mine[n]];
      steps.push({
        gesture: { kind: 'tap' }, target: r.o.pg_bowl, caption: 'Spoon the filling!', icon: '🥄',
        begin() {
          // the bowl and this round
          c.reframe(workCam([r.o.pg_bowl, ...r.folds.slice(1).map((f) => f.group)]));
        },
        async react() {
          const f = fi();
          spoon.visible = true;
          spoon.rotation.set(0, 0, 0);
          setWorldPos(spoon, bowlTop());
          grip(r, 'spoon', r.ari, 'R', spoon, V(0, 0, 0));
          const blob = f.filling;
          const over = worldPos(f.filling).add(V(0, 0.05, 0));
          await c.tween(0.25, (k) => setWorldPos(spoon, bowlTop().add(V(0, -0.04 * Math.sin(k * Math.PI), 0))));
          await c.tween(0.4, (k) => setWorldPos(spoon, arcPoint(bowlTop(), over, 0.06, k)));
          await c.tween(0.2, (k) => { spoon.rotation.z = k * 1.6; });
          blob.visible = true;
          blob.scale.setScalar(0.01);
          await c.tween(0.2, (k) => blob.scale.set(1.25 * k, 0.6 * k, k).multiplyScalar(1));
          blob.scale.set(1, 1, 1);
          audio.squish();
          ungrip(r, 'spoon', r.ari, 'R');
          spoon.visible = false;
        },
      });
      steps.push({
        gesture: { kind: 'swipe', dir: 'down' }, target: null, caption: 'Fold it over!', icon: '🌙',
        targets: () => [fi().group],
        begin() {
          const f = fi();
          const p = worldPos(f.group);
          // over the round from in front, high: the round in the middle, her hands at its two sides, her face above
          c.reframe(workCam([p.clone().add(V(-0.17, 0, -0.12)), p.clone().add(V(0.17, 0, 0.14)), p.clone().add(V(0, 0.06, 0))], { pitch: 62, fov: 34 }));
          // her fingertips take the near edge at its two sides
          r.ari.hand('L', p.clone().add(V(-EDGE_X, 0.01, EDGE_Z)), { flat: 0.5 });
          r.ari.hand('R', p.clone().add(V(EDGE_X, 0.01, EDGE_Z)), { flat: 0.5 });
          r.ari.leanTo = 0.2;
          r.ari.look = p;
        },
        async react() {
          const f = fi();
          const p = worldPos(f.group);
          await c.tween(0.5, (k) => {
            f.set(k);
            const a = Math.PI * k;
            // the near edge goes up and over, away from her: the fingertips follow it
            const tip = V(0, 0.01 + Math.sin(a) * EDGE_Z, Math.cos(a) * EDGE_Z);
            r.ari.hand('L', p.clone().add(V(-EDGE_X, 0, 0)).add(tip));
            r.ari.hand('R', p.clone().add(V(EDGE_X, 0, 0)).add(tip));
          });
          audio.pop(0.9, 0.15);
          // the hands come back off it to her side, so the half moon shows
          const l0 = p.clone().add(V(-EDGE_X, 0.01, -EDGE_Z)), r0 = p.clone().add(V(EDGE_X, 0.01, -EDGE_Z));
          await c.tween(0.3, (k) => {
            r.ari.hand('L', l0.clone().lerp(p.clone().add(V(-0.13, 0.03, 0.1)), k));
            r.ari.hand('R', r0.clone().lerp(p.clone().add(V(0.13, 0.03, 0.1)), k));
          });
        },
      });
      steps.push({
        gesture: { kind: 'rub', amount: 300 }, target: null, caption: 'Pinch the edge!', icon: '🤏',
        targets: () => [fi().group],
        begin() {
          const f = fi();
          const pn = new Pinches();
          pn.group.position.copy(f.group.position);
          pn.group.scale.setScalar(PG_S);
          c.scene.add(pn.group);
          r.done.push(pn.group);
          r.pinches[n] = pn;
          r.ari.free('L');
          // over the half moon from in front, a little to her right: the edge and its pinches toward the camera
          const p = worldPos(f.group);
          c.reframe(workCam([p.clone().add(V(-0.16, 0, -0.12)), p.clone().add(V(0.16, 0, 0.13)), p.clone().add(V(0, 0.05, 0))], { side: 165, pitch: 58, fov: 34 }));
        },
        progress(k) {
          const pn = r.pinches[n], f = fi();
          const shown = pn.set(k);
          // the hand sits just outside the edge, the fingertips on it: the pierogi stays in sight
          const loc = pn.at(Math.max(0, shown - 1));
          loc.add(loc.clone().setY(0).normalize().multiplyScalar(0.022));
          r.ari.hand('R', f.group.localToWorld(loc).add(V(0, 0.01, 0)), { flat: 0 });
          if (shown > (pn.group.userData.last ?? 0)) { pn.group.userData.last = shown; audio.pop(1.6 + shown * 0.03, 0.08); }
        },
        async react() {
          const f = fi(), pn = r.pinches[n];
          r.ari.free('R');
          r.ari.leanTo = 0;
          // the folded round becomes a real pierogi
          const real = pg(r, 'pg_pierogi');
          real.position.copy(f.group.position);
          // (unturned: the round, pinched edge away from her, like the folds)
          c.scene.add(real);
          r.done.push(real);
          f.group.visible = false;
          pn.group.visible = false;
          void boing(c, real);
          audio.sparkle(0.12);
          sayB(['Perfect!', 'You are fast!', 'Like a real Polish girl!'][n], 1.8);
        },
      });
      if (n === 0) {
        steps.push({
          // Babcia shows her rope edge on one of hers
          gesture: { kind: 'tap' }, target: null, caption: 'Watch Babcia!', icon: '👵',
          targets: () => [r.folds[0].group],
          begin() {
            // her round in the middle, from across the island: she turns it round so its round edge faces her, and her
            // hand works that edge from her side, so her arm never lies over it (the camera is on the far side)
            const q = worldPos(r.folds[0].group);
            c.reframe(workCam([q.clone().add(V(-0.2, 0, -0.1)), q.clone().add(V(0.2, 0, 0.2)), q.clone().add(V(0, 0.05, 0.05))], { side: 180, pitch: 56, fov: 34 }));
          },
          async react() {
            const f = r.folds[0];
            sayB('My way: the falbanka, a little rope!', 2.6);
            f.filling.visible = true;
            await c.tween(0.4, (k) => f.set(k));
            const p = worldPos(f.group);
            // she turns it round (half a turn) so the round edge is on her side
            const y0 = f.group.rotation.y;
            if (r.bab) {
              r.bab.leanTo = 0.3;
              r.bab.look = p;
              r.bab.hand('R', p.clone().add(V(0, 0.02, -PG_R * 0.5)), { flat: 0.6 });
            }
            await c.tween(0.45, (k) => {
              f.group.rotation.y = y0 + Math.PI * k;
              f.group.position.y = p.y + Math.sin(Math.PI * k) * 0.008;
            });
            if (r.bab) {
              // the rope: her fingers go round the edge from just outside it; her other hand steadies it on her side
              await c.tween(1.6, (k) => {
                const a = Math.PI * k;
                r.bab!.hand('R', p.clone().add(V(Math.cos(Math.PI - a) * PG_R * 1.12, 0.014, Math.sin(a) * PG_R * 1.1)), { flat: 0 });
                r.bab!.hand('L', p.clone().add(V(-PG_R * 1.35, 0.012, PG_R * 0.3)), { flat: 0.6 });
              });
              r.bab.free('R');
              r.bab.free('L');
              r.bab.leanTo = 0;
            }
            const real = pg(r, 'pg_pierogi_frill');
            real.position.copy(f.group.position);
            real.rotation.y = f.group.rotation.y;
            c.scene.add(real);
            r.done.push(real);
            f.group.visible = false;
            void boing(c, real);
            audio.sparkle(0.15);
            await c.wait(0.9);   // a look at the rope edge before the wider picture
            c.reframe(workCam([...r.folds.map((x) => x.group), r.o.pg_bowl]));
          },
        });
      }
    }
    steps.push({
      gesture: { kind: 'tap' }, target: r.o.pg_tray, caption: 'Babcia speed!', icon: '⚡',
      begin() {
        c.reframe(workCam([r.o.pg_board, r.o.pg_tray], { pitch: 52 }));
      },
      async react() {
        sayB('Babcia speed!', 1.4);
        // the rest are done in a blur (Babcia rolls the scraps again too): the tray fills up
        const tray = r.o.pg_tray;
        for (const f of r.folds) if (f.group.visible) { f.group.visible = false; }
        const all = r.done.filter((o) => o.name === 'pg_pierogi' || o.name === 'pg_pierogi_frill');
        const spots = traySpots(tray);
        for (let j = 0; j < 12; j++) {
          let o = all[j];
          if (!o) {
            o = pg(r, j % 3 === 0 ? 'pg_pierogi_frill' : 'pg_pierogi');
            o.position.copy(BOARD).setY(r.top + 0.03).add(V(-0.15, 0, 0));
            c.scene.add(o);
            r.done.push(o);
          }
          const from = o.position.clone();
          o.rotation.y = 0;
          void c.tween(0.3, (k) => o.position.copy(arcPoint(from, spots[j], 0.12, k)));
          audio.pop(1 + j * 0.04, 0.1);
          if (r.bab) r.bab.hand(j % 2 ? 'R' : 'L', from.clone().add(V(0, 0.02, 0)));
          await c.wait(0.12);
        }
        r.bab?.free('L');
        r.bab?.free('R');
        await c.wait(0.3);
        r.chapter = 5;
        sayA('Twelve pierogi!', 1.8);
        cheer(r, true);
      },
    });
    return steps;
  }

  // ================================================================== 6 and 7. the stove: boil, fry, serve
  function chapterStove(c: ActivityCtx, r: Run): Step[] {
    // Hands-on at the stove: she drags the pierogi into the boiling water (Babcia's hand takes each one over the
    // pot), stirs with her finger, scoops the floaters into the pan, flips them golden with swipes up, swipes them
    // onto the plate, draws the sour cream on with the spoon and sprinkles the dill. Every step's react() finishes
    // whatever is left, so the button's hand and the test hook always get to the end.
    const pot = r.o.pg_pot, tray = r.o.pg_tray, sp = r.o.pg_slotted;
    let water: THREE.Mesh | null = null, pan: THREE.Object3D | null = null, plate: THREE.Object3D | null = null;
    const inPot: THREE.Object3D[] = [];
    const swirl = new Map<THREE.Object3D, { a: number; rr: number }>();
    const floaters: THREE.Object3D[] = [];
    const inPan: THREE.Object3D[] = [];
    const her = c.player.actor;
    const UP = V(0, 1, 0);
    const potTop = () => worldPos(pot).add(V(0, 0.16, 0));
    const flat = (v: THREE.Vector3) => v.clone().setY(0);
    const isPier = (o: THREE.Object3D) => o.name === 'pg_pierogi' || o.name === 'pg_pierogi_frill';
    const onTray = () => r.done.filter((o) => isPier(o) && o.visible && !inPot.includes(o));
    /** A spot in the pot by its turn and its distance from the middle; `up` 0 is under the water, 1 floating. */
    const inWater = (s: { a: number; rr: number }, up = 0) => potTop().add(V(Math.cos(s.a) * s.rr, -0.06 + 0.035 * up, Math.sin(s.a) * s.rr));
    const panSpot = (i: number) => worldPos(pan!).add(V(-0.055 + (i % 2) * 0.11, 0.014, -0.045 + Math.floor(i / 2) * 0.09));
    /** The nearest of `list` under the finger (null: none in reach). */
    const nearest = (list: THREE.Object3D[], x: number, y: number, api: TouchApi) => {
      let best: THREE.Object3D | null = null, bd = Infinity;
      for (const o of list) {
        const d = api.hit(o, x, y, 18);
        if (d === null) continue;
        const b = api.box(o);
        const dd = d * 1000 + Math.hypot(x - (b.x + b.w / 2), y - (b.y + b.h / 2));
        if (dd < bd) { bd = dd; best = o; }
      }
      return best;
    };
    /** Golden in the butter: k 0 (pale) .. 1 (golden), on each pierogi's own colour. */
    const tint = (o: THREE.Object3D, k: number) => o.traverse((x) => {
      const m = x as THREE.Mesh;
      if (!m.isMesh) return;
      if (!m.userData.own) {
        m.material = (m.material as THREE.Material).clone();
        m.userData.own = true;
        m.userData.base = (m.material as THREE.MeshStandardMaterial).color.clone();
      }
      const b = m.userData.base as THREE.Color;
      (m.material as THREE.MeshStandardMaterial).color.setRGB(b.r * (1 - 0.04 * k), b.g * (1 - 0.36 * k), b.b * (1 - 0.72 * k));
    });
    const steps: Step[] = [];
    /** Arianna (and her stool) along the stove. */
    const ariGo = (x: number) => {
      const x0 = her.object.position.x, stool = r.o.pg_stool;
      return c.tween(0.35, (k) => { stool.position.x = her.object.position.x = x0 + (x - x0) * k * k * (3 - 2 * k); });
    };
    /** Babcia back beside the stove from her step aside. */
    const babBack = () => {
      const p = r.babPose;
      if (!p) return Promise.resolve();
      const x0 = p.x;
      return c.tween(0.35, (k) => { p.x = x0 + (STOVE.bab.x - x0) * k * k * (3 - 2 * k); });
    };

    // ---------------------------------------------------------------- to the stove
    steps.push({
      gesture: { kind: 'tap' }, target: tray, caption: 'To the stove!', icon: '🔥',
      async react() {
        // the tray, the stool and the two of them over to the stove; the pot is on, the water boils
        r.ari.freeAll();
        r.bab?.freeAll();
        const pier = r.done.filter((o) => isPier(o) && o.visible);
        const pierOff = pier.map((o) => o.position.clone().sub(tray.position));
        await c.tween(0.3, (k) => { her.object.position.y = STOOL_H * (1 - k); });
        her.object.position.y = 0;
        // filmed from across: the stove and its worktops stay (the wall and the shelf over them go)
        for (const n of STOVE_PARTS) { const o = c.house.getObjectByName(n); if (o) o.userData.keepSolid = true; }
        const stool = r.o.pg_stool;
        // (a cut: the camera goes to the stove while they cross the kitchen)
        her.object.position.set(STOVE.ari.x, STOOL_H, STOVE.ari.z);
        her.yaw = Math.PI;
        stool.position.set(STOVE.ari.x, 0, STOVE.ari.z + 0.03);
        if (r.babPose) { r.babPose.x = STOVE.bab.x; r.babPose.z = STOVE.bab.z; r.babPose.yaw = STOVE.bab.yaw; }
        const top = topAt(c, STOVE.tray.x, STOVE.tray.z, STOVE.tray.y);
        tray.position.set(STOVE.tray.x, top, STOVE.tray.z);
        pier.forEach((o, i) => o.position.copy(tray.position).add(pierOff[i]));
        pot.visible = true;
        pot.scale.setScalar(1);
        pot.rotation.set(0, 0, 0);
        pot.position.copy(STOVE.pot).setY(topAt(c, STOVE.pot.x, STOVE.pot.z, STOVE.pot.y));
        water = new THREE.Mesh(new THREE.CircleGeometry(0.128, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9fd3ee, roughness: 0.15, transparent: true, opacity: 0.5, depthWrite: false }));
        water.position.copy(pot.position).add(V(0, 0.13, 0));
        c.scene.add(water);
        r.done.push(water);
        r.steam.group.visible = true;
        r.steam.group.position.copy(water.position);
        // the house's own pan steps aside for ours (and the pancake things beside it: they lay under our tray and plate)
        for (const n of [...['pan', 'plate', 'spatula', 'bowl', 'ladle'].map((x) => 'st_cook_' + x), ...SHELF_THINGS]) {
          const hp = c.house.getObjectByName(n);
          if (hp) stash(r, hp);
        }
        pan = pg(r, 'pg_pan');
        pan.position.copy(STOVE.pan).setY(topAt(c, STOVE.pan.x, STOVE.pan.z, STOVE.pan.y));
        pan.rotation.y = Math.PI;
        c.scene.add(pan);
        r.done.push(pan);
        c.reframe(stoveCam(stoveFrame([pot, pan, tray]), { side: 180, pitch: 56, fov: 44, cut: true }));
        r.ari.look = potTop();
        if (r.bab) r.bab.look = potTop();
        audio.bubbles(4);
        sayB('The water is boiling!', 1.4);
        await c.wait(0.5);
      },
    });

    // ---------------------------------------------------------------- drag them into the pot
    {
      const DROPS = 4;
      let drops = 0, finished = false;
      let held: { o: THREE.Object3D; x: number; y: number; drag: boolean; home: THREE.Vector3 } | null = null;
      const flights: Promise<void>[] = [];
      /** Into the water with a splash (its spot: round the pot, a little further out each time). */
      const plop = (o: THREE.Object3D, h = 0.14) => {
        inPot.push(o);
        const n = inPot.length;
        const s = { a: n * 2.4, rr: 0.03 + 0.06 * ((n * 7) % 5) / 5 };
        swirl.set(o, s);
        const from = o.position.clone();
        const f = c.tween(0.34, (k) => o.position.copy(arcPoint(from, inWater(s), h, k))).then(() => {
          if (!c.live) return;
          audio.splash(0.16 + Math.random() * 0.08);
          c.fx.burst(inWater(s, 1).add(V(0, 0.02, 0)), 0xbfe6ff, 6);
        });
        flights.push(f);
        return f;
      };
      const letGoOf = () => { if (r.bab) r.bab.look = potTop(); };
      /** Babcia a step to her right and back (her head stood in the middle of the shot from above). */
      const aside = (dx: number) => {
        const p = r.babPose;
        if (!p) return Promise.resolve();
        const x0 = p.x;
        return c.tween(0.35, (k) => { p.x = x0 + dx * k * k * (3 - 2 * k); });
      };
      steps.push({
        gesture: { kind: 'tap' }, caption: 'Drop them in!', icon: '💦',
        get target() { return onTray()[0] ?? tray; },
        targets: () => onTray().filter((o) => o !== held?.o),
        meter: () => Math.min(1, drops / DROPS),
        begin() {
          // from right above the pot and the tray: both whole in the picture, so the drag goes from one to the other
          void aside(0.3);
          const t = worldPos(tray);
          c.reframe(stoveCam([potTop().add(V(-0.16, 0, -0.12)), potTop().add(V(0, 0, 0.14)), t.clone().add(V(0.22, 0, -0.15)), t.clone().add(V(0.22, 0, 0.15))], { side: 180, pitch: 62 }));
        },
        aim(api) {
          const o = onTray()[0];
          return o ? api.screen(worldPos(o)) : null;
        },
        touch(x, y, api) {
          if (finished || drops >= DROPS) return true;
          const o = nearest(onTray(), x, y, api);
          if (!o) return false;
          api.progress();
          held = { o, x, y, drag: false, home: o.position.clone() };
          o.position.y += 0.03;
          void boing(c, o, 0.2);
          audio.squish();
          if (r.bab) r.bab.look = worldPos(o);
          r.ari.look = worldPos(o);
          return true;
        },
        move(x, y, api) {
          if (!held) return;
          if (!held.drag && Math.hypot(x - held.x, y - held.y) < 10) return;
          held.drag = true;
          api.progress();
          const p = api.floor(x, y, potTop().y + 0.06);
          if (!p) return;
          setWorldPos(held.o, p);
          r.ari.look = p;
        },
        up(x, y, api) {
          if (!held) return;
          const h = held;
          held = null;
          letGoOf();
          const over = !h.drag || api.hit(pot, x, y, 24) !== null || flat(worldPos(h.o)).distanceTo(flat(potTop())) < 0.2;
          if (!over) {
            // not over the pot: back onto the tray
            const from = h.o.position.clone();
            void c.tween(0.28, (k) => h.o.position.copy(arcPoint(from, h.home, 0.05, k)));
            return;
          }
          drops++;
          const s = api.screen(potTop());
          api.good(s.x, s.y, `${drops}`);
          void plop(h.o, h.drag ? 0.06 : 0.14);
          if (drops >= DROPS) api.done();
        },
        async react() {
          finished = true;
          if (held) { const h = held; held = null; letGoOf(); void plop(h.o); }
          await Promise.all(flights);
          // the rest: Babcia's turn, plop plop plop
          const rest = onTray();
          if (rest.length) sayB('Babcia does the rest. Plop, plop!', 2);
          for (const o of rest) { void plop(o); await c.wait(0.09); }
          await Promise.all(flights);
          r.ari.look = potTop();
        },
      });
    }

    // ---------------------------------------------------------------- stir with her finger
    {
      const TURN = Math.PI * 4;
      let turned = 0, lastA: number | null = null, lx = 0, ly = 0;
      const spoonAt = (x: number, y: number, api: TouchApi) => {
        const c0 = potTop(), p = api.plane(x, y, UP, c0);
        if (!p) return;
        const d = flat(p).sub(flat(c0));
        if (d.length() > 0.085) d.setLength(0.085);
        bowlAt(sp, c0.clone().add(d).add(V(0, -0.02, 0)));
      };
      const swirlBy = (d: number) => {
        for (const o of inPot) {
          const s = swirl.get(o)!;
          s.a += d * 0.8;
          o.position.copy(inWater(s)).add(V(0, Math.sin(s.a * 3) * 0.006, 0));
          o.rotation.y -= d * 0.8;
        }
      };
      steps.push({
        gesture: { kind: 'rub', amount: 1 }, target: pot, caption: 'Stir round and round!', icon: '🥄',
        meter: () => Math.min(1, turned / TURN),
        begin() {
          // high over the pot, looking in: the pierogi in the water, and soon the ones that float up
          const p = worldPos(pot);
          c.reframe(stoveCam([p.clone().add(V(-0.24, 0.1, -0.14)), p.clone().add(V(0.2, 0.1, 0.1)), V(STOVE.pot.x - 0.24, 1.3, STOVE.ari.z)]));
          sp.visible = true;
          spoonLean(sp, V(-0.45, 1, 0.8));
          bowlAt(sp, potTop().add(V(0.05, -0.02, 0)));
          // Arianna stirs: a step along to the pot, the spoon in her hand (Babcia stays aside, watching)
          void ariGo(STOVE.pot.x - 0.24);
          grip(r, 'slot', r.ari, 'R', sp, V(0, 0, 0));
          r.ari.look = potTop();
        },
        area(api) { return { ...api.box(pot), name: 'pot' }; },
        aim(api) { return api.screen(potTop()); },
        touch(x, y, api) {
          if (turned >= TURN) return true;
          if (api.hit(pot, x, y, 30) === null) return false;
          const s = api.screen(potTop());
          lastA = Math.atan2(y - s.y, x - s.x);
          lx = x; ly = y;
          spoonAt(x, y, api);
          api.progress();
          return true;
        },
        move(x, y, api) {
          if (lastA === null || turned >= TURN) return;
          spoonAt(x, y, api);
          const s = api.screen(potTop());
          if (Math.hypot(x - s.x, y - s.y) < 6) return;
          const a = Math.atan2(y - s.y, x - s.x);
          let d = a - lastA;
          if (d > Math.PI) d -= Math.PI * 2;
          if (d < -Math.PI) d += Math.PI * 2;
          lastA = a;
          // (round and round counts, and so does any other good stirring: to and fro, small rounds beside the middle)
          turned += Math.max(Math.abs(d), Math.hypot(x - lx, y - ly) / 40);
          lx = x; ly = y;
          swirlBy(d);
          api.progress();
          if (Math.random() < 0.08) audio.bubbles(1);
          if (turned >= TURN) api.done();
        },
        up() { lastA = null; },
        async react() {
          lastA = null;
          // (the test hook, or the button let go early: the spoon finishes its rounds by itself)
          if (turned < TURN) {
            const left = TURN - turned;
            let was = 0;
            await c.tween(Math.min(1, left / TURN + 0.3), (k) => {
              const a = left * k, d = a - was;
              was = a;
              swirlBy(d);
              bowlAt(sp, potTop().add(V(Math.cos(turned + a) * 0.06, -0.02, Math.sin(turned + a) * 0.06)));
            });
            turned = TURN;
          }
          sayB('Wait... watch them!', 1.8);
          await c.wait(0.6);
          // they rise and float, one after another
          for (let j = 0; j < Math.min(4, inPot.length); j++) {
            const o = inPot[j], s = swirl.get(o)!;
            floaters.push(o);
            const from = o.position.clone();
            void c.tween(0.5, (k) => o.position.lerpVectors(from, inWater(s, 1), k));
            await c.wait(0.15);
          }
          sayA('They float!', 1.6);
          await c.wait(0.4);
        },
      });
    }

    // ---------------------------------------------------------------- scoop the floaters into the pan
    {
      const SCOOPS = 4;
      let finished = false;
      let held: { o: THREE.Object3D; x: number; y: number; drag: boolean } | null = null;
      const flights: Promise<void>[] = [];
      const left = () => floaters.filter((o) => !inPan.includes(o));
      const rest = () => potTop().add(V(0.07, 0.03, 0.04));
      /** Off the spoon into the pan, with a sizzle; the spoon goes back over the pot. */
      const toPan = (o: THREE.Object3D, h: number) => {
        const i = inPan.length;
        inPan.push(o);
        const from = o.position.clone(), to = panSpot(i);
        const f = c.tween(0.4, (k) => {
          const p = arcPoint(from, to, h, k);
          o.position.copy(p);
          bowlAt(sp, p.clone().add(V(0, -0.008, 0)));
        }).then(async () => {
          if (!c.live) return;
          audio.sizzle(0.5);
          c.fx.burst(to.clone().add(V(0, 0.03, 0)), 0xffe08a, 5);
          sp.updateMatrixWorld(true);
          const s0 = sp.localToWorld(SPOON_BOWL.clone());
          await c.tween(0.25, (k) => bowlAt(sp, s0.clone().lerp(rest(), k)));
        });
        flights.push(f);
        return f;
      };
      steps.push({
        gesture: { kind: 'tap' }, caption: 'Scoop them out!', icon: '🥄',
        get target() { return left()[0] ?? pot; },
        targets: () => left().filter((o) => o !== held?.o),
        meter: () => Math.min(1, inPan.length / SCOOPS),
        begin() {
          // the pot and the pan side by side, from up high: the scoop goes from one to the other
          c.reframe(stoveCam([potTop().add(V(0.14, 0, 0)), worldPos(pan!).add(V(-0.13, 0.04, 0)), worldPos(pan!).add(V(0, 0.04, -0.14)), potTop().add(V(0, 0, -0.14)), V(STOVE.pot.x - 0.24, 1.25, STOVE.ari.z)]));
          r.steam.group.position.copy(worldPos(pan!).add(V(0, 0.04, 0)));
          bowlAt(sp, rest());
        },
        aim(api) {
          const o = left()[0];
          return o ? api.screen(worldPos(o)) : null;
        },
        touch(x, y, api) {
          if (finished || inPan.length >= SCOOPS) return true;
          const o = nearest(left(), x, y, api);
          if (!o) return false;
          api.progress();
          held = { o, x, y, drag: false };
          // the slotted spoon slides in under it and lifts it out of the water
          bowlAt(sp, worldPos(o).add(V(0, -0.008, 0)));
          o.position.y += 0.03;
          bowlAt(sp, worldPos(o).add(V(0, -0.008, 0)));
          audio.splash(0.08);
          r.ari.look = worldPos(o);
          return true;
        },
        move(x, y, api) {
          if (!held) return;
          if (!held.drag && Math.hypot(x - held.x, y - held.y) < 10) return;
          held.drag = true;
          api.progress();
          const p = api.floor(x, y, potTop().y + 0.05);
          if (!p) return;
          setWorldPos(held.o, p);
          bowlAt(sp, p.clone().add(V(0, -0.008, 0)));
          r.ari.look = p;
        },
        up(x, y, api) {
          if (!held) return;
          const h = held;
          held = null;
          const over = !h.drag || api.hit(pan!, x, y, 24) !== null || flat(worldPos(h.o)).distanceTo(flat(worldPos(pan!))) < 0.15;
          if (!over) {
            // not over the pan: back into the water
            const s = swirl.get(h.o)!, from = h.o.position.clone();
            void c.tween(0.28, (k) => h.o.position.copy(arcPoint(from, inWater(s, 1), 0.04, k)));
            void c.tween(0.28, (k) => bowlAt(sp, worldPos(h.o).lerp(rest(), k)));
            return;
          }
          const s = api.screen(worldPos(pan!));
          api.good(s.x, s.y, `${inPan.length + 1}`);
          void toPan(h.o, h.drag ? 0.04 : 0.12);
          r.ari.look = worldPos(pan!);
          if (inPan.length >= SCOOPS) api.done();
        },
        async react() {
          finished = true;
          if (held) { const h = held; held = null; void toPan(h.o, 0.1); }
          await Promise.all(flights);
          for (const o of left()) { await toPan(o, 0.12); }
          await Promise.all(flights);
          ungrip(r, 'slot', r.ari, 'R');
          await Promise.all([popOut(c, sp, 0.2), ariGo(STOVE.ari.x), babBack()]);
          sp.visible = false;
          sayB('The rest are for later!', 1.8);
        },
      });
    }

    // ---------------------------------------------------------------- flip them golden
    {
      const up = new Map<THREE.Object3D, boolean>();
      const H = 0.017 * PG_S;
      const words = ['Flip them!', 'Flip again!', 'One more flip!'];
      for (let i = 0; i < 3; i++) {
        steps.push({
          gesture: { kind: 'swipe', dir: 'up' }, target: null, caption: words[i], icon: '🍳',
          targets: () => [pan!],
          begin() {
            if (i > 0) return;
            // the pan and her face over it: the hop up out of the pan shows
            c.reframe(stoveCam([worldPos(pan!).add(V(-0.15, 0, 0.13)), worldPos(pan!).add(V(0.15, 0, -0.13)), worldPos(pan!).add(V(0, 0.24, 0)), V(STOVE.ari.x, 1.22, STOVE.ari.z)]));
            r.ari.look = worldPos(pan!);
            if (r.bab) r.bab.look = worldPos(pan!);
            sayB('Swipe up, and they flip!', 2);
          },
          async react() {
            // a jolt of the pan, and up they go, turning over in the air; each time a little more golden
            const p0 = pan!.position.clone();
            void c.tween(0.25, (k) => { pan!.position.y = p0.y + Math.sin(k * Math.PI) * 0.025; }).then(() => pan!.position.copy(p0));
            audio.whoosh(1.3);
            const k1 = (i + 1) / 3, k0 = i / 3;
            await Promise.all(inPan.map(async (o, j) => {
              await c.wait(j * 0.04);
              const q0 = o.quaternion.clone(), y0 = o.position.y, was = up.get(o) ?? false;
              const axis = V(1, 0, 0);
              await c.tween(0.55, (k) => {
                o.position.y = y0 + Math.sin(k * Math.PI) * (0.13 + j * 0.01) + (was ? -H : H) * k;
                o.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(axis, Math.PI * k).multiply(q0));
                tint(o, k0 + (k1 - k0) * k);
              });
              up.set(o, !was);
            }));
            audio.sizzle(0.6);
            c.fx.burst(worldPos(pan!).add(V(0, 0.05, 0)), 0xffd36b, 8);
            if (i === 2) sayB('Złote! Golden!', 1.8);
            await c.wait(0.15);
          },
        });
      }
    }

    // ---------------------------------------------------------------- swipe them onto the plate
    steps.push({
      gesture: { kind: 'swipe', dir: flat(STOVE.plate).sub(flat(STOVE.pan)).normalize() }, target: null, caption: 'Onto the plate!', icon: '🍽️',
      targets: () => [pan!],
      begin() {
        // the empty tray goes; a plate on the counter at her side
        void popOut(c, tray, 0.25);
        plate = makePlate();
        plate.position.set(STOVE.plate.x, topAt(c, STOVE.plate.x, STOVE.plate.z, STOVE.plate.y), STOVE.plate.z);
        c.scene.add(plate);
        r.done.push(plate);
        void popIn(c, plate, 0.3);
        const q = worldPos(plate);
        c.reframe(stoveCam([q.clone().add(V(-0.16, 0, 0)), q.clone().add(V(0, 0, -0.16)), q.clone().add(V(0, 0, 0.12)), pan!, V(STOVE.ari.x, 1.22, STOVE.ari.z)]));
        r.ari.look = worldPos(plate);
      },
      async react() {
        // they slide off the pan in a row and land in a ring on the plate
        const pl = plate!;
        const flights = inPan.map(async (o, j) => {
          await c.wait(j * 0.1);
          const a = j * Math.PI / 2 + Math.PI / 4;
          const to = pl.localToWorld(V(Math.cos(a) * 0.055, 0.019, Math.sin(a) * 0.055));
          const from = o.position.clone(), y0 = o.rotation.y;
          await c.tween(0.42, (k) => { o.position.copy(arcPoint(from, to, 0.12, k)); o.rotation.y = y0 + (-a - y0) * k; });
          pl.attach(o);
          audio.pop(1 + j * 0.1);
        });
        await Promise.all(flights);
        r.steam.group.position.copy(worldPos(pl).add(V(0, 0.05, 0)));
      },
    });

    // ---------------------------------------------------------------- draw the sour cream on
    {
      const BLOBS = 12;
      const spoon = r.o.pg_spoon;
      const blobs: THREE.Object3D[] = [];
      const blobGeo = new THREE.SphereGeometry(0.016, 14, 9).scale(1, 0.55, 1);
      const blobMat = new THREE.MeshStandardMaterial({ color: 0xfffdf6, roughness: 0.35 });
      let last: THREE.Vector3 | null = null, travel = 0;
      /** The top of whatever is on the plate under a point (the pierogi, or the plate). */
      const surface = (p: THREE.Vector3) => {
        const ray = new THREE.Raycaster(p.clone().setY(p.y + 0.3), V(0, -1, 0), 0, 0.6);
        const hit = ray.intersectObject(plate!, true).find((h) => h.object.visible && !blobs.includes(h.object));
        return hit ? hit.point.y : worldPos(plate!).y + 0.02;
      };
      const onPlate = (x: number, y: number, api: TouchApi) => {
        const q = worldPos(plate!).add(V(0, 0.03, 0)), p = api.plane(x, y, UP, q);
        if (!p) return null;
        const d = flat(p).sub(flat(q));
        if (d.length() > 0.17) return null;
        if (d.length() > 0.085) d.setLength(0.085);
        return q.clone().add(d);
      };
      const spoonTo = (p: THREE.Vector3) => bowlAt(spoon, V(p.x, surface(p) + 0.03, p.z));
      const addBlob = (p: THREE.Vector3) => {
        if (blobs.length >= BLOBS) return;
        const b = new THREE.Mesh(blobGeo, blobMat);
        b.position.set(p.x, surface(p) + 0.004, p.z);
        b.rotation.y = Math.random() * 3;
        c.scene.add(b);
        plate!.attach(b);
        blobs.push(b);
        void popIn(c, b, 0.18, b.scale.clone().multiplyScalar(0.8 + Math.random() * 0.4));
        if (blobs.length % 3 === 1) audio.squish();
      };
      steps.push({
        gesture: { kind: 'rub', amount: 1 }, target: null, caption: 'Swirl the sour cream!', icon: '🥛',
        targets: () => [plate!],
        meter: () => Math.min(1, blobs.length / BLOBS),
        begin() {
          // the plate alone, from up high: what goes on top shows
          const q = worldPos(plate!);
          c.reframe(stoveCam([q.clone().add(V(-0.17, 0, -0.15)), q.clone().add(V(0.17, 0, 0.15)), q.clone().add(V(0, 0.06, 0)), V(STOVE.ari.x, 1.22, STOVE.ari.z)], { pitch: 58 }));
          // her spoon, with a dollop on it, handle toward her
          spoon.visible = true;
          spoonLean(spoon, V(0.6, 0.8, 0.8));
          spoon.scale.setScalar(1);
          const dollop = new THREE.Mesh(blobGeo, blobMat);
          dollop.name = 'dollop';
          dollop.position.copy(SPOON_BOWL).add(V(0, 0.008, 0));
          spoon.add(dollop);
          spoonTo(worldPos(plate!).add(V(0.06, 0.03, 0.05)));
          grip(r, 'cream', r.ari, 'R', spoon, V(0, 0, 0));
          r.ari.leanTo = 0.15;
        },
        area(api) { return { ...api.box(plate!), name: 'plate' }; },
        aim(api) { return api.screen(worldPos(plate!)); },
        touch(x, y, api) {
          if (blobs.length >= BLOBS) return true;
          const p = onPlate(x, y, api);
          if (!p) return false;
          last = p;
          travel = 0;
          spoonTo(p);
          addBlob(p);
          api.progress();
          return true;
        },
        move(x, y, api) {
          if (!last || blobs.length >= BLOBS) return;
          const p = onPlate(x, y, api);
          if (!p) return;
          spoonTo(p);
          travel += p.distanceTo(last);
          last = p;
          if (travel < 0.014) return;
          travel = 0;
          addBlob(p);
          api.progress();
          if (blobs.length >= BLOBS) api.done();
        },
        up() { last = null; },
        async react() {
          last = null;
          // the rest in a swirl from the middle out
          const q = worldPos(plate!);
          for (let j = blobs.length; j < BLOBS; j++) {
            const a = j * 0.9, rr = 0.015 + 0.065 * (j / BLOBS);
            const p = q.clone().add(V(Math.cos(a) * rr, 0, Math.sin(a) * rr));
            spoonTo(p);
            addBlob(p);
            await c.wait(0.05);
          }
          spoon.getObjectByName('dollop')?.removeFromParent();
          audio.squish();
          ungrip(r, 'cream', r.ari, 'R');
          r.ari.leanTo = 0;
          await popOut(c, spoon, 0.2);
          spoon.visible = false;
        },
      });
    }

    // ---------------------------------------------------------------- sprinkle the dill
    {
      const DILL = 8;
      let n = 0, last: THREE.Vector3 | null = null, travel = 0;
      const onPlate = (x: number, y: number, api: TouchApi) => {
        const q = worldPos(plate!).add(V(0, 0.04, 0)), p = api.plane(x, y, UP, q);
        if (!p) return null;
        const d = flat(p).sub(flat(q));
        if (d.length() > 0.17) return null;
        if (d.length() > 0.08) d.setLength(0.08);
        return q.clone().add(d);
      };
      /** A pinch of dill: it falls from her fingers onto the plate. */
      const sprinkle = (p: THREE.Vector3) => {
        if (n >= DILL) return;
        n++;
        const d = pg(r, 'pg_dill');
        const to = p.clone().add(V((Math.random() - 0.5) * 0.02, 0.012, (Math.random() - 0.5) * 0.02));
        d.rotation.y = Math.random() * Math.PI * 2;
        d.position.copy(to).add(V(0, 0.06, 0));
        c.scene.add(d);
        r.done.push(d);
        const from = d.position.clone();
        void c.tween(0.25, (k) => d.position.lerpVectors(from, to, k * k)).then(() => { if (plate && d.parent) plate.attach(d); });
        r.ari.hand('R', p.clone().add(V(0, 0.08, 0.02)), { flat: 0.6 });
        if (n % 2) audio.sparkle(0.08);
      };
      steps.push({
        gesture: { kind: 'rub', amount: 1 }, target: null, caption: 'Sprinkle the dill!', icon: '🌿',
        targets: () => [plate!],
        meter: () => Math.min(1, n / DILL),
        area(api) { return { ...api.box(plate!), name: 'plate' }; },
        aim(api) { return api.screen(worldPos(plate!)); },
        touch(x, y, api) {
          if (n >= DILL) return true;
          const p = onPlate(x, y, api);
          if (!p) return false;
          last = p;
          travel = 0;
          sprinkle(p);
          api.progress();
          return true;
        },
        move(x, y, api) {
          if (!last || n >= DILL) return;
          const p = onPlate(x, y, api);
          if (!p) return;
          travel += p.distanceTo(last);
          last = p;
          r.ari.hand('R', p.clone().add(V(0, 0.08, 0.02)), { flat: 0.6 });
          if (travel < 0.022) return;
          travel = 0;
          sprinkle(p);
          api.progress();
          if (n >= DILL) api.done();
        },
        up() { last = null; },
        async react() {
          last = null;
          const q = worldPos(plate!).add(V(0, 0.04, 0));
          while (n < DILL) {
            const a = n * 2.1, rr = 0.02 + 0.05 * ((n * 3) % 4) / 4;
            sprinkle(q.clone().add(V(Math.cos(a) * rr, 0, Math.sin(a) * rr)));
            await c.wait(0.07);
          }
          await c.wait(0.3);
          audio.sparkle(0.2);
          r.chapter = 6;
          r.ari.freeAll();
          r.bab?.freeAll();
          // the finale: she picks up the plate and the two of them turn round to us
          const pl = plate!;
          const y0 = her.yaw, p0 = pl.position.clone();
          const fwd = () => V(Math.sin(her.yaw), 0, Math.cos(her.yaw));
          const held = () => her.object.position.clone().add(V(0, 0.5, 0)).addScaledVector(fwd(), 0.2);
          const hands = () => {
            const at = pl.position, rt = V(-fwd().z, 0, fwd().x);
            r.ari.hand('L', at.clone().addScaledVector(rt, -0.11).add(V(0, 0.02, 0)));
            r.ari.hand('R', at.clone().addScaledVector(rt, 0.11).add(V(0, 0.02, 0)));
          };
          r.binds.set('plate', hands);
          if (r.babPose) r.babPose.yaw = 0.35;
          r.steam.group.visible = false;
          // (a cut to the kitchen side as they turn to it; the shelf over the stove is full again)
          unstash(r, SHELF_THINGS.map((n) => c.house.getObjectByName(n)));
          c.reframe({ side: 180, pitch: 12, fov: 40, cut: true, facing: V(0, 0, 1), frame: [her.object.position.clone().add(V(0, 0.5, 0.2)), V(STOVE.ari.x, 1.45, STOVE.ari.z), V(STOVE.bab.x, 1.62, STOVE.bab.z), V(STOVE.ari.x, 0.6, STOVE.ari.z), V(STOVE.bab.x, 0.6, STOVE.bab.z)] });
          await c.tween(0.9, (k) => {
            const e = k * k * (3 - 2 * k);
            her.yaw = y0 + (Math.PI) * e;
            pl.position.lerpVectors(p0, held(), Math.min(1, e * 1.3));
          });
          her.yaw = y0 + Math.PI;
          r.ari.look = null;
          if (r.bab) r.bab.look = null;
          r.chapter = 7;
          sayB('Smacznego! Enjoy your meal!', 2.4);
          await c.wait(0.6);
          sayA('Smacznego!', 1.6);
          void fam()?.playOnce('babcia', 'cheer');
          await c.wait(1.4);
          r.binds.delete('plate');
        },
      });
    }
    return steps;
  }
}

/** A plain white plate with a lilac middle (the quest plate's look, without the pierogi it carries). */
function makePlate() {
  const g = new THREE.Group();
  g.name = 'pg_plate';
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.115, 0.016, 32).translate(0, 0.008, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.004, 32).translate(0, 0.017, 0), new THREE.MeshStandardMaterial({ color: 0xf3e6ff, roughness: 0.4 }));
  for (const m of [rim, mid]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
  return g;
}

/** A small clock face (the dough's rest, sped up). */
function makeClock() {
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.06, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const big = new THREE.Mesh(new THREE.PlaneGeometry(0.006, 0.05).translate(0, 0.022, 0.001), new THREE.MeshBasicMaterial({ color: 0x333333 }));
  const small = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.032).translate(0, 0.014, 0.002), new THREE.MeshBasicMaterial({ color: 0xe8544e }));
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.058, 0.066, 32), new THREE.MeshBasicMaterial({ color: 0xe8544e }));
  g.add(face, big, small, rim);
  return g;
}
