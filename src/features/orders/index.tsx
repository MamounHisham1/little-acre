import { computed, effect } from '@preact/signals';
import { GOODS } from '../../data/goods';
import { ORDER_TEMPLATES } from '../../data/orders';
import type { GoodsId, Order } from '../../game/types';
import { count, hasAll } from '../../game/inventory';
import { Chevron, Clipboard, Coin, GoodIcon, Star } from '../../ui/icons';
import type { Feature } from '../contracts';
import { onTap } from '../tap';

const PANEL = 'orders';
const EMMA_TARGET = 'npc:emma';
/** The tour shows the board when it teaches the first order, and it stays from then on. */
const VISIBLE_FROM = ['first-order', 'level-up', 'done'];

/**
 * The order board (M6), neighbor Emma (with her apple basket and "!" bubble), and the
 * top-left task banner directly beneath the level bar.
 */
export const orders: Feature = {
  id: 'orders',
  mount(ctx) {
    const { state, ui, world } = ctx;
    const shown = computed(() => VISIBLE_FROM.includes(state.value.onboarding.step));
    const deliverable = computed(
      () => state.value.orders.active.filter((order) => hasAll(state.value, order.goods)).length,
    );
    const teaching = computed(() => state.value.onboarding.step === 'first-order');

    ui.addButton({
      id: 'orders',
      label: 'Orders',
      icon: <Clipboard size={20} />,
      area: 'menu',
      badge: deliverable,
      highlight: teaching,
      showWhen: shown,
      onClick: open,
    });

    // ---- Neighbor Emma stands by the farmhouse path; tapping her opens Orders.
    void world
      .addModel('farmer_woman', {
        position: { x: -4.2, y: 0, z: -4.2 },
        rotationY: 0.55,
      })
      .then((handle) => {
        world.registerPickable(EMMA_TARGET, handle.bounds(0.25));
      })
      .catch((error: unknown) => {
        console.warn('Emma could not be placed on the farm', error);
      });

    let emmaLabel: string | null = null;
    effect(() => {
      const canShow = shown.value;
      const readyCount = deliverable.value;
      const next = !canShow ? null : readyCount > 0 ? 'Emma !' : 'Emma';
      if (next === emmaLabel) return;
      emmaLabel = next;
      if (next) {
        ui.labels.set({
          id: EMMA_TARGET,
          targetId: EMMA_TARGET,
          text: next,
          kind: readyCount > 0 ? 'ready' : 'info',
        });
      } else {
        ui.labels.remove(EMMA_TARGET);
      }
    });

    onTap(world, (tapped) => {
      if (tapped.targetId !== EMMA_TARGET || ui.isBusy()) return;
      if (!shown.value) {
        ui.toast('Emma: Plant your first wheat and I will have orders ready!');
        return;
      }
      open();
    });

    // ---- Top-left task banner, matching the reference quest strip under the level bar.
    function TaskBanner() {
      const game = state.value;
      if (!shown.value || game.orders.active.length === 0) return null;
      const primary =
        game.orders.active.find((order) => hasAll(game, order.goods)) ?? game.orders.active[0];
      if (!primary) return null;
      const ready = hasAll(game, primary.goods);
      const entries = Object.entries(primary.goods) as Array<[GoodsId, number]>;
      const firstGood = entries[0]?.[0] ?? 'wheat';
      const firstNeed = entries[0]?.[1] ?? 1;
      const firstHave = Math.min(count(game, firstGood), firstNeed);
      return (
        <button
          type="button"
          class={`la-task${ready ? ' la-task--ready' : ''}${teaching.value ? ' la-task--lit' : ''}`}
          data-task="order"
          onClick={open}
        >
          <span class="la-task__icon" aria-hidden="true">
            <GoodIcon id={firstGood} size={22} />
          </span>
          <span class="la-task__text">
            <span class="la-task__title">{title(primary)}</span>
            <span class="la-task__progress">
              {GOODS[firstGood].name} {firstHave}/{firstNeed}
              {entries.length > 1 ? ` +${entries.length - 1}` : ''}
              {ready ? ' · Ready' : ''}
            </span>
          </span>
          <span class="la-task__chev" aria-hidden="true">
            <Chevron size={16} />
          </span>
        </button>
      );
    }
    ui.mountTask(<TaskBanner />);

    ctx.onEvent((event) => {
      if (event.name !== 'order.filled') return;
      const reward = (event.props.coins as number) ?? 0;
      const xp = (event.props.xp as number) ?? 0;
      ui.toast(`Delivered! +${reward} coins · +${xp} XP`, 'success');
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
              const main = (Object.keys(order.goods)[0] as GoodsId | undefined) ?? 'wheat';
              return (
                <div class="la-row" key={order.id} data-order={order.id}>
                  <span class="la-row__icon" aria-hidden="true">
                    <GoodIcon id={main} size={26} />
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
                    <span class="la-row__note la-row__reward">
                      <Coin size={14} /> {order.reward.coins} · <Star size={13} /> {order.reward.xp}{' '}
                      XP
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
