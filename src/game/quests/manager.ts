// The quest manager (docs/QUESTS.md): one quest at a time, kept in the save (`save.quests`), carried across
// scenes. Whatever scene is on screen attaches its adapter (QuestScene); the manager then runs the active
// quest's steps there, one after the other: the "!" offer, the intro, each step (the scene runs it), the
// reward. A step that happens somewhere else waits, and the scene shows the way (wayTo).
// Nothing can be failed and nothing has a timer: a step waits as long as she likes, and a reload, a night's
// sleep or a trip out resumes at the step she was on.
import { seeded } from '../../core/rng';
import { PLACE_TITLES } from '../../places/registry';
import { save, writeSave, type ActiveQuest } from '../../core/save';
import { builtQuests, questById, REPLAY } from './defs';
import { loadQuestProps, usesSecond } from './props';
import { REPLAY_INTRO, UI } from './text';
import type { QuestDef, QuestScene, Reward, StepDef, Who } from './types';

/** What the strip says for a step (a find step shows its counter separately). */
export function stripFor(step: StepDef, here: string): { text: string; icon: string } {
  const where = step.where ?? 'home';
  if (where === here) return { text: step.strip, icon: step.icon };
  if (where === 'home') return { text: UI.goHome, icon: '🏠' };
  // a place out in the town: she drives there (the town itself: the strip says what to do there)
  // (a town step that is itself "Drive to the park" says so at home too)
  if (where === 'town') return here === 'home' && !step.strip.startsWith(UI.driveTo) ? { text: `${UI.driveTo} town`, icon: '🚗' } : { text: step.strip, icon: step.icon };
  const name = (PLACE_TITLES[where] ?? where.replace(/_/g, ' ')).toLowerCase();
  return { text: `${UI.driveTo} ${name}`, icon: '🚗' };
}

export class QuestManager {
  private scene: QuestScene | null = null;
  /** Bumped on every attach/detach: a running flow stops when its token is old. */
  private token = 0;
  /** Lines said / steps run, for the tests. */
  readonly log: string[] = [];

  get slice() {
    return save.quests;
  }

  /** The quest she is on, or null. */
  get active() {
    const a = save.quests.active;
    return a ? questById(a.id) : null;
  }

  /** The quest the "!" offers now (none while one is on). */
  offered(): { def: QuestDef; replay: boolean } | null {
    if (save.quests.active) return null;
    const built = builtQuests();
    const next = built.find((q) => !save.quests.done.includes(q.id));
    if (next) return { def: next, replay: false };
    // every built quest is done: one of them again each day (seeded by the day), once a day
    if (save.quests.replayDay === save.day) return null;
    const done = built.filter((q) => save.quests.done.includes(q.id));
    if (!done.length) return null;
    const rng = seeded(save.day * 977 + 13);
    return { def: done[Math.floor(rng() * done.length) % done.length], replay: true };
  }

  /** People who must be at home today for the quest on offer or on (the grandparents visit for it). */
  castToday(): Who[] {
    const def = this.active ?? this.offered()?.def ?? null;
    // a giver out in the town or a place does not come to the house
    return def ? [...(def.giverAt ? [] : [def.giver]), ...(def.cast ?? [])] : [];
  }

  /** A scene is on screen: run quests there. Replaces the scene before (its adapter is disposed). */
  attach(sc: QuestScene) {
    if (this.scene && this.scene !== sc) this.scene.dispose();
    this.scene = sc;
    const token = ++this.token;
    void this.run(sc, token).catch((e) => console.warn('[quests] stopped:', e));
  }

  /** The scene is going away. */
  detach(sc: QuestScene) {
    if (this.scene !== sc) return;
    this.token++;
    sc.dispose();
    this.scene = null;
  }

  get attached() {
    return this.scene;
  }

  private alive(sc: QuestScene, token: number) {
    return this.scene === sc && this.token === token;
  }

  private async run(sc: QuestScene, token: number) {
    while (this.alive(sc, token)) {
      const a = save.quests.active;
      if (!a) {
        sc.strip(null);
        const o = this.offered();
        if (!o) { sc.offer(null); return; }
        // a giver who waits somewhere else (Kayla in the town, Coach Theo at the club): the strip calls her there
        const at = o.def.giverAt;
        if (at && at !== sc.where) {
          sc.offer(null);
          sc.strip(o.def.call ?? `${UI.driveTo} ${(PLACE_TITLES[at] ?? at).toLowerCase()}`, o.def.callIcon ?? '❗');
          sc.wayTo(at);
          return;
        }
        const tapped = sc.offer(o.def);
        if (!tapped) return;            // the giver is not here: nothing to offer in this scene
        await tapped;
        if (!this.alive(sc, token)) return;
        this.begin(o.def, o.replay);
        const first = stripFor(o.def.steps[0], sc.where);
        sc.strip(first.text, first.icon);
        await sc.talk((o.replay ? REPLAY_INTRO[o.def.id] : null) ?? o.def.intro);
        continue;
      }
      const def = questById(a.id);
      if (!def || !def.steps.length) {
        // a quest this build does not know (an older or newer save): let it go, nothing is lost
        save.quests.active = null;
        writeSave();
        continue;
      }
      if (a.step >= def.steps.length) {
        await this.finish(sc, def);
        continue;
      }
      // quests 11 to 20: their props are in the second file, fetched now that such a quest is on (never before), and
      // read before a step can ask for a prop (no stand-in popping into the real one mid-step)
      if (usesSecond(def.id)) {
        await loadQuestProps();
        if (!this.alive(sc, token)) return;
      }
      const step = def.steps[a.step];
      const s = stripFor(step, sc.where);
      sc.strip(s.text, s.icon);
      const index = a.step;
      const run = sc.runStep(def, index);
      if (!run) {
        sc.wayTo(step.where ?? 'home');
        return;                          // waits for the scene where the step is
      }
      this.log.push(`${def.id}:${step.id}`);
      await run;
      if (!this.alive(sc, token)) return;
      // runStep may already have moved the quest on (stepDone, so a reload during the joke does not redo it)
      if (save.quests.active?.id === def.id && save.quests.active.step === index) this.stepDone(def.id, index);
    }
  }

