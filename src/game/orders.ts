import { CROPS, isCrop } from '../data/crops';
import { PRODUCERS, type ProducerKind } from '../data/producers';
import { ORDER_TEMPLATES, type OrderTemplate } from '../data/orders';
import type { GameState, GoodsId, Order } from './types';
import { nextRandom } from './rng';

const PRODUCER_FOR_GOODS: Partial<Record<GoodsId, ProducerKind>> = {};
for (const def of Object.values(PRODUCERS)) {
  for (const goods of Object.keys(def.outputs) as GoodsId[]) PRODUCER_FOR_GOODS[goods] = def.kind;
}

/** Templates the player could actually fill now: right level, and able to produce every good. */
export function availableTemplates(state: GameState): OrderTemplate[] {
  return ORDER_TEMPLATES.filter(
    (template) =>
      template.weight > 0 &&
      template.minLevel <= state.player.level &&
      Object.keys(template.goods).every((id) => canProduce(state, id)),
  );
}

export function canProduce(state: GameState, goodsId: string): boolean {
  if (isCrop(goodsId)) return CROPS[goodsId].level <= state.player.level;
  const kind = PRODUCER_FOR_GOODS[goodsId as GoodsId];
  return kind !== undefined && state.producers.some((producer) => producer.kind === kind);
}

export function makeOrder(template: OrderTemplate, now: number, seed: number): Order {
  return {
    id: `order-${seed.toString(36)}-${template.id}`,
    templateId: template.id,
    goods: { ...template.goods },
    reward: { coins: template.coins, xp: template.xp },
    createdAt: now,
  };
}

/** Picks a template by weight using the state's own random seed. */
export function rollOrder(
  state: GameState,
  now: number,
  excludeIds: readonly string[] = [],
): { order: Order; state: GameState } {
  let pool = availableTemplates(state).filter((template) => !excludeIds.includes(template.id));
  if (pool.length === 0) pool = ORDER_TEMPLATES.filter((template) => template.id === 'wheat-6');
  const { value, seed } = nextRandom(state.rng.seed);
  const total = pool.reduce((sum, template) => sum + template.weight, 0);
  let pick = value * total;
  let chosen = pool[pool.length - 1];
  for (const template of pool) {
    pick -= template.weight;
    if (pick <= 0) {
      chosen = template;
      break;
    }
  }
  return {
    order: makeOrder(chosen, now, seed),
    state: { ...state, rng: { seed } },
  };
}

/** Replaces the order with `orderId` by a fresh one, keeping ORDER_COUNT orders active. */
export function replaceOrder(state: GameState, orderId: string, now: number): GameState {
  const rest = state.orders.active.filter((order) => order.id !== orderId);
  const rolled = rollOrder(
    state,
    now,
    rest.map((order) => order.templateId),
  );
  return {
    ...rolled.state,
    orders: { ...rolled.state.orders, active: [...rest, rolled.order] },
  };
}
