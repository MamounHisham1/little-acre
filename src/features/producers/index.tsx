import { effect } from '@preact/signals';
import { onTap } from '../tap';
import { producerHome } from '../../data/farm';
import { GOODS } from '../../data/goods';
import { PRODUCERS, type ProducerKind } from '../../data/producers';
import type { GoodsId } from '../../game/types';
import { count, formatGoods, hasAll } from '../../game/inventory';
import { formatDuration } from '../../ui/format';
import { Clock, GoodIcon } from '../../ui/icons';
import type { Feature, FeatureContext, LabelSpec } from '../contracts';
import type { ModelHandle } from '../../world/api';

const PREFIX = 'producer:';

/** How wide each building is, so a model of any size sits right on the farm. */
const FIT: Record<ProducerKind, number> = { coop: 4.2, pasture: 9, windmill: 6 };

/** The animals (M7 and M12): the coop, the pasture and the windmill, fed by hand. */
export const producers: Feature = {
  id: 'producers',
  mount(ctx: FeatureContext) {
    const { state, ui, world } = ctx;
    const buildings = new Map<string, ModelHandle[]>();
    const loading = new Set<string>();
    const labelText = new Map<string, string>();

    // A building and its animals for every producer the player owns.
    effect(() => {
      const perKind: Partial<Record<ProducerKind, number>> = {};
      for (const producer of state.value.producers) {
        const index = perKind[producer.kind] ?? 0;
        perKind[producer.kind] = index + 1;
        if (buildings.has(producer.id) || loading.has(producer.id)) continue;
        loading.add(producer.id);
        const def = PRODUCERS[producer.kind];
        const home = producerHome(producer.kind, index);
        const targetId = `${PREFIX}${producer.id}`;
        // The building first, then each animal a little way in front of it.
        const placements: Array<[species: string, x: number, z: number, fit?: number]> = [
          [producer.kind, home.x, home.z, FIT[producer.kind]],
          ...def.models.slice(1).map((species, at) => {
            const offsetX = (at - (def.models.length - 2) / 2) * 1.4;
            return [species, home.x + offsetX, home.z + 3.1] as [string, number, number];
          }),
        ];
        const created: ModelHandle[] = [];
        buildings.set(producer.id, created);
        (async () => {
          for (const [species, x, z, fit] of placements) {
            const handle = await world.addModel(species, {
              position: { x, y: 0, z },
              fit,
            });
            created.push(handle);
          }
          world.registerPickable(targetId, created[0].bounds(0.2));
        })().catch((error: unknown) => {
          loading.delete(producer.id);
          for (const handle of created) handle.remove();
          buildings.delete(producer.id);
          console.warn(`The ${def.name} could not be placed`, error);
        });
      }
    });

    // What is happening above each building.
    ctx.onFrame(() => {
      const now = ctx.now();
      for (const producer of state.value.producers) {
        const targetId = `${PREFIX}${producer.id}`;
        const def = PRODUCERS[producer.kind];
        let text: string | null = null;
        let kind: LabelSpec['kind'] = 'timer';
        if (producer.producer.phase === 'ready') {
          text = 'Collect';
          kind = 'ready';
        } else if (producer.producer.phase === 'working') {
          text = formatDuration((producer.producer.readyAt ?? 0) - now);
        } else if (hasAll(state.value, def.inputs)) {
          text = 'Feed';
          kind = 'info';
        }
        if (text === labelText.get(targetId)) continue;
        if (text) {
          ui.labels.set({ id: targetId, targetId, text, kind });
          labelText.set(targetId, text);
        } else {
          ui.labels.remove(targetId);
          labelText.delete(targetId);
        }
      }
    });

    ctx.onEvent((event) => {
      if (event.name === 'animal.collected') {
        const goods = (event.props.goods as Partial<Record<GoodsId, number>>) ?? {};
        ui.toast(`+${formatGoods(goods)}`, 'success');
      } else if (event.name === 'animal.fed') {
        ui.toast('They are at work. Come back when the timer runs out.');
      }
    });

    function openFeedPanel(producerId: string): void {
      const FeedPanel = () => {
        const game = state.value;
        const producer = game.producers.find((candidate) => candidate.id === producerId);
        if (!producer) return null;
        const def = PRODUCERS[producer.kind];
        return (
          <div class="la-list">
            {Object.entries(def.inputs).map(([id, need]) => {
              const have = count(game, id as GoodsId);
              return (
                <div class="la-row" key={id}>
                  <span class="la-row__icon" aria-hidden="true">
                    <GoodIcon id={id as GoodsId} size={24} />
                  </span>
                  <span class="la-row__text">
                    <span class="la-row__title">{GOODS[id as GoodsId].name}</span>
                    <span class={`la-row__note${have < (need ?? 0) ? ' la-row__note--short' : ''}`}>
                      {have}/{need} in the silo
                    </span>
                  </span>
                </div>
              );
            })}
            <div class="la-row la-row--wide">
              <span class="la-row__icon" aria-hidden="true">
                <Clock size={22} />
              </span>
              <span class="la-row__text">
                <span class="la-row__title">Takes {formatDuration(def.durationMs)}</span>
                <span class="la-row__note">Then collect {formatGoods(def.outputs)}.</span>
              </span>
            </div>
            <button
              type="button"
              class="la-action la-action--primary"
              disabled={!hasAll(game, def.inputs)}
              onClick={() => {
                if (ctx.dispatch({ type: 'producer.feed', producerId }).ok) ui.panel.close('feed');
              }}
            >
              Feed
            </button>
          </div>
        );
      };
      ui.panel.open({ id: 'feed', title: `Feed the ${name(producerId)}`, content: <FeedPanel /> });
    }

    function name(producerId: string): string {
      const producer = state.value.producers.find((candidate) => candidate.id === producerId);
      return producer ? PRODUCERS[producer.kind].name.toLowerCase() : 'animals';
    }

    onTap(world, (tapped) => {
      if (!tapped.targetId?.startsWith(PREFIX) || ui.isBusy()) return;
      const producerId = tapped.targetId.slice(PREFIX.length);
      const producer = state.value.producers.find((candidate) => candidate.id === producerId);
      if (!producer) return;
      if (producer.producer.phase === 'ready') {
        ctx.dispatch({ type: 'producer.collect', producerId });
      } else if (producer.producer.phase === 'working') {
        const left = (producer.producer.readyAt ?? 0) - ctx.now();
        ui.toast(`Ready in ${formatDuration(left)}`);
      } else {
        openFeedPanel(producerId);
      }
    });
  },
};
