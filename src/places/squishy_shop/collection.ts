// The squishy set: 24 original squishy toys in four families. Read from models/squishies.json when
// the modeller's file is there (matched by id; fun facts and placeholder shapes are kept for the
// ids we know), from the built-in list below otherwise.
import { loadJson } from '../../core/models';

export type Family = 'dumpling' | 'ball' | 'animal' | 'food';
export type Rarity = 1 | 2 | 3;

export interface SquishyDef {
  id: string;
  name: string;
  family: Family;
  rarity: Rarity;
  /** A one-line fun fact / personality, short enough for a 2nd grader. */
  fact: string;
}

export const FAMILIES: { id: Family; name: string; color: string }[] = [
  { id: 'dumpling', name: 'Dumpling Friends', color: '#ffcf8a' },
  { id: 'ball', name: 'Squeeze Balls', color: '#9fd8ff' },
  { id: 'animal', name: 'Mochi Pals', color: '#ffb3d1' },
  { id: 'food', name: 'Tiny Treats', color: '#b9e89a' },
];

export const RARITY_NAME: Record<Rarity, string> = { 1: 'Common', 2: 'Sparkly', 3: 'Golden' };

export const BUILTIN: SquishyDef[] = [
  { id: 'bao', name: 'Bao Bao', family: 'dumpling', rarity: 1, fact: 'Loves naps in a warm steamer basket.' },
  { id: 'gyoza', name: 'Gigi Gyoza', family: 'dumpling', rarity: 1, fact: 'Has twelve tiny pleats and counts them every morning.' },
  { id: 'mantou', name: 'Mo the Bun', family: 'dumpling', rarity: 1, fact: 'The puffiest bun on the whole street.' },
  { id: 'wonton', name: 'Wendy Wonton', family: 'dumpling', rarity: 2, fact: 'Floats in soup like a little boat.' },
  { id: 'soup_dumpling', name: 'Sippy Soup Dumpling', family: 'dumpling', rarity: 2, fact: 'Has a warm soup hug inside.' },
  { id: 'golden_bao', name: 'Golden Bao', family: 'dumpling', rarity: 3, fact: 'Only shows up for extra kind kids.' },

  { id: 'jelly_ball', name: 'Jelly Belly Ball', family: 'ball', rarity: 1, fact: 'Wobbles for ages after one squeeze.' },
  { id: 'glitter_ball', name: 'Glitter Ball', family: 'ball', rarity: 1, fact: 'Full of sparkles that swirl like snow.' },
  { id: 'squish_cube', name: 'Squish Cube', family: 'ball', rarity: 1, fact: 'A square that wishes it was round.' },
  { id: 'puffy_star', name: 'Puffy Star', family: 'ball', rarity: 2, fact: 'Fell from the sky and landed somewhere soft.' },
  { id: 'rainbow_swirl', name: 'Rainbow Swirl', family: 'ball', rarity: 2, fact: 'Every squeeze mixes the colours a new way.' },
  { id: 'galaxy_ball', name: 'Galaxy Ball', family: 'ball', rarity: 3, fact: 'Has a whole tiny universe inside.' },

  { id: 'mochi_cat', name: 'Mochi Cat', family: 'animal', rarity: 1, fact: 'Purrs when you squeeze her cheeks.' },
  { id: 'mochi_frog', name: 'Hoppy Frog', family: 'animal', rarity: 1, fact: 'Can jump three times her size. Almost!' },
  { id: 'mochi_bunny', name: 'Bun Bun Bunny', family: 'animal', rarity: 1, fact: 'Her ears flop when she is happy.' },
  { id: 'mochi_cow', name: 'Moo Moo Cow', family: 'animal', rarity: 2, fact: 'Makes strawberry milk. Probably.' },
  { id: 'axolotl', name: 'Lottie Axolotl', family: 'animal', rarity: 2, fact: 'Always smiling, even under water.' },
  { id: 'baxter_pup', name: 'Baxter Pup', family: 'animal', rarity: 3, fact: 'A brave little terrier who loves belly rubs.' },

  { id: 'cupcake', name: 'Cuppy Cake', family: 'food', rarity: 1, fact: 'Wears a cherry like a tiny hat.' },
  { id: 'strawberry', name: 'Berry Sweet', family: 'food', rarity: 1, fact: 'Has about 200 seeds on the outside. Count them!' },
  { id: 'toast', name: 'Toasty', family: 'food', rarity: 1, fact: 'Happiest with butter on top.' },
  { id: 'donut', name: 'Sprinkle Donut', family: 'food', rarity: 2, fact: 'Has sprinkles in every colour.' },
  { id: 'boba_tea', name: 'Boba Buddy', family: 'food', rarity: 2, fact: 'Full of chewy tapioca pearls.' },
  { id: 'rainbow_cone', name: 'Rainbow Cone', family: 'food', rarity: 3, fact: 'Never melts, not even in Florida!' },
];

const FAMILY_FACT: Record<Family, string> = {
  dumpling: 'Soft and warm, like a hug in a steamer.',
  ball: 'Squeeze it, stretch it, it always bounces back.',
  animal: 'A squishy friend who loves cuddles.',
  food: 'Looks yummy, but it is only for squeezing!',
};

/** Family id from whatever the modeller wrote ("dumplings", "Squeeze balls", "mochi_animals"...). */
export function familyOf(raw: unknown): Family {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('dumpl') || s.includes('bao') || s.includes('bun')) return 'dumpling';
  if (s.includes('ball') || s.includes('squeeze')) return 'ball';
  if (s.includes('mochi') || s.includes('animal') || s.includes('pal')) return 'animal';
  return 'food';
}

interface JsonItem { id?: unknown; name?: unknown; family?: unknown; rarity?: unknown; fact?: unknown }

/** Turn squishies.json into the set; null when it is unusable (then the built-in list is used). */
export function fromJson(json: unknown): SquishyDef[] | null {
  const items = (json as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  const known = new Map(BUILTIN.map((d) => [d.id, d]));
  const out: SquishyDef[] = [];
  const seen = new Set<string>();
  for (const it of items as JsonItem[]) {
    if (!it || typeof it.id !== 'string' || !it.id || seen.has(it.id)) continue;
    seen.add(it.id);
    const b = known.get(it.id);
    const family = it.family !== undefined ? familyOf(it.family) : b?.family ?? 'food';
    const r = Number(it.rarity);
    const rarity = (r === 1 || r === 2 || r === 3 ? r : b?.rarity ?? 1) as Rarity;
    out.push({
      id: it.id,
      name: typeof it.name === 'string' && it.name ? it.name : b?.name ?? it.id.replace(/_/g, ' '),
      family,
      rarity,
      fact: typeof it.fact === 'string' && it.fact ? it.fact : b?.fact ?? FAMILY_FACT[family],
    });
  }
  return out.length ? out : null;
}

let current: SquishyDef[] = BUILTIN;
let source: 'json' | 'builtin' = 'builtin';

/** Load the set (once per call site; the json is cached by loadJson). */
export async function loadCollection(): Promise<SquishyDef[]> {
  const json = await loadJson('squishies.json');
  const fromFile = json ? fromJson(json) : null;
  if (json && !fromFile) console.warn('[art] squishies.json has no usable items; using the built-in squishy list');
  current = fromFile ?? BUILTIN;
  source = fromFile ? 'json' : 'builtin';
  return current;
}

/** The set in use (built-in until loadCollection() has read the json). */
export const collection = () => current;
export const collectionSource = () => source;
export const byId = (id: string) => current.find((d) => d.id === id) ?? BUILTIN.find((d) => d.id === id) ?? null;
