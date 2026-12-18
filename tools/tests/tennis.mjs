// Tests for the place `tennis` (docs/places/tennis.md, docs/PORTRAIT.md), in headless Chromium. Exit code 1 on any failure.
//   npx vite build --outDir <dir> --emptyOutDir && node tools/tests/tennis.mjs --dist <dir> [--shots <dir>] [--only a,b,...]
// a: arriving at 390x844: the coach model is chosen at run time (coach_tennis, else dad) and logged; the clip pack plays
//    on Arianna; the layout of the lesson's UI (lesson stars clear of the HUD pills, strip, bubble, text sizes)
// b: the whole lesson at 390x844 with REAL touch swipes (CDP touch events -> pointer events) in the lower part of the
//    screen: every step starts and completes in order; at every contact Arianna, the coach and the ball are inside the
//    play rect; the ball stays in view in flight; no UI box under 56 px and nothing outside the column; the finish card
//    and its one big button (reachable, real tap) leave once with the stars and next 'town'; the save slice is written;
//    in steps 1-3 the coach is 75 px+ tall, the hoops 70 px+ wide and the can stack 60 px+ wide (posed meshes);
//    the game to 5 is not one-sided (the coach wins a point or more) and only one pop word shows at a time;
//    the card says what she takes home (+2, +3 with half the targets), those stars fly to the HUD counter
// c: doing nothing: the hand hint shows from the first ball; for 20 s the lesson keeps moving (balls go by, the coach
//    talks), and with no touch at all the lesson still reaches the finish card (the coach wins the game 5-x, and it is
//    still the high five and the same happy card: never a dead end, never a "you lose")
// d: the whole lesson again at 600x800 with real swipes (same checks, fewer pictures)
// e: skipStep walks every step to the end card; swipes before the ball, taps and sideways swipes still hit
// f: smoke at 844x390 (a phone held sideways): the centred column, a swipe hits
// g: the match against Gregory (quest 21) on the club's own match machinery (__tennis.matchStart / matchPoint, no
//    quest beats): a whole match with REAL touch swipes reaches 5; through every rally the ball (while over the court),
//    Arianna and Gregory are on the 390x844 screen and Gregory is 50 px tall or more (posed mesh, 60 px+ on average);
//    his strokes meet the ball; then a match with no touch at all still ends (5 to someone, every point decided)
import fs from 'node:fs';
import { launch, openGame, realErrors, serveDist } from '../lib.mjs';
import { PHONE, WIDE, SIDEWAYS, assertReachable, layout as colLayout, toClient } from '../layout.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const only = opt('--only', 'a,b,c,d,e,f,g').split(',');
const dist = opt('--dist', null);
const shots = opt('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`);
};
const errorsOf = (log) => realErrors(log).filter((e) => !e.includes('[art]') && !e.includes('GL Driver Message'));

