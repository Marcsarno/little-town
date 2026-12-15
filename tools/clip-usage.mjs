// Where does the game play each animation clip? Scans src/ for the clip names and writes src/viewer/usage.json,
// which the character viewer (viewer.html) shows next to every clip.
//   node tools/clip-usage.mjs          (writes src/viewer/usage.json; prints the table)
//   node tools/clip-usage.mjs --check  (exit 1 if the file on disk differs from a fresh scan)
//
// How: every clip name (the shared pack's names from public/models/anim_people.json plus every clip embedded in a
// character's GLB) is searched as a quoted string in src/**/*.ts. A hit only counts as a use when the line is about
// playing (play, playOnce, rest, want, clip, stroke, PACK lists...) and the file is not on IGNORE (definition tables,
// the quiz words, the viewers). Comments are removed first. Each counted hit is labelled "<place>: <function>" from
// the file and the function it sits in. Names that the code builds at run time cannot be found this way: those are
// listed in HAND below, and the output says which clips were fixed by hand ("handFixed").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/viewer/usage.json');

// ------------------------------------------------------------------ clip names
function glbClips(file) {
  const b = fs.readFileSync(file);
  const len = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
  return (j.animations ?? []).map((a) => a.name.split('|').pop());
}
const MODELS = path.join(ROOT, 'public/models');
const pack = Object.keys(JSON.parse(fs.readFileSync(path.join(MODELS, 'anim_people.json'), 'utf8')).clips);
const embedded = new Set();
for (const f of fs.readdirSync(MODELS).filter((f) => f.endsWith('.glb') && f !== 'anim_people.glb')) {
  // characters only: a model with a skeleton animation (the town, house... have none)
  for (const c of glbClips(path.join(MODELS, f))) embedded.add(c);
}
const NAMES = [...new Set([...embedded, ...pack])].sort();

