// The shoe store's quest adapter (quest 1, "The Shoe Situation", step "Pick shoes for Babcia"): the clerk asks,
// the three silly pairs are for laughs (any order, again and again), and only for this step the closed box opens
// on Babcia's new shoes ("Perfect for Babcia!"); the box goes on the counter, she takes it: the step is done
// (saved at once) and the strip says "Go home". With no quest the store is just open: the box stays closed.
import { AwayQuests } from '../../game/quests/away';
import { registerQuestScene } from '../../game/quests/adapters';
import { quests, stripFor } from '../../game/quests/manager';
import { TEXT } from '../../game/quests/text';
import type { QuestDef, Who } from '../../game/quests/types';
import { save } from '../../core/save';
import * as THREE from 'three';
import type { ShoeStoreScene } from './scene';

export class ShoeQuests extends AwayQuests {
  private tried: string[] = [];
  private stepOn = false;

  constructor(private store: ShoeStoreScene) {
    super('shoe_store', store.questStage);
    store.questTick = (dt) => this.update(dt);
    store.clerkSays = (text) => this.say('clerk', text, 2.6);
    store.onTried = (name) => { this.tried.push(name); };
    // no quest here: the clerk says hello
    if (!this.mine()) void this.wait(1.2).then(() => { if (this.live && !this.stepOn) this.say('clerk', TEXT.shoe.store.hello, 2.6); });
  }

  /** Is the active quest's step the store's? */
  private mine() {
    const a = save.quests.active;
    const def = a ? quests.active : null;
    return !!def && (def.steps[a!.step]?.where ?? 'home') === 'shoe_store';
  }

  runStep(def: QuestDef, index: number): Promise<void> | null {
    const step = def.steps[index];
    if ((step.where ?? 'home') !== 'shoe_store') return null;
    if (step.custom === 'shoes') return this.pick(def, index);
    return Promise.resolve();
  }

  strip(text: string | null, icon = '') {
    // only for a quest with something to do here (a home quest's "Go home" would just cover the shop)
    const here = quests.active?.steps.some((s) => s.where === 'shoe_store') ?? false;
    super.strip(here ? text : null, icon);
  }

  private async pick(def: QuestDef, index: number) {
    this.stepOn = true;
    this.store.boxOn = true;
    await this.wait(1.0);
    if (!this.live) return;
    this.say('clerk', TEXT.shoe.store.ask, 3);
    await new Promise<void>((res) => {
      this.store.onBox = async () => {
        quests.stepDone(def.id, index);   // saved now: a reload goes on from "Bring them to Babcia"
        const next = def.steps[index + 1];
        if (next) { const s = stripFor(next, 'shoe_store'); this.strip(s.text, s.icon); }
        this.store.goHome = true;   // the hint goes to "Bye!"
        await this.talk(def.steps[index].after ?? []);
        res();
      };
    });
    this.store.onBox = null;
    this.store.boxOn = false;
  }

  protected head(who: Who): { x: number; y: number } | null {
    const st = this.stage, play = st.playRect();
    let w: THREE.Vector3 | null = null;
    if (who === 'clerk' && this.store.clerk) w = this.store.clerk.object.position.clone().setY(1.6);
    else if (who === 'arianna') w = this.store.her.object.position.clone().setY(1.25);
    if (!w) return null;
    const s = this.store.screen(w);
    if (s.behind || s.x < 10 || s.x > st.width - 10 || s.y < play.y || s.y > play.y + play.h) return null;
    return s;
  }

  describe() {
    return { ...this.baseDescribe(), tried: [...this.tried], stepOn: this.stepOn };
  }

  dispose() {
    super.dispose();
    const s = this.store;
    if (s.questTick) s.questTick = null;
    s.clerkSays = null;
    s.onTried = null;
    s.onBox = null;
    s.boxOn = false;
    s.goHome = false;
  }
}

registerQuestScene('shoe_store', (scene) => new ShoeQuests(scene as unknown as ShoeStoreScene));
