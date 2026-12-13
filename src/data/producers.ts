import { minutes } from './balance';
import type { GoodsId } from '../game/types';

export type ProducerKind = 'coop' | 'pasture' | 'windmill';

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
  },
};

export const PRODUCER_KINDS = Object.keys(PRODUCERS) as ProducerKind[];
