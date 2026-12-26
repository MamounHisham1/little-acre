/**
 * Owner: foundation slice (CONTRACTS.md section 12).
 * M1 scope: the loading overlay dismisses, __TREE_READY__ goes true, every one of
 * the 84 species selects without errors, shadows refresh after a species switch,
 * and one screenshot per category is written to test-results/.
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors, gotoViewer } from './helpers';

// One representative species per viewer dock category.
const CATEGORY_SHOTS: Array<[string, string]> = [
  ['fruit', 'apple'],
  ['veggie', 'tomato'],
  ['animal', 'cow'],
  ['character', 'farmer'],
  ['place', 'barn'],
  ['element', 'tractor'],
  ['decor', 'sunflower_patch'],
];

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
    character: Object.keys(window.CHARACTER_SPECIES ?? {}).length,
    place: Object.keys(window.PLACE_SPECIES).length,
    element: Object.keys(window.ELEMENT_SPECIES).length,
    decor: Object.keys(window.DECOR_SPECIES).length,
  }));
  // The apple tree is built inline from the six textures instead of registered in FRUIT_SPECIES.
  expect(registrySizes).toEqual({
    fruit: 26,
    veggie: 29,
    animal: 30,
    character: 10,
    place: 35,
    element: 35,
    decor: 34,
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

  await expectNoErrors(page);
});

test('the loading overlay dismisses and the app reports ready (M1 fix)', async ({ page }) => {
  test.setTimeout(60000);
  await gotoViewer(page, '?quality=high');

  // The fix removed the stray updateEnvMap(lp ...) calls, so the boot flow reaches
  // the overlay dismissal instead of throwing into the error banner.
  await expect(page.locator('#loading-overlay')).toHaveClass(/done/, { timeout: 30000 });
  await expect(page.locator('#error-banner')).toBeHidden();
  await page.waitForFunction(() => window.__TREE_READY__ === true, undefined, { timeout: 30000 });
  const readyValue = await page.evaluate(() => window.__TREE_READY__);
  expect(readyValue).toBe(true);

  await expectNoErrors(page);
});

test('shadows refresh after a species switch (M1 fix)', async ({ page }) => {
  test.setTimeout(120000);
  await gotoViewer(page, '?quality=high');
  await page.waitForFunction(
    () => window.__TREE_READY__ === true && Boolean(window.__TREE_APP__),
    undefined,
    { timeout: 30000 },
  );

  // Spy on shadowMap.needsUpdate: selectSpecies must set it back to true so the
  // next frame re-renders shadows with renderer.shadowMap.autoUpdate === false.
  await page.evaluate(() => {
    const app = window.__TREE_APP__!;
    const renderer = app.renderer!;
    app.shadowRefreshes = 0;
    const shadowMap = renderer.shadowMap as unknown as Record<string, unknown> & {
      needsUpdate: boolean;
    };
    let value = shadowMap.needsUpdate;
    Object.defineProperty(shadowMap, 'needsUpdate', {
      configurable: true,
      get() {
        return value;
      },
      set(next: boolean) {
        if (next === true)
          (app as Record<string, unknown>).shadowRefreshes =
            ((app.shadowRefreshes as number) ?? 0) + 1;
        value = next;
      },
    });
  });

  await page.evaluate(() => window.__TREE_APP__!.selectSpecies('cow'));
  await expect
    .poll(() => page.evaluate(() => window.__TREE_APP__!.shadowRefreshes ?? 0), { timeout: 20000 })
    .toBeGreaterThan(0);
});

test('all viewer species select one by one without errors and screenshots land per category', async ({
  page,
}) => {
  test.setTimeout(900000);
  await gotoViewer(page, '?quality=high');
  await page.waitForFunction(
    () => window.__TREE_READY__ === true && Boolean(window.__TREE_APP__),
    undefined,
    { timeout: 30000 },
  );

  const speciesIds = await page.evaluate(() => window.__TREE_APP__!.speciesOrder.map((s) => s.id));
  expect(speciesIds).toHaveLength(109);

  for (const id of speciesIds) {
    await page.evaluate((speciesId) => window.__TREE_APP__!.selectSpecies(speciesId), id);
  }

  // Every selection must have landed: the dock shows the last species as active
  // and no page or console error happened along the way.
  const lastId = speciesIds[speciesIds.length - 1]!;
  await expect(page.locator(`.sp-btn[data-species="${lastId}"]`)).toHaveClass(/active/, {
    timeout: 20000,
  });
  await expectNoErrors(page);

  for (const [category, speciesId] of CATEGORY_SHOTS) {
    await page.evaluate((sid) => window.__TREE_APP__!.selectSpecies(sid), speciesId);
    await expect(page.locator(`.sp-btn[data-species="${speciesId}"]`)).toHaveClass(/active/, {
      timeout: 30000,
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/category-${category}.png` });
  }
});
