import { ORDER_STALE_MS } from '../data/balance';
import type { GameState, GameEvent, Producer, ProducerState } from './types';
import { event } from './events';
import { replaceOrder } from './orders';
import { settle } from './producers';

/** Applies everything that time alone changes. Returns the same object when nothing did. */
export function tick(state: GameState, now: number): { state: GameState; events: GameEvent[] } {
  let next = state;
  const events: GameEvent[] = [];

  const plots = settleList(state.plots, now);
  if (plots.changed) next = { ...next, plots: plots.items };

  const producers = settleProducers(state.producers, now);
  if (producers.changed) next = { ...next, producers: producers.items };

  if (next.roadside) {
    let roadsideChanged = false;
    const crates = next.roadside.crates.map((crate) => {
      if (crate.soldAt === null && now >= crate.sellAt) {
        roadsideChanged = true;
        events.push(
          event('roadside.sold', now, {
            crateId: crate.id,
            itemId: crate.itemId,
            quantity: crate.quantity,
            price: crate.price,
          }),
        );
        return { ...crate, soldAt: now };
      }
      return crate;
    });
    if (roadsideChanged) {
      next = { ...next, roadside: { ...next.roadside, crates } };
    }
  }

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

  return next === state && events.length === 0 ? { state, events: [] } : { state: next, events };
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

/** Promotes the head queued job when a producer is idle, then settles working -> ready. */
function settleProducers(
  items: readonly Producer[],
  now: number,
): { items: Producer[]; changed: boolean } {
  let changed = false;
  const settled = items.map((item) => {
    let producer = item.producer;
    let queue = item.queue;
    let itemChanged = false;

    if (producer.phase === 'idle' && queue && queue.length > 0) {
      const [head, ...rest] = queue;
      const duration = Math.max(0, head.readyAt - head.startedAt);
      const startedAt = head.startedAt > now ? now : head.startedAt;
      const readyAt = head.startedAt > now ? now + duration : head.readyAt;
      producer = { phase: 'working', recipeId: head.recipeId, startedAt, readyAt };
      queue = rest;
      itemChanged = true;
    }

    const settledProducer = settle(producer, now);
    if (settledProducer !== producer) {
      producer = settledProducer;
      itemChanged = true;
    }

    if (!itemChanged) return item;
    changed = true;
    return queue !== undefined ? { ...item, producer, queue } : { ...item, producer };
  });
  return { items: settled, changed };
}
