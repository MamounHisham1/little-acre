import { ORDER_STALE_MS } from '../data/balance';
import type { GameState, GameEvent, ProducerState } from './types';
import { replaceOrder } from './orders';
import { settle } from './producers';

/** Applies everything that time alone changes. Returns the same object when nothing did. */
export function tick(state: GameState, now: number): { state: GameState; events: GameEvent[] } {
  let next = state;

  const plots = settleList(state.plots, now);
  if (plots.changed) next = { ...next, plots: plots.items };

  const producers = settleList(state.producers, now);
  if (producers.changed) next = { ...next, producers: producers.items };

  if (now >= next.orders.nextRefreshAt) {
    let refreshed = {
      ...next,
      orders: { ...next.orders, nextRefreshAt: now + ORDER_STALE_MS },
    };
    for (const order of next.orders.active) {
      if (now - order.createdAt >= ORDER_STALE_MS)
        refreshed = replaceOrder(refreshed, order.id, now);
    }
    next = refreshed;
  }

  return next === state ? { state, events: [] } : { state: next, events: [] };
}

/** Turns every "working" item whose time has come into "ready". */
function settleList<T extends { producer: ProducerState }>(
  items: readonly T[],
  now: number,
): { items: T[]; changed: boolean } {
  let changed = false;
  const settled = items.map((item) => {
    const producer = settle(item.producer, now);
    if (producer === item.producer) return item;
    changed = true;
    return { ...item, producer };
  });
  return { items: settled, changed };
}
