import { signal, type ReadonlySignal } from '@preact/signals';
import {
  reduce,
  tick,
  type Action,
  type ActionResult,
  type GameEvent,
  type GameState,
} from '../game';

export type EventHandler = (event: GameEvent) => void;

export interface Store {
  readonly state: ReadonlySignal<GameState>;
  /** Applies a player action; emits its events when it is accepted. */
  dispatch(action: Action, now?: number): ActionResult;
  /** Internal bookkeeping (sessions, timestamps) that is not a player action. */
  setState(next: GameState): void;
  /** Applies what time alone changes. */
  advance(now: number): void;
  onEvent(handler: EventHandler): () => void;
}

export function createStore(initial: GameState): Store {
  const state = signal<GameState>(initial);
  const handlers = new Set<EventHandler>();
  const emit = (events: GameEvent[]) => {
    for (const event of events) for (const handler of handlers) handler(event);
  };
  return {
    state,
    dispatch(action, now = Date.now()) {
      const result = reduce(state.value, action, now);
      if (result.ok) {
        if (result.state !== state.value) state.value = result.state;
        emit(result.events);
      }
      return result;
    },
    setState(next) {
      if (next !== state.value) state.value = next;
    },
    advance(now) {
      const result = tick(state.value, now);
      if (result.state !== state.value) {
        state.value = result.state;
        emit(result.events);
      }
    },
    onEvent(handler) {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
  };
}
