/**
 * The chicken coop (M7), the pasture and storage (M12).
 */
import { expect, test, type Page } from '@playwright/test';
import type { GameState } from '../../src/game/types';
import { expectNoErrors } from './helpers';
import {
  GROW_TIMEOUT,
  act,
  expectLabel,
  loadWith,
  openFarm,
  readState,
  skipTour,
  tapTarget,
  waitState,
} from './game-helpers';

const COOP_HOME = { x: 8.5, z: -5.5 };

test.describe('the chicken coop', () => {
  test('feed, wait and collect, twice', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    await giveBuilding(page, 'coop', COOP_HOME);
    await act(page, { type: 'item.grant', itemId: 'corn', quantity: 6 });

    for (const expected of [2, 4]) {
      await tapTarget(page, 'producer:coop-1');
      const panel = page.locator('.la-panel');
      await expect(panel).toContainText('Feed the chicken coop');
      await panel.getByRole('button', { name: 'Feed' }).click();
      await waitState(page, (s) => s.producers[0]?.producer.phase === 'working');
      await expectLabel(page, 'producer:coop-1', 'Collect');
      await tapTarget(page, 'producer:coop-1');
      await expect
        .poll(async () => (await readState(page)).inventory.egg, { timeout: GROW_TIMEOUT })
        .toBe(expected);
    }
    expect((await readState(page)).inventory.corn).toBe(2);
    await expectNoErrors(page);
  });

  test('the coop cannot be fed without corn, and says what it needs', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    await giveBuilding(page, 'coop', COOP_HOME);
    await tapTarget(page, 'producer:coop-1');
    const panel = page.locator('.la-panel');
    await expect(panel).toContainText('Corn');
    await expect(panel).toContainText('0/2 in the silo');
    await expect(panel.getByRole('button', { name: 'Feed' })).toBeDisabled();
    await expect(page.locator('[data-label="producer:coop-1"]')).toHaveCount(0);
  });
});

test.describe('the pasture', () => {
  test('turns wheat into milk', async ({ page }) => {
    await loadWith(page, (state) => finished(state, 5, 5000));
    await pressShopAnimals(page);
    await page.locator('.la-row[data-item="pasture"]').getByRole('button', { name: /Buy/ }).click();
    await page
      .locator('.la-row[data-item="pasture"]')
      .getByRole('button', { name: 'Place' })
      .click();

    await waitState(page, (s) => s.producers.some((producer) => producer.kind === 'pasture'));
    await act(page, { type: 'item.grant', itemId: 'wheat', quantity: 10 });
    await tapTarget(page, 'producer:pasture-1');
    await page.locator('.la-panel').getByRole('button', { name: 'Feed' }).click();
    await expectLabel(page, 'producer:pasture-1', 'Collect');
    await tapTarget(page, 'producer:pasture-1');
    await expect
      .poll(async () => (await readState(page)).inventory.milk, { timeout: GROW_TIMEOUT })
      .toBe(1);
    expect((await readState(page)).inventory.wheat).toBe(10);
    await expectNoErrors(page);
  });
});

test.describe('storage', () => {
  test('a full barn keeps the batch and says so', async ({ page }) => {
    await loadWith(page, (state) => ({
      ...finished(state, 2, 5000),
      storage: { ...state.storage, barnCapacity: 1 },
    }));
    await giveBuilding(page, 'coop', COOP_HOME);
    await act(page, { type: 'item.grant', itemId: 'corn', quantity: 2 });
    await tapTarget(page, 'producer:coop-1');
    await page.locator('.la-panel').getByRole('button', { name: 'Feed' }).click();
    await expectLabel(page, 'producer:coop-1', 'Collect');
    await tapTarget(page, 'producer:coop-1');

    await expect(page.locator('.la-toast--error')).toContainText('barn is full');
    const state = await readState(page);
    expect(state.producers[0].producer.phase).toBe('ready');
    expect(state.inventory.egg ?? 0).toBe(0);
  });

  test('the barn chip turns red and says Full', async ({ page }) => {
    await loadWith(page, (state) => ({
      ...finished(state, 2, 5000),
      inventory: { ...state.inventory, egg: 3 },
      storage: { ...state.storage, barnCapacity: 3 },
    }));
    const barn = page.locator('[data-hud="barn"]');
    await expect(barn).toHaveClass(/la-store--full/);
    await expect(barn).toContainText('Full');
    await expect(page.locator('[data-hud="silo"]')).not.toHaveClass(/la-store--full/);
  });
});

/** A save with the tour finished, the given level and coins to spend. */
function finished(state: GameState, level: number, coins: number): GameState {
  return {
    ...state,
    onboarding: { step: 'done' },
    player: { ...state.player, level, coins },
  };
}

/** Hands over a building and waits until it stands on the farm. */
async function giveBuilding(
  page: Page,
  kind: 'coop' | 'pasture' | 'windmill',
  home: { x: number; z: number },
): Promise<void> {
  await act(page, { type: 'item.grant', itemId: kind });
  await act(page, { type: 'shop.place', itemId: kind, position: home });
  await expect
    .poll(() => page.evaluate((id) => window.__acre.targets().includes(id), `producer:${kind}-1`), {
      timeout: GROW_TIMEOUT,
    })
    .toBe(true);
}

async function pressShopAnimals(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Shop' }).first().click({ force: true });
  await page.locator('.la-tab', { hasText: 'Animals' }).click();
}
