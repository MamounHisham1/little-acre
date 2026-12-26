import type { GoodsId } from '../game/types';

export type GoodsKind = 'crop' | 'product';

export interface GoodsDef {
  id: GoodsId;
  name: string;
  /** Crops live in the silo; animal products and processed goods live in the barn. */
  kind: GoodsKind;
}

export const GOODS: Record<GoodsId, GoodsDef> = {
  wheat: { id: 'wheat', name: 'Wheat', kind: 'crop' },
  tomato: { id: 'tomato', name: 'Tomato', kind: 'crop' },
  carrot: { id: 'carrot', name: 'Carrot', kind: 'crop' },
  corn: { id: 'corn', name: 'Corn', kind: 'crop' },
  radish: { id: 'radish', name: 'Radish', kind: 'crop' },
  pea: { id: 'pea', name: 'Pea', kind: 'crop' },
  egg: { id: 'egg', name: 'Egg', kind: 'product' },
  milk: { id: 'milk', name: 'Milk', kind: 'product' },
  flour: { id: 'flour', name: 'Flour', kind: 'product' },
};

export const GOODS_IDS = Object.keys(GOODS) as GoodsId[];

export function isGoods(id: string): id is GoodsId {
  return Object.prototype.hasOwnProperty.call(GOODS, id);
}
