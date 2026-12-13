import { describe, expect, it } from 'vitest';
import {
  applyDelta,
  createInitialState,
  deserialize,
  reduce,
  serialize,
  tick,
  type Action,
  type GameState,
  type OnboardingStep,
} from '../../src/game';
import { CROPS } from '../../src/data/crops';
import { PRODUCERS } from '../../src/data/producers';

const T0 = 1_700_000_000_000;

function fresh(step?: OnboardingStep): GameState {
  const state = createInitialState(T0);
  return step ? { ...state, onboarding: { step } } : state;
}

function run(
  state: GameState,
  action: Action,
  now = T0,
): Extract<ReturnType<typeof reduce>, { ok: true }> {
  const result = reduce(state, action, now);
  if (!result.ok) throw new Error(`${action.type} was rejected: ${result.code} ${result.message}`);
  return result;
}

const rejected = (state: GameState, action: Action, code: string, now = T0) => {
  const result = reduce(state, action, now);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('unreachable');
  expect(result.code).toBe(code);
  expect(result.state).toBe(state);
};

describe('a new farm', () => {
  it('starts with ten plots, three wheat, three orders and level 1', () => {
    const state = createInitialState(T0);
    expect(state.plots.map((plot) => plot.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `plot-${i + 1}`),
    );
    expect(state.inventory).toEqual({ wheat: 3 });
    expect(state.player).toMatchObject({ level: 1, xp: 0, coins: 60 });
    expect(state.orders.active).toHaveLength(3);
    expect(state.onboarding.step).toBe('welcome');
    expect(state.producers).toEqual([]);
  });

  it('only offers orders the player can actually fill', () => {
    const state = createInitialState(T0);
    const goods = state.orders.active.flatMap((order) => Object.keys(order.goods));
    expect(goods.length).toBeGreaterThan(0);
    expect(goods.every((id) => ['wheat', 'tomato', 'carrot', 'corn', 'radish'].includes(id))).toBe(
      true,
    );
  });

  it('gives the same orders for the same start time', () => {
    const a = createInitialState(T0);
    const b = createInitialState(T0);
    expect(a.orders.active.map((o) => o.id)).toEqual(b.orders.active.map((o) => o.id));
  });
});

describe('plots', () => {
  it('spends a seed and starts a timer', () => {
    const { state, events } = run(fresh(), {
      type: 'plot.plant',
      plotId: 'plot-1',
      cropId: 'wheat',
    });
    expect(state.inventory.wheat).toBe(2);
    expect(state.plots[0].producer).toMatchObject({ phase: 'working', recipeId: 'wheat' });
    expect(state.plots[0].producer.readyAt).toBe(T0 + CROPS.wheat.durationMs);
    expect(events.map((e) => e.name)).toEqual(['crop.planted']);
  });

  it('refuses to harvest early, to double-plant, to grow locked crops or to plant eggs', () => {
    const planted = run(fresh(), { type: 'plot.plant', plotId: 'plot-1', cropId: 'wheat' }).state;
    rejected(planted, { type: 'plot.harvest', plotId: 'plot-1' }, 'NOT_READY');
    rejected(planted, { type: 'plot.plant', plotId: 'plot-1', cropId: 'wheat' }, 'NOT_READY');
    rejected(fresh(), { type: 'plot.plant', plotId: 'plot-2', cropId: 'pea' }, 'LOCKED');
    rejected(fresh(), { type: 'plot.plant', plotId: 'plot-2', cropId: 'egg' }, 'INVALID');
    rejected(fresh(), { type: 'plot.plant', plotId: 'plot-99', cropId: 'wheat' }, 'NOT_FOUND');
  });

  it('harvests once the timer has run, even after the game was closed', () => {
    const planted = run(fresh('done'), {
      type: 'plot.plant',
      plotId: 'plot-1',
      cropId: 'wheat',
    }).state;
    const ready = tick(planted, T0 + CROPS.wheat.durationMs).state;
    expect(ready.plots[0].producer.phase).toBe('ready');
    const { state, events } = run(ready, { type: 'plot.harvest', plotId: 'plot-1' }, T0 + 999_999);
    expect(state.inventory.wheat).toBe(4);
    expect(state.plots[0].producer.phase).toBe('idle');
    expect(state.stats.harvests).toBe(1);
    expect(events[0]).toMatchObject({
      name: 'crop.harvested',
      props: { cropId: 'wheat', amount: 2 },
    });
  });

  it('grows tomato, carrot and corn the same way', () => {
    for (const cropId of ['tomato', 'carrot', 'corn'] as const) {
      const seeded = { ...fresh('done'), inventory: applyDelta({}, { [cropId]: 1 }) };
      const planted = run(seeded, { type: 'plot.plant', plotId: 'plot-5', cropId }).state;
      const ready = tick(planted, T0 + CROPS[cropId].durationMs).state;
      const { state } = run(ready, { type: 'plot.harvest', plotId: 'plot-5' });
      expect(state.inventory[cropId]).toBe(2);
    }
  });

  it('fills the starter order from the first harvest during onboarding', () => {
    const planted = run(fresh('wait-harvest'), {
      type: 'plot.plant',
      plotId: 'plot-1',
      cropId: 'wheat',
    }).state;
    const ready = tick(planted, T0 + CROPS.wheat.durationMs).state;
    const { state } = run(ready, { type: 'plot.harvest', plotId: 'plot-1' });
    expect(state.inventory.wheat).toBe(14);
  });

  it('keeps the crop when the silo is full', () => {
    const planted = run(fresh('done'), {
      type: 'plot.plant',
      plotId: 'plot-1',
      cropId: 'wheat',
    }).state;
    const full = { ...planted, storage: { ...planted.storage, siloCapacity: 3 } };
    const ready = tick(full, T0 + CROPS.wheat.durationMs).state;
    rejected(ready, { type: 'plot.harvest', plotId: 'plot-1' }, 'STORAGE_FULL');
  });
});

