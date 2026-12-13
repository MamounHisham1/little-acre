import type { Action, ActionResult, GameState } from '../game/types';

/** What end-to-end tests may read (CONTRACTS.md section 9). Harmless in production. */
export interface AcreHook {
  readonly version: string;
  ready: boolean;
  getState(): GameState;
  dispatch(action: Action): ActionResult;
  targets(): string[];
  screenPositionOf(targetId: string): { x: number; y: number } | null;
  screenCenterOf(targetId: string): { x: number; y: number } | null;
  highlight(): string | null;
  stats(): { fps: number; frameMs: number; calls: number; triangles: number };
  lookFrom(target: { x: number; y: number; z: number }, radius: number): void;
}

declare global {
  interface Window {
    __acre: AcreHook;
  }
}

export function installTestHook(hook: Omit<AcreHook, 'version'>): void {
  window.__acre = { version: '1', ...hook };
}
