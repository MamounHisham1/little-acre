/**
 * Facts the landing page states. Every number here was counted or measured in the
 * repository; change one only with the evidence to back it.
 */
export const FACTS = {
  /** Models in the library: 12 fruit, 12 vegetables, 15 animals, 15 places, 15 props, 15 decorations. */
  models: 84,
  /** Draw calls for the whole farm scene, measured on 2026-12-13 with scripts/measure-scene.mjs. */
  drawCalls: 131,
  repository: 'https://github.com/MamounHisham1/little-acre',
} as const;

export type PhaseState = 'built' | 'next' | 'planned';

export interface Phase {
  name: string;
  detail: string;
  state: PhaseState;
}

export const PHASES: readonly Phase[] = [
  {
    name: 'Foundations',
    detail: 'The project, checks on every change, and the model viewer repaired.',
    state: 'built',
  },
  {
    name: 'A first playable farm',
    detail: 'Crops, the coop, orders, the shop, levels and the first five minutes.',
    state: 'built',
  },
  {
    name: 'Month two',
    detail: 'Pasture and storage, decorations, day and night, postcards.',
    state: 'built',
  },
  {
    name: 'Going online',
    detail: 'Accounts, visiting a neighbour’s farm and helping out, a first small event.',
    state: 'next',
  },
  {
    name: 'Trading and co-ops',
    detail: 'A market with price limits and a report button, clubs with a weekly goal, breeding.',
    state: 'planned',
  },
  {
    name: 'Leagues and the store',
    detail: 'Weekly farm showcases, the Android release, then iOS.',
    state: 'planned',
  },
];

export const PHASE_LABEL: Record<PhaseState, string> = {
  built: 'Built, in review',
  next: 'Next',
  planned: 'Planned',
};
