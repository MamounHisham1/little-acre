import {
  ONBOARDING_FIRST_HARVEST,
  ROADSIDE_MAX_BUY_MS,
  ROADSIDE_MIN_BUY_MS,
  STARTING_ROADSIDE_CRATES,
  STORAGE_STEP,
  XP_PER_COLLECT,
  XP_PER_HARVEST,
} from '../data/balance';
import { CROPS, isCrop, type CropId } from '../data/crops';
import { clampToFarm } from '../data/farm';
import { GOODS, isGoods } from '../data/goods';
import { ORDER_TEMPLATES, type OrderTemplate } from '../data/orders';
import { MAX_CRATE_QUANTITY, buyerDelayMs, clampCratePrice } from '../data/pricing';
import { PRODUCERS, type ProducerKind } from '../data/producers';
import { priceFor, shopItem, type ShopItem } from '../data/shop';
import type {
  Action,
  ActionResult,
  Decoration,
  ErrorCode,
  GameEvent,
  GameState,
  GoodsId,
  OnboardingStep,
  ProducerState,
  ProductionJob,
  RoadsideCrate,
} from './types';
import { event } from './events';
import {
  applyDelta,
  count,
  formatGoods,
  hasAll,
  roomFor,
  storeOf,
  type GoodsAmounts,
} from './inventory';
import { applyXp } from './levels';
import { makeOrder, replaceOrder } from './orders';
import {
  findRecipe,
  idleProducer,
  isProducerKind,
  nextProducerId,
  producerMaxSlots,
  producerQueue,
  promoteQueuedJob,
} from './producers';
import { nextRandom } from './rng';

const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  'welcome',
  'plant',
  'wait-harvest',
  'gift-coop',
  'collect-eggs',
  'first-order',
  'level-up',
  'done',
];

const ok = (state: GameState, events: GameEvent[] = []): ActionResult => ({
  ok: true,
  state,
  events,
});
const fail = (state: GameState, code: ErrorCode, message: string): ActionResult => ({
  ok: false,
  code,
  message,
  state,
});

type Case<K extends Action['type']> = Extract<Action, { type: K }>;

/** The single reducer. A rejected action returns the original state and no events. */
export function reduce(state: GameState, action: Action, now: number): ActionResult {
  switch (action.type) {
    case 'plot.plant':
      return plant(state, action, now);
    case 'plot.harvest':
      return harvest(state, action, now);
    case 'producer.feed':
      return feed(state, action, now);
    case 'producer.collect':
      return collect(state, action, now);
    case 'producer.queue':
      return queueProducer(state, action, now);
    case 'order.fill':
      return fillOrder(state, action, now);
    case 'order.decline':
      return declineOrder(state, action, now);
    case 'roadside.list':
      return listRoadside(state, action, now);
    case 'roadside.collect':
      return collectRoadside(state, action, now);
    case 'roadside.cancel':
      return cancelRoadside(state, action, now);
    case 'orders.ensure':
      return ensureOrder(state, action, now);
    case 'shop.buy':
      return buy(state, action, now);
    case 'item.grant':
      return grant(state, action, now);
    case 'shop.place':
      return place(state, action, now);
    case 'decoration.move':
      return moveDecoration(state, action, now);
    case 'decoration.remove':
      return removeDecoration(state, action, now);
    case 'storage.upgrade':
      return upgradeStorage(state, action, now);
    case 'xp.add': {
      const xp = applyXp(state, action.amount, now);
      return ok(xp.state, xp.events);
    }
    case 'onboarding.set':
      return setOnboarding(state, action, now);
    case 'flag.set':
      return ok({ ...state, flags: { ...state.flags, [action.key]: action.value } });
    default:
      return fail(state, 'INVALID', 'Unknown action');
  }
}

function plant(state: GameState, action: Case<'plot.plant'>, now: number): ActionResult {
  const plot = state.plots.find((candidate) => candidate.id === action.plotId);
  if (!plot) return fail(state, 'NOT_FOUND', 'No such plot');
  const crop = isCrop(action.cropId) ? CROPS[action.cropId] : undefined;
  if (!crop) return fail(state, 'INVALID', 'That cannot be planted');
  if (plot.producer.phase !== 'idle') return fail(state, 'NOT_READY', 'This plot is busy');
  if (crop.level > state.player.level) {
    return fail(state, 'LOCKED', `${crop.name} unlocks at level ${crop.level}`);
  }
  if (count(state, crop.id) < 1)
    return fail(state, 'INSUFFICIENT_GOODS', `No ${crop.name} left to sow`);
  const readyAt = now + crop.durationMs;
  return ok(
    {
      ...state,
      inventory: applyDelta(state.inventory, { [crop.id]: -1 }),
      plots: state.plots.map((candidate) =>
        candidate.id === plot.id
          ? {
              ...candidate,
              producer: { phase: 'working', recipeId: crop.id, startedAt: now, readyAt },
            }
          : candidate,
      ),
    },
    [event('crop.planted', now, { plotId: plot.id, cropId: crop.id, readyAt })],
  );
}

