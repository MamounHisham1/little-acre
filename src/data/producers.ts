import { minutes } from './balance';
import type { GoodsId } from '../game/types';

export type ProducerKind = 'coop' | 'pasture' | 'windmill';

export interface ProducerRecipe {
  id: string;
  name: string;
  inputs: Partial<Record<GoodsId, number>>;
  outputs: Partial<Record<GoodsId, number>>;
  durationMs: number;
  unlockLevel: number;
}

export interface ProducerDef {
  kind: ProducerKind;
  name: string;
  inputs: Partial<Record<GoodsId, number>>;
  outputs: Partial<Record<GoodsId, number>>;
  durationMs: number;
  /** Level at which it can be bought. The first coop is a gift during onboarding. */
  level: number;
  price: number;
  /** Species ids: the building first, then the animals that live there. */
  models: string[];
  defaultSlots: number;
  recipes: ProducerRecipe[];
}

export const PRODUCERS: Record<ProducerKind, ProducerDef> = {
  coop: {
    kind: 'coop',
    name: 'Chicken Coop',
    inputs: { corn: 2 },
    outputs: { egg: 2 },
    durationMs: minutes(10),
    level: 2,
    price: 250,
    models: ['coop', 'chicken', 'chick'],
    defaultSlots: 2,
    recipes: [
      {
        id: 'egg',
        name: 'Eggs',
        inputs: { corn: 2 },
        outputs: { egg: 2 },
        durationMs: minutes(10),
        unlockLevel: 2,
      },
    ],
  },
  pasture: {
    kind: 'pasture',
    name: 'Pasture',
    inputs: { wheat: 3 },
    outputs: { milk: 1 },
    durationMs: minutes(30),
    level: 5,
    price: 600,
    models: ['pasture', 'cow', 'calf'],
    defaultSlots: 2,
    recipes: [
      {
        id: 'milk',
        name: 'Milk',
        inputs: { wheat: 3 },
        outputs: { milk: 1 },
        durationMs: minutes(30),
        unlockLevel: 5,
      },
    ],
  },
  windmill: {
    kind: 'windmill',
    name: 'Windmill',
    inputs: { wheat: 3 },
    outputs: { flour: 1 },
    durationMs: minutes(20),
    level: 7,
    price: 900,
    models: ['windmill'],
    defaultSlots: 2,
    recipes: [
      {
        id: 'flour',
        name: 'Flour',
        inputs: { wheat: 3 },
        outputs: { flour: 1 },
        durationMs: minutes(20),
        unlockLevel: 7,
      },
    ],
  },
};

export const PRODUCER_KINDS = Object.keys(PRODUCERS) as ProducerKind[];
