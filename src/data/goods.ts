import type { GoodsId } from '../game/types';

export type GoodsKind = 'crop' | 'product' | 'feed' | 'material' | 'tool';

export interface GoodsDef {
  id: GoodsId;
  name: string;
  /** Crops live in the silo; animal products and processed goods live in the barn. */
  kind: GoodsKind;
  /** Hay Day base 1-unit price D before the 3.6x roadside slider. */
  defaultPrice: number;
  unlockLevel: number;
  /** Where the good comes from (e.g. 'field', 'coop', 'pasture', 'windmill'). */
  source: string;
}

export const GOODS: Record<GoodsId, GoodsDef> = {
  wheat: {
    id: 'wheat',
    name: 'Wheat',
    kind: 'crop',
    defaultPrice: 1,
    unlockLevel: 1,
    source: 'field',
  },
  tomato: {
    id: 'tomato',
    name: 'Tomato',
    kind: 'crop',
    defaultPrice: 12,
    unlockLevel: 1,
    source: 'field',
  },
  carrot: {
    id: 'carrot',
    name: 'Carrot',
    kind: 'crop',
    defaultPrice: 2,
    unlockLevel: 1,
    source: 'field',
  },
  corn: {
    id: 'corn',
    name: 'Corn',
    kind: 'crop',
    defaultPrice: 2,
    unlockLevel: 1,
    source: 'field',
  },
  radish: {
    id: 'radish',
    name: 'Radish',
    kind: 'crop',
    defaultPrice: 3,
    unlockLevel: 1,
    source: 'field',
  },
  pea: { id: 'pea', name: 'Pea', kind: 'crop', defaultPrice: 4, unlockLevel: 3, source: 'field' },
  egg: { id: 'egg', name: 'Egg', kind: 'product', defaultPrice: 5, unlockLevel: 2, source: 'coop' },
  milk: {
    id: 'milk',
    name: 'Milk',
    kind: 'product',
    defaultPrice: 9,
    unlockLevel: 5,
    source: 'pasture',
  },
  flour: {
    id: 'flour',
    name: 'Flour',
    kind: 'product',
    defaultPrice: 6,
    unlockLevel: 7,
    source: 'windmill',
  },
};

export const GOODS_IDS = Object.keys(GOODS) as GoodsId[];

export function isGoods(id: string): id is GoodsId {
  return Object.prototype.hasOwnProperty.call(GOODS, id);
}