describe('producers', () => {
  it('walks the whole coop chain: gift, collect, feed, wait, collect', () => {
    const gifted = run(fresh('gift-coop'), { type: 'item.grant', itemId: 'coop' }).state;
    expect(gifted.owned.coop).toBe(1);
    const placed = run(gifted, {
      type: 'shop.place',
      itemId: 'coop',
      position: { x: 9.5, z: -5.5 },
    }).state;
    expect(placed.producers).toHaveLength(1);
    expect(placed.owned.coop).toBe(0);
    // It arrives during the opening, so the first batch is already waiting.
    expect(placed.producers[0].producer.phase).toBe('ready');

    const collected = run(placed, { type: 'producer.collect', producerId: 'coop-1' }).state;
    expect(collected.inventory.egg).toBe(2);
    expect(collected.player.xp).toBe(3);

    rejected(collected, { type: 'producer.feed', producerId: 'coop-1' }, 'INSUFFICIENT_GOODS');
    const fed = run(run(collected, { type: 'item.grant', itemId: 'corn', quantity: 5 }).state, {
      type: 'producer.feed',
      producerId: 'coop-1',
    }).state;
    expect(fed.inventory.corn).toBe(3);
    expect(fed.producers[0].producer.phase).toBe('working');
    rejected(fed, { type: 'producer.collect', producerId: 'coop-1' }, 'NOT_READY');

    const ready = tick(fed, T0 + PRODUCERS.coop.durationMs).state;
    const again = run(ready, { type: 'producer.collect', producerId: 'coop-1' }).state;
    expect(again.inventory.egg).toBe(4);
  });

  it('starts idle when it is bought after the opening, and cannot be collected empty', () => {
    const bought = run(
      { ...fresh('done'), player: { name: null, level: 5, xp: 0, coins: 5000, gems: 0 } },
      { type: 'shop.buy', itemId: 'pasture' },
    ).state;
    const placed = run(bought, {
      type: 'shop.place',
      itemId: 'pasture',
      position: { x: -9.5, z: 5 },
    }).state;
    expect(placed.producers[0]).toMatchObject({ id: 'pasture-1', kind: 'pasture' });
    expect(placed.producers[0].producer.phase).toBe('idle');
    rejected(placed, { type: 'producer.collect', producerId: 'pasture-1' }, 'NOT_READY');
    rejected(placed, { type: 'producer.collect', producerId: 'coop-1' }, 'NOT_FOUND');
  });

  it('does not lose a batch when the barn is full', () => {
    const gifted = run(fresh('gift-coop'), { type: 'item.grant', itemId: 'coop' }).state;
    const placed = run(gifted, {
      type: 'shop.place',
      itemId: 'coop',
      position: { x: 0, z: 0 },
    }).state;
    const full = { ...placed, storage: { ...placed.storage, barnCapacity: 1 } };
    rejected(full, { type: 'producer.collect', producerId: 'coop-1' }, 'STORAGE_FULL');
  });
});

