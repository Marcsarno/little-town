// Writes the reference person's body-part extremes into ref_skeleton.json (`body_points`): for each bone,
// the extreme points (26 directions) of the skin it holds, from the bone's head, rest pose, glTF axes.
// build_pack.py copies them into anim_people.json (`body`) and the pack's solver (solve.py) rests the
// body on the mat with them; src/game/clip-pack.ts measures the same points on every other person.
//
//   node blender/people/anim/body_points.mjs --dist DIR      (a build; opened with ?audit=1)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const require = createRequire(path.join(ROOT, 'tools', 'lib.mjs'));
const { chromium } = require('playwright');
const { serveDist, GL_ARGS } = await import(path.join(ROOT, 'tools', 'lib.mjs'));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const file = path.join(HERE, 'ref_skeleton.json');
const ref = JSON.parse(fs.readFileSync(file, 'utf8'));
const srv = await serveDist({ dir: opt('--dist', null) });
const browser = await chromium.launch({ args: GL_ARGS });
const page = await browser.newPage();
await page.goto(srv.url + '?place=clips&nosave=1&scale=1&audit=1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pack, null, { timeout: 120000 });
const body = await page.evaluate((m) => window.__pack.body(m), ref.name);
await browser.close();
await srv.close?.();
if (!body) throw new Error('no body points for ' + ref.name);
ref.body_points = body;
ref.body_points_note = 'extremes of each bone\'s part of the skin from the bone head, rest pose, glTF axes (x her left, y up, z forward); body_points.mjs';
fs.writeFileSync(file, JSON.stringify(ref, null, 1) + '\n');
console.log('body points:', Object.entries(body).map(([b, p]) => b + ' ' + p.length).join(', '));
process.exit(0);
