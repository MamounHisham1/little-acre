import { LEVELS, MAX_LEVEL, levelDef } from '../data/levels';
import type { GameState } from './types';
import type { GameEvent } from './types';
import { event } from './events';

export function levelForXp(xp: number): number {
  let level = 1;
  for (const def of LEVELS) {
    if (xp >= def.xpToReach) level = def.level;
  }
  return level;
}

/** Adds experience; a new level emits `level.up` and `unlock.revealed` for each new unlock. */
export function applyXp(
  state: GameState,
  amount: number,
  now: number,
): { state: GameState; events: GameEvent[] } {
  if (!(amount > 0)) return { state, events: [] };
  const xp = state.player.xp + Math.floor(amount);
  const level = levelForXp(xp);
  if (level === state.player.level) {
    return { state: { ...state, player: { ...state.player, xp } }, events: [] };
  }
  const events: GameEvent[] = [];
  let seen = state.unlocks.seen;
  for (let l = state.player.level + 1; l <= level; l++) {
    const def = levelDef(l);
    for (const unlock of def.unlocks) {
      if (unlock.itemId && !seen.includes(unlock.itemId)) {
        seen = [...seen, unlock.itemId];
        events.push(event('unlock.revealed', now, { itemId: unlock.itemId, level: l }));
      }
    }
    events.push(
      event('level.up', now, {
        level: l,
        unlocks: def.unlocks.map((unlock) => unlock.label),
        teaser: def.teaser,
      }),
    );
  }
  return {
    state: { ...state, player: { ...state.player, xp, level }, unlocks: { seen } },
    events,
  };
}

export function selectLevelProgress(state: GameState): {
  level: number;
  xp: number;
  intoLevel: number;
  needed: number;
  maxed: boolean;
} {
  const current = levelDef(state.player.level);
  const maxed = state.player.level >= MAX_LEVEL;
  const next = maxed ? current : levelDef(state.player.level + 1);
  return {
    level: state.player.level,
    xp: state.player.xp,
    intoLevel: state.player.xp - current.xpToReach,
    needed: Math.max(1, next.xpToReach - current.xpToReach),
    maxed,
  };
}