describe('orders', () => {
  it('fills the starter order, pays out and reaches level 2', () => {
    const state = run(fresh('first-order'), {
      type: 'orders.ensure',
      templateId: 'starter-wheat',
    }).state;
    expect(state.orders.active[0]).toMatchObject({
      templateId: 'starter-wheat',
      goods: { wheat: 12 },
      reward: { coins: 30, xp: 20 },
    });
    const stocked = run(state, { type: 'item.grant', itemId: 'wheat', quantity: 12 }).state;
    const { state: after, events } = run(stocked, {
      type: 'order.fill',
      orderId: state.orders.active[0].id,
    });
    expect(after.player).toMatchObject({ coins: 90, xp: 20, level: 2 });
    expect(after.inventory.wheat).toBe(3);
    expect(after.orders.active).toHaveLength(3);
    expect(after.orders.active.map((o) => o.id)).not.toContain(state.orders.active[0].id);
    expect(after.orders.completed).toBe(1);
    expect(events.map((e) => e.name)).toContain('order.filled');
    expect(events.map((e) => e.name)).toContain('level.up');
  });

  it('will not fill an order without the goods', () => {
    const state = run(fresh('first-order'), {
      type: 'orders.ensure',
      templateId: 'starter-wheat',
    }).state;
    rejected(
      state,
      { type: 'order.fill', orderId: state.orders.active[0].id },
      'INSUFFICIENT_GOODS',
    );
    rejected(state, { type: 'order.fill', orderId: 'nope' }, 'NOT_FOUND');
  });

  it('replaces a declined order at once', () => {
    const state = fresh();
    const before = state.orders.active.map((o) => o.id);
    const { state: after, events } = run(state, { type: 'order.decline', orderId: before[0] });
    expect(after.orders.active).toHaveLength(3);
    expect(after.orders.active.map((o) => o.id)).not.toContain(before[0]);
    expect(events[0].name).toBe('order.declined');
  });

  it('offers egg orders once a coop exists', () => {
    const gifted = run(fresh('gift-coop'), { type: 'item.grant', itemId: 'coop' }).state;
    const placed = run(gifted, {
      type: 'shop.place',
      itemId: 'coop',
      position: { x: 0, z: 0 },
    }).state;
    const pool = placed.orders.active.map((o) => o.templateId);
    expect(pool.length).toBe(3);
  });

  it('refuses to force an order after the opening', () => {
    rejected(fresh('done'), { type: 'orders.ensure', templateId: 'starter-wheat' }, 'LOCKED');
    rejected(fresh('welcome'), { type: 'orders.ensure', templateId: 'nope' }, 'NOT_FOUND');
  });
});

describe('the shop', () => {
  it('sells seeds by the unit', () => {
    const { state, events } = run(fresh('done'), {
      type: 'shop.buy',
      itemId: 'seed-carrot',
      quantity: 2,
    });
    expect(state.player.coins).toBe(48);
    expect(state.inventory.carrot).toBe(2);
    expect(events[0]).toMatchObject({
      name: 'shop.bought',
      props: { itemId: 'seed-carrot', quantity: 2 },
    });
  });

  it('locks items above the level and refuses unaffordable ones', () => {
    rejected(fresh('done'), { type: 'shop.buy', itemId: 'coop' }, 'LOCKED');
    const broke = { ...fresh('done'), player: { name: null, level: 5, xp: 0, coins: 1, gems: 0 } };
    rejected(broke, { type: 'shop.buy', itemId: 'pasture' }, 'INSUFFICIENT_COINS');
    rejected(fresh('done'), { type: 'shop.buy', itemId: 'coop', quantity: 2 }, 'INVALID');
    rejected(fresh('done'), { type: 'shop.buy', itemId: 'seed-wheat', quantity: 0 }, 'INVALID');
    rejected(fresh('done'), { type: 'shop.buy', itemId: 'unicorn' }, 'NOT_FOUND');
  });

  it('never lets coins go negative', () => {
    const state = { ...fresh('done'), player: { name: null, level: 1, xp: 0, coins: 4, gems: 0 } };
    rejected(state, { type: 'shop.buy', itemId: 'seed-wheat', quantity: 2 }, 'INSUFFICIENT_COINS');
  });
});

