import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'dist-site/**',
      'public/**',
      'test-results/**',
      'playwright-report/**',
      'coverage/**',
      'android/**',
      'site/**',
      'services/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // The files moved verbatim out of the original index.html inline viewer keep
    // `// @ts-nocheck`; the typed facade and the new modules stay strict-clean.
    files: [
      'src/viewer/rand.ts',
      'src/viewer/renderer.ts',
      'src/viewer/orbit-rig.ts',
      'src/viewer/sky.ts',
      'src/viewer/lighting-rig.ts',
      'src/viewer/ground.ts',
      'src/viewer/geometry-utils.ts',
      'src/viewer/apple-tree.ts',
      'src/viewer/wind.ts',
      'src/viewer/viewer-app.ts',
    ],
    rules: {
      '@typescript-eslint/ban-ts-comment': 'off',
    },
  },
);
