/**
 * Decorations (M13).
 */
import { expect, test, type Page } from '@playwright/test';
import type { GameState } from '../../src/game/types';
import { expectNoErrors } from './helpers';
import {
  loadWith,
  openMenuEntry,
  pickState,
  press,
  readState,
  reopenSaved,
  tapGround,
  tapTarget,
  waitState,
} from './game-helpers';

/** A save with the tour finished and the garden unlocked. */
function gardener(state: GameState): GameState {
  return {
    ...state,
    onboarding: { step: 'done' },
    player: { ...state.player, level: 4, coins: 2000 },
  };
}

// `pickState` sends the function to the page, so it cannot close over `gazebo` here.
const rotationOf = (page: Page, id: string): Promise<number | undefined> =>
  page.evaluate(
    (id) => window.__acre.getState().decorations.find((d) => d.id === id)?.rotation,
    id,
  );

const xOf = (page: Page, id: string): Promise<number | undefined> =>
  page.evaluate(
    (id) => window.__acre.getState().decorations.find((d) => d.id === id)?.position.x,
    id,
  );

test.describe('decorations', () => {
  test('buy, place, turn, move and put away a gazebo and a fountain', async ({ page }) => {
    await loadWith(page, gardener);
    await openMenuEntry(page, 'Shop');
    await page.locator('.la-tab', { hasText: 'Garden' }).click();

    const placed: Array<{ x: number; z: number }> = [];
    for (const [item, x, y] of [
      ['white_gazebo', 240, 300],
      ['fountain', 450, 320],
    ] as const) {
      // Placing a decoration closes the shop, so open it again for the next one.
      if ((await page.locator('.la-panel').count()) === 0) {
        await openMenuEntry(page, 'Shop');
        await page.locator('.la-tab', { hasText: 'Garden' }).click();
      }
      const row = page.locator(`.la-row[data-item="${item}"]`);
      await row.getByRole('button', { name: /^Buy/ }).click();
      await row.getByRole('button', { name: 'Place' }).click();
      await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
      await tapGround(page, x, y);
      await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
    }
    await waitState(page, (s) => s.decorations.length === 2);
    const first = await pickState(page, (s) => s.decorations);
    expect(first.map((decoration) => decoration.decorId).sort()).toEqual([
      'fountain',
      'white_gazebo',
    ]);
    for (const decoration of first) placed.push(decoration.position);
    // Ground taps snap to the half-metre grid.
    for (const position of placed) {
      expect(Number.isInteger(position.x * 2) && Number.isInteger(position.z * 2)).toBe(true);
    }

    // Turn it.
    const gazebo = first.find((decoration) => decoration.decorId === 'white_gazebo');
    if (!gazebo) throw new Error('The gazebo was not placed');
    await tapTarget(page, `decoration:${gazebo.id}`);
    await expect(page.locator('.la-panel')).toContainText('Gazebo');
    await press(page, 'Turn a little');
    await expect.poll(() => rotationOf(page, gazebo.id)).toBeCloseTo(Math.PI / 4, 5);

    // Move it.
    await press(page, 'Move');
    await tapGround(page, 150, 300);
    await expect.poll(() => xOf(page, gazebo.id)).toBeLessThan(placed[0].x);

    // Put the fountain away; it goes back into storage.
    const fountain = first.find((decoration) => decoration.decorId === 'fountain');
    if (!fountain) throw new Error('The fountain was not placed');
    await tapTarget(page, `decoration:${fountain.id}`);
    await press(page, 'Put away');
    await waitState(page, (s) => s.decorations.length === 1);
    expect((await readState(page)).owned.fountain).toBe(1);
    await expectNoErrors(page);
  });

  test('decorations survive a reload', async ({ page }) => {
    await loadWith(page, (state) => ({
      ...gardener(state),
      owned: { ...state.owned, white_gazebo: 1 },
    }));
    await openMenuEntry(page, 'Shop');
    await page.locator('.la-tab', { hasText: 'Garden' }).click();
    const row = page.locator('.la-row[data-item="white_gazebo"]');
    await row.getByRole('button', { name: 'Place' }).click();
    await tapGround(page, 240, 300);
    await waitState(page, (s) => s.decorations.length === 1);
    const before = await pickState(page, (s) => s.decorations);

    await page.waitForTimeout(2500);
    await reopenSaved(page);
    await waitState(page, (s) => s.decorations.length === 1);
    expect(await pickState(page, (s) => s.decorations)).toEqual(before);
    await tapTarget(page, `decoration:${before[0].id}`);
    await expect(page.locator('.la-panel')).toContainText('Gazebo');
  });

  test('nothing can be placed before it is bought', async ({ page }) => {
    await loadWith(page, gardener);
    await openMenuEntry(page, 'Shop');
    await page.locator('.la-tab', { hasText: 'Garden' }).click();
    await expect(
      page.locator('.la-row[data-item="white_gazebo"]').getByRole('button', { name: 'Place' }),
    ).toHaveCount(0);
  });
});
