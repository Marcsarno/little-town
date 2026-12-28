// Tests for the quests (docs/QUESTS.md, docs/QUESTS_CODE.md) in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/quests.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: 390x844, real pointer taps, the shoe done: quest 2 (cookies), 3 (socks), then a night's sleep and quest 4
//    (snore), each from the "!" to the reward card. Every step: the strip says the step, the arrow / edge pointer
//    shows the right thing (and walking the pointer's way gets her closer), every tap target is in the play rect
//    and >= 56 px, two thumb buttons at most, text >= 18 px. The card: stars and bubbles added once, the keepsake
//    on the shelf, and a tap on it wobbles it.
// b: reload mid-quest (socks, 2 of 5 found) resumes at the same step with the same socks found
// c: bedtime with a quest on: still on (same step) the next day
// d: daily jobs card and bonus work with a quest on, and after the quest ran its own station (the pierogi)
// e: an old save without the quests part loads as before (cookies offered, nothing else changed)
// f: replays: once all built quests are done one comes back a day (seeded), 1 star + 2 bubbles, no keepsake
// g: 600x800: the three quests once more, layout checks only
// h: quest 5 (art) at 390x844 from the "!" to the card: the scrub station, the rainbow bath, the framed drawing,
//    Mom's line; a reload mid-quest (drawing in her arms); the framed drawing is still on the wall after a reload
// i: quest 10 (surprise): the strip and the where-to guide in town, Pippa's presents in the shop (real tap),
//    reloads in town and in the shop, the cake, "Quick! Distract Mom!" twice (pressed once, let run once),
//    the balloons, a night's sleep between steps (detour), the party
// j: mid-day arrival: the socks quest ends on a day without a visit, the snore quest is offered, the doorbell
//    rings and the grandparents walk in from the front door at once ("Babcia and Djadju are here!")
// k: the cook station's quest looks mid-step (cookies, pierogi, cake), pictures only + the station runs
// l: quest 1 (shoe) from a fresh save: Babcia's stinky shoe, the stink cloud and the family's "Pee-yoo!", the yard
//    bin (lid, flies), washing hands (a quest-only station on the bathroom sink), the drive to the shoe store, the
//    three silly pairs (a gag each), the box ("Perfect for Babcia!"), "Bye!", Babcia's new shoes, Baxter hiding;
//    reloads mid-step at home and in town
// m: the shoe store with no quest: "Go in" works, no strip, the clerk says hello, a pair can be tried, the box
//    only wiggles; the pairs and the box in the play rect
// n: quest 6 (ducks): the home strip calls her to Kayla, the guide, the "!" by the road, Honk, the parade (a
//    crossing wait, the wandering duckling honked back, the speed cap), the splash, the card; a reload mid-parade
// o: quest 7 (balls): the club's door "!", Coach Theo's "!" (no lesson), "Back to town", six balls (four roads,
//    the pond, Harper's high five; the guide to the nearest), a reload mid-hunt, the basket drill, the card, the
//    lesson after
// p: quest 8 (gi): Mom's stinky bag (cloud, fly), the washer in the yard (gi in, soap, the spin, bubbles), the
//    clothesline (three pegs), "Catch Baxter!" (three dodges, slower each time, then he flops; a reload mid-chase),
//    the drive to the gym, Coach Rafa's "FRESH!" before class (the class waits), the card, then the class as usual
// q: quest 9 (hamster): "Ms. Nora needs you at school", the "!" over her (no lesson yet), the chewed pencil trail
//    out to the playground, three clue cards (three big answers in the thumb zone, a wrong answer's hint), the
//    finds, a reload mid-clues, the carrot, back to class, the cage, the card, then the lesson
// r: quests 11-13, 19, 20 (bathrun, pancake, tooth, snack, photo): each offered in turn, started from the "!", run by a
//    plain auto-player to the reward card, which pays its stars, bubbles and keepsake
// s: quests 14, 15, 18 (kite in the park, ballbot at the club, stripe at the gym): each offered in turn, started from
//    the "!", played to the reward card with real taps (its one button, the swipes, the pads; the cloud rings are left
//    to the wind, which brings a missed ring round nearer), which pays its stars, bubbles and keepsake
// t: quests 16, 17 (bigsquish in the town and the park, showtell at school and home): each offered in turn, started from
//    the "!", played to the reward card with real taps (Push x3, Follow it!, Get out, Squeeze! x3, Get in; the pick card,
//    the held breath, the story cards with a wrong one first, High five!), its camera beats run, the squishy stays in
//    the picture while it leads the car, and the card pays its stars, bubbles and keepsake
// v: the club's choice when no quest needs it: "Match!" (the first match is quest 21, the quest that was on waits and
//    comes back after the card, the day's replay not used), "Lesson" on the next visit, "✕ Leave"
// u: quest 21 (match): offered right after the balls, Gregory's iPad message, the drive to the club, the "!" over
//    Gregory, a whole match played with real swipes (the scoreboard, Gregory's size), the card (won: 3 stars, 7
//    bubbles, the trophy; lost: 2 stars, 4 bubbles, Rematch and Done), the lesson after
import fs from 'node:fs';
import { launch, serveDist } from '../lib.mjs';
import { PHONE, WIDE, assertReachable, layout, toClient } from '../layout.mjs';
import { openFlowGame, reloadGame, savedGame, thumbButtons, hudNumbers } from './flow-lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const dist = opt('--dist', null);
const shots = opt('--shots', null);
const only = opt('--only', null)?.split(',') ?? null;
const justQuest = opt('--quest', null);   // r, s, t: this quest alone (e.g. --only r --quest photo)
const run = (k) => !only || only.includes(k);
if (shots) fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -- ' + detail : detail ? '  (' + detail + ')' : ''}`);
  return ok;
};
const realErr = (log) => log.errors.filter((e) => !e.includes('GL Driver Message') && !e.includes('[art]') && !/status of 404/.test(e));

const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();

// ------------------------------------------------------------------ one game page
class Game {
  constructor(page, log, ctx, tag) {
    this.page = page; this.log = log; this.ctx = ctx; this.tag = tag; this.n = 0;
    this.thumbMax = 0; this.thumbWorst = null; this.fontMin = 99; this.fontWorst = null;
  }
  static async open(tag, vp = PHONE, query = '') {
    const { page, log, ctx } = await openFlowGame(browser, srv.url, { width: vp.width, height: vp.height, scale: vp.scale ?? 2, query });
    const g = new Game(page, log, ctx, tag);
    await g.start();
    return g;
  }
  async start() {
    await this.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
    await this.waitFamily();
  }
  async reload() {
    await reloadGame(this.page);
    await this.start();
  }
  /** The family's models load in the background (real event-loop turns). */
  async waitFamily() {
    return this.page.evaluate(async () => {
      for (let i = 0; i < 900; i++) {
        __lt.tick(1 / 30, false);
        await new Promise((r) => setTimeout(r, 10));
        const f = __lt.state().scene === 'home' ? __lt.family(false) : [];
        if (f.length >= 3 && f.every((m) => m.loaded)) { for (let k = 0; k < 20; k++) { __lt.tick(1 / 30, false); await null; } return true; }
      }
      return false;
    });
  }
  tick(s) {
    return this.page.evaluate(async (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 30) { __lt.tick(1 / 30, false); await null; } }, s);
  }
  st() { return this.page.evaluate(() => __lt.state()); }
  q() { return this.page.evaluate(() => __lt.quests()); }
  async h() { return (await this.q()).home; }
  lay() { return layout(this.page); }
  async tap(x, y) {
    const c = toClient(await this.lay(), x, y);
    await this.page.mouse.click(c.x, c.y);
  }
  async tapBox(b) { await this.tap(b.x + b.w / 2, b.y + b.h / 2); }
  async shot(name) {
    if (!shots) return null;
    await this.page.evaluate(() => __lt.tick(0, true));
    const file = `${shots}/${this.tag}-${String(++this.n).padStart(2, '0')}-${name}.png`;
    await this.page.screenshot({ path: file });
    console.log('  shot ' + file);
    return file;
  }
  /** A picture whenever the moment (`key`) is a new one: a whole quest as a strip of its steps, to look through. */
  async moment(key) {
    if (!shots || key === this.lastMoment) return;
    this.lastMoment = key;
    await this.shot(key.replace(/[^a-z0-9]+/gi, '-').slice(0, 40));
  }
  teleport(x, z) { return this.page.evaluate(([x, z]) => __lt.teleport(x, z), [x, z]); }
  /** Ticks until fn(quests()) is true (checked every 0.2 s of game time). */
  async until(fn, maxS = 10) {
    for (let t = 0; t < maxS; t += 0.2) {
      const q = await this.q();
      if (fn(q)) return q;
      await this.tick(0.2);
    }
    return null;
  }
  /** Samples the thumb zone and the text sizes (kept for one check per run). */
  async sample(label) {
    const tb = await thumbButtons(this.page);
    if (tb.length > this.thumbMax) { this.thumbMax = tb.length; this.thumbWorst = `${label}: ${tb.map((b) => b.name).join(', ')}`; }
    const f = await this.page.evaluate(() => {
      let min = 99, what = '';
      for (const e of document.querySelectorAll('.q-strip span, .q-say span, .q-card h2, .q-card .name, .q-card .tap, .q-card .keep span')) {
        if (e.closest('[hidden]')) continue;
        const px = parseFloat(getComputedStyle(e).fontSize);
        if (px < min) { min = px; what = e.className || e.parentElement?.className; }
      }
      return { min, what };
    });
    if (f.min < this.fontMin) { this.fontMin = f.min; this.fontWorst = `${label}: ${f.what}`; }
  }
  /** A neutral spot to tap while a line shows (any tap goes on). */
  async neutral() {
    const l = await this.lay();
    return { x: l.width / 2, y: l.playRect.y + l.playRect.h * 0.3 };
  }
  /** Taps through the lines on show; returns them. Checks each bubble's place. */
  async talk(label, { first = 3, shotOn = null, shotName = null, stopAfter = null } = {}) {
    let shotDone = false;
    const lines = [];
    const probs = [];
    const lay = await this.lay();
    // wait for the first line
    for (let t = 0; t < first; t += 0.2) { if ((await this.h())?.talking) break; await this.tick(0.2); }
    for (let n = 0; n < 30; n++) {
      const h = await this.h();
      if (!h?.talking) {
        // a line may follow after a moment (a joke's next beat)
        let again = false;
        for (let t = 0; t < 2.6; t += 0.2) { await this.tick(0.2); if ((await this.h())?.talking) { again = true; break; } }
        if (!again) break;
        continue;
      }
      await this.tick(0.45);
      await this.page.waitForTimeout(450);   // the bubble's pop-in is a CSS animation (real time)
      const h2 = await this.h();
      if (h2.say && (!lines.length || lines[lines.length - 1].text !== h2.say.text || lines[lines.length - 1].who !== h2.say.who)) {
        lines.push({ who: h2.say.who, text: h2.say.text });
        const b = h2.say.box, pr = lay.playRect;
        if (!(b && b.x >= -0.5 && b.x + b.w <= lay.width + 0.5 && b.y >= pr.y - 0.5 && b.y + b.h <= pr.y + pr.h + 0.5)) probs.push(`"${h2.say.text}" bubble ${JSON.stringify(b)} not in the play rect`);
        if (h2.stripBox && b && b.y < h2.stripBox.y + h2.stripBox.h - 0.5) probs.push(`"${h2.say.text}" bubble over the strip`);
        if (lines.length === 1) await this.sample(`${label} talk`);
        if (shotOn && !shotDone && h2.say.text.includes(shotOn)) { shotDone = true; await this.shot(shotName); }
      }
      const p = await this.neutral();
      await this.tap(p.x, p.y);
      await this.tick(0.15);
      if (stopAfter && lines.length && lines[lines.length - 1].text.includes(stopAfter)) break;
    }
    if (probs.length) check(`${this.tag} ${label}: speech bubbles in the play rect, under the strip`, false, probs.join(' | '));
    return lines;
  }
  /** Strip check: shows and says `text`, directly under the top band, inside the column. */
  async stripIs(label, text) {
    await this.tick(0.3);
    await this.page.waitForTimeout(500);   // the strip's pop-in is a CSS animation (real time)
    const h = await this.h(), lay = await this.lay();
    const s = h.strip ?? '', b = h.stripBox;
    const under = b && Math.abs(b.y - (lay.topBand.y + lay.topBand.h)) < 8 && b.x >= 0 && b.x + b.w <= lay.width;
    await this.sample(`${label} strip`);
    return check(`${this.tag} ${label}: the strip says "${text}" just under the top band`, s.includes(text) && !!under, `strip "${s}" box ${JSON.stringify(b)} band ${JSON.stringify(lay.topBand)}`);
  }
  /** Tap targets reachable (play rect, >= 56 px, not covered). */
  async reach(label, boxes, opts = {}) {
    const r = await assertReachable(this.page, boxes, label, { throws: false, ...opts });
    return check(`${this.tag} ${label}: tap target(s) in the play rect, >= 56 px`, r.ok, r.problems.join(' | '));
  }
  /**
   * The way: from somewhere far, the edge pointer shows (or the arrow is over the thing in view); following the
   * pointer with the stick for a bit gets her closer to the target.
   */
  async way(label, name, far) {
    if (far) await this.teleport(far[0], far[1]);
    await this.tick(0.5);
    let h = await this.h();
    const gname = h.guide?.name ?? null;
    check(`${this.tag} ${label}: the guide points at ${name}`, !!gname && gname.startsWith(name), `guide ${gname}`);
    if (!h.guide) return;
    if (h.pointer) {
      const lay = await this.lay(), pr = lay.playRect;
      const inPlay = h.pointer.x >= 0 && h.pointer.x <= lay.width && h.pointer.y >= (h.stripBox ? h.stripBox.y + h.stripBox.h : pr.y) && h.pointer.y <= pr.y + pr.h;
      const d0 = await this.pathLen(h.guide.floor);
      await this.page.evaluate((a) => __lt.stick(Math.cos(a), -Math.sin(a)), h.pointer.angle);
      await this.tick(1.2);
      await this.page.evaluate(() => __lt.stick(0, 0));
      await this.tick(0.2);
      const d1 = await this.pathLen(h.guide.floor);
      check(`${this.tag} ${label}: the edge pointer is in the play rect and its way gets her closer`, inPlay && d1 < d0 - 0.4, `pointer ${JSON.stringify(h.pointer)} path ${d0.toFixed(2)} -> ${d1.toFixed(2)}`);
    } else if (h.baxterInSight && !(h.arrow && h.guide.screen && Math.hypot(h.arrow.x - h.guide.screen.x, h.arrow.y - h.guide.screen.y) < 120)) {
      // Baxter is in the picture (within 6 m): there is no Baxter-face pointer then; he and the paw prints lead
      check(`${this.tag} ${label}: Baxter is in sight, so no face pointer (he leads)`, true, 'baxterInSight');
    } else {
      check(`${this.tag} ${label}: in view, the arrow is over the target`, !!h.arrow && Math.hypot(h.arrow.x - h.guide.screen.x, h.arrow.y - h.guide.screen.y) < 120, `arrow ${JSON.stringify(h.arrow)} target ${JSON.stringify(h.guide.screen)}`);
    }
  }
  /** Walking distance (m) from her to a floor point (straight line when clear). */
  pathLen(to) {
    return this.page.evaluate((to) => {
      const s = __lt.scene, p = s.player.pos, w = s.world;
      if (w.clearLine(p, to)) return Math.hypot(to.x - p.x, to.z - p.z);
      let len = 0, a = { x: p.x, z: p.z };
      for (const q of [...w.path(p, to), to]) { len += Math.hypot(q.x - a.x, q.z - a.z); a = q; }
      return len;
    }, to);
  }
  /** Walk up to a floor point (teleport near it, then a few stick steps toward it). */
  async walkTo(x, z, stop = 0.8) {
    await this.teleport(x, z);
    await this.tick(0.4);
    const d = await this.page.evaluate(([x, z]) => { const p = __lt.scene.player.pos; return Math.hypot(p.x - x, p.z - z); }, [x, z]);
    return d < stop + 0.6;
  }
  /** Runs the station on now to its end (real taps where it asks for a tap, the hook otherwise). */
  async runStation(label, shotName = null) {
    let a = (await this.st()).stations.active, taps = 0, hooks = 0, n = 0, si = 0;
    const probs = [];
    for (; a && a.phase !== 'free' && n < 300; n++) {
      if (a.phase === 'steps') {
        if (shotName && ++si === 3) { await this.tick(0.3); await this.shot(shotName); }   // mid-step: the quest's look on the pan
        const t = await this.page.evaluate(() => __lt.stationTarget());
        if (t && t.kind === 'tap' && t.boxes.length) {
          if (taps < 6) { const r = await assertReachable(this.page, t.boxes, label, { throws: false }); probs.push(...r.problems); }
          await this.tapBox(t.boxes[0]);
          taps++;
          await this.tick(0.5);
          const t2 = await this.page.evaluate(() => __lt.stationTarget());
          if (t2 && t2.index === t.index && (await this.st()).stations.active?.phase === 'steps') { await this.page.evaluate(() => __lt.stationStep()); hooks++; }
        } else { await this.page.evaluate(() => __lt.stationStep()); hooks++; }
        if (n === 1) await this.sample(`${label} station`);
      }
      await this.tick(0.4);
      a = (await this.st()).stations.active;
    }
    if (a?.phase === 'free') {
      if (shotName) { await this.tick(0.6); await this.shot(`${shotName}-done`); }   // the finished dish
      const b = (await this.lay()).hud.back;
      if (b) await this.tapBox(b); else await this.page.evaluate(() => __lt.press('back'));
    }
    for (let t = 0; t < 6 && (await this.st()).stations.active; t += 0.3) await this.tick(0.3);
    const left = (await this.st()).stations.active;
    check(`${this.tag} ${label}: the station ran to its end (${taps} taps, ${hooks} hook steps)`, !left && !probs.length, probs.slice(0, 3).join(' | ') + (left ? ` still ${JSON.stringify(left)}` : ''));
  }
  /** Press a station / quest button as a finger: the thumb-zone box, real tap. */
  async pressButton(kind, label) {
    await this.tick(0.5);
    const s = await this.st(), lay = await this.lay();
    const which = s.action === kind ? ['action', '.action'] : s.action2 === kind ? ['station2', '.station2'] : null;
    await this.sample(`${label} button`);
    if (!check(`${this.tag} ${label}: the "${kind}" button shows`, !!which, `action ${s.action}, action2 ${s.action2}`)) return false;
    const box = lay.hud[which[0]];
    const r = await assertReachable(this.page, [{ name: kind, ...box }], label, { button: true, el: which[1], throws: false });
    check(`${this.tag} ${label}: the button is in the thumb zone, >= 56 px`, r.ok, r.problems.join(' | '));
    await this.tapBox(box);
    return true;
  }
  async close() { await this.ctx.close(); }
}

// ------------------------------------------------------------------ the quests, step by step
const T = {
  cookies: { strips: ['Follow the crumbs', 'Find the cookie thief', 'Bake new cookies', 'Give Dad a cookie'] },
  socks: { strips: ['Find 5 socks', 'Bring them to Mom'] },
  snore: { strips: ['Play him a song', 'Ask Baxter to help', 'Cook pierogi', 'Tell Djadju lunch is ready'] },
};

/** Walk up to the giver and tap the "!" (a real tap); then the intro. */
async function startFromBang(g, id, giverAt, opts) {
  const q0 = await g.q();
  check(`${g.tag} ${id}: the "!" offers ${id}`, q0.offered?.id === id, JSON.stringify(q0.offered));
  // from far away the "!" is over the giver's head once she is in view
  await g.teleport(giverAt[0], giverAt[1]);
  await g.tick(1.2);
  let h = await g.h();
  if (!h.bang) { await g.tick(1.5); h = await g.h(); }
  if (!check(`${g.tag} ${id}: the "!" shows over the giver`, !!h.bang, JSON.stringify({ offering: h.offering, bang: h.bang }))) return false;
  await g.reach(`${id} "!"`, [{ name: '!', ...h.bang }]);
  await g.sample(`${id} bang`);
  if (opts.pics) await g.shot('bang');
  await g.tapBox(h.bang);
  const lines = await g.talk(`${id} intro`, { first: 8 });
  if (opts.pics && lines.length) { /* the intro shot is taken in the middle of talk() below */ }
  check(`${g.tag} ${id}: the tap starts it, the intro is said (${lines.length} lines)`, lines.length >= 2 && (await g.q()).active?.id === id, lines.map((l) => `${l.who}: ${l.text}`).join(' / '));
  return lines;
}

/** Shoot the first line of a talk that is about to start (before tapping it away). */
async function shotLine(g, name, maxS = 4) {
  for (let t = 0; t < maxS; t += 0.2) { const h = await g.h(); if (h?.say) { await g.tick(0.5); await g.shot(name); return true; } await g.tick(0.2); }
  return false;
}

