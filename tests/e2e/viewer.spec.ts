/**
 * Owner: foundation slice (CONTRACTS.md section 12).
 * M0 scope: the viewer page loads and renders a frame with ?quality=high.
 * The strict no-error assertions and the full 84-species sweep arrive with the
 * milestone M1 commit, because the known loading-screen bug (the stray
 * `updateEnvMap(lp ...)` references) still exists at M0: it throws inside the
 * boot flow, is caught, and surfaces as one console.error plus the error banner.
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors, gotoViewer } from './helpers';

// The bug references unbound `lp`/`btn`; its caught error mentions one of them.
const KNOWN_M0_BUG_SNIPPETS = ['lp is not defined', 'btn is not defined'];

test('viewer loads with ?quality=high and renders a frame', async ({ page }) => {
  await gotoViewer(page, '?quality=high');

  // The classic model library is present before any module code runs.
  await expect
    .poll(() => page.evaluate(() => Boolean(window.THREE && window.HP)), { timeout: 15000 })
    .toBe(true);

  const registrySizes = await page.evaluate(() => ({
    fruit: Object.keys(window.FRUIT_SPECIES).length,
    veggie: Object.keys(window.VEGGIE_SPECIES).length,
    animal: Object.keys(window.ANIMAL_SPECIES).length,
    place: Object.keys(window.PLACE_SPECIES).length,
    element: Object.keys(window.ELEMENT_SPECIES).length,
    decor: Object.keys(window.DECOR_SPECIES).length,
  }));
  // The apple tree is the 84th species but is deliberately not in a registry
  // (CONTRACTS.md section 5): the viewer builds it from the six textures.
  expect(registrySizes).toEqual({
    fruit: 11,
    veggie: 12,
    animal: 15,
    place: 15,
    element: 15,
    decor: 15,
  });

  // The engine picked up the quality URL parameter.
  const tier = await page.evaluate(() => window.HP.CONFIG.tier);
  expect(tier).toBe('high');

  // The app started and is producing real frames on the canvas.
  await page.waitForFunction(() => Boolean(window.__TREE_APP__), undefined, { timeout: 20000 });
  const frameInfo = () =>
    page.evaluate(() => {
      const app = window.__TREE_APP__;
      const renderer = app?.renderer;
      if (!renderer) return null;
      return { frame: renderer.info.render.frame, calls: renderer.info.render.calls };
    });
  await expect.poll(frameInfo, { timeout: 20000 }).not.toBeNull();
  const first = (await frameInfo())!;
  expect(first.calls, 'geometry drawn to the canvas').toBeGreaterThan(0);
  await page.waitForTimeout(400);
  const second = (await frameInfo())!;
  expect(second.frame, 'the render loop keeps producing frames').toBeGreaterThan(first.frame);

  // M0: only the known bug's console noise is tolerated; nothing else may error.
  await expectNoErrors(page, { allowConsoleSnippets: KNOWN_M0_BUG_SNIPPETS });
});
