// The jiu-jitsu gym's quest adapter.
//
// Quest 8, "Stinky Gi Day" (docs/QUESTS.md 3), the last step, "Go to jiu-jitsu": when she arrives with the step
// on, the class is held at the start of the bow-in (everyone kneels in the line, the class script waits:
// dojoQuestHold below is the gym's one hook), Coach Rafa gets up, walks over, sniffs her gi: "Sniff, sniff..."
// then "FRESH!" with sparkles; two lines, the reward card, he goes back to his place and the class runs as
// normal. Without the step on, the hook does nothing at all.
//
// Quest 18, "The Stripe" (docs/QUESTS.md 18): the class waits kneeling in the line with the "!" over Coach Rafa;
// a tap and he says today she can earn a stripe. Then the class jumps straight to Bag time with three of her
// best combos (the gym's own pad game, DojoScene.questCombos; the class strip and card hide, the quest strip
// counts 1/3, 2/3, 3/3) -> "Break the board!": Coach Rafa holds a board (hold_board) where her front kick lands,
// the class watches; the gym's beat button ("Kick!") with its closing ring: any tap kicks, a tap on the glow
// gets extra sparkles; the quest camera goes low round the board in slow motion as kick_front breaks it in two
// -> "Bow": the gym's own bow-out (its Bow button); before the stripe appears Coach Rafa brings it over and
// presses it onto her belt; the class claps; the high five; she holds up half of the board; the reward card;
// then the class's own end card with "Back to town". The scene hooks (questAt, questCombos, questJump,
// questView, questPre, questTap, questGlow) are null / off outside this quest.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import type { Fx } from '../../game/fx';
import type { GameScene } from '../../game/scene-manager';
import { addPackClips, packEvent, packFit } from '../../game/clip-pack';
import { AwayQuests } from '../../game/quests/away';
import { registerQuestScene } from '../../game/quests/adapters';
import { QuestCam, type CamPose, type CamRig } from '../../game/quests/camkit';
import { quests } from '../../game/quests/manager';
import { loadQuestProps, makeProp } from '../../game/quests/props';
import { TEXT } from '../../game/quests/text';
import type { QuestDef, Reward, Who } from '../../game/quests/types';
import type { Shimmer } from '../../game/shimmer';
import type { PlaceContext } from '../registry';
import { placeBox, type Shot, type View } from './camera';
import type { MoveId } from './combo';
import type { Person } from './people';
import type { Room } from './room';
import type { StepId } from './scene';
import { sfx } from './sfx';
import type { DojoUi } from './ui';

type Stop = 'combo' | 'bagEnd' | 'award' | 'end';

/** What the adapter uses of the gym scene (its own fields, read as they are, and its quest hooks). */
interface Gym extends GameScene {
  readonly camera: THREE.PerspectiveCamera;
  her: Person;
  coach: Person;
  kids: Map<string, Person>;
  fx: Fx;
  ctx: PlaceContext;
  ui: DojoUi;
  room: Room;
  glide: { cur: Shot };
  shimmer: Shimmer;
  noodle: THREE.Object3D | null;
  tapAt: number | null;
  time: number;
  ended: boolean;
  shoot(name: string, f: () => { boxes: THREE.Box3[]; view: View; margin?: number; noBand?: boolean }, cut?: boolean): void;
  questPre: ((realDt: number) => number) | null;
  questView: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  questTap: (() => boolean) | null;
  questCombos: MoveId[][] | null;
  questAt: ((at: Stop) => Promise<void> | null) | null;
  questGlow: boolean;
  questJump(steps: StepId[]): void;
}

/** Quest 18's three combos: her best ones (two punches, a kick on the end, a block in the middle). */
const COMBOS: MoveId[][] = [['jab', 'cross'], ['jab', 'cross', 'kick'], ['jab', 'cross', 'block', 'cross']];
/** The board: she stands on the open mat facing west, Coach Rafa in front of her; the class watches from the north. */
const BOARD_HER = new THREE.Vector3(0.55, 0, 0.35);
const WEST = -Math.PI / 2, EAST = Math.PI / 2;
// (two each side of the kick line, clear of what is behind her and Coach Rafa in the side-on board shot: white gis
// behind her white gi hid her leg and the board)
const WATCH: Record<string, [number, number]> = { leo: [-2.5, -0.95], zoe: [-1.65, -1.15], sam: [1.8, -1.15], maya: [2.65, -0.95] };
/** The board prop is 0.3 m square. */
const BOARD = 0.3;
/** The ring closes on the Kick button in this long (game s); a tap this close to the glow is a good one. */
const RING = 1.6, GOOD = 0.35;

