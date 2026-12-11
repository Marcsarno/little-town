// Place `squishy_shop`: the machine, the collection shelf and squeezing (docs/places/squishy_shop.md).
import type { PlaceDef } from '../registry';
import { ShopScene } from './scene';

const shop: PlaceDef = {
  id: 'squishy_shop',
  title: 'Squishy Shop',
  create: (ctx) => new ShopScene(ctx),
};

export default shop;
