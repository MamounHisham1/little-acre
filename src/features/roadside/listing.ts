import { effect, type ReadonlySignal, type Signal } from '@preact/signals';
import { GOODS_IDS } from '../../data/goods';
import { count } from '../../game/inventory';
import type { GameState, GoodsId } from '../../game/types';

/** Goods the player currently has in stock, in catalog order. */
export function stockedGoods(game: GameState): GoodsId[] {
  return GOODS_IDS.filter((id) => count(game, id) > 0);
}

/**
 * The good the sell form acts on: the chosen one while it is still in stock,
 * otherwise the first stocked good, so the form never sits on an empty choice.
 */
export function resolveActiveItem(selected: GoodsId | null, game: GameState): GoodsId | null {
  const stock = stockedGoods(game);
  return selected !== null && stock.includes(selected) ? selected : (stock[0] ?? null);
}

/**
 * Resets the listing controls whenever the good being listed changes, so a price
 * set for one good is never carried onto another after its stock runs out.
 */
export function watchListingItem(
  activeItem: ReadonlySignal<GoodsId | null>,
  quantity: Signal<number>,
  price: Signal<number | null>,
): void {
  let current = activeItem.value;
  effect(() => {
    const next = activeItem.value;
    if (next === current) return;
    current = next;
    quantity.value = 1;
    price.value = null;
  });
}