function harvest(state: GameState, action: Case<'plot.harvest'>, now: number): ActionResult {
  const plot = state.plots.find((candidate) => candidate.id === action.plotId);
  if (!plot) return fail(state, 'NOT_FOUND', 'No such plot');
  const working = plot.producer;
  if (working.phase !== 'ready' || !working.recipeId)
    return fail(state, 'NOT_READY', 'Nothing to harvest yet');
  const crop = isCrop(working.recipeId) ? CROPS[working.recipeId] : undefined;
  if (!crop) return fail(state, 'INVALID', 'Unknown crop');
  // During the scripted opening the first harvest fills the starter order on its own.
  const amount =
    state.onboarding.step === 'wait-harvest' && plot.id === 'plot-1'
      ? ONBOARDING_FIRST_HARVEST
      : crop.yield;
  if (roomFor(state, 'silo') < amount) return fail(state, 'STORAGE_FULL', 'The silo is full');
  const rested: GameState = {
    ...state,
    inventory: applyDelta(state.inventory, { [crop.id]: amount }),
    plots: state.plots.map((candidate) =>
      candidate.id === plot.id ? { ...candidate, producer: idleProducer() } : candidate,
    ),
    stats: { ...state.stats, harvests: state.stats.harvests + 1 },
  };
  const xp = applyXp(rested, XP_PER_HARVEST, now);
  return ok(xp.state, [
    event('crop.harvested', now, { plotId: plot.id, cropId: crop.id, amount }),
    ...xp.events,
  ]);
}

function feed(state: GameState, action: Case<'producer.feed'>, now: number): ActionResult {
  const producer = state.producers.find((candidate) => candidate.id === action.producerId);
  if (!producer) return fail(state, 'NOT_FOUND', 'No such building');
  const def = PRODUCERS[producer.kind];
  if (producer.producer.phase === 'ready')
    return fail(state, 'NOT_READY', 'Collect what is waiting first');
  if (producer.producer.phase !== 'idle') return fail(state, 'NOT_READY', 'Already at work');
  if (!hasAll(state, def.inputs)) {
    return fail(state, 'INSUFFICIENT_GOODS', `Needs ${formatGoods(def.inputs)}`);
  }
  const readyAt = now + def.durationMs;
  return ok(
    {
      ...state,
      inventory: applyDelta(state.inventory, negate(def.inputs)),
      producers: state.producers.map((candidate) =>
        candidate.id === producer.id
          ? {
              ...candidate,
              producer: { phase: 'working', recipeId: producer.kind, startedAt: now, readyAt },
            }
          : candidate,
      ),
    },
    [event('animal.fed', now, { producerId: producer.id, kind: producer.kind, readyAt })],
  );
}

function collect(state: GameState, action: Case<'producer.collect'>, now: number): ActionResult {
  const producer = state.producers.find((candidate) => candidate.id === action.producerId);
  if (!producer) return fail(state, 'NOT_FOUND', 'No such building');
  if (producer.producer.phase !== 'ready')
    return fail(state, 'NOT_READY', 'Nothing to collect yet');
  const def = PRODUCERS[producer.kind];
  const total = Object.values(def.outputs).reduce((sum, n) => sum + (n ?? 0), 0);
  if (roomFor(state, 'barn') < total) return fail(state, 'STORAGE_FULL', 'The barn is full');
  const collected: GameState = {
    ...state,
    inventory: applyDelta(state.inventory, def.outputs),
    producers: state.producers.map((candidate) =>
      candidate.id === producer.id ? { ...candidate, producer: idleProducer() } : candidate,
    ),
  };
  const xp = applyXp(collected, XP_PER_COLLECT, now);
  return ok(xp.state, [
    event('animal.collected', now, {
      producerId: producer.id,
      kind: producer.kind,
      goods: def.outputs,
    }),
    ...xp.events,
  ]);
}

