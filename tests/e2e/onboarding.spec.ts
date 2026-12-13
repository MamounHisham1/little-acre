/**
 * The first five minutes (M10).
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors } from './helpers';
import {
  openFarm,
  press,
  readState,
  reopenSaved,
  tapPlot,
  tapTarget,
  waitState,
} from './game-helpers';

test.describe('the first five minutes', () => {
  test('a new player plants, harvests, collects eggs and delivers an order to reach level 2', async ({
    page,
  }) => {
    await openFarm(page);
    const guide = page.locator('.la-guide');
    await expect(guide).toContainText('Welcome to Little Acre');
    await press(page, "Let's plant");
    await expect(guide).toContainText('Tap the glowing plot');

    await tapPlot(page, 1);
    await page.locator('.la-row[data-crop="wheat"] button').click();
    await expect(guide).toContainText(/Wheat takes a minute|ready/);

    await expect(page.locator('[data-label="plot:plot-1"]')).toHaveText('Harvest');
    await tapPlot(page, 1);
    await expect(guide).toContainText('A gift from the village');

    await press(page, 'Thank you!');
    await expect(guide).toContainText('Tap the coop');
    await waitState(page, (s) => s.producers[0]?.producer.phase === 'ready');
    await tapTarget(page, 'producer:coop-1');
    await expect(guide).toContainText('12 wheat');

    await page.locator('[data-task="order"]').click({ force: true });
    await page.getByRole('button', { name: 'Deliver' }).first().click();

    const modal = page.locator('.la-modal');
    await expect(modal).toContainText('The farm grows');
    await expect(modal).toContainText('Coming up: Cow');
    await press(page, 'Keep farming');

    const state = await readState(page);
    expect(state.onboarding.step).toBe('done');
    expect(state.player).toMatchObject({ level: 2, coins: 90, xp: 24 });
    expect(state.inventory).toMatchObject({ wheat: 2, egg: 2 });
    expect(state.producers[0].kind).toBe('coop');
    await expect(guide).toHaveCount(0);
    await page.locator('[data-button="settings"]').click();
    await expect(page.locator('.la-panel').getByRole('button', { name: 'Shop' })).toBeVisible();
    await expectNoErrors(page);
  });

  test('the tour can be skipped, and the farm stays whole', async ({ page }) => {
    await openFarm(page);
    await press(page, 'Skip the tour');
    await expect(page.locator('.la-guide')).toHaveCount(0);
    expect((await readState(page)).onboarding.step).toBe('done');
    await expect(page.locator('[data-task="order"]')).toBeVisible();
    await page.locator('[data-button="settings"]').click();
    await expect(page.locator('.la-panel').getByRole('button', { name: 'Orders' })).toBeVisible();
    await expect(page.locator('.la-panel').getByRole('button', { name: 'Shop' })).toBeVisible();
  });

  test('a farm that finished the tour does not show it again', async ({ page }) => {
    await openFarm(page);
    await press(page, 'Skip the tour');
    await page.waitForTimeout(2500);
    await reopenSaved(page);
    await expect(page.locator('.la-guide')).toHaveCount(0);
    expect((await readState(page)).onboarding.step).toBe('done');
  });
});
