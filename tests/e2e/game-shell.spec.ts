/**
 * The farm scene (M4): the one test that loads the full scenery, since the scenery is
 * what it checks. Every other game test loads the farm without it, to stay quick.
 */
import { expect, test, type Page } from '@playwright/test';
import { expectNoErrors, gotoGame } from './helpers';

async function openFullFarm(page: Page): Promise<void> {
  test.setTimeout(600_000);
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

    const plots = (await page.evaluate(() => window.__acre.targets())).filter((id) =>
      id.startsWith('plot:'),
    );
    expect(plots).toHaveLength(10);
    await expect(page.locator('[data-hud="coins"]')).toHaveText(/60/);
    await expect(page.locator('[data-hud="silo"]')).toContainText('3/50');

    for (const id of plots) {
      const at = await page.evaluate((target) => window.__acre.screenCenterOf(target), id);
      if (!at) throw new Error(`No screen position for ${id}`);
      await page.mouse.click(at.x, at.y);
      await expect
        .poll(() => page.evaluate(() => window.__acre.highlight()), { timeout: 60_000 })
        .toBe(id);
    }
    const idle = await page.evaluate(() =>
      window.__acre.getState().plots.every((plot) => plot.producer.phase === 'idle'),
    );
    expect(idle).toBe(true);
    await expectNoErrors(page);
  });
});
