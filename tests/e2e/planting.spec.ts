/**
 * Planting and harvesting (M5).
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors } from './helpers';
import {
  act,
  expectLabel,
  loadWith,
  openFarm,
  pickState,
  readState,
  reopenSaved,
  skipTour,
  tapPlot,
  waitState,
} from './game-helpers';

test.describe('planting', () => {
  test('plant, watch it grow, harvest, and clear the plot', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);

    await tapPlot(page, 1);
    await expect(page.locator('.la-panel')).toContainText('Plant');
    await page.locator('.la-row[data-crop="wheat"] button').click();

    // Wheat takes a second under the test timers, so it may already be ripe by now.
    await waitState(page, (s) => s.plots[0].producer.phase !== 'idle');
    expect((await readState(page)).inventory.wheat).toBe(2);
    await expectLabel(page, 'plot:plot-1', /^\d+:\d\d$|Harvest/);

    await expectLabel(page, 'plot:plot-1', 'Harvest');
    await tapPlot(page, 1);

    await waitState(page, (s) => s.plots[0].producer.phase === 'idle');
    const after = await readState(page);
    expect(after.inventory.wheat).toBe(4);
    expect(after.stats.harvests).toBe(1);
    await expect(page.locator('[data-label="plot:plot-1"]')).toHaveCount(0);
    await expectNoErrors(page);
  });

  test('grows tomato, carrot and corn the same way', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    const crops = ['tomato', 'carrot', 'corn'] as const;
    for (const crop of crops) {
      await act(page, { type: 'item.grant', itemId: crop, quantity: 1 });
    }
    for (const [index, crop] of crops.entries()) {
      await tapPlot(page, index + 2);
      await page.locator(`.la-row[data-crop="${crop}"] button`).click();
    }
    for (const [index] of crops.entries()) {
      await expectLabel(page, `plot:plot-${index + 2}`, 'Harvest');
    }
    for (const [index] of crops.entries()) {
      await tapPlot(page, index + 2);
    }
    await waitState(page, (s) => s.plots.every((plot) => plot.producer.phase === 'idle'));
    const inventory = (await readState(page)).inventory;
    expect(inventory).toMatchObject({ tomato: 2, carrot: 2, corn: 2 });
    await expectNoErrors(page);
  });

  test('a crop that was planted keeps growing while the game is closed', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    await tapPlot(page, 5);
    await page.locator('.la-row[data-crop="wheat"] button').click();
    await waitState(page, (s) => s.plots[4].producer.recipeId === 'wheat');

    // Open the farm again on what was saved, and so is the crop.
    await page.waitForTimeout(2500);
    await reopenSaved(page);
    const plot = await pickState(page, (s) => s.plots[4].producer);
    expect(plot).toMatchObject({
      recipeId: 'wheat',
      phase: expect.stringMatching(/working|ready/),
    });
    await expectLabel(page, 'plot:plot-5', /Harvest|^\d+:\d\d$/);
    await expectNoErrors(page);
  });

  test('a full silo keeps the crop waiting and says why', async ({ page }) => {
    await loadWith(page, (state) => ({
      ...state,
      onboarding: { step: 'done' },
      inventory: { wheat: 4 },
      storage: { ...state.storage, siloCapacity: 4 },
    }));
    await tapPlot(page, 1);
    await page.locator('.la-row[data-crop="wheat"] button').click();
    await expectLabel(page, 'plot:plot-1', 'Harvest');
    await tapPlot(page, 1);

    await expect(page.locator('.la-toast--error')).toContainText('silo is full');
    const state = await readState(page);
    expect(state.plots[0].producer.phase).toBe('ready');
    expect(state.inventory.wheat).toBe(3);
    expect(state.stats.harvests).toBe(0);
    await expectNoErrors(page);
  });

  test('a plot with nothing planted offers only seeds you have', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    await tapPlot(page, 7);
    const panel = page.locator('.la-panel');
    await expect(panel).toContainText('Wheat');
    await expect(panel.locator('.la-row[data-crop="tomato"] button')).toBeDisabled();
    await expect(panel.locator('.la-row[data-crop="pea"]')).toHaveCount(0);
    await page.locator('.la-close').click();
    await expect(panel).toHaveCount(0);
  });
});
