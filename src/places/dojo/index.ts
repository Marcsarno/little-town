// Place `dojo`: Arianna's kids' jiu-jitsu class with Coach Rafa and her friends at the town's gym
// (docs/places/dojo.md). Play it alone: ?place=dojo (&nosave=1 in tests).
import type { PlaceDef } from '../registry';
import { DojoScene } from './scene';

const dojo: PlaceDef = {
  id: 'dojo',
  title: 'Jiu-Jitsu Gym',
  create: (ctx) => new DojoScene(ctx),
};

export default dojo;
