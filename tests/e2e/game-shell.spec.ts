/**
 * The farm scene (M4). Owner: the app shell and the world.
 */
import { expect, test, type Page } from '@playwright/test';
import { expectNoErrors, gotoGame } from './helpers';

async function openFarm(page: Page, query = '?fresh=1'): Promise<void> {
  test.setTimeout(300_000);
  await gotoGame(page, { query });
  await page.waitForSelector('body[data-ready="true"]', { timeout: 180_000 });
  await expect(page.locator('#boot')).toHaveClass(/la-done/, { timeout: 120_000 });
}

test.describe('the farm scene', () => {
  test('loads, shows the farm and answers a tap on each of the ten plots', async ({ page }) => {
    await openFarm(page);
    // Give the scenery a moment to arrive.
    await page.waitForTimeout(6000);
    await page.screenshot({ path: 'test-results/farm-scene.png' });

    const plots = (await page.evaluate(() => window.__acre.targets())).filter((id) =>
      id.startsWith('plot:'),
    );
    expect(plots).toHaveLength(10);
    await expect(page.locator('[data-hud="coins"]')).toHaveText(/60/);
    await expect(page.locator('[data-hud="silo"]')).toContainText('3/50');

    for (const id of plots) {
      const at = await page.evaluate((target) => window.__acre.screenPositionOf(target), id);
      if (!at) throw new Error(`No screen position for ${id}`);
      // Aim a little below the top of the plot so the tap lands on the soil.
      await page.mouse.click(at.x, at.y + 24);
      expect(await page.evaluate(() => window.__acre.highlight())).toBe(id);
    }
    const idle = await page.evaluate(() =>
      window.__acre.getState().plots.every((plot) => plot.producer.phase === 'idle'),
    );
    expect(idle).toBe(true);
    await expectNoErrors(page);
  });
});
