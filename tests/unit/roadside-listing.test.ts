import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import {
  resolveActiveItem,
  stockedGoods,
  watchListingItem,
} from '../../src/features/roadside/listing';
import { applyDelta, createInitialState, type GameState, type GoodsId } from '../../src/game';

const T0 = 1_700_000_000_000;

function farm(): GameState {
  const base = createInitialState(T0);
  return { ...base, inventory: applyDelta(base.inventory, { wheat: 6, corn: 2 }) };
}

describe('roadside sell form state', () => {
  it('falls back to the first stocked good when the chosen one runs out', () => {
    const game = farm();
    expect(stockedGoods(game)).toEqual(['wheat', 'corn']);
    expect(resolveActiveItem('wheat', game)).toBe('wheat');
    expect(resolveActiveItem('egg', game)).toBe('wheat');
    expect(resolveActiveItem(null, game)).toBe('wheat');
    const bare = { ...createInitialState(T0), inventory: {} };
    expect(stockedGoods(bare)).toEqual([]);
    expect(resolveActiveItem('wheat', bare)).toBeNull();
  });

  it('resets quantity and price when the good being listed changes', () => {
    const quantity = signal(5);
    const price = signal<number | null>(42);
    const activeItem = signal<GoodsId | null>('wheat');
    watchListingItem(activeItem, quantity, price);

    // The same good again changes nothing.
    activeItem.value = 'wheat';
    expect(quantity.value).toBe(5);
    expect(price.value).toBe(42);

    // A different good goes back to one unit at the default price.
    activeItem.value = 'corn';
    expect(quantity.value).toBe(1);
    expect(price.value).toBeNull();

    // The stock empties: the form resets there too.
    activeItem.value = null;
    expect(quantity.value).toBe(1);
    expect(price.value).toBeNull();
  });
});
