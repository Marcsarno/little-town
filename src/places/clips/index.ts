// Place `clips`: the clip viewer (the clip pack, src/game/clip-pack.ts, on every person). A tool for
// the makers, not part of the game: open it with `?place=clips&nosave=1`. Only that URL loads it: for
// any other page this module exports null, so the router never lists it (the day card's outing
// picks from the places that load) and the town's "Where to?" sheet is built from town.json anyway.
import { params } from '../../core/params';
import type { PlaceDef } from '../registry';
import { ClipsScene } from './scene';

const clips: PlaceDef = {
  id: 'clips',
  title: 'Clips',
  create: (ctx) => new ClipsScene(ctx),
};

export default (params.place === 'clips' ? clips : null) as unknown as PlaceDef;