function queueProducer(
  state: GameState,
  action: Case<'producer.queue'>,
  now: number,
): ActionResult {
  const producer = state.producers.find((candidate) => candidate.id === action.producerId);
  if (!producer) return fail(state, 'NOT_FOUND', 'No such building');
  const recipe = findRecipe(producer.kind, action.recipeId);
  if (!recipe) return fail(state, 'NOT_FOUND', 'No such recipe');
  if (recipe.unlockLevel > state.player.level) {
    return fail(state, 'LOCKED', `${recipe.name} unlocks at level ${recipe.unlockLevel}`);
  }
  // Promote the head queued job first, if any, so a new job can never start ahead of it.
  const promoted = promoteQueuedJob(producer.producer, producerQueue(producer), now);
  const active = promoted.producer;
  const queue = promoted.queue ?? [];
  const usedSlots = queue.length + (active.phase !== 'idle' ? 1 : 0);
  if (usedSlots >= producerMaxSlots(producer)) {
    return fail(state, 'NOT_READY', 'All production slots are full');
  }
  if (!hasAll(state, recipe.inputs)) {
    return fail(state, 'INSUFFICIENT_GOODS', `Needs ${formatGoods(recipe.inputs)}`);
  }
  const inventory = applyDelta(state.inventory, negate(recipe.inputs));
  const withPromotion = state.producers.map((candidate) =>
    candidate.id === producer.id ? { ...candidate, producer: active, queue } : candidate,
  );
  if (active.phase === 'idle') {
    const readyAt = now + recipe.durationMs;
    return ok(
      {
        ...state,
        inventory,
        producers: withPromotion.map((candidate) =>
          candidate.id === producer.id
            ? {
                ...candidate,
                producer: { phase: 'working', recipeId: recipe.id, startedAt: now, readyAt },
              }
            : candidate,
        ),
      },
      [
        event('producer.queued', now, {
          producerId: producer.id,
          recipeId: recipe.id,
          startedAt: now,
          readyAt,
          slot: 0,
        }),
      ],
    );
  }
  const lastEnd = queue.length > 0 ? queue[queue.length - 1].readyAt : (active.readyAt ?? now);
  const startedAt = Math.max(now, lastEnd);
  const readyAt = startedAt + recipe.durationMs;
  const job: ProductionJob = { recipeId: recipe.id, startedAt, readyAt };
  return ok(
    {
      ...state,
      inventory,
      producers: withPromotion.map((candidate) =>
        candidate.id === producer.id ? { ...candidate, queue: [...queue, job] } : candidate,
      ),
    },
    [
      event('producer.queued', now, {
        producerId: producer.id,
        recipeId: recipe.id,
        startedAt,
        readyAt,
        slot: queue.length + 1,
      }),
    ],
  );
}

function roadsideOf(state: GameState): { crates: RoadsideCrate[]; maxCrates: number } {
  return state.roadside ?? { crates: [], maxCrates: STARTING_ROADSIDE_CRATES };
}

function listRoadside(state: GameState, action: Case<'roadside.list'>, now: number): ActionResult {
  if (!isGoods(action.itemId)) return fail(state, 'INVALID', 'Unknown item');
  if (Number.isNaN(action.price)) {
    // NaN survives Math.min/Math.max clamping and would store a crate that never sells.
    return fail(state, 'INVALID', 'The price must be a number');
  }
  if (
    !Number.isInteger(action.quantity) ||
    action.quantity < 1 ||
    action.quantity > MAX_CRATE_QUANTITY
  ) {
    return fail(state, 'INVALID', `Choose 1 to ${MAX_CRATE_QUANTITY}`);
  }
  if (count(state, action.itemId) < action.quantity) {
    return fail(state, 'INSUFFICIENT_GOODS', `Not enough ${GOODS[action.itemId].name}`);
  }
  const roadside = roadsideOf(state);
  if (roadside.crates.length >= roadside.maxCrates) {
    return fail(state, 'INVALID', 'All roadside crates are full');
  }
  const defaultUnitPrice = GOODS[action.itemId].defaultPrice;
  const price = clampCratePrice(action.price, defaultUnitPrice, action.quantity);
  const sellAt =
    now +
    buyerDelayMs(
      price,
      defaultUnitPrice,
      action.quantity,
      ROADSIDE_MIN_BUY_MS,
      ROADSIDE_MAX_BUY_MS,
    );
  let seq = roadside.crates.length;
  let id = `crate-${now.toString(36)}-${seq}`;
  while (roadside.crates.some((candidate) => candidate.id === id)) {
    seq++;
    id = `crate-${now.toString(36)}-${seq}`;
  }
  const crate: RoadsideCrate = {
    id,
    itemId: action.itemId,
    quantity: action.quantity,
    price,
    listedAt: now,
    sellAt,
    soldAt: null,
  };
  return ok(
    {
      ...state,
      inventory: applyDelta(state.inventory, { [action.itemId]: -action.quantity }),
      roadside: { ...roadside, crates: [...roadside.crates, crate] },
    },
    [
      event('roadside.listed', now, {
        crateId: crate.id,
        itemId: crate.itemId,
        quantity: crate.quantity,
        price: crate.price,
        sellAt: crate.sellAt,
      }),
    ],
  );
}

