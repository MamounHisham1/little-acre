export interface Unlock {
  /** A shop item id, when the unlock is something you can buy. */
  itemId?: string;
  label: string;
}

export interface Teaser {
  itemId: string;
  name: string;
  /** Species id of the model shown as a dark silhouette. */
  model: string;
  text: string;
}

export interface LevelDef {
  level: number;
  xpToReach: number;
  unlocks: Unlock[];
  /** What the level-up screen shows as "coming later". */
  teaser: Teaser;
}

const cow: Teaser = {
  itemId: 'pasture',
  name: 'Cow',
  model: 'cow',
  text: 'Somewhere down the road: a pasture, and a cow of your own.',
};

export const LEVELS: LevelDef[] = [
  { level: 1, xpToReach: 0, unlocks: [], teaser: cow },
  {
    level: 2,
    xpToReach: 20,
    unlocks: [
      { itemId: 'coop', label: 'A second chicken coop' },
      { itemId: 'sunflower_patch', label: 'Sunflowers for the yard' },
      { itemId: 'wildflower_bed', label: 'A flower bed' },
    ],
    teaser: cow,
  },
  {
    level: 3,
    xpToReach: 60,
    unlocks: [
      { itemId: 'seed-pea', label: 'Pea seeds' },
      { itemId: 'birdbath', label: 'A birdbath' },
      { itemId: 'hedge_topiary', label: 'Boxwood topiary' },
      { itemId: 'picket_arbor', label: 'A bench and lamp' },
    ],
    teaser: {
      itemId: 'white_gazebo',
      name: 'Gazebo',
      model: 'white_gazebo',
      text: 'Next: a gazebo and a fountain for the garden.',
    },
  },
  {
    level: 4,
    xpToReach: 150,
    unlocks: [
      { itemId: 'white_gazebo', label: 'A gazebo' },
      { itemId: 'fountain', label: 'A stone fountain' },
      { itemId: 'garden_arch', label: 'A rose arch' },
    ],
    teaser: cow,
  },
  {
    level: 5,
    xpToReach: 320,
    unlocks: [{ itemId: 'pasture', label: 'The pasture, with a cow' }],
    teaser: {
      itemId: 'windmill',
      name: 'Windmill',
      model: 'windmill',
      text: 'Next: a windmill that turns wheat into flour.',
    },
  },
  {
    level: 6,
    xpToReach: 600,
    unlocks: [{ label: 'Sheep and goats (coming later)' }, { label: 'A tractor (coming later)' }],
    teaser: {
      itemId: 'windmill',
      name: 'Windmill',
      model: 'windmill',
      text: 'Next: a windmill that turns wheat into flour.',
    },
  },
  {
    level: 7,
    xpToReach: 1000,
    unlocks: [{ itemId: 'windmill', label: 'The windmill: wheat becomes flour' }],
    teaser: {
      itemId: 'orchard',
      name: 'Orchard',
      model: 'apple',
      text: 'Next: an orchard of apple and pear trees.',
    },
  },
  {
    level: 8,
    xpToReach: 1600,
    unlocks: [{ label: 'The orchard plot: apple and pear trees (coming later)' }],
    teaser: {
      itemId: 'orchard',
      name: 'Orchard',
      model: 'apple',
      text: 'More is planted here every season.',
    },
  },
];

export const MAX_LEVEL = LEVELS[LEVELS.length - 1].level;

export function levelDef(level: number): LevelDef {
  return LEVELS.find((def) => def.level === level) ?? LEVELS[LEVELS.length - 1];
}
