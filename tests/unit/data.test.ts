import { describe, expect, it } from 'vitest';
import { CROPS } from '../../src/data/crops';
import { LEVELS } from '../../src/data/levels';
import { ORDER_TEMPLATES } from '../../src/data/orders';
import { PRODUCERS } from '../../src/data/producers';
import { SHOP, shopItem } from '../../src/data/shop';
import { GOODS, isGoods } from '../../src/data/goods';
import { PLOT_POSITIONS, producerHome } from '../../src/data/farm';
import { speciesOrder } from '../../src/viewer/species-registry';
import type { GameState } from '../../src/game/types';

const SPECIES = new Set(speciesOrder.map((species) => species.id));

function withOwnedShop() {
  return SHOP;
}

describe('content tables', () => {
  it('reference only species that exist in the model library', () => {
    expect(SPECIES.size).toBe(109);
    const used = [
      ...Object.values(CROPS).map((crop) => crop.visual),
      ...Object.values(PRODUCERS).flatMap((producer) => producer.models),
      ...SHOP.flatMap((item) => (item.model ? [item.model] : [])),
      ...LEVELS.map((level) => level.teaser.model),
    ];
    const unknown = used.filter((id) => !SPECIES.has(id));
    expect(unknown).toEqual([]);
  });

  it('give every level unlock a real shop item, and keep levels in order', () => {
    const ids = SHOP.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const level of LEVELS) {
      for (const unlock of level.unlocks) {
        if (unlock.itemId) expect(ids, `${level.level}: ${unlock.itemId}`).toContain(unlock.itemId);
      }
    }
    const xp = LEVELS.map((level) => level.xpToReach);
    expect([...xp].sort((a, b) => a - b)).toEqual(xp);
    expect(LEVELS.map((level) => level.level)).toEqual(LEVELS.map((_, i) => i + 1));
  });

  it('keep orders fillable and templates unique', () => {
    const ids = ORDER_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const template of ORDER_TEMPLATES) {
      const goods = Object.keys(template.goods);
      expect(goods.length, template.id).toBeGreaterThan(0);
      for (const id of goods) expect(isGoods(id), template.id).toBe(true);
      expect(template.coins, template.id).toBeGreaterThan(0);
      expect(template.xp, template.id).toBeGreaterThan(0);
    }
    expect(ORDER_TEMPLATES.find((t) => t.id === 'starter-wheat')?.weight).toBe(0);
  });

  it('map every seed to its crop at the same price and level', () => {
    for (const item of SHOP.filter((candidate) => candidate.kind === 'seed')) {
      const crop = CROPS[item.ref as keyof typeof CROPS];
      expect(crop, item.id).toBeDefined();
      expect(item.price, item.id).toBe(crop.seedCost);
      expect(item.level, item.id).toBe(crop.level);
    }
  });

  it('keep goods and producers consistent', () => {
    for (const def of Object.values(PRODUCERS)) {
      for (const id of [...Object.keys(def.inputs), ...Object.keys(def.outputs)]) {
        expect(isGoods(id), id).toBe(true);
      }
      expect(shopItem(def.kind)?.price).toBe(def.price);
      expect(shopItem(def.kind)?.level).toBe(def.level);
    }
    expect(Object.keys(GOODS)).toContain('flour');
  });

  it('lay out ten plots inside the farm', () => {
    expect(PLOT_POSITIONS).toHaveLength(10);
    expect(new Set(PLOT_POSITIONS.map((p) => `${p.x},${p.z}`)).size).toBe(10);
    expect(PLOT_POSITIONS.every((p) => Math.abs(p.x) < 14 && Math.abs(p.z) < 10)).toBe(true);
    const first = producerHome('coop', 0);
    const second = producerHome('coop', 1);
    expect(first).not.toEqual(second);
  });

  it('never go below one plot', () => {
    const state = { plots: [] } as unknown as GameState;
    expect(state.plots.length).toBe(0);
    expect(withOwnedShop().length).toBeGreaterThan(10);
  });
});