function collectRoadside(
  state: GameState,
  action: Case<'roadside.collect'>,
  now: number,
): ActionResult {
  const roadside = roadsideOf(state);
  const crate = roadside.crates.find((candidate) => candidate.id === action.crateId);
  if (!crate) return fail(state, 'NOT_FOUND', 'No such crate');
  if (crate.soldAt === null) return fail(state, 'NOT_READY', 'Not sold yet');
  return ok(
    {
      ...state,
      player: { ...state.player, coins: state.player.coins + crate.price },
      roadside: {
        ...roadside,
        crates: roadside.crates.filter((candidate) => candidate.id !== crate.id),
      },
    },
    [
      event('roadside.collected', now, {
        crateId: crate.id,
        itemId: crate.itemId,
        quantity: crate.quantity,
        price: crate.price,
      }),
    ],
  );
}

function cancelRoadside(
  state: GameState,
  action: Case<'roadside.cancel'>,
  now: number,
): ActionResult {
  const roadside = roadsideOf(state);
  const crate = roadside.crates.find((candidate) => candidate.id === action.crateId);
  if (!crate) return fail(state, 'NOT_FOUND', 'No such crate');
  if (crate.soldAt !== null) return fail(state, 'NOT_READY', 'Already sold');
  const store = storeOf(crate.itemId);
  if (roomFor(state, store) < crate.quantity) {
    return fail(state, 'STORAGE_FULL', `The ${store} is full`);
  }
  return ok(
    {
      ...state,
      inventory: applyDelta(state.inventory, { [crate.itemId]: crate.quantity }),
      roadside: {
        ...roadside,
        crates: roadside.crates.filter((candidate) => candidate.id !== crate.id),
      },
    },
    [
      event('roadside.cancelled', now, {
        crateId: crate.id,
        itemId: crate.itemId,
        quantity: crate.quantity,
      }),
    ],
  );
}

function fillOrder(state: GameState, action: Case<'order.fill'>, now: number): ActionResult {
  const order = state.orders.active.find((candidate) => candidate.id === action.orderId);
  if (!order) return fail(state, 'NOT_FOUND', 'No such order');
  if (!hasAll(state, order.goods)) {
    return fail(state, 'INSUFFICIENT_GOODS', `You still need ${shortfall(state, order.goods)}`);
  }
  const paid: GameState = {
    ...state,
    inventory: applyDelta(state.inventory, negate(order.goods)),
    player: { ...state.player, coins: state.player.coins + order.reward.coins },
    orders: { ...state.orders, completed: state.orders.completed + 1 },
    stats: { ...state.stats, ordersFilled: state.stats.ordersFilled + 1 },
  };
  const xp = applyXp(paid, order.reward.xp, now);
  return ok(replaceOrder(xp.state, order.id, now), [
    event('order.filled', now, {
      orderId: order.id,
      goods: order.goods,
      coins: order.reward.coins,
      xp: order.reward.xp,
    }),
    ...xp.events,
  ]);
}

function declineOrder(state: GameState, action: Case<'order.decline'>, now: number): ActionResult {
  const order = state.orders.active.find((candidate) => candidate.id === action.orderId);
  if (!order) return fail(state, 'NOT_FOUND', 'No such order');
  return ok(replaceOrder(state, order.id, now), [
    event('order.declined', now, { orderId: order.id }),
  ]);
}