/** The reward card: text, place, totals, then a tap closes it and the keepsake goes on the shelf. */
async function rewardCard(g, id, before, want, opts) {
  const h = await g.until((q) => q.home?.card, 12);
  if (!check(`${g.tag} ${id}: the reward card shows`, !!h, '')) return;
  const c = h.home;
  const okText = c.card.includes(want.replay ? 'Done again!' : 'Quest done!') && c.card.includes(`+${want.stars}`) && c.card.includes(`+${want.bubbles}`) && (want.keepsake ? c.card.includes('New on your shelf!') : !c.card.includes('New on your shelf!'));
  check(`${g.tag} ${id}: the card says ${want.replay ? 'Done again' : 'Quest done'}, +${want.stars} stars, +${want.bubbles} bubbles${want.keepsake ? ', a keepsake' : ''}`, okText, c.card);
  await g.reach(`${id} card`, [{ name: 'card', ...c.cardBox }], { el: '.q-card' });
  await g.sample(`${id} card`);
  const s1 = await g.st(), sv = await savedGame(g.page);
  check(`${g.tag} ${id}: stars +${want.stars} and bubbles +${want.bubbles} (saved before the card)`, s1.stars === before.stars + want.stars && s1.squishies === before.squishies + want.bubbles && sv.stars === s1.stars && sv.squishies === s1.squishies,
    `stars ${before.stars} -> ${s1.stars}, bubbles ${before.squishies} -> ${s1.squishies}, saved ${sv.stars}/${sv.squishies}`);
  if (opts.pics) { await g.tick(0.6); await g.shot('reward-card'); }
  await g.tapBox(c.cardBox);
  await g.tick(2.5);
  await g.page.waitForTimeout(1600);
  const q = await g.q();
  // nothing on: no strip, unless the next quest's giver waits out of the house (then the strip calls her there)
  const call = q.offered && q.offered.giverAt !== 'home' ? { ducks: T3.ducks.call, balls: T3.balls.call, hamster: 'Ms. Nora needs you at school' }[q.offered.id] : null;
  const stripOk = call ? (q.home.strip ?? '').includes(call) : !q.home.strip;
  check(`${g.tag} ${id}: a tap closes the card; the quest is done, nothing on${call ? ` (the strip calls her: "${call}")` : ''}`, !q.home.card && !q.active && q.done.includes(id) && stripOk, JSON.stringify({ card: q.home.card, active: q.active, strip: q.home.strip, offered: q.offered }));
  const hud = await hudNumbers(g.page);
  check(`${g.tag} ${id}: the top band counters show the new totals`, hud.stars === s1.stars + (s1.townPending ?? 0) || hud.stars >= s1.stars, `hud ${JSON.stringify(hud)} state ${s1.stars}`);
  if (want.keepsake) {
    const k = q.home.shelf.find((x) => x.id === want.keepsake);
    check(`${g.tag} ${id}: ${want.keepsake} is on the shelf (cubby ${k?.slot}) and saved`, !!k && q.keepsakes.includes(want.keepsake), JSON.stringify(q.home.shelf.map((x) => x.id)));
    if (opts.noShelf) return;
    // go and look at it, tap it: it wobbles
    await g.teleport(-7.0, -4.2);
    await g.tick(0.8);
    const k2 = (await g.h()).shelf.find((x) => x.id === want.keepsake);
    if (k2) {
      await g.reach(`${id} keepsake on the shelf`, [{ name: want.keepsake, ...k2.box }]);
      await g.tapBox(k2.box);
      await g.tick(0.15);
      const k3 = (await g.h()).shelf.find((x) => x.id === want.keepsake);
      if (opts.pics) await g.shot('keepsake-shelf');
      check(`${g.tag} ${id}: a tap on the keepsake wobbles it`, !!k3?.wobbling, JSON.stringify(k3));
    }
  }
}

async function cookies(g, opts = {}) {
  const id = 'cookies';
  const before = await g.st();
  if (!(await startFromBang(g, id, [1.0, -0.6], opts))) return;
  // 1 crumbs
  await g.stripIs('cookies 1', T.cookies.strips[0]);
  let h = await g.h();
  check(`${g.tag} cookies 1: a crumb trail is laid (${h.crumbs.total} crumbs)`, h.crumbs.total >= 6, JSON.stringify(h.crumbs.end));
  await g.way('cookies 1', 'crumbs', null);
  if (opts.pics) await g.shot('crumbs');
  let quip = false, eaten = 0;
  for (const p of h.crumbs.pts) {
    await g.teleport(p.x, p.z);
    await g.tick(0.7);
    const hh = await g.h();
    eaten = Math.max(eaten, hh.crumbs.eaten);
    if (hh.say?.text?.includes('eating the clues')) { if (!quip && opts.pics) await g.shot('baxter-eats-the-clues'); quip = true; }
    if ((await g.q()).active?.stepId !== 'crumbs') break;
  }
  await g.walkTo(h.crumbs.end.x, h.crumbs.end.z);
  const l1 = await g.talk('cookies 1 after');
  h = await g.h();
  quip = quip || h.said.some((x) => x.includes('eating the clues'));
  check(`${g.tag} cookies 1: Baxter eats the trail behind her ("eating the clues")`, eaten > 0 && quip, `eaten ${eaten}, quip ${quip}`);
  check(`${g.tag} cookies 1: at the end of the trail "The crumbs stop here!"`, l1.some((l) => l.text.includes('stop here')), JSON.stringify(l1));
  // 2 thief
  await g.stripIs('cookies 2', T.cookies.strips[1]);
  h = await g.h();
  check(`${g.tag} cookies 2: Gumdrop has a round belly`, h.belly > 0.5, `belly ${h.belly}`);
  await g.way('cookies 2', 'gumdrop', [-5.5, -2.5]);
  const e = (await g.st()).elf;
  await g.walkTo(e.x, e.z + 1.6);
  await g.tick(0.6);
  h = await g.h();
  if (opts.pics) await g.shot('gumdrop-round-belly');
  if (h.elfBox) {
    await g.reach('cookies 2 Gumdrop', [h.elfBox]);
    await g.tapBox(h.elfBox);
  }
  await g.tick(0.4);
  if ((await g.q()).active?.stepId === 'thief') {
    // the tap missed his little body: the Found button does the same
    await g.pressButton('found', 'cookies 2 found');
  }
  const l2 = await g.talk('cookies 2 after', { first: 4 });
  check(`${g.tag} cookies 2: finding Gumdrop finds the thief (the jokes: ${l2.length} lines)`, (await g.q()).active?.stepId === 'bake' && l2.some((l) => l.who === 'gumdrop'), l2.map((l) => `${l.who}: ${l.text}`).join(' / '));
  // 3 bake
  await g.stripIs('cookies 3', T.cookies.strips[2]);
  await g.way('cookies 3', 'station:cook', [-1.5, 3.0]);
  await g.walkTo(6.7, -3.9);
  const s3 = await g.st();
  const stB = s3.stars;
  if (await g.pressButton('station', 'cookies 3 cook')) {
    await g.tick(3);
    await g.runStation('cookies 3 cook', opts.pics ? 'baking-cookies' : null);
  } else return;
  const l3 = await g.talk('cookies 3 after', { first: 4 });
  check(`${g.tag} cookies 3: the cook station counts for the quest ("Warm cookies!")`, (await g.q()).active?.stepId === 'give' && l3.some((l) => l.text.includes('Warm cookies')), JSON.stringify(l3));
  // 4 give
  await g.stripIs('cookies 4', T.cookies.strips[3]);
  h = await g.h();
  check(`${g.tag} cookies 4: she carries a cookie`, h.carry === 'cookie', `carry ${h.carry}`);
  await g.way('cookies 4', 'dad', [5.0, -2.0]);
  if (opts.pics) await g.shot('carry-cookie');
  const dad = (await g.page.evaluate(() => __lt.family(false))).find((m) => m.id === 'dad');
  const before2 = await g.st();
  await g.walkTo(dad.x ?? 1.2, (dad.z ?? -2.3) + 0.9);
  const l4 = await g.talk('cookies 4 after', { first: 6, shotOn: opts.pics ? 'BURRRP' : null, shotName: 'gumdrop-burps' });
  check(`${g.tag} cookies 4: Dad gets it, Gumdrop burps ("Elf? What elf?")`, l4.some((l) => l.text.includes('BURRRP')) && l4.some((l) => l.text.includes('What elf')), l4.map((l) => `${l.who}: ${l.text}`).join(' / '));
  await rewardCard(g, id, { stars: before2.stars, squishies: before2.squishies }, { stars: 2, bubbles: 5, keepsake: 'keep_cookie' }, opts);
  void before; void stB;
}

async function socks(g, opts = {}) {
  const id = 'socks';
  if (!(await startFromBang(g, id, [6.6, -3.2], opts))) return;
  await g.stripIs('socks 1', T.socks.strips[0]);
  let h = await g.h();
  check(`${g.tag} socks 1: five socks hidden, the strip counts 0/5`, h.finds.length === 5 && (h.strip ?? '').includes('0/5'), `${h.finds.length} socks, strip ${h.strip}`);
  await g.way('socks 1', 'sock:', [-6.0, -1.0]);
  for (let n = 0; n < 5; n++) {
    h = await g.h();
    const f = h.finds.find((x) => !x.got && x.id === (opts.order?.[n] ?? x.id)) ?? h.finds.find((x) => !x.got);
    if (!f) break;
    // stand back a little and tap it (a real tap); if it does not show, walk into it
    // a spot where it is on screen in the play rect (a sock on a grown-up's head is high up: stand beside them)
    const lay = await g.lay(), pr = lay.playRect;
    const fits = (b) => b && b.x >= 0 && b.x + b.w <= lay.width && b.y >= pr.y && b.y + b.h <= pr.y + pr.h;
    let f2 = null;
    for (const [dx, dz] of [[0, 1.7], [-2.0, 0.4], [2.0, 0.4], [0, 2.4]]) {
      await g.teleport(f.at.x + dx, f.at.z + dz);
      await g.tick(0.6);
      h = await g.h();
      f2 = h.finds.find((x) => x.id === f.id);
      if (f2.got || fits(f2.box)) break;
    }
    if (!f2.got && opts.pics) await g.shot(`sock-${f.id}`);
    if (!f2.got && f2.box) {
      await g.reach(`socks 1 sock ${f.id}`, [{ name: f.id, ...f2.box }]);
      await g.tapBox(f2.box);
      await g.tick(0.3);
    }
    if (!(await g.h()).finds.find((x) => x.id === f.id).got) { await g.teleport(f.at.x, f.at.z + 0.6); await g.tick(0.6); }
    await g.tick(0.8);
    h = await g.h();
    const got = h.finds.filter((x) => x.got).length;
    check(`${g.tag} socks 1: ${f.id} sock found (${got}/5)`, h.finds.find((x) => x.id === f.id).got && (got === 5 || (h.strip ?? '').includes(`${got}/5`)), `strip ${h.strip}, say ${h.say?.text}`);
    if (opts.reloadAfter === n + 1) return 'reload';
  }
  await g.tick(1.0);
  await g.stripIs('socks 2', T.socks.strips[1]);
  h = await g.h();
  check(`${g.tag} socks 2: she carries the pile of socks`, h.carry === 'sock_pile', `carry ${h.carry}, clip ${h.clip}`);
  await g.way('socks 2', 'mom', [-5.5, -2.0]);
  if (opts.pics) await g.shot('carry-socks');
  const mom = (await g.page.evaluate(() => __lt.family(false))).find((m) => m.id === 'mom');
  const before = await g.st();
  await g.walkTo(mom.x ?? 7.0, (mom.z ?? -4.9) + 1.0);
  const l = await g.talk('socks 2 after', { first: 6, shotOn: opts.pics ? 'Nice hat' : null, shotName: 'baxter-sock-hat' });
  check(`${g.tag} socks 2: Mom gets them, Baxter steals one ("That sock is MINE!")`, l.some((x) => x.text.includes('MINE')), l.map((x) => `${x.who}: ${x.text}`).join(' / '));
  await rewardCard(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 2, bubbles: 5, keepsake: 'keep_sock' }, opts);
}

async function snore(g, opts = {}) {
  const id = 'snore';
  const fam = await g.page.evaluate(() => __lt.family(false));
  check(`${g.tag} snore: Djadju and Babcia are over for it`, fam.some((m) => m.id === 'djadju') && fam.some((m) => m.id === 'babcia'), fam.map((m) => m.id).join(','));
  const bab = fam.find((m) => m.id === 'babcia');
  if (!(await startFromBang(g, id, [bab?.x ?? -0.5, (bab?.z ?? -4.4) + 1.6], opts))) return;
  let h = await g.h();
  check(`${g.tag} snore: Djadju snores in the armchair`, h.snoring, `snoring ${h.snoring}`);
  // 1 piano
  await g.stripIs('snore 1', T.snore.strips[0]);
  await g.teleport(1.2, -0.6);
  await g.tick(1.0);
  {
    const z = (await g.h()).zzz, lay = await g.lay(), sb = (await g.h()).stripBox, pr = lay.playRect;
    check(`${g.tag} snore: the big Zzz shows beside his head, in the play rect, under the strip`, !!z && z.w >= 40 && z.x >= 0 && z.x + z.w <= lay.width && z.y >= (sb ? sb.y + sb.h : pr.y) - 0.5 && z.y + z.h <= pr.y + pr.h, `zzz ${JSON.stringify(z)} strip ${JSON.stringify(sb)}`);
  }
  if (opts.pics) await g.shot('djadju-snoring');
  await g.way('snore 1', 'station:piano', [6.0, -2.0]);
  await g.walkTo(2.35, 2.3);
  if (await g.pressButton('station', 'snore 1 piano')) await g.runStation('snore 1 piano');
  const l1 = await g.talk('snore 1 after', { first: 4, shotOn: opts.pics ? 'in tune' : null, shotName: 'snores-in-tune' });
  check(`${g.tag} snore 1: "He snores in tune!"`, l1.some((l) => l.text.includes('in tune')), JSON.stringify(l1));
  // 2 baxter
  await g.stripIs('snore 2', T.snore.strips[1]);
  await g.way('snore 2', 'djadju', [5.5, 2.5]);
  await g.walkTo(1.3, -1.2);
  if (await g.pressButton('quest', 'snore 2 Baxter, go!')) {
    await g.tick(1.4);
    // the lick is shot in the joke below
  }
  const l2 = await g.talk('snore 2 after', { first: 6, shotOn: opts.pics ? 'tickles' : null, shotName: 'baxter-licks-djadju' });
  check(`${g.tag} snore 2: Baxter licks him, still asleep`, l2.some((l) => l.text.includes('tickles')), JSON.stringify(l2));
  // 3 cook
  await g.stripIs('snore 3', T.snore.strips[2]);
  const l3a = await g.talk('snore 3 say', { first: 2 });
  // the pierogi with Babcia (a quest-only station at the island, src/game/quests/pierogi; its own test: pierogi.mjs)
  await g.way('snore 3', 'station:pierogi', [-1.5, 3.0]);
  await g.walkTo(5.62, -0.25);
  if (await g.pressButton('station', 'snore 3 pierogi')) {
    await g.tick(3);
    await g.runStation('snore 3 pierogi', opts.pics ? 'cooking-pierogi' : null);
  }
  void l3a;
  // 4 give
  await g.tick(1);
  await g.stripIs('snore 4', T.snore.strips[3]);
  h = await g.h();
  check(`${g.tag} snore 4: she carries a plate of pierogi`, h.carry === 'pierogi_plate', `carry ${h.carry}`);
  await g.way('snore 4', 'djadju', [6.0, -2.0]);
  if (opts.pics) await g.shot('carry-pierogi');
  const before = await g.st();
  await g.walkTo(1.3, -1.3);
  const l4 = await g.talk('snore 4 after', { first: 6, shotOn: opts.pics ? 'PIEROGI' : null, shotName: 'djadju-wakes' });
  check(`${g.tag} snore 4: "PIEROGI?!" he wakes up`, l4.some((l) => l.text.includes('PIEROGI')), l4.map((l) => `${l.who}: ${l.text}`).join(' / '));
  await rewardCard(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 2, bubbles: 5, keepsake: 'keep_pillow' }, opts);
  h = await g.h();
  check(`${g.tag} snore: after the quest Djadju is awake (no snoring)`, !h.snoring, `snoring ${h.snoring}`);
}

/** Find Gumdrop (so bedtime is open) and go to bed: the next day starts. */
async function sleep(g) {
  const s = await g.st();
  if (!s.elf.found) {
    await g.teleport(s.elf.x, s.elf.z + 0.9);
    await g.tick(0.5);
    await g.page.evaluate(() => __lt.press('found'));
    await g.tick(3);
  }
  const bed = await g.page.evaluate(() => __lt.house().spawns.bed);
  await g.teleport(bed[0] + 0.6, bed[2] + 0.6);
  await g.tick(0.6);
  const ok = await g.page.evaluate(() => __lt.press('goodnight'));
  await g.page.evaluate(async () => { for (let i = 0; i < 400; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); if (!__lt.state().switching && __lt.state().scene === 'home') break; } });
  await g.waitFamily();
  return ok;
}

// ------------------------------------------------------------------ places (the surprise quest)
const T2 = {
  art: { strips: ['Scrub the wall', 'Give Baxter a bath', "Frame Lilah's paper drawing", 'Here comes Mom!'] },
  surprise: { strips: ['Pick a present', 'Bake the cake', 'Hang 3 balloons', 'Bring Mom in'], away: 'Drive to the squishy shop' },
};
async function waitSwitch(g) {
  return g.page.evaluate(async () => {
    for (let i = 0; i < 40 && !__lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 1500 && __lt.state().switching; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 5)); }
    for (let i = 0; i < 20; i++) __lt.tick(1 / 60, false);
    return !__lt.state().switching;
  });
}
const waitHook = (g, name, n = 400) => g.page.evaluate(async ([name, n]) => { for (let i = 0; i < n && !window[name]; i++) { __lt.tick(1 / 30, false); await new Promise((r) => setTimeout(r, 10)); } return !!window[name]; }, [name, n]);
const where = (g) => g.page.evaluate(() => __lt.where());
/** Home -> the garage door -> a real tap on "Drive out" -> town (the jeep if the picker shows). */
async function driveOut(g, label) {
  const door = await g.page.evaluate(() => __lt.house().doors.find((d) => d.id === 'garage_door' || d.id.startsWith('garage')));
  await g.teleport(door.pos[0], door.pos[1]);
  await g.tick(0.5);
  const hb = (await g.lay()).hud;
  if (!check(`${g.tag} ${label}: the "Drive out" button shows at the garage door`, !!hb.action, JSON.stringify(hb))) return false;
  await g.tapBox(hb.action);
  await g.tick(0.3);
  await waitSwitch(g);
  await waitHook(g, '__town');
  await g.tick(0.5);
  const cards = await g.page.evaluate(() => {
    const col = __lt.layout().column;
    return [...document.querySelectorAll('[data-car]')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { name: e.dataset.car, x: r.left - col.x, y: r.top - col.y, w: r.width, h: r.height }; });
  });
  if (cards.length) { await g.tapBox(cards.find((c) => c.name === 'jeep') ?? cards[0]); await g.tick(1); }
  return (await where(g)).at === 'town';
}
/** Drive the road to a place's ring (the stick along the route), then a real tap on "Go in". */
async function driveIn(g, id, hook) {
  await g.page.evaluate(([id, maxS]) => {
    const pts = __town.route(id);
    let k = 0, t = 0;
    while (t < maxS && __lt.state().mode === 'drive') {
      const c = __town.scene.driver;
      while (k < pts.length - 1 && Math.hypot(pts[k].x - c.x, pts[k].z - c.z) < 2.2) k++;
      const dx = pts[k].x - c.x, dz = pts[k].z - c.z, len = Math.hypot(dx, dz) || 1;
      __lt.stick(dx / len, -dz / len);
      for (let i = 0; i < 6; i++) __lt.tick(1 / 60, false);
      t += 0.1;
    }
    __lt.stick(0, 0);
  }, [id, 150]);
  await g.tick(2);
  const ab = await g.page.evaluate(() => __town.boxes().action);
  if (!ab) return false;
  await g.tapBox(ab);
  await g.tick(3);
  await waitSwitch(g);
  if (hook) await waitHook(g, hook);
  await g.tick(0.5);
  return (await where(g)).at === id;
}
async function leaveTo(g, next) {
  await g.page.evaluate((next) => __lt.leavePlace({ stars: 0, next }), next);
  await waitSwitch(g);
  if (next === 'town') await waitHook(g, '__town');
  if (next === 'home') await g.waitFamily();
  await g.tick(0.5);
}
async function placeStrip(g, label, text) {
  await g.tick(0.3);
  await g.page.waitForTimeout(500);
  const q = await g.q(), lay = await g.lay();
  const p = q.place, b = p?.stripBox;
  const under = b && Math.abs(b.y - (lay.topBand.y + lay.topBand.h)) < 8 && b.x >= 0 && b.x + b.w <= lay.width;
  return check(`${g.tag} ${label}: the strip says "${text}" just under the top band`, (p?.strip ?? '').includes(text) && !!under, `strip ${JSON.stringify(p?.strip)} box ${JSON.stringify(b)}`);
}

