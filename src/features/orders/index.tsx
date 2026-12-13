import { computed, effect } from '@preact/signals';
import { GOODS } from '../../data/goods';
import { ORDER_TEMPLATES } from '../../data/orders';
import type { GoodsId, Order } from '../../game/types';
import { count, hasAll } from '../../game/inventory';
import { GOODS_ICON } from '../../ui/icons';
import type { Feature } from '../contracts';

const PANEL = 'orders';
/** The tour shows the board when it teaches the first order, and it stays from then on. */
const VISIBLE_FROM = ['first-order', 'level-up', 'done'];

/** The order board (M6): three requests at a time, each paying coins and experience. */
export const orders: Feature = {
  id: 'orders',
  mount(ctx) {
    const { state, ui } = ctx;
    const shown = computed(() => VISIBLE_FROM.includes(state.value.onboarding.step));
    const deliverable = computed(
      () => state.value.orders.active.filter((order) => hasAll(state.value, order.goods)).length,
    );
    const teaching = computed(() => state.value.onboarding.step === 'first-order');

    effect(() =>
      shown.value
        ? ui.addButton({
            id: 'orders',
            label: 'Orders',
            icon: '📋',
            badge: deliverable,
            highlight: teaching,
            onClick: open,
          })
        : undefined,
    );

    ctx.onEvent((event) => {
      if (event.name !== 'order.filled') return;
      const reward = (event.props.coins as number) ?? 0;
      const xp = (event.props.xp as number) ?? 0;
      ui.toast(`Delivered! +${reward} 🪙 +${xp} XP`, 'success');
    });

    function deliver(orderId: string): void {
      if (ctx.dispatch({ type: 'order.fill', orderId }).ok) ui.panel.close(PANEL);
    }

    function open(): void {
      const OrdersPanel = () => {
        const game = state.value;
        return (
          <div class="la-list">
            {game.orders.active.map((order: Order) => {
              const can = hasAll(game, order.goods);
              const main = Object.keys(order.goods)[0] as GoodsId;
              return (
                <div class="la-row" key={order.id} data-order={order.id}>
                  <span class="la-row__icon" aria-hidden="true">
                    {GOODS_ICON[main]}
                  </span>
                  <span class="la-row__text">
                    <span class="la-row__title">{title(order)}</span>
                    {Object.entries(order.goods).map(([id, need]) => {
                      const have = Math.min(count(game, id as GoodsId), need ?? 0);
                      return (
                        <span
                          class={`la-row__note${have < (need ?? 0) ? ' la-row__note--short' : ''}`}
                          data-good={id}
                        >
                          {GOODS[id as GoodsId].name}: {have}/{need}
                        </span>
                      );
                    })}
                    <span class="la-row__note">
                      🪙 {order.reward.coins} · ⭐ {order.reward.xp} XP
                    </span>
                  </span>
                  <span class="la-row__side">
                    <button
                      type="button"
                      class="la-action la-action--primary"
                      disabled={!can}
                      onClick={() => deliver(order.id)}
                    >
                      Deliver
                    </button>
                    <button
                      type="button"
                      class="la-action"
                      onClick={() => ctx.dispatch({ type: 'order.decline', orderId: order.id })}
                    >
                      Decline
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        );
      };
      ui.panel.open({ id: PANEL, title: 'Orders', content: <OrdersPanel /> });
    }
  },
};

function title(order: Order): string {
  return ORDER_TEMPLATES.find((template) => template.id === order.templateId)?.title ?? 'Order';
}
