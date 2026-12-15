// Place `shoe_store`: the shoe store of quest 1, "The Shoe Situation" (docs/places/shoe_store.md).
import type { PlaceDef } from '../registry';
import { ShoeStoreScene } from './scene';

const store: PlaceDef = {
  id: 'shoe_store',
  title: 'Shoe Store',
  create: (ctx) => new ShoeStoreScene(ctx),
};

export default store;