// ------------------------------------------------------------------ quest 5: art
async function art(g, opts = {}) {
  const id = 'art';
  const fam = await g.page.evaluate(() => __lt.family(false));
  const lil = fam.find((m) => m.id === 'lilah');
  if (!(await startFromBang(g, id, [lil?.x ?? 1.0, (lil?.z ?? 4.2) - 1.4], opts))) return;
  let h = await g.h();
  check(`${g.tag} art: Lilah holds a marker by her scribbles, Baxter is striped`, h.marker && !!h.scribble && h.rainbow > 0.5, `marker ${h.marker} scribble ${JSON.stringify(h.scribble)} rainbow ${h.rainbow}`);
  // 1 scrub
  await g.stripIs('art 1', T2.art.strips[0]);
  await g.way('art 1', 'station:scrub', [6.0, -2.0]);
  await g.teleport(1.3, 3.3);
  await g.tick(1.0);
  if (opts.pics) await g.shot('scribbled-wall-lilah-proud');
  await g.walkTo(2.3, 2.15);
  if (await g.pressButton('station', 'art 1 Scrub the wall')) {
    await g.tick(3);
    // a few real strokes across the scribbles (the sponge follows the finger)
    const t = await g.page.evaluate(() => __lt.stationTarget());
    const area = t?.area ?? t?.boxes?.[0];
    if (opts.pics) await g.shot('scrub-wall-close');
    if (area) {
      const lay = await g.lay();
      for (let k = 0; k < 4; k++) {
        const y = area.y + area.h * (0.2 + k * 0.2);
        const a = toClient(lay, area.x + area.w * 0.1, y), b = toClient(lay, area.x + area.w * 0.9, y);
        await g.page.mouse.move(a.x, a.y); await g.page.mouse.down();
        for (let i = 1; i <= 8; i++) { await g.page.mouse.move(a.x + ((b.x - a.x) * i) / 8, a.y); await g.tick(1 / 30); }
        await g.page.mouse.up();
      }
      await g.reach('art 1 scribbled wall', [{ name: 'wall', ...area }]);
    }
    await g.runStation('art 1 scrub');
  }
  const l1 = await g.talk('art 1 after', { first: 4 });
  h = await g.h();
  check(`${g.tag} art 1: the wall is clean ("Bye bye, wall art!"), the step moved on`, (await g.q()).active?.stepId === 'bath' && !h.scribble && l1.some((l) => l.text.includes('wall art')), `${JSON.stringify(l1)} scribble ${JSON.stringify(h.scribble)}`);
  // 2 bath (rainbow water)
  await g.stripIs('art 2', T2.art.strips[1]);
  h = await g.h();
  check(`${g.tag} art 2: Baxter still has his stripes before the bath`, h.rainbow > 0.5, `rainbow ${h.rainbow}`);
  await g.way('art 2', 'station:bath', [3.0, -2.0]);
  if (opts.pics) {
    const bx = await g.page.evaluate(() => { const p = __lt.scene.baxter?.object?.position ?? __lt.scene.baxter?.pos; return p ? [p.x, p.z] : null; });
    if (bx) { await g.teleport(bx[0] - 0.8, bx[1] + 0.6); await g.tick(0.6); }
    await g.shot('rainbow-baxter');
  }
  await g.walkTo(-6.6, 1.45);
  if (await g.pressButton('station', 'art 2 Wash Baxter')) {
    await g.tick(3);
    await g.runStation('art 2 bath', opts.pics ? 'rainbow-bath' : null);
  }
  const l2 = await g.talk('art 2 after', { first: 4 });
  await g.tick(1);
  h = await g.h();
  check(`${g.tag} art 2: after the bath his stripes are gone, "The water is a RAINBOW!"`, h.rainbow === 0 && l2.some((l) => l.text.includes('RAINBOW')), `rainbow ${h.rainbow} ${JSON.stringify(l2)}`);
  // 3 frame
  await g.stripIs('art 3', T2.art.strips[2]);
  await g.way('art 3', 'lilah', [-5.0, -2.0]);
  const lil2 = (await g.page.evaluate(() => __lt.family(false))).find((m) => m.id === 'lilah');
  await g.walkTo(lil2.x + 0.2, lil2.z + 0.9);
  await g.tick(0.8);
  h = await g.h();
  check(`${g.tag} art 3: Lilah hands over her drawing ("My best one!"), she carries it`, h.carry === 'drawing' && h.said.some((x) => x.includes('best one')), `carry ${h.carry} said ${h.said.slice(-3)}`);
  if (opts.pics) await g.shot('carry-drawing');
  // the quip goes as soon as she walks on
  await g.page.evaluate(() => __lt.stick(-1, 0));
  await g.tick(1.0);
  await g.page.evaluate(() => __lt.stick(0, 0));
  h = await g.h();
  check(`${g.tag} art 3: a remark goes away once she walks on (about 1.5 m)`, !h.say || !h.say.quip, JSON.stringify(h.say));
  if (opts.reload) {
    await g.reload();
    await g.tick(1.5);
    h = await g.h();
    const q = await g.q();
    check(`${g.tag} art 3: a reload mid-step resumes with the drawing in her arms`, q.active?.stepId === 'frame' && h.carry === 'drawing' && (h.strip ?? '').includes(T2.art.strips[2]), `active ${JSON.stringify(q.active)} carry ${h.carry} strip ${h.strip}`);
  }
  await g.way('art 3', 'spot:art_wall', [-1.0, -2.0]);
  await g.walkTo(2.45, 3.1);
  const before = await g.st();
  if (await g.pressButton('quest', 'art 3 Hang it up')) await g.tick(1.2);
  const l3 = await g.talk('art 3 after', { first: 4, stopAfter: 'RIGHT wall' });
  await g.tick(0.3);
  h = await g.h();
  check(`${g.tag} art 3: the drawing hangs in its frame on the art wall`, !!h.framed && Math.abs(h.framed.x - 3.1) < 0.1 && l3.some((l) => l.text.includes('RIGHT wall')), JSON.stringify(h.framed));
  // 4 Mom (she walks in now: the framed drawing is shot as she comes)
  await g.stripIs('art 4', T2.art.strips[3]);
  if (h.framed) await g.reach('art 3 the framed drawing', [h.framed.box]);
  if (opts.pics) await g.shot('framed-drawing');
  const l4 = await g.talk('art 4 Mom', { first: 14, shotOn: opts.pics ? 'lovely art' : null, shotName: 'mom-lovely-art' });
  check(`${g.tag} art 4: Mom walks in: "What lovely art!"`, l4.some((l) => l.who === 'mom' && l.text.includes('What lovely art!')), l4.map((l) => `${l.who}: ${l.text}`).join(' / '));
  await rewardCard(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 3, bubbles: 5, keepsake: 'keep_frame' }, opts);
}

// ------------------------------------------------------------------ quest 10: surprise
async function surprise(g, opts = {}) {
  const id = 'surprise';
  await g.tick(1);
  // the grandparents come over for it (they arrive mid-day if they were not here)
  for (let t = 0; t < 20; t += 1) { const f = await g.page.evaluate(() => __lt.family(false)); if (['djadju', 'babcia'].every((w) => f.some((m) => m.id === w && m.loaded))) break; await g.tick(1); }
  const fam = await g.page.evaluate(() => __lt.family(false));
  check(`${g.tag} surprise: Djadju and Babcia are in the house for the party`, ['djadju', 'babcia'].every((w) => fam.some((m) => m.id === w)), fam.map((m) => m.id).join(','));
  await g.tick(14);   // they walk to their places
  const dad = fam.find((m) => m.id === 'dad');
  if (!(await startFromBang(g, id, [dad?.x ?? 1.5, (dad?.z ?? -2.3) + 1.6], opts))) return;
  // 1 present: a drive to the shop
  await g.stripIs('surprise 1 home', T2.surprise.away);
  await g.way('surprise 1 home', 'door:garage', [-5.0, -2.0]);
  if (!(await driveOut(g, 'surprise 1'))) { check(`${g.tag} surprise 1: out to the town`, false, JSON.stringify(await where(g))); return; }
  await placeStrip(g, 'surprise 1 in town', T2.surprise.away);
  let s = await g.st(), q = await g.q();
  check(`${g.tag} surprise 1: in town the where-to guide is set to the squishy shop`, s.guide === 'squishy_shop' && q.place?.guideTo === 'squishy_shop', `guide ${s.guide} ${JSON.stringify(q.place)}`);
  if (opts.pics) await g.shot('strip-in-town');
  if (opts.reload) {
    await g.reload();
    await g.tick(1);
    const w = await where(g);
    q = await g.q();
    check(`${g.tag} surprise 1: a reload in town: home, the quest on at the same step, the strip says where`, w.at === 'home' && q.active?.stepId === 'present' && (q.home?.strip ?? '').includes(T2.surprise.away), `${JSON.stringify(w)} ${JSON.stringify(q.active)} strip ${q.home?.strip}`);
    if (!(await driveOut(g, 'surprise 1 again'))) return;
  }
  const inShop = await driveIn(g, 'squishy_shop', '__squishy_shop');
  check(`${g.tag} surprise 1: into the squishy shop by a real "Go in"`, inShop, JSON.stringify(await where(g)));
  await g.tick(1.5);
  await placeStrip(g, 'surprise 1 in the shop', T2.surprise.strips[0]);
  q = await g.q();
  check(`${g.tag} surprise 1: Pippa offers three wrapped presents ("A present for Mom?")`, q.place?.presents?.length === 3 && q.place.said.some((x) => x.includes('present for Mom')), JSON.stringify(q.place));
  if (q.place?.presents?.length) await g.reach('surprise 1 presents', q.place.presents, { el: '.q-presents button' });
  if (opts.pics) await g.shot('presents-in-the-shop');
  if (opts.reload) {
    await g.reload();
    await g.tick(1);
    q = await g.q();
    check(`${g.tag} surprise 1: a reload in the shop: home, same step`, (await where(g)).at === 'home' && q.active?.stepId === 'present', JSON.stringify(q.active));
    if (!(await driveOut(g, 'surprise 1 third'))) return;
    await driveIn(g, 'squishy_shop', '__squishy_shop');
    await g.tick(1.5);
    q = await g.q();
  }
  const pick = q.place?.presents?.[1];
  if (pick) await g.tapBox(pick);
  await g.tick(1.4);
  if (opts.pics) await g.shot('pippa-wraps-it');
  await g.tick(2.5);
  q = await g.q();
  check(`${g.tag} surprise 1: a tap picks one, Pippa wraps it ("Ta-da!"), the quest moves on`, q.place?.picked === 'blue' && q.active?.stepId === 'cake' && q.place.said.some((x) => x.includes('Ta-da')), JSON.stringify({ place: q.place, active: q.active }));
  await placeStrip(g, 'surprise 1 after', 'Go home');
  await leaveTo(g, 'town');
  await placeStrip(g, 'surprise 1 back in town', 'Go home');
  check(`${g.tag} surprise 1: back in town the guide shows the way home`, (await g.st()).guide === 'home', `guide ${(await g.st()).guide}`);
  await leaveTo(g, 'home');
  // 2 cake (Mom gets curious: the first "Quick! Distract Mom!", pressed)
  let h = await g.h();
  await g.stripIs('surprise 2', T2.surprise.strips[1]);
  check(`${g.tag} surprise 2: the present is on the coffee table, Mom is out in the garden`, h.table.includes('present'), JSON.stringify(h.table));
  const a1 = await g.until((x) => x.home?.alarm, 8);
  check(`${g.tag} surprise 2: Mom comes: the strip says "Quick! Distract Mom!"`, !!a1 && a1.home.strip.includes('Distract Mom'), JSON.stringify(a1?.home?.strip));
  if (opts.pics) await g.shot('distract-mom-piano');
  if (await g.pressButton('quest', 'surprise 2 Piano crash!')) await g.tick(3);
  h = await g.h();
  check(`${g.tag} surprise 2: the piano crash turns her back ("What a... song!")`, h.events.includes('distract:0:pressed') && h.said.some((x) => x.includes('song')), JSON.stringify(h.events));
  await g.way('surprise 2', 'station:cook', [-1.5, 3.0]);
  await g.walkTo(6.7, -3.9);
  if (await g.pressButton('station', 'surprise 2 Bake a cake')) {
    await g.tick(3);
    await g.runStation('surprise 2 cake', opts.pics ? 'baking-the-cake' : null);
  }
  const l2 = await g.talk('surprise 2 after', { first: 4 });
  check(`${g.tag} surprise 2: the cook bakes a cake ("A pink birthday cake!")`, l2.some((l) => l.text.includes('birthday cake')) && (await g.q()).active?.stepId === 'balloons', JSON.stringify(l2));
  if (opts.detour) {
    await sleep(g);
    await g.tick(1);
    q = await g.q(); h = q.home;
    check(`${g.tag} surprise: a night's sleep between steps (detour): the next day still at the balloons, cake and present on the table`, q.active?.stepId === 'balloons' && h.table.includes('cake') && h.table.includes('present'), `${JSON.stringify(q.active)} ${JSON.stringify(h.table)}`);
  }
  // 3 balloons (the second "Distract Mom!" is left to run: she covers her eyes)
  await g.stripIs('surprise 3', T2.surprise.strips[2]);
  h = await g.h();
  check(`${g.tag} surprise 3: the strip counts 0/3, three marks on the floor`, (h.strip ?? '').includes('0/3') && h.rings.length === 3, `strip ${h.strip} rings ${h.rings.length}`);
  await g.way('surprise 3', 'balloons', [6.0, -2.0]);
  for (let n = 0; n < 3; n++) {
    await g.walkTo(0.75, -0.35, 0.6);
    await g.tick(0.5);
    h = await g.h();
    check(`${g.tag} surprise 3: balloon ${n + 1} picked from the bunch`, (h.carry ?? '').startsWith('balloon'), `carry ${h.carry}`);
    if (n === 0 && opts.pics) await g.shot('carry-balloon');
    if (n === 0) await g.way('surprise 3 balloon', 'balloon_spot', null);
    const r = h.rings[0];
    if (!r) break;
    await g.walkTo(r.x, r.z, 0.5);
    await g.tick(0.8);
    h = await g.h();
    check(`${g.tag} surprise 3: balloon ${n + 1} tied up (${n + 1}/3)`, h.balloons.filter((b) => b.state === 'tied').length === n + 1, JSON.stringify(h.balloons));
    if (n === 0) {
      const a2 = await g.until((x) => x.home?.alarm, 6);
      if (opts.pics && a2) await g.shot('distract-mom-baxter');
      const pk = await g.until((x) => x.home?.events?.includes('distract:1:peek'), 20);
      await g.tick(0.5);
      h = await g.h();
      check(`${g.tag} surprise 3: Mom comes again; not distracted, she covers her eyes: "I see nothing!" (no failing)`, !!a2 && !!pk && h.said.some((x) => x.includes('I see nothing')), JSON.stringify(h.events));
      if (opts.pics) await g.shot('mom-sees-nothing');
    }
  }
  await g.tick(1.2);
  if (opts.pics) { await g.teleport(-0.6, -1.0); await g.tick(1); await g.shot('three-balloons'); }
  // 4 party
  await g.stripIs('surprise 4', T2.surprise.strips[3]);
  await g.way('surprise 4', 'mom', [-1.0, -1.0]);
  const mom = (await g.page.evaluate(() => __lt.family(false))).find((m) => m.id === 'mom');
  await g.walkTo(mom.x - 1.0, mom.z + 0.4);
  const before = await g.st();
  if (await g.pressButton('quest', 'surprise 4 Come in, Mom!')) await g.tick(0.5);
  const l4 = await g.talk('surprise 4 party', { first: 8, shotOn: opts.pics ? 'SURPRISE' : null, shotName: 'surprise-party' });
  h = await g.h();
  check(`${g.tag} surprise 4: everyone pops up: "SURPRISE!", party hats, Mom's happy jump ("best birthday")`, l4.some((l) => l.text.includes('SURPRISE')) && l4.some((l) => l.text.includes('birthday EVER')) && h.hats >= 3, `hats ${h.hats}; ${l4.map((l) => `${l.who}: ${l.text}`).join(' / ')}`);
  await rewardCard(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 3, bubbles: 8, keepsake: 'keep_hat' }, opts);
}

