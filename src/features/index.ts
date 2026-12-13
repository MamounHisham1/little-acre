import type { Feature } from './contracts';
import { levels } from './levels';
import { onboarding } from './onboarding';
import { orders } from './orders';
import { planting } from './planting';
import { producers } from './producers';
import { shop } from './shop';
/**
 * Every feature the game mounts, in order. Each lives in its own folder and talks to
 * the others only through state, actions and events.
 */
export const features: Feature[] = [
  planting,\n  orders,\n  producers,\n  shop,\n  levels,\n  onboarding,\n];
