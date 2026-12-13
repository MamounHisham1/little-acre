import { effect } from '@preact/signals';
import type { WorldApi } from '../world/api';
import type { TapEvent } from '../world/api';

/**
 * Runs `handler` once for each tap on the scene. The handler may read any signal without
 * subscribing to it, so a tap is never handled twice when the state changes underneath it.
 * Returns a function that stops the handling.
 */
export function onTap(world: WorldApi, handler: (tapped: TapEvent) => void): () => void {
  let handled: TapEvent | null = null;
  return effect(() => {
    const tapped = world.tap.value;
    if (!tapped || tapped === handled) return;
    handled = tapped;
    handler(tapped);
  });
}
