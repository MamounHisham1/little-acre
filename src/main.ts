import './styles/base.css';
import './styles/theme.css';
import './styles/ui.css';
import './styles/features.css';
import { createApp } from './app/app';
import type { GameQuality } from './world/world';

const params = new URLSearchParams(window.location.search);
const canvas = document.getElementById('scene');
if (!(canvas instanceof HTMLCanvasElement)) throw new Error('The game canvas is missing');

const qualityParam = params.get('quality');
const qualities: readonly GameQuality[] = ['mobile', 'high', 'super', 'ultra'];
const quality = qualities.find((option) => option === qualityParam) ?? 'mobile';

try {
  const app = createApp({
    canvas,
    quality,
    fresh: params.get('fresh') === '1',
    demo: params.get('demo') === '1',
    debug: params.get('debug') === '1',
    lite: params.get('lite') === '1',
  });
  app.start();
  document.getElementById('boot')?.classList.add('la-done');
} catch (error) {
  console.error(error);
  const boot = document.getElementById('boot');
  if (boot) boot.textContent = 'The farm could not load. Please reload the page.';
}
