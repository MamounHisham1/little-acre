/**
 * The order board (M6), the coin shop (M8) and level-ups (M9).
 */
import { expect, test } from '@playwright/test';
import type { GameState } from '../../src/game/types';
import { expectNoErrors } from './helpers';
import {
  GROW_TIMEOUT,
  act,
  loadWith,
  openFarm,
  openMenuEntry,
  pickState,
  press,
  readState,
  skipTour,
} from './game-helpers';

const ALL_CROPS = ['wheat', 'tomato', 'carrot', 'corn', 'radish'] as const;

test.describe('orders', () => {
  test('three orders at a time; delivering pays out and is replaced at once', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    // Eight of each fills any order and still fits in the silo's fifty units.
    for (const crop of ALL_CROPS)
      await act(page, { type: 'item.grant', itemId: crop, quantity: 8 });

    await openMenuEntry(page, 'Orders');
    await expect(page.locator('.la-row[data-order]')).toHaveCount(3);
    const before = await readState(page);
    const first = before.orders.active[0];

    await page
      .locator(`.la-row[data-order="${first.id}"]`)
      .getByRole('button', { name: 'Deliver' })
      .click();

    await waitCoins(page, before.player.coins + first.reward.coins);
    const after = await readState(page);
    expect(after.orders.completed).toBe(1);
    expect(after.orders.active).toHaveLength(3);
    expect(after.orders.active.map((order) => order.id)).not.toContain(first.id);
    expect(after.player.xp).toBeGreaterThanOrEqual(first.reward.xp);
    await expect(page.locator('.la-toast--success')).toContainText('Delivered!');
    await expectNoErrors(page);
  });

  test('an order that cannot be filled yet is greyed out, and one can be declined', async ({
    page,
  }) => {
    await openFarm(page);
    await skipTour(page);
    await openMenuEntry(page, 'Orders');
    const before = await readState(page);
    const first = before.orders.active[0];
    // Only three wheat on a fresh farm, so most orders cannot be filled.
    await expect(
      page.locator(`.la-row[data-order="${first.id}"]`).getByRole('button', { name: 'Deliver' }),
    ).toBeDisabled();

    await page
      .locator(`.la-row[data-order="${first.id}"]`)
      .getByRole('button', { name: 'Decline' })
      .click();
    await expect
      .poll(
        async () => (await readState(page)).orders.active.some((order) => order.id === first.id),
        { timeout: GROW_TIMEOUT },
      )
      .toBe(false);
    expect((await readState(page)).orders.active).toHaveLength(3);
    await expectNoErrors(page);
  });
});

async function waitCoins(page: import('@playwright/test').Page, coins: number): Promise<void> {
  await expect
    .poll(async () => (await readState(page)).player.coins, { timeout: GROW_TIMEOUT })
    .toBe(coins);
}

test.describe('the shop', () => {
  test('sells seeds by the unit and refuses what is locked or too dear', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    const coins = (await readState(page)).player.coins;
    await openMenuEntry(page, 'Shop');

    const carrot = page.locator('.la-row[data-item="seed-carrot"]');
    await carrot.getByRole('button', { name: /^1 · / }).click();
    await waitCoins(page, coins - 6);
    expect((await readState(page)).inventory.carrot).toBe(1);
    await carrot.getByRole('button', { name: /^5 · / }).click();
    await waitCoins(page, coins - 6 - 30);
    expect((await readState(page)).inventory.carrot).toBe(6);

    // A fresh farm has too few coins for a storage upgrade, and too low a level for animals.
    await page.locator('.la-tab', { hasText: 'Storage' }).click();
    await expect(page.locator('.la-row[data-item="upgrade-silo"] button')).toBeDisabled();
    await page.locator('.la-tab', { hasText: 'Animals' }).click();
    await expect(page.locator('.la-row[data-item="coop"]')).toContainText('Unlocks at level 2');
    await expect(page.locator('.la-row[data-item="coop"] button')).toHaveCount(0);
    await expectNoErrors(page);
  });

  test('a storage upgrade adds space, and the next one costs more', async ({ page }) => {
    await loadWith(page, (state) => rich(state, 2, 1000));
    const before = await readState(page);
    expect(before.storage.siloCapacity).toBe(50);
    await openMenuEntry(page, 'Shop');
    await page.locator('.la-tab', { hasText: 'Storage' }).click();
    await page.locator('.la-row[data-item="upgrade-silo"] button').click();
    await expect.poll(async () => (await readState(page)).storage.siloCapacity).toBe(100);
    expect((await readState(page)).player.coins).toBe(800);
    await expect(page.locator('.la-row[data-item="upgrade-silo"] button')).toHaveText('Buy · 350');
    await page.locator('.la-row[data-item="upgrade-barn"] button').click();
    await expect.poll(async () => (await readState(page)).storage.barnCapacity).toBe(100);
  });

  test('coins never go below zero', async ({ page }) => {
    await loadWith(page, (state) => ({
      ...state,
      onboarding: { step: 'done' },
      player: { ...state.player, coins: 4 },
    }));
    await openMenuEntry(page, 'Shop');
    await expect(page.locator('.la-row[data-item="seed-wheat"] button').first()).toBeEnabled();
    // Six coins short: the button gives way, and so does the rule underneath it.
    await expect(page.locator('.la-row[data-item="seed-carrot"] button').first()).toBeDisabled();
    const attempt = await page.evaluate(() =>
      window.__acre.dispatch({ type: 'shop.buy', itemId: 'seed-carrot', quantity: 1 }),
    );
    expect(attempt.ok).toBe(false);
    expect((await readState(page)).player.coins).toBe(4);
  });
});

test.describe('levels', () => {
  test('a level-up lists the unlocks and shows a silhouette of what comes next', async ({
    page,
  }) => {
    await openFarm(page);
    await skipTour(page);
    await act(page, { type: 'xp.add', amount: 20 });

    const modal = page.locator('.la-modal');
    await expect(modal).toContainText('The farm grows');
    await expect(modal).toContainText('A second chicken coop');
    await expect(modal).toContainText('Coming up: Cow');
    await expect(modal.locator('.la-teaser img')).toHaveAttribute('src', /^data:image\/png/);

    await press(page, 'Keep farming');
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.la-level')).toHaveText('Lv 2');
    await expectNoErrors(page);
  });

  test('reaching level 8 stops there', async ({ page }) => {
    await openFarm(page);
    await skipTour(page);
    await act(page, { type: 'xp.add', amount: 1600 });
    await expect(page.locator('.la-modal')).toContainText('Level 8');
    await expect(page.locator('.la-modal')).toContainText('Coming up: Orchard');
    expect(await pickState(page, (s) => s.player.level)).toBe(8);
    await press(page, 'Keep farming');
  });
});

/** A save with the tour finished, the given level and pockets full of coins. */
function rich(state: GameState, level: number, coins: number): GameState {
  return {
    ...state,
    onboarding: { step: 'done' },
    player: { ...state.player, level, coins, xp: 0 },
  };
}
