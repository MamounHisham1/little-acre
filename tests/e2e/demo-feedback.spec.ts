/**
 * The demo's feedback and usage events (M11). The API calls are intercepted.
 */
import { expect, test, type Request } from '@playwright/test';
import { expectNoErrors } from './helpers';
import { GROW_TIMEOUT, openFarm, readState, reopenSaved, skipTour } from './game-helpers';

const ok = { status: 200, contentType: 'application/json', body: '{"ok":true}' };
const posted = (request: Request, path: string): request is Request =>
  request.method() === 'POST' && request.url().includes(path);

test.describe('the demo', () => {
  test('reports that it was opened, then asks fun or boring and sends the answer', async ({
    page,
  }) => {
    await page.route('**/api/feedback', (route) => route.fulfill(ok));
    await page.route('**/api/events', (route) => route.fulfill(ok));
    const opened = page.waitForRequest(
      (request) => posted(request, '/api/events') && request.postDataJSON()?.name === 'demo_opened',
      { timeout: GROW_TIMEOUT },
    );
    const answered = page.waitForRequest((request) => posted(request, '/api/feedback'), {
      timeout: GROW_TIMEOUT,
    });

    await openFarm(page, '?demo=1&fresh=1&lite=1');
    await opened;
    await page.locator('[data-feedback="fun"]').click();
    await page.locator('.la-feedback textarea').fill('Smells like hay');
    await page.locator('.la-feedback').getByRole('button', { name: 'Send' }).click();

    await expect(page.locator('[data-feedback="sent"]')).toContainText('Thanks for playing');
    expect((await answered).postDataJSON()).toEqual({
      vote: 'fun',
      comment: 'Smells like hay',
      sessionId: expect.any(String),
    });
    await expectNoErrors(page);
  });

  test('an unreachable API never gets in the way of playing', async ({ page }) => {
    await page.route('**/api/**', (route) => route.abort());
    await openFarm(page, '?demo=1&fresh=1&lite=1');
    await page.locator('[data-feedback="boring"]').click();
    await page.locator('.la-feedback').getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('[data-feedback="sent"]')).toContainText('Thanks for playing');
    // `expectNoErrors` is not used here on purpose: the aborted request logs a console error.
  });

  test('keeps a save of its own, apart from the ordinary farm', async ({ page }) => {
    await openFarm(page, '?demo=1&fresh=1&lite=1');
    await skipTour(page);
    await page.waitForTimeout(2500);
    await reopenSaved(page, '?demo=1&lite=1');
    expect((await readState(page)).onboarding.step).toBe('done');

    await openFarm(page, '?lite=1');
    expect((await readState(page)).onboarding.step).toBe('welcome');
  });

  test('the ordinary game sends nothing', async ({ page }) => {
    const calls: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/')) calls.push(request.url());
    });
    await openFarm(page);
    await expect(page.locator('.la-feedback')).toHaveCount(0);
    expect(calls).toEqual([]);
  });
});
