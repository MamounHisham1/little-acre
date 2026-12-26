import { describe, expect, it } from 'vitest';
import {
  applyDelta,
  createInitialState,
  reduce,
  tick,
  type Action,
  type GameState,
} from '../../src/game';
import { PRODUCERS } from '../../src/data/producers';

const T0 = 1_700_000_000_000;

function run(
  state: GameState,
  action: Action,
  now = T0,
): Extract<ReturnType<typeof reduce>, { ok: true }> {
  const result = reduce(state, action, now);
  if (!result.ok) throw new Error(`${action.type} was rejected: ${result.code} ${result.message}`);
  return result;
}

const rejected = (state: GameState, action: Action, code: string, now = T0) => {
  const result = reduce(state, action, now);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('unreachable');
  expect(result.code).toBe(code);
  expect(result.state).toBe(state);
};

function coopState(corn = 20): GameState {
  const base = createInitialState(T0);
  // Level 2 through the reducer, so `level` and `xp` stay consistent with levelForXp.
  const { state: leveled } = run(base, { type: 'xp.add', amount: 20 });
  return {
    ...leveled,
    inventory: applyDelta(leveled.inventory, { corn }),
    producers: [
      {
        id: 'coop-1',
        kind: 'coop',
        producer: { phase: 'idle', recipeId: null, startedAt: null, readyAt: null },
      },
    ],
  };
}

describe('producer queue fairness', () => {
  it('never starts a new job ahead of an older queued job after a collect', () => {
    const duration = PRODUCERS.coop.durationMs;
    let state = run(coopState(), { type: 'producer.queue', producerId: 'coop-1' }, T0).state;
    const firstReadyAt = state.producers[0].producer.readyAt!;
    state = run(state, { type: 'producer.queue', producerId: 'coop-1' }, T0 + 100).state;
    expect(state.producers[0].queue).toEqual([
      { recipeId: 'egg', startedAt: firstReadyAt, readyAt: firstReadyAt + duration },
    ]);

    // The first job becomes ready and is collected; the queue waits for the next tick.
    const ready = tick(state, firstReadyAt).state;
    const collected = run(
      ready,
      { type: 'producer.collect', producerId: 'coop-1' },
      firstReadyAt,
    ).state;
    expect(collected.producers[0].producer.phase).toBe('idle');
    expect(collected.producers[0].queue).toHaveLength(1);

    // Queueing again before the next tick must promote the queued job, not start the new one.
    const next = run(
      collected,
      { type: 'producer.queue', producerId: 'coop-1' },
      firstReadyAt + 1000,
    ).state;
    expect(next.producers[0].producer).toEqual({
      phase: 'working',
      recipeId: 'egg',
      startedAt: firstReadyAt,
      readyAt: firstReadyAt + duration,
    });
    expect(next.producers[0].queue).toEqual([
      {
        recipeId: 'egg',
        startedAt: firstReadyAt + duration,
        readyAt: firstReadyAt + 2 * duration,
      },
    ]);
  });

  it('keeps rejecting a third job while two slots are taken', () => {
    let state = run(coopState(), { type: 'producer.queue', producerId: 'coop-1' }, T0).state;
    state = run(state, { type: 'producer.queue', producerId: 'coop-1' }, T0 + 100).state;
    rejected(state, { type: 'producer.queue', producerId: 'coop-1' }, 'NOT_READY', T0 + 200);
  });
});

describe('producer queue validation', () => {
  it('rejects an unknown recipe id instead of silently starting the default one', () => {
    rejected(
      coopState(),
      { type: 'producer.queue', producerId: 'coop-1', recipeId: 'nope' },
      'NOT_FOUND',
    );
  });

  it('still starts the default recipe when no recipe id is given', () => {
    const state = run(coopState(), { type: 'producer.queue', producerId: 'coop-1' }, T0).state;
    expect(state.producers[0].producer).toEqual({
      phase: 'working',
      recipeId: 'egg',
      startedAt: T0,
      readyAt: T0 + PRODUCERS.coop.durationMs,
    });
  });
});