/** Does the quest want the gym now (a step at the gym is on)? */
function wanted() {
  const a = save.quests.active;
  return !!a && (quests.active?.steps[a.step]?.where ?? 'home') === 'dojo';
}

/** Quest 18 is offered here (nothing on, Coach Rafa is the next giver). */
function stripeOffered() {
  return !save.quests.active && quests.offered()?.def.id === 'stripe';
}

function stripeOn() {
  return save.quests.active?.id === 'stripe' || stripeOffered();
}

let current: DojoQuests | null = null;

/**
 * The gym's hook, once a frame from its update: runs the adapter and says whether the class script waits.
 * True while the quest has the gym (from her arrival until the reward card is tapped away).
 */
export function dojoQuestHold(scene: GameScene, dt: number): boolean {
  const q = current && current.gym === scene ? current : null;
  if (q) { q.update(dt); return q.held; }
  return false;
}

interface Flying { o: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; rest: boolean }

export class DojoQuests extends AwayQuests {
  held: boolean;
  private log: string[] = [];
  private sniffing = false;
  private freshT = 0;
  // ---- quest 18
  private cam: QuestCam | null = null;
  private props: THREE.Object3D[] = [];
  private board: THREE.Object3D | null = null;
  private halves: Flying[] = [];
  private heldHalf: { o: THREE.Object3D; mid: THREE.Vector3 } | null = null;
  private grows: { o: THREE.Object3D; t: number; d: number; from: number; to: number; then?: () => void }[] = [];
  private gates: Partial<Record<Stop, () => void>> = {};
  private reached: Partial<Record<Stop, () => void>> = {};
  /** The class is on its way through Bag time / the bow-out for the quest (questJump done). */
  private classOn = false;
  private combos = 0;
  private kicked: { good: boolean; at: number } | null = null;

  constructor(readonly gym: Gym) {
    super('dojo', gym.ctx.stage);
    this.held = wanted() || stripeOffered();
    current = this;
    gym.ctx.stage.container.classList.toggle('q-dojo-held', this.held);
    if (stripeOn()) this.stripeSetup();
  }

