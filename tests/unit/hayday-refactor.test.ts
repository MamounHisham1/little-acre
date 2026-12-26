import { describe, expect, it } from 'vitest';
import {
  ROADSIDE_MAX_BUY_MS,
  ROADSIDE_MIN_BUY_MS,
  STARTING_ROADSIDE_CRATES,
} from '../../src/data/balance';
import { GOODS, GOODS_IDS } from '../../src/data/goods';
import {
  MAX_CRATE_QUANTITY,
  MIN_CRATE_PRICE,
  buyerDelayMs,
  clampCratePrice,
  defaultPriceFor,
  maxPriceFor,
} from '../../src/data/pricing';
import { PRODUCERS } from '../../src/data/producers';
import {
  applyDelta,
  createInitialState,
  deserialize,
  reduce,
  serialize,
  tick,
  type Action,
  type GameState,
} from '../../src/game';

const T0 = 1_700_000_000_000;

function run(
  state: GameState,
  action: Action,
  now = T0,
): Extract<ReturnType<typeof reduce>, { ok: true }> {
  const result = reduce(state, action, now);
  if (!result.ok) throw new Error(`${action.type} was rejected: ${result.code} ${result.message}`);
  return result;
}

function rejected(state: GameState, action: Action, code: string, now = T0) {
  const result = reduce(state, action, now);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('unreachable');
  expect(result.code).toBe(code);
  expect(result.state).toBe(state);
}

describe('Hay Day pricing helpers', () => {
  it('computes exact default and max prices for key goods', () => {
    // Wheat D=1
    expect(defaultPriceFor(1, 1)).toBe(1);
    expect(defaultPriceFor(1, 10)).toBe(10);
    expect(maxPriceFor(1, 1)).toBe(3);
    expect(maxPriceFor(1, 10)).toBe(36);

    // Bread / flour D=6
    expect(defaultPriceFor(6, 1)).toBe(6);
    expect(defaultPriceFor(6, 10)).toBe(60);
    expect(maxPriceFor(6, 1)).toBe(21);
    expect(maxPriceFor(6, 10)).toBe(216);

    // Egg D=5
    expect(defaultPriceFor(5, 1)).toBe(5);
    expect(defaultPriceFor(5, 10)).toBe(50);
    expect(maxPriceFor(5, 1)).toBe(18);
    expect(maxPriceFor(5, 10)).toBe(180);

    // Milk D=9
    expect(defaultPriceFor(9, 1)).toBe(9);
    expect(defaultPriceFor(9, 10)).toBe(90);
    expect(maxPriceFor(9, 1)).toBe(32);
    expect(maxPriceFor(9, 10)).toBe(324);
  });

  it('clamps crate prices to integer range [MIN_CRATE_PRICE, maxPriceFor]', () => {
    expect(clampCratePrice(0, 1, 1)).toBe(MIN_CRATE_PRICE);
    expect(clampCratePrice(-10, 5, 10)).toBe(MIN_CRATE_PRICE);
    expect(clampCratePrice(999, 1, 10)).toBe(36);
    expect(clampCratePrice(12.6, 5, 10)).toBe(13);
    expect(clampCratePrice(12.2, 5, 10)).toBe(12);
  });

  it('scales buyer delay linearly between minMs at default and maxMs at max price', () => {
    const minMs = 15_000;
    const maxMs = 90_000;
    // Wheat x10: default=10, max=36
    expect(buyerDelayMs(1, 1, 10, minMs, maxMs)).toBe(minMs);
    expect(buyerDelayMs(10, 1, 10, minMs, maxMs)).toBe(minMs);
    expect(buyerDelayMs(36, 1, 10, minMs, maxMs)).toBe(maxMs);
    expect(buyerDelayMs(100, 1, 10, minMs, maxMs)).toBe(maxMs);
    // Midpoint price 23 is (23 - 10) / (36 - 10) = 0.5
    expect(buyerDelayMs(23, 1, 10, minMs, maxMs)).toBe(52_500);
  });
});

