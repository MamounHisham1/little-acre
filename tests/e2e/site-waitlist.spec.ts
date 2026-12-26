/**
 * The landing page and the stats page (M2), against a real waitlist service.
 */
import { expect, test, type Page } from '@playwright/test';

const SITE = 'http://localhost:4174/';
const API = 'http://localhost:8787';
const ADMIN = { Authorization: 'Bearer test-token' };

test.use({ viewport: { width: 1280, height: 800 } });

async function watch(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  return problems;
}

interface Numbers {
  signups: { strangers: number; bySource: Record<string, number> };
}

const stats = async (): Promise<Numbers> =>
  (await (await fetch(`${API}/api/stats`, { headers: ADMIN })).json()) as Numbers;

test.describe('the landing page', () => {
  test('states the pitch, shows real pictures and says where the project stands', async ({
    page,
  }) => {
    const problems = await watch(page);
    await page.goto(SITE);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your little acre');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    // Every picture is a real file that finished loading.
    const pictures = page.locator('img');
    for (let index = 0; index < (await pictures.count()); index++) {
      const picture = pictures.nth(index);
      await picture.scrollIntoViewIfNeeded();
      await expect
        .poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
    }
    await expect(page.locator('.ledger__row')).toHaveCount(6);
    await expect(page.getByRole('heading', { name: 'What it isn’t yet' })).toBeVisible();
    await expect(page.locator('h1')).toHaveText(/in your pocket/);
    expect(problems).toEqual([]);
  });

  test('takes a signup, tells the truth about a duplicate, and records where it came from', async ({
    page,
  }) => {
    await page.goto(`${SITE}?utm_source=reddit`);
    const top = page.locator('[data-waitlist="top"]');
    const address = `player-${Date.now()}@example.com`;

    await top.getByLabel('Email address').fill('nope');
    await top.getByRole('button', { name: /Save me a plot/ }).click();
    await expect(top.getByRole('alert')).toHaveText(/Enter an address/);
    await expect(top.getByLabel('Email address')).toHaveAttribute('aria-invalid', 'true');

    await top.getByLabel('Email address').fill(address.toUpperCase());
    await top.getByRole('button', { name: /Save me a plot/ }).click();
    await expect(top.getByRole('status')).toHaveText(/on the list/);
    await expect(top.getByRole('button', { name: /On the list/ })).toBeDisabled();

    const bottom = page.locator('[data-waitlist="bottom"]');
    await bottom.getByLabel('Email address').fill(address);
    await bottom.getByRole('button', { name: /Save me a plot/ }).click();
    await expect(bottom.getByRole('status')).toHaveText(/already on the list/);

    const numbers = await stats();
    expect(numbers.signups.strangers).toBeGreaterThanOrEqual(1);
    expect(numbers.signups.bySource.reddit).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(numbers)).not.toContain(address);
  });

  test('says so, and still helps, when the waitlist cannot be reached', async ({ page }) => {
    await page.route(`${API}/**`, (route) => route.abort());
    await page.goto(SITE);
    const form = page.locator('[data-waitlist="top"]');
    await form.getByLabel('Email address').fill('someone@example.com');
    await form.getByRole('button', { name: /Save me a plot/ }).click();
    await expect(form.getByRole('status')).toHaveText(/not connected right now/);
    await expect(form.getByRole('link', { name: /GitHub/ })).toHaveAttribute(
      'href',
      'https://github.com/MamounHisham1/little-acre',
    );
  });

  test('fits a phone held upright, with nothing cut off at the sides', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SITE);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    // Things people can tap are at least 44 pixels tall. Links hidden at this width
    // have no height and are left out.
    const small = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.masthead a, .waitlist button'))
        .filter((element) => element.getBoundingClientRect().height > 0)
        .filter((element) => element.getBoundingClientRect().height < 44)
        .map((element) => element.textContent?.trim()),
    );
    expect(small).toEqual([]);
  });
});

test.describe('the stats page', () => {
  test('stays locked until the right token is given, then shows the numbers', async ({ page }) => {
    await page.goto(`${SITE}stats/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waitlist numbers');
    await expect(page.locator('.totals')).toHaveCount(0);

    await page.getByLabel('Admin token').fill('wrong');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByRole('alert')).toHaveText(/not accepted/);
    await expect(page.locator('.totals')).toHaveCount(0);

    await page.getByLabel('Admin token').fill('test-token');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.locator('.totals')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Where strangers came from' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Strangers by day' })).toBeVisible();
    // Never an email address on the page.
    expect(await page.content()).not.toContain('@example.com');
  });
});