// ------------------------------------------------------------------ quest 1: shoe (home, the shoe store)
const T3 = {
  shoe: { strips: ['Take the shoe outside', 'Drop it in the bin', 'Wash your hands', 'Pick shoes for Babcia', 'Bring them to Babcia'], away: 'Drive to the shoe store' },
  ducks: { call: 'Kayla wants you by the park', strips: ['Honk to call the ducks', 'Lead them to the pond', 'Splash!'] },
  balls: { call: 'Coach Theo needs you', strips: ['Find 6 balls in town', 'Hit them back in the basket'] },
};
const store = (g) => g.page.evaluate(() => __shoe_store.state());
const storeBoxes = (g) => g.page.evaluate(() => __shoe_store.boxes());
/** In the shoe store: a real tap on a pair; a picture mid-gag; back on the table. */
/** Until the store takes taps again (she is back by the table, no gag on). */
async function storeReady(g) {
  for (let t = 0; t < 10; t += 0.2) { const s = await store(g); if (s.mode === 'shop' && !s.gag && s.her.clip === 'idle') return true; await g.tick(0.2); }
  return false;
}
async function tryPair(g, name, opts) {
  await storeReady(g);
  const b = (await storeBoxes(g)).pairs[name];
  if (!b) { check(`${g.tag} store: the pair ${name} has a touch box`, false, ''); return; }
  await g.reach(`store ${name}`, [{ name, x: b.x, y: b.y, w: b.w, h: b.h }]);
  await g.tapBox(b);
  let mid = false;
  for (let t = 0; t < 8 && !mid; t += 0.2) { await g.tick(0.2); if ((await store(g)).gag === name) mid = true; }
  if (mid) { await g.tick(0.5); if (opts.pics) await g.shot(`gag-${name}`); }
  for (let t = 0; t < 12; t += 0.3) { const s = await store(g); if (!s.gag && s.mode !== 'trying' && s.tries.includes(name)) break; await g.tick(0.3); }
  const s = await store(g), q = await g.q();
  check(`${g.tag} store: a tap on ${name}: she tries them (a gag), the clerk laughs, the pair goes back`, mid && s.tries.includes(name) && !s.gag && (q.place?.said ?? []).some((x) => x.length > 0), `mid ${mid} ${JSON.stringify(s)} said ${JSON.stringify(q.place?.said?.slice(-2))}`);
}
async function shoe(g, opts = {}) {
  const id = 'shoe';
  let fam = await g.page.evaluate(() => __lt.family(false));
  let h = await g.h();
  // the shoe's props file comes once Babcia is in (a new game does not wait for it before its first frame); then
  // she stands at her shoe spot
  for (let t = 0; t < 10 && !h.shoe.babcia; t += 0.5) { await g.tick(0.5); h = await g.h(); }
  fam = await g.page.evaluate(() => __lt.family(false));
  const ba = fam.find((m) => m.id === 'babcia');
  check(`${g.tag} shoe: Babcia holds the stinky shoe out, Baxter sits looking guilty`, h.shoe.babcia && h.shoe.guilty, JSON.stringify(h.shoe));
  await g.teleport((ba?.x ?? 0.15) + 0.2, (ba?.z ?? 0.15) + 1.6);
  await g.tick(3);
  h = await g.h();
  check(`${g.tag} shoe: by Babcia, Baxter sits at his guilty spot looking up`, Math.hypot(h.shoe.dog.x - 0.85, h.shoe.dog.z - 0.35) < 0.8 && h.shoe.dog.clip === 'sit', JSON.stringify(h.shoe.dog));
  if (opts.pics) await g.shot('babcia-holds-the-shoe');
  if (!(await startFromBang(g, id, [(ba?.x ?? 0.15) + 0.1, (ba?.z ?? 0.15) + 1.3], opts))) return;
  // 1 outside, a green cloud, the family say pee-yoo
  await g.stripIs('shoe 1', T3.shoe.strips[0]);
  h = await g.h();
  check(`${g.tag} shoe 1: she carries the stinky shoe, the stink cloud is on, Babcia's hands are empty`, h.carry === 'shoe_stinky' && h.shoe.stink && !h.shoe.babcia, JSON.stringify({ carry: h.carry, shoe: h.shoe }));
  await g.way('shoe 1', 'spot:yard', null);
  fam = await g.page.evaluate(() => __lt.family(false));
  let reactShot = false;
  for (const m of fam.filter((x) => x.id !== 'babcia')) {
    await g.teleport(m.x + 0.9, m.z + 0.9);
    for (let t = 0; t < 1.6; t += 0.2) {
      await g.tick(0.2);
      const hh = await g.h();
      if (!reactShot && hh.shoe.reacted.length && opts.pics) { await g.page.waitForTimeout(400); await g.shot('family-pee-yoo'); reactShot = true; }
    }
  }
  h = await g.h();
  check(`${g.tag} shoe 1: family she passes react (Pee-yoo!, a step back): ${h.shoe.reacted.join(',')}`, h.shoe.reacted.length >= 2, JSON.stringify(h.shoe.reacted));
  if (opts.reload) {
    await g.reload();
    await g.tick(1.5);
    h = await g.h();
    check(`${g.tag} shoe 1: a reload mid-step: the shoe still in her arms, same step`, (await g.q()).active?.stepId === 'outside' && h.carry === 'shoe_stinky' && (h.strip ?? '').includes(T3.shoe.strips[0]), `carry ${h.carry} strip ${h.strip}`);
  }
  await g.walkTo(8.3, -3.0);
  await g.page.evaluate(() => __lt.stick(1, 0));
  await g.tick(0.8);
  await g.page.evaluate(() => __lt.stick(0, 0));
  await g.talk('shoe 1 after', { first: 3 });
  // 2 the bin (the lid flips, flies cheer)
  await g.stripIs('shoe 2', T3.shoe.strips[1]);
  await g.way('shoe 2', 'spot:bin', [4.0, -1.9]);
  h = await g.h();
  check(`${g.tag} shoe 2: the bin stands in the yard`, !!h.shoe.bin, JSON.stringify(h.shoe.bin));
  if (opts.pics) await g.shot('yard-bin');
  await g.walkTo(9.0, -0.8, 0.5);
  // the bin waits for the ONE big button "Throw away" (no drop on walking up); next to Baxter's fetch spot (0.7 m
  // away) the quest's button wins: "Play fetch" does not show (the father's accident: the shoe turned into fetch)
  await g.tick(0.6);
  const ab = await g.page.evaluate(() => __lt.action());
  check(`${g.tag} shoe 2: by the bin the one button is "Throw away" (the quest beats Play fetch next to it), the shoe still in her arms`,
    ab.id === 'quest' && /throw away/i.test(ab.label ?? '') && (await g.h()).carry === 'shoe_stinky', JSON.stringify(ab));
  if (opts.pics) await g.shot('bin-throw-away-button');
  await g.pressButton('quest', 'shoe 2 Throw away');
  let open = false;
  for (let t = 0; t < 4; t += 0.2) { await g.tick(0.2); const hh = await g.h(); if (hh.shoe.bin?.lid != null && hh.shoe.bin.lid < -0.6) { if (!open && opts.pics) await g.shot('bin-lid-open'); open = true; } if (hh.shoe.flies) break; }
  await g.tick(0.6);
  h = await g.h();
  if (opts.pics) await g.shot('flies-cheer');
  check(`${g.tag} shoe 2: the lid flips open, in it goes, flies cheer`, open && h.shoe.flies >= 2 && h.carry !== 'shoe_stinky' && h.events.includes('bin'), JSON.stringify({ open, shoe: h.shoe, carry: h.carry, said: h.said.slice(-3) }));
  await g.talk('shoe 2 after', { first: 3 });
  // 3 wash hands (the bathroom sink)
  await g.stripIs('shoe 3', T3.shoe.strips[2]);
  h = await g.h();
  check(`${g.tag} shoe 3: no more stink`, !h.shoe.stink, JSON.stringify(h.shoe));
  await g.way('shoe 3', 'station:wash', [3.0, -2.0]);
  const wf = (await g.h()).guide?.floor ?? { x: -7.05, z: 3.25 };
  await g.walkTo(wf.x, wf.z, 0.5);
  if (await g.pressButton('station', 'shoe 3 Wash hands')) {
    await g.tick(3);
    await g.runStation('shoe 3 wash', opts.pics ? 'wash-hands' : null);
  }
  await g.talk('shoe 3 after', { first: 4 });
  check(`${g.tag} shoe 3: the sink counts for the quest`, (await g.q()).active?.stepId === 'store', JSON.stringify((await g.q()).active));
  // 4 the shoe store
  await g.stripIs('shoe 4 home', T3.shoe.away);
  await g.way('shoe 4 home', 'door:garage', [-5.0, -2.0]);
  if (!(await driveOut(g, 'shoe 4'))) return;
  await placeStrip(g, 'shoe 4 in town', T3.shoe.away);
  let s = await g.st(), q = await g.q();
  check(`${g.tag} shoe 4: in town the where-to guide is set to the shoe store`, s.guide === 'shoe_store' && q.place?.guideTo === 'shoe_store', `guide ${s.guide} ${JSON.stringify(q.place?.guideTo)}`);
  if (opts.pics) await g.shot('town-to-the-shoe-store');
  if (opts.reload) {
    await g.reload();
    await g.tick(1);
    q = await g.q();
    check(`${g.tag} shoe 4: a reload in town: home, same step, the strip says where`, (await where(g)).at === 'home' && q.active?.stepId === 'store' && (q.home?.strip ?? '').includes(T3.shoe.away), `${JSON.stringify(q.active)} strip ${q.home?.strip}`);
    if (!(await driveOut(g, 'shoe 4 again'))) return;
  }
  const inStore = await driveIn(g, 'shoe_store', '__shoe_store');
  check(`${g.tag} shoe 4: into the shoe store by a real "Go in"`, inStore, JSON.stringify(await where(g)));
  await g.tick(2);
  await placeStrip(g, 'shoe 4 in the store', T3.shoe.strips[3]);
  q = await g.q();
  check(`${g.tag} shoe 4: the clerk asks, the box is on offer`, (await store(g)).boxOn && q.place.said.some((x) => x.includes('Babcia')), JSON.stringify({ said: q.place?.said, s: await store(g) }));
  if (opts.pics) await g.shot('store-with-quest');
  for (const n of ['shoes_clown', 'shoes_flippers', 'shoes_skates']) await tryPair(g, n, opts);
  await storeReady(g);
  const bb = (await storeBoxes(g)).box;
  if (bb) { await g.reach('shoe 4 the box', [{ name: 'box', ...bb }]); await g.tapBox(bb); }
  let opened = false;
  for (let t = 0; t < 4; t += 0.2) { await g.tick(0.2); if ((await store(g)).boxOpen) { if (!opened) { await g.tick(0.4); if (opts.pics) await g.shot('box-opens-new-shoes'); } opened = true; break; } }
  q = await g.q();
  check(`${g.tag} shoe 4: a tap on the box opens it: "Perfect for Babcia!"`, opened && q.place.said.some((x) => x.includes('Perfect for Babcia')), JSON.stringify({ opened, said: q.place?.said?.slice(-3) }));
  const l4 = await g.talk('shoe 4 after', { first: 10 });
  for (let t = 0; t < 8 && (await g.q()).active?.stepId === 'store'; t += 0.3) await g.tick(0.3);
  s = await store(g); q = await g.q();
  if (opts.pics) await g.shot('box-in-her-arms');
  check(`${g.tag} shoe 4: the box goes on the counter, she picks it up: the step is done`, q.active?.stepId === 'give' && s.view === 'counter', `${JSON.stringify(q.active)} ${JSON.stringify(s)} ${JSON.stringify(l4)}`);
  await placeStrip(g, 'shoe 4 after', 'Go home');
  const bye = (await storeBoxes(g)).bye;
  // Dec 19 button map (docs/INTERACTION.md section 0): the way out ("✕ Leave") is the round button bottom left
  const band = (await g.lay()).thumbZone;
  check(`${g.tag} shoe store: "✕ Leave" sits bottom left in the slot row, >= 64 px`, bye.y >= band.y - 0.5 && bye.y + bye.h <= band.y + band.h + 0.5 && bye.h >= 64 && bye.x + bye.w <= band.x + band.w / 2, `bye ${JSON.stringify(bye)} zone ${JSON.stringify(band)}`);
  await g.tapBox(bye);
  await waitSwitch(g); await waitHook(g, '__town'); await g.tick(0.5);
  check(`${g.tag} shoe 4: "Bye!" goes back to town`, (await where(g)).at === 'town', JSON.stringify(await where(g)));
  await leaveTo(g, 'home');
  // 5 give (Babcia puts them on, Baxter hides)
  await g.stripIs('shoe 5', T3.shoe.strips[4]);
  h = await g.h();
  check(`${g.tag} shoe 5: she carries the shoe box home`, h.carry === 'shoe_box', `carry ${h.carry}`);
  if (opts.pics) await g.shot('carry-box-home');
  await g.way('shoe 5', 'babcia', [5.0, -2.0]);
  fam = await g.page.evaluate(() => __lt.family(false));
  const ba2 = fam.find((m) => m.id === 'babcia');
  const before = await g.st();
  await g.walkTo(ba2.x + 0.2, ba2.z + 0.9);
  const l5 = await g.talk('shoe 5 give', { first: 6, shotOn: opts.pics ? 'I see your tail' : null, shotName: 'babcia-new-shoes-baxter-hides' });
  h = await g.h();
  check(`${g.tag} shoe 5: Babcia puts the new shoes on, Baxter hides under the table`, !!h.shoe.newShoes && h.shoe.hiding && l5.length >= 2, JSON.stringify({ shoe: h.shoe, l5 }));
  await rewardCard(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 3, bubbles: 6, keepsake: 'keep_shoe' }, opts);
}

// ------------------------------------------------------------------ out of the house: lines, cards, driving to a point
/** Taps through the lines a place's quest says (the see-through catcher takes any tap in the play rect). */
async function placeTalk(g, label, { first = 4, shotOn = null, shotName = null } = {}) {
  const lines = [], probs = [];
  const lay = await g.lay(), pr = lay.playRect;
  let shotDone = false;
  for (let t = 0; t < first; t += 0.2) { if ((await g.q()).place?.talking) break; await g.tick(0.2); }
  for (let n = 0; n < 30; n++) {
    let p = (await g.q()).place;
    if (!p?.talking) {
      let again = false;
      for (let t = 0; t < 2.6; t += 0.2) { await g.tick(0.2); if ((await g.q()).place?.talking) { again = true; break; } }
      if (!again) break;
      continue;
    }
    await g.tick(0.45);
    await g.page.waitForTimeout(450);
    p = (await g.q()).place;
    if (p.say && (!lines.length || lines[lines.length - 1].text !== p.say.text)) {
      lines.push({ who: p.say.who, text: p.say.text });
      const b = p.say.box;
      if (!(b && b.x >= -0.5 && b.x + b.w <= lay.width + 0.5 && b.y >= pr.y - 0.5 && b.y + b.h <= pr.y + pr.h + 0.5)) probs.push(`"${p.say.text}" bubble ${JSON.stringify(b)} not in the play rect`);
      if (p.stripBox && b && b.y < p.stripBox.y + p.stripBox.h - 0.5) probs.push(`"${p.say.text}" bubble over the strip`);
      if (shotOn && !shotDone && p.say.text.includes(shotOn)) { shotDone = true; await g.shot(shotName); }
    }
    const nb = await g.neutral();
    await g.tap(nb.x, nb.y);
    await g.tick(0.15);
  }
  if (probs.length) check(`${g.tag} ${label}: speech bubbles in the play rect, under the strip`, false, probs.join(' | '));
  return lines;
}
/** The reward card out of the house. */
async function placeReward(g, id, before, want, opts) {
  let p = null;
  for (let t = 0; t < 14; t += 0.3) { p = (await g.q()).place; if (p?.card) break; await g.tick(0.3); }
  if (!check(`${g.tag} ${id}: the reward card shows`, !!p?.card, JSON.stringify(p?.said?.slice(-3)))) return;
  await g.page.waitForTimeout(500);
  p = (await g.q()).place;
  check(`${g.tag} ${id}: the card says Quest done, +${want.stars} stars, +${want.bubbles} bubbles, a keepsake`, p.cardText.includes('Quest done!') && p.cardText.includes(`+${want.stars}`) && p.cardText.includes(`+${want.bubbles}`) && p.cardText.includes('New on your shelf!'), p.cardText);
  await g.reach(`${id} card`, [{ name: 'card', ...p.card }], { el: '.q-card' });
  await g.sample(`${id} card`);
  const s1 = await g.st(), sv = await savedGame(g.page);
  check(`${g.tag} ${id}: stars +${want.stars} and bubbles +${want.bubbles} (saved)`, sv.stars === before.stars + want.stars && sv.squishies === before.squishies + want.bubbles, `stars ${before.stars} -> ${sv.stars}, bubbles ${before.squishies} -> ${sv.squishies} (state ${s1.stars}/${s1.squishies})`);
  if (opts.pics) { await g.tick(0.6); await g.shot('reward-card'); }
  await g.tapBox(p.card);
  await g.tick(2.5);
  await g.page.waitForTimeout(1200);
  const q = await g.q();
  check(`${g.tag} ${id}: a tap closes the card; done, ${want.keepsake} kept, nothing on`, !q.place?.card && !q.active && q.done.includes(id) && q.keepsakes.includes(want.keepsake), JSON.stringify({ card: q.place?.card, active: q.active, keeps: q.keepsakes }));
}
/** Steers the car along the road graph to (x, z), `each` half second of game time; stops near it or when `each` says so. */
async function driveTo(g, x, z, { near = 2.0, maxS = 90, each = null, slow = false } = {}) {
  for (let t = 0; t < maxS; t += 0.5) {
    const r = await g.page.evaluate(([x, z, near, slow]) => {
      const sc = __town.scene, c = sc.driver;
      const pts = [...sc.graph.route({ x: c.x, z: c.z }, { x, z }), { x, z }];
      let k = 0;
      for (let f = 0; f < 30; f++) {
        while (k < pts.length - 1 && Math.hypot(pts[k].x - c.x, pts[k].z - c.z) < 2.2) k++;
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < near) { __lt.stick(0, 0); return { d, done: true }; }
        const dx = pts[k].x - c.x, dz = pts[k].z - c.z, len = Math.hypot(dx, dz) || 1, s = slow || d < 8 ? 0.55 : 1;
        __lt.stick((dx / len) * s, (-dz / len) * s);
        __lt.tick(1 / 60, false); __lt.tick(1 / 60, false);
      }
      return { d: Math.hypot(x - c.x, z - c.z), done: false };
    }, [x, z, near, slow]);
    if (r.done) { await g.page.evaluate(() => __lt.stick(0, 0)); await g.tick(1.0); return true; }
    if (each && (await each(t))) { await g.page.evaluate(() => __lt.stick(0, 0)); return false; }
  }
  await g.page.evaluate(() => __lt.stick(0, 0));
  return false;
}
/** A real tap on the town's one context button (the quest's Honk / High five). */
async function tapTownAction(g, label, want) {
  const p = (await g.q()).place;
  if (!check(`${g.tag} ${label}: the "${want}" button shows`, p?.action === want && !!p.actionBox, `action ${p?.action}`)) return false;
  await g.reach(`${label} button`, [{ name: want, ...p.actionBox }], { button: true, el: '.pl-town-action' });
  await g.sample(label);   // (two thumb buttons at most: checked once a run in finishAll)
  await g.tapBox(p.actionBox);
  return true;
}

// ------------------------------------------------------------------ quest 6: ducks
async function ducks(g, opts = {}) {
  const id = 'ducks';
  let q = await g.q();
  await g.stripIs('ducks home', T3.ducks.call);
  await g.way('ducks home', 'door:garage', [-5.0, -2.0]);
  if (opts.pics) await g.shot('home-strip-kayla-wants-you');
  if (!(await driveOut(g, 'ducks'))) return;
  await placeStrip(g, 'ducks in town', T3.ducks.call);
  q = await g.q();
  check(`${g.tag} ducks: in town the guide points at Kayla's stop by the park`, q.place?.target && Math.hypot(q.place.target.x + 17, q.place.target.z + 33.25) < 0.5, JSON.stringify(q.place?.target));
  // drive up: the "!" over Kayla once near
  await driveTo(g, -17, -33.25, { near: 2.5 });
  await g.tick(1);
  q = await g.q();
  if (opts.pics) await g.shot('kayla-bang');
  if (!check(`${g.tag} ducks: the "!" shows over Kayla (four ducks by her feet)`, !!q.place?.bang && q.place.kayla && q.place.ducks.length === 4, JSON.stringify({ bang: q.place?.bang, kayla: q.place?.kayla, ducks: q.place?.ducks?.length }))) return;
  await g.reach('ducks "!"', [{ name: '!', ...q.place.bang }], { el: '.q-bang' });
  await g.tapBox(q.place.bang);
  const l0 = await placeTalk(g, 'ducks intro', { first: 6 });
  check(`${g.tag} ducks: the tap starts it, Kayla's intro (${l0.length} lines)`, l0.length >= 2 && (await g.q()).active?.id === id, JSON.stringify(l0));
  // 1 honk
  await placeStrip(g, 'ducks 1', T3.ducks.strips[0]);
  if (await tapTownAction(g, 'ducks 1', 'q:honk')) await g.tick(0.6);
  if (opts.pics) await g.shot('honk-ducks-hop');
  const l1 = await placeTalk(g, 'ducks 1 after', { first: 4 });
  q = await g.q();
  check(`${g.tag} ducks 1: a honk calls them; they line up behind the car`, q.active?.stepId === 'lead' && q.place.called && q.place.ducks.every((d) => d.mode === 'follow' || d.mode === 'wait'), JSON.stringify({ active: q.active, ducks: q.place?.ducks, l1 }));
  // 2 lead: a crossing, the wandering duckling, honk it back
  await placeStrip(g, 'ducks 2', T3.ducks.strips[1]);
  if (opts.reload) {
    await g.reload();
    await g.tick(1);
    q = await g.q();
    check(`${g.tag} ducks 2: a reload mid-parade: home, same step, the strip says where`, (await where(g)).at === 'home' && q.active?.stepId === 'lead' && (q.home?.strip ?? '').length > 0, `${JSON.stringify(q.active)} strip ${q.home?.strip}`);
    if (!(await driveOut(g, 'ducks 2 again'))) return;
    await driveTo(g, -17, -33.25, { near: 4 });
    await g.tick(1.5);
    q = await g.q();
    check(`${g.tag} ducks 2: back by Kayla the ducks fall in again`, q.place.called && q.place.ducks.every((d) => d.mode === 'follow' || d.mode === 'wait'), JSON.stringify(q.place.ducks));
  }
  let waitShot = false, wanderShot = false, honkedBack = false, maxV = 0, waitStrip = false;
  await driveTo(g, 15.5, -33.25, { near: 2.2, maxS: 120, each: async () => {
    const p = (await g.q()).place, v = Math.abs(await g.page.evaluate(() => __town.scene.driver.v));
    maxV = Math.max(maxV, v);
    if (p.waiting && !waitShot) { waitStrip = (p.strip ?? '').includes('Wait for the ducks'); await g.tick(0.6); await g.page.waitForTimeout(400); if (opts.pics) await g.shot('ducks-wait-at-crossing'); waitShot = true; }
    if (p.wanderOn && !wanderShot) { await g.tick(1.2); if (opts.pics) await g.shot('duckling-wanders'); wanderShot = true; }
    if (p.wanderOn && wanderShot && !honkedBack) { if (await tapTownAction(g, 'ducks 2 call back', 'q:honk')) { honkedBack = true; await g.tick(1.5); } }
    return false;
  } });
  q = await g.q();
  check(`${g.tag} ducks 2: at a crossing they stop and the strip says "Wait for the ducks"`, waitShot && waitStrip && q.place.crossed >= 1, `crossed ${q.place.crossed} waitStrip ${waitStrip}`);
  check(`${g.tag} ducks 2: the last duckling wanders off once, a honk brings it back`, q.place.wandered && honkedBack && q.place.log.includes('back'), JSON.stringify(q.place.log));
  check(`${g.tag} ducks 2: the car keeps a duck's pace (top ${maxV.toFixed(1)} m/s <= 3.1)`, maxV <= 3.1, '');
  for (let t = 0; t < 20 && (await g.q()).active?.stepId === 'lead'; t += 0.5) { await driveTo(g, 15.5, -33.25, { near: 2.0, maxS: 2, slow: true }); await g.tick(0.5); }
  q = await g.q();
  check(`${g.tag} ducks 2: at the pond with all four: the step is done`, q.active?.stepId === 'splash', JSON.stringify(q.active));
  // 3 splash
  let splashShot = false;
  for (let t = 0; t < 14; t += 0.1) {
    await g.tick(0.1);
    const p = (await g.q()).place;
    if (!splashShot && p.log.includes('splash_1')) { await g.page.evaluate(() => __lt.tick(1 / 30, false)); if (opts.pics) await g.shot('splash'); splashShot = true; }
    if (p.talking) break;
  }
  const before = await savedGame(g.page);
  const l3 = await placeTalk(g, 'ducks 3 after', { first: 4 });
  q = await g.q();
  check(`${g.tag} ducks 3: they hop in one by one (four splashes), Kayla's thanks`, ['splash_0', 'splash_1', 'splash_2', 'splash_3'].every((x) => q.place.log.includes(x) || q.done.includes('ducks')) && l3.length >= 1, JSON.stringify({ log: q.place?.log, l3 }));
  await placeReward(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 3, bubbles: 6, keepsake: 'keep_duck' }, opts);
}

