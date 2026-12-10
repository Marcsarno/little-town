// Place `town`: one open map where Arianna drives her kid car between places (docs/places/town.md).
import type { PlaceDef } from '../registry';
import { TownScene } from './scene';

const town: PlaceDef = {
  id: 'town',
  title: 'Town',
  create: (ctx) => new TownScene(ctx),
};

export default town;
