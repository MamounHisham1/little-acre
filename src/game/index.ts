/**
 * The game simulation (CONTRACTS.md section 7): pure TypeScript, no DOM, no three.js.
 * Every function takes `now`; state is plain JSON and is never mutated.
 */
import type { GameState } from './types';
import { createInitialState } from './state';
import { tick } from './tick';
import { reduce } from './reduce';
import { loadState, saveState } from './save';

export * from './types';
export * from './events';
export * from './state';
export * from './tick';
export * from './reduce';
export * from './selectors';
export * from './save';
export { applyXp, levelForXp } from './levels';
export { availableTemplates, canProduce, rollOrder } from './orders';
export { idleProducer } from './producers';
export {
  applyDelta,
  capacity,
  count,
  hasAll,
  roomFor,
  roomForGoods,
  storeOf,
  used,
  formatGoods,
} from './inventory';

export const sim = {
  createInitialState,
  tick,
  reduce,
  save: (state: GameState) => saveState(state),
  load: () => loadState(),
} as const;
