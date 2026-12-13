/* global console, process, window */
/**
 * Loads the farm in headless Chromium and prints how heavy the scene is: frame time,
 * draw calls and triangles. Software rendering is far slower than any phone GPU, so
 * treat the frame time as a relative number and the draw calls as the real one.
 *
 * Needs the preview server running: `pnpm build && pnpm preview --port 4173`
 * Usage: node scripts/measure-scene.mjs ["?fresh=1"]
 */
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

const query = process.argv[2] ?? '?fresh=1';
const systemChromium = '/usr/sbin/chromium';
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ??
  (existsSync(systemChromium) ? systemChromium : undefined);

const browser = await chromium.launch({
  executablePath,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-gpu',
    '--disable-gpu-sandbox',
    '--no-sandbox',
  ],
});
const page = await browser.newPage({ viewport: { width: 640, height: 390 } });
page.on('console', (message) => {
  if (message.type() === 'error') console.log('console error:', message.text().slice(0, 200));
});
page.on('pageerror', (error) => console.log('page error:', error.message.slice(0, 400)));

const started = Date.now();
const seconds = () => ((Date.now() - started) / 1000).toFixed(1).padStart(5) + 's';
await page.goto(`http://localhost:4173/play.html${query}`);
await page.waitForSelector('body[data-ready="true"]', { timeout: 120000 });
console.log(seconds(), 'ready');

for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(3000);
  const line = await page.evaluate(() => {
    const stats = window.__acre.stats();
    return `${stats.frameMs.toFixed(0).padStart(6)} ms/frame ${String(stats.calls).padStart(5)} draw calls ${String(
      Math.round(stats.triangles / 1000),
    ).padStart(5)}k triangles`;
  });
  console.log(seconds(), line);
}

await page.screenshot({ path: 'test-results/farm-scene.png', timeout: 180000 });
console.log(seconds(), 'screenshot saved to test-results/farm-scene.png');
await browser.close();
