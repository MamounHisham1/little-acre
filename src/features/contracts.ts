/** How features plug into the game (CONTRACTS.md section 9). */
import type { ReadonlySignal } from '@preact/signals';
import type { ComponentChild } from 'preact';
import type { Action, ActionResult, GameEvent, GameState } from '../game/types';
import type { WorldApi } from '../world/api';

export interface UiButton {
  id: string;
  label: string;
  /** An emoji, so no icon assets are needed. */
  icon: string;
  area?: 'bottom' | 'topRight';
  onClick: () => void;
  /** A count to show in the corner of the button. */
  badge?: ReadonlySignal<number>;
  highlight?: ReadonlySignal<boolean>;
}

export interface LabelSpec {
  id: string;
  targetId: string;
  text: string;
  kind?: 'timer' | 'ready' | 'info';
}

export interface PanelOptions {
  id: string;
  title: string;
  content: ComponentChild;
}

export interface UiApi {
  addButton(button: UiButton): () => void;
  panel: {
    open(options: PanelOptions): void;
    close(id?: string): void;
    isOpen(id: string): boolean;
  };
  modal: { show(content: ComponentChild): void; close(): void };
  toast(message: string, kind?: 'info' | 'success' | 'error'): void;
  confirm(options: { title: string; body: string; confirmLabel?: string }): Promise<boolean>;
  /** Small tags that float above a tap target in the 3D scene. */
  labels: { set(label: LabelSpec): void; remove(id: string): void; clear(): void };
}

export interface Analytics {
  track(name: string, props?: Record<string, unknown>): void;
}

export interface FeatureContext {
  readonly state: ReadonlySignal<GameState>;
  readonly demo: boolean;
  dispatch(action: Action): ActionResult;
  onEvent(handler: (event: GameEvent) => void): () => void;
  onFrame(handler: (dt: number, now: number) => void): () => void;
  readonly world: WorldApi;
  readonly ui: UiApi;
  readonly analytics: Analytics;
  now(): number;
}

export interface Feature {
  id: string;
  mount(ctx: FeatureContext): void;
}
