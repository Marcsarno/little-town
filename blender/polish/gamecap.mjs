// Polish workflow, game side (blender/polish/README.md): reads from the running game Arianna's pose
// (every bone as the frame left it: clip, arm guard, chin tip), the follow camera and the layout,
// and takes the real in-game pictures. Needs a build with bones-hook.patch applied (a scratch copy,
// never the shipped game):  node blender/polish/gamecap.mjs <dist dir> <out dir> '[x, z]'
//   out: pose_gameplay.json, pose_back.json, game_state.json, ingame.png, ingame_back.png, rooms.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const LT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { launch, serveDist } = await import(LT + '/tools/lib.mjs');
const { PHONE, layout } = await import(LT + '/tools/layout.mjs');
const { openFlowGame } = await import(LT + '/tools/tests/flow-lib.mjs');
const [dist, out] = process.argv.slice(2);
const srv = await serveDist({ art: true, dir: dist });
const browser = await launch();
const { page } = await openFlowGame(browser, srv.url, { width: PHONE.width, height: PHONE.height, scale: 2 });
await page.evaluate(() => { __lt.setManual(true); __lt.press('play'); });
const tick = (s) => page.evaluate(async (s) => { for (let t = 0; t < s; t += 1 / 30) { __lt.tick(1 / 30, false); await null; } }, s);
for (let i = 0; i < 60; i++) { await tick(0.5); const s = await page.evaluate(() => __lt.state()); if (s.scene === 'home' && s.house === 'house.glb') break; }
await page.evaluate(() => { __lt.tutorial('start'); __lt.tutorial('skip'); });
await tick(1);
const rooms = await page.evaluate(() => __lt.house().rooms.map((r) => ({ id: r.id, ...r })));
fs.writeFileSync(out + '/rooms.json', JSON.stringify(rooms, null, 1));
const living = rooms.find((r) => /living/.test(r.id)) ?? rooms[0];
console.log('room', JSON.stringify(living).slice(0, 300));
const at = JSON.parse(process.argv[4] ?? 'null');
await page.evaluate(([x, z]) => __lt.teleport(x, z), at ?? [0, 0]);
// a step toward the camera (south), then stand: she faces the camera, idle
await page.evaluate(() => __lt.stick(0, -1)); await tick(0.35);
await page.evaluate(() => __lt.stick(0, 0)); await tick(3.0);
await page.evaluate(() => __lt.tick(0, true));
const pose = await page.evaluate(() => __lt.bones());
fs.writeFileSync(out + '/pose_gameplay.json', JSON.stringify(pose));
const snap = await page.evaluate(() => __lt.state());
const lay = await layout(page);
const box = await page.evaluate(() => __lt.playerBox());
const front = { player: snap.player, camera: snap.camera, room: snap.room, layout: { width: lay.width, height: lay.height, playRect: lay.playRect }, playerBox: box };
await page.screenshot({ path: out + '/ingame.png' });
console.log(JSON.stringify({ player: snap.player, camera: snap.camera, room: snap.room, playRect: lay.playRect, box, tip: pose.tip }));
// she walks away up the screen (north): the view the player sees most while she walks
await page.evaluate(() => __lt.stick(0, 1)); await tick(0.9);
await page.evaluate(() => __lt.tick(0, true));
const pose2 = await page.evaluate(() => __lt.bones());
const snap2 = await page.evaluate(() => __lt.state());
fs.writeFileSync(out + '/pose_back.json', JSON.stringify(pose2));
fs.writeFileSync(out + '/game_state.json', JSON.stringify({ gameplay: front, back: { player: snap2.player, camera: snap2.camera } }, null, 1));
await page.screenshot({ path: out + '/ingame_back.png' });
console.log('BACK', JSON.stringify({ player: snap2.player, camera: snap2.camera, tip: pose2.tip }));
await browser.close(); srv.close?.();
