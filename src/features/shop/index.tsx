import { computed, effect, signal } from '@preact/signals';
import { onTap } from '../tap';
import { CROPS, type CropId } from '../../data/crops';
import { clampToFarm, producerHome } from '../../data/farm';
import type { ProducerKind } from '../../data/producers';
import { priceFor, SHOP, shopItem, type ShopItem, type ShopItemKind } from '../../data/shop';
import type { GameState } from '../../game/types';
import { formatDuration } from '../../ui/format';
import { GOODS_ICON } from '../../ui/icons';
import type { Feature, FeatureContext } from '../contracts';
import type { ModelHandle, TapEvent } from '../../world/api';

const PANEL = 'shop';
const DECOR_PANEL = 'decoration';
const PREFIX = 'decoration:';

type Tab = 'seeds' | 'animals' | 'decor' | 'storage';
const TABS: ReadonlyArray<[Tab, string]> = [
  ['seeds', 'Seeds'],
  ['animals', 'Animals'],
  ['decor', 'Garden'],
  ['storage', 'Storage'],
];
const KIND_FOR: Record<Tab, ShopItemKind> = {
  seeds: 'seed',
  animals: 'producer',
  decor: 'decor',
  storage: 'storageUpgrade',
};

const ICON: Record<string, string> = {
  coop: '🐔',
  pasture: '🐄',
  windmill: '🌬️',
  sunflower_patch: '🌻',
  wildflower_bed: '🌸',
  birdbath: '🐦',
  picket_arbor: '🪑',
  hedge_topiary: '🌳',
  white_gazebo: '🏛️',
  fountain: '⛲',
  garden_arch: '🌹',
  'upgrade-barn': '📦',
  'upgrade-silo': '🏗️',
};