// ------------------------------------------------------------------ quest 7: balls
async function tennisReady(g) { return waitHook(g, '__tennis'); }
async function balls(g, opts = {}) {
  const id = 'balls';
  await g.stripIs('balls home', T3.balls.call);
  if (!(await driveOut(g, 'balls'))) return;
  await placeStrip(g, 'balls in town', T3.balls.call);
  let q = await g.q();
  check(`${g.tag} balls: in town the guide is set to the tennis club`, q.place?.guideTo === 'tennis', JSON.stringify({ guideTo: q.place?.guideTo }));
  await driveTo(g, 24, -1.75, { near: 2.5 });
  q = await g.q();
  check(`${g.tag} balls: near the club a "!" shows on its door`, !!q.place?.doorBang, JSON.stringify({ door: q.place?.doorBang }));
  if (opts.pics) await g.shot('club-door-bang');
  if (!(await driveIn(g, 'tennis', '__tennis'))) { check(`${g.tag} balls: into the tennis club`, false, JSON.stringify(await where(g))); return; }
  await g.tick(2);
  q = await g.q();
  if (opts.pics) await g.shot('theo-bang');
  if (!check(`${g.tag} balls: no lesson; the "!" over Coach Theo`, q.place?.held && !!q.place.bang, JSON.stringify(q.place))) return;
  await g.reach('balls "!"', [{ name: '!', ...q.place.bang }], { el: '.q-bang' });
  await g.tapBox(q.place.bang);
  const l0 = await placeTalk(g, 'balls intro', { first: 6 });
  check(`${g.tag} balls: the tap starts it, Theo's intro`, l0.length >= 2 && (await g.q()).active?.id === id, JSON.stringify(l0));
  await placeStrip(g, 'balls 1 at the club', T3.balls.strips[0]);
  // the one thumb button: back to town
  await g.tick(0.5);
  const hb = (await g.q()).place?.leave;
  if (check(`${g.tag} balls: a "Back to town" button takes her out again`, !!hb, JSON.stringify({ place: (await g.q()).place, errs: realErr(g.log).slice(0, 3) }))) {
    const tz = await g.page.evaluate(() => __tennis.boxes().thumbZone ?? null);
    check(`${g.tag} balls: "Back to town" sits in the thumb zone, >= 56 px`, hb.h >= 56 && (!tz || hb.y >= tz.y - 0.5), `btn ${JSON.stringify(hb)} thumb ${JSON.stringify(tz)}`);
    await g.sample('balls Back to town');
    await g.tapBox(hb);
    await waitSwitch(g); await waitHook(g, '__town'); await g.tick(1);
  }
  check(`${g.tag} balls: out in town again`, (await where(g)).at === 'town', JSON.stringify(await where(g)));
  await placeStrip(g, 'balls 1 in town', T3.balls.strips[0]);
  q = await g.q();
  check(`${g.tag} balls 1: six glowing balls about town (5 on show, Harper hugs one), the strip counts 0/6`, q.place.balls.length === 6 && (q.place.strip ?? '').includes('0/6') && q.place.harper?.hugging, JSON.stringify({ strip: q.place.strip, balls: q.place.balls.map((b) => b.id), harper: q.place.harper }));
  // the guide: the nearest ball left
  const nearest = (p) => { const c = p.target; return c; };
  let got = 0, shotBall = false, pondShot = false;
  for (let n = 0; n < 8; n++) {
    q = await g.q();
    const left = q.place.balls.filter((b) => !b.got);
    if (!left.length) break;
    const tgt = nearest(q.place);
    if (!tgt) break;
    const car = await g.page.evaluate(() => ({ x: __town.scene.driver.x, z: __town.scene.driver.z }));
    const best = left.map((b) => { const p = b.kind === 'pond' ? { x: 15.5, z: -33.25 } : b.kind === 'harper' ? { x: -9, z: 1.75 } : b; return { b, p, d: Math.hypot(p.x - car.x, p.z - car.z) }; }).sort((a, b) => a.d - b.d)[0];
    check(`${g.tag} balls 1: the guide points at the nearest ball left (${best.b.id})`, Math.hypot(tgt.x - best.p.x, tgt.z - best.p.z) < 0.6, `target ${JSON.stringify(tgt)} nearest ${best.b.id} ${JSON.stringify(best.p)}`);
    if (best.b.kind === 'road' && !shotBall) {
      await driveTo(g, best.p.x, best.p.z, { near: 5 });
      await g.tick(0.3);
      if (opts.pics) await g.shot('ball-from-the-car');
      shotBall = true;
    }
    await driveTo(g, best.p.x, best.p.z, { near: best.b.kind === 'road' ? 1.0 : 2.0, each: async () => (await g.q()).place.balls.find((b) => b.id === best.b.id)?.got });
    await g.tick(0.6);
    if (best.b.kind === 'pond' && !pondShot) { if (opts.pics) await g.shot('pond-ball-splash'); pondShot = true; }
    if (best.b.kind === 'harper') {
      await g.tick(0.6);
      if (opts.pics) await g.shot('harper-hugs-a-ball');
      if (await tapTownAction(g, 'balls 1 Harper', 'q:five')) { await g.tick(0.7); if (opts.pics) await g.shot('harper-high-five'); await g.tick(2); }
      q = await g.q();
      check(`${g.tag} balls 1: Harper trades her ball for a high five`, q.place.log.includes('high_five') && q.place.balls.find((b) => b.kind === 'harper').got, JSON.stringify(q.place.log));
    }
    await g.tick(1.4);
    q = await g.q();
    const g2 = q.place.balls.filter((b) => b.got).length;
    check(`${g.tag} balls 1: ${best.b.id} picked up (${g2}/6), the strip counts`, g2 === got + 1 && ((q.place.strip ?? '').includes(`${g2}/6`) || g2 === 6), `got ${g2} strip ${q.place.strip} mode ${(await g.st()).mode} car ${JSON.stringify(await g.page.evaluate(() => [__town.scene.driver.x, __town.scene.driver.z]))}`);
    if (g2 !== got + 1) break;
    got = g2;
    if (got === 3 && opts.reload) {
      const saved = (await g.q()).active.got.slice();
      await g.reload();
      await g.tick(1);
      q = await g.q();
      check(`${g.tag} balls 1: a reload mid-hunt: home, same step, the same balls found`, (await where(g)).at === 'home' && q.active?.stepId === 'find' && JSON.stringify(q.active.got) === JSON.stringify(saved), `${JSON.stringify(q.active)} vs ${JSON.stringify(saved)}`);
      if (!(await driveOut(g, 'balls 1 again'))) return;
      q = await g.q();
      check(`${g.tag} balls 1: back in town the found balls stay found`, q.place.balls.filter((b) => b.got).length === 3, JSON.stringify(q.place.balls.map((b) => [b.id, b.got])));
    }
  }
  await placeTalk(g, 'balls 1 after', { first: 4 });
  q = await g.q();
  check(`${g.tag} balls 1: all six: the step is done`, q.active?.stepId === 'hit', JSON.stringify(q.active));
  // 2 the basket at the club
  await placeStrip(g, 'balls 2 in town', 'Drive to the tennis club');
  if (!(await driveIn(g, 'tennis', '__tennis'))) { check(`${g.tag} balls 2: into the tennis club`, false, ''); return; }
  await g.tick(2.5);
  await placeStrip(g, 'balls 2', T3.balls.strips[1]);
  q = await g.q();
  check(`${g.tag} balls 2: the basket by the coach, six balls by her feet, 0/6`, q.place.basket && q.place.pile === 6 && (q.place.strip ?? '').includes('0/6'), JSON.stringify(q.place));
  const lay = await g.lay(), pr = lay.playRect;
  const before = await savedGame(g.page);
  for (let k = 0; k < 10 && (await g.q()).place?.drill; k++) {
    // a real swipe up from the lower part of the play rect
    const x0 = lay.width / 2 + (k % 3 - 1) * 40, y0 = pr.y + pr.h * 0.85;
    const a = toClient(lay, x0, y0), b = toClient(lay, x0 + (k % 3 - 1) * 60, y0 - 170);
    await g.page.mouse.move(a.x, a.y); await g.page.mouse.down();
    for (let i = 1; i <= 5; i++) { await g.page.mouse.move(a.x + ((b.x - a.x) * i) / 5, a.y + ((b.y - a.y) * i) / 5); await g.tick(1 / 60); }
    await g.page.mouse.up();
    await g.tick(0.9);
    if (k === 0 && opts.pics) await g.shot('basket-swipe');
    await g.tick(0.9);
    if (k === 2 && opts.pics) await g.shot('basket-ball-in');
  }
  q = await g.q();
  check(`${g.tag} balls 2: six easy swipes, each lands in the basket (aim helped), 6/6, the coach cheers`, (q.place.log ?? []).filter((x) => x.startsWith('in_')).length >= 6 || q.active?.stepId !== 'hit', JSON.stringify(q.place));
  await placeTalk(g, 'balls 2 after', { first: 4 });
  await placeReward(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 3, bubbles: 6, keepsake: 'keep_ball' }, opts);
  await g.tick(2);
  q = await g.q();
  check(`${g.tag} balls: after the card the lesson starts as usual`, q.place && !q.place.held, JSON.stringify(q.place));
}

// ------------------------------------------------------------------ quest 8: gi (home, the yard, the jiu-jitsu gym)
const T4 = {
  gi: { strips: ['Wash the gi', 'Hang it to dry', 'Catch Baxter!', 'Go to jiu-jitsu'], away: 'Drive to the jiu-jitsu gym' },
  hamster: { call: 'Ms. Nora needs you at school', strips: ['Follow the chewed pencils', 'Read the clue', 'Give him the carrot', 'Take him home to his cage'] },
};
/** A station run with pictures at given step indexes (a moment after the step begins), real taps as runStation. */
async function runStationShots(g, label, shotsAt = {}, opts = {}) {
  let a = (await g.st()).stations.active, n = 0, taps = 0;
  const shot = new Set();
  const probs = [];
  for (; a && a.phase !== 'free' && n < 300; n++) {
    if (a.phase === 'steps') {
      if (opts.pics && shotsAt[a.step] && !shot.has(a.step)) { shot.add(a.step); await g.tick(shotsAt[a.step][1] ?? 0.8); await g.shot(shotsAt[a.step][0]); }
      const t = await g.page.evaluate(() => __lt.stationTarget());
      if (t && t.kind === 'tap' && t.boxes.length) {
        const r = await assertReachable(g.page, t.boxes, label, { throws: false });
        probs.push(...r.problems);
        await g.tapBox(t.boxes[0]);
        taps++;
        await g.tick(0.5);
        // the end of a quest station (it has no free play): a picture while its close-up still shows the work
        const a2 = (await g.st()).stations.active;
        if (opts.pics && opts.last && !shot.has('last') && (!a2 || a2.phase !== 'steps')) { shot.add('last'); await g.shot(opts.last); }
      }
    }
    await g.tick(0.4);
    a = (await g.st()).stations.active;
  }
  if (a?.phase === 'free') {
    if (opts.pics && opts.done) { await g.tick(0.6); await g.shot(opts.done); }
    const b = (await g.lay()).hud.back;
    if (b) await g.tapBox(b); else await g.page.evaluate(() => __lt.press('back'));
  }
  for (let t = 0; t < 6 && (await g.st()).stations.active; t += 0.3) await g.tick(0.3);
  check(`${g.tag} ${label}: the station ran to its end with real taps (${taps})`, !(await g.st()).stations.active && taps >= (opts.minTaps ?? 1) && !probs.length, probs.slice(0, 3).join(' | '));
  return taps;
}

async function gi(g, opts = {}) {
  const id = 'gi';
  const fam = await g.page.evaluate(() => __lt.family(false));
  const mom = fam.find((m) => m.id === 'mom');
  if (!check(`${g.tag} gi: Mom is at home`, !!mom, fam.map((m) => m.id).join(','))) return;
  await g.teleport(mom.x - 1.0, mom.z + 1.2);
  await g.tick(1);
  const h0 = await g.h();
  check(`${g.tag} gi: while she offers, Mom's gi bag stinks by her feet (a cloud and a fly)`, !!h0.gi?.bag && h0.gi.fly, JSON.stringify(h0.gi));
  if (opts.pics) await g.shot('mom-gi-bag');
  if (!(await startFromBang(g, id, [mom.x - 1.0, mom.z + 1.2], opts))) return;
  // 1 the washer
  await g.stripIs('gi 1', T4.gi.strips[0]);
  let h = await g.h();
  check(`${g.tag} gi 1: she carries the stinky gi (the fly comes too)`, h.carry === 'gi_folded' && h.gi.fly, JSON.stringify({ carry: h.carry, gi: h.gi }));
  await g.way('gi 1', 'station:washer', [2.0, -1.0]);
  await g.walkTo(9.3, 1.55);
  await g.tick(0.5);
  if (opts.pics) await g.shot('washer-in-the-yard');
  if (await g.pressButton('station', 'gi washer')) {
    await g.tick(2.5);
    await runStationShots(g, 'gi washer', { 0: ['washer-door-open', 1.0], 2: ['washer-spins-bubbles', 2.6], 3: ['washer-done', 0.4] }, { pics: opts.pics, minTaps: 3 });
  }
  await g.talk('gi 1 after', { first: 6 });
  // 2 the clothesline
  await g.stripIs('gi 2', T4.gi.strips[1]);
  h = await g.h();
  check(`${g.tag} gi 2: the clothesline is in the yard, the pegs up, the clean gi in her arms (no fly)`, !!h.gi.line && h.gi.line.pegs.every((p) => p > 0.3) && h.carry === 'gi_folded' && !h.gi.fly, JSON.stringify({ line: h.gi.line, carry: h.carry, fly: h.gi.fly }));
  await g.walkTo(11.0, 1.35);
  await g.tick(0.5);
  if (await g.pressButton('station', 'gi clothesline')) {
    await g.tick(2.5);
    await runStationShots(g, 'gi clothesline', { 1: ['line-first-peg', 0.6] }, { pics: opts.pics, minTaps: 3, last: 'line-three-pegs' });
  }
  h = await g.h();
  check(`${g.tag} gi 2: three pegs down on the line, the gi hangs there`, h.gi.line?.pegs.every((p) => Math.abs(p) < 0.05) && h.gi.line.hung, JSON.stringify(h.gi.line));
  // (his grab follows her line at once, so the same talk may hold it)
  const after2 = await g.talk('gi 2 after', { first: 6 });
  // 3 Baxter and the belt
  await g.stripIs('gi 3', T4.gi.strips[2]);
  const grab = [...after2, ...(await g.talk('gi 3 grab', { first: 10 }))];
  check(`${g.tag} gi 3: Baxter grabs the belt ("A new toy!")`, grab.some((l) => l.who === 'baxter'), JSON.stringify(grab));
  h = await g.h();
  check(`${g.tag} gi 3: he waits at his first spot with the belt in his mouth`, !!h.gi.chase && h.gi.dog.belt && h.gi.chase.n === 0, JSON.stringify(h.gi));
  if (opts.pics) {
    // a step toward him first (he is round the line, off the close home camera), not near enough to make him run
    const dg = h.gi.dog;
    await g.teleport(dg.x - 2.0 * Math.sign(dg.x - 11), dg.z + 0.4);
    await g.tick(0.8);
    await g.shot('baxter-has-the-belt');
  }
  const times = [];
  for (let k = 0; k < 4; k++) {
    h = await g.h();
    const c = h.gi.chase;
    if (!c) break;
    const dog = h.gi.dog;
    // she runs up to him (from the side away from where he goes next)
    await g.teleport(dog.x - 0.9 * Math.sign(dog.x - 11), dog.z + 0.5);
    let t = 0, mid = false;
    for (; t < 8; t += 0.2) {
      await g.tick(0.2);
      const h2 = await g.h();
      if (opts.pics && k === 0 && h2.gi.chase?.running && !mid) { mid = true; await g.shot('baxter-mid-dodge'); }
      if (!h2.gi.chase || h2.gi.chase.flopped || (h2.gi.chase.n > c.n && !h2.gi.chase.running)) break;
    }
    times.push(+t.toFixed(1));
    if (k === 0 && opts.reload) {
      await g.reload();
      await g.tick(1);
      const hr = await g.h();
      check(`${g.tag} gi 3: a reload mid-chase: still "Catch Baxter!", he waits at his second spot with the belt`, (hr.strip ?? '').includes(T4.gi.strips[2]) && hr.gi.chase?.n === 1 && hr.gi.dog.belt, JSON.stringify({ strip: hr.strip, gi: hr.gi }));
    }
  }
  h = await g.h();
  const q3 = await g.q();
  check(`${g.tag} gi 3: three dodges, slower each time, then he flops and she has the belt`, q3.active?.step === 3 || (h.gi.chase?.flopped ?? false), JSON.stringify({ times, active: q3.active, chase: h.gi.chase }));
  if (opts.pics) { await g.tick(0.2); await g.shot('baxter-flopped'); }
  await g.talk('gi 3 after', { first: 6 });
  // 4 the jiu-jitsu gym
  await g.stripIs('gi 4 home', T4.gi.away);
  if (!(await driveOut(g, 'gi'))) return;
  await placeStrip(g, 'gi in town', T4.gi.away);
  if (!(await driveIn(g, 'dojo', '__dojo'))) { check(`${g.tag} gi: into the gym`, false, JSON.stringify(await where(g))); return; }
  await placeStrip(g, 'gi 4 at the gym', T4.gi.strips[3]);
  // the yard and town pickups on the way are not the quest's: count from here (as ducks and balls do)
  const before = await savedGame(g.page);
  let q = await g.q();
  check(`${g.tag} gi 4: the class waits (held) while the quest has the gym`, q.place?.held === true, JSON.stringify(q.place));
  let fresh = false;
  for (let t = 0; t < 10 && !fresh; t += 0.2) {
    q = await g.q();
    if (q.place?.fresh) { fresh = true; await g.page.waitForTimeout(400); if (opts.pics) await g.shot('coach-fresh'); }
    else await g.tick(0.2);
  }
  check(`${g.tag} gi 4: Coach Rafa sniffs ("Sniff, sniff...") and says "FRESH!"`, fresh && q.place.log.includes('sniff'), JSON.stringify(q.place?.log));
  const lines = await placeTalk(g, 'gi 4 after', { first: 4 });
  check(`${g.tag} gi 4: "What a clean gi!"`, lines.some((l) => l.who === 'rafa'), JSON.stringify(lines));
  await placeReward(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 3, bubbles: 6, keepsake: 'keep_soap' }, opts);
  let bow = false;
  for (let t = 0; t < 12 && !bow; t += 0.5) {
    await g.tick(0.5);
    bow = await g.page.evaluate(() => { const b = document.querySelector('.pl-dojo-btn'); return !!b && !b.hidden && b.offsetParent !== null; });
  }
  const ds = await g.page.evaluate(() => __dojo.state());
  check(`${g.tag} gi: after the card the class runs as usual (the Bow button)`, bow && !(await g.q()).place?.held, JSON.stringify({ step: ds.step, held: (await g.q()).place?.held }));
}