// ------------------------------------------------------------------ what to scan
/** Files that only declare, list or describe clips (or are not the game), so a name in them is not a use. */
const IGNORE = [
  'src/viewer/', 'src/places/clips/',                         // the viewers
  'src/game/clip-pack.ts', 'src/game/animator.ts', 'src/game/look.ts', 'src/game/actor.ts',   // machinery, hide rules, one-shot list
  'src/game/cast.ts', 'src/game/placeholder.ts', 'src/core/models.ts',                      // contract name lists, stand-in figures
  'src/game/house-data.ts', 'src/game/greybox-house.ts',      // the elf's pose list (the pose is played by home-scene.ts, see HAND)
  'src/places/school/questions.ts',                           // quiz words
];
/** A line is about playing a clip when it says so. */
const PLAYISH = /(\bplay\w*\(|\.rest\b|\bwant\b|\bclip\b|\bstroke|\bPACK\b|_PACK\b|\bhas\(|seatedClip|sitOn|\bcurrent\b|\bpose\b|\bmove\.clip|\bclips?:)/i;
/** ...but not a declaration of the whole contract list or a mode name. */
const DECLARATION = /\b(CONTRACT|PERSON_CLIPS|DOG_CLIPS|SEATED)\b\s*[=:]/;

const PLACE = [
  [/^src\/places\/tennis\//, 'tennis'],
  [/^src\/places\/dojo\//, 'jiu-jitsu'],
  [/^src\/places\/school\//, 'school'],
  [/^src\/places\/squishy_shop\//, 'squishy shop'],
  [/^src\/places\/shoe_store\//, 'shoe store'],
  [/^src\/places\/town\/park/, 'park'],
  [/^src\/places\/town\//, 'town'],
  [/^src\/game\/quests\//, 'quests'],
  [/^src\/game\/family\.ts$/, 'home family'],
  [/^src\/game\/baxter\.ts$/, 'home Baxter'],
  [/^src\/game\/stations\//, 'home job'],
  [/^src\/game\/(decor-ui|wardrobe-ui)\.ts$/, 'home dress-up'],
  [/^src\/game\//, 'home'],
];
const placeOf = (f) => PLACE.find(([re]) => re.test(f))?.[1] ?? 'game';

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : []));
const human = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim();

/** Name of the function / method / station the line is in (nearest header above it). */
function enclosing(lines, i) {
  for (let k = i; k >= 0 && k > i - 400; k--) {
    const l = lines[k];
    let m = /^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*(\w+)/.exec(l)
      ?? /^\s{2}(?:private\s+|public\s+|protected\s+|static\s+|async\s+|get\s+)*\*?(\w+)\s*(?:<[^>]*>)?\(.*\)\s*(?::\s*[^{]+)?\{\s*$/.exec(l)
      ?? /^(?:export\s+)?const\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?\(/.exec(l)
      ?? /^\s*(?:export\s+)?const\s+(\w+)\s*:\s*Station\b/.exec(l);
    if (m && !['if', 'for', 'while', 'switch', 'catch', 'constructor'].includes(m[1])) return m[1];
  }
  return null;
}

const files = walk(path.join(ROOT, 'src')).map((f) => path.relative(ROOT, f).split(path.sep).join('/'));
const hits = Object.fromEntries(NAMES.map((n) => [n, []]));
for (const f of files) {
  if (IGNORE.some((p) => f.startsWith(p))) continue;
  const raw = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const lines = raw.split('\n');
  lines.forEach((line, i) => {
    const code = line.replace(/(^|[^:'"`])\/\/.*$/, '$1');
    if (!PLAYISH.test(code) || DECLARATION.test(code)) return;
    for (const n of NAMES) {
      if (!new RegExp(`['"\`]${n}['"\`]`).test(code)) continue;
      hits[n].push({ file: f, line: i + 1, fn: enclosing(lines, i), place: placeOf(f) });
    }
  });
}

// ------------------------------------------------------------------ clips the code names at run time (fixed by hand)
/** clip -> places the game plays it, where the scan cannot see the name (stated by reading the source). */
const HAND = {
  sit_idle: { where: ['home Baxter: sits, then the loop (Actor.restClip adds "_idle" to the rest clip)'], why: 'name built as rest + "_idle" in src/game/actor.ts' },
  pose_sit: { where: ['home: the elf hides in a "sit" spot (house.json elfSpots)'], why: 'the pose name comes from house.json elfSpots[].pose and is set as the elf rest clip (home-scene.ts)' },
  pose_hang: { where: ['home: the elf hides in a "hang" spot (house.json elfSpots)'], why: 'as pose_sit' },
  pose_lie: { where: ['home: the elf hides in a "lie" spot (house.json elfSpots)'], why: 'as pose_sit' },
  pose_peek: { where: ['home: the elf hides in a "peek" spot (house.json elfSpots)'], why: 'as pose_sit' },
  pose_handstand: { where: ['home: the elf hides in a "handstand" spot (house.json elfSpots)'], why: 'as pose_sit' },
  pose_wave: { where: ['home: the elf waves once found (home-scene.ts)'], why: 'rest clip after she is found; also an elf spot pose' },
  walk: { where: ['everywhere people walk (Actor.locomote picks walk or run from the speed)'], why: 'chosen by speed in src/game/actor.ts locomote' },
  run: { where: ['everywhere people run (Actor.locomote picks walk or run from the speed)'], why: 'chosen by speed in src/game/actor.ts locomote' },
  jj_grip_pull_a: { where: ['jiu-jitsu: pair move "Grip and pull" (her side)'], why: 'the dojo plays data.ts clip "jj_grip_pull" + "_a" / "_b" (src/places/dojo/scene.ts, d.clip + "_a")' },
  jj_grip_pull_b: { where: ['jiu-jitsu: pair move "Grip and pull" (partner side)'], why: 'as jj_grip_pull_a' },
  jj_sweep_a: { where: ['jiu-jitsu: pair move "Sweep" (her side)'], why: 'the dojo plays data.ts clip "jj_sweep" + "_a" / "_b"' },
  jj_sweep_b: { where: ['jiu-jitsu: pair move "Sweep" (partner side)'], why: 'as jj_sweep_a' },
  jj_escape_a: { where: ['jiu-jitsu: pair move "Bear hug escape" (her side)'], why: 'the dojo plays data.ts clip "jj_escape" + "_a" / "_b"' },
  jj_escape_b: { where: ['jiu-jitsu: pair move "Bear hug escape" (partner side)'], why: 'as jj_escape_a' },
  idle: { where: ['everywhere people stand still (Actor.locomote rest clip)'], why: 'the default rest clip in src/game/actor.ts' },
};

// ------------------------------------------------------------------ labels
function labelsOf(list) {
  const seen = new Map();
  for (const h of list) {
    const key = `${h.place}: ${h.fn ? human(h.fn) : path.basename(h.file, '.ts')}`;
    if (!seen.has(key)) seen.set(key, h);
  }
  return [...seen.keys()];
}

const clips = {};
const handFixed = [];
for (const n of NAMES) {
  const scanned = labelsOf(hits[n]);
  const hand = HAND[n];
  let where = scanned;
  if (hand && !scanned.length) { where = hand.where; handFixed.push(n); }
  else if (hand && ['walk', 'run', 'idle'].includes(n)) { where = [...hand.where, ...scanned]; handFixed.push(n); }
  clips[n] = {
    used: where.length > 0,
    where,
    places: [...new Set(where.map((w) => w.split(':')[0].replace(/^everywhere.*/, 'everywhere')))],
    sites: hits[n].map((h) => `${h.file}:${h.line}`),
    source: hand && (!scanned.length || ['walk', 'run', 'idle'].includes(n)) ? 'hand' : 'scan',
  };
}
const out = {
  note: 'Made by tools/clip-usage.mjs: do not edit by hand (re-run the tool). "source: hand" entries are fixed by the table HAND in the tool.',
  handFixed: handFixed.map((n) => ({ clip: n, why: HAND[n].why })),
  clips,
};
const json = JSON.stringify(out, null, 1) + '\n';
if (process.argv.includes('--check')) {
  const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === json;
  console.log(same ? 'usage.json is up to date' : 'usage.json differs from a fresh scan');
  process.exit(same ? 0 : 1);
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, json);
for (const n of NAMES) console.log(`${n.padEnd(20)} ${clips[n].used ? clips[n].where.slice(0, 4).join(' | ') + (clips[n].where.length > 4 ? ` (+${clips[n].where.length - 4})` : '') : 'NOT USED'}${clips[n].source === 'hand' ? '   [hand]' : ''}`);
console.log(`${NAMES.length} clips, ${NAMES.filter((n) => !clips[n].used).length} not used, ${handFixed.length} hand-fixed -> ${path.relative(ROOT, OUT)}`);
