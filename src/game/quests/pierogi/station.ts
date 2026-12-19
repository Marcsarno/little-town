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
import type { Activity, ActivityCtx, Step, StationEntry, StationId } from '../../stations/types';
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
/** The stove from behind the two of them, high: the pot and the pan between their heads. */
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
          r.ari.leanTo = 0.22;
          r.ari.hand('L', V(d.x - 0.03, boardY() + 0.07, d.z + 0.03), { flat: 1 });
          r.ari.hand('R', V(d.x + 0.03, boardY() + 0.07, d.z + 0.03), { flat: 1 });
          r.ari.look = d.clone();
        },
        async react() {
          // push away with the heels of the hands (the dough stretches long), fold it back and turn it
          const d = dough.mesh.position.clone();
          await c.tween(0.35, (k) => {
            dough.squash = Math.sin(k * Math.PI / 2);
            dough.update();
            r.ari.hand('L', V(d.x - 0.03, boardY() + 0.06 - 0.02 * k, d.z + 0.02 - 0.08 * k), { flat: 1 });
            r.ari.hand('R', V(d.x + 0.03, boardY() + 0.06 - 0.02 * k, d.z + 0.02 - 0.08 * k), { flat: 1 });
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
            r.ari.hand('L', V(d.x - 0.03, boardY() + 0.07, d.z + 0.03 - 0.06 * (1 - k)), { flat: 1 });
            r.ari.hand('R', V(d.x + 0.03, boardY() + 0.07, d.z + 0.03 - 0.06 * (1 - k)), { flat: 1 });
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
    const pot = r.o.pg_pot, tray = r.o.pg_tray;
    let water: THREE.Mesh | null = null, pan: THREE.Object3D | null = null, plate: THREE.Object3D | null = null;
    const inPot: THREE.Object3D[] = [];
    const floaters: THREE.Object3D[] = [];
    const her = c.player.actor;
    const potTop = () => worldPos(pot).add(V(0, 0.16, 0));
    const steps: Step[] = [];
    steps.push({
      gesture: { kind: 'tap' }, target: tray, caption: 'To the stove!', icon: '🔥',
      async react() {
        // the tray, the stool and the two of them over to the stove; the pot is on, the water boils
        r.ari.freeAll();
        r.bab?.freeAll();
        const pier = r.done.filter((o) => (o.name === 'pg_pierogi' || o.name === 'pg_pierogi_frill') && o.visible);
        const pierOff = pier.map((o) => o.position.clone().sub(tray.position));
        await c.tween(0.3, (k) => { her.object.position.y = STOOL_H * (1 - k); });
        her.object.position.y = 0;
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
        water = new THREE.Mesh(new THREE.CircleGeometry(0.128, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9fd3ee, roughness: 0.15, transparent: true, opacity: 0.85 }));
        water.position.copy(pot.position).add(V(0, 0.13, 0));
        c.scene.add(water);
        r.done.push(water);
        r.steam.group.visible = true;
        r.steam.group.position.copy(water.position);
        // the house's own pan steps aside for ours
        const hp = c.house.getObjectByName('st_cook_pan');
        if (hp) stash(r, hp);
        pan = pg(r, 'pg_pan');
        pan.position.copy(STOVE.pan).setY(topAt(c, STOVE.pan.x, STOVE.pan.z, STOVE.pan.y));
        pan.rotation.y = Math.PI;
        c.scene.add(pan);
        r.done.push(pan);
        c.reframe({ side: 8, pitch: 46, fov: 46, cut: true, facing: V(0, 0, -1), frame: stoveFrame([pot, pan, tray]) });
        r.ari.look = potTop();
        if (r.bab) r.bab.look = potTop();
        audio.bubbles(4);
        sayB('The water is boiling. Babcia does the hot part!', 2.6);
        await c.wait(0.5);
      },
    });
    for (let i = 0; i < 4; i++) {
      steps.push({
        gesture: { kind: 'tap' }, target: tray, caption: i === 0 ? 'Plop them in!' : 'Plop!', icon: '💦',
        begin() {
          // steep over the pot and the tray: Babcia's head and back fall below them, the plops show
          if (i === 0) c.reframe({ side: 0, pitch: 76, fov: 40, facing: V(0, 0, -1), frame: [potTop().add(V(-0.16, 0, -0.1)), potTop().add(V(0.1, 0, 0.12)), tray] });
        },
        async react() {
          const left = r.done.filter((o) => (o.name === 'pg_pierogi' || o.name === 'pg_pierogi_frill') && o.visible && !inPot.includes(o));
          // three at a time, from the tray (Babcia's spoon), into the water
          for (let j = 0; j < 3 && left[j]; j++) {
            const o = left[j];
            inPot.push(o);
            const from = o.position.clone();
            const a = (inPot.length * 2.4), rr = 0.03 + 0.06 * ((inPot.length * 7) % 5) / 5;
            const to = potTop().add(V(Math.cos(a) * rr, -0.06, Math.sin(a) * rr));
            void c.tween(0.45, (k) => o.position.copy(arcPoint(from, to, 0.2, k)));
            await c.wait(0.12);
          }
          await c.wait(0.35);
          audio.splash(0.2);
          c.fx.burst(potTop(), 0xbfe6ff, 8);
        },
      });
    }
    steps.push({
      gesture: { kind: 'rub', amount: 360 }, target: pot, caption: 'Stir gently!', icon: '🥄',
      begin() {
        // high over the pot, looking in: the pierogi in the water, and soon the ones that float up
        const p = worldPos(pot);
        c.reframe({ side: 4, pitch: 72, fov: 34, facing: V(0, 0, -1), frame: [p.clone().add(V(-0.2, 0.15, -0.16)), p.clone().add(V(0.2, 0.15, 0.16)), p.clone().add(V(0, 0.15, 0.3))] });
        const sp = r.o.pg_slotted;
        sp.visible = true;
        sp.rotation.set(-1.1, 0, 0);
        setWorldPos(sp, potTop().add(V(0, 0.05, 0)));
        grip(r, 'slot', r.bab, 'R', sp, V(0, 0, 0));
      },
      progress(k) {
        const a = k * Math.PI * 6;
        setWorldPos(r.o.pg_slotted, potTop().add(V(Math.cos(a) * 0.06, 0.04, Math.sin(a) * 0.06)));
        inPot.forEach((o, j) => { o.position.y = potTop().y - 0.06 + Math.sin(k * 6 + j) * 0.01; o.rotation.y += 0.02; });
        if (Math.random() < 0.15) audio.bubbles(1);
      },
      async react() {
        sayB('Wait... watch them!', 1.8);
        await c.wait(0.6);
        // they rise and float, one after another
        for (let j = 0; j < Math.min(4, inPot.length); j++) {
          const o = inPot[j];
          floaters.push(o);
          const y0 = o.position.y;
          void c.tween(0.5, (k) => { o.position.y = y0 + (potTop().y - 0.025 - y0) * k; });
          await c.wait(0.15);
        }
        sayA('They float!', 1.6);
      },
    });
    for (let i = 0; i < 4; i++) {
      steps.push({
        gesture: { kind: 'tap' }, target: null, caption: i === 0 ? 'Tap a floater!' : 'Another one!', icon: '🥟',
        targets: () => [floaters[i] ?? pot],
        async react() {
          const o = floaters[i] ?? inPot[i];
          if (!o) return;
          // Babcia scoops it with the slotted spoon into the pan (the others follow on their own at the end)
          const sp = r.o.pg_slotted;
          const from = o.position.clone();
          await c.tween(0.25, (k) => setWorldPos(sp, from.clone().add(V(0, 0.03 - 0.03 * k, 0))));
          const to = worldPos(pan!).add(V(-0.055 + (i % 2) * 0.11, 0.03, -0.045 + Math.floor(i / 2) * 0.09));
          await c.tween(0.45, (k) => { const p = arcPoint(from, to, 0.12, k); o.position.copy(p); setWorldPos(sp, p.clone().add(V(0, -0.01, 0))); });
          audio.sizzle(0.5);
          if (i === 3) {
            // the rest go into the pan too
            for (let j = 4; j < inPot.length; j++) inPot[j].visible = false;
            ungrip(r, 'slot', r.bab, 'R');
            sp.visible = false;
          }
        },
      });
    }
    steps.push({
      gesture: { kind: 'hold', seconds: 1.6 }, target: null, caption: 'Fry them golden!', icon: '🍳',
      targets: () => [pan!],
      begin() {
        c.reframe({ side: -6, pitch: 74, fov: 40, facing: V(0, 0, -1), frame: [pan!, pot] });
        r.steam.group.position.copy(worldPos(pan!).add(V(0, 0.04, 0)));
      },
      progress(k) {
        // golden brown in the butter
        for (const o of floaters) o.traverse((x) => {
          const m = x as THREE.Mesh;
          if (!m.isMesh) return;
          if (!m.userData.own) { m.material = (m.material as THREE.Material).clone(); m.userData.own = true; }
          (m.material as THREE.MeshStandardMaterial).color.setRGB(1, 1 - 0.28 * k, 1 - 0.55 * k);
        });
        if (Math.random() < 0.2) audio.sizzle(0.3);
      },
      async react() {
        sayB('Złote! Golden!', 1.8);
      },
    });
    steps.push({
      gesture: { kind: 'tap' }, target: null, caption: 'Onto the plate!', icon: '🍽️',
      targets: () => [pan!],
      async react() {
        // the empty tray goes; the plate is on the counter at her side
        void popOut(c, tray, 0.25);
        plate = h.prop('pierogi_plate');
        plate.position.set(STOVE.plate.x, topAt(c, STOVE.plate.x, STOVE.plate.z, STOVE.plate.y), STOVE.plate.z);
        c.scene.add(plate);
        r.done.push(plate);
        await popIn(c, plate, 0.3);
        for (const o of floaters) {
          const from = o.position.clone();
          void c.tween(0.4, (k) => o.position.copy(arcPoint(from, worldPos(plate!).add(V(0, 0.05, 0)), 0.15, k))).then(() => { o.visible = false; });
          await c.wait(0.1);
        }
        audio.pop(1);
        r.steam.group.position.copy(worldPos(plate).add(V(0, 0.05, 0)));
        c.reframe({ side: -10, pitch: 72, fov: 40, facing: V(0, 0, -1), frame: [plate, pan!] });
      },
    });
    steps.push({
      gesture: { kind: 'tap' }, target: null, caption: 'Sour cream!', icon: '🥛',
      targets: () => [plate!],
      begin() {
        // the plate alone, from up high: what goes on top shows
        const q = worldPos(plate!);
        c.reframe({ side: -20, pitch: 74, fov: 40, facing: V(0, 0, -1), frame: [q.clone().add(V(-0.17, 0, -0.15)), q.clone().add(V(0.17, 0, 0.15)), q.clone().add(V(0, 0.06, 0))] });
      },
      async react() {
        const blob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 10).scale(1, 0.55, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
        blob.position.copy(worldPos(plate!).add(V(0.02, 0.06, 0)));
        c.scene.add(blob);
        r.done.push(blob);
        await popIn(c, blob, 0.3);
        audio.squish();
      },
    });
    steps.push({
      gesture: { kind: 'tap' }, target: null, caption: 'Dill on top!', icon: '🌿',
      targets: () => [plate!],
      async react() {
        for (let j = 0; j < 4; j++) {
          const d = pg(r, 'pg_dill');
          d.position.copy(worldPos(plate!).add(V(-0.04 + j * 0.03, 0.07, (j % 2) * 0.03 - 0.015)));
          d.rotation.y = j * 1.3;
          c.scene.add(d);
          r.done.push(d);
          void popIn(c, d, 0.2);
          await c.wait(0.08);
        }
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
        await c.tween(0.9, (k) => {
          const e = k * k * (3 - 2 * k);
          her.yaw = y0 + (Math.PI) * e;
          pl.position.lerpVectors(p0, held(), Math.min(1, e * 1.3));
        });
        her.yaw = y0 + Math.PI;
        r.ari.look = null;
        if (r.bab) r.bab.look = null;
        r.chapter = 7;
        c.reframe({ side: 180, pitch: 12, fov: 40, facing: V(0, 0, 1), frame: [pl, V(STOVE.ari.x, 1.45, STOVE.ari.z), V(STOVE.bab.x, 1.62, STOVE.bab.z), V(STOVE.ari.x, 0.6, STOVE.ari.z), V(STOVE.bab.x, 0.6, STOVE.bab.z)] });
        sayB('Smacznego! Enjoy your meal!', 2.4);
        await c.wait(0.6);
        sayA('Smacznego!', 1.6);
        void fam()?.playOnce('babcia', 'cheer');
        await c.wait(1.4);
        r.binds.delete('plate');
      },
    });
    return steps;
  }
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
