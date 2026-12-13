import { Moon, Sun } from '../../ui/icons';
import type { Feature } from '../contracts';

/** A full day in ten real minutes (M14). The menu entry jumps two hours ahead. */
const HOURS_PER_SECOND = 24 / 600;
const DAY_START = 8.5;

export const daynight: Feature = {
  id: 'daynight',
  mount(ctx) {
    const { ui, world } = ctx;
    let hour = DAY_START;

    const isDay = () => hour >= 6.5 && hour < 18.5;
    const register = (): (() => void) => {
      const day = isDay();
      return ui.addButton({
        id: 'daynight',
        label: 'Skip time',
        icon: day ? <Sun size={20} /> : <Moon size={20} />,
        area: 'menu',
        data: { 'data-time': day ? 'day' : 'night' },
        onClick: () => {
          hour = (hour + 2) % 24;
          world.setTimeOfDay(hour);
          register();
        },
      });
    };
    register();

    ctx.onFrame((dt) => {
      hour = (hour + dt * HOURS_PER_SECOND) % 24;
      world.setTimeOfDay(hour);
    });
  },
};