/** The coin shop (M8) and placing decorations (M13). */
export const shop: Feature = {
  id: 'shop',
  mount(ctx: FeatureContext) {
    const { state, ui, world } = ctx;
    const tab = signal<Tab>('seeds');
    const moving = signal<{ itemId: string; decorationId?: string } | null>(null);
    const models = new Map<string, ModelHandle>();
    const loading = new Set<string>();
    let ghost: ModelHandle | null = null;
    let removeCancel: (() => void) | null = null;

    const tourDone = computed(() => state.value.onboarding.step === 'done');
    effect(() =>
      tourDone.value
        ? ui.addButton({ id: 'shop', label: 'Shop', icon: '🛒', onClick: open })
        : undefined,
    );

    // ---- Every decoration on the farm has a model and a tap target.
    const stillThere = (id: string): boolean =>
      state.value.decorations.some((decoration) => decoration.id === id);
    const syncDecoration = (id: string): void => {
      const decoration = state.value.decorations.find((candidate) => candidate.id === id);
      const handle = models.get(id);
      if (!decoration || !handle) return;
      handle.group.position.set(decoration.position.x, 0, decoration.position.z);
      handle.group.rotation.y = decoration.rotation;
      world.registerPickable(`${PREFIX}${id}`, handle.bounds(0.1));
    };
    effect(() => {
      const alive = new Set<string>();
      for (const decoration of state.value.decorations) {
        alive.add(decoration.id);
        if (models.has(decoration.id)) syncDecoration(decoration.id);
        else if (!loading.has(decoration.id)) {
          loading.add(decoration.id);
          world
            .addModel(decoration.decorId, {
              position: { x: decoration.position.x, y: 0, z: decoration.position.z },
              rotationY: decoration.rotation,
            })
            .then((handle) => {
              loading.delete(decoration.id);
              if (!stillThere(decoration.id)) handle.remove();
              else {
                models.set(decoration.id, handle);
                // The model is what gives the decoration its tap target, so it must be
                // registered the moment the model is there, not at the next state change.
                syncDecoration(decoration.id);
              }
            })
            .catch((error: unknown) => {
              loading.delete(decoration.id);
              console.warn(`The ${decoration.decorId} could not be placed`, error);
            });
        }
      }
      for (const [id, handle] of models) {
        if (alive.has(id)) continue;
        handle.remove();
        models.delete(id);
        world.unregisterPickable(`${PREFIX}${id}`);
      }
    });

    // ---- Moving things around: the model follows the finger, a tap puts it down.
    function stopMoving(): void {
      const current = moving.value;
      moving.value = null;
      if (current && !current.decorationId) ghost?.remove();
      if (current?.decorationId) syncDecoration(current.decorationId);
      ghost = null;
      world.trackGround(false);
      ui.setPlacing(false);
      removeCancel?.();
      removeCancel = null;
    }

    function startMoving(itemId: string, decorationId?: string): void {
      const item = shopItem(itemId);
      if (!item?.model) return;
      ui.panel.close(PANEL);
      ui.panel.close(DECOR_PANEL);
      moving.value = { itemId, decorationId };
      ghost = decorationId ? (models.get(decorationId) ?? null) : null;
      if (!ghost) {
        void world
          .addModel(item.model, { position: { x: 0, y: 0, z: 5.5 } })
          .then((handle) => {
            if (moving.value?.itemId === itemId) ghost = handle;
            else handle.remove();
          })
          .catch((error: unknown) => console.warn(`The ${item.name} could not be placed`, error));
      }
      world.trackGround(true);
      ui.setPlacing(true);
      removeCancel = ui.addButton({
        id: 'cancel-place',
        label: 'Cancel',
        icon: '✕',
        area: 'topRight',
        onClick: stopMoving,
      });
    }

    effect(() => {
      const at = world.pointerGround.value;
      if (!moving.value || !at || !ghost) return;
      const snapped = clampToFarm(at);
      ghost.group.position.set(snapped.x, 0, snapped.z);
    });

    // The tap that puts a decoration down is spent on that. It must not also open the
    // panel of the decoration that was just standing under the finger.
    let placingTap: TapEvent | null = null;

    onTap(world, (tapped) => {
      const current = moving.value;
      if (!current) return;
      placingTap = tapped;
      const position = tapped.ground ? clampToFarm(tapped.ground) : null;
      if (position) {
        const result = current.decorationId
          ? ctx.dispatch({ type: 'decoration.move', id: current.decorationId, position })
          : ctx.dispatch({ type: 'shop.place', itemId: current.itemId, position });
        if (result.ok) {
          ui.toast(
            current.decorationId ? 'Moved.' : 'Placed. Tap it any time to move it.',
            'success',
          );
        }
      }
      stopMoving();
    });

    onTap(world, (tapped) => {
      if (tapped === placingTap || !tapped.targetId?.startsWith(PREFIX) || ui.isBusy()) return;
      const id = tapped.targetId.slice(PREFIX.length);
      const item = shopItem(
        state.value.decorations.find((decoration) => decoration.id === id)?.decorId ?? '',
      );
      const DecorationPanel = () => {
        const decoration = state.value.decorations.find((candidate) => candidate.id === id);
        if (!decoration) return null;
        return (
          <div class="la-list">
            <p class="la-row__note">{item?.description}</p>
            <button
              type="button"
              class="la-action"
              onClick={() =>
                ctx.dispatch({
                  type: 'decoration.move',
                  id,
                  position: decoration.position,
                  rotation: decoration.rotation + Math.PI / 4,
                })
              }
            >
              Turn a little
            </button>
            <button type="button" class="la-action" onClick={() => startMoving(item?.id ?? '', id)}>
              Move
            </button>
            <button
              type="button"
              class="la-action la-action--warn"
              onClick={() => {
                if (ctx.dispatch({ type: 'decoration.remove', id }).ok) {
                  ui.panel.close(DECOR_PANEL);
                  ui.toast('Put away. You can place it again from the shop.');
                }
              }}
            >
              Put away
            </button>
          </div>
        );
      };
      ui.panel.open({
        id: DECOR_PANEL,
        title: item?.name ?? 'Decoration',
        content: <DecorationPanel />,
      });
    });

    // ---- The shop itself.
    function buy(itemId: string, quantity = 1): void {
      const result = ctx.dispatch({ type: 'shop.buy', itemId, quantity });
      if (!result.ok) return;
      const item = shopItem(itemId);
      if (item?.kind === 'producer' || item?.kind === 'decor') {
        ui.toast('Yours! Tap Place to set it down.', 'success');
      }
    }

    function placeBuilding(itemId: string): void {
      const item = shopItem(itemId);
      if (!item) return;
      const kind = item.ref as ProducerKind;
      const home = producerHome(
        kind,
        state.value.producers.filter((producer) => producer.kind === kind).length,
      );
      if (ctx.dispatch({ type: 'shop.place', itemId, position: home }).ok) {
        ui.panel.close(PANEL);
        world.focusOn({ position: { x: home.x, y: 0.5, z: home.z }, radius: 3 });
      }
    }

    function ShopRow({ item, game }: { item: ShopItem; game: GameState }) {
      const price = priceFor(game, item);
      const locked = item.level > game.player.level;
      const afford = game.player.coins >= price;
      const owned = game.owned[item.id] ?? 0;
      const placeable = item.kind === 'producer' || item.kind === 'decor';
      return (
        <div class="la-row" data-item={item.id}>
          <span class="la-row__icon" aria-hidden="true">
            {ICON[item.id] ?? GOODS_ICON[item.ref as CropId] ?? '🌱'}
          </span>
          <span class="la-row__text">
            <span class="la-row__title">{item.name}</span>
            <span class="la-row__note">
              {locked
                ? `Unlocks at level ${item.level}`
                : item.kind === 'seed'
                  ? `${CROPS[item.ref as CropId].name}: ready in ${formatDuration(
                      CROPS[item.ref as CropId].durationMs,
                    )}`
                  : item.description}
            </span>
          </span>
          <span class="la-row__side">
            {item.kind === 'seed' && !locked && (
              <span class="la-qty">
                <button
                  type="button"
                  class="la-action"
                  disabled={!afford}
                  onClick={() => buy(item.id, 1)}
                >
                  1 · {price}
                </button>
                <button
                  type="button"
                  class="la-action"
                  disabled={game.player.coins < price * 5}
                  onClick={() => buy(item.id, 5)}
                >
                  5 · {price * 5}
                </button>
              </span>
            )}
            {item.kind === 'storageUpgrade' && !locked && (
              <button
                type="button"
                class="la-action la-action--primary"
                disabled={!afford}
                onClick={() => buy(item.id)}
              >
                Buy · {price}
              </button>
            )}
            {placeable && !locked && (
              <>
                {owned > 0 && (
                  <button
                    type="button"
                    class="la-action la-action--primary"
                    onClick={() =>
                      item.kind === 'producer' ? placeBuilding(item.id) : startMoving(item.id)
                    }
                  >
                    Place
                  </button>
                )}
                <button
                  type="button"
                  class="la-action"
                  disabled={!afford || owned > 0}
                  onClick={() => buy(item.id)}
                >
                  {owned > 0 ? 'Owned' : `Buy · ${price}`}
                </button>
              </>
            )}
          </span>
        </div>
      );
    }

    function open(): void {
      const ShopPanel = () => {
        const game = state.value;
        const kind = KIND_FOR[tab.value];
        return (
          <div>
            <div class="la-tabs">
              {TABS.map(([id, label]) => (
                <button
                  type="button"
                  key={id}
                  class={`la-tab${tab.value === id ? ' la-tab--on' : ''}`}
                  onClick={() => (tab.value = id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div class="la-list">
              {SHOP.filter((item) => item.kind === kind).map((item) => (
                <ShopRow key={item.id} item={item} game={game} />
              ))}
            </div>
            <p class="la-row__note">Coins come from delivering orders.</p>
          </div>
        );
      };
      ui.panel.open({ id: PANEL, title: 'Shop', content: <ShopPanel /> });
    }
  },
};
