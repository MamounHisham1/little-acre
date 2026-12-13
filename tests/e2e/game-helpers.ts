/**
 * Helpers for the game's end-to-end specs. The scene renders without a GPU here, so a
 * frame can take seconds: every wait is a poll on the game's state, never a fixed sleep.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Action, GameState } from '../../src/game/types';
import { createInitialState } from '../../src/game/state';
import { gotoGame } from './helpers';

/** One test may load the farm twice and wait for several crops. */
export const GAME_TIMEOUT = 900_000;
/** Longest wait for one crop or batch under the test balance: 30 game minutes, so 30 seconds. */
export const GROW_TIMEOUT = 90_000;

export async function waitUntilLoaded(page: Page): Promise<void> {
  await page.waitForSelector('body[data-ready="true"]', { timeout: 240_000 });
  await expect(page.locator('#boot')).toHaveClass(/la-done/, { timeout: 120_000 });
}

/** Opens a fresh farm with light scenery and the short test timers. */
export async function openFarm(page: Page, query = '?fresh=1&lite=1'): Promise<void> {
  test.setTimeout(GAME_TIMEOUT);
  page.setDefaultTimeout(240_000);
  await gotoGame(page, { query });
  await waitUntilLoaded(page);
}

/**
 * Loads the farm from a save built by `mutate`. For states a test cannot reach by
 * playing in reasonable time, such as a high level or a full barn.
 *
 * The save is written before the page's own scripts run. Writing it from a live page
 * does not work: the game saves on its way out and would overwrite it.
 */
export async function loadWith(
  page: Page,
  mutate: (state: GameState) => GameState,
  query = '?lite=1',
): Promise<void> {
  const save = mutate(createInitialState(Date.now()));
  await page.addInitScript((seed) => {
    // Only on the first load of this tab, so later reloads see what the test did.
    if (sessionStorage.getItem('acre-seeded')) return;
    sessionStorage.setItem('acre-seeded', '1');
    localStorage.setItem('little-acre.save.v1', JSON.stringify(seed));
  }, save);
  await openFarm(page, query);
}

/**
 * Opens the farm again on what was saved. Not `page.reload()`: the test's address still
 * carries `fresh=1`, and reloading it would wipe the very save the test is checking.
 */
export async function reopenSaved(page: Page, query = '?lite=1'): Promise<void> {
  await gotoGame(page, { query });
  await waitUntilLoaded(page);
}

/** Ends the opening tour, so the shop and the order board are available at once. */
export function skipTour(page: Page): Promise<unknown> {
  return act(page, { type: 'onboarding.set', step: 'done' });
}

export const readState = (page: Page): Promise<GameState> =>
  page.evaluate(() => window.__acre.getState());

export const act = (page: Page, action: Action): Promise<unknown> =>
  page.evaluate((move) => window.__acre.dispatch(move), action);

/** A piece of the state, read now. `pick` must not close over anything on this side. */
export const pickState = <T>(page: Page, pick: (state: GameState) => T): Promise<T> =>
  page.evaluate(`(pick => pick(window.__acre.getState()))(${pick.toString()})`) as Promise<T>;

/** Waits until the predicate holds. */
export async function waitState(
  page: Page,
  predicate: (state: GameState) => boolean,
): Promise<void> {
  await expect.poll(() => pickState(page, predicate), { timeout: GROW_TIMEOUT }).toBe(true);
}

/** Taps the middle of a plot's soil. */
export async function tapPlot(page: Page, plotNumber: number): Promise<void> {
  await tapTarget(page, `plot:plot-${plotNumber}`);
}

/** Taps the middle of any tap target: a plot, a building or a decoration. */
export async function tapTarget(page: Page, targetId: string): Promise<void> {
  await expect
    .poll(() => page.evaluate((id) => window.__acre.screenCenterOf(id) !== null, targetId), {
      timeout: GROW_TIMEOUT,
    })
    .toBe(true);
  const at = await page.evaluate((id) => window.__acre.screenCenterOf(id), targetId);
  if (!at) throw new Error(`${targetId} has no position on screen`);
  await page.mouse.click(at.x, at.y);
}

export async function tapGround(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
}

/** Presses a button by its label. Teaching buttons bounce, so the press does not wait for stillness. */
export function press(page: Page, name: string | RegExp): Promise<void> {
  return page.getByRole('button', { name }).first().click({ force: true });
}

/** Opens the Settings menu sheet and taps one of its entries (Orders, Shop, Postcard, ...). */
export async function openMenuEntry(page: Page, label: string): Promise<void> {
  await page.locator('[data-button="settings"]').click({ force: true });
  await page
    .locator('.la-panel')
    .getByRole('button', { name: label })
    .first()
    .click({ force: true });
}

/** Waits until the floating tag above a target shows the given text. */
export function expectLabel(page: Page, targetId: string, text: string | RegExp): Promise<void> {
  return expect(page.locator(`[data-label="${targetId}"]`)).toHaveText(text, {
    timeout: GROW_TIMEOUT,
  });
}
