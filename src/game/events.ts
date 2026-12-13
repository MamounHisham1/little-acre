import type { EventName, GameEvent } from './types';

export function event(name: EventName, at: number, props: Record<string, unknown> = {}): GameEvent {
  return { name, at, props };
}
