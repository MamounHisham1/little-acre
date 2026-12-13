import { effect } from '@preact/signals';
import { onTap } from '../tap';
import { CROPS, CROP_IDS, type CropId } from '../../data/crops';
import { FARM, plotPosition } from '../../data/farm';
import { GOODS } from '../../data/goods';
import type { GoodsId } from '../../game/types';
import { count } from '../../game/inventory';
import { GoodIcon } from '../../ui/icons';
import { easeOut, formatDuration } from '../../ui/format';
import type { Feature, FeatureContext, LabelSpec } from '../contracts';
import type { ModelHandle } from '../../world/api';

const PANEL = 'plant';
const PREFIX = 'plot:';

/** Planting and harvesting (M5): tap a plot to plant, watch it grow, tap again to harvest. */
export const planting: Feature = {
  id: 'planting',
  mount(ctx: FeatureContext) {
    const { state, ui, world } = ctx;
    const visuals = new Map<string, ModelHandle>();
    const loading = new Set<string>();
    const labelText = new Map<string, string>();

    // One crop model per plot that is growing something.
    effect(() => {
      for (const plot of state.value.plots) {
        const busy = plot.producer.phase !== 'idle';
        const crop = plot.producer.recipeId ? CROPS[plot.producer.recipeId as CropId] : undefined;
        if (busy && crop && !visuals.has(plot.id) && !loading.has(plot.id)) {
          const position = plotPosition(plot.index);
          loading.add(plot.id);
          world
            .addModel(crop.visual, {
              position: { x: position.x, y: 0, z: position.z },
              fit: FARM.plotSize * 0.94,
            })
            .then((handle) => {
              loading.delete(plot.id);
              // It may have been harvested while the model was still loading.
              if (
                state.value.plots.find((candidate) => candidate.id === plot.id)?.producer.phase ===
                'idle'
              ) {
                handle.remove();
              } else {
                visuals.set(plot.id, handle);
              }
            })
            .catch((error: unknown) => {
              loading.delete(plot.id);
              console.warn(`The ${crop.name} model could not be placed`, error);
            });
        } else if (!busy && visuals.has(plot.id)) {
          visuals.get(plot.id)?.remove();
          visuals.delete(plot.id);
        }
      }
    });

    // Growth and the floating timer above each plot.
    ctx.onFrame(() => {
      const now = ctx.now();
      for (const plot of state.value.plots) {
        const targetId = `${PREFIX}${plot.id}`;
        const producer = plot.producer;
        let text: string | null = null;
        let kind: LabelSpec['kind'] = 'timer';
        if (
          producer.phase === 'working' &&
          producer.startedAt !== null &&
          producer.readyAt !== null
        ) {
          const total = Math.max(1, producer.readyAt - producer.startedAt);
          visuals.get(plot.id)?.setGrowth(easeOut((now - producer.startedAt) / total));
          text = formatDuration(producer.readyAt - now);
        } else if (producer.phase === 'ready') {
          visuals.get(plot.id)?.setGrowth(1);
          text = 'Harvest';
          kind = 'ready';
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

    function openPlantPanel(plotId: string): void {
      const PlantPanel = () => {
        const game = state.value;
        const choices = CROP_IDS.filter((id) => CROPS[id].level <= game.player.level);
        return (
          <div class="la-list">
            {choices.map((id) => {
              const crop = CROPS[id];
              const have = count(game, id);
              return (
                <div class="la-row" key={id} data-crop={id}>
                  <span class="la-row__icon" aria-hidden="true">
                    <GoodIcon id={id} size={26} />
                  </span>
                  <span class="la-row__text">
                    <span class="la-row__title">{crop.name}</span>
                    <span class="la-row__note">
                      {have} in the silo · ready in {formatDuration(crop.durationMs)}
                    </span>
                  </span>
                  <button
                    type="button"
                    class="la-action la-action--primary"
                    disabled={have < 1}
                    onClick={() => {
                      if (ctx.dispatch({ type: 'plot.plant', plotId, cropId: id }).ok)
                        ui.panel.close(PANEL);
                    }}
                  >
                    Plant
                  </button>
                </div>
              );
            })}
          </div>
        );
      };
      ui.panel.open({ id: PANEL, title: 'Plant', content: <PlantPanel /> });
    }

    // Taps: harvest, ask how long, or choose a crop.
    onTap(world, (tapped) => {
      if (!tapped.targetId?.startsWith(PREFIX) || ui.isBusy()) return;
      const plotId = tapped.targetId.slice(PREFIX.length);
      const plot = state.value.plots.find((candidate) => candidate.id === plotId);
      if (!plot) return;
      const name = plot.producer.recipeId ? GOODS[plot.producer.recipeId as GoodsId].name : '';
      if (plot.producer.phase === 'ready') {
        const result = ctx.dispatch({ type: 'plot.harvest', plotId });
        if (result.ok) {
          const harvested = result.events.find((event) => event.name === 'crop.harvested');
          ui.toast(`+${String(harvested?.props.amount ?? '')} ${name}`, 'success');
        }
      } else if (plot.producer.phase === 'working') {
        const left = (plot.producer.readyAt ?? 0) - ctx.now();
        ui.toast(`${name} is ready in ${formatDuration(left)}`);
      } else {
        openPlantPanel(plotId);
      }
    });
  },
};
