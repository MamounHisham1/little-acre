import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// `base: './'` keeps every emitted URL page-relative, so the build works from any
// folder, on GitHub Pages and inside the Android app (CONTRACTS.md section 3).
// Because of that, both pages live at the repository root and public files are
// referenced with page-relative paths such as ./vendor/three.min.js.
export default defineConfig({
  base: './',
  publicDir: 'public',
  build: {
    rollupOptions: {
      input: {
        main: page('./index.html'),
        play: page('./play.html'),
      },
    },
  },
});