function ensureOrder(state: GameState, action: Case<'orders.ensure'>, now: number): ActionResult {
  if (state.onboarding.step === 'done') return fail(state, 'LOCKED', 'Only during the opening');
  const template: OrderTemplate | undefined = ORDER_TEMPLATES.find(
    (t) => t.id === action.templateId,
  );
  if (!template) return fail(state, 'NOT_FOUND', 'No such order');
  const { seed } = nextRandom(state.rng.seed);
  const order = makeOrder(template, now, seed);
  const active = state.orders.active.map((current, index) => (index === 0 ? order : current));
  return ok(
    {
      ...state,
      rng: { seed },
      orders: { ...state.orders, active: active.length ? active : [order] },
    },
    [],
  );
}

function buy(state: GameState, action: Case<'shop.buy'>, now: number): ActionResult {
  const item = shopItem(action.itemId);
  if (!item) return fail(state, 'NOT_FOUND', 'The shop has no such item');
  const quantity = action.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1)
    return fail(state, 'INVALID', 'Choose at least one');
  if (item.kind !== 'seed' && quantity !== 1) return fail(state, 'INVALID', 'One at a time');
  if (item.level > state.player.level) {
    return fail(state, 'LOCKED', `${item.name} unlocks at level ${item.level}`);
  }
  const price = priceFor(state, item) * quantity;
  if (state.player.coins < price)
    return fail(state, 'INSUFFICIENT_COINS', `${item.name} costs ${price} coins`);
  const acquired = acquire(state, item, quantity, now, 'shop.bought');
  if (!acquired.ok) return acquired;
  return ok(
    { ...acquired.state, player: { ...state.player, coins: state.player.coins - price } },
    acquired.events,
  );
}

function grant(state: GameState, action: Case<'item.grant'>, now: number): ActionResult {
  const quantity = action.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1)
    return fail(state, 'INVALID', 'Choose at least one');
  const item = shopItem(action.itemId);
  if (item) return acquire(state, item, quantity, now, 'item.grant');
  if (isGoods(action.itemId)) {
    if (roomFor(state, storeOf(action.itemId)) < quantity) {
      return fail(state, 'STORAGE_FULL', `The ${storeOf(action.itemId)} is full`);
    }
    return ok({ ...state, inventory: applyDelta(state.inventory, { [action.itemId]: quantity }) }, [
      event('item.granted', now, { itemId: action.itemId, quantity, price: 0 }),
    ]);
  }
  return fail(state, 'NOT_FOUND', 'Unknown item');
}

/** Puts a shop item in the player's hands: goods in a store, an owned item, or an applied upgrade. */
function acquire(
  state: GameState,
  item: ShopItem,
  quantity: number,
  now: number,
  name: 'shop.bought' | 'item.grant',
): ActionResult {
  let next = state;
  if (item.kind === 'seed') {
    const crop = CROPS[item.ref as CropId];
    if (!crop) return fail(state, 'NOT_FOUND', 'Unknown seeds');
    if (roomFor(state, 'silo') < quantity) return fail(state, 'STORAGE_FULL', 'The silo is full');
    next = { ...next, inventory: applyDelta(state.inventory, { [crop.id]: quantity }) };
  } else if (item.kind === 'storageUpgrade') {
    next = applyUpgrade(next, item.ref);
  } else {
    next = {
      ...next,
      owned: { ...state.owned, [item.id]: (state.owned[item.id] ?? 0) + quantity },
    };
  }
  const price = name === 'shop.bought' ? priceFor(state, item) * quantity : 0;
  return ok(next, [
    event(name === 'shop.bought' ? 'shop.bought' : 'item.granted', now, {
      itemId: item.id,
      quantity,
      price,
    }),
  ]);
}

function place(state: GameState, action: Case<'shop.place'>, now: number): ActionResult {
  const item = shopItem(action.itemId);
  if (!item) return fail(state, 'NOT_FOUND', 'The shop has no such item');
  if (item.kind !== 'producer' && item.kind !== 'decor') {
    return fail(state, 'INVALID', 'That is not something you can place');
  }
  if ((state.owned[item.id] ?? 0) < 1)
    return fail(state, 'INSUFFICIENT_GOODS', 'You do not own one yet');
  const owned = { ...state.owned, [item.id]: (state.owned[item.id] ?? 0) - 1 };
  if (item.kind === 'producer') {
    const kind = item.ref as ProducerKind;
    if (!isProducerKind(kind)) return fail(state, 'INVALID', 'Unknown building');
    const id = nextProducerId(state, kind);
    // A building that arrives during the scripted opening comes with its first batch waiting,
    // so the first collect is instant.
    const ready: ProducerState =
      state.onboarding.step === 'done'
        ? idleProducer()
        : { phase: 'ready', recipeId: kind, startedAt: now, readyAt: now };
    return ok({ ...state, owned, producers: [...state.producers, { id, kind, producer: ready }] }, [
      event('producer.placed', now, { producerId: id, kind }),
    ]);
  }
  const decoration: Decoration = {
    id: `deco-${now.toString(36)}-${state.decorations.length}`,
    decorId: item.ref,
    position: clampToFarm(action.position),
    rotation: action.rotation ?? 0,
  };
  return ok({ ...state, owned, decorations: [...state.decorations, decoration] }, [
    event('decoration.placed', now, { id: decoration.id, decorId: decoration.decorId }),
  ]);
}

