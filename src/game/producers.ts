import { PRODUCERS, type ProducerKind } from '../data/producers';
import type { GameState, ProducerState } from './types';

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
