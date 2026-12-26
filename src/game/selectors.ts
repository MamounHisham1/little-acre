import { GOODS, isGoods } from '../data/goods';
import { levelDef, MAX_LEVEL } from '../data/levels';
import { priceFor, shopItem } from '../data/shop';
import type { GameState, GoodsId } from './types';
import { count, used, type StoreKind } from './inventory';
import { selectLevelProgress } from './levels';

export { selectLevelProgress };

export const selectReadyPlots = (state: GameState) =>
  state.plots.filter((plot) => plot.producer.phase === 'ready');
export const selectWorkingPlots = (state: GameState) =>
  state.plots.filter((plot) => plot.producer.phase === 'working');

export const selectInventoryCount = (state: GameState, goods: GoodsId) => count(state, goods);

export function selectStorageUsage(
  state: GameState,
  kind: StoreKind,
): { used: number; capacity: number } {
  return {
    used: used(state, kind),
    capacity: kind === 'silo' ? state.storage.siloCapacity : state.storage.barnCapacity,
  };
}

export function selectUnlocked(state: GameState, itemId: string): boolean {
  const item = shopItem(itemId);
  return item ? item.level <= state.player.level : false;
}

export function selectCanAfford(state: GameState, itemId: string): boolean {
  const item = shopItem(itemId);
  return item ? state.player.coins >= priceFor(state, item) : false;
}

/** What the next level-up screen will tease, or null at the top level. */
export function selectNextUnlock(state: GameState) {
  return state.player.level >= MAX_LEVEL ? null : levelDef(state.player.level + 1).teaser;
}

export const selectReadyProducers = (state: GameState) =>
  state.producers.filter((producer) => producer.producer.phase === 'ready');

export const selectIdleProducers = (state: GameState) =>
  state.producers.filter((producer) => producer.producer.phase === 'idle');

export function goodsName(id: string): string {
  return isGoods(id) ? GOODS[id].name : id;
}