function moveDecoration(
  state: GameState,
  action: Case<'decoration.move'>,
  now: number,
): ActionResult {
  const decoration = state.decorations.find((candidate) => candidate.id === action.id);
  if (!decoration) return fail(state, 'NOT_FOUND', 'No such decoration');
  return ok(
    {
      ...state,
      decorations: state.decorations.map((candidate) =>
        candidate.id === decoration.id
          ? {
              ...candidate,
              position: clampToFarm(action.position),
              rotation: action.rotation ?? candidate.rotation,
            }
          : candidate,
      ),
    },
    [event('decoration.moved', now, { id: decoration.id })],
  );
}

function removeDecoration(
  state: GameState,
  action: Case<'decoration.remove'>,
  now: number,
): ActionResult {
  const decoration = state.decorations.find((candidate) => candidate.id === action.id);
  if (!decoration) return fail(state, 'NOT_FOUND', 'No such decoration');
  const item = shopItem(decoration.decorId);
  if (!item) return fail(state, 'INVALID', 'Unknown decoration');
  return ok(
    {
      ...state,
      decorations: state.decorations.filter((candidate) => candidate.id !== decoration.id),
      owned: { ...state.owned, [item.id]: (state.owned[item.id] ?? 0) + 1 },
    },
    [event('decoration.removed', now, { id: decoration.id, decorId: decoration.decorId })],
  );
}

function upgradeStorage(
  state: GameState,
  action: Case<'storage.upgrade'>,
  now: number,
): ActionResult {
  const item = shopItem(`upgrade-${action.kind}`);
  if (!item) return fail(state, 'NOT_FOUND', 'No such upgrade');
  const price = priceFor(state, item);
  if (state.player.coins < price)
    return fail(state, 'INSUFFICIENT_COINS', `You need ${price} coins`);
  const upgraded = applyUpgrade(state, action.kind);
  const key = action.kind === 'barn' ? 'barnCapacity' : 'siloCapacity';
  return ok({ ...upgraded, player: { ...state.player, coins: state.player.coins - price } }, [
    event('storage.upgraded', now, { kind: action.kind, capacity: upgraded.storage[key], price }),
  ]);
}

function applyUpgrade(state: GameState, ref: string): GameState {
  if (ref !== 'barn' && ref !== 'silo') return state;
  const key = ref === 'barn' ? 'barnCapacity' : 'siloCapacity';
  return {
    ...state,
    storage: { ...state.storage, [key]: state.storage[key] + STORAGE_STEP },
    owned: { ...state.owned, [`upgrade-${ref}`]: (state.owned[`upgrade-${ref}`] ?? 0) + 1 },
  };
}

function setOnboarding(
  state: GameState,
  action: Case<'onboarding.set'>,
  now: number,
): ActionResult {
  if (!ONBOARDING_STEPS.includes(action.step)) return fail(state, 'INVALID', 'Unknown step');
  if (state.onboarding.step === action.step) return ok(state);
  return ok({ ...state, onboarding: { step: action.step } }, [
    event('onboarding.advanced', now, { step: action.step }),
  ]);
}

function negate(needs: GoodsAmounts): GoodsAmounts {
  const out: GoodsAmounts = {};
  for (const [id, n] of Object.entries(needs)) out[id as GoodsId] = -(n ?? 0);
  return out;
}

function shortfall(state: GameState, needs: GoodsAmounts): string {
  const missing: GoodsAmounts = {};
  for (const [id, n] of Object.entries(needs)) {
    const lack = (n ?? 0) - count(state, id as GoodsId);
    if (lack > 0) missing[id as GoodsId] = lack;
  }
  return formatGoods(missing);
}