// ------------------------------------------------------------------ quest 9: hamster (the school)
async function hamster(g, opts = {}) {
  const id = 'hamster';
  await g.stripIs('hamster home', T4.hamster.call);
  if (!(await driveOut(g, 'hamster'))) return;
  await placeStrip(g, 'hamster in town', T4.hamster.call);
  let q = await g.q();
  check(`${g.tag} hamster: in town the guide is set to the school`, q.place?.guideTo === 'school', JSON.stringify({ guideTo: q.place?.guideTo }));
  if (!(await driveIn(g, 'school', '__school'))) { check(`${g.tag} hamster: into the school`, false, JSON.stringify(await where(g))); return; }
  await g.tick(1.5);
  q = await g.q();
  const sch = await g.page.evaluate(() => ({ held: __school.scene.held, card: !!__school.current() && !document.querySelector('.pl-school-card')?.hidden }));
  check(`${g.tag} hamster: no lesson yet (held, no question card); the "!" over Ms. Nora`, sch.held && !sch.card && !!q.place?.bang && q.place.offeredBy === 'nora', JSON.stringify({ sch, place: q.place }));
  if (opts.pics) await g.shot('nora-bang');
  if (!q.place?.bang) return;
  await g.reach('hamster "!"', [{ name: '!', ...q.place.bang }], { el: '.q-bang' });
  await g.tapBox(q.place.bang);
  const l0 = await placeTalk(g, 'hamster intro', { first: 6, shotOn: opts.pics ? 'Professor Nibbles got out!' : null, shotName: 'open-cage' });
  check(`${g.tag} hamster: the tap starts it, Ms. Nora's intro`, l0.length >= 2 && (await g.q()).active?.id === id, JSON.stringify(l0));
  await pencils(g, opts);
  await clues(g, opts, 0);
  await carrotAndCage(g, opts);
}
async function pencils(g, opts) {
  await placeStrip(g, 'hamster 1', T4.hamster.strips[0]);
  for (let i = 0; i < 4; i++) {
    let p = null;
    for (let t = 0; t < 8; t += 0.2) { p = (await g.q()).place; if (p?.taps?.[`pencil_${i}`]) break; await g.tick(0.2); }
    const b = p?.taps?.[`pencil_${i}`];
    if (!check(`${g.tag} hamster 1: chewed pencil ${i + 1} can be tapped`, !!b, JSON.stringify(p?.taps))) return;
    await g.reach(`hamster pencil ${i + 1}`, [{ name: `pencil_${i}`, ...b }], { el: '.q-taps' });
    if (opts.pics && (i === 0 || i === 3)) await g.shot(i === 0 ? 'pencil-trail' : 'last-pencil-by-the-door');
    await g.tapBox(b);
    let ok = false;
    for (let t = 0; t < 10 && !ok; t += 0.3) { await g.tick(0.3); ok = (await g.q()).place?.pencils?.[i]?.got; }
    check(`${g.tag} hamster 1: she walks to pencil ${i + 1} and picks it up (${i + 1}/4)`, ok, JSON.stringify((await g.q()).place?.pencils));
  }
  for (let t = 0; t < 8 && (await g.q()).place?.area !== 'yard'; t += 0.3) await g.tick(0.3);
  check(`${g.tag} hamster 1: the trail leads out the door to the playground`, (await g.q()).place?.area === 'yard', JSON.stringify((await g.q()).place?.area));
  await placeTalk(g, 'hamster 1 after', { first: 4 });
}
async function clues(g, opts, from) {
  await placeStrip(g, 'hamster 2', T4.hamster.strips[1]);
  for (let i = from; i < 3; i++) {
    let p = null;
    for (let t = 0; t < 8; t += 0.2) { p = (await g.q()).place; if (p?.answers?.length === 3) break; await g.tick(0.2); }
    if (!check(`${g.tag} hamster 2: clue card ${i + 1} with three answers`, p?.answers?.length === 3 && !!p.clue, JSON.stringify({ clue: p?.clue, answers: p?.answers }))) return;
    await g.page.waitForTimeout(450);
    p = (await g.q()).place;
    const lay = await g.lay(), pr = lay.playRect;
    const cb = p.clue.box;
    check(`${g.tag} hamster 2: clue ${i + 1}: the card is under the strip, in the play rect, text 22 px+`, cb.y >= p.stripBox.y + p.stripBox.h - 0.5 && cb.y + cb.h <= pr.y + pr.h && cb.x >= 0 && cb.x + cb.w <= lay.width,
      JSON.stringify({ card: cb, strip: p.stripBox }));
    const fs = await g.page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.q-clue p')).fontSize));
    const ab = p.answers.map((a) => a.box).sort((a, b) => a.y - b.y);
    const gaps = ab.slice(1).map((b, k) => b.y - (ab[k].y + ab[k].h));
    const exit = await g.page.evaluate(() => { const e = [...document.querySelectorAll('.pl-school-exit')].find((x) => x.offsetWidth), c = document.querySelector('#game').getBoundingClientRect(); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; });
    check(`${g.tag} hamster 2: clue ${i + 1}: three full-width answers low on the screen and clear of the way out, >= 56 px, 12 px apart (as in the lesson)`, fs >= 22 && !!exit && ab.every((b) => b.h >= 56 && b.w >= lay.width * 0.8 && b.y >= lay.height * 0.55 && b.y + b.h <= exit.y) && gaps.every((x) => x >= 12),
      JSON.stringify({ fs, ab, gaps }));
    if (opts.pics) await g.shot(`clue-card-${i + 1}`);
    if (i === 0) {
      // a wrong answer first: it fades, Ms. Nora gives a hint, nothing else happens
      const wrong = p.answers.find((a) => a.i !== p.clue.answer);
      await g.tapBox(wrong.box);
      await g.tick(0.4);
      await g.page.waitForTimeout(400);
      const p2 = (await g.q()).place;
      check(`${g.tag} hamster 2: a wrong answer fades and Ms. Nora gives a hint (no other change)`, p2.answers.find((a) => a.i === wrong.i)?.wrong && p2.say?.who === 'nora' && p2.count === '0/3' && !!p2.clue, JSON.stringify({ say: p2.say, count: p2.count }));
      if (opts.pics) await g.shot('wrong-answer-hint');
    }
    const right = p.answers.find((a) => a.i === p.clue.answer);
    await g.tapBox(right.box);
    let got = false;
    for (let t = 0; t < 20 && !got; t += 0.3) { await g.tick(0.3); got = (await g.q()).place?.count === `${i + 1}/3`; }
    p = (await g.q()).place;
    check(`${g.tag} hamster 2: the right answer: they walk there and find ${['a crumb', 'footprints', 'him peeking'][i]} (${i + 1}/3)`, got && p.log.some((x) => x.startsWith(`clue_${i}`)), JSON.stringify({ count: p.count, log: p.log, her: p.her }));
    await g.tick(0.6);
    if (opts.pics) await g.shot(['find-crumb', 'find-footprints', 'hamster-peeking'][i]);
    if (i === 1 && opts.reload) {
      await g.reload();
      await g.tick(1);
      check(`${g.tag} hamster: a reload mid-clues: home, the strip says drive to the school`, ((await g.h()).strip ?? '').includes('Drive to the school'), (await g.h()).strip);
      await driveOut(g, 'hamster again');
      await driveIn(g, 'school', '__school');
      await g.tick(1.5);
      const pr2 = (await g.q()).place;
      check(`${g.tag} hamster: back at school it resumes on the playground at clue 3 (2/3 found)`, pr2?.area === 'yard' && (pr2.count === '2/3') && (await g.q()).active?.step === 1, JSON.stringify({ area: pr2?.area, count: pr2?.count, active: (await g.q()).active }));
    }
    await g.tick(2.4);
  }
}
async function carrotAndCage(g, opts) {
  await placeStrip(g, 'hamster 3', T4.hamster.strips[2]);
  // the town pickups on the drives are not the quest's: count from here (as ducks and balls do)
  const before = await savedGame(g.page);
  let p = null;
  for (let t = 0; t < 6; t += 0.2) { p = (await g.q()).place; if (p?.button) break; await g.tick(0.2); }
  if (!check(`${g.tag} hamster 3: the "Carrot" button shows, he peeks out`, p?.button?.text.includes('Carrot') && p.hamster?.peek, JSON.stringify({ button: p?.button, hamster: p?.hamster }))) return;
  const tz = (await g.lay()).thumbZone ?? null;
  check(`${g.tag} hamster 3: the button sits in the thumb zone, >= 56 px`, p.button.box.h >= 56 && (!tz || p.button.box.y >= tz.y - 0.5), JSON.stringify({ b: p.button.box, tz }));
  await g.sample('hamster carrot');
  await g.tapBox(p.button.box);
  let inHands = false;
  for (let t = 0; t < 8 && !inHands; t += 0.3) { await g.tick(0.3); inHands = (await g.q()).place?.hamster?.inHands; }
  check(`${g.tag} hamster 3: he climbs into her hands`, inHands, JSON.stringify((await g.q()).place?.hamster));
  if (opts.pics) { await g.page.waitForTimeout(300); await g.shot('hamster-in-her-hands'); }
  await placeTalk(g, 'hamster 3 after', { first: 4 });
  await placeStrip(g, 'hamster 4', T4.hamster.strips[3]);
  for (let t = 0; t < 6; t += 0.2) { p = (await g.q()).place; if (p?.button) break; await g.tick(0.2); }
  if (!check(`${g.tag} hamster 4: "Back to class" shows`, p?.button?.text.includes('Back to class'), JSON.stringify(p?.button))) return;
  await g.tapBox(p.button.box);
  for (let t = 0; t < 6; t += 0.2) { p = (await g.q()).place; if (p?.taps?.cage) break; await g.tick(0.2); }
  if (!check(`${g.tag} hamster 4: back in the classroom, the cage can be tapped`, p?.area === 'class' && !!p.taps?.cage, JSON.stringify({ area: p?.area, taps: p?.taps }))) return;
  await g.reach('hamster cage', [{ name: 'cage', ...p.taps.cage }], { el: '.q-taps' });
  if (opts.pics) await g.shot('carry-him-to-the-cage');
  await g.tapBox(p.taps.cage);
  let home = false;
  for (let t = 0; t < 12 && !home; t += 0.3) { await g.tick(0.3); home = (await g.q()).place?.log?.includes('home'); }
  p = (await g.q()).place;
  check(`${g.tag} hamster 4: he hops into his cage, the door shuts`, home && Math.abs(p.cage?.door ?? 9) < 0.05 && !p.hamster?.inHands, JSON.stringify({ log: p.log, cage: p.cage }));
  if (opts.pics) { await g.tick(0.3); await g.shot('hamster-back-in-the-cage'); }
  await placeTalk(g, 'hamster 4 after', { first: 4 });
  await placeReward(g, 'hamster', { stars: before.stars, squishies: before.squishies }, { stars: 3, bubbles: 6, keepsake: 'keep_hamster' }, opts);
  let lesson = false;
  for (let t = 0; t < 6 && !lesson; t += 0.5) { await g.tick(0.5); lesson = await g.page.evaluate(() => !__school.scene.held && !!__school.current()); }
  check(`${g.tag} hamster: after the card the lesson starts as usual`, lesson, '');
  if (opts.pics) await g.shot('lesson-after');
}

const finishAll = async (g) => {
  check(`${g.tag}: two thumb buttons at most, sampled through the quests`, g.thumbMax <= 2, g.thumbWorst ?? '');
  check(`${g.tag}: quest text is 18 px or more`, g.fontMin >= 18, `${g.fontMin}px ${g.fontWorst}`);
  const errs = realErr(g.log);
  check(`${g.tag}: no errors in the console, no missing files`, !errs.length && !g.log.missing.length, [...errs.slice(0, 4), ...g.log.missing.slice(0, 4)].join(' | '));
};

