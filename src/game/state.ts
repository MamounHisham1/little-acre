import {
  ORDER_COUNT,
  ORDER_STALE_MS,
  STARTING_BARN,
  STARTING_COINS,
  STARTING_ROADSIDE_CRATES,
  STARTING_SILO,
} from '../data/balance';
import { PLOT_POSITIONS } from '../data/farm';
import type { GameState } from './types';
import { idleProducer } from './producers';
import { rollOrder } from './orders';

/** A fresh farm: ten empty plots, three wheat, a few coins and three orders. */
export function createInitialState(now: number): GameState {
  const seed = (Math.floor(now / 1000) ^ 0x9e3779b9) >>> 0;
  let state: GameState = {
    version: 1,
    createdAt: now,
    lastSavedAt: now,
    player: { name: null, level: 1, xp: 0, coins: STARTING_COINS, gems: 0 },
    rng: { seed },
    inventory: { wheat: 3 },
    storage: { barnCapacity: STARTING_BARN, siloCapacity: STARTING_SILO },
    plots: PLOT_POSITIONS.map((_, index) => ({
      id: `plot-${index + 1}`,
      index,
      producer: idleProducer(),
    })),
    producers: [],
    orders: { active: [], completed: 0, nextRefreshAt: now + ORDER_STALE_MS },
    roadside: { crates: [], maxCrates: STARTING_ROADSIDE_CRATES },
    decorations: [],
    owned: {},
    unlocks: { seen: [] },
    onboarding: { step: 'welcome' },
    flags: {},
    stats: { sessions: 1, firstSeenAt: now, lastSeenAt: now, harvests: 0, ordersFilled: 0 },
  };
  for (let i = 0; i < ORDER_COUNT; i++) {
    // No two of the opening orders ask for the same thing.
    const rolled = rollOrder(
      state,
      now,
      state.orders.active.map((order) => order.templateId),
    );
    state = {
      ...rolled.state,
      orders: { ...rolled.state.orders, active: [...state.orders.active, rolled.order] },
    };
  }
  return state;
}
