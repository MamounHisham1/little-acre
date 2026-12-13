import type { GoodsId } from '../game/types';

/** One emoji per good, so the interface needs no icon assets. */
export const GOODS_ICON: Record<GoodsId, string> = {
  wheat: '🌾',
  tomato: '🍅',
  carrot: '🥕',
  corn: '🌽',
  radish: '🥬',
  pea: '🟢',
  egg: '🥚',
  milk: '🥛',
  flour: '🥣',
};