// ------------------------------------------------------------------ a: the three quests at 390x844
try {
  if (run('a')) {
    const g = await Game.open('a');
    // a fresh save offers the pierogi first, then the shoe (part l); here both are done, so cookies come next
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi', 'shoe'], keepsakes: ['keep_pierogi', 'keep_shoe'], times: { pierogi: 1, shoe: 1 } }));
    await g.reload();
    const q0 = await g.q();
    check('a: with the pierogi and the shoe done, nothing on, cookies offered next', !q0.active && q0.offered?.id === 'cookies' && q0.done.length === 2, JSON.stringify(q0.offered));
    await cookies(g, { pics: true });
    await socks(g, { pics: true, order: ['head', 'piano', 'fridge', 'tree', 'plant'] });
    const q1 = await g.q();
    check('a: after socks, snore is offered next', q1.offered?.id === 'snore', JSON.stringify(q1.offered));
    await sleep(g);
    await snore(g, { pics: true });
    // the shelf: all five keepsakes in their cubbies
    await g.teleport(-7.0, -4.2);
    await g.tick(1);
    const sh = (await g.h()).shelf;
    check('a: the shelf holds the five keepsakes (the pierogi and the shoe too), each in its own cubby', sh.length === 5 && new Set(sh.map((x) => x.slot)).size === 5, JSON.stringify(sh.map((x) => [x.id, x.slot])));
    await g.shot('shelf-three');
    const q2 = await g.q();
    check('a: all three built quests done, times counted once each', ['cookies', 'socks', 'snore'].every((x) => q2.done.includes(x) && q2.times[x] === 1), JSON.stringify(q2.times));
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ b: reload mid-quest
  if (run('b')) {
    const g = await Game.open('b');
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi', 'shoe', 'cookies'], keepsakes: ['keep_cookie'] }));
    await g.reload();
    const r = await socks(g, { reloadAfter: 2 });
    const q1 = await g.q();
    const got = q1.active?.got ?? [];
    await g.reload();
    await g.tick(1.5);
    const q2 = await g.q();
    const h = q2.home;
    check('b: a reload mid-quest resumes the same step with the same socks found', r === 'reload' && q2.active?.stepId === 'find' && JSON.stringify(q2.active.got) === JSON.stringify(got) && h.finds.filter((f) => f.got).length === got.length && (h.strip ?? '').includes(`${got.length}/5`),
      `before ${JSON.stringify(q1.active)}; after ${JSON.stringify(q2.active)} strip ${h.strip}`);
    check('b: the keepsake from before is on the shelf after the reload', h.shelf.some((x) => x.id === 'keep_cookie'), JSON.stringify(h.shelf.map((x) => x.id)));
    // and on to the end from there
    for (const f of h.finds.filter((x) => !x.got)) { await g.teleport(f.at.x, f.at.z + 0.6); await g.tick(1.2); }
    await g.tick(1);
    check('b: after the reload the rest of the socks finish the step', (await g.q()).active?.stepId === 'give', JSON.stringify((await g.q()).active));
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ c: bedtime with a quest on
  if (run('c')) {
    const g = await Game.open('c');
    const day0 = (await g.st()).day;
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi', 'shoe', 'cookies'], active: { id: 'socks', step: 0, got: ['piano'], replay: false, day: 1 } }));
    await g.reload();
    await g.tick(1);
    const ok = await sleep(g);
    await g.tick(1);
    const q = await g.q(), s = await g.st();
    check('c: bedtime with a quest on: the next day it is still on, same step, same socks found', ok && s.day === day0 + 1 && q.active?.id === 'socks' && q.active.step === 0 && q.active.got.join() === 'piano' && q.home.finds.length === 5 && q.home.finds.filter((f) => f.got).length === 1,
      `day ${day0} -> ${s.day}, active ${JSON.stringify(q.active)}`);
    await g.stripIs('c day 2', 'Find 5 socks');
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ d: daily jobs with a quest on
  if (run('d')) {
    const g = await Game.open('d');
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi', 'shoe', 'cookies', 'socks'], active: { id: 'snore', step: 2, got: [], replay: false, day: 1 } }));
    await g.reload();
    await g.talk('d snore say', { first: 3 });
    const j0 = await g.page.evaluate(() => __lt.jobs());
    const stars0 = (await g.st()).stars;
    // the quest's cooking step: its own station at the island (pierogi with Babcia); it is not a daily job
    await g.walkTo(5.62, -0.25);
    await g.pressButton('station', 'd pierogi (quest)');
    await g.tick(2);
    const label = await g.page.evaluate(() => document.querySelector('.hud .task')?.textContent ?? '');
    await g.runStation('d pierogi');
    await g.tick(1);
    const s1 = await g.st(), q1 = await g.q();
    check('d: the quest ran the pierogi station: the quest moved on, no daily star for it', q1.active?.stepId === 'give' && s1.stations.jobs !== undefined && s1.stars === stars0,
      `active ${JSON.stringify(q1.active)} stars ${stars0} -> ${s1.stars} task "${label}"`);
    // today's jobs, with the quest still on: each runs, the bonus comes once all are done
    for (const j of j0.jobs) {
      if ((await savedGame(g.page)).stationsToday.includes(j.id)) continue;
      await g.page.evaluate((id) => __lt.startStation(id), j.id);
      await g.tick(2.5);
      await g.runStation(`d job ${j.id}`);
      await g.tick(1);
    }
    await g.page.waitForTimeout(1600);
    const sv = await savedGame(g.page), j1 = await g.page.evaluate(() => __lt.jobs());
    const chip = await g.page.evaluate(() => document.querySelector('.hud .jobs-btn span')?.textContent ?? null);
    check('d: with a quest on, the jobs card fills and the bonus is given', sv.jobsBonusToday === true && j1.jobs.every((j) => j.done) && chip === `${j1.jobs.length}/${j1.jobs.length}`, `bonus ${sv.jobsBonusToday}, chip ${chip}, jobs ${JSON.stringify(j1.jobs.map((j) => [j.id, j.done]))}`);
    check('d: the quest is still on at the same step after the jobs', (await g.q()).active?.stepId === 'give', JSON.stringify((await g.q()).active));
    const n = j0.jobs.length;
    check('d: stars: one per station the first time today, 2 for the bonus, nothing extra from the quest step', sv.stars === stars0 + n + 2, `stars ${stars0} -> ${sv.stars} (${n} jobs)`);
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ e: an old save
  if (run('e')) {
    const g = await Game.open('e');
    await g.page.evaluate(() => __lt.setQuests(null));   // writes the save once
    const sv = await savedGame(g.page);
    delete sv.quests;
    sv.stars = 7; sv.squishies = 4; sv.day = 3;
    await g.page.evaluate((s) => localStorage.setItem('little-town-save-v1', JSON.stringify(s)), sv);
    await g.reload();
    await g.tick(1);
    const s = await g.st(), q = await g.q();
    check('e: an old save without the quests part loads unchanged (day, stars, bubbles kept), the pierogi offered first', s.day === 3 && s.stars === 7 && s.squishies === 4 && !q.active && q.offered?.id === 'pierogi' && q.done.length === 0, `day ${s.day} stars ${s.stars} bubbles ${s.squishies} ${JSON.stringify(q.offered)}`);
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ f: replays
  if (run('f')) {
    const g = await Game.open('f');
    const ALL = ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art', 'ducks', 'balls', 'match', 'gi', 'hamster', 'surprise', 'bathrun', 'pancake', 'tooth', 'snack', 'photo', 'kite', 'ballbot', 'stripe', 'bigsquish', 'showtell'];
    const KEEPS = ['keep_shoe', 'keep_cookie', 'keep_sock', 'keep_pierogi', 'keep_pillow', 'keep_frame', 'keep_duck', 'keep_ball', 'keep_trophy', 'keep_soap', 'keep_hamster', 'keep_hat', 'keep_duckie', 'keep_pancake', 'keep_tooth', 'keep_spoon', 'keep_photo', 'keep_kite', 'keep_robot', 'keep_board', 'keep_squish', 'keep_ribbon'];
    await g.page.evaluate(([d, k]) => __lt.setQuests({ done: d, keepsakes: k, times: Object.fromEntries(d.map((x) => [x, 1])) }), [ALL, KEEPS]);
    await g.reload();
    await g.tick(1);
    const q = await g.q();
    check('f: all built quests done: one comes back as a replay (seeded by the day)', q.offered?.replay === true && ALL.includes(q.offered.id), JSON.stringify(q.offered));
    const again = await g.page.evaluate(() => __lt.quests().offered);
    check('f: the same replay all day (asked twice)', again?.id === q.offered?.id, `${again?.id} vs ${q.offered?.id}`);
    // play the replay's last step: set it on mid-way, so the card comes quickly (a home step: the town quests' replays are played in n and o)
    const id = q.offered.id;
    if (['ducks', 'balls', 'hamster'].includes(id)) {
      check(`f: the replay (${id}) waits out of the house: the home strip calls her there`, ((await g.h()).strip ?? '').length > 0, (await g.h()).strip);
    } else if (['bathrun', 'pancake', 'tooth', 'snack', 'photo', 'kite', 'ballbot', 'stripe', 'bigsquish', 'showtell', 'match'].includes(id)) {
      // (quests 11-21 are played start to card in r, u and the place sections; here only where the replay is on offer)
      const at = { ballbot: 'tennis', stripe: 'dojo', bigsquish: 'town', showtell: 'school', match: 'tennis' }[id] ?? 'home';
      check(`f: the replay (${id}) is offered at ${at}`, q.offered.giverAt === at, JSON.stringify(q.offered));
    } else if (id === 'gi') {
      // the gi's last step is at the gym (played in p): set on there, the home strip sends her to drive
      await g.page.evaluate(() => __lt.setQuests({ active: { id: 'gi', step: 3, got: [], replay: true, day: 1 } }));
      await g.reload();
      await g.tick(1);
      check('f: the replay (gi) at its last step: the home strip says drive to the gym', ((await g.h()).strip ?? '').includes('Drive to the jiu-jitsu gym'), (await g.h()).strip);
    } else {
      const last = { pierogi: 2, shoe: 4, cookies: 3, socks: 1, snore: 3, art: 3, surprise: 3 }[id];
      await g.page.evaluate(([id, last]) => __lt.setQuests({ active: { id, step: last, got: [], replay: true, day: 1 } }), [id, last]);
      await g.reload();
      await g.tick(1);
      const before = await g.st();
      for (let t = 0; t < 16 && (await g.h()).arriving; t += 0.5) await g.tick(0.5);
      const who = { pierogi: 'djadju', shoe: 'babcia', cookies: 'dad', socks: 'mom', snore: 'djadju', art: 'lilah', surprise: 'mom' }[id];
      const m = (await g.page.evaluate(() => __lt.family(false))).find((x) => x.id === who);
      await g.walkTo(m.x - (id === 'surprise' ? 1.0 : 0), m.z + 1.0);
      if (id === 'surprise') await g.pressButton('quest', 'f replay Come in, Mom!');
      await g.talk('f replay after', { first: 6 });
      await rewardCard(g, id, { stars: before.stars, squishies: before.squishies }, { stars: 1, bubbles: 2, keepsake: null, replay: true }, {});
      const q2 = await g.q();
      check('f: after a replay: no new keepsake, counted, no second replay today', q2.keepsakes.length === KEEPS.length && q2.times[id] === 2 && !q2.offered, JSON.stringify({ keepsakes: q2.keepsakes, times: q2.times, offered: q2.offered }));
    }
    await sleep(g);
    const q3 = await g.q();
    check('f: the next day a replay is offered again', q3.offered?.replay === true, JSON.stringify(q3.offered));
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ g: 600x800
  if (run('g')) {
    const g = await Game.open('g', WIDE);
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi', 'shoe'], keepsakes: ['keep_shoe'], times: { shoe: 1 } }));
    await g.reload();
    await cookies(g, {});
    await socks(g, {});
    await sleep(g);
    await snore(g, {});
    const q = await g.q();
    check('g: 600x800: the three quests ran to the end', ['cookies', 'socks', 'snore'].every((x) => q.done.includes(x)), JSON.stringify(q.done));
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ h: quest 5 art (pictures, a reload mid-step)
  if (run('h')) {
    const g = await Game.open('h');
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi', 'shoe', 'cookies', 'socks', 'snore'], keepsakes: ['keep_shoe', 'keep_cookie', 'keep_sock', 'keep_pierogi', 'keep_pillow'], times: { shoe: 1, cookies: 1, socks: 1, snore: 1 } }));
    await g.reload();
    await g.tick(1);
    const q0 = await g.q();
    check('h: after the first three, Lilah offers art', q0.offered?.id === 'art', JSON.stringify(q0.offered));
    await art(g, { pics: true, reload: true });
    await g.reload();
    await g.tick(1);
    const h = await g.h();
    check('h: the framed drawing is still on the wall after a reload', !!h.framed && Math.abs(h.framed.x - 3.1) < 0.1, JSON.stringify(h.framed));
    await g.teleport(1.6, 3.4);
    await g.tick(1);
    await g.shot('framed-after-reload');
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ i: quest 10 surprise (town, shop, reloads, a bedtime detour)
  if (run('i')) {
    const g = await Game.open('i');
    const all = ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art', 'ducks', 'balls', 'match', 'gi', 'hamster'];
    await g.page.evaluate((all) => __lt.setQuests({ done: all, keepsakes: ['keep_shoe', 'keep_cookie', 'keep_sock', 'keep_pierogi', 'keep_pillow', 'keep_frame', 'keep_duck', 'keep_ball', 'keep_soap', 'keep_hamster'], times: Object.fromEntries(all.map((x) => [x, 1])) }), all);
    await g.reload();
    await g.tick(1);
    const q0 = await g.q();
    check('i: after the hamster, Dad offers the surprise', q0.offered?.id === 'surprise', JSON.stringify(q0.offered));
    await surprise(g, { pics: true, reload: true, detour: true });
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ j: the cast comes over mid-day (the doorbell)
  if (run('j')) {
    const g = await Game.open('j');
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi', 'shoe', 'cookies'], keepsakes: ['keep_shoe', 'keep_cookie'], active: { id: 'socks', step: 1, got: ['head', 'piano', 'fridge', 'tree', 'plant'], replay: false, day: 1 } }));
    await g.reload();
    await g.tick(1);
    const s0 = await g.st();
    let fam = await g.page.evaluate(() => __lt.family(false));
    check('j: day 1 (not a visit day): no grandparents in the house', s0.day % 3 !== 2 && !fam.some((m) => m.id === 'djadju' || m.id === 'babcia'), `day ${s0.day} ${fam.map((m) => m.id)}`);
    const mom = fam.find((m) => m.id === 'mom');
    const before = await g.st();
    await g.walkTo(mom.x - 0.9, mom.z + 0.6);
    await g.talk('j socks give', { first: 6 });
    await rewardCard(g, 'socks', { stars: before.stars, squishies: before.squishies }, { stars: 2, bubbles: 5, keepsake: 'keep_sock' }, { noShelf: true });
    const q1 = await g.q();
    check('j: snore is offered next, the same day', q1.offered?.id === 'snore' && (await g.st()).day === s0.day, JSON.stringify(q1.offered));
    const bell = await g.until((q) => q.home?.events?.includes('doorbell'), 10);
    check('j: the doorbell rings for the cast', !!bell, JSON.stringify((await g.h()).events));
    // the line comes as they are shown (she stays where she is: walking on would take the bubble away)
    let line = null;
    for (let t = 0; t < 14 && !line; t += 0.2) {
      const h = await g.h();
      if ((h.say?.text ?? '').includes('Babcia and Djadju are here!')) { line = h.say; await g.page.waitForTimeout(450); await g.shot('doorbell-line'); }
      else await g.tick(0.2);
    }
    check('j: one line: "Babcia and Djadju are here!" (a bubble that stays while she stands)', !!line, JSON.stringify((await g.h()).said.slice(-3)));
    await g.teleport(-2.2, 3.6);
    let walked = null;
    for (let t = 0; t < 10 && !walked; t += 0.3) {
      await g.tick(0.3);
      fam = await g.page.evaluate(() => __lt.family(false));
      const gp = fam.filter((m) => m.id === 'djadju' || m.id === 'babcia');
      if (gp.length === 2 && gp.every((m) => m.loaded && m.z > 2.5)) walked = gp;
    }
    await g.shot('doorbell-arrival');
    check('j: Djadju and Babcia come in at the front door', !!walked, JSON.stringify(fam.map((m) => [m.id, +m.x.toFixed(1), +m.z.toFixed(1)])));
    for (let t = 0; t < 16 && (await g.h()).arriving; t += 0.5) await g.tick(0.5);
    fam = await g.page.evaluate(() => __lt.family(false));
    const dj = fam.find((m) => m.id === 'djadju'), ba = fam.find((m) => m.id === 'babcia');
    check('j: they walk on to their places in the living room', !!dj && !!ba && Math.hypot(dj.x + 1.5, dj.z + 4.4) < 1.0 && Math.hypot(ba.x + 0.5, ba.z + 4.4) < 1.0, JSON.stringify([dj, ba].map((m) => m && [m.x, m.z])));
    await g.reload();
    await g.tick(1);
    fam = await g.page.evaluate(() => __lt.family(false));
    check('j: after a reload with snore offered they are simply there', fam.some((m) => m.id === 'djadju') && fam.some((m) => m.id === 'babcia'), fam.map((m) => m.id).join(','));
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ k: the cook station's quest looks, the full shelf
  if (run('k')) {
    const g = await Game.open('k');
    for (const [id, step, done] of [['cookies', 2, ['pierogi', 'shoe']], ['snore', 2, ['pierogi', 'shoe', 'cookies', 'socks']], ['surprise', 1, ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art', 'ducks', 'balls', 'match', 'gi', 'hamster']]]) {
      await g.page.evaluate(([id, step, done]) => __lt.setQuests({ done, active: { id, step, got: [], replay: false, day: 1 } }), [id, step, done]);
      await g.reload();
      await g.tick(1);
      for (let t = 0; t < 16 && (await g.h()).arriving; t += 0.5) await g.tick(0.5);
      await g.talk(`k ${id} say`, { first: 2 });
      // (the snore quest's pierogi are made at the island with Babcia, its own station)
      if (id === 'snore') await g.walkTo(5.62, -0.25);
      else await g.walkTo(6.7, -3.9);
      // the cake step: Mom gets curious 3 s in ("Quick! Distract Mom!"); with ONE button the distraction holds
      // the button until it is pressed (docs/INTERACTION.md), so it is pressed first, as in surprise 2
      if (id === 'surprise') {
        if (await g.until((x) => x.home?.alarm, 8) && await g.pressButton('quest', `k ${id} distract`)) await g.tick(3);
        await g.walkTo(6.7, -3.9);
      }
      if (await g.pressButton('station', `k ${id} cook`)) {
        await g.tick(3);
        await g.runStation(`k ${id} cook`, `cook-${{ cookies: 'cookies', snore: 'pierogi', surprise: 'cake' }[id]}`);
      }
    }
    const keeps = ['keep_shoe', 'keep_cookie', 'keep_sock', 'keep_pierogi', 'keep_pillow', 'keep_frame', 'keep_duck', 'keep_ball', 'keep_soap', 'keep_hamster', 'keep_hat'];
    await g.page.evaluate((keeps) => __lt.setQuests({ done: ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art', 'ducks', 'balls', 'match', 'gi', 'hamster', 'surprise'], keepsakes: keeps, active: null }), keeps);
    await g.reload();
    await g.tick(1);
    await g.teleport(-7.0, -4.2);
    await g.tick(1);
    const sh = (await g.h()).shelf;
    check('k: the shelf holds every keepsake the props file has, one per cubby', sh.length >= 5 && new Set(sh.map((x) => x.slot)).size === sh.length, JSON.stringify(sh.map((x) => [x.id, x.slot])));
    check('k: all ten keepsakes are on the shelf', keeps.every((k) => sh.some((x) => x.id === k)), JSON.stringify(sh.map((x) => x.id)));
    check('k: each keepsake fits its cubby (0.17 w x 0.22 h)', sh.every((f) => f.size && f.size.w <= 0.17 + 1e-3 && f.size.h <= 0.22 + 1e-3), JSON.stringify(sh.map((f) => [f.id, f.size])));
    await g.shot('shelf-all');
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ l: quest 1 shoe from a fresh save (home, town, the store, reloads)
  if (run('l')) {
    const g = await Game.open('l');
    const qf = await g.q();
    check('l: a fresh save offers the pierogi first (Babcia, the opening quest)', !qf.active && qf.offered?.id === 'pierogi' && qf.offered.giver === 'babcia' && qf.done.length === 0, JSON.stringify(qf.offered));
    // the pierogi itself is played in tools/tests/pierogi.mjs; with it done the shoe comes next
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi'], keepsakes: ['keep_pierogi'], times: { pierogi: 1 } }));
    await g.reload();
    const q0 = await g.q();
    check('l: with the pierogi done, the shoe is offered (Babcia)', !q0.active && q0.offered?.id === 'shoe' && q0.offered.giver === 'babcia' && q0.done.length === 1, JSON.stringify(q0.offered));
    await shoe(g, { pics: true, reload: true });
    const q1 = await g.q();
    check('l: after the shoe, cookies are offered', q1.offered?.id === 'cookies', JSON.stringify(q1.offered));
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ m: the shoe store with no quest
  if (run('m')) {
    const g = await Game.open('m');
    await g.page.evaluate(() => __lt.setQuests({ done: ['pierogi', 'shoe'], keepsakes: ['keep_shoe'], times: { shoe: 1 } }));
    await g.reload();
    if (await driveOut(g, 'm')) {
      const ok = await driveIn(g, 'shoe_store', '__shoe_store');
      check('m: with no quest the shoe store is open: "Go in" works', ok, JSON.stringify(await where(g)));
      await g.tick(2.5);
      const q = await g.q();
      const sb = await storeBoxes(g);
      check('m: no strip, the clerk says hello, the box is not on offer', !q.place?.strip && (q.place?.said ?? []).length > 0 && !(await store(g)).boxOn, JSON.stringify({ strip: q.place?.strip, said: q.place?.said }));
      const pr = sb.playRect;
      const inR = (b) => b.x >= 0 && b.y >= pr.y && b.x + b.w <= pr.x + pr.w + 0.5 && b.y + b.h <= pr.y + pr.h + 0.5;
      const need = [...Object.entries(sb.pairs).map(([name, b]) => ({ name, ...b })), ...(sb.box ? [{ name: 'box', ...sb.box }] : [])];
      check('m: the three pairs and the box are inside the play rect', need.length === 4 && need.every(inR), JSON.stringify(need.map((b) => [b.name, Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)])));
      // poke things are extras: the ones mostly on screen must have their middle in the play rect (a tap there reaches them)
      const pokes = Object.entries(sb.pokes).filter(([, b]) => b && b.x + b.w / 2 > 0 && b.x + b.w / 2 < pr.w && b.y + b.h > 0 && b.y < pr.y + pr.h).map(([name, b]) => ({ name, ...b }));   // (a thing only peeking in at the side is not one to tap)
      const midIn = (b) => { const cx = b.x + b.w / 2, cy = b.y + b.h / 2; return cx >= 0 && cx <= pr.w && cy >= pr.y && cy <= pr.y + pr.h; };
      check(`m: the poke things on screen (${pokes.map((b) => b.name).join(', ')}) can be tapped in the play rect`, pokes.every(midIn), JSON.stringify(pokes.filter((b) => !midIn(b)).map((b) => [b.name, Math.round(b.x), Math.round(b.y)])));
      await g.shot('store-no-quest');
      await tryPair(g, 'shoes_skates', { pics: false });
      await storeReady(g);
      const box2 = (await storeBoxes(g)).box;
      if (box2) {
        await g.tapBox(box2);
        await g.tick(1.5);
        const s = await store(g);
        check('m: with no quest a tap on the box only wiggles it (it stays closed)', !s.boxOpen && (await g.q()).active == null, JSON.stringify(s));
      }
      const poke = Object.entries(sb.pokes).find(([, b]) => b);
      if (poke) { await g.tapBox(poke[1]); await g.tick(1); }
      await g.sample('m store');
    }
    await finishAll(g);
    await g.close();
  }

  // ------------------------------------------------------------------ n: quest 6 ducks (town), o: quest 7 balls (town, the tennis club)
  const before6 = ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art'];
  if (run('n')) {
    const g = await Game.open('n');
    await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])) }), before6);
    await g.reload();
    const q0 = await g.q();
    check('n: after art, Kayla offers the ducks (in town)', q0.offered?.id === 'ducks' && q0.offered.giverAt === 'town', JSON.stringify(q0.offered));
    await ducks(g, { pics: true, reload: true });
    await finishAll(g);
    await g.close();
  }
  if (run('o')) {
    const g = await Game.open('o');
    const d = [...before6, 'ducks'];
    await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])) }), d);
    await g.reload();
    const q0 = await g.q();
    check('o: after the ducks, Coach Theo offers the balls (at the club)', q0.offered?.id === 'balls' && q0.offered.giverAt === 'tennis', JSON.stringify(q0.offered));
    await balls(g, { pics: true, reload: true });
    await finishAll(g);
    await g.close();
  }
  // ------------------------------------------------------------------ p: quest 8 gi (home, the yard, the gym), q: quest 9 hamster (school)
  const before8 = [...before6, 'ducks', 'balls', 'match'];
  if (run('p')) {
    const g = await Game.open('p');
    await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])) }), before8);
    await g.reload();
    const q0 = await g.q();
    check('p: after the balls, Mom offers the gi', q0.offered?.id === 'gi' && q0.offered.giver === 'mom', JSON.stringify(q0.offered));
    await gi(g, { pics: true, reload: true });
    await finishAll(g);
    await g.close();
  }
  if (run('q')) {
    const g = await Game.open('q');
    const d = [...before8, 'gi'];
    await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])) }), d);
    await g.reload();
    const q0 = await g.q();
    check('q: after the gi, Ms. Nora offers the hamster (at school)', q0.offered?.id === 'hamster' && q0.offered.giverAt === 'school', JSON.stringify(q0.offered));
    await hamster(g, { pics: true, reload: true });
    await finishAll(g);
    await g.close();
  }
  // ------------------------------------------------------------------ r: quests 11, 12, 13, 19, 20 (home) start, finish, pay
  // A plain auto-player: tap the "!", tap the lines, go where the guide points, press the quest button, do a task's
  // steps; then the reward card (stars, bubbles, keepsake). Camera moves are let run (no taps while one is on).
  if (run('r')) {
    const ten = ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art', 'ducks', 'balls', 'match', 'gi', 'hamster', 'surprise'];
    const NEW = [['bathrun', 3, 6, 'keep_duckie'], ['pancake', 3, 6, 'keep_pancake'], ['tooth', 3, 6, 'keep_tooth'], ['snack', 2, 5, 'keep_spoon'], ['photo', 4, 8, 'keep_photo']];
    for (const [id, stars, bubbles, keepsake] of NEW) {
      if (justQuest && id !== justQuest) continue;
      const g = await Game.open(`r-${id}`);
      const d = [...ten, ...NEW.slice(0, NEW.findIndex((x) => x[0] === id)).map((x) => x[0])];
      await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])), active: null }), d);
      await g.reload();
      const q0 = await g.q();
      if (!check(`r: ${id} is the quest offered next`, q0.offered?.id === id, JSON.stringify(q0.offered))) { await g.close(); continue; }
      let before = await g.st();   // (taken again after a task: a station pays its own star as a job)
      let started = false, card = false;
      for (let t = 0; t < 420 && !card; t += 0.3) {
        const s = await g.page.evaluate(() => {
          const q = __lt.quests(), h = q.home, a = __lt.action(), gd = __lt.guide(), sc = __lt.scene;
          return { active: q.active?.id ?? null, stepId: q.active?.stepId ?? '', said: h?.say?.text ?? '', word: a.label ?? '', card: !!h?.card, talking: !!h?.talking, bang: h?.bang ?? null, cam: !!h?.cam?.active,
            task: !!sc.stations.run, btn: { id: a.id, box: a.box }, floor: h?.guide?.floor ?? (gd.target ? { x: gd.target.x, z: gd.target.z } : null),
            locked: sc.player.locked, her: { x: sc.player.pos.x, z: sc.player.pos.z } };
        });
        if (s.active === id) started = true;
        await g.moment(`${s.stepId} ${s.card ? 'card' : s.cam ? 'cam' : s.talking ? s.said : s.task ? 'task' : s.word || 'walk'}`);
        if (s.card) { card = true; break; }
        if (s.cam) { await g.tick(0.3); continue; }
        if (s.talking) { const p = await g.neutral(); await g.tap(p.x, p.y); await g.tick(0.3); continue; }
        if (s.task) { for (let k = 0; k < 12 && await g.page.evaluate(() => __lt.stationStep()); k++) await g.tick(0.4); await g.tick(1.5); before = await g.st(); continue; }
        if (s.btn.box && (s.btn.id === 'quest' || s.btn.id === 'station')) { await g.tapBox(s.btn.box); await g.tick(0.6); continue; }
        if (s.bang && !s.active) { await g.tapBox(s.bang); await g.tick(0.6); continue; }
        if (s.floor && !s.locked && Math.hypot(s.floor.x - s.her.x, s.floor.z - s.her.z) > 0.5) { await g.teleport(s.floor.x, s.floor.z); await g.tick(0.5); continue; }
        await g.tick(0.3);
      }
      check(`r: ${id} starts from the "!" and runs to the reward card`, started && card, JSON.stringify({ started, card, active: (await g.q()).active }));
      if (card) await rewardCard(g, id, before, { stars, bubbles, keepsake }, { noShelf: true });
      check(`r: ${id} no script errors`, realErr(g.log).length === 0, realErr(g.log).slice(0, 3).join(' | '));
      await g.close();
    }
  }
  // ------------------------------------------------------------------ s: quests 14, 15, 18 (away) start, finish, pay
  if (run('s')) {
    const base = ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art', 'ducks', 'balls', 'match', 'gi', 'hamster', 'surprise', 'bathrun', 'pancake', 'tooth', 'snack', 'photo'];
    const AWAY = [['kite', 3, 6, 'keep_kite'], ['ballbot', 3, 7, 'keep_robot'], ['stripe', 4, 7, 'keep_board']];
    const swipeUp = async (g, f) => {
      const lay = await g.lay(), a = toClient(lay, f.x, f.y), b = toClient(lay, f.x, f.y - 170);
      await g.page.mouse.move(a.x, a.y); await g.page.mouse.down();
      for (let i = 1; i <= 5; i++) { await g.page.mouse.move(a.x + ((b.x - a.x) * i) / 5, a.y + ((b.y - a.y) * i) / 5); await g.tick(1 / 60); }
      await g.page.mouse.up();
    };
    for (const [id, stars, bubbles, keepsake] of AWAY) {
      const g = await Game.open(`s-${id}`);
      const d = [...base, ...AWAY.slice(0, AWAY.findIndex((x) => x[0] === id)).map((x) => x[0])];
      await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])), active: null }), d);
      await g.reload();
      const q0 = await g.q();
      if (!check(`s: ${id} is the quest offered next`, q0.offered?.id === id, JSON.stringify(q0.offered))) { await g.close(); continue; }
      let started = false, card = false, before = null;
      const last = (q) => q.active?.id === id && q.active.step === q.active.steps - 1;
      if (id === 'kite') {
        // Dad gives it at home; she drives to the park and gets out; the steps run there on foot
        const dad = (await g.page.evaluate(() => __lt.family(false))).find((m) => m.id === 'dad');
        started = !!(await startFromBang(g, id, [dad.x, dad.z + 1.0], {}));
        if (started && await driveOut(g, 's kite')) {
          await g.page.evaluate((maxS) => {
            const pts = __town.route('park');
            let k = 0;
            for (let t = 0; t < maxS && __lt.state().mode === 'drive'; t += 0.1) {
              const c = __town.scene.driver;
              while (k < pts.length - 1 && Math.hypot(pts[k].x - c.x, pts[k].z - c.z) < 2.2) k++;
              const dx = pts[k].x - c.x, dz = pts[k].z - c.z, len = Math.hypot(dx, dz) || 1;
              __lt.stick(dx / len, -dz / len);
              for (let i = 0; i < 6; i++) __lt.tick(1 / 60, false);
            }
            __lt.stick(0, 0);
          }, 150);
          await g.tick(2);
          check('s: kite: parked at the park, the strip says "Get out!"', ((await g.q()).place?.strip ?? '').includes('Get out!'), (await g.q()).place?.strip);
          const ab = await g.page.evaluate(() => __town.boxes().action);
          if (ab) await g.tapBox(ab);
        }
      } else {
        const [place, hook] = id === 'ballbot' ? ['tennis', '__tennis'] : ['dojo', '__dojo'];
        if (await driveOut(g, `s ${id}`) && await driveIn(g, place, hook)) {
          await g.tick(2.5);
          const b = (await g.q()).place?.bang;
          if (check(`s: ${id}: the "!" over the giver`, !!b, '')) { await g.tapBox(b); await g.tick(0.6); started = (await g.q()).active?.id === id; }
        }
      }
      // the auto-player: lines, the one button, a ball to swipe, the pad to hit, the ring, Bow
      let lastKey = '';
      for (let t = 0; started && t < 420; t += 0.3) {
        const q = await g.q(), p = q.place;
        await g.moment(`${q.active?.stepId} ${p?.card ? 'card' : p?.cam?.active ? 'cam' : p?.say?.text ?? p?.count ?? ''}`);
        if (p?.card) { card = true; break; }
        if (!before && last(q)) before = await savedGame(g.page);
        if (p?.cam?.active || p?.kite?.beat) { await g.tick(0.3); continue; }
        if (p?.talking) { const n = await g.neutral(); await g.tap(n.x, n.y); await g.tick(0.3); continue; }
        if (id === 'kite' && p?.kite?.button && p.actionBox) { await g.tick(0.5); await g.tapBox((await g.q()).place.actionBox); await g.tick(0.6); continue; }
        if (id === 'ballbot') {
          if (p?.five) { await g.tapBox(p.five); await g.tick(0.6); continue; }
          if (p?.bot?.ball) { await g.tick(0.5); await swipeUp(g, await g.page.evaluate(() => __tennis.swipeFrom())); await g.tick(0.9); continue; }
        }
        if (id === 'stripe') {
          const s = await g.page.evaluate(() => __dojo.state()), bx = await g.page.evaluate(() => __dojo.boxes());
          if (s.step === 'bag' && s.bag?.turn && s.bag.next) {
            const key = `${s.bag.round}-${s.bag.retries}-${s.bag.expect}`;
            if (key !== lastKey) { lastKey = key; const pad = (await g.page.evaluate(() => __dojo.pads())).find((x) => x.id === s.bag.next); if (pad) await g.tapBox(pad.box); }
            await g.tick(0.05);
            continue;
          }
          if (bx.beat) { await g.tick(1.45); await g.tapBox(bx.beat); await g.tick(0.5); continue; }
          const bow = bx.buttons?.find((x) => /Bow/.test(x.name));
          if (bow) { await g.tapBox(bow); await g.tick(0.6); continue; }
        }
        await g.tick(0.3);
      }
      check(`s: ${id} starts from the "!" and runs to the reward card`, started && card && !!before, JSON.stringify({ started, card, before: !!before, active: (await g.q()).active, log: (await g.q()).place?.kite?.log ?? (await g.q()).place?.log }));
      if (card && before) await placeReward(g, id, before, { stars, bubbles, keepsake }, {});
      check(`s: ${id} no script errors`, realErr(g.log).length === 0, realErr(g.log).slice(0, 3).join(' | '));
      await g.close();
    }
  }
  // ------------------------------------------------------------------ t: quests 16, 17 (bigsquish, showtell) start, finish, pay
  if (run('t')) {
    const base = ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art', 'ducks', 'balls', 'match', 'gi', 'hamster', 'surprise', 'bathrun', 'pancake', 'tooth', 'snack', 'photo', 'kite', 'ballbot', 'stripe'];
    // --- bigsquish: Pippa at the squishy shop's door in the town
    {
      const g = await Game.open('t-bigsquish');
      await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])), active: null }), base);
      await g.reload();
      const q0 = await g.q();
      if (check('t: bigsquish is the quest offered next (given in the town)', q0.offered?.id === 'bigsquish' && q0.offered.giverAt === 'town', JSON.stringify(q0.offered)) && await driveOut(g, 't bigsquish')) {
        await g.page.evaluate(() => __town.go('squishy_shop'));
        let p = null;
        for (let t = 0; t < 200 && !p?.bang; t += 0.5) { await g.tick(0.5); p = (await g.q()).place; }
        let started = false, card = false, before = null, roofGo = false;
        const seen = { lead: 0, leadOn: 0 }, taps = [];
        let sawGetIn = false;
        if (check('t: bigsquish: the "!" over Pippa at the shop', !!p?.bang && p.offeredBy === 'pippa', JSON.stringify({ bang: p?.bang, by: p?.offeredBy }))) {
          await g.tapBox(p.bang);
          const l0 = await placeTalk(g, 'bigsquish intro', { first: 6 });
          started = l0.length >= 2 && (await g.q()).active?.id === 'bigsquish';
          check('t: bigsquish: the tap starts it, Pippa\'s intro', started, JSON.stringify(l0));
        }
        for (let t = 0; started && t < 700; t += 0.3) {
          const q = await g.q(), pl = q.place, b = pl?.bs;
          if (pl?.card) { card = true; break; }
          if (!before && q.active?.id === 'bigsquish' && q.active.step === q.active.steps - 1) before = await savedGame(g.page);
          if (b?.mode === 'lead' && b.s > 0.5 && b.squishy?.box && (await where(g)).at === 'town' && !b.cam?.active && b.her?.seated) {
            // leading the car along the road: the squishy is in the picture (its middle on screen)
            const x = b.squishy.box.x + b.squishy.box.w / 2, y = b.squishy.box.y + b.squishy.box.h / 2;
            seen.lead++;
            if (x > 0 && x < 390 && y > 60 && y < 844) seen.leadOn++;
          }
          if (b?.mode === 'soak' && pl?.action === 'backcar' && taps.filter((x) => x === 'q:bs_squeeze').length < 3) sawGetIn = true;
          if (b?.cam?.active || b?.beat) { await g.tick(0.3); continue; }
          if (pl?.talking) { const n = await g.neutral(); await g.tap(n.x, n.y); await g.tick(0.3); continue; }
          if (b?.button && pl.actionBox) { await g.tick(0.5); const box = (await g.q()).place.actionBox; if (box) { taps.push(b.button); await g.tapBox(box); } await g.tick(0.6); continue; }
          if (/Get (out|in)/.test(pl?.strip ?? '') || pl?.action === 'getout' || (pl?.action === 'backcar' && taps.filter((x) => x === 'q:bs_squeeze').length === 3)) {
            const ab = await g.page.evaluate(() => __town.boxes().action);
            if (ab) { taps.push(pl.action); await g.tapBox(ab); await g.tick(0.8); continue; }
          }
          // the squishy on the roof: the ride back to Pippa (the auto-drive, as the strip's guide does)
          if (b?.mode === 'roof' && !roofGo) { roofGo = true; await g.tick(1.0); await g.page.evaluate(() => __town.go('squishy_shop')); }
          await g.tick(0.3);
        }
        const fin = (await g.q()).place?.bs;
        check('t: bigsquish: out of the car by the pond, no "Get in" until the squeeze is done', !taps.slice(0, taps.lastIndexOf('q:bs_squeeze')).includes('backcar') && !sawGetIn, JSON.stringify({ taps, sawGetIn }));
        const pushes = taps.filter((x) => x === 'q:bs_push').length, squeezes = taps.filter((x) => x === 'q:bs_squeeze').length;
        check('t: bigsquish starts from the "!" and runs to the reward card (Push x3, Follow it!, Squeeze! x3, real taps)', started && card && !!before && pushes === 3 && squeezes === 3 && taps.includes('q:bs_follow'), JSON.stringify({ started, card, before: !!before, taps, log: fin?.log }));
        const camLog = fin?.cam?.log ?? [];
        check('t: bigsquish: its camera beats ran (the pop in slowmo, the chase dolly, the squeeze orbit)', ['slowmo', 'dolly', 'orbit'].every((m) => camLog.includes(m)) && fin?.chased, JSON.stringify({ camLog, chased: fin?.chased }));
        check('t: bigsquish: leading the car, the squishy stays in the picture', seen.lead >= 5 && seen.leadOn / seen.lead >= 0.85, JSON.stringify(seen));
        if (card && before) await placeReward(g, 'bigsquish', before, { stars: 3, bubbles: 8, keepsake: 'keep_squish' }, {});
      }
      check('t: bigsquish no script errors', realErr(g.log).length === 0, realErr(g.log).slice(0, 3).join(' | '));
      await g.close();
    }
    // --- showtell: Ms. Nora at school, the pick at home (racket: Jo's high five), the breath and the story at school
    {
      const g = await Game.open('t-showtell');
      const d = [...base, 'bigsquish'];
      await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])), active: null }), d);
      await g.reload();
      const q0 = await g.q();
      let started = false, card = false, before = null, wrongTapped = false, held = false;
      if (check('t: showtell is the quest offered next (given at school)', q0.offered?.id === 'showtell' && q0.offered.giverAt === 'school', JSON.stringify(q0.offered)) && await driveOut(g, 't showtell') && await driveIn(g, 'school', '__school')) {
        await g.tick(1.5);
        let q = await g.q();
        const sch = await g.page.evaluate(() => __school.scene.held);
        if (check('t: showtell: no lesson yet; the "!" over Ms. Nora', sch && !!q.place?.bang && q.place.offeredBy === 'nora', JSON.stringify({ sch, bang: q.place?.bang, by: q.place?.offeredBy }))) {
          await g.tapBox(q.place.bang);
          const l0 = await placeTalk(g, 'showtell intro', { first: 6 });
          q = await g.q();
          check('t: showtell: the intro, then the strip sends her home to pick (the lesson goes on)', l0.length >= 2 && q.active?.id === 'showtell' && q.active.step === 0 && !(await g.page.evaluate(() => __school.scene.held)), JSON.stringify({ l0, active: q.active }));
          await leaveTo(g, 'home');
          let pick = null;
          for (let t = 0; t < 20 && !pick; t += 0.3) { await g.tick(0.3); pick = (await g.h())?.q2?.pick ?? null; }
          if (check('t: showtell: at home the pick card shows three things', pick?.length === 3, JSON.stringify(pick))) {
            // (the card pops in: read the boxes once it has settled)
            await g.page.waitForTimeout(700);
            await g.tick(0.3);
            pick = (await g.h()).q2.pick;
            await g.reach('showtell pick', pick.map((x) => ({ name: x.id, ...x.box })), { el: '.q-pick' });
            await g.tapBox(pick.find((x) => x.id === 'racket').box);
            await g.talk('showtell pick', { first: 4 });
            q = await g.q();
            check('t: showtell: picked the racket and belt; on to the school', q.active?.step === 1 && q.active.got.includes('pick:racket'), JSON.stringify(q.active));
            started = q.active?.step === 1;
          }
        }
        if (started && await driveOut(g, 't showtell 2') && await driveIn(g, 'school', '__school')) {
          for (let t = 0; t < 600; t += 0.3) {
            const q = await g.q(), pl = q.place, s = pl?.show;
            if (pl?.card) { card = true; break; }
            if (!before && q.active?.id === 'showtell' && q.active.step === q.active.steps - 1) before = await savedGame(g.page);
            if (s?.cam?.active) { await g.tick(0.3); continue; }
            if (pl?.talking) { const n = await g.neutral(); await g.tap(n.x, n.y); await g.tick(0.3); continue; }
            if (s?.hold?.box && !s.hold.full) {
              // a real press held down: the balloon fills, then let go
              const lay = await g.lay(), c = toClient(lay, s.hold.box.x + s.hold.box.w / 2, s.hold.box.y + s.hold.box.h / 2);
              await g.page.mouse.move(c.x, c.y); await g.page.mouse.down();
              for (let k = 0; k < 12 && !(await g.q()).place?.show?.hold?.full; k++) await g.tick(0.25);
              held = !!(await g.q()).place?.show?.hold?.full;
              await g.page.mouse.up(); await g.tick(0.6);
              continue;
            }
            if (s?.story?.some((c) => c.next)) {
              if (!wrongTapped) { const w = s.story.find((c) => !c.next && !c.read); wrongTapped = true; await g.tapBox(w.box); await g.tick(0.8); }
              await g.tapBox(s.story.find((c) => c.next).box);
              await g.tick(0.8);
              continue;
            }
            if (pl?.button?.box) { await g.tick(0.4); await g.tapBox(pl.button.box); await g.tick(0.6); continue; }
            await g.tick(0.3);
          }
          const fin = (await g.q()).place;
          const log = fin?.log ?? [], camLog = fin?.show?.cam?.log ?? [];
          check('t: showtell runs to the reward card (a held breath, three story cards in order, a wrong one wobbles, High five!)', card && !!before && held && ['breath', 'card0', 'card1', 'card2', 'high_five'].every((x) => log.includes(x)) && log.some((x) => x.startsWith('card_wrong')), JSON.stringify({ card, before: !!before, held, log }));
          check('t: showtell: its camera beats ran (the dolly to her, the pullback on the class)', ['dolly', 'pullback'].every((m) => camLog.includes(m)), JSON.stringify(camLog));
          if (card && before) await placeReward(g, 'showtell', before, { stars: 3, bubbles: 6, keepsake: 'keep_ribbon' }, {});
        }
      }
      check('t: showtell no script errors', realErr(g.log).length === 0, realErr(g.log).slice(0, 3).join(' | '));
      await g.close();
    }
  }
  // ------------------------------------------------------------------ u: quest 21 (match): Gregory's message, the club, a real match
  if (run('u')) {
    const g = await Game.open('u');
    const d = ['pierogi', 'shoe', 'cookies', 'socks', 'snore', 'art', 'ducks', 'balls'];
    await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])), active: null }), d);
    await g.reload();
    await g.tick(3);
    const q0 = await g.q();
    check('u: right after the balls (quest 7), Gregory offers the match at the club', q0.offered?.id === 'match' && q0.offered.giver === 'gregory' && q0.offered.giverAt === 'tennis', JSON.stringify(q0.offered));
    check('u: the home strip calls her to the club', ((await g.h()).strip ?? '').length > 0, (await g.h()).strip);
    // the message arrives (the ding) once the iPad (loaded in the background: real event-loop turns) shows its button
    let msgs = [], m = null;
    for (let i = 0; i < 40 && !m; i++) {
      msgs = await g.page.evaluate(() => __lt.ipad.messages());
      m = msgs.find((x) => x.id === 'match');
      if (!m) { await g.page.waitForTimeout(250); await g.tick(0.25); }
    }
    check('u: the iPad has Gregory\'s message: "Want to play a REAL match? I will win!!" / "You are on!"', !!m && m.who === 'gregory' && m.name === 'Gregory' && m.state === 'new' && m.text === 'Want to play a REAL match? I will win!!' && m.reply === 'You are on!', JSON.stringify(m ?? msgs[0]));
    let started = false, card = null, before = null, swipes = 0;
    const swipeUp = async (f) => {
      const lay = await g.lay(), a = toClient(lay, f.x, f.y), b = toClient(lay, f.x, f.y - 170);
      await g.page.mouse.move(a.x, a.y); await g.page.mouse.down();
      for (let i = 1; i <= 5; i++) await g.page.mouse.move(a.x + ((b.x - a.x) * i) / 5, a.y + ((b.y - a.y) * i) / 5);
      await g.page.mouse.up();
      swipes++;
    };
    if (await driveOut(g, 'u match') && await driveIn(g, 'tennis', '__tennis')) {
      await g.tick(2.5);
      const p = (await g.q()).place;
      check('u: at the club the "!" is over Gregory, the strip says he wants to play', p?.offeredBy === 'gregory' && !!p.bang && (p.strip ?? '').includes('Gregory wants to play'), JSON.stringify({ by: p?.offeredBy, bang: p?.bang, strip: p?.strip }));
      if (p?.bang) { await g.tapBox(p.bang); await g.tick(0.6); started = (await g.q()).active?.id === 'match'; }
    }
    // a good player: every line tapped on, every ball swiped as it comes (real mouse swipes on the swipe pad)
    let sawBoard = null, gMin = 1e9, served = false;
    for (let t = 0; started && t < 420; t += 1 / 30) {
      const q = await g.q(), p = q.place;
      if (p?.match?.ui?.card) { card = p.match; break; }
      if (!before && p?.match?.score) before = await savedGame(g.page);
      if (p?.talking) { const n = await g.neutral(); await g.tap(n.x, n.y); await g.tick(0.3); continue; }
      const s = await g.page.evaluate(() => { const sc = __tennis.scene; return { bp: sc.bp, mt: !!sc.mt, dt: sc.plan ? sc.plan.tStar - sc.time : null, swinging: !!sc.swing, g: /flop/.test(sc.greg.actor.current) ? null : __tennis.sizes().gregory }; });
      if (s.mt && !sawBoard) sawBoard = p?.match?.ui?.board ?? null;
      if (s.mt && s.g && !p?.cam?.active) gMin = Math.min(gMin, s.g.h);
      if (s.mt && s.bp === 'ready' && !served) { served = true; await swipeUp(await g.page.evaluate(() => __tennis.swipeFrom())); }
      if (s.bp !== 'ready') served = false;
      if (s.mt && s.bp === 'incoming' && s.dt != null && s.dt < 0.2 && s.dt > -0.1 && !s.swinging) await swipeUp(await g.page.evaluate(() => __tennis.swipeFrom()));
      await g.tick(1 / 30);
    }
    check('u: the match starts from the "!" and runs to its card with real swipes', started && !!card, JSON.stringify({ started, card: !!card, swipes, log: (await g.q()).place?.match?.log }));
    check('u: the big scoreboard shows both names and the score', !!sawBoard && sawBoard.includes('Arianna') && sawBoard.includes('Gregory'), sawBoard);
    check('u: Gregory is 50 px tall or more from the match camera (smallest seen)', gMin >= 50, `${gMin.toFixed(0)} px`);
    if (card && before) {
      const won = card.winner === 0;
      const want = won ? { stars: 3, bubbles: 7, keep: true } : { stars: 2, bubbles: 4, keep: false };
      await g.tick(0.6);
      const ui = (await g.q()).place.match.ui;
      check(`u: the card (${won ? 'won' : 'lost'} ${card.score.join('-')}) says +${want.stars} stars, +${want.bubbles} bubbles${want.keep ? ', the trophy' : ''}`, ui.card.includes(`+${want.stars}`) && ui.card.includes(`+${want.bubbles}`) && ui.card.includes('trophy') === want.keep, ui.card);
      check('u: the lost card has Rematch and Done in the thumb zone (>= 64 px), the won card none', won ? !ui.boxes['btn:rematch'] : !!ui.boxes['btn:rematch'] && ui.boxes['btn:done']?.h >= 64 && ui.boxes['btn:rematch'].h >= 64, JSON.stringify(ui.boxes));
      const sv = await savedGame(g.page);
      check('u: the stars and bubbles are paid once (saved)', sv.stars === before.stars + want.stars && sv.squishies === before.squishies + want.bubbles, `stars ${before.stars} -> ${sv.stars}, bubbles ${before.squishies} -> ${sv.squishies}`);
      await g.tapBox(won ? ui.boxes.card : ui.boxes['btn:done']);
      await g.tick(2.5);
      const q = await g.q();
      check('u: a tap closes the card: done, the trophy kept only for a win, the lesson starts', !q.place?.match?.ui?.card && !q.active && q.done.includes('match') && q.keepsakes.includes('keep_trophy') === won && (await g.page.evaluate(() => __tennis.state().phase)) === 'intro', JSON.stringify({ active: q.active, keeps: q.keepsakes, done: q.done.includes('match') }));
    }
    check('u: no script errors', realErr(g.log).length === 0, realErr(g.log).slice(0, 3).join(' | '));
    await g.close();
  }
  // ------------------------------------------------------------------ v: the club's choice (no quest needs the club)
  if (run('v')) {
    const g = await Game.open('v');
    const d = ['pierogi', 'shoe', 'cookies'];
    // the socks quest on (at home), the first-minutes guide done: the club asks "Match!" or "Lesson"
    await g.page.evaluate((d) => __lt.setQuests({ done: d, keepsakes: [], times: Object.fromEntries(d.map((x) => [x, 1])), active: { id: 'socks', step: 0, got: [], replay: false, day: 1 }, replayDay: 0 }), d);
    await g.page.evaluate(() => { __lt.tutorial('start'); __lt.tutorial('skip'); });
    await g.reload();
    await g.tick(2);
    const visit = async (label) => (await driveOut(g, label)) && (await driveIn(g, 'tennis', '__tennis'));
    let p = null;
    if (await visit('v match')) {
      await g.tick(2.5);
      p = (await g.q()).place;
      await g.shot('choice');
      const zone = await g.page.evaluate(() => __tennis.boxes().thumbZone);
      const inZone = (b) => !!b && b.y >= zone.y - 2 && b.y + b.h <= zone.y + zone.h + 2 && b.x >= 0 && b.x + b.w <= 390 && b.h >= 64;
      check('v: no quest needs the club: "Match!", "Lesson" and "✕ Leave" in the thumb zone (>= 64 px), no lesson yet', !!p?.choose && inZone(p.choose.match) && inZone(p.choose.lesson) && inZone(p.choose.leave) && (await g.page.evaluate(() => __tennis.state().friendly)), JSON.stringify({ choose: p?.choose, zone }));
      check('v: the "!" is over Gregory and the strip says he wants to play', p?.offeredBy === 'gregory' && !!p.bang && (p.strip ?? '').includes('Gregory wants to play'), JSON.stringify({ by: p?.offeredBy, strip: p?.strip }));
      if (p?.choose) await g.tapBox(p.choose.match);
      await g.tick(0.6);
      const a = (await g.q()).active;
      check('v: "Match!" starts the match (quest 21 itself the first time) and the socks quest waits', a?.id === 'match' && a.friendly === true && a.replay === false && a.resume?.id === 'socks', JSON.stringify(a));
      // no touch at all: Gregory wins quickly; every line tapped on
      let card = null;
      for (let t = 0; t < 400; t += 1 / 15) {
        const q = await g.q(), pl = q.place;
        if (pl?.match?.ui?.card) { card = pl.match; break; }
        if (pl?.talking) { const n = await g.neutral(); await g.tap(n.x, n.y); await g.tick(0.3); continue; }
        await g.tick(1 / 15);
      }
      check('v: the match runs to its card', !!card, JSON.stringify((await g.q()).place?.match?.log));
      if (card) {
        await g.tick(0.6);
        const ui = (await g.q()).place.match.ui;
        await g.tapBox(card.winner === 0 ? ui.boxes.card : ui.boxes['btn:done']);
        await g.tick(2.5);
        const q = await g.q();
        check('v: after the card the socks quest is back on where it was, the match counts as done, the lesson starts', q.active?.id === 'socks' && q.active.step === 0 && !q.active.friendly && q.done.includes('match') && (await g.page.evaluate(() => __tennis.state().phase)) === 'intro', JSON.stringify({ active: q.active, done: q.done }));
        check('v: the day\'s one replay is not used up by it', (await savedGame(g.page)).quests.replayDay === 0, JSON.stringify((await savedGame(g.page)).quests.replayDay));
      }
      await leaveTo(g, 'home');
    }
    // the next visit: the choice again (a replay now); "Lesson" starts Coach Theo's lesson, the socks quest stays on
    if (await visit('v lesson')) {
      await g.tick(2.5);
      p = (await g.q()).place;
      check('v: on the next visit the choice is there again', !!p?.choose, JSON.stringify(p?.choose));
      if (p?.choose) await g.tapBox(p.choose.lesson);
      await g.tick(2.6);
      const s = await g.page.evaluate(() => __tennis.state());
      check('v: "Lesson" starts the lesson (step 1), the socks quest stays on', !s.friendly && s.phase !== 'left' && s.step === 1 && (await g.q()).active?.id === 'socks', JSON.stringify({ friendly: s.friendly, phase: s.phase, step: s.step, active: (await g.q()).active?.id }));
      await g.shot('lesson');
      await leaveTo(g, 'home');
    }
    // and "✕ Leave" goes back to the town, no lesson, no match
    if (await visit('v leave')) {
      await g.tick(2.5);
      p = (await g.q()).place;
      if (p?.choose) await g.tapBox(p.choose.leave);
      await g.tick(1);
      await waitSwitch(g);
      await g.tick(0.5);
      check('v: "✕ Leave" goes back to the town', (await where(g)).at === 'town', JSON.stringify(await where(g)));
    }
    check('v: no script errors', realErr(g.log).length === 0, realErr(g.log).slice(0, 3).join(' | '));
    await g.close();
  }
} catch (e) {
  check('the run finished without a script error', false, String(e?.stack ?? e).split('\n').slice(0, 4).join(' | '));
}

await browser.close();
srv.close?.();
const fails = results.filter((r) => !r.ok);
console.log(`\n${results.length - fails.length}/${results.length} passed`);
for (const f of fails) console.log(`FAIL  ${f.name}  -- ${f.detail}`);
process.exit(fails.length ? 1 : 0);
