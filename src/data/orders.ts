import type { GoodsId } from '../game/types';

export interface OrderTemplate {
  id: string;
  title: string;
  goods: Partial<Record<GoodsId, number>>;
  coins: number;
  xp: number;
  minLevel: number;
  /** Higher is more common. `starter-wheat` is never rolled; onboarding places it. */
  weight: number;
}

export const ORDER_TEMPLATES: OrderTemplate[] = [
  {
    id: 'starter-wheat',
    title: 'Village bakery',
    goods: { wheat: 12 },
    coins: 30,
    xp: 20,
    minLevel: 1,
    weight: 0,
  },
  {
    id: 'wheat-6',
    title: 'Farmers market',
    goods: { wheat: 6 },
    coins: 16,
    xp: 7,
    minLevel: 1,
    weight: 3,
  },
  {
    id: 'carrot-4',
    title: 'Town inn',
    goods: { carrot: 4 },
    coins: 20,
    xp: 9,
    minLevel: 1,
    weight: 3,
  },
  {
    id: 'tomato-4',
    title: 'Cafe kitchen',
    goods: { tomato: 4 },
    coins: 24,
    xp: 10,
    minLevel: 1,
    weight: 3,
  },
  {
    id: 'corn-5',
    title: 'Harvest fair',
    goods: { corn: 5 },
    coins: 22,
    xp: 9,
    minLevel: 1,
    weight: 3,
  },
  {
    id: 'radish-5',
    title: 'School kitchen',
    goods: { radish: 5 },
    coins: 18,
    xp: 8,
    minLevel: 1,
    weight: 3,
  },
  {
    id: 'mixed-salad',
    title: 'Garden party',
    goods: { tomato: 2, carrot: 2, radish: 2 },
    coins: 34,
    xp: 14,
    minLevel: 1,
    weight: 2,
  },
  {
    id: 'egg-2',
    title: 'Sunday breakfast',
    goods: { egg: 2 },
    coins: 30,
    xp: 12,
    minLevel: 1,
    weight: 4,
  },
  {
    id: 'egg-corn',
    title: 'Picnic basket',
    goods: { egg: 2, corn: 3 },
    coins: 42,
    xp: 17,
    minLevel: 1,
    weight: 2,
  },
  {
    id: 'pea-3',
    title: 'Green grocer',
    goods: { pea: 3 },
    coins: 32,
    xp: 13,
    minLevel: 3,
    weight: 3,
  },
  {
    id: 'milk-1',
    title: 'Cheese maker',
    goods: { milk: 1 },
    coins: 48,
    xp: 18,
    minLevel: 1,
    weight: 3,
  },
  {
    id: 'flour-1',
    title: 'Bakery order',
    goods: { flour: 1 },
    coins: 44,
    xp: 16,
    minLevel: 1,
    weight: 3,
  },
];