  protected canOffer(def: QuestDef) {
    if (def.id !== 'stripe' || def.giverAt !== 'dojo' || !this.held) return false;
    this.strip(TEXT.stripe.help, '❗');
    return true;
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'dojo') return null;
    if (step.custom === 'fresh') return this.doFresh(def, index);
    if (step.custom === 'stripe_combos') return this.stripeCombos(def, index);
    if (step.custom === 'stripe_board') return this.stripeBoard(def, index);
    if (step.custom === 'stripe_bow') return this.stripeBow(def, index);
    return Promise.resolve();
  }

  /** Coach Rafa sniffs the gi: "Sniff, sniff..." then "FRESH!". */
  private async doFresh(def: QuestDef, index: number) {
    const g = this.gym, coach = g.coach, her = g.her;
    this.held = true;
    await this.wait(1.2);
    if (!this.live) return;
    const home = { x: coach.pos.x, z: coach.pos.z, yaw: coach.actor.yaw };
    // he gets up and walks over to her, in front of her place in the line
    coach.play('idle', 1, 0.3);
    coach.actor.rest = 'idle';
    const fx = Math.sin(her.actor.yaw), fz = Math.cos(her.actor.yaw);
    const to = { x: her.pos.x + fx * 0.75, z: her.pos.z + fz * 0.75 };
    coach.go(to.x, to.z, Math.atan2(her.pos.x - to.x, her.pos.z - to.z));
    await this.until(() => coach.settled || !this.live);
    await this.wait(0.3);
    if (!this.live) return;
    // the sniff: he leans in (a look round), little smell lines, then FRESH!
    this.sniffing = true;
    this.log.push('sniff');
    void coach.actor.playOnce(coach.actor.has('look_around') ? 'look_around' : 'talk');
    this.say('rafa', TEXT.gi.dojo.sniff, 1.8);
    for (let i = 0; i < 3; i++) { audio.tone({ freq: 700 + i * 60, to: 900 + i * 60, dur: 0.1, vol: 0.05, type: 'sine', when: i * 0.25 }); }
    await this.wait(1.9);
    if (!this.live) return;
    this.sniffing = false;
    this.freshT = 2.2;
    this.log.push('fresh');
    this.say('rafa', TEXT.gi.dojo.fresh, 2.0);
    const chest = her.pos.clone().setY(her.height * 0.45);
    g.fx.burst(chest, 0xfff8c4, 26);
    g.fx.burst(chest, 0xbfe8ff, 18);
    audio.sparkle(0.16);
    void coach.actor.playOnce(coach.actor.has('cheer') ? 'cheer' : 'idle');
    quests.stepDone(def.id, index);
    await this.wait(1.6);
    if (!this.live) return;
    await this.talk(def.steps[index].after ?? []);
    // he goes back to his place (the class picks up from there)
    coach.go(home.x, home.z, home.yaw);
    void this.until(() => coach.settled || !this.live).then(() => { if (this.live) { coach.play('seiza', 1, 0.4); coach.actor.rest = 'seiza'; } });
  }

  // ------------------------------------------------------------------ quest 18: the stripe
  /** The hooks, the quest camera, the class strip hidden (the quest strip leads). */
  private stripeSetup() {
    const g = this.gym;
    g.questGlow = false;
    g.questCombos = COMBOS;
    g.questAt = (at) => this.stop(at);
    if (!this.cam) {
      const cam = new QuestCam(this.rig());
      this.cam = cam;
      g.questPre = (dt) => { cam.update(dt); return cam.timeScale; };
      g.questTap = () => { if (!cam.active) return false; cam.skip(); return true; };
    }
  }

  /** The gym's camera for the quest camera: the class view as it is, a pose over it, kept in the room and off people. */
  private rig(): CamRig {
    const g = this.gym;
    return {
      base: (): CamPose => {
        const c = g.glide.cur;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quat);
        return { pos: c.pos.clone(), look: c.pos.clone().addScaledVector(dir, 4), fov: c.fov };
      },
      show: (p) => { g.questView = p ? { pos: p.pos.clone(), look: p.look.clone(), fov: p.fov } : null; },
      safe: (pos) => {
        // inside the walls (the south side is open), above the mat, never inside a person
        pos.x = Math.max(-6.4, Math.min(6.4, pos.x));
        pos.z = Math.max(-4.4, pos.z);
        pos.y = Math.max(0.3, Math.min(3.2, pos.y));
        for (const p of [g.her, g.coach, ...g.kids.values()]) {
          const o = p.pos;
          const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz);
          if (d >= 0.6 || pos.y > o.y + p.height + 0.2) continue;
          if (d < 1e-3) pos.z += 0.6; else { pos.x = o.x + (dx / d) * 0.6; pos.z = o.z + (dz / d) * 0.6; }
        }
      },
      hud: (hidden) => this.stage.container.classList.toggle('q-cine', hidden),
    };
  }

  /** The class script reached a quest stop: count a combo, or wait for the quest. */
  private stop(at: Stop): Promise<void> | null {
    this.log.push('stop:' + at);
    if (at === 'combo') {
      this.combos = Math.min(3, this.combos + 1);
      this.count = `${this.combos}/3`;
      quests.found(`combo_${this.combos}`);
      audio.sparkle(0.12);
      return null;
    }
    if (at === 'award') return this.wrapStripe();
    const p = new Promise<void>((res) => (this.gates[at] = res));
    this.reached[at]?.();
    this.reached[at] = undefined;
    return p;
  }

  /** Wait until the class reaches a stop (resolves at once if it is there). */
  private reach(at: Stop) {
    if (this.gates[at]) return Promise.resolve();
    return new Promise<void>((res) => (this.reached[at] = res));
  }

  /** Let the class go on from a stop. */
  private open(at: Stop) {
    const g = this.gates[at];
    this.gates[at] = undefined;
    g?.();
  }

  /** The class runs (it was waiting kneeling in the line): straight to these steps. */
  private jump(steps: StepId[]) {
    this.held = false;
    this.classOn = true;
    const c = this.gym.ctx.stage.container;
    c.classList.remove('q-dojo-held');
    c.classList.add('q-dojo-quest');
    this.gym.questJump(steps);
  }

  private async stripeCombos(def: QuestDef, index: number) {
    this.stripeSetup();
    this.combos = 0;
    this.count = '0/3';
    this.log.push('combos');
    this.jump(['bag', 'bow_out']);
    await this.reach('bagEnd');
    if (!this.live) return;
    quests.stepDone(def.id, index);
    this.count = null;
    await this.wait(0.5);
    await this.talk(def.steps[index].after ?? []);
  }

  private async stripeBoard(def: QuestDef, index: number) {
    this.stripeSetup();
    const g = this.gym;
    // came back to the gym with this step on: the class waits in the line while the board happens
    const viaBag = this.classOn;
    if (!viaBag) this.held = true;
    const c = g.ctx.stage.container;
    c.classList.add('q-dojo-quest');
    await this.boardTime();
    if (!this.live) return;
    quests.stepDone(def.id, index);
    await this.wait(0.4);
    await this.talk(def.steps[index].after ?? []);
    if (!this.live) return;
    // the class goes on to the bow-out
    if (viaBag) this.open('bagEnd');
    else this.jump(['bow_out']);
    this.clearBoard();
  }

  private async stripeBow(def: QuestDef, index: number) {
    this.stripeSetup();
    if (!this.classOn) this.jump(['bow_out']);
    this.clearBoard();
    // (the gym's bow-out: the line, its Bow button, the bow; at 'award' the coach brings the stripe)
    await this.reach('end');
    if (!this.live) return;
    await this.holdUpHalf();
    if (!this.live) return;
    quests.stepDone(def.id, index);
    await this.wait(0.6);
    await this.talk(def.steps[index].after ?? []);
  }

  /** Board time: everyone to their places, the board in Coach Rafa's hands, the Kick ring, the break. */
  private async boardTime() {
    const g = this.gym, her = g.her, coach = g.coach;
    const asset = await loadQuestProps();
    await Promise.all([addPackClips(coach.actor, ['hold_board']).catch(() => []), addPackClips(her.actor, ['hold_up']).catch(() => [])]);
    if (!this.live) return;
    if (g.noodle) g.noodle.visible = false;
    const y = g.room.matTop;
    const H = BOARD_HER.clone().setY(y);
    // Coach Rafa in front of her (west), the board where her front kick lands: his hands' middle is measured once
    // he is in the hold, then he steps so it is there
    const reach = packFit(her.actor, 'kick_front')?.reach ?? new THREE.Vector3(0.03, 0.47, 0.46);
    const hit = H.clone().add(reach.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), WEST));   // her own frame turned to face west
    const C0 = hit.clone().setY(y).add(new THREE.Vector3(-0.33 * (coach.height / 1.2) * 0.85, 0, 0));
    for (const p of [her, coach, ...g.kids.values()]) { p.actor.rest = 'idle'; if (p.actor.current === 'seiza' || p.actor.current === 'guard') p.play('idle', 1, 0.4); }
    her.go(H.x, H.z, WEST, 1.3);
    coach.go(C0.x, C0.z, EAST, 1.3);
    for (const [id, [x, z]] of Object.entries(WATCH)) g.kids.get(id)?.go(x, z, 0, 1.3);
    const frame = () => {
      const boxes = [placeBox(her.extents('idle'), H, WEST).union(placeBox(her.extents('kick_front'), H, WEST)), placeBox(coach.extents('idle'), coach.pos.clone().setY(y), EAST)];
      for (const id of ['zoe', 'sam']) { const k = g.kids.get(id); if (k) boxes.push(placeBox(k.extents('idle'), new THREE.Vector3(WATCH[id][0], y, WATCH[id][1]), 0)); }
      return { boxes, view: { yaw: 0.5, pitch: 0.22, fov: 34 }, margin: 16 };
    };
    g.shoot('quest:board', frame);
    await this.untilMax(() => !this.live || (her.settled && coach.settled), 7);
    if (!this.live) return;
    for (const [p, at, yaw] of [[her, H, WEST], [coach, C0, EAST]] as [Person, THREE.Vector3, number][]) if (!p.settled) p.place(at.x, at.z, yaw, p.pos.y);
    for (const [id, [x, z]] of Object.entries(WATCH)) { const k = g.kids.get(id); if (k && !k.settled) k.place(x, z, 0, k.pos.y); }
    her.actor.rest = 'guard';
    her.play('guard', 1, 0.3);
    coach.actor.rest = 'hold_board';
    coach.play('hold_board', 1, 0.3);
    // the board in his hands (placed every frame in frame())
    const b = makeProp(asset, 'board');
    b.name = 'quest_board';
    g.scene.add(b);
    this.board = b;
    this.props.push(b);
    this.placeBoard();
    await this.wait(0.6);
    if (!this.live) return;
    // he steps so the board's middle is where her foot lands
    const mid = this.handsMid();
    if (mid) {
      const dx = hit.x - mid.x, dz = hit.z - mid.z;
      coach.place(coach.pos.x + dx, coach.pos.z + dz, EAST, coach.pos.y);
    }
    this.log.push('board:held');
    g.shimmer.set('quest:board', () => this.board ? this.board.position.clone().add(new THREE.Vector3(0, BOARD / 2, 0)) : hit, { kind: 'gold', size: 0.9 });
    this.say('rafa', TEXT.stripe.board.ready, 2.6);
    await this.wait(0.8);
    if (!this.live) return;
    // the Kick ring: any tap kicks (a tap on the glow is a good one); it closes again until she taps
    const beat = g.ctx.stage.container.querySelector('.pl-dojo-beat span') as HTMLElement | null;
    const was = beat?.textContent ?? 'Tap!';
    if (beat) beat.textContent = TEXT.stripe.board.button;
    let tapped: number | null = null, t0 = 0, rounds = 0;
    while (this.live && tapped === null) {
      g.tapAt = null;
      g.ui.beatRing('🦶', RING);
      t0 = g.time;
      await this.until(() => g.tapAt !== null || g.time - t0 > RING + 1.0);
      tapped = g.tapAt;
      if (tapped === null && ++rounds >= 2) {
        const bb = g.ui.boxes().beat;
        if (bb) g.ui.hint({ x: bb.x + bb.w + 10, y: bb.y + bb.h * 0.62 }, 'tap');
      }
    }
    if (!this.live || tapped === null) return;
    const good = Math.abs(tapped - (t0 + RING)) < GOOD;
    g.ui.hint(null);
    g.ui.beatHit();
    sfx.beat(good);
    void this.wait(0.25).then(() => { g.ui.beatRing(null); if (beat) beat.textContent = was; });
    g.shimmer.off('quest:board');
    this.log.push(good ? 'kick:good' : 'kick');
    // the kick; the quest camera low round the board, time slows as the foot meets it
    her.play('kick_front', 1, 0.08);
    const ct = packEvent('kick_front', 'contact') ?? 0.47;
    const centre = this.board ? this.board.position.clone().add(new THREE.Vector3(0, BOARD / 2, 0)) : hit.clone();
    // side-on from the open south, square to the kick line (a slow drift of 8 degrees across it): the two of them in
    // profile, the board between them, her kicking leg reaching out past her body, nobody in front of the board and
    // only the wall behind it (the class watches from either side, WATCH)
    const pair = centre.clone().setX((coach.pos.x + her.pos.x) / 2);
    const cur = g.glide.cur.pos;
    const baseDeg = THREE.MathUtils.radToDeg(Math.atan2(cur.x - pair.x, cur.z - pair.z));
    const camDone = this.cam!.orbit(pair, { deg: 8, dist: 5.8, height: 0.95 - (pair.y - y), startDeg: -baseDeg, lookY: y + 0.8, fov: 40, secs: 1.7, hold: 0.45 });
    await this.wait(Math.max(0, ct - 0.12));
    if (!this.live) return;
    void this.cam!.slowmo(0.9, 0.25);
    await this.wait(0.12);
    if (!this.live) return;
    this.breakBoard(good);
    await camDone;
    if (!this.live) return;
    // back to the guard, the class cheers on
    her.actor.rest = 'idle';
    her.play('cheer', 1, 0.3);
    coach.actor.rest = 'idle';
    coach.play('idle', 1, 0.4);
    await this.wait(1.0);
  }

  /** Wait for a test, at most `max` seconds of game time. */
  private untilMax(test: () => boolean, max: number) {
    const t0 = this.t;
    return this.until(() => test() || this.t - t0 > max);
  }

  /** The middle of Coach Rafa's two hands (world), or null without hand sockets. */
  private handsMid() {
    const m = this.gym.coach.actor.model;
    const r = m.getObjectByName('socket_hand_R'), l = m.getObjectByName('socket_hand_L');
    if (!r || !l) return null;
    m.updateMatrixWorld(true);
    return r.getWorldPosition(new THREE.Vector3()).add(l.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
  }

  /** The board between his hands, its face to her. */
  private placeBoard() {
    const b = this.board, coach = this.gym.coach;
    if (!b) return;
    const mid = this.handsMid() ?? coach.pos.clone().add(new THREE.Vector3(Math.sin(coach.actor.yaw) * 0.33, 0.51, Math.cos(coach.actor.yaw) * 0.33));
    b.position.set(mid.x, mid.y - BOARD / 2, mid.z);
    b.rotation.set(0, coach.actor.yaw + Math.PI, 0);
  }

  /** CRACK: the board goes in two, the halves fly apart and land on the mat; the class cheers. */
  private breakBoard(good: boolean) {
    const g = this.gym, b = this.board;
    if (!b) return;
    this.kicked = { good, at: g.time };
    const asset = b;   // the halves share the board's origin: put them where it is
    const centre = b.position.clone().add(new THREE.Vector3(0, BOARD / 2, 0));
    // (the tests and the reels: how far her kicking foot is from the board's middle as it snaps)
    const foot = g.her.actor.model.getObjectByName('footR');
    if (foot) { g.her.actor.model.updateMatrixWorld(true); this.log.push(`board:foot ${foot.getWorldPosition(new THREE.Vector3()).distanceTo(centre).toFixed(2)}`); }
    b.removeFromParent();
    this.board = null;
    void loadQuestProps().then((a) => {
      if (!this.live) return;
      const back = new THREE.Vector3(-1, 0, 0);   // away from her (she faces west)
      for (const [name, side] of [['board_half_l', 1], ['board_half_r', -1]] as [string, number][]) {
        const h = makeProp(a, name);
        h.position.copy(asset.position);
        h.rotation.copy(asset.rotation);
        h.name = 'quest_' + name;
        g.scene.add(h);
        this.props.push(h);
        // apart sideways (along the board), back a little, up
        const v = back.clone().multiplyScalar(0.9).add(new THREE.Vector3(0, 1.6, side * 1.1));
        this.halves.push({ o: h, v, w: new THREE.Vector3(side * 4, 0, side * 6), rest: false });
      }
    });
    sfx.thump(1);
    audio.noise({ dur: 0.18, vol: 0.12, type: 'highpass', freq: 1800, to: 600 });
    g.fx.burst(centre, 0xe8c08a, 26);
    g.fx.burst(centre, 0xfff3dc, 14);
    if (good) { g.fx.burst(centre, 0xfff2a8, 30); g.fx.confettiAt(centre.clone().setY(centre.y + 0.6), 70); audio.sparkle(0.16); }
    // the word over her head (not on Coach Rafa's face)
    const s = this.screenOf(g.her.pos.clone().setY(g.room.matTop + g.her.height + 0.3));
    g.ui.popWord(TEXT.stripe.board.crack[good ? 1 : 0], s.x, s.y, good ? 'gold' : 'good');
    for (const k of g.kids.values()) { k.actor.rest = 'idle'; k.play('cheer', 1, 0.3); }
    void this.wait(0.6).then(() => sfx.clap());
    this.log.push('board:broken');
  }

  /** The halves fade away (the class goes back to the line). */
  private clearBoard() {
    for (const f of this.halves) this.fade(f.o, 0.4);
    this.halves = [];
    if (this.board) { this.fade(this.board, 0.3); this.board = null; }
    this.gym.shimmer.off('quest:board');
  }

  private fade(o: THREE.Object3D, d: number) {
    this.grows.push({ o, t: 0, d, from: o.scale.x, to: 0, then: () => o.removeFromParent() });
  }

  /** The stripe: Coach Rafa brings it over and presses it onto her belt (the class script then puts it on). */
  private async wrapStripe() {
    const g = this.gym, her = g.her, coach = g.coach;
    const asset = await loadQuestProps();
    if (!this.live) return;
    const yaw = her.actor.yaw;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    // he stands at her front left (the camera looks from her front right: he never hides her)
    const spot = her.pos.clone().addScaledVector(fwd, 0.55).addScaledVector(side, -0.32);
    const face = Math.atan2(her.pos.x - spot.x, her.pos.z - spot.z);
    coach.actor.rest = 'idle';
    coach.go(spot.x, spot.z, face, 1.2);
    g.shoot('quest:wrap', () => {
      const y = g.room.matTop;
      // room over their heads for the class's "Stripe 1!" word (under the gym's bubble, not on it)
      const top = new THREE.Box3().setFromCenterAndSize(her.pos.clone().setY(y + 2.35), new THREE.Vector3(0.2, 0.1, 0.2));
      const boxes = [placeBox(her.extents('idle'), her.pos, yaw), placeBox(coach.extents('idle'), spot.clone().setY(y), face), top];
      return { boxes, view: { yaw: yaw + 0.75, pitch: 0.2, fov: 36 }, margin: 16 };
    });
    // the stripe in his right hand
    const st = makeProp(asset, 'belt_stripe');
    st.name = 'quest_belt_stripe';
    const hand = coach.actor.model.getObjectByName('socket_hand_R');
    if (hand) hand.add(st); else { st.position.copy(coach.pos).setY(1.0); g.scene.add(st); }
    st.scale.setScalar(0.001);
    this.grows.push({ o: st, t: 0, d: 0.3, from: 0.001, to: 1 });
    this.props.push(st);
    await this.untilMax(() => !this.live || coach.settled, 5);
    if (!this.live) return;
    if (!coach.settled) coach.place(spot.x, spot.z, face, coach.pos.y);
    this.say('rafa', TEXT.stripe.bow.wrap, 1.3);   // gone before the class says its own line
    // he leans down to her belt; the stripe goes from his hand onto the belt's bar and melts into it
    for (let t = 0; t < 0.6; t += 1 / 60) { coach.kneelBow = 0.55 * Math.min(1, t / 0.5); await this.wait(1 / 60); if (!this.live) return; }
    const belt = her.pos.clone().addScaledVector(fwd, 0.13).add(new THREE.Vector3(0, her.height * 0.5, 0)).addScaledVector(side, -0.06);
    const from = st.getWorldPosition(new THREE.Vector3());
    g.scene.attach(st);
    for (let t = 0; t < 0.45; t += 1 / 60) {
      st.position.lerpVectors(from, belt, Math.min(1, t / 0.45));
      await this.wait(1 / 60);
      if (!this.live) return;
    }
    this.fade(st, 0.25);
    g.fx.burst(belt, 0xfff2a8, 22);
    audio.sparkle(0.14);
    this.log.push('stripe:on');
    for (let t = 0; t < 0.45; t += 1 / 60) { coach.kneelBow = 0.55 * (1 - Math.min(1, t / 0.4)); await this.wait(1 / 60); if (!this.live) return; }
    coach.kneelBow = 0;
  }

  /** She holds up her half of the board (it comes into her hand with a sparkle). */
  private async holdUpHalf() {
    const g = this.gym, her = g.her;
    const asset = await loadQuestProps();
    if (!this.live) return;
    const h = makeProp(asset, 'board_half_l');
    h.name = 'quest_board_half_held';
    if (!her.actor.model.getObjectByName('socket_hand_R')) return;
    // kept in the room (not in the hand socket: its scale and turn differ per rig) and put at her raised hand
    // every frame, upright, its face the way she looks; its own middle (it shares the whole board's origin) on the grip
    h.updateMatrixWorld(true);
    const mid = new THREE.Box3().setFromObject(h).getCenter(new THREE.Vector3()).sub(h.position);
    g.scene.add(h);
    h.scale.setScalar(0.001);
    this.props.push(h);
    this.heldHalf = { o: h, mid };
    this.placeHeld();
    her.actor.rest = 'idle';
    void her.actor.playOnce('hold_up');
    const up = packEvent('hold_up', 'up') ?? 0.7;
    this.grows.push({ o: h, t: 0, d: 0.3, from: 0.001, to: 1.25 });   // a little big, to read at the class's distance
    g.fx.burst(her.pos.clone().setY(her.height * 0.6), 0xfff2a8, 14);
    await this.wait(up);
    if (!this.live) return;
    g.fx.burst(h.getWorldPosition(new THREE.Vector3()), 0xfff2a8, 18);
    sfx.good();
    this.log.push('half:up');
    await this.wait(0.6);
  }

  /** The held half at her right hand: its middle a little above the fist, upright, facing out. */
  private placeHeld() {
    const hh = this.heldHalf, her = this.gym.her;
    const hand = her.actor.model.getObjectByName('socket_hand_R');
    if (!hh || !hand) return;
    her.actor.model.updateMatrixWorld(true);
    const p = hand.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.09, 0));
    const k = hh.o.scale.x, yaw = her.actor.yaw;
    hh.o.rotation.set(0, yaw, 0);
    hh.o.position.copy(p).sub(hh.mid.clone().multiplyScalar(k).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  }

  private screenOf(w: THREE.Vector3) {
    const v = w.clone().project(this.gym.camera);
    const st = this.stage;
    return { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height };
  }

  protected head(who: Who): { x: number; y: number } | null {
    const g = this.gym;
    const p = who === 'rafa' ? g.coach : who === 'arianna' ? g.her : null;
    if (!p) return null;
    const kneel = p.actor.current === 'seiza';
    const w = p.pos.clone().setY((kneel ? 0.62 : 1) * p.height + 0.1);
    const s = this.screenOf(w);
    const st = this.stage, play = st.playRect();
    if (s.x < 10 || s.x > st.width - 10 || s.y < play.y || s.y > play.y + play.h) return null;
    return s;
  }

  protected frame(dt: number) {
    if (this.freshT > 0) {
      this.freshT -= dt;
      if (Math.random() < dt * 8) this.gym.fx.burst(this.gym.her.pos.clone().setY(0.5 + Math.random() * 0.4), 0xfff2a8, 3);
    }
    if (this.board) this.placeBoard();
    this.placeHeld();
    // the halves: fly, spin, bounce on the mat, lie still
    const floor = this.gym.room.matTop + 0.01;
    for (const f of this.halves) {
      if (f.rest) continue;
      f.v.y -= 9.8 * dt;
      f.o.position.addScaledVector(f.v, dt);
      f.o.rotation.x += f.w.x * dt;
      f.o.rotation.z += f.w.z * dt;
      if (f.o.position.y <= floor) {
        f.o.position.y = floor;
        // it lands flat, bounces a little, slides to a stop
        f.o.rotation.x = -Math.PI / 2;
        f.o.rotation.z *= 0.5;
        f.v.set(f.v.x * 0.45, Math.abs(f.v.y) * 0.25, f.v.z * 0.45);
        f.w.multiplyScalar(0.3);
        if (Math.abs(f.v.y) < 0.4) { f.rest = true; f.o.position.y = floor; }
      }
    }
    for (const gr of this.grows.slice()) {
      gr.t += dt;
      const k = Math.min(1, gr.t / gr.d), e = k * k * (3 - 2 * k);
      gr.o.scale.setScalar(gr.from + (gr.to - gr.from) * e);
      if (k >= 1) { this.grows.splice(this.grows.indexOf(gr), 1); gr.then?.(); }
    }
  }

  protected onTalk(on: boolean) {
    // the gym's own bubble steps back while a quest line shows
    if (on) (this.gym.ui as unknown as { say: HTMLElement }).say.hidden = true;
  }

  protected onReward(_def: QuestDef, _r: Reward) {
    this.gym.fx.confettiAt(this.gym.her.pos.clone().setY(1.2), 120);
  }

  protected afterReward(def: QuestDef) {
    this.gym.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    if (def.id === 'stripe') {
      // the class's own end card ("Stripe N of 4!", Back to town) comes now
      this.open('end');
      this.gym.ctx.stage.container.classList.remove('q-dojo-quest');
      return;
    }
    // the class goes on (the coach is on his way back to his place; the bow-in waits a moment for him)
    void this.until(() => this.gym.coach.settled || !this.live).then(() => this.release());
  }

  private release() {
    this.held = false;
    this.gym.ctx.stage.container.classList.remove('q-dojo-held');
  }

  describe() {
    return {
      ...this.baseDescribe(), held: this.held, sniffing: this.sniffing, fresh: this.freshT > 0, log: this.log.slice(-12),
      stripe: { classOn: this.classOn, combos: this.combos, board: !!this.board, halves: this.halves.length, kicked: this.kicked, gates: Object.keys(this.gates).filter((k) => this.gates[k as Stop]) },
      cam: this.cam?.describe() ?? null,
    };
  }

  dispose() {
    super.dispose();
    const g = this.gym, c = g.ctx.stage.container;
    c.classList.remove('q-dojo-held', 'q-dojo-quest', 'q-cine');
    this.cam?.stop();
    for (const o of this.props) o.removeFromParent();
    if (g.questAt) { g.questPre = null; g.questTap = null; g.questView = null; g.questCombos = null; g.questAt = null; g.questGlow = true; }
    for (const k of Object.keys(this.gates)) this.gates[k as Stop]?.();
    if (current === this) current = null;
  }
}

registerQuestScene('dojo', (scene) => new DojoQuests(scene as unknown as Gym));
