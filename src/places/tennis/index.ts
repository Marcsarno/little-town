// Place `tennis`: Arianna's tennis lesson with her coach at the town's tennis club
// (docs/places/tennis.md). Play it alone: ?place=tennis (&nosave=1 in tests).
import type { PlaceDef } from '../registry';
import { TennisScene } from './scene';

const tennis: PlaceDef = {
  id: 'tennis',
  title: 'Tennis Club',
  create: (ctx) => new TennisScene(ctx),
};

export default tennis;
