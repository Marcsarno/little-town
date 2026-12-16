// The one action button's choice (docs/INTERACTION.md): of everything she is standing at, which ONE thing the
// big button offers. The father: "I found myself accidentally tapping things constantly because of button
// placement ... when I tried to throw the shoe away, I accidentally played fetch."
//
// Rules:
//  (a) a quest's thing in range wins over ordinary things (tier 0 beats tier 1 beats tier 2; the tutorial's
//      "Pet Baxter" and Good night right at the bed are tier -1);
//  (b) the label never switches under her finger: the button keeps its current thing until she walks away from
//      it (out of its `keep` range) or it stops being offered. Only a quest thing may take over from an ordinary
//      one, and never while her finger is on the button;
//  (c) one button, never two: this returns one thing or nothing.
// Among things of one tier the one she is deepest inside wins (`depth`: 0 at its spot, 1 at the edge of range).
import type { ActionLook } from '../ui/hud';

export interface ActionCandidate {
  /** Unique per thing ('station:cook', 'quest:bin', 'found', 'goodnight', 'out:front', 'family:dad'...). */
  key: string;
  /** The hud action id: the button's id for `Hud.on` and the tests ('quest', 'station', 'found', ...). */
  id: string;
  /** -1 the tutorial and Good night right at the bed (within 1.25 m; nothing may block the end of the day), 0 a quest step's thing, 1 Gumdrop found, 2 everything else ("Talk" to a giver with the "!" included: the nearest wins). */
  tier: number;
  /** 0 at the spot .. 1 at the edge of its range; > 1 out of range (only the current thing is kept that far). */
  depth: number;
  /** How far past its range (in `depth` units) the current thing is kept; default 1.25. */
  keep?: number;
  look: ActionLook;
  press: () => void;
}

export class ActionPicker {
  current: ActionCandidate | null = null;

  /** Pick from this frame's candidates. `held`: her finger is on the button now. */
  pick(cands: ActionCandidate[], held: boolean): ActionCandidate | null {
    const cur = this.current ? cands.find((c) => c.key === this.current!.key) ?? null : null;
    const inRange = cands.filter((c) => c.depth <= 1);
    const best = inRange.sort((a, b) => a.tier - b.tier || a.depth - b.depth)[0] ?? null;
    if (cur && cur.depth <= (cur.keep ?? 1.25)) {
      // kept until she walks away; a quest thing (or the tutorial's) may take over an ordinary one (never under her finger)
      if (!held && best && best.tier <= 0 && best.tier < cur.tier) return (this.current = best);
      return (this.current = cur);   // fresh look and press (the same thing)
    }
    // her finger is down: never a new thing under it (the old one, if still offered at all, or nothing)
    if (held) return (this.current = cur);
    return (this.current = best);
  }

  clear() {
    this.current = null;
  }
}