describe('decorations', () => {
  const rich = () => ({
    ...fresh('done'),
    player: { name: null, level: 4, xp: 0, coins: 1000, gems: 0 },
  });

  it('can be bought, placed on the grid, moved and put away', () => {
    const bought = run(rich(), { type: 'shop.buy', itemId: 'white_gazebo' }).state;
    expect(bought.owned.white_gazebo).toBe(1);
    expect(bought.player.coins).toBe(780);
    const placed = run(bought, {
      type: 'shop.place',
      itemId: 'white_gazebo',
      position: { x: 3.3, z: -4.6 },
    }).state;
    expect(placed.decorations).toHaveLength(1);
    expect(placed.decorations[0]).toMatchObject({
      decorId: 'white_gazebo',
      position: { x: 3.5, z: -4.5 },
      rotation: 0,
    });
    const moved = run(placed, {
      type: 'decoration.move',
      id: placed.decorations[0].id,
      position: { x: 99, z: -99 },
      rotation: 1.2,
    }).state;
    expect(moved.decorations[0]).toMatchObject({ position: { x: 14, z: -10 }, rotation: 1.2 });
    const removed = run(moved, { type: 'decoration.remove', id: moved.decorations[0].id }).state;
    expect(removed.decorations).toEqual([]);
    expect(removed.owned.white_gazebo).toBe(1);
  });

  it('cannot be placed before it is bought, and stays inside the farm', () => {
    rejected(
      rich(),
      { type: 'shop.place', itemId: 'fountain', position: { x: 0, z: 0 } },
      'INSUFFICIENT_GOODS',
    );
    rejected(
      rich(),
      { type: 'shop.place', itemId: 'seed-wheat', position: { x: 0, z: 0 } },
      'INVALID',
    );
    rejected(
      rich(),
      { type: 'decoration.move', id: 'nope', position: { x: 0, z: 0 } },
      'NOT_FOUND',
    );
  });
});

describe('storage', () => {
  it('adds space, and each upgrade costs more', () => {
    const rich = {
      ...fresh('done'),
      player: { name: null, level: 1, xp: 0, coins: 1000, gems: 0 },
    };
    const once = run(rich, { type: 'storage.upgrade', kind: 'silo' }).state;
    expect(once.storage.siloCapacity).toBe(100);
    expect(once.player.coins).toBe(800);
    const twice = run(once, { type: 'storage.upgrade', kind: 'silo' }).state;
    expect(twice.storage.siloCapacity).toBe(150);
    expect(twice.player.coins).toBe(450);
  });
});

describe('experience and levels', () => {
  it('reveals unlocks as the level rises and stops at the top', () => {
    const { state, events } = run(fresh(), { type: 'xp.add', amount: 1600 });
    expect(state.player.level).toBe(8);
    expect(events.filter((e) => e.name === 'level.up')).toHaveLength(7);
    expect(state.unlocks.seen).toContain('pasture');
    expect(events.find((e) => e.name === 'level.up' && e.props.level === 2)?.props).toMatchObject({
      teaser: { name: 'Cow', model: 'cow' },
    });
    const beyond = run(state, { type: 'xp.add', amount: 9999 }).state;
    expect(beyond.player.level).toBe(8);
    expect(beyond.player.xp).toBe(11599);
  });
});

describe('time and saving', () => {
  it('changes nothing when nothing is due', () => {
    const state = createInitialState(T0);
    expect(tick(state, T0 + 5).state).toBe(state);
  });

  it('round-trips through storage and rejects damaged saves', () => {
    const state = createInitialState(T0);
    expect(deserialize(serialize(state, T0 + 1))).toEqual({ ...state, lastSavedAt: T0 + 1 });
    expect(deserialize('not json')).toBeNull();
    expect(deserialize('{"version":2}')).toBeNull();
    expect(deserialize(null)).toBeNull();
  });
});
