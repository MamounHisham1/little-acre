import { render } from 'preact';
import { computed, type ReadonlySignal } from '@preact/signals';
import { selectLevelProgress, selectStorageUsage } from '../../game';
import type { GameState } from '../../game/types';
import type { UiApi } from '../../features/contracts';
import { Coin, Egg, Gem, Plus, Star, Wheat } from '../icons';

/**
 * Top-left: golden star level badge + XP bar.
 * Top-right: coins & gems pills with green "+" buttons, plus compact silo & barn pills.
 */
export function mountHud(
  state: ReadonlySignal<GameState>,
  containers: { topLeft: HTMLElement; topRight: HTMLElement },
  ui: UiApi,
): void {
  const progress = computed(() => selectLevelProgress(state.value));
  const silo = computed(() => selectStorageUsage(state.value, 'silo'));
  const barn = computed(() => selectStorageUsage(state.value, 'barn'));
  const storeClass = (used: number, capacity: number) =>
    used >= capacity
      ? ' la-store--full'
      : used / Math.max(1, capacity) >= 0.8
        ? ' la-store--warn'
        : '';

  const LevelHud = () => {
    const level = progress.value;
    const pct = level.maxed ? 100 : Math.min(100, (level.intoLevel / level.needed) * 100);
    return (
      <div class="la-level-bar">
        <div class="la-star-badge" aria-label={`Level ${level.level}`}>
          <span class="la-star-badge__bg" aria-hidden="true">
            <Star size={44} />
          </span>
          <span class="la-level" aria-hidden="true">
            Lv {level.level}
          </span>
        </div>
        <div class="la-xp-track">
          <div class="la-xp-track__head">
            <span class="la-xp-track__label">Level {level.level}</span>
            <span class="la-hud__xp">
              {level.maxed ? 'Max' : `${level.intoLevel}/${level.needed} XP`}
            </span>
          </div>
          <span class="la-meter" role="progressbar" aria-label="Experience">
            <span class="la-meter__fill" style={`width:${pct.toFixed(1)}%`} />
          </span>
        </div>
      </div>
    );
  };

  const CurrencyHud = () => {
    const game = state.value;
    const crops = silo.value;
    const goods = barn.value;
    return (
      <div class="la-resources">
        <div class="la-resources__row">
          <div class="la-pill" data-hud="coins">
            <span class="la-pill__icon" aria-hidden="true">
              <Coin size={20} />
            </span>
            <span class="la-pill__val">{game.player.coins.toLocaleString()}</span>
            <button
              type="button"
              class="la-pill__plus"
              aria-label="Open Shop"
              onClick={() => {
                if (!ui.open('shop')) ui.toast('Deliver your first order to open the shop!');
              }}
            >
              <Plus size={12} />
            </button>
          </div>
          <div class="la-pill" data-hud="gems">
            <span class="la-pill__icon" aria-hidden="true">
              <Gem size={20} />
            </span>
            <span class="la-pill__val">{game.player.gems.toLocaleString()}</span>
            <button
              type="button"
              class="la-pill__plus"
              aria-label="About Gems"
              onClick={() => ui.toast('Earn gems as your farm grows!')}
            >
              <Plus size={12} />
            </button>
          </div>
        </div>
        <div class="la-resources__stores">
          <button
            type="button"
            class={`la-store${storeClass(crops.used, crops.capacity)}`}
            data-hud="silo"
            title="Silo: crops"
            onClick={() => ui.open('backpack')}
          >
            <Wheat size={15} />
            <span>
              {crops.used}/{crops.capacity}
            </span>
            {crops.used >= crops.capacity && <b>Full</b>}
          </button>
          <button
            type="button"
            class={`la-store${storeClass(goods.used, goods.capacity)}`}
            data-hud="barn"
            title="Barn: eggs, milk, flour"
            onClick={() => ui.open('backpack')}
          >
            <Egg size={15} />
            <span>
              {goods.used}/{goods.capacity}
            </span>
            {goods.used >= goods.capacity && <b>Full</b>}
          </button>
        </div>
      </div>
    );
  };

  render(<LevelHud />, containers.topLeft);
  render(<CurrencyHud />, containers.topRight);
}
