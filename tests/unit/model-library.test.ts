import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';

/**
 * The model library is hash-pinned (CONTRACTS.md sections 2.6 and 5): the vendored
 * three.js, the highpoly engine and the 31 model scripts each have a pinned SHA-256
 * under public/. A pin only changes together with a decision recorded in DECISIONS.md;
 * any unannounced byte change fails here.
 */
const LIBRARY_SHA256: Record<string, string> = {
  'vendor/three.min.js': 'c42075bf2cfe20f15be5659c2fd8993ed631ff0a513ef3bbfad09ad0c7c13f1c',
  'engine/highpoly_engine.js': '2a95c70110dc0ad887682c6a12f3109083cd44c54d88064499b8e20f9eff0e9e',
  'models/trees.js': 'd8a6255eeb77e41744e47750a0727b14cd7a2c2e8bbe7f53598c58e1ace1621b',
  'models/veggies.js': '4c3ee2cb8ebfb2b2308779fc517a595cf3428f518b1a365e8a1bb3fef65e4591',
  'models/animals_helpers.js': 'ed359e175c3fbc4e9f95f9688a0f3a1ae910dfd620b36b0b32808488c06de767',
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
  'models/fruits_extra.js': '10cb31dc60184d0a9aaf745be8cfdd081daec75eda39e180ba37981c9b16c5db',
  'models/veggies_extra.js': 'bea7722e9dba1732be534df9004a619155bf245d79a0086704f04a6da57f7198',
  'models/crops.js': '4408c453977d010d5c9f1b8c18de9b356fa0847dd0f50888d10fc5e630550d93',
  'models/animals_extra_mammals.js':
    '94846ba796a8bbc49cb46f516dcdd52dcc882de5734201beff9c19913d4c5ffa',
  'models/animals_extra_birds.js':
    '17a2fb106894e6f9e73353104907ab7b6e1e8d6d2d10cfd33ca3ec6a4a236749',
  'models/characters_a.js': '003b4e954677bdf02c95e710a30b85de5690104e6cd136fdc0dabae7d6dced78',
  'models/characters_b.js': 'd0f973d55666aaff1c0ba6939ce32da16dc31bde82b89eb28349b510067fd456',
  'models/buildings_extra.js': '0240ce2c12dcc7a2eb111dad8be5e696c740297563893fc4db8c168a885d6260',
  'models/machinery.js': '9e58969c6cc6b9483fff88f8ae6c048baeb28abc25a334c87f592ce269b9e8fa',
  'models/tools_extra.js': 'bfc9fb3ac814046cf487b41078e93b87e739b6db27a14eeaacd166d5064c3624',
  'models/production.js': 'ab9e39f6e35259d26ff9903e85527e07d882e006b44419e19b13ff443acb5c69',
  'models/infrastructure.js': '790a7901e7ddab355bb60e2537ec24e94c7a4cfc58bcdba2a0eae308169e44ad',
  'models/market_transport.js': '14aa594b5b2df586072213a8e655166a54d5266b927b8f2755d34e8958d807a7',
  'models/decor_extra.js': 'b7bcc22c23f4922bebe7c0666b42220f966c02bd589fdfd3651a66ffe422e39b',
  'models/fishing.js': '2c5a4d5aa4eff1d6be30d1b4bb689a1c9c56a496860c9d952f86965fab2ff0a1',
  'models/furniture.js': 'ac45d661f043b016eeca9dd89867a50a2f9653b25fa15843b05f730a13ceaee5',
  'models/nature.js': '0539906e1e04b036b46cdea4dc110b2d61602534746b49595cdf3b53db65bd89',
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

  it('covers all thirty-three library files', () => {
    expect(Object.keys(LIBRARY_SHA256)).toHaveLength(33);
  });
});
