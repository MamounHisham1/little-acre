import { computed, signal } from '@preact/signals';
import { GOODS } from '../../data/goods';
import {
  defaultPriceFor,
  MAX_CRATE_QUANTITY,
  maxPriceFor,
  MIN_CRATE_PRICE,
} from '../../data/pricing';
import { count } from '../../game/inventory';
import type { GoodsId, RoadsideCrate } from '../../game/types';
import { formatDuration } from '../../ui/format';
import { Coin, GoodIcon, Store } from '../../ui/icons';
import type { Feature } from '../contracts';
import { resolveActiveItem, stockedGoods, watchListingItem } from './listing';

const PANEL = 'roadside';

/**
 * The Roadside Shop: list surplus crops and barn goods in crates using the
 * Hay Day price slider (1 .. floor(D * qty * 3.6)), wait for NPC buyers,
 * and collect coins when sold.
 */
export const roadside: Feature = {
  id: 'roadside',
  mount(ctx) {
    const { state, ui } = ctx;
    const selectedItem = signal<GoodsId | null>(null);
    const quantity = signal(1);
    const price = signal<number | null>(null);
    const clock = signal(ctx.now());

    const tourDone = computed(() => state.value.onboarding.step === 'done');
    const soldCount = computed(
      () => (state.value.roadside?.crates ?? []).filter((crate) => crate.soldAt !== null).length,
    );
    const activeItem = computed<GoodsId | null>(() =>
      resolveActiveItem(selectedItem.value, state.value),
    );
    // Keep the form honest when the good underneath it changes: a price set for
    // wheat must never be carried onto corn after the wheat runs out.
    watchListingItem(activeItem, quantity, price);

    ui.addButton({
      id: 'roadside',
      label: 'Roadside',
      icon: <Store size={20} />,
      area: 'menu',
      showWhen: tourDone,
      badge: soldCount,
      onClick: open,
    });

    let lastSecond = Math.floor(ctx.now() / 1000);
    ctx.onFrame((_dt, now) => {
      if (!ui.panel.isOpen(PANEL)) return;
      const second = Math.floor(now / 1000);
      if (second === lastSecond) return;
      lastSecond = second;
      clock.value = now;
    });

    ctx.onEvent((event) => {
      if (event.name === 'roadside.sold') {
        const itemId = event.props.itemId as GoodsId | undefined;
        const qty = (event.props.quantity as number) ?? 1;
        const name = itemId ? GOODS[itemId].name : 'Crate';
        ui.toast(`Sold! ${name} × ${qty} ready to collect`, 'success');
      } else if (event.name === 'roadside.collected') {
        const coins = (event.props.price as number) ?? 0;
        ui.toast(`Collected ${coins} coins!`, 'success');
      }
    });

    function selectGood(id: GoodsId): void {
      selectedItem.value = id;
    }

    function setQty(id: GoodsId, nextQty: number, maxQty: number): void {
      const clamped = Math.min(Math.max(1, nextQty), maxQty);
      quantity.value = clamped;
      price.value = defaultPriceFor(GOODS[id].defaultPrice, clamped);
    }

    function open(): void {
      clock.value = ctx.now();
      lastSecond = Math.floor(clock.value / 1000);

      const RoadsidePanel = () => {
        const game = state.value;
        const shop = game.roadside ?? { crates: [], maxCrates: 0 };
        const crates = shop.crates;
        const maxCrates = shop.maxCrates;
        const now = clock.value;

        const stock = stockedGoods(game);
        const item = activeItem.value;
        const have = item ? count(game, item) : 0;
        const maxQty = Math.min(have, MAX_CRATE_QUANTITY);
        const qty = maxQty > 0 ? Math.min(Math.max(1, quantity.value), maxQty) : 1;

        const unitDefault = item ? GOODS[item].defaultPrice : 1;
        const defaultPrice = defaultPriceFor(unitDefault, qty);
        const maxPrice = maxPriceFor(unitDefault, qty);
        const currentPrice = Math.min(
          Math.max(MIN_CRATE_PRICE, price.value ?? defaultPrice),
          maxPrice,
        );

        const canList = item !== null && crates.length < maxCrates && have >= qty;

        return (
          <div class="la-rs">
            <div class="la-rs__head">
              <span class="la-rs__slots-label">Crates</span>
              <span class="la-rs__slots-val">
                {crates.length} / {maxCrates}
              </span>
            </div>

            {crates.length === 0 ? (
              <p class="la-row__note la-rs__empty">
                No active crates yet. List goods below to sell.
              </p>
            ) : (
              <div class="la-list">
                {crates.map((crate: RoadsideCrate) => {
                  const sold = crate.soldAt !== null;
                  const remaining = crate.sellAt - now;
                  return (
                    <div
                      class={`la-row${sold ? ' la-rs__crate--sold' : ''}`}
                      key={crate.id}
                      data-crate={crate.id}
                    >
                      <span class="la-row__icon" aria-hidden="true">
                        <GoodIcon id={crate.itemId} size={26} />
                      </span>
                      <span class="la-row__text">
                        <span class="la-row__title">
                          {GOODS[crate.itemId].name} × {crate.quantity}
                        </span>
                        <span class="la-row__note la-row__reward">
                          <Coin size={14} /> {crate.price}
                          {sold ? (
                            <span class="la-rs__status la-rs__status--sold"> · Sold!</span>
                          ) : (
                            <span class="la-rs__status"> · {formatDuration(remaining)}</span>
                          )}
                        </span>
                      </span>
                      <span class="la-row__side">
                        {sold ? (
                          <button
                            type="button"
                            class="la-action la-action--primary"
                            onClick={() =>
                              ctx.dispatch({ type: 'roadside.collect', crateId: crate.id })
                            }
                          >
                            Collect
                          </button>
                        ) : (
                          <button
                            type="button"
                            class="la-action"
                            onClick={() =>
                              ctx.dispatch({ type: 'roadside.cancel', crateId: crate.id })
                            }
                          >
                            Cancel
                          </button>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {crates.length < maxCrates && (
              <section class="la-rs__sell" aria-label="Sell goods">
                <div class="la-rs__section-title">Sell</div>
                {stock.length === 0 || item === null ? (
                  <p class="la-row__note">Harvest crops or collect products to list them here.</p>
                ) : (
                  <>
                    <div class="la-rs__goods" role="listbox" aria-label="Choose a good to sell">
                      {stock.map((id) => {
                        const isSelected = id === item;
                        return (
                          <button
                            type="button"
                            key={id}
                            role="option"
                            aria-selected={isSelected}
                            class={`la-rs__good${isSelected ? ' la-rs__good--on' : ''}`}
                            onClick={() => selectGood(id)}
                          >
                            <GoodIcon id={id} size={22} />
                            <span class="la-rs__good-name">{GOODS[id].name}</span>
                            <span class="la-rs__good-qty">{count(game, id)}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div class="la-rs__control">
                      <span class="la-rs__label">Quantity</span>
                      <div class="la-rs__stepper">
                        <button
                          type="button"
                          class="la-action la-rs__step"
                          aria-label="Decrease quantity"
                          disabled={qty <= 1}
                          onClick={() => setQty(item, qty - 1, maxQty)}
                        >
                          −
                        </button>
                        <span class="la-rs__qty-val" aria-live="polite">
                          {qty} / {maxQty}
                        </span>
                        <button
                          type="button"
                          class="la-action la-rs__step"
                          aria-label="Increase quantity"
                          disabled={qty >= maxQty}
                          onClick={() => setQty(item, qty + 1, maxQty)}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          class="la-action la-rs__chip"
                          disabled={qty === maxQty}
                          onClick={() => setQty(item, maxQty, maxQty)}
                        >
                          Max
                        </button>
                      </div>
                    </div>

                    <div class="la-rs__control la-rs__control--col">
                      <div class="la-rs__price-head">
                        <span class="la-rs__label">Price</span>
                        <span class="la-rs__price-val" aria-live="polite">
                          <Coin size={14} /> {currentPrice}
                        </span>
                      </div>
                      <input
                        type="range"
                        class="la-rs__slider"
                        aria-label="Crate price"
                        min={MIN_CRATE_PRICE}
                        max={maxPrice}
                        step={1}
                        value={currentPrice}
                        onInput={(event) => {
                          const next = Number((event.currentTarget as HTMLInputElement).value);
                          price.value = next;
                        }}
                      />
                      <div class="la-rs__presets">
                        <button
                          type="button"
                          class={`la-action la-rs__chip${
                            currentPrice === MIN_CRATE_PRICE ? ' la-rs__chip--on' : ''
                          }`}
                          onClick={() => (price.value = MIN_CRATE_PRICE)}
                        >
                          Min ({MIN_CRATE_PRICE})
                        </button>
                        <button
                          type="button"
                          class={`la-action la-rs__chip${
                            currentPrice === defaultPrice ? ' la-rs__chip--on' : ''
                          }`}
                          onClick={() => (price.value = defaultPrice)}
                        >
                          Default ({defaultPrice})
                        </button>
                        <button
                          type="button"
                          class={`la-action la-rs__chip${
                            currentPrice === maxPrice ? ' la-rs__chip--on' : ''
                          }`}
                          onClick={() => (price.value = maxPrice)}
                        >
                          Max ({maxPrice})
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      class="la-action la-action--primary la-rs__submit"
                      disabled={!canList}
                      onClick={() => {
                        if (!item) return;
                        const result = ctx.dispatch({
                          type: 'roadside.list',
                          itemId: item,
                          quantity: qty,
                          price: currentPrice,
                        });
                        if (result.ok) {
                          quantity.value = 1;
                          price.value = null;
                        }
                      }}
                    >
                      List for sale
                    </button>
                  </>
                )}
              </section>
            )}
          </div>
        );
      };

      ui.panel.open({ id: PANEL, title: 'Roadside Shop', content: <RoadsidePanel /> });
    }
  },
};
