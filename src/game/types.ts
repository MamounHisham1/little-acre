/**
 * Game simulation types — the contract between the simulation, the UI and the
 * features (CONTRACTS.md section 7). Types only: no logic, no DOM, no three.js.
 * Every name here is load-bearing for parallel slices; keep them exactly as written.
 */

export type GoodsId =
  'wheat' | 'tomato' | 'carrot' | 'corn' | 'radish' | 'pea' | 'egg' | 'milk' | 'flour';

export interface Plot {
  id: string;
  index: number;
  producer: ProducerState;
}

export interface ProductionJob {
  recipeId: string;
  startedAt: number;
  readyAt: number;
}

export interface RoadsideCrate {
  id: string;
  itemId: GoodsId;
  quantity: number;
  price: number;
  listedAt: number;
  sellAt: number;
  soldAt: number | null;
}

export interface Producer {
  id: string;
  kind: 'coop' | 'pasture' | 'windmill';
  producer: ProducerState;
  queue?: ProductionJob[];
  maxSlots?: number;
}

export interface Decoration {
  id: string;
  decorId: string;
  position: { x: number; z: number };
  rotation: number;
}

export interface GameState {
  version: 1;
  createdAt: number;
  lastSavedAt: number;
  player: { name: string | null; level: number; xp: number; coins: number; gems: number };
  rng: { seed: number };
  inventory: Partial<Record<GoodsId, number>>;
  /** barn: egg, milk, flour; silo: crops */
  storage: { barnCapacity: number; siloCapacity: number };
  plots: Plot[];
  producers: Producer[];
  orders: { active: Order[]; completed: number; nextRefreshAt: number };
  roadside?: { crates: RoadsideCrate[]; maxCrates: number };
  decorations: Decoration[];
  /** shop items bought and not yet placed, and one-time purchases */
  owned: Record<string, number>;
  unlocks: { seen: string[] };
  onboarding: { step: OnboardingStep };
  flags: Record<string, boolean | number | string>;
  stats: {
    sessions: number;
    firstSeenAt: number;
    lastSeenAt: number;
    harvests: number;
    ordersFilled: number;
  };
}

export type ProducerPhase = 'idle' | 'working' | 'ready';

export interface ProducerState {
  phase: ProducerPhase;
  recipeId: string | null;
  startedAt: number | null;
  readyAt: number | null;
}

export interface Order {
  id: string;
  templateId: string;
  goods: Partial<Record<GoodsId, number>>;
  reward: { coins: number; xp: number };
  createdAt: number;
}

export type OnboardingStep =
  | 'welcome'
  | 'plant'
  | 'wait-harvest'
  | 'gift-coop'
  | 'collect-eggs'
  | 'first-order'
  | 'level-up'
  | 'done';

export type Action =
  | { type: 'plot.plant'; plotId: string; cropId: GoodsId }
  | { type: 'plot.harvest'; plotId: string }
  | { type: 'producer.feed'; producerId: string }
  | { type: 'producer.collect'; producerId: string }
  | { type: 'producer.queue'; producerId: string; recipeId?: string }
  | { type: 'order.fill'; orderId: string }
  | { type: 'order.decline'; orderId: string }
  | { type: 'roadside.list'; itemId: GoodsId; quantity: number; price: number }
  | { type: 'roadside.collect'; crateId: string }
  | { type: 'roadside.cancel'; crateId: string }
  /** onboarding only: puts a template in the first slot */
  | { type: 'orders.ensure'; templateId: string }
  | { type: 'shop.buy'; itemId: string; quantity?: number }
  /** free grant: onboarding gifts, rewards */
  | { type: 'item.grant'; itemId: string; quantity?: number }
  | { type: 'shop.place'; itemId: string; position: { x: number; z: number }; rotation?: number }
  | { type: 'decoration.move'; id: string; position: { x: number; z: number }; rotation?: number }
  | { type: 'decoration.remove'; id: string }
  | { type: 'storage.upgrade'; kind: 'barn' | 'silo' }
  | { type: 'xp.add'; amount: number }
  | { type: 'onboarding.set'; step: OnboardingStep }
  | { type: 'flag.set'; key: string; value: boolean | number | string };

export type EventName =
  | 'crop.planted'
  | 'crop.harvested'
  | 'animal.fed'
  | 'animal.collected'
  | 'order.filled'
  | 'order.declined'
  | 'shop.bought'
  | 'item.granted'
  | 'producer.placed'
  | 'producer.queued'
  | 'roadside.listed'
  | 'roadside.sold'
  | 'roadside.collected'
  | 'roadside.cancelled'
  | 'decoration.placed'
  | 'decoration.moved'
  | 'decoration.removed'
  | 'storage.upgraded'
  | 'level.up'
  | 'unlock.revealed'
  | 'storage.full'
  | 'onboarding.advanced';

export interface GameEvent {
  name: EventName;
  at: number;
  props: Record<string, unknown>;
}

export type ErrorCode =
  | 'NOT_FOUND'
  | 'NOT_READY'
  | 'INSUFFICIENT_GOODS'
  | 'INSUFFICIENT_COINS'
  | 'LOCKED'
  | 'STORAGE_FULL'
  | 'INVALID';

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; code: ErrorCode; message: string; state: GameState };

export interface GameSim {
  createInitialState(now: number): GameState;
  tick(state: GameState, now: number): { state: GameState; events: GameEvent[] };
  reduce(state: GameState, action: Action, now: number): ActionResult;
  save(state: GameState): void;
  load(): GameState | null;
}
