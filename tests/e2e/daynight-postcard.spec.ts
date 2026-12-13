/**
 * Day and night, and postcards (M14).
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors } from './helpers';
import { GROW_TIMEOUT, openFarm, press, skipTour } from './game-helpers';

test.describe('the day', () => {
  test('the sky button jumps ahead until evening', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    const icon = page.locator('[data-button="daynight"] .la-btn__icon');
    await expect(icon).toHaveText('☀️');
    for (let click = 0; click < 5; click++) {
      await page.locator('[data-button="daynight"]').click({ force: true });
    }
    await expect(icon).toHaveText('🌙');
    await expectNoErrors(page);
  });
});

test.describe('postcards', () => {
  test('the postcard button saves a framed picture of the farm', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    const saved = page.waitForEvent('download', { timeout: GROW_TIMEOUT });
    await press(page, 'Postcard');
    const file = await saved;
    expect(file.suggestedFilename()).toMatch(/^little-acre-level-\d+\.png$/);
    await expect(page.locator('.la-toast--success')).toContainText('Postcard saved');
    // The interface comes straight back.
    await expect(page.locator('[data-hud="coins"]')).toBeVisible();
    await expect(page.locator('body')).not.toHaveClass(/la-hide-ui/);
    await expectNoErrors(page);
  });
});
