// Shared layout helpers for every test suite (docs/PORTRAIT.md): the reference viewports and the
// "reachable target" check of section 4.
//   import { PHONE, WIDE, SIDEWAYS, assertReachable, layout, toClient } from '../layout.mjs';

/** The reference phone (iPhone 12-15 size, upright). openGame() uses it unless told otherwise. */
export const PHONE = { width: 390, height: 844, scale: 2 };
/** The widest column: a 3:4 window (tablet, desktop). */
export const WIDE = { width: 600, height: 800, scale: 2 };
/** A phone held sideways: the column is centred with plain sides. Smoke check only. */
export const SIDEWAYS = { width: 844, height: 390 };

/** The game's layout (column size, its client offset, safe areas, zones in column px). */
export const layout = (page) => page.evaluate(() => __lt.layout());

/** Column px -> client px (what page.mouse needs), given a layout from layout(). */
export const toClient = (lay, x, y) => ({ x: x + lay.column.x, y: y + lay.column.y });

const inside = (b, r) => b.x >= r.x - 0.5 && b.y >= r.y - 0.5 && b.x + b.w <= r.x + r.w + 0.5 && b.y + b.h <= r.y + r.h + 0.5;

/**
 * Check that each box (column px: { x, y, w, h, name? }) is something a child can reach:
 *   - fully inside the play rect (or the thumb zone with { button: true }, for buttons),
 *   - at least `min` px (56) on its smaller side,
 *   - not covered: document.elementFromPoint at its centre is the game canvas or `el` (a CSS
 *     selector of the element itself, per box or in opts) or inside it.
 * Returns { ok, problems: [string] }; with { throws: true } (the default) a problem throws an Error
 * that names `label` and the offending box.
 */
export async function assertReachable(page, boxes, label, opts = {}) {
  const { button = false, min = 56, throws = true, el = null, above = false } = opts;
  const lay = await layout(page);
  // { above: true }: a place's own choice buttons (school answers, wardrobe swatches) sit just above the slot row
  // (docs/INTERACTION.md section 0), anywhere from the play rect's top down to the thumb zone's bottom
  const zone = above ? { x: lay.playRect.x, y: lay.playRect.y, w: lay.playRect.w, h: lay.thumbZone.y + lay.thumbZone.h - lay.playRect.y }
    : button ? lay.thumbZone : lay.playRect;
  const problems = [];
  for (const [i, b] of boxes.entries()) {
    const name = b.name ?? `#${i}`;
    const box = `${name} {x ${b.x.toFixed(0)}, y ${b.y.toFixed(0)}, w ${b.w.toFixed(0)}, h ${b.h.toFixed(0)}}`;
    if (!inside(b, zone)) problems.push(`${box} is not inside the ${above ? 'play rect + thumb zone' : button ? 'thumb zone' : 'play rect'} ${JSON.stringify(zone)}`);
    if (Math.min(b.w, b.h) < min) problems.push(`${box} is smaller than ${min} px`);
    const c = toClient(lay, b.x + b.w / 2, b.y + b.h / 2);
    const hit = await page.evaluate(([x, y, sel]) => {
      const e = document.elementFromPoint(x, y);
      if (!e) return 'nothing';
      if (e.tagName === 'CANVAS' && e.closest('#game')) return null;
      if (sel && e.closest(sel)) return null;
      return `${e.tagName.toLowerCase()}${e.className ? '.' + String(e.className).split(' ').join('.') : ''}`;
    }, [c.x, c.y, b.el ?? el]);
    if (hit) problems.push(`${box} is covered by ${hit}`);
  }
  if (problems.length && throws) throw new Error(`${label}: ${problems.join('; ')}`);
  return { ok: problems.length === 0, problems };
}
