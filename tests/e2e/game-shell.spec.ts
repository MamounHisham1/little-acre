/**
 * The farm scene (M4): the one test that loads the full scenery, since the scenery is
 * what it checks. Every other game test loads the farm without it, to stay quick.
 */
import { expect, test, type Page } from '@playwright/test';
import { expectNoErrors, gotoGame } from './helpers';

async function openFullFarm(page: Page): Promise<void> {
  // The one test with the full scenery: without a graphics card every step of it is slow.
  test.setTimeout(900_000);
  await gotoGame(page, { query: '?fresh=1' });
  await page.waitForSelector('body[data-ready="true"]', { timeout: 240_000 });
  await expect(page.locator('#boot')).toHaveClass(/la-done/, { timeout: 120_000 });
  // The scenery arrives one model at a time; the whole scene draws in about 130 calls.
  await expect
    .poll(
      async () => {
        const calls = await page.evaluate(() => window.__acre.stats().calls);
        return calls >= 120 ? 130 : calls;
      },
      { timeout: 240_000, intervals: [3000] },
    )
    .toBe(130);
}

test.describe('the farm scene', () => {
  test('loads with its scenery, and each of the ten plots answers a tap', async ({ page }) => {
    await openFullFarm(page);
    await page.screenshot({ path: 'test-results/farm-scene.png', timeout: 120_000 });
    // The tour's card covers the plots in the middle of the screen until it is dealt with.
    await page.evaluate(() => window.__acre.dispatch({ type: 'onboarding.set', step: 'done' }));

    const plots = (await page.evaluate(() => window.__acre.targets())).filter((id) =>
      id.startsWith('plot:'),
    );
    expect(plots).toHaveLength(10);
    await expect(page.locator('[data-hud="coins"]')).toHaveText(/60/);
    await expect(page.locator('[data-hud="gems"]')).toHaveText(/0/);
    await expect(page.locator('[data-hud="silo"]')).toContainText('3/50');
    await expect(page.locator('[data-joystick="move"]')).toBeVisible();
    await expect(page.locator('[data-button="backpack"]')).toBeVisible();
    await expect(page.locator('[data-button="interact"]')).toBeVisible();
    await expect(page.locator('[data-button="settings"]')).toBeVisible();

    await page.locator('[data-button="backpack"]').click();
    await expect(page.locator('.la-panel')).toContainText('Backpack');
    await expect(page.locator('.la-panel')).toContainText('Wheat');
    await page.locator('.la-close').click();
    await expect(page.locator('.la-panel')).toHaveCount(0);

    for (const id of plots) {
      const at = await page.evaluate((target) => window.__acre.screenCenterOf(target), id);
      if (!at) throw new Error(`No screen position for ${id}`);
      await page.mouse.click(at.x, at.y);
      await expect
        .poll(() => page.evaluate(() => window.__acre.highlight()), { timeout: 60_000 })
        .toBe(id);
      // An empty plot also opens the planting panel, which would cover the next tap.
      await expect(page.locator('.la-panel')).toContainText('Plant');
      await page.locator('.la-close').click();
      await expect(page.locator('.la-panel')).toHaveCount(0);
    }
    // The ring stays on the last plot the player tapped, even when something else on
    // the farm changes underneath it.
    const last = plots[plots.length - 1];
    await page.evaluate(() => window.__acre.dispatch({ type: 'xp.add', amount: 1 }));
    await expect
      .poll(() => page.evaluate(() => window.__acre.getState().player.xp), { timeout: 120_000 })
      .toBe(1);
    expect(await page.evaluate(() => window.__acre.highlight())).toBe(last);
    const idle = await page.evaluate(() =>
      window.__acre.getState().plots.every((plot) => plot.producer.phase === 'idle'),
    );
    expect(idle).toBe(true);
    await expectNoErrors(page);
  });
});
