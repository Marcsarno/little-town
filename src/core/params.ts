// Debug switches. There is no settings menu in the game: everything tunable is a URL parameter.
//   ?day=5        start on day 5 (overrides the saved day)
//   ?elf=<id>     hide Gumdrop at this elf spot
//   ?nosave=1     do not read or write the save
//   ?fps=1        show the frame rate and render scale
//   ?scale=2      pin the render pixel ratio (screenshots; turns the automatic guard off)

const q = new URLSearchParams(location.search);
const num = (k: string) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : null);

export const params = {
  day: num('day'),
  elf: q.get('elf'),
  nosave: q.get('nosave') === '1',
  fps: q.get('fps') === '1',
  scale: num('scale'),
};
