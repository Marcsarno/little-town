// The jiu-jitsu gym's quest adapter (quest 8, "Stinky Gi Day", docs/QUESTS.md 3): the last step, "Go to jiu-jitsu".
// When she arrives with the step on, the class is held at the start of the bow-in (everyone kneels in the line, the
// class script waits: dojoQuestHold below is the gym's one hook), Coach Rafa gets up, walks over, sniffs her gi:
// "Sniff, sniff..." then "FRESH!" with sparkles; two lines, the reward card, he goes back to his place and the class
// runs as normal. Nothing else of the class changes; without the step on, the hook does nothing at all.
import * as THREE from 'three';
import { audio } from '../../core/audio';
import { save } from '../../core/save';
import type { Fx } from '../../game/fx';
import type { GameScene } from '../../game/scene-manager';
import { AwayQuests } from '../../game/quests/away';
import { registerQuestScene } from '../../game/quests/adapters';
import { quests } from '../../game/quests/manager';
import { TEXT } from '../../game/quests/text';
import type { QuestDef, Reward, Who } from '../../game/quests/types';
import type { PlaceContext } from '../registry';
import type { Person } from './people';

/** What the adapter uses of the gym scene (its own fields, read as they are: the scene file stays as it is). */
interface Gym extends GameScene {
  readonly camera: THREE.PerspectiveCamera;
  her: Person;
  coach: Person;
  fx: Fx;
  ctx: PlaceContext;
}

/** Does the quest want the gym now (the gi step is on)? */
function wanted() {
  const a = save.quests.active;
  return !!a && (quests.active?.steps[a.step]?.where ?? 'home') === 'dojo';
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

export class DojoQuests extends AwayQuests {
  held: boolean;
  private log: string[] = [];
  private sniffing = false;
  private freshT = 0;

  constructor(readonly gym: Gym) {
    super('dojo', gym.ctx.stage);
    this.held = wanted();
    current = this;
    gym.ctx.stage.container.classList.toggle('q-dojo-held', this.held);
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'dojo') return null;
    if (step.custom === 'fresh') return this.doFresh(def, index);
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

  protected head(who: Who): { x: number; y: number } | null {
    const g = this.gym;
    const p = who === 'rafa' ? g.coach : who === 'arianna' ? g.her : null;
    if (!p) return null;
    const kneel = p.actor.current === 'seiza';
    const w = p.pos.clone().setY((kneel ? 0.62 : 1) * p.height + 0.1);
    const v = w.project(g.camera);
    const st = this.stage, play = st.playRect();
    const s = { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height };
    if (s.x < 10 || s.x > st.width - 10 || s.y < play.y || s.y > play.y + play.h) return null;
    return s;
  }

  protected frame(dt: number) {
    if (this.freshT > 0) {
      this.freshT -= dt;
      if (Math.random() < dt * 8) this.gym.fx.burst(this.gym.her.pos.clone().setY(0.5 + Math.random() * 0.4), 0xfff2a8, 3);
    }
  }

  protected onReward(_def: QuestDef, _r: Reward) {
    this.gym.fx.confettiAt(this.gym.her.pos.clone().setY(1.2), 120);
  }

  protected afterReward() {
    this.gym.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    // the class goes on (the coach is on his way back to his place; the bow-in waits a moment for him)
    void this.until(() => this.gym.coach.settled || !this.live).then(() => this.release());
  }

  private release() {
    this.held = false;
    this.gym.ctx.stage.container.classList.remove('q-dojo-held');
  }

  describe() {
    return { ...this.baseDescribe(), held: this.held, sniffing: this.sniffing, fresh: this.freshT > 0, log: this.log.slice(-8) };
  }

  dispose() {
    super.dispose();
    this.gym.ctx.stage.container.classList.remove('q-dojo-held');
    if (current === this) current = null;
  }
}

registerQuestScene('dojo', (scene) => new DojoQuests(scene as unknown as Gym));