describe('GOODS catalog metadata', () => {
  it('gives every good a positive defaultPrice, unlockLevel >= 1, and non-empty source', () => {
    expect(GOODS_IDS.length).toBeGreaterThan(0);
    for (const id of GOODS_IDS) {
      const def = GOODS[id];
      expect(def.defaultPrice).toBeGreaterThan(0);
      expect(def.unlockLevel).toBeGreaterThanOrEqual(1);
      expect(def.source.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('roadside shop simulation', () => {
  it('lists a crate with clamped price, sells it on tick at sellAt, and collects coins', () => {
    let state = createInitialState(T0);
    state = { ...state, inventory: applyDelta(state.inventory, { wheat: 10 }) }; // 13 total
    const startCoins = state.player.coins;

    // Request an absurdly high price; it should clamp to maxPriceFor(1, 10) = 36
    const listed = run(state, {
      type: 'roadside.list',
      itemId: 'wheat',
      quantity: 10,
      price: 999,
    });
    expect(listed.events.map((e) => e.name)).toEqual(['roadside.listed']);
    expect(listed.state.inventory.wheat).toBe(3);

    const crate = listed.state.roadside!.crates[0];
    expect(crate.itemId).toBe('wheat');
    expect(crate.quantity).toBe(10);
    expect(crate.price).toBe(36);
    expect(crate.soldAt).toBeNull();
    expect(crate.sellAt).toBe(T0 + ROADSIDE_MAX_BUY_MS);

    // Before sellAt, crate stays unsold
    const early = tick(listed.state, crate.sellAt - 1);
    expect(early.state.roadside!.crates[0].soldAt).toBeNull();
    expect(early.events).toEqual([]);

    // Cannot collect before sold
    rejected(early.state, { type: 'roadside.collect', crateId: crate.id }, 'NOT_READY');

    // At sellAt, crate sells
    const sold = tick(listed.state, crate.sellAt);
    expect(sold.events.map((e) => e.name)).toEqual(['roadside.sold']);
    expect(sold.state.roadside!.crates[0].soldAt).toBe(crate.sellAt);

    // Cannot cancel once sold
    rejected(sold.state, { type: 'roadside.cancel', crateId: crate.id }, 'NOT_READY');

    // Collect grants coins and removes crate
    const collected = run(sold.state, { type: 'roadside.collect', crateId: crate.id });
    expect(collected.events.map((e) => e.name)).toEqual(['roadside.collected']);
    expect(collected.state.player.coins).toBe(startCoins + 36);
    expect(collected.state.roadside!.crates).toHaveLength(0);
  });

  it('cancels an unsold crate and returns goods to inventory', () => {
    const state = createInitialState(T0); // has 3 wheat
    const listed = run(state, {
      type: 'roadside.list',
      itemId: 'wheat',
      quantity: 2,
      price: 0, // clamps to MIN_CRATE_PRICE (1)
    });
    const crate = listed.state.roadside!.crates[0];
    expect(crate.price).toBe(MIN_CRATE_PRICE);
    expect(crate.sellAt).toBe(T0 + ROADSIDE_MIN_BUY_MS);
    expect(listed.state.inventory.wheat).toBe(1);

    const cancelled = run(listed.state, { type: 'roadside.cancel', crateId: crate.id });
    expect(cancelled.events.map((e) => e.name)).toEqual(['roadside.cancelled']);
    expect(cancelled.state.inventory.wheat).toBe(3);
    expect(cancelled.state.roadside!.crates).toHaveLength(0);
  });

  it('rejects invalid quantities, insufficient goods, and full crates', () => {
    let state = createInitialState(T0);
    state = { ...state, inventory: applyDelta(state.inventory, { wheat: 20 }) };

    rejected(state, { type: 'roadside.list', itemId: 'wheat', quantity: 0, price: 1 }, 'INVALID');
    rejected(
      state,
      { type: 'roadside.list', itemId: 'wheat', quantity: MAX_CRATE_QUANTITY + 1, price: 10 },
      'INVALID',
    );
    rejected(state, { type: 'roadside.list', itemId: 'wheat', quantity: 2.5, price: 5 }, 'INVALID');
    rejected(
      state,
      { type: 'roadside.list', itemId: 'egg', quantity: 1, price: 5 },
      'INSUFFICIENT_GOODS',
    );

    // Fill all STARTING_ROADSIDE_CRATES (4) crates
    let filled = state;
    for (let i = 0; i < STARTING_ROADSIDE_CRATES; i++) {
      filled = run(filled, {
        type: 'roadside.list',
        itemId: 'wheat',
        quantity: 1,
        price: 1,
      }).state;
    }
    expect(filled.roadside!.crates).toHaveLength(STARTING_ROADSIDE_CRATES);
    rejected(filled, { type: 'roadside.list', itemId: 'wheat', quantity: 1, price: 1 }, 'INVALID');
  });
});

describe('save migration', () => {
  it('migrates a legacy v1 save without roadside', () => {
    const state = createInitialState(T0);
    const parsed = JSON.parse(serialize(state, T0)) as Record<string, unknown>;
    delete parsed.roadside;

    const migrated = deserialize(JSON.stringify(parsed));
    expect(migrated).not.toBeNull();
    expect(migrated!.roadside).toEqual({ crates: [], maxCrates: 4 });
  });
});

describe('producer queue', () => {
  it('starts immediately when idle, queues a second job, rejects when full, and promotes on tick after collect', () => {
    const coopDef = PRODUCERS.coop;
    const base = createInitialState(T0);
    const state: GameState = {
      ...base,
      player: { ...base.player, level: Math.max(base.player.level, coopDef.level) },
      inventory: applyDelta(base.inventory, { corn: 10 }),
      producers: [
        {
          id: 'coop-1',
          kind: 'coop',
          producer: { phase: 'idle', recipeId: null, startedAt: null, readyAt: null },
        },
      ],
    };

    // First job starts immediately
    const first = run(state, { type: 'producer.queue', producerId: 'coop-1' }, T0);
    expect(first.events.map((e) => e.name)).toEqual(['producer.queued']);
    expect(first.state.producers[0].producer.phase).toBe('working');
    const firstReadyAt = first.state.producers[0].producer.readyAt!;
    expect(firstReadyAt).toBe(T0 + coopDef.durationMs);

    // Second job enters queue
    const second = run(first.state, { type: 'producer.queue', producerId: 'coop-1' }, T0 + 100);
    expect(second.events.map((e) => e.name)).toEqual(['producer.queued']);
    expect(second.state.producers[0].queue).toHaveLength(1);
    expect(second.state.producers[0].queue![0].startedAt).toBe(firstReadyAt);
    expect(second.state.producers[0].queue![0].readyAt).toBe(firstReadyAt + coopDef.durationMs);

    // Third job rejected (defaultSlots = 2)
    rejected(second.state, { type: 'producer.queue', producerId: 'coop-1' }, 'NOT_READY', T0 + 200);

    // Advance past firstReadyAt -> first job becomes ready while second remains queued
    const ready = tick(second.state, firstReadyAt);
    expect(ready.state.producers[0].producer.phase).toBe('ready');
    expect(ready.state.producers[0].queue).toHaveLength(1);

    // Collect first job -> producer becomes idle
    const collected = run(
      ready.state,
      { type: 'producer.collect', producerId: 'coop-1' },
      firstReadyAt,
    );
    expect(collected.state.producers[0].producer.phase).toBe('idle');
    expect(collected.state.producers[0].queue).toHaveLength(1);

    // Tick promotes queued job into active working state
    const promoted = tick(collected.state, firstReadyAt);
    expect(promoted.state.producers[0].producer.phase).toBe('working');
    expect(promoted.state.producers[0].queue).toHaveLength(0);
    expect(promoted.state.producers[0].producer.readyAt).toBe(firstReadyAt + coopDef.durationMs);
  });
});
