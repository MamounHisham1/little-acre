import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// The landing page has its own root and build folder, so it can be hosted apart from
// the game. `base: './'` lets the build live in any folder (CONTRACTS.md section 3).
export default defineConfig({
  root: here('.'),
  base: './',
  build: {
    outDir: here('../dist-site'),
    emptyOutDir: true,
    rollupOptions: {
      input: { index: here('./index.html'), stats: here('./stats/index.html') },
    },
  },
  server: { port: 5174 },
  preview: { port: 4174 },
});
