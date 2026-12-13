import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * The Android app opens `index.html`, which on the web is the model viewer. For an
 * app build (VITE_ANDROID=1, see the android:sync script) the entry becomes a
 * one-line jump to the game instead.
 */
const androidStartsInTheGame = (): Plugin => ({
  name: 'little-acre:android-starts-in-the-game',
  apply: 'build',
  closeBundle() {
    if (process.env.VITE_ANDROID !== '1') return;
    writeFileSync(
      page('dist/index.html'),
      '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
        '<meta http-equiv="refresh" content="0; url=./play.html">' +
        '<title>Little Acre</title></head><body>' +
        '<a href="./play.html">Open the farm</a></body></html>',
    );
  },
});

// `base: './'` keeps every emitted URL page-relative, so the build works from any
// folder, on GitHub Pages and inside the Android app (CONTRACTS.md section 3).
// Because of that, both pages live at the repository root and public files are
// referenced with page-relative paths such as ./vendor/three.min.js.
export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [androidStartsInTheGame()],
  build: {
    rollupOptions: {
      input: {
        main: page('./index.html'),
        play: page('./play.html'),
      },
    },
  },
});
