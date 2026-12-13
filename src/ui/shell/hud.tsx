import { render } from 'preact';
import { computed, type ReadonlySignal } from '@preact/signals';
import { selectLevelProgress, selectStorageUsage } from '../../game';
import type { GameState } from '../../game/types';

/** Level, coins and store usage, pinned to the top-left corner. */
export function mountHud(state: ReadonlySignal<GameState>, container: HTMLElement): void {
  const progress = computed(() => selectLevelProgress(state.value));
  const silo = computed(() => selectStorageUsage(state.value, 'silo'));
  const barn = computed(() => selectStorageUsage(state.value, 'barn'));
  const storeClass = (used: number, capacity: number) =>
    used >= capacity
      ? ' la-store--full'
      : used / Math.max(1, capacity) >= 0.8
        ? ' la-store--warn'
        : '';

  const Hud = () => {
    const game = state.value;
    const level = progress.value;
    const crops = silo.value;
    const goods = barn.value;
    const pct = level.maxed ? 100 : Math.min(100, (level.intoLevel / level.needed) * 100);
    return (
      <div class="la-hud">
        <div class="la-hud__row">
          <div class="la-chip la-chip--level">
            <span class="la-level">Lv {level.level}</span>
            <span class="la-meter" role="progressbar" aria-label="Experience">
              <span class="la-meter__fill" style={`width:${pct.toFixed(1)}%`} />
            </span>
            <span class="la-hud__xp">
              {level.maxed ? 'Max' : `${level.intoLevel}/${level.needed}`}
            </span>
          </div>
          <div class="la-chip" data-hud="coins">
            <span aria-hidden="true">🪙</span>
            {game.player.coins}
          </div>
        </div>
        <div class="la-hud__row">
          <span
            class={`la-store${storeClass(crops.used, crops.capacity)}`}
            data-hud="silo"
            title="Silo: crops"
          >
            <span aria-hidden="true">🌾</span>
            {crops.used}/{crops.capacity}
            {crops.used >= crops.capacity && <b>Full</b>}
          </span>
          <span
            class={`la-store${storeClass(goods.used, goods.capacity)}`}
            data-hud="barn"
            title="Barn: eggs, milk, flour"
          >
            <span aria-hidden="true">🥚</span>
            {goods.used}/{goods.capacity}
            {goods.used >= goods.capacity && <b>Full</b>}
          </span>
        </div>
      </div>
    );
  };

  render(<Hud />, container);
}