const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();
let shotN = 0;
const shot = async (page, name, wait = 0) => {
  if (!shots) return null;
  if (wait) await page.waitForTimeout(wait);   // CSS animations run on real time, not on manual ticks
  await page.evaluate(() => __lt.tick(0, true));
  const file = `${shots}/${String(++shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('  shot ' + file);
  return file;
};

const st = (page) => page.evaluate(() => __tennis.state());
const tick = (page, s) => page.evaluate((s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) __lt.tick(1 / 60, false); }, s);
/** n frames, then the state (one round trip). */
const step = (page, n = 2) => page.evaluate((n) => { for (let i = 0; i < n; i++) __lt.tick(1 / 60, false); return __tennis.state(); }, n);

async function open(size, extra = '') {
  const g = await openGame(browser, srv.url, { query: `place=tennis&nosave=1&scale=2${extra}`, scale: size.scale ?? 1, ...size });
  await g.page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
  const ok = await g.page.evaluate(async () => {
    for (let i = 0; i < 600; i++) {
      __lt.tick(1 / 30, false);
      const s = __lt.state();
      if (s.scene === 'tennis' && !s.switching && window.__tennis) return true;
      await new Promise((r) => setTimeout(r, 10));
    }
    return false;
  });
  if (!ok) throw new Error('the tennis place did not open');
  g.cdp = await g.page.context().newCDPSession(g.page);
  return g;
}

/** A real touch swipe (CDP touch events, which the browser turns into pointer events) from the thumb zone, up and to a side. */
async function swipe(g, dir = 0, { len = 170, from = null } = {}) {
  const { page, cdp } = g;
  const lay = await colLayout(page);
  const f = from ?? (await page.evaluate(() => __tennis.swipeFrom()));
  const to = { x: f.x + dir * len * 0.62, y: f.y - len };
  const a = toClient(lay, f.x, f.y);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
  for (let i = 1; i <= 5; i++) {
    const p = toClient(lay, f.x + (to.x - f.x) * (i / 5), f.y + (to.y - f.y) * (i / 5));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function tapAt(g, x, y) {
  const lay = await colLayout(g.page);
  const c = toClient(lay, x, y);
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 2 }] });
  await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const inside = (b, r, m = 0.5) => b && b.x >= r.x - m && b.y >= r.y - m && b.x + b.w <= r.x + r.w + m && b.y + b.h <= r.y + r.h + m;
const overlap = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const fmt = (b) => b ? `{x ${b.x.toFixed(0)}, y ${b.y.toFixed(0)}, w ${b.w.toFixed(0)}, h ${b.h.toFixed(0)}}` : 'null';

/** The screen contract for the lesson's UI right now: returns a list of problems. */
async function checkUi(page, label) {
  const lay = await colLayout(page);
  const b = await page.evaluate(() => __tennis.boxes());
  const fonts = await page.evaluate(() => {
    const f = (s) => { const e = document.querySelector(s); return e && e.offsetParent !== null ? parseFloat(getComputedStyle(e).fontSize) : null; };
    return { strip: f('.pl-tennis-strip b'), say: f('.pl-tennis-say span'), banner: f('.pl-tennis-banner p'), end: f('.pl-tennis-end p') };
  });
  const bad = [];
  const col = { x: 0, y: 0, w: lay.column.w, h: lay.column.h };
  for (const [k, box] of Object.entries(b.ui)) if (!inside(box, col)) bad.push(`${label}: ${k} ${fmt(box)} is outside the column`);
  for (const btn of b.buttons) {
    if (Math.min(btn.w, btn.h) < 56) bad.push(`${label}: button "${btn.name}" ${fmt(btn)} is under 56 px`);
    if (!inside(btn, col)) bad.push(`${label}: button "${btn.name}" is outside the column`);
  }
  for (const [k, v] of Object.entries(fonts)) if (v !== null && v < 18) bad.push(`${label}: ${k} text ${v}px < 18`);
  if (b.ui.track && overlap(b.ui.track, lay.hud.counters)) bad.push(`${label}: the lesson stars ${fmt(b.ui.track)} overlap the HUD pills ${fmt(lay.hud.counters)}`);
  if (b.ui.track && !inside(b.ui.track, lay.topBand, 1)) bad.push(`${label}: the lesson stars are not in the top band`);
  if (b.ui.strip && b.ui.strip.y < lay.playRect.y - 0.5) bad.push(`${label}: the strip is above the play rect`);
  return bad;
}

/**
 * Play the whole lesson with real swipes. Swipes when the ball is coming and the green ring shows (a little before the
 * ideal moment, the way a child does), aims left / middle / right in the targets step, serves when the ball is in her hand.
 */
async function playLesson(g, label, { tag = '', pictures = true } = {}) {
  const { page } = g;
  const bad = [];
  const stepsSeen = [];
  const oovAt = [];
  const boardTexts = new Set(), boardShots = {};
  let sawSlap = false, flying = 0, outOfView = 0, swipes = 0, frames = 0, swingShots = 0, lastBall = -1, words = 0;
  const size = { coach: Infinity, hoop: Infinity, cans: Infinity, herOut: 0, at: {} };
  const hud0 = await page.evaluate(() => Number(document.querySelector('.hud [data-c="stars"] span')?.textContent ?? NaN));
  let s = await st(page);
  const lanes = [-1, 0, 1];
  let laneI = 0;
  const maxFrames = 60 * 520;
  while (frames < maxFrames) {
    s = await step(page, 2);
    frames += 2;
    if (s.ballMode === 'flying' && s.ballVisible) {
      flying++;
      if (!s.ballInView) { outOfView++; oovAt.push(`${s.stepId} ${s.ballPhase} ${fmt(await page.evaluate(() => __tennis.boxes().ball))}`); }
    }
    if (s.phase === 'play' && ['warmup', 'targets', 'backhand'].includes(s.stepId)) {
      const z = await page.evaluate(() => ({ ...__tennis.sizes(), tz: __tennis.boxes().thumbZone, pr: __tennis.boxes().playRect, words: document.querySelectorAll('.pl-tennis-word').length }));
      if (z.coach.h < size.coach) { size.coach = z.coach.h; size.at.coach = `${s.stepId} ${s.ballPhase} ${s.clips.coach}`; }
      if (z.left && Math.min(z.left.w, z.right.w) < size.hoop) size.hoop = Math.min(z.left.w, z.right.w);
      if (z.cans && z.cans.w < size.cans) size.cans = z.cans.w;
      if (z.arianna.y + z.arianna.h > z.tz.y + 0.5 || z.arianna.y < z.pr.y - 0.5) size.herOut++;
      words = Math.max(words, z.words);
    }
    if (s.phase === 'play' && !stepsSeen.includes(s.stepId)) {
      stepsSeen.push(s.stepId);
      bad.push(...(await checkUi(page, `${label} ${s.stepId}`)));
      if (pictures) await shot(page, `${tag}step${s.step}-${s.stepId}`, 300);
    }
    if (s.board) { boardTexts.add(s.board.lines.join(' ')); if (pictures && !boardShots.targets && s.stepId === 'targets' && s.ballsLeft <= 5) { boardShots.targets = true; await shot(page, `${tag}scoreboard-targets`, 200); } if (pictures && !boardShots.game && s.stepId === 'rally' && s.score[0] >= 2 && s.score[1] >= 1) { boardShots.game = true; await shot(page, `${tag}scoreboard-game`, 200); } }
    if (s.ended) break;
    if (pictures && s.phase === 'highfive' && s.sounds.slap && !sawSlap) { sawSlap = true; await shot(page, `${tag}high-five`); }
    if (s.phase !== 'play' || s.swinging) continue;
    const ballKey = `${s.stepId}-${s.ballsLeft}-${s.score.join(':')}-${s.hits}`;
    let go = false, dir = 0;
    if (s.ballPhase === 'ready' && s.clips.her !== 'tennis_serve') { go = true; dir = [0, -1, 1, 0, 1][s.ballsInStep - s.ballsLeft] ?? 0; }
    else if (s.window === 'clean' && s.timeToContact !== null && s.timeToContact < 0.4 && ballKey !== lastBall) {
      go = true;
      dir = s.stepId === 'targets' ? lanes[laneI++ % 3] : [0, 0.4, -0.4][swipes % 3];
    }
    if (!go) continue;
    lastBall = ballKey;
    const before = (await page.evaluate(() => __tennis.contacts().length));
    await swipe(g, dir);
    swipes++;
    // two mid-swing pictures, at the contact (a forehand in the warm-up, a volley at the net)
    const wantShot = pictures && ((swingShots === 0 && s.stepId === 'warmup' && s.ballsLeft <= 6) || (swingShots === 1 && s.stepId === 'backhand' && s.ballsLeft <= 3));
    if (wantShot) {
      for (let i = 0; i < 120; i++) {
        await tick(page, 1 / 60);
        frames++;
        if ((await page.evaluate(() => __tennis.contacts().length)) > before) break;
      }
      await shot(page, `${tag}contact-${s.stepId}`);
      swingShots++;
    }
  }
  // the scoreboard behind the far fence is painted: the step and its count, the score of the game, "Great lesson!" at the end
  const still0 = await step(page, 3);
  const still = await step(page, 120);   // two seconds of the same words: the canvas is not painted again
  const bt = [...boardTexts];
  const nTargets = bt.filter((t) => /^Targets \d\/\d$/.test(t)).length;
  check(`${label} the scoreboard shows the step and its count, the game score and "Great lesson!" (${bt.length} texts, painted ${still.board?.paints}x)`,
    !!s.board && /^Warm-up 0\/6$/.test(bt[0] ?? '') && nTargets >= 3 && bt.some((t) => /^Arianna \d - \d Coach Theo$/.test(t)) && bt.some((t) => t === `Arianna ${s.score[0]} - ${s.score[1]} Coach Theo`) && still.board.lines.join(' ') === 'Great lesson!' && still.board.paints >= bt.length && still.board.paints === still0.board.paints && still.board.paints < frames / 6,
    `texts: ${bt.join(' | ')}; now ${JSON.stringify(still.board)}`);
  check(`${label} the lesson finished with real swipes (${swipes} swipes, ${(frames / 60).toFixed(0)} s of game time)`, s.ended && s.finished, `phase ${s.phase}, step ${s.stepId}`);
  check(`${label} every step was reached and completed in order`, JSON.stringify(stepsSeen) === JSON.stringify(['warmup', 'targets', 'backhand', 'serve', 'rally']) && s.steps.map((x) => x.id).join() === 'warmup,targets,backhand,serve,rally', `seen ${stepsSeen.join()}, done ${s.steps.map((x) => x.id).join()}`);
  check(`${label} she hit balls in every step (clean ${s.clean} of ${s.hits}; targets ${s.targetsHit}, serves in ${s.servesIn}, game ${s.score.join('-')})`, s.steps.every((x) => x.hits > 0) && s.targetsHit >= 2 && s.servesIn >= 3 && s.score.includes(5), JSON.stringify(s.steps));
  const contacts = await page.evaluate(() => __tennis.contacts());
  const cbad = [];
  for (const c of contacts) for (const k of ['arianna', 'coach', 'ball']) if (!inside(c[k], c.play)) cbad.push(`${c.step} ${c.who} ${c.stroke}: ${k} ${fmt(c[k])}`);
  check(`${label} at every contact (${contacts.length}, hers and the coach's) Arianna, the coach and the ball are inside the play rect`, contacts.length >= 30 && cbad.length === 0, cbad.slice(0, 3).join(' | '));
  check(`${label} the ball stays in view through its flight`, flying > 100 && outOfView === 0, `${outOfView} of ${flying} flying frames out of view: ${oovAt.slice(0, 3).join(' | ')}`);
  check(`${label} steps 1-3: the coach is 75 px+ tall (min ${size.coach.toFixed(0)}), the hoops 70 px+ wide (min ${size.hoop.toFixed(0)}), the cans 60 px+ (min ${size.cans.toFixed(0)}); Arianna whole, above the thumb zone`,
    size.coach >= 75 && size.hoop >= 70 && size.cans >= 60 && size.herOut === 0, `smallest coach at ${size.at.coach}; her out ${size.herOut} times`);
  check(`${label} one pop word at a time (most at once: ${words})`, words <= 1);
  check(`${label} the game to 5 is not one-sided: she wins, the coach gets a point or more (${s.score.join('-')})`, s.score[0] === 5 && s.score[1] >= 1 && s.score[1] <= 4);
  check(`${label} UI: nothing outside the column, buttons 56 px+, text 18 px+, lesson stars clear of the HUD`, bad.length === 0, bad.slice(0, 3).join(' | '));
  const take = 2 + (s.targetsHit >= 4 ? 1 : 0);
  check(`${label} five lesson stars and the save slice (lessons, best streak)`, s.stars === 5 && s.slice.lessons === 1 && s.slice.bestStreak === s.bestStreak && s.bestStreak > 0 && s.slice.stickers === 1, `stars ${s.stars}, ${JSON.stringify(s.slice)}`);
  check(`${label} the sounds played (hits, bounces, stars, whistle, high five)`, ['hit', 'bounce', 'star', 'whistle', 'slap', 'bigStar'].every((k) => s.sounds[k] > 0), JSON.stringify(s.sounds));
  // the finish card and its button
  await page.waitForTimeout(900);
  const endBad = await checkUi(page, `${label} end`);
  const b = await page.evaluate(() => __tennis.boxes());
  const btn = b.buttons[0];
  const reach = btn ? await assertReachable(page, [{ ...btn, name: 'Back to town' }], `${label} end`, { button: true, el: '.pl-tennis-end', throws: false }) : { problems: ['no button'] };
  check(`${label} the "Great lesson!" card: one big button (64 px+) in the thumb zone, reachable`, b.buttons.length === 1 && btn.h >= 64 && reach.problems.length === 0 && endBad.length === 0, [...reach.problems, ...endBad].slice(0, 3).join(' | '));
  if (!(pictures && (await shot(page, `${tag}finish-card`, 1600)))) await page.waitForTimeout(1600);
  await page.waitForTimeout(1000);
  const endText = await page.evaluate(() => document.querySelector('.pl-tennis-card')?.textContent ?? '');
  const hud1 = await page.evaluate(() => Number(document.querySelector('.hud [data-c="stars"] span')?.textContent ?? NaN));
  check(`${label} the card says what she takes home (+${take} stars, ${s.targetsHit} targets) and they fly to the star counter (${hud0} -> ${hud1})`,
    s.take === take && endText.includes(`+${take}`) && hud1 === hud0 + take, endText);
  const n0 = await page.evaluate(() => (window.__placeLeft ?? []).length);
  if (btn) await tapAt(g, btn.x + btn.w / 2, btn.y + btn.h / 2);
  await tick(page, 0.2);
  if (btn) await tapAt(g, btn.x + btn.w / 2, btn.y + btn.h / 2);   // a second tap does nothing
  const left = await page.evaluate(() => window.__placeLeft ?? []);
  check(`${label} a real tap on "Back to town" leaves once with ${take} stars (2, +1 for half the targets) and next 'town'`, n0 === 0 && left.length === 1 && left[0].stars === take && left[0].next === 'town', JSON.stringify(left));
}

// ------------------------------------------------------------------ (a) arriving
if (only.includes('a')) {
  const g = await open(PHONE);
  const { page, log } = g;
  const s = await st(page);
  const coachJson = fs.existsSync(new URL('../../public/models/coach_tennis.glb', import.meta.url));
  check('(a) the coach model is chosen at run time and logged (coach_tennis when its files exist, else dad)', s.usingCoachModel === coachJson && s.coachModel === (coachJson ? 'coach_tennis' : 'dad'), `usingCoachModel ${s.usingCoachModel}, model ${s.coachModel}`);
  console.log(`  coach model: ${s.coachModel} (usingCoachModel ${s.usingCoachModel})`);
  check('(a) the clip pack plays on Arianna and the coach (tennis clips fitted)', s.packHer && s.packCoach, `her ${s.packHer}, coach ${s.packCoach}`);
  const ppl = await page.evaluate(() => __tennis.people());
  const fh = ppl.her.contact.tennis_forehand;
  check('(a) the contact points are measured off the posed clip (forehand on her right, at hip height)', fh[0] < -0.2 && fh[1] > 0.3 && fh[1] < 1.0 && ppl.her.contactT.tennis_forehand > 0.3, JSON.stringify(fh));
  await shot(page, 'arriving', 300);
  const bad = await checkUi(page, '(a) arriving');
  check('(a) arriving: UI inside the column, text sizes, stars clear of the HUD pills', bad.length === 0, bad.join(' | '));
  await tick(page, 2.6);
  const s2 = await st(page);
  check('(a) the warm-up starts within 3 seconds (the coach feeds)', s2.phase === 'play' && s2.stepId === 'warmup', `${s2.phase} ${s2.ballPhase}`);
  let s3 = s2;
  for (let i = 0; i < 60 && !(s3.hint && s3.ballPhase === 'incoming'); i++) s3 = await step(page, 2);
  check('(a) the swipe hand shows from the very first ball (before any touch, not after 6 s)', s3.hint && s3.ballPhase === 'incoming' && s3.hits === 0, `hint ${s3.hint}, ${s3.ballPhase}`);
  if (shots) await shot(page, 'first-ball-hint', 300);
  const errs = errorsOf(log);
  check('(a) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (b) the whole lesson on the reference phone
if (only.includes('b')) {
  const g = await open(PHONE);
  const s0 = await st(g.page);
  check('(b) 390x844, the coach is ' + s0.coachModel, true);
  await playLesson(g, '(b) 390x844');
  const errs = errorsOf(g.log);
  check('(b) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await g.page.close();
}

// ------------------------------------------------------------------ (c) doing nothing
if (only.includes('c')) {
  const g = await open(PHONE);
  const { page } = g;
  await tick(page, 2.5);
  const s0 = await st(page);
  let hint = false, said = new Set(), phases = new Set();
  for (let t = 0; t < 20; t += 0.5) {
    await tick(page, 0.5);
    const s = await st(page);
    if (s.hint) hint = true;
    if (s.say) said.add(s.say);
    phases.add(s.ballPhase);
    if (t === 10 && shots) await shot(page, 'idle-hint');
  }
  const s1 = await st(page);
  check('(c) 20 s with no touch: the balls keep coming (the lesson moves on)', s1.ballsLeft <= s0.ballsLeft - 3 || s1.step > s0.step, `balls left ${s0.ballsLeft} -> ${s1.ballsLeft}, step ${s0.step} -> ${s1.step}`);
  check('(c) 20 s with no touch: the swipe hand shows and the coach encourages', hint && [...said].some((x) => /Swipe|another/.test(x)), [...said].join(' / '));
  check('(c) no fail state: never a "you lose", only the lesson phases', !s1.ended && ['intro', 'play', 'stepEnd'].includes(s1.phase), s1.phase);
  // and the whole lesson with no touch at all still ends at the card
  let s = s1;
  for (let i = 0; i < 80 && !s.ended; i++) s = await page.evaluate(() => __tennis.fastForward(5));
  check('(c) with no touch at all the lesson still reaches the "Great lesson!" card', s.ended && s.steps.length === 5, `phase ${s.phase}, step ${s.stepId}, ${s.time.toFixed(0)} s`);
  await page.waitForTimeout(300);
  const card = await page.evaluate(() => document.querySelector('.pl-tennis-end')?.textContent ?? '');
  const all = await page.evaluate(() => document.querySelector('.pl-tennis')?.textContent ?? '');
  check(`(c) no touch: the coach wins the game ${s.score.join('-')}, and it is still the high five and the same happy card (+${s.take} stars, no "lost")`,
    s.score[1] === 5 && s.sounds.slap > 0 && card.includes('Great lesson!') && card.includes('+2') && s.take === 2 && !/\blos[te]\b|lose|loser/i.test(all), card);
  const errs = errorsOf(g.log);
  check('(c) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (d) the widest column
if (only.includes('d')) {
  const g = await open(WIDE);
  await playLesson(g, '(d) 600x800', { tag: 'wide-', pictures: !!shots && true });
  const errs = errorsOf(g.log);
  check('(d) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await g.page.close();
}

// ------------------------------------------------------------------ (e) skipStep, early swipes, taps, sideways
if (only.includes('e')) {
  const g = await open(PHONE);
  const { page } = g;
  await tick(page, 2.5);
  // a swipe while the coach is still throwing is held and still hits (softly)
  let s;
  for (let i = 0; i < 200; i++) { s = await step(page, 2); if (s.ballPhase === 'feeding') break; }
  await swipe(g, 0);
  const h0 = s.hits;
  for (let i = 0; i < 200; i++) { s = await step(page, 2); if (s.hits > h0 || s.ballPhase === 'dead') break; }
  check('(e) a swipe before the ball is thrown is held and still hits', s.hits === h0 + 1, `hits ${h0} -> ${s.hits}, ${s.ballPhase}`);
  // a tap is a soft swing
  for (let i = 0; i < 400; i++) { s = await step(page, 2); if (s.window) break; }
  const z = await page.evaluate(() => __tennis.swipeFrom());
  await tapAt(g, z.x, z.y);
  const h1 = s.hits;
  for (let i = 0; i < 200; i++) { s = await step(page, 2); if (s.hits > h1 || s.ballPhase === 'dead') break; }
  check('(e) a tap (no swipe) is a soft swing that still hits', s.hits === h1 + 1, `hits ${h1} -> ${s.hits}`);
  const order = [];
  for (let k = 0; k < 6; k++) {
    for (let i = 0; i < 400; i++) { s = await step(page, 4); if (s.phase === 'play' || s.ended || s.phase === 'highfive') break; }
    if (s.ended || s.phase === 'highfive') break;
    order.push(s.stepId);
    await page.evaluate(() => __tennis.skipStep());
  }
  for (let i = 0; i < 400 && !s.ended; i++) s = await step(page, 4);
  check('(e) skipStep walks all five steps to the card', order.join() === 'warmup,targets,backhand,serve,rally' && s.ended, `${order.join()} ended ${s.ended}`);
  const errs = errorsOf(g.log);
  check('(e) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

// ------------------------------------------------------------------ (f) sideways smoke
if (only.includes('f')) {
  const g = await open(SIDEWAYS);
  const { page } = g;
  const lay = await colLayout(page);
  check('(f) sideways 844x390: the column is centred', lay.column.w < 844 && lay.column.x > 0 && Math.abs(lay.column.x * 2 + lay.column.w - 844) < 2, JSON.stringify(lay.column));
  await tick(page, 2.5);
  let s;
  for (let i = 0; i < 400; i++) { s = await step(page, 2); if (s.window === 'clean') break; }
  await swipe(g, 0, { len: 100 });
  const h = s.hits;
  for (let i = 0; i < 200; i++) { s = await step(page, 2); if (s.hits > h || s.ballPhase === 'dead') break; }
  check('(f) a swipe hits the ball', s.hits === h + 1, `hits ${h} -> ${s.hits}`);
  if (shots) await shot(page, 'sideways');
  await page.close();
}

// ------------------------------------------------------------------ (g) the match against Gregory
if (only.includes('g')) {
  const g = await open(PHONE);
  const { page } = g;
  await tick(page, 2.5);
  /** One match to 5: points one after another (2 s between them, Gregory up from a flop); `swipes`: a good player. */
  async function match(label, swipes) {
    await page.evaluate(() => { window.__mb = __tennis.matchStart(); });
    const view = { n: 0, ballOut: 0, herOut: 0, gregOut: 0, gMin: 1e9, gSum: 0, gN: 0, worst: '' };
    let t = 0, points = 0, served = false, armed = null, stuck = null;
    while (t < 420) {
      const r = await page.evaluate(() => { if (!window.__mb.over) { window.__pt = null; __tennis.matchPoint(window.__mb).then((x) => (window.__pt = x)); } return window.__mb.over; });
      if (r) break;
      for (let k = 0; k < 6000; k++) {
        const s = await page.evaluate(() => {
          for (let i = 0; i < 2; i++) __lt.tick(1 / 60, false);
          const sc = __tennis.scene;
          const live = !!sc.mt && sc.bp !== 'dead' && sc.bp !== 'wait';
          const b = live ? __tennis.boxes() : null, z = live ? __tennis.sizes() : null;
          const at = sc.ball.at;
          return { done: window.__pt, flop: /flop/.test(sc.greg.actor.current), bp: sc.bp, live, dt: sc.plan ? sc.plan.tStar - sc.time : null, plan: sc.plan ? sc.plan.tStar : null, swinging: !!sc.swing, b, g: z?.gregory ?? null, onCourt: sc.ball.visible && Math.abs(at.x) <= 3.6 && Math.abs(at.z) <= 6.6 };
        });
        t += 2 / 60;
        if (s.done) break;
        if (s.live) {
          const out = (q) => !q || q.x + q.w < 0 || q.x > 390 || q.y + q.h < 0 || q.y > 844;
          view.n++;
          if (s.onCourt && s.b.ball && out(s.b.ball)) { view.ballOut++; view.worst = `ball ${fmt(s.b.ball)} ${s.bp}`; }
          if (out(s.b.arianna)) view.herOut++;
          if (out(s.b.gregory)) view.gregOut++;
          if (s.g && !s.flop) { view.gMin = Math.min(view.gMin, s.g.h); view.gSum += s.g.h; view.gN++; }
        }
        if (!swipes) continue;
        if (s.bp === 'ready' && !served) { served = true; await swipe(g, 0); }
        if (s.bp !== 'ready') served = false;
        if (s.bp === 'incoming' && s.plan != null && s.plan !== armed && s.dt < 0.15 && !s.swinging) { armed = s.plan; await swipe(g, (Math.random() - 0.5) * 1.2); }
      }
      const ended = await page.evaluate(() => !!window.__pt);
      if (!ended) {
        // a point that never ends: say where it hung
        stuck = await page.evaluate(() => {
          const sc = __tennis.scene, m = sc.mt, gs = sc.gregSwing, sw = sc.swing;
          return JSON.stringify({ bp: sc.bp, bpT: +sc.bpT.toFixed(2), phase: sc.phase, held: sc.held, time: +sc.time.toFixed(2), end: m?.end ?? null, answer: m?.answer ?? null, hisError: m?.hisError ?? null,
            gs: gs && { stroke: gs.stroke, started: gs.started, tossed: gs.tossed, done: gs.done, miss: gs.miss, startAt: +gs.startAt.toFixed(2), contactAt: +gs.contactAt.toFixed(2) },
            sw: sw && { stroke: sw.stroke, ball: !!sw.ball, started: sw.started, done: sw.done, contactAt: +sw.contactAt.toFixed(2) }, plan: !!sc.plan, her: sc.her.actor.current, greg: sc.greg.actor.current, log: m?.brain.log.slice(-3) });
        });
        break;
      }
      await page.evaluate(() => {
        __lt.state();
        window.__mb.point(window.__pt.winner);
        const a = __tennis.scene.greg.actor;
        if (a.current === 'flop') void a.playOnce('flop_up');
        for (let i = 0; i < 120; i++) __lt.tick(1 / 60, false);
      });
      t += 2;
      points++;
    }
    const m = await page.evaluate(() => ({ score: [...window.__mb.score], over: window.__mb.over, log: window.__mb.log.slice(-4) }));
    const contacts = await page.evaluate(() => __tennis.contacts().filter((c) => c.step === 'match'));
    await page.evaluate(() => __tennis.matchEnd());
    return { m, view, points, t, contacts, stuck };
  }
  const a = await match('swipes', true);
  check('(g) every point of the match ends (none hangs)', !a.stuck, a.stuck ?? '');
  check('(g) a match with real swipes reaches 5', a.m.over && Math.max(...a.m.score) === 5, `${a.m.score.join('-')} after ${a.points} points, ${a.t.toFixed(0)} s`);
  check('(g) through every rally the ball (over the court), Arianna and Gregory are on screen', a.view.n > 100 && a.view.ballOut === 0 && a.view.herOut === 0 && a.view.gregOut === 0, `${a.view.n} frames: ball out ${a.view.ballOut} (${a.view.worst}), her out ${a.view.herOut}, Gregory out ${a.view.gregOut}`);
  const avg = a.view.gSum / Math.max(1, a.view.gN);
  check('(g) Gregory (up, not in a flop) is 50 px tall or more from the match camera, 60 px or more on average', a.view.gMin >= 50 && avg >= 60, `min ${a.view.gMin.toFixed(0)} px, average ${avg.toFixed(0)} px`);
  const his = a.contacts.filter((c) => c.who === 'gregory'), hers = a.contacts.filter((c) => c.who === 'arianna');
  check('(g) both of them hit the ball (her swipes, his strokes on their contact events)', hers.length >= 3 && his.length >= 2, `hers ${hers.length}, his ${his.length}`);
  const b = await match('no input', false);
  check('(g) every point ends with no touch at all', !b.stuck, b.stuck ?? '');
  check('(g) with no touch at all the match still ends (5 to someone)', b.m.over && Math.max(...b.m.score) === 5 && b.points <= 9, `${b.m.score.join('-')} after ${b.points} points, ${b.t.toFixed(0)} s`);
  if (shots) await shot(page, 'match');
  const errs = errorsOf(g.log);
  check('(g) no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
srv.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
