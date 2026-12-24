import { STARTING_ROADSIDE_CRATES } from '../data/balance';
import type { GameState } from './types';

export const SAVE_KEY = 'little-acre.save.v1';
export const DEMO_SAVE_KEY = 'little-acre.demo.v1';

/** Pure: the string that gets stored. */
export function serialize(state: GameState, now: number): string {
  return JSON.stringify({ ...state, lastSavedAt: now });
}

/** Pure: the state from a stored string, or null when it is missing or damaged. */
export function deserialize(raw: string | null): GameState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isSave(parsed)) return null;
    if (!parsed.roadside) {
      return { ...parsed, roadside: { crates: [], maxCrates: STARTING_ROADSIDE_CRATES } };
    }
    return parsed;
  } catch {
    return null;
  }
}

function isSave(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false;
  const save = value as Partial<GameState>;
  return (
    save.version === 1 &&
    typeof save.createdAt === 'number' &&
    !!save.player &&
    typeof save.player.level === 'number' &&
    Array.isArray(save.plots) &&
    Array.isArray(save.producers) &&
    !!save.orders &&
    Array.isArray(save.orders.active) &&
    Array.isArray(save.decorations) &&
    !!save.storage &&
    !!save.inventory &&
    !!save.onboarding &&
    !!save.rng
  );
}

function storageFor(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function saveState(state: GameState, opts: { demo?: boolean; now?: number } = {}): void {
  const storage = storageFor();
  try {
    storage?.setItem(
      opts.demo ? DEMO_SAVE_KEY : SAVE_KEY,
      serialize(state, opts.now ?? Date.now()),
    );
  } catch {
    // A full or blocked storage must never stop the game.
  }
}

export function loadState(opts: { demo?: boolean } = {}): GameState | null {
  const storage = storageFor();
  try {
    return deserialize(storage?.getItem(opts.demo ? DEMO_SAVE_KEY : SAVE_KEY) ?? null);
  } catch {
    return null;
  }
}

export function clearSave(opts: { demo?: boolean } = {}): void {
  const storage = storageFor();
  try {
    storage?.removeItem(opts.demo ? DEMO_SAVE_KEY : SAVE_KEY);
  } catch {
    // Nothing to clear.
  }
}
