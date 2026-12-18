// What the iPad shows, read from the game's own state (docs/IPAD.md): messages are a view over the quests (the quest on
// offer is a new message from its giver, the one she is on is the open conversation, finished ones are old threads),
// the to-do list, the places on the map, her keepsakes. Nothing here changes the game except the iPad's own slice of
// the save (which messages arrived and were read, the one-time hint).
import { placeSave, save, writeSave } from '../../core/save';
import { builtQuests, questById } from '../quests/defs';
import { quests } from '../quests/manager';
import { FACE, MSG } from '../quests/text';
import type { QuestDef, Who } from '../quests/types';

/** The iPad's slice of the save (placeSave('ipad')). */
export interface IpadSlice {
  [k: string]: unknown;
  /** Offer keys whose message has arrived (the ding and the badge). */
  delivered: string[];
  /** Offer keys she has seen (opened the thread or replied). */
  read: string[];
  /** The hint hand has pointed at the button once. */
  hinted: boolean;
}

export function ipadSave(): IpadSlice {
  const s = placeSave<IpadSlice>('ipad', { delivered: [], read: [], hinted: false });
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  s.delivered = strs(s.delivered).slice(-40);
  s.read = strs(s.read).slice(-40);
  s.hinted = s.hinted === true;
  return s;
}

export const NAME: Record<string, string> = {
  mom: 'Mom', dad: 'Dad', lilah: 'Lilah', djadju: 'Djadju', babcia: 'Babcia', gumdrop: 'Gumdrop', baxter: 'Baxter',
  arianna: 'My ideas', kayla: 'Kayla', harper: 'Harper', theo: 'Coach Theo', clerk: 'Shoe Store', nora: 'Ms. Nora',
  rafa: 'Coach Rafa', pippa: 'Pippa', maya: 'Maya', jo: 'Jo', gregory: 'Gregory',
};

export interface Msg {
  /** Quest id. */
  id: string;
  /** The offer key (a replay offer is a new message each day). */
  key: string;
  who: Who;
  name: string;
  face: string;
  text: string;
  reply: string;
  state: 'new' | 'now' | 'done';
}

export interface Thread {
  who: Who;
  name: string;
  face: string;
  /** Oldest first (a chat reads down). */
  msgs: Msg[];
  newest: Msg;
  unread: boolean;
}

/** The key of the offer on now (a first offer: the quest id; a replay offer: id@day), or null. */
export function offerKey(): string | null {
  const o = quests.offered();
  if (!o) return null;
  return o.replay ? `${o.def.id}@${save.day}` : o.def.id;
}

function msgOf(def: QuestDef, state: Msg['state'], key: string): Msg {
  const m = MSG[def.id];
  const who = (m?.from ?? def.giver) as Who;
  // a replay offer (key id@day) may have its own words ("Rematch?")
  const t = state === 'new' && key.includes('@') && m?.again ? m.again : m;
  return {
    id: def.id, key, who, name: NAME[who] ?? who, face: FACE[who] ?? '🙂',
    text: t?.msg ?? 'Can you help me?', reply: t?.reply ?? 'On my way!', state,
  };
}

/** Every message, newest first: the offer, the quest she is on, then finished quests (last finished first). */
export function messages(slice: IpadSlice = ipadSave()): Msg[] {
  const out: Msg[] = [];
  const o = quests.offered();
  const key = offerKey();
  // a new message only once it has arrived (the ding): never while she was busy
  if (o && key && slice.delivered.includes(key)) out.push(msgOf(o.def, 'new', key));
  const a = save.quests.active ? questById(save.quests.active.id) : null;
  if (a) out.push(msgOf(a, 'now', a.id));
  const done = [...save.quests.done].reverse();
  for (const id of done) {
    if (id === a?.id || (o && id === o.def.id && out[0]?.id === id)) continue;
    const def = questById(id);
    if (def && def.steps.length) out.push(msgOf(def, 'done', id));
  }
  return out;
}

