/* global console, document, process, window */
/**
 * Captures the landing page's pictures from the real game: the farm in landscape and
 * on a phone, crops on the plots, the animal buildings, and the garden in evening light.
 *
 * Needs the game built with the short test timers and served:
 *   VITE_TEST_BALANCE=1 pnpm build && pnpm preview --port 4173
 * Usage: node scripts/capture-images.mjs [hero] [phone] [crops] [animals] [garden]
 *        With no names, every picture is captured.
 */
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const OUT = 'site/public/img';
const wanted = new Set(process.argv.slice(2));
const want = (stage) => wanted.size === 0 || wanted.has(stage);
const systemChromium = '/usr/sbin/chromium';
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ??
  (existsSync(systemChromium) ? systemChromium : undefined);
const args = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-gpu',
  '--disable-gpu-sandbox',
  '--no-sandbox',
];

const browser = await chromium.launch({ executablePath, args });
const started = Date.now();
const log = (...parts) =>
  console.log(((Date.now() - started) / 1000).toFixed(1).padStart(6) + 's', ...parts);
mkdirSync(OUT, { recursive: true });

async function openFarm(width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(240000);
  page.on('pageerror', (error) => console.log('page error:', error.message.slice(0, 300)));
  await page.goto('http://localhost:4173/play.html?fresh=1');
  await page.waitForSelector('body[data-ready="true"]', { timeout: 180000 });
  // The scenery arrives one model at a time; the apple tree comes last.
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(3000);
    const calls = await page.evaluate(() => window.__acre.stats().calls);
    if (i > 6 && calls >= 120) break;
  }
  log('farm ready at', width, 'x', height);
  return page;
}

const shoot = async (page, name) => {
  await page.evaluate(() =>
    document.getElementById('ui').style.setProperty('visibility', 'hidden'),
  );
  await page.evaluate(() => document.getElementById('toast-root').replaceChildren());
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 300000 });
  await page.evaluate(() => document.getElementById('ui').style.removeProperty('visibility'));
  log('saved', name);
};

const act = (page, action) => page.evaluate((move) => window.__acre.dispatch(move), action);
const lookFrom = (page, x, z, radius) =>
  page.evaluate((view) => window.__acre.lookFrom({ x: view.x, y: 0.5, z: view.z }, view.radius), {
    x,
    z,
    radius,
  });
const waitFor = async (page, script, tries = 20) => {
  for (let i = 0; i < tries; i++) {
    if (await page.evaluate(script)) return true;
    await page.waitForTimeout(1500);
  }
  return false;
};
const place = async (page, item, x, z) => {
  await act(page, { type: 'item.grant', itemId: item });
  await act(page, { type: 'shop.place', itemId: item, position: { x, z } });
};

const wideStages = ['hero', 'crops', 'animals', 'garden'].filter(want);
if (wideStages.length > 0) {
  const big = want('hero');
  const wide = await openFarm(big ? 1280 : 960, big ? 720 : 540);
  await wide.waitForTimeout(4000);

  if (want('hero')) await shoot(wide, 'hero');

  if (want('crops')) {
    for (const crop of ['tomato', 'carrot', 'corn', 'radish']) {
      await act(wide, { type: 'item.grant', itemId: crop, quantity: 2 });
    }
    // Level 1 crops only: the farm is fresh, and peas unlock at level 3.
    const planting = [
      [1, 'wheat'],
      [2, 'wheat'],
      [3, 'tomato'],
      [4, 'carrot'],
      [5, 'corn'],
      [6, 'radish'],
      [7, 'tomato'],
      [8, 'carrot'],
      [9, 'corn'],
      [10, 'radish'],
    ];
    for (const [plot, crop] of planting) {
      const result = await act(wide, { type: 'plot.plant', plotId: `plot-${plot}`, cropId: crop });
      if (!result.ok) console.log(`could not plant ${crop} on plot ${plot}: ${result.code}`);
    }
    const ripened = await waitFor(wide, () =>
      window.__acre.getState().plots.every((plot) => plot.producer.phase === 'ready'),
    );
    if (!ripened) console.log('not every crop ripened');
    await wide.waitForTimeout(8000);
    await shoot(wide, 'gallery-crops');
    for (const [plot] of planting)
      await act(wide, { type: 'plot.harvest', plotId: `plot-${plot}` });
    await wide.waitForTimeout(3000);
  }

  if (want('animals')) {
    // Set out where a camera in front of the plots can see all three.
    await place(wide, 'coop', 8.5, -5.5);
    await place(wide, 'windmill', 12.5, -6.5);
    await place(wide, 'pasture', -10.5, 4);
    await waitFor(wide, () => window.__acre.targets().includes('producer:pasture-1'));
    await wide.waitForTimeout(8000);
    await lookFrom(wide, 0.5, -1, 18.5);
    await wide.waitForTimeout(4000);
    await shoot(wide, 'gallery-animals');
  }

  if (want('garden')) {
    // A garden in front of the plots, then the light of late afternoon.
    await place(wide, 'white_gazebo', -5.5, 5.5);
    await place(wide, 'fountain', 2, 6);
    await place(wide, 'garden_arch', 8.5, 5);
    const placed = await waitFor(
      wide,
      () => window.__acre.targets().filter((id) => id.startsWith('decoration:')).length === 3,
    );
    if (!placed) console.log('not every decoration appeared');
    // Five jumps of two hours take the morning to golden hour, just before dusk.
    await wide.evaluate(() => document.querySelector('[data-button="settings"]').click());
    for (let click = 0; click < 5; click++) {
      await wide.evaluate(() => document.querySelector('[data-button="daynight"]').click());
    }
    await wide.evaluate(() => document.querySelector('.la-close')?.click());
    await lookFrom(wide, 1.5, 2.5, 12.5);
    await wide.waitForTimeout(10000);
    await shoot(wide, 'gallery-garden');
  }
  await wide.close();
}

// On a phone held sideways in 16:9 landscape.
if (want('phone')) {
  const phone = await openFarm(960, 540);
  await phone.waitForTimeout(4000);
  await shoot(phone, 'phone');
  await phone.close();
}

await browser.close();
log('done');
