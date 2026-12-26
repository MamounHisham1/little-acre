import { GOODS } from '../data/goods';
import type { GameState, GoodsId } from './types';

export type StoreKind = 'silo' | 'barn';

export type GoodsAmounts = Partial<Record<GoodsId, number>>;

export function storeOf(goods: GoodsId): StoreKind {
  return GOODS[goods].kind === 'crop' ? 'silo' : 'barn';
}

export function capacity(state: GameState, kind: StoreKind): number {
  return kind === 'silo' ? state.storage.siloCapacity : state.storage.barnCapacity;
}

export function used(state: GameState, kind: StoreKind): number {
  let total = 0;
  for (const id of Object.keys(state.inventory) as GoodsId[]) {
    if (storeOf(id) === kind) total += state.inventory[id] ?? 0;
  }
  return total;
}

export function roomFor(state: GameState, kind: StoreKind): number {
  return Math.max(0, capacity(state, kind) - used(state, kind));
}

export function count(state: GameState, goods: GoodsId): number {
  return state.inventory[goods] ?? 0;
}

/** How much of `goods` fits in its store right now. */
export function roomForGoods(state: GameState, goods: GoodsId): number {
  return roomFor(state, storeOf(goods));
}

export function hasAll(state: GameState, needs: GoodsAmounts): boolean {
  return Object.entries(needs).every(([id, n]) => count(state, id as GoodsId) >= (n ?? 0));
}

/** A new inventory record with the deltas applied; amounts never drop below zero. */
export function applyDelta(inventory: GoodsAmounts, delta: GoodsAmounts): GoodsAmounts {
  const next: GoodsAmounts = { ...inventory };
  for (const [id, change] of Object.entries(delta)) {
    const goods = id as GoodsId;
    const value = (next[goods] ?? 0) + (change ?? 0);
    if (value <= 0) delete next[goods];
    else next[goods] = value;
  }
  return next;
}

export function formatGoods(needs: GoodsAmounts): string {
  const parts = Object.entries(needs).map(([id, n]) => `${n} ${GOODS[id as GoodsId].name}`);
  return parts.join(' and ');
}