  /**
   * A match with Gregory she chose at the tennis club (src/places/tennis/quest.ts): quest 21 itself the first time
   * (its trophy), a replay after; the quest that was on waits and is on again when the match is over (finish).
   * The quest loop on `sc` starts again on it after the intro.
   */
  async friendly(sc: QuestScene, id: string) {
    const def = questById(id);
    if (!def) return;
    const a = save.quests.active;
    const first = !save.quests.done.includes(id);
    this.again = null;
    const token = ++this.token;   // the loop that was waiting on this scene lets go
    save.quests.active = { id, step: 0, got: [], replay: !first, day: save.day, friendly: true, resume: a && a.id !== id ? a : null };
    writeSave();
    this.log.push(`${id}:friendly`);
    const s = stripFor(def.steps[0], sc.where);
    sc.strip(s.text, s.icon);
    await sc.talk((first ? null : REPLAY_INTRO[id]) ?? def.intro);
    if (!this.alive(sc, token)) return;
    void this.run(sc, token).catch((e) => console.warn('[quests] stopped:', e));
  }

  /** The friendly match just finished (its card may ask for a rematch: restart keeps it a friendly). */
  private again: { id: string; resume: ActiveQuest | null } | null = null;

  /** Start a quest (the "!" was tapped). */
  begin(def: QuestDef, replay: boolean) {
    this.again = null;
    save.quests.active = { id: def.id, step: 0, got: [], replay, day: save.day };
    writeSave();
    if (usesSecond(def.id)) void loadQuestProps();   // its props file starts coming while the intro plays
    this.log.push(`${def.id}:start`);
  }

  /**
   * "Play again" / "Start this quest over" (the jobs card): this quest goes back to its first step now, whatever
   * was on (a quest left half-way is offered again later from its start). `replay`: the small replay reward at the
   * end, never the keepsake twice. The scene's adapter is then made afresh by the scene (HomeScene.questAgain).
   */
  restart(id: string, replay: boolean) {
    const f = this.again;
    this.again = null;
    // the card's rematch right after a friendly match (the quest that waits is still the one back on): still a friendly
    const keep = f && f.id === id && save.quests.active === f.resume;
    save.quests.active = { id, step: 0, got: [], replay, day: save.day, ...(keep ? { friendly: true, resume: f.resume } : {}) };
    writeSave();
    this.log.push(`${id}:${replay ? 'again' : 'over'}`);
  }

  /** The step's job is done: the next step is where a reload resumes (called by the scene before its joke). */
  stepDone(id: string, index: number) {
    const a = save.quests.active;
    if (!a || a.id !== id || a.step !== index) return;
    a.step = index + 1;
    a.got = [];
    writeSave();
  }

  /** Remember a thing found in a find step (so a reload keeps it found). */
  found(thing: string) {
    const a = save.quests.active;
    if (!a || a.got.includes(thing)) return;
    a.got.push(thing);
    writeSave();
  }

  /** The rewards are paid (and saved) before the card shows. */
  private async finish(sc: QuestScene, def: QuestDef) {
    const q = save.quests;
    const replay = !!q.active?.replay;
    // a match she chose at the club: the quest that was on comes back, and the day's one replay is not used up
    const friendly = !!q.active?.friendly, resume = q.active?.resume ?? null;
    this.again = friendly ? { id: def.id, resume } : null;
    const fresh = !replay && !q.done.includes(def.id);
    let r: Reward = fresh
      ? { stars: def.stars, bubbles: def.bubbles, keepsake: q.keepsakes.includes(def.keepsake) ? null : def.keepsake, replay: false }
      : { stars: REPLAY.stars, bubbles: REPLAY.bubbles, keepsake: null, replay: true };
    // (quest 21: the match's reward depends on who won)
    if (def.reward) r = def.reward(r, { fresh, owned: q.keepsakes.includes(def.keepsake) });
    save.stars += r.stars;
    save.squishies += r.bubbles;   // bubbles are save.squishies: the shop spends them (squishy_shop/state.ts spendBubbles)
    if (r.keepsake) q.keepsakes.push(r.keepsake);
    if (!q.done.includes(def.id)) q.done.push(def.id);
    q.times[def.id] = (q.times[def.id] ?? 0) + 1;
    if (r.replay && !friendly) q.replayDay = save.day;
    q.active = resume;
    writeSave();
    this.log.push(`${def.id}:done`);
    sc.strip(null);
    await sc.reward(def, r);
  }

  /** For the test hooks. */
  describe() {
    const a = save.quests.active;
    const def = a ? questById(a.id) : null;
    const o = this.offered();
    return {
      active: a ? { ...a, got: [...a.got], step: a.step, stepId: def?.steps[a.step]?.id ?? null, steps: def?.steps.length ?? 0 } : null,
      offered: o ? { id: o.def.id, replay: o.replay, giver: o.def.giver, giverAt: o.def.giverAt ?? 'home' } : null,
      done: [...save.quests.done],
      times: { ...save.quests.times },
      keepsakes: [...save.quests.keepsakes],
      replayDay: save.quests.replayDay,
      scene: this.scene?.where ?? null,
      log: this.log.slice(-40),
    };
  }
}

export const quests = new QuestManager();
