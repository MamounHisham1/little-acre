import { computed, effect } from '@preact/signals';
import { producerHome } from '../../data/farm';
import { ORDER_TEMPLATES } from '../../data/orders';
import type { OnboardingStep } from '../../game/types';
import type { ComponentChildren } from 'preact';
import type { Feature } from '../contracts';

/** The scripted first five minutes (M10): plant, harvest, a gifted coop, eggs, the first order. */
export const onboarding: Feature = {
  id: 'onboarding',
  mount(ctx) {
    const { state, ui, world } = ctx;
    const done = new Set<string>();

    const set = (step: OnboardingStep): void => {
      ctx.dispatch({ type: 'onboarding.set', step });
    };
    const once = (key: string, action: () => void): void => {
      if (done.has(key)) return;
      done.add(key);
      action();
    };

    function Card({
      text,
      action,
      actionLabel,
    }: {
      text: string;
      action?: () => void;
      actionLabel?: string;
    }): ComponentChildren {
      return (
        <div class="la-guide" data-guide={state.value.onboarding.step}>
          <p>{text}</p>
          {action && (
            <button type="button" class="la-action la-action--primary" onClick={action}>
              {actionLabel}
            </button>
          )}
          <button type="button" class="la-skip" onClick={() => set('done')}>
            Skip the tour
          </button>
        </div>
      );
    }

    // The card depends on the tour's step, and on whether the first plot is ripe. Reading
    // the whole state here would re-run this block on every change on the farm, and wipe
    // the ring under whatever the player has just tapped.
    const step = computed(() => state.value.onboarding.step);
    const firstPlotRipe = computed(() => state.value.plots[0]?.producer.phase === 'ready');
    let shownStep: OnboardingStep | null = null;

    effect(() => {
      const current = step.value;
      if (current !== shownStep) {
        shownStep = current;
        if (current !== 'collect-eggs') world.setHighlight(null);
      }
      switch (current) {
        case 'welcome':
          ui.guide.show(
            <Card
              text="Welcome to Little Acre! This little farm is yours now. Shall we plant your first wheat?"
              action={() => set('plant')}
              actionLabel="Let's plant"
            />,
          );
          break;
        case 'plant':
          world.setHighlight('plot:plot-1');
          ui.guide.show(<Card text="Tap the glowing plot, then choose Wheat." />);
          break;
        case 'wait-harvest': {
          const ready = firstPlotRipe.value;
          ui.guide.show(
            <Card
              text={
                ready
                  ? 'The wheat is ready. Tap it or press the hand button to harvest.'
                  : 'Wheat takes a minute. Walk around with the joystick or drag to look around.'
              }
            />,
          );
          break;
        }
        case 'gift-coop':
          ui.guide.show(
            <Card
              text="A gift from the village: a chicken coop! The hens have already laid two eggs for you."
              action={() => set('collect-eggs')}
              actionLabel="Thank you!"
            />,
          );
          break;
        case 'collect-eggs':
          ui.guide.show(<Card text="Tap the coop to collect the eggs." />);
          break;
        case 'first-order':
          ui.guide.show(
            <Card text="Emma wants 12 wheat for the village bakery. Tap the task banner above and press Deliver." />,
          );
          break;
        default:
          ui.guide.hide();
      }
    });

    // Gifts and the starter order change the state, so they are handed out from the frame
    // loop rather than from the effect above, which reads that same state.
    ctx.onFrame(() => {
      const step = state.value.onboarding.step;
      if (step === 'gift-coop') {
        once('gift', () => {
          ctx.dispatch({ type: 'item.grant', itemId: 'coop' });
          ctx.dispatch({
            type: 'shop.place',
            itemId: 'coop',
            position: producerHome('coop', 0),
          });
        });
      } else if (step === 'first-order') {
        once('order', () => ctx.dispatch({ type: 'orders.ensure', templateId: 'starter-wheat' }));
      }
      if (step !== 'collect-eggs') return;
      const target = 'producer:coop-1';
      if (world.highlight() === target || !world.targets().includes(target)) return;
      world.setHighlight(target);
    });

    ctx.onEvent((event) => {
      const step = state.value.onboarding.step;
      const plotId = event.props.plotId;
      if (step === 'plant' && event.name === 'crop.planted' && plotId === 'plot-1') {
        set('wait-harvest');
      } else if (
        step === 'wait-harvest' &&
        event.name === 'crop.harvested' &&
        plotId === 'plot-1'
      ) {
        set('gift-coop');
      } else if (step === 'collect-eggs' && event.name === 'animal.collected') {
        set('first-order');
      } else if (step === 'first-order' && event.name === 'order.filled') {
        set('done');
        ui.toast("That's the whole tour. The farm is yours now.", 'success');
      }
    });

    // The tour only makes sense with its starter order in the data.
    if (!ORDER_TEMPLATES.some((template) => template.id === 'starter-wheat')) {
      console.warn('The starter order is missing from the order templates');
    }
  },
};
