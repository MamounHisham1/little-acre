import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';

/**
 * The model library must never be edited (CONTRACTS.md sections 2.6 and 5): the
 * sixteen classic scripts are used exactly as they were imported. This test pins
 * the SHA-256 of each moved file under public/ so any byte change fails CI.
 */
const LIBRARY_SHA256: Record<string, string> = {
  'vendor/three.min.js': 'c42075bf2cfe20f15be5659c2fd8993ed631ff0a513ef3bbfad09ad0c7c13f1c',
  'engine/highpoly_engine.js': '26e571ae05682f5b7d0267c984544b1d354482a142163cb1440e8f06e922d3d6',
  'models/trees.js': '55a3d6f7ff66004bc321283fb4b7db59ebb996f7dc138896ca4714fdb317c4a8',
  'models/veggies.js': 'b47e2b3621bc98e641c60ac1ff43f67c731dd6550f1212b217514324fda168c0',
  'models/animals_helpers.js': 'e0a5964ff99f5c231a957bf32f0c75c6cc24c29c3dcb20587267374be25ca3b8',
  'models/animals_livestock.js': 'c26cb60c457d27fc822f5868f0d39c81a31936d5cdfba077d61651b0bf73ccde',
  'models/animals_poultry.js': '7bcd1e9dce7b3bf9da316a2ed3caa04956355770164bae2b67666398758248d4',
  'models/animals_small.js': '0cc9deb014a6edee6dea0d8a969d5045dc0ce4c03144eb93e040b0631e01d24d',
  'models/places_helpers.js': 'c45af2f4611dfb12d36e7097690ce994b8ca9f70f42ab148eb033de11315cbd4',
  'models/places_buildings_a.js':
    'c1eb5518f5d9bb3049f7ee424b8821bb8dd767eb4b58a64aaa249f64dfc8a80a',
  'models/places_buildings_b.js':
    '0e80a28b62fca2c6daca4d99ea64783ec4aee96bc7aea3239382780f4740008d',
  'models/places_lands.js': 'a7ed369aee7802ee60aa499256e54387e510f5ab8cd216ed31422c8cf7e13e7f',
  'models/elements_a.js': '9d8ce85e5bc2d5d9a47faadc47be2c8a9cba6266b2cde85778ee150e1b7679c4',
  'models/elements_b.js': 'f109f7c3f3c17583a0bfb81f3d9b54cf85859dc1862d5bdaa923cb5c887dbca2',
  'models/decor_a.js': 'd4b964422bc5eca36a03908e9bdaaaadacf3de05102806cb2650911c224c6b38',
  'models/decor_b.js': 'd7066bb277a75da6f08c0328b6c0420aada41022286a6830318128f12b8540ce',
};

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('model library integrity', () => {
  for (const [relPath, expected] of Object.entries(LIBRARY_SHA256)) {
    it(`keeps public/${relPath} byte-identical`, () => {
      const content = readFileSync(`${repoRoot}public/${relPath}`);
      const actual = createHash('sha256').update(content).digest('hex');
      expect(actual).toBe(expected);
    });
  }

  it('covers all sixteen library files', () => {
    expect(Object.keys(LIBRARY_SHA256)).toHaveLength(16);
  });
});
