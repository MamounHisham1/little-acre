import { minutes, seconds } from './balance';

export type CropId = 'wheat' | 'tomato' | 'carrot' | 'corn' | 'radish' | 'pea';

export interface CropDef {
  id: CropId;
  name: string;
  /** Price of one seed, which is one unit of the crop itself. */
  seedCost: number;
  durationMs: number;
  yield: number;
  level: number;
  /** Species id of the model shown on the plot. */
  visual: string;
}

export const CROPS: Record<CropId, CropDef> = {
  wheat: {
    id: 'wheat',
    name: 'Wheat',
    seedCost: 3,
    durationMs: seconds(60),
    yield: 2,
    level: 1,
    visual: 'wheatfield',
  },
  tomato: {
    id: 'tomato',
    name: 'Tomato',
    seedCost: 8,
    durationMs: minutes(3),
    yield: 2,
    level: 1,
    visual: 'tomato',
  },
  carrot: {
    id: 'carrot',
    name: 'Carrot',
    seedCost: 6,
    durationMs: minutes(3),
    yield: 2,
    level: 1,
    visual: 'carrot',
  },
  corn: {
    id: 'corn',
    name: 'Corn',
    seedCost: 7,
    durationMs: minutes(5),
    yield: 2,
    level: 1,
    visual: 'corn',
  },
  radish: {
    id: 'radish',
    name: 'Radish',
    seedCost: 5,
    durationMs: minutes(3),
    yield: 2,
    level: 1,
    visual: 'radish',
  },
  pea: {
    id: 'pea',
    name: 'Pea',
    seedCost: 10,
    durationMs: minutes(8),
    yield: 3,
    level: 3,
    visual: 'pea',
  },
};

export const CROP_IDS = Object.keys(CROPS) as CropId[];

export function isCrop(id: string): id is CropId {
  return Object.prototype.hasOwnProperty.call(CROPS, id);
}
