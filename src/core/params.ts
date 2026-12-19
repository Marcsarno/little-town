// Debug switches. There is no settings menu in the game: everything tunable is a URL parameter.
//   ?day=5        start on day 5 (overrides the saved day)
//   ?elf=<id>     hide Gumdrop at this elf spot
//   ?nosave=1     do not read or write the save
//   ?quest=pierogi  (with ?nosave=1) start with that quest on at its first step, the first-minutes guide done
//   ?fps=1        show the frame rate and render scale
//   ?scale=2      pin the render pixel ratio (screenshots; turns the automatic guard off)
//   ?debug=1      draw house.json (colliders, rooms, spawns, elf and squishy spots) over the house
//   ?top=1        look straight down on the whole house (with ?debug=1 to check the colliders)
//   ?place=school  open one place on its own instead of the home (see src/places/registry.ts)
//   ?fov=40       home camera field of view in degrees (the distance follows, she stays the same size)
//   ?safe=47,34   pretend the phone has these top / bottom safe-area insets in px (the tests use the
//                 reference phone's 47 / 34; a real phone's own insets win when they are bigger)
//   ?assist=1     keep Baxter's tutorial and guide on in the hook-driven tests (__lt.setManual turns them off
//                 otherwise; the game always has them; docs/INTERACTION.md)

const q = new URLSearchParams(location.search);
const num = (k: string) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : null);

export const params = {
  day: num('day'),
  elf: q.get('elf'),
  nosave: q.get('nosave') === '1',
  fps: q.get('fps') === '1',
  scale: num('scale'),
  fov: num('fov'),
  debug: q.get('debug') === '1',
  top: q.get('top') === '1',
  place: q.get('place'),
  safe: q.has('safe') ? (q.get('safe')!.split(',').map((v) => Math.max(0, Number(v) || 0)).concat(0, 0).slice(0, 2) as [number, number]) : null,
  /** every URL parameter, for places that have their own switches */
  raw: q,
};
