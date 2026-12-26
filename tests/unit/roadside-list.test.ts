import { describe, expect, it } from 'vitest';
import { maxPriceFor, MIN_CRATE_PRICE } from '../../src/data/pricing';
import {
  applyDelta,
  createInitialState,
  reduce,
  type Action,
  type GameState,
} from '../../src/game';

const T0 = 1_700_000_000_000;

const rejected = (state: GameState, action: Action, code: string, now = T0) => {
  const result = reduce(state, action, now);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('unreachable');
  expect(result.code).toBe(code);
  expect(result.state).toBe(state);
};

function wheatState(): GameState {
  const base = createInitialState(T0);
  return { ...base, inventory: applyDelta(base.inventory, { wheat: 10 }) };
}

describe('roadside listing validation', () => {
  it('rejects a NaN price instead of storing a crate that can never sell', () => {
    rejected(
      wheatState(),
      { type: 'roadside.list', itemId: 'wheat', quantity: 1, price: Number.NaN },
      'INVALID',
    );
  });

  it('clamps infinite prices into the valid range', () => {
    const listed = reduce(
      wheatState(),
      { type: 'roadside.list', itemId: 'wheat', quantity: 1, price: Number.POSITIVE_INFINITY },
      T0,
    );
    expect(listed.ok).toBe(true);
    if (listed.ok) expect(listed.state.roadside?.crates[0]?.price).toBe(maxPriceFor(1, 1));

    const cheap = reduce(
      wheatState(),
      { type: 'roadside.list', itemId: 'wheat', quantity: 1, price: Number.NEGATIVE_INFINITY },
      T0,
    );
    expect(cheap.ok).toBe(true);
    if (cheap.ok) expect(cheap.state.roadside?.crates[0]?.price).toBe(MIN_CRATE_PRICE);
  });
});
