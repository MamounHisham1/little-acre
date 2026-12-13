import { describe, expect, it } from 'vitest';
import type { Action, ErrorCode, EventName, GameEvent, GameState } from '../../src/game/types';

/**
 * Compile-time guard on the simulation contract (CONTRACTS.md section 7): the
 * imports above must resolve, and a minimal state must type-check as GameState.
 * The runtime assertion keeps the test file executable so a broken types file is
 * caught by vitest as well as by tsc.
 */

const minimalState: GameState = {
  version: 1,
  createdAt: 0,
  lastSavedAt: 0,
  player: { name: null, level: 1, xp: 0, coins: 0, gems: 0 },
  rng: { seed: 1 },
  inventory: { wheat: 2 },
  storage: { barnCapacity: 50, siloCapacity: 50 },
  plots: [
    {
      id: 'plot-1',
      index: 0,
      producer: { phase: 'idle', recipeId: null, startedAt: null, readyAt: null },
    },
  ],
  producers: [],
  orders: { active: [], completed: 0, nextRefreshAt: 0 },
  decorations: [],
  owned: {},
  unlocks: { seen: [] },
  onboarding: { step: 'welcome' },
  flags: {},
  stats: { sessions: 0, firstSeenAt: 0, lastSeenAt: 0, harvests: 0, ordersFilled: 0 },
};

// The union members below must exist with exactly these literal names.
const sampleAction: Action = { type: 'item.grant', itemId: 'coop', quantity: 1 };
const sampleErrorCode: ErrorCode = 'STORAGE_FULL';
const sampleEventName: EventName = 'item.granted';
const sampleEvent: GameEvent = { name: sampleEventName, at: 0, props: {} };

describe('game simulation contract', () => {
  it('accepts a minimal GameState and the section 7 union members', () => {
    expect(minimalState.version).toBe(1);
    expect(minimalState.plots).toHaveLength(1);
    expect(sampleAction.type).toBe('item.grant');
    expect(sampleErrorCode).toBe('STORAGE_FULL');
    expect(sampleEvent.name).toBe('item.granted');
  });
});
