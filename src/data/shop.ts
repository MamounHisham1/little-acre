import { STORAGE_STEP } from './balance';
import { CROPS, type CropId } from './crops';
import { PRODUCERS, type ProducerKind } from './producers';
import type { GameState } from '../game/types';

export type ShopItemKind = 'seed' | 'producer' | 'decor' | 'storageUpgrade';

export interface ShopItem {
  id: string;
  kind: ShopItemKind;
  name: string;
  description: string;
  /** Base price in coins. Storage upgrades get dearer with every one bought. */
  price: number;
  level: number;
  /** A crop id, a producer kind, a decoration species id, or 'barn' / 'silo'. */
  ref: string;
  /** Species id shown as the item's picture, when it has one. */
  model?: string;
}

export const SHOP: ShopItem[] = [
  {
    id: 'seed-wheat',
    kind: 'seed',
    name: 'Wheat seeds',
    description: 'Grows in one minute.',
    price: CROPS.wheat.seedCost,
    level: 1,
    ref: 'wheat',
  },
  {
    id: 'seed-carrot',
    kind: 'seed',
    name: 'Carrot seeds',
    description: 'Grows in three minutes.',
    price: CROPS.carrot.seedCost,
    level: 1,
    ref: 'carrot',
  },
  {
    id: 'seed-tomato',
    kind: 'seed',
    name: 'Tomato seeds',
    description: 'Grows in three minutes.',
    price: CROPS.tomato.seedCost,
    level: 1,
    ref: 'tomato',
  },
  {
    id: 'seed-corn',
    kind: 'seed',
    name: 'Corn seeds',
    description: 'Grows in five minutes. Chickens love it.',
    price: CROPS.corn.seedCost,
    level: 1,
    ref: 'corn',
  },
  {
    id: 'seed-radish',
    kind: 'seed',
    name: 'Radish seeds',
    description: 'Grows in three minutes.',
    price: CROPS.radish.seedCost,
    level: 1,
    ref: 'radish',
  },
  {
    id: 'seed-pea',
    kind: 'seed',
    name: 'Pea seeds',
    description: 'Grows in eight minutes.',
    price: CROPS.pea.seedCost,
    level: CROPS.pea.level,
    ref: 'pea',
  },
  {
    id: 'coop',
    kind: 'producer',
    name: 'Chicken coop',
    description: 'Two chickens. Feed them corn and collect eggs.',
    price: PRODUCERS.coop.price,
    level: PRODUCERS.coop.level,
    ref: 'coop',
    model: 'coop',
  },
  {
    id: 'pasture',
    kind: 'producer',
    name: 'Pasture with a cow',
    description: 'Feed her wheat and collect milk.',
    price: PRODUCERS.pasture.price,
    level: PRODUCERS.pasture.level,
    ref: 'pasture',
    model: 'cow',
  },
  {
    id: 'windmill',
    kind: 'producer',
    name: 'Windmill',
    description: 'Turns wheat into flour.',
    price: PRODUCERS.windmill.price,
    level: PRODUCERS.windmill.level,
    ref: 'windmill',
    model: 'windmill',
  },
  {
    id: 'sunflower_patch',
    kind: 'decor',
    name: 'Sunflowers',
    description: 'Seven sunflowers in a cobbled ring.',
    price: 80,
    level: 2,
    ref: 'sunflower_patch',
    model: 'sunflower_patch',
  },
  {
    id: 'wildflower_bed',
    kind: 'decor',
    name: 'Flower bed',
    description: 'An octagonal bed of cottage flowers.',
    price: 90,
    level: 2,
    ref: 'wildflower_bed',
    model: 'wildflower_bed',
  },
  {
    id: 'birdbath',
    kind: 'decor',
    name: 'Birdbath',
    description: 'A limestone bath with two songbirds.',
    price: 140,
    level: 3,
    ref: 'birdbath',
    model: 'birdbath',
  },
  {
    id: 'picket_arbor',
    kind: 'decor',
    name: 'Bench and lamp',
    description: 'A teak bench under a coach lamp.',
    price: 160,
    level: 3,
    ref: 'picket_arbor',
    model: 'picket_arbor',
  },
  {
    id: 'hedge_topiary',
    kind: 'decor',
    name: 'Topiary',
    description: 'Clipped boxwood in two stone urns.',
    price: 120,
    level: 3,
    ref: 'hedge_topiary',
    model: 'hedge_topiary',
  },
  {
    id: 'white_gazebo',
    kind: 'decor',
    name: 'Gazebo',
    description: 'An octagonal garden pavilion.',
    price: 220,
    level: 4,
    ref: 'white_gazebo',
    model: 'white_gazebo',
  },
  {
    id: 'fountain',
    kind: 'decor',
    name: 'Fountain',
    description: 'A two-tier stone fountain.',
    price: 320,
    level: 4,
    ref: 'fountain',
    model: 'fountain',
  },
  {
    id: 'garden_arch',
    kind: 'decor',
    name: 'Rose arch',
    description: 'A cedar arbor covered in roses.',
    price: 180,
    level: 4,
    ref: 'garden_arch',
    model: 'garden_arch',
  },
  {
    id: 'upgrade-barn',
    kind: 'storageUpgrade',
    name: 'Bigger barn',
    description: `Adds ${STORAGE_STEP} barn space for eggs, milk and flour.`,
    price: 200,
    level: 1,
    ref: 'barn',
  },
  {
    id: 'upgrade-silo',
    kind: 'storageUpgrade',
    name: 'Bigger silo',
    description: `Adds ${STORAGE_STEP} silo space for crops.`,
    price: 200,
    level: 1,
    ref: 'silo',
  },
];

export const STORAGE_UPGRADE_STEP = 150;

export function shopItem(id: string): ShopItem | undefined {
  return SHOP.find((item) => item.id === id);
}

export function seedItemFor(crop: CropId): ShopItem {
  const item = shopItem(`seed-${crop}`);
  if (!item) throw new Error(`No shop item for crop ${crop}`);
  return item;
}

export function upgradePrice(state: GameState, ref: 'barn' | 'silo'): number {
  const bought = state.owned[`upgrade-${ref}`] ?? 0;
  return 200 + bought * STORAGE_UPGRADE_STEP;
}

/** The price the player pays right now. */
export function priceFor(state: GameState, item: ShopItem): number {
  return item.kind === 'storageUpgrade'
    ? upgradePrice(state, item.ref as 'barn' | 'silo')
    : item.price;
}

export function producerItem(kind: ProducerKind): ShopItem {
  const item = shopItem(kind);
  if (!item) throw new Error(`No shop item for producer ${kind}`);
  return item;
}
