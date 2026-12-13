/**
 * Shared end-to-end helpers (CONTRACTS.md section 12). Owner: foundation slice.
 */
import { expect, type Page } from '@playwright/test';

export const VIEWER_URL = 'http://localhost:4173/';
export const GAME_URL = 'http://localhost:4173/play.html';

export interface CollectedErrors {
  pageErrors: Error[];
  consoleErrors: string[];
}

const errorLog = new WeakMap<Page, CollectedErrors>();

/** Attaches pageerror/console.error collectors exactly once per page. */
function trackErrors(page: Page): CollectedErrors {
  const existing = errorLog.get(page);
  if (existing) return existing;
  const log: CollectedErrors = { pageErrors: [], consoleErrors: [] };
  page.on('pageerror', (err) => log.pageErrors.push(err));
  page.on('console', (msg) => {
    if (msg.type() === 'error') log.consoleErrors.push(msg.text());
  });
  errorLog.set(page, log);
  return log;
}

export async function gotoViewer(page: Page, query = ''): Promise<Page> {
  trackErrors(page);
  await page.goto(`${VIEWER_URL}${query}`);
  return page;
}

export async function gotoGame(page: Page, opts: { query?: string } = {}): Promise<Page> {
  trackErrors(page);
  await page.goto(`${GAME_URL}${opts.query ?? ''}`);
  return page;
}

/**
 * Fails the test on any uncaught page error or console.error call. Until the
 * known M0 loading-screen bug is fixed, pass allowConsoleSnippets to tolerate
 * exactly that defect's noise.
 */
export async function expectNoErrors(
  page: Page,
  opts: { allowConsoleSnippets?: string[] } = {},
): Promise<void> {
  const log = errorLog.get(page) ?? trackErrors(page);
  const allowed = opts.allowConsoleSnippets ?? [];
  const unexpectedConsole = log.consoleErrors.filter(
    (text) => !allowed.some((snippet) => text.includes(snippet)),
  );
  expect(log.pageErrors, 'uncaught page errors').toEqual([]);
  expect(unexpectedConsole, 'unexpected console.error calls').toEqual([]);
}

/** Advances Playwright's virtual clock by ms (the game tests install the clock). */
export async function fastForward(page: Page, ms: number): Promise<void> {
  await page.clock.runFor(ms);
}

/** Reads window.__acre.getState(); null while the game page does not exist yet. */
export async function state(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(() => {
    const acre = window.__acre;
    if (acre && typeof acre.getState === 'function') {
      return acre.getState() as unknown as Record<string, unknown>;
    }
    return null;
  });
}
