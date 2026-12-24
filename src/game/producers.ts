import { PRODUCERS, type ProducerKind, type ProducerRecipe } from '../data/producers';
import type { GameState, Producer, ProducerState, ProductionJob } from './types';

export function idleProducer(): ProducerState {
  return { phase: 'idle', recipeId: null, startedAt: null, readyAt: null };
}

/** `working` becomes `ready` once its time has come; anything else is returned unchanged. */
export function settle(producer: ProducerState, now: number): ProducerState {
  if (producer.phase === 'working' && producer.readyAt !== null && producer.readyAt <= now) {
    return { ...producer, phase: 'ready' };
  }
  return producer;
}

export function nextProducerId(state: GameState, kind: ProducerKind): string {
  const same = state.producers.filter((producer) => producer.kind === kind).length;
  return `${kind}-${same + 1}`;
}

export function producerDef(kind: ProducerKind) {
  return PRODUCERS[kind];
}

export function isProducerKind(id: string): id is ProducerKind {
  return Object.prototype.hasOwnProperty.call(PRODUCERS, id);
}

export function producerMaxSlots(producer: Producer): number {
  return producer.maxSlots ?? PRODUCERS[producer.kind].defaultSlots;
}

export function producerQueue(producer: Producer): ProductionJob[] {
  return producer.queue ?? [];
}

export function findRecipe(kind: ProducerKind, recipeId?: string): ProducerRecipe | undefined {
  const recipes = PRODUCERS[kind].recipes;
  if (!recipeId) return recipes[0];
  return recipes.find((recipe) => recipe.id === recipeId) ?? recipes[0];
}