/** One thread per person, the newest on top. */
export function threads(slice: IpadSlice = ipadSave()): Thread[] {
  const by = new Map<string, Thread>();
  for (const m of messages(slice)) {
    let t = by.get(m.who);
    if (!t) {
      t = { who: m.who, name: m.name, face: m.face, msgs: [], newest: m, unread: false };
      by.set(m.who, t);
    }
    t.msgs.unshift(m);
    if (m.state === 'new' && !slice.read.includes(m.key)) t.unread = true;
  }
  return [...by.values()];
}

/** How many new messages she has not seen (0 or 1: one offer at a time). */
export function unread(slice: IpadSlice = ipadSave()): number {
  const key = offerKey();
  return key && slice.delivered.includes(key) && !slice.read.includes(key) ? 1 : 0;
}

export function markRead(key: string) {
  const s = ipadSave();
  if (!s.read.includes(key)) { s.read.push(key); writeSave(); }
}

/** The quest she is on, with each step as done / now / next. */
export function todo() {
  const a = save.quests.active;
  const def = a ? questById(a.id) : null;
  const now = def && a ? {
    id: def.id, title: def.title, icon: def.keepIcon,
    steps: def.steps.map((s, i) => ({ text: s.strip, icon: s.icon, state: i < a.step ? 'done' : i === a.step ? 'now' : 'next' as 'done' | 'now' | 'next' })),
  } : null;
  const o = quests.offered();
  const offer = o ? msgOf(o.def, 'new', offerKey()!) : null;
  const again = builtQuests().filter((q) => save.quests.done.includes(q.id) && q.id !== a?.id).map((q) => ({ id: q.id, title: q.title, icon: q.keepIcon }));
  return { now, offer, again };
}

/** Her keepsakes: one slot per built quest, in quest order (as on her shelves). */
export function keepsakes() {
  return builtQuests().map((q) => ({ id: q.keepsake, quest: q.id, name: q.keepName, icon: q.keepIcon, got: save.quests.keepsakes.includes(q.keepsake) }));
}

/** Where the "!" goes on the map for the offer: the giver's place (Kayla by the park, Pippa at her shop, home). */
export function offerPin(): string | null {
  const o = quests.offered();
  if (!o) return null;
  const at = o.def.giverAt;
  if (!at) return 'home';
  if (at === 'town') return o.def.giver === 'pippa' ? 'squishy_shop' : 'park';
  return at;
}

/** The places on the map: a drawn picture of the town (not to scale: the pins are spread so a finger can tell them apart). */
export const PINS: { id: string; name: string; icon: string; color: string; x: number; y: number }[] = [
  { id: 'home', name: 'Home', icon: '🏠', color: '#ff8fb1', x: 0.26, y: 0.4 },
  { id: 'park', name: 'The Park', icon: '🌳', color: '#4fbf7a', x: 0.53, y: 0.32 },
  { id: 'tennis', name: 'Tennis Club', icon: '🎾', color: '#9bd44e', x: 0.77, y: 0.4 },
  { id: 'shoe_store', name: 'Shoe Store', icon: '👟', color: '#ff7a59', x: 0.12, y: 0.8 },
  { id: 'dojo', name: 'Jiu-Jitsu Gym', icon: '🥋', color: '#ff9f43', x: 0.32, y: 0.8 },
  { id: 'squishy_shop', name: 'Squishy Shop', icon: '🧸', color: '#c77dff', x: 0.53, y: 0.8 },
  { id: 'school', name: 'School', icon: '🏫', color: '#5eb3ff', x: 0.77, y: 0.8 },
];

/** A town floor point (x, z) on the drawn map (0..1), for the car's "You are here". */
export function mapPoint(x: number, z: number) {
  return { x: Math.min(0.97, Math.max(0.03, (x + 62) / 124)), y: Math.min(0.96, Math.max(0.04, (z + 42) / 84)) };
}

/** The quest out here is talking or shows its reward card (an away scene's adapter: quests/away.ts). */
export function awayBusy() {
  const a = quests.attached as unknown as { ipadBusy?: boolean } | null;
  return a?.ipadBusy === true;
}
