/**
 * Day and night, and postcards (M14).
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors } from './helpers';
import { GROW_TIMEOUT, openFarm, openMenuEntry, skipTour } from './game-helpers';

test.describe('the day', () => {
  test('the sky button jumps ahead until evening', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    await page.locator('[data-button="settings"]').click({ force: true });
    const button = page.locator('[data-button="daynight"]');
    await expect(button).toHaveAttribute('data-time', 'day');
    for (let click = 0; click < 5; click++) {
      await button.click({ force: true });
    }
    await expect(button).toHaveAttribute('data-time', 'night');
    await expectNoErrors(page);
  });
});

test.describe('postcards', () => {
  test('the postcard button saves a framed picture of the farm', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    const saved = page.waitForEvent('download', { timeout: GROW_TIMEOUT });
    await openMenuEntry(page, 'Postcard');
    const file = await saved;
    expect(file.suggestedFilename()).toMatch(/^little-acre-level-\d+\.png$/);
    await expect(page.locator('.la-toast--success')).toContainText('Postcard saved');
    // The interface comes straight back.
    await expect(page.locator('[data-hud="coins"]')).toBeVisible();
    await expect(page.locator('body')).not.toHaveClass(/la-hide-ui/);
    await expectNoErrors(page);
  });
});
