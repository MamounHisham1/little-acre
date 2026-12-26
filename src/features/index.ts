import type { Feature } from './contracts';
import { daynight } from './daynight';
import { demo } from './demo';
import { levels } from './levels';
import { onboarding } from './onboarding';
import { orders } from './orders';
import { planting } from './planting';
import { player } from './player';
import { postcard } from './postcard';
import { producers } from './producers';
import { roadside } from './roadside';
import { shop } from './shop';

/**
 * Every feature the game mounts, in order. Each lives in its own folder and talks to
 * the others only through state, actions and events.
 */
export const features: Feature[] = [
  player,
  planting,
  orders,
  producers,
  roadside,
  shop,
  levels,
  onboarding,
  daynight,
  postcard,
  demo,
];
