# Little Acre: build contracts

Version 1, written 2026-12-13 before the first line of new code. Every build slice follows this
document. If a slice has to break a contract, it lists the change under "Contract changes" in its
report; the integrator applies it everywhere else.

Companion documents: [MILESTONES.md](MILESTONES.md) (what gets built and how each milestone is
checked) and [DECISIONS.md](DECISIONS.md) (the decisions made without asking, and the alternatives
that were rejected).

## 1. What is being built

A cozy 3D farming game for phones and browsers. The player plants crops, feeds animals, fills
orders, levels up, and decorates a farm. It is built on top of an existing 3D model viewer that
shows 109 procedurally generated farm models, and it goes online in later phases (visits, trading,
co-ops, competition).

Stack, already decided: TypeScript, three.js (the existing vendored build), Vite, Preact for the
UI, Capacitor for the Android app. Pure web. No other engine.

## 2. Ground rules for every build agent

1. **No questions to the user.** Make the most reasonable call, record it in your report with the
   alternatives you rejected.
2. **Stay inside your file scope** (section 4). Never edit a file another slice owns. If you need a
   change there, work around it inside your own files and list it as a "Contract request".
3. **Never edit `package.json`, `pnpm-lock.yaml`, or the lockfile.** Every script and dependency the
   build needs is already declared (section 3). If you truly need another dependency, stop using it
   and report the need instead.
4. **Git:** work only in your assigned worktree, on your assigned branch, based on the commit you
   were given. Never push to `main`, never merge, never force-push a branch you did not create.
5. **The laptop is small** (7.6 GB RAM, integrated graphics, other agents running at the same
   time). One dev server and one headless browser at a time per agent. Kill everything you start.
   Never run Gradle or an Android emulator locally: Android is verified in GitHub Actions.
6. **Keep the model library pinned** (section 5). The vendored three.js, the engine and the 31
   model scripts are pinned by SHA-256 in `tests/unit/model-library.test.ts`. A pin changes only
   together with a decision recorded in DECISIONS.md; any unannounced byte change fails the test.
7. **Verification before you finish:** `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`
   all pass on your branch, plus the end-to-end specs your slice owns.
8. **Report format** (your final message): Summary; Decisions made (with rejected alternatives);
   Files changed; How to verify (commands and steps); Verification results (pass or fail, with the
   relevant output); Contract changes or requests; Known issues.

## 3. Toolchain

- Node 26, pnpm (lockfile committed). TypeScript strict. Vite. Vitest. Playwright. ESLint (flat
  config, typescript-eslint). Prettier. Preact with `@preact/signals`. Capacitor 9.
- `three` is **not** an npm dependency at runtime. The model library needs the global `THREE` from
  the vendored `public/vendor/three.min.js` (r0.180.0), so game code uses that same object. Types
  come from `@types/three` 0.180.x.
- TS config: `jsx: react-jsx`, `jsxImportSource: preact`. One `tsconfig.json` at the root covers
  `src`, `tests`, `shared`, and `site/src`.
- Vite `base` is `./` (relative), so the build works from any folder, on GitHub Pages and inside the
  Android app. Because of that, every page lives at the repository root (`index.html`,
  `play.html`), and public files are referenced with page-relative paths such as `./assets/x.png`.
- The repository address is https://github.com/MamounHisham1/little-acre (public). Pushes may fail
  on a flaky network; use `git -c credential.helper='!gh auth git-credential' push` and retry.

Scripts (exact names, already declared):

| Script                                     | What it does                                                 |
| ------------------------------------------ | ------------------------------------------------------------ |
| `dev`                                      | Vite dev server for the game and viewer                      |
| `build`                                    | Production build to `dist/`                                  |
| `preview`                                  | Serves `dist/`                                               |
| `typecheck`                                | `tsc --noEmit`                                               |
| `lint`                                     | `eslint .`                                                   |
| `format` / `format:check`                  | Prettier                                                     |
| `test`                                     | `vitest run` (unit tests)                                    |
| `test:e2e`                                 | `playwright test`                                            |
| `check`                                    | typecheck, lint, format:check, test, build                   |
| `site:dev` / `site:build` / `site:preview` | Landing page (its own Vite config in `site/`)                |
| `waitlist:start`                           | `node services/waitlist/server.js`                           |
| `android:sync`                             | `pnpm build && cap sync android`                             |
| `android:build`                            | `pnpm android:sync && cd android && ./gradlew assembleDebug` |
| `android:open`                             | `cap open android`                                           |

## 4. Repository layout and file ownership

| Path                                                                                                                                                                       | Owner                                 | Contents                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `eslint.config.js`, `.prettierrc`, `.gitignore`           | foundation                            | Toolchain. Nobody else edits these.                                                                                                                                       |
| `.github/workflows/ci.yml`                                                                                                                                                 | foundation                            | Typecheck, lint, unit, build, end-to-end.                                                                                                                                 |
| `index.html`                                                                                                                                                               | foundation                            | The model viewer page (existing behaviour, bug fixed).                                                                                                                    |
| `public/vendor/three.min.js`, `public/engine/highpoly_engine.js`, `public/models/*.js`                                                                                     | nobody                                | The model library: the original files moved, then the M2 expansion added 17 scripts and deliberately patched 4 originals (DECISIONS.md). Every file is pinned by SHA-256. |
| `public/assets/*.png`                                                                                                                                                      | nobody                                | The six apple-tree textures. Moved, never edited.                                                                                                                         |
| `src/viewer/**`                                                                                                                                                            | foundation                            | Viewer core (renderer, camera rig, sky, lights, ground, apple tree, species service) and the viewer app.                                                                  |
| `src/game/**`                                                                                                                                                              | sim slice                             | Simulation: pure TypeScript, no DOM, no three.js.                                                                                                                         |
| `src/game/types.ts`                                                                                                                                                        | contract (created by the foundation)  | The types of section 7, and nothing else. Only a contract change may edit it.                                                                                             |
| `src/data/**`                                                                                                                                                              | sim slice                             | Content tables.                                                                                                                                                           |
| `src/shared/**`                                                                                                                                                            | sim slice (types only), reused by all | Nothing yet; keep it empty unless a contract says otherwise.                                                                                                              |
| `src/app/**`, `src/main.ts`, `play.html`, `src/world/**`, `src/ui/shell/**`, `src/ui/primitives/**`, `src/styles/**`, `src/features/contracts.ts`, `src/features/index.ts` | shell slice                           | App shell, world API, UI API, feature registry.                                                                                                                           |
| `src/features/<name>/**`                                                                                                                                                   | the slice that owns that feature      | One folder per feature.                                                                                                                                                   |
| `site/**`                                                                                                                                                                  | landing slice                         | Landing page and stats page.                                                                                                                                              |
| `services/waitlist/**`                                                                                                                                                     | landing slice                         | Waitlist, feedback and events API.                                                                                                                                        |
| `shared/**`                                                                                                                                                                | landing slice                         | Browser client for that API, used by the site and by the game.                                                                                                            |
| `.github/workflows/android.yml`, `android/**`, `capacitor.config.ts`                                                                                                       | android slice                         | Capacitor and Android.                                                                                                                                                    |
| `tests/unit/**`                                                                                                                                                            | whoever writes the test               | Unit tests. Colocated `*.test.ts` files are fine too.                                                                                                                     |
| `tests/e2e/**`                                                                                                                                                             | one spec file per slice               | End-to-end specs; each spec names its owner in a header comment.                                                                                                          |
| `docs/**`, `README.md`                                                                                                                                                     | docs only                             | Milestones, contracts, decisions, images.                                                                                                                                 |

## 5. The model library (pinned code)

Thirty-three files, loaded as classic scripts in this exact order, before any module code runs:

1. `vendor/three.min.js`
2. `engine/highpoly_engine.js`
3. `models/trees.js`
4. `models/veggies.js`
5. `models/animals_helpers.js`
6. `models/animals_livestock.js`
7. `models/animals_poultry.js`
8. `models/animals_small.js`
9. `models/places_helpers.js`
10. `models/places_buildings_a.js`
11. `models/places_buildings_b.js`
12. `models/places_lands.js`
13. `models/elements_a.js`
14. `models/elements_b.js`
15. `models/decor_a.js`
16. `models/decor_b.js`
17. `models/fruits_extra.js`
18. `models/veggies_extra.js`
19. `models/crops.js`
20. `models/animals_extra_mammals.js`
21. `models/animals_extra_birds.js`
22. `models/characters_a.js`
23. `models/characters_b.js`
24. `models/buildings_extra.js`
25. `models/machinery.js`
26. `models/tools_extra.js`
27. `models/production.js`
28. `models/infrastructure.js`
29. `models/market_transport.js`
30. `models/decor_extra.js`
31. `models/fishing.js`
32. `models/furniture.js`
33. `models/nature.js`

The first sixteen are the original viewer library, moved out of the repository root. The month-two
expansion added the last seventeen scripts and deliberately patched four of the originals; DECISIONS.md
records exactly what changed and why. Every file's SHA-256 is pinned in `tests/unit/model-library.test.ts`.

Globals they create: `window.THREE`, `window.HP`, and the species registries — `FRUIT_SPECIES`,
`VEGGIE_SPECIES`, `ANIMAL_SPECIES`, `PLACE_SPECIES`, `ELEMENT_SPECIES`, `DECOR_SPECIES` (always
present), plus `CROP_SPECIES`, `CHARACTER_SPECIES`, `MACHINERY_SPECIES`, `PRODUCTION_SPECIES`,
`INFRA_SPECIES`, `MARKET_SPECIES`, `FISHING_SPECIES`, `FURNITURE_SPECIES` and `NATURE_SPECIES`
(checked before use).

A registry entry is `{ name?, latin?, color?, sub?, camera, build() }`. `camera` is
`{ theta, phi, radius, target }`. `build()` returns `{ group, windClusters, windFruits, idleParts }`;
trees and vegetables omit `idleParts`. After building, the viewer core must run
`HP.enhanceAssetGroup(group, { category })` on the group, exactly as the viewer does today.

The apple tree is not in a registry. The viewer core builds it from the six textures.

Species ids the game and viewer surface, by category (109 total):

- fruit (12): apple, orange, banana, lemon, cherry, peach, mango, coconut, pomegranate, fig, pear, strawberry
- veggie (12): tomato, carrot, corn, pumpkin, eggplant, pepper, cabbage, broccoli, onion, cucumber, radish, pea
- animal (30): cow, buffalo, horse, donkey, sheep, goat, alpaca, chicken, rooster, duck, goose, turkey, rabbit, dog, cat, pig, piglet, boar, mule, llama, quail, pigeon, peacock, chick, duckling, lamb, calf, goat_kid, foal, turkey_chick
- place (15): barn, silo, farmhouse, greenhouse, windmill, coop, stable, woodshed, watermill, wheatfield, pasture, orchard_land, rice_paddy, vineyard, pond
- element (15): tractor, plow, wagon, wheelbarrow, hay_bale, scarecrow, water_well, water_pump, beehive, milk_cans, woodpile, barrel_press, tools_rack, feed_manger, mailbox
- decor (15): sunflower_patch, wildflower_bed, flower_wagon, birdbath, garden_arch, white_gazebo, picket_arbor, fountain, butterfly_garden, fairy_lanterns, rock_garden, wishing_bridge, birdhouse_post, hedge_topiary, wind_spinner
- character (10): farmer, farmer_woman, rancher, shepherd, gardener, baker, dairymaid, blacksmith, veterinarian, fisher

The library also exposes optional registries (crop, machinery, production, infra, market, fishing,
furniture, nature) whose models are not surfaced in the game's species list yet. The stable, ordered
id list lives in `src/viewer/species-registry.ts`.

Things every slice must know about these models:

- **Building one is expensive** (a fraction of a second to a few seconds of CPU). Build each species
  once per quality tier, then clone it for every extra instance. Never build inside a frame.
- **They are detailed on purpose.** The game runs the engine at the `high` tier by default.
- **Ground height:** places, elements and decorations stand on y = 0.16; animals on y = 0.155;
  trees and vegetables are built around y = 0. Calibrate the y offset per category with
  screenshots instead of guessing.
- **Display names for the five buildings in `places_buildings_b.js` are not in the registry.** The
  species service carries the display names for all 109.

## 6. Viewer core (`src/viewer`)

The viewer app keeps today's behaviour and UI. The game imports the same core.

```ts
export type QualityTier = 'high' | 'super' | 'ultra';

export function createViewerCore(
  canvas: HTMLCanvasElement,
  opts: { quality?: QualityTier; shadows?: boolean },
): ViewerCore;

export interface ViewerCore {
  THREE: typeof window.THREE; // the same object the model library uses
  HP: typeof window.HP;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orbit: OrbitRig; // damped orbit: theta, phi, radius, target, setGoal(), snap(), update(dt)
  lighting: LightingRig; // setPreset('day' | 'golden' | 'soft'), setSunHour(hour 0..24), update()
  species: SpeciesService;
  appleTree: { loadTextures(): Promise<unknown>; build(textures: unknown): THREE.Group };
  animate(records: AnimationRecords, t: number): void; // wind and idle animation
  setQuality(tier: QualityTier): void;
  setShadows(on: boolean): void;
  resize(): void;
  render(): void;
  dispose(): void;
}

export interface SpeciesService {
  ids(): string[]; // all 109, stable order
  categoryOf(id: string): Category; // 'fruit' | 'veggie' | 'crop' | 'animal' | 'character' | 'place' | 'machinery' | 'element' | 'production' | 'infra' | 'market' | 'decor' | 'fishing' | 'furniture' | 'nature'
  displayName(id: string): string;
  cameraPreset(id: string): CameraPreset | undefined;
  instantiate(id: string): Promise<ModelInstance>; // builds once, then clones; records are rebound to the clone
  preload(ids: string[]): Promise<void>;
  stats(instance: ModelInstance): { triangles: number; meshes: number };
}

export interface ModelInstance {
  id: string;
  speciesId: string;
  group: THREE.Group;
  windClusters: unknown[];
  windFruits: unknown[];
  idleParts: unknown[];
  dispose(): void; // removes clones; never disposes geometries or materials shared with the cache
}

export interface AnimationRecords {
  windClusters?: unknown[];
  windFruits?: unknown[];
  idleParts?: unknown[];
}
```

The viewer keeps its existing URL parameters (`?tree=`, `?quality=`), its existing test hooks
(`window.__TREE_APP__`, `window.__TREE_READY__`) and its existing UI.

## 7. Game simulation (`src/game`)

Pure TypeScript. No DOM, no three.js, no clocks read inside the module: every function takes `now`
in epoch milliseconds. State is plain JSON and is never mutated; reducers return a new state.

```ts
export type GoodsId =
  'wheat' | 'tomato' | 'carrot' | 'corn' | 'radish' | 'pea' | 'egg' | 'milk' | 'flour';

export interface GameState {
  version: 1;
  createdAt: number;
  lastSavedAt: number;
  player: { name: string | null; level: number; xp: number; coins: number; gems: number };
  rng: { seed: number };
  inventory: Partial<Record<GoodsId, number>>;
  storage: { barnCapacity: number; siloCapacity: number }; // barn: egg, milk, flour; silo: crops
  plots: Plot[]; // { id, index, producer: ProducerState }
  producers: Producer[]; // { id, kind: 'coop' | 'pasture' | 'windmill', producer: ProducerState }
  orders: { active: Order[]; completed: number; nextRefreshAt: number };
  decorations: Decoration[]; // { id, decorId, position: { x: number; z: number }, rotation: number }
  owned: Record<string, number>; // shop items bought and not yet placed, and one-time purchases
  unlocks: { seen: string[] };
  onboarding: { step: OnboardingStep };
  flags: Record<string, boolean | number | string>;
  stats: {
    sessions: number;
    firstSeenAt: number;
    lastSeenAt: number;
    harvests: number;
    ordersFilled: number;
  };
}

export type ProducerPhase = 'idle' | 'working' | 'ready';
export interface ProducerState {
  phase: ProducerPhase;
  recipeId: string | null;
  startedAt: number | null;
  readyAt: number | null;
}
export interface Order {
  id: string;
  templateId: string;
  goods: Partial<Record<GoodsId, number>>;
  reward: { coins: number; xp: number };
  createdAt: number;
}
export type OnboardingStep =
  | 'welcome'
  | 'plant'
  | 'wait-harvest'
  | 'gift-coop'
  | 'collect-eggs'
  | 'first-order'
  | 'level-up'
  | 'done';
```

Actions:

```ts
export type Action =
  | { type: 'plot.plant'; plotId: string; cropId: GoodsId }
  | { type: 'plot.harvest'; plotId: string }
  | { type: 'producer.feed'; producerId: string }
  | { type: 'producer.collect'; producerId: string }
  | { type: 'order.fill'; orderId: string }
  | { type: 'order.decline'; orderId: string }
  | { type: 'orders.ensure'; templateId: string } // onboarding only: puts a template in the first slot
  | { type: 'shop.buy'; itemId: string; quantity?: number }
  | { type: 'item.grant'; itemId: string; quantity?: number } // free grant: onboarding gifts, rewards
  | { type: 'shop.place'; itemId: string; position: { x: number; z: number }; rotation?: number }
  | { type: 'decoration.move'; id: string; position: { x: number; z: number }; rotation?: number }
  | { type: 'decoration.remove'; id: string }
  | { type: 'storage.upgrade'; kind: 'barn' | 'silo' }
  | { type: 'xp.add'; amount: number }
  | { type: 'onboarding.set'; step: OnboardingStep }
  | { type: 'flag.set'; key: string; value: boolean | number | string };
```

Exports: `createInitialState(now)`, `tick(state, now)`, `reduce(state, action, now)`, `save(state)`,
`load()`, plus selectors (`selectReadyPlots`, `selectInventoryCount`, `selectStorageUsage`,
`selectLevelProgress`, `selectUnlocked`, `selectCanAfford`, `selectNextUnlock`). In code:

```ts
export type EventName =
  | 'crop.planted'
  | 'crop.harvested'
  | 'animal.fed'
  | 'animal.collected'
  | 'order.filled'
  | 'order.declined'
  | 'shop.bought'
  | 'item.granted'
  | 'decoration.placed'
  | 'decoration.moved'
  | 'decoration.removed'
  | 'storage.upgraded'
  | 'level.up'
  | 'unlock.revealed'
  | 'storage.full'
  | 'onboarding.advanced';
export interface GameEvent {
  name: EventName;
  at: number;
  props: Record<string, unknown>;
}
export type ErrorCode =
  | 'NOT_FOUND'
  | 'NOT_READY'
  | 'INSUFFICIENT_GOODS'
  | 'INSUFFICIENT_COINS'
  | 'LOCKED'
  | 'STORAGE_FULL'
  | 'INVALID';
export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; code: ErrorCode; message: string; state: GameState };
export interface GameSim {
  createInitialState(now: number): GameState;
  tick(state: GameState, now: number): { state: GameState; events: GameEvent[] };
  reduce(state: GameState, action: Action, now: number): ActionResult;
  save(state: GameState): void;
  load(): GameState | null;
}
```

`src/game/types.ts` holds these types. The shell slice may create a temporary stub of
`src/game/index.ts` so that its app compiles before the simulation exists; the integrator replaces
it with the real module.

`reduce` returns `{ ok: true, state, events }` or `{ ok: false, code, message }` with codes
`NOT_FOUND | NOT_READY | INSUFFICIENT_GOODS | INSUFFICIENT_COINS | LOCKED | STORAGE_FULL | INVALID`.
A rejected action returns the original state and emits no event.

Rules:

- **Planting** spends one unit of the crop from the silo and starts the crop's timer. **Harvesting**
  adds the yield to the silo and fails with `STORAGE_FULL` if it does not fit (nothing is lost).
- **Feeding** consumes the recipe's inputs and starts the timer. **Collecting** moves outputs to the
  barn and fails with `STORAGE_FULL` if they do not fit.
- **Orders** pay coins and XP; XP can raise the level, and each new level emits `level.up` with the
  ids it unlocks. Three orders are active. Declining replaces an order at once. Stale orders
  refresh after 30 minutes.
- **Crops never wither.** Timers keep running while the game is closed.
- **Onboarding bonuses:** a new state starts with 3 wheat in the silo, and while onboarding is at
  step `wait-harvest` the first harvest of `plot-1` yields 12 wheat. Generated orders only ask for
  goods the player can already produce: crops unlocked at their level, and animal products only
  from producers they own.
- All randomness goes through a seeded generator whose seed lives in the state.

Events (the contract between the simulation, the UI and analytics):
`crop.planted`, `crop.harvested`, `animal.fed`, `animal.collected`, `order.filled`, `order.declined`,
`shop.bought`, `item.granted`, `decoration.placed`, `decoration.moved`, `decoration.removed`, `storage.upgraded`,
`level.up`, `unlock.revealed`, `storage.full`, `onboarding.advanced`. Every event is
`{ name, at: number, props }`.

Saves: localStorage key `little-acre.save.v1`. Demo mode (section 9) uses `little-acre.demo.v1`.

## 8. Content (`src/data`)

First-pass numbers. They live in data files so they can be tuned without touching logic. Every
duration is multiplied by 0.0167 (one sixtieth) when the build sets `VITE_TEST_BALANCE=1`.

Crops (grown on plots):

| Crop   | Seed unit costs | Duration | Yield | Level | Visual model                                                              |
| ------ | --------------- | -------- | ----- | ----- | ------------------------------------------------------------------------- |
| wheat  | 3               | 60 s     | 2     | 1     | `wheatfield`, scaled to the plot (or a lighter stand-in, see shell slice) |
| tomato | 8               | 3 min    | 2     | 1     | `tomato`                                                                  |
| carrot | 6               | 3 min    | 2     | 1     | `carrot`                                                                  |
| radish | 5               | 3 min    | 2     | 1     | `radish`                                                                  |
| pea    | 10              | 8 min    | 3     | 1     | `pea`                                                                     |
| corn   | 7               | 5 min    | 2     | 3     | `corn`                                                                    |

Producers:

| Kind     | Recipe                | Duration | Level                        | Visual models                |
| -------- | --------------------- | -------- | ---------------------------- | ---------------------------- |
| coop     | 2 corn gives 2 eggs   | 10 min   | 1 (a gift during onboarding) | `coop`, plus `chicken` twice |
| pasture  | 3 wheat gives 1 milk  | 30 min   | 5                            | `pasture`, plus `cow`        |
| windmill | 3 wheat gives 1 flour | 20 min   | 7                            | `windmill`                   |

Orders: templates in `data/orders.ts`, each `{ id, goods, coins, xp, minLevel, weight }`. One
template is `starter-wheat`: 12 wheat for 30 coins and 20 XP. Generated orders never ask for goods
the player cannot produce at their level.

Shop: `data/shop.ts` lists items of kind `seed` (a crop sold by unit), `producer` (a building with
its animals), `decor`, and `storageUpgrade` (adds 50 capacity).

Levels: XP needed to reach each level, and what it unlocks:

| Level | XP to reach | Unlocks                                                            |
| ----- | ----------- | ------------------------------------------------------------------ |
| 1     | 0           | wheat, tomato, carrot, radish, pea; the farmhouse; the wheat field |
| 2     | 20          | a second coop; the barn; the well                                  |
| 3     | 60          | corn; the dog and cat                                              |
| 4     | 150         | scarecrow, bench and fence decorations; wheelbarrow                |
| 5     | 320         | the pasture and the cow (milk)                                     |
| 6     | 600         | sheep, goat, tractor                                               |
| 7     | 1000        | duck, goose, rabbit; the windmill (flour)                          |
| 8     | 1600        | the orchard plot with apple and pear trees                         |

Each level also has a teaser: the item shown as a locked silhouette on the level-up screen.

Decorations sold in the shop: `white_gazebo`, `fountain`, `wildflower_bed`, `birdbath`,
`garden_arch`, `picket_arbor`, `sunflower_patch`, `hedge_topiary`, `wind_spinner`. Prices are set in
the data file.

Storage: barn and silo start at 50 each.

## 9. App shell, world, UI and features

**Pages.** `index.html` is the viewer. `play.html` is the game, served at `/play.html`.

**URL parameters for the game:**

| Parameter       | Effect                                                        |
| --------------- | ------------------------------------------------------------- |
| `?quality=high` | Engine tier (default `high`)                                  |
| `?fresh=1`      | Start from a new save (dev)                                   |
| `?demo=1`       | Demo mode: separate save, feedback widget on, events reported |
| `?debug=1`      | Debug overlay: frame rate, frame time, draw calls, triangles  |
| `?test=1`       | Hides nothing; only marks the session as a test for analytics |

**Test hooks.** `window.__acre` exposes `{ getState(), dispatch(action), version, targets():
string[], screenPositionOf(targetId): { x: number; y: number } | null, highlight(): string | null }`
for end-to-end tests. It is always present and harmless.

**World API** (`src/world/api.ts`), owned by the shell:

```ts
export interface WorldApi {
  addModel(
    speciesId: string,
    opts: { position: Vec3; rotationY?: number; scale?: number; tag?: string },
  ): ModelHandle;
  removeModel(handle: ModelHandle): void;
  setModelGrowth(handle: ModelHandle, t: number): void; // 0..1, scales a crop from sprout to full
  setModelVisible(handle: ModelHandle, visible: boolean): void;
  setSilhouette(handle: ModelHandle, on: boolean): void; // renders the model as a flat dark shape
  registerPickable(targetId: string, box: { position: Vec3; size: Vec3 }): void;
  unregisterPickable(targetId: string): void;
  setHighlight(targetId: string | null): void;
  setTimeOfDay(hour: number): void; // 0..24
  focusOn(target: { position: Vec3; radius: number }, immediate?: boolean): void;
  screenshot(): Promise<Blob>; // PNG of the current frame
  tap: Signal<{ targetId: string | null; screenX: number; screenY: number } | null>;
  ground: (screenX: number, screenY: number) => Vec3 | null; // where a tap hits the ground
}
```

Pick target ids: `plot:<id>`, `producer:<id>`, `decoration:<id>`, and `ground`.

**Layout** (`src/world/layout.ts`): the farm spans x from -14 to 14 and z from -10 to 10, ground at
y = 0.16. Ten plots in a 5 by 2 grid of 2.4 m cells, ids `plot-1` to `plot-10`. Fixed homes for the farmhouse, the coop, the
pasture and the windmill. Decorations snap to a 0.5 m grid inside the farm bounds. The default
camera is a three-quarter view of the whole farm; it orbits with one finger, pinches to zoom, and
stays inside limits set by the shell.

**UI API** (`src/ui/primitives`), owned by the shell. Plain CSS with class names prefixed `la-`.
Theme variables in `src/styles/theme.css`.

```ts
export interface UiApi {
  hud: { topLeft: HTMLElement; topRight: HTMLElement; bottom: HTMLElement }; // Preact render targets
  panel: {
    open(opts: { id: string; title: string; content: ComponentChild }): void;
    close(id?: string): void;
    isOpen(id: string): boolean;
  };
  modal: { show(content: ComponentChild): void; close(): void };
  toast(message: string, kind?: 'info' | 'success' | 'error'): void;
  confirm(opts: { title: string; body: string; confirmLabel?: string }): Promise<boolean>;
}
```

Touch targets are at least 44 px. The UI works in portrait and landscape.

**Feature API** (`src/features/contracts.ts`), owned by the shell:

```ts
export interface FeatureContext {
  state: ReadonlySignal<GameState>;
  dispatch(action: Action): ActionResult;
  onEvent(handler: (event: GameEvent) => void): () => void;
  world: WorldApi;
  ui: UiApi;
  analytics: { track(name: string, props?: Record<string, unknown>): void };
  now(): number;
}
export interface Feature {
  id: string;
  mount(ctx: FeatureContext): () => void;
}
```

Features never import each other. They talk through state, actions and events. Each feature exports
its `Feature` object and reports the one line that registers it in `src/features/index.ts`; only the
integrator edits that file.

**Feature folders:** `planting`, `orders`, `shop`, `levels`, `coop`, `pasture`, `storage`,
`onboarding`, `demo`, `decorations`, `daynight`, `postcard`.

**Analytics.** With a waitlist API URL configured (`VITE_API_BASE_URL`) and demo mode on, the shell
posts `demo_opened`, `session_started` (with `returning`) and `feedback_sent` to `POST /api/events`
and `POST /api/feedback`. Posts never block play and failures are ignored.

## 10. Landing page and waitlist service

`site/index.html` is the landing page; `site/stats/index.html` is the private stats page.
`services/waitlist/server.js` is a plain Node ESM service using the built-in `node:sqlite`.

Endpoints:

| Method and path              | Body or header                                                                                             | Response                                                                                                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/signup`           | `{ email, source?: { referrer?: string, utm?: Record<string, string>, page?: string }, tag?: 'waitlist' }` | `200 { ok: true, id, self: boolean }`; `400 INVALID_EMAIL`; `409 DUPLICATE`; `429` when rate-limited                                                                 |
| `POST /api/feedback`         | `{ vote: 'fun'                                                                                             | 'boring', comment?: string, sessionId?: string }`                                                                                                                    | `200 { ok: true }`; `400 INVALID_VOTE`  |
| `POST /api/events`           | `{ name: 'demo_opened'                                                                                     | 'session_started', sessionId?: string, props?: object }`                                                                                                             | `200 { ok: true }`; `400 UNKNOWN_EVENT` |
| `GET /api/health`            | none                                                                                                       | `200 { ok: true }`                                                                                                                                                   |
| `GET /api/stats`             | `Authorization: Bearer <ADMIN_TOKEN>`                                                                      | `{ signups: { total, self, strangers, bySource, byDay }, feedback: { total, fun, boring, recent: [{ vote, comment, at }] }, events: { demoOpened: number, byDay } }` |
| `POST /api/signups/:id/self` | Bearer token                                                                                               | marks a signup as the developer's own                                                                                                                                |

Configuration through environment variables: `PORT` (default 8787), `ADMIN_TOKEN` (required for the
stats endpoints), `SELF_EMAILS` (comma-separated; signups with these addresses count as self),
`ALLOWED_ORIGINS` (comma-separated; sent in `Access-Control-Allow-Origin`), `WAITLIST_DB_PATH`
(default `./waitlist.db`). Signups are stored with the time, source and a self flag; emails are
never returned by the stats endpoint.

`shared/waitlist-client.ts` exports `signup()`, `sendFeedback()` and `trackEvent()` and reads
`VITE_API_BASE_URL`.

Deployment is not part of these phases: it needs a host and a domain, which the user has not chosen
yet (see DECISIONS.md).

## 11. Android

`capacitor.config.ts` at the root, `appId` `app.littleacre.game` (a placeholder until a store
identity is chosen), `appName` `Little Acre`, `webDir` `dist`. The Android project lives in
`android/`. The workflow `.github/workflows/android.yml` builds a debug APK on every push and runs a
smoke test on an emulator: install, launch, no fatal exceptions in logcat, a screenshot uploaded as
an artifact.

## 12. Tests and CI

- **Unit tests** (Vitest): simulation, data validity (every item reference resolves; every level's
  unlocks exist), the waitlist service. Environment is `node`; UI unit tests add
  `// @vitest-environment jsdom` at the top of the file.
- **End-to-end tests** (Playwright, Chromium): run against a production build made with
  `VITE_TEST_BALANCE=1`. Locally Chromium is the system browser at `/usr/sbin/chromium`, set with
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`; in CI it is installed with
  `npx playwright install --with-deps chromium`. Launch flags enable software WebGL. The viewport is
  small (640 by 390) to keep software rendering fast.
- **Shared helpers** in `tests/e2e/helpers.ts`: `gotoViewer(page)`, `gotoGame(page, opts)`,
  `expectNoErrors(page)` (fails on page errors and `console.error`), `fastForward(page, ms)`
  (Playwright's clock), `state(page)` (reads `window.__acre.getState()`).
- **Spec files:** `viewer.spec.ts` (foundation), `game-shell.spec.ts` (shell),
  `orders-shop-levels.spec.ts`, `coop-pasture-storage.spec.ts`, `site-waitlist.spec.ts` (landing),
  `onboarding.spec.ts`, `demo-feedback.spec.ts`, `decorations.spec.ts`, `daynight-postcard.spec.ts`.
- **CI** (`.github/workflows/ci.yml`, GitHub-hosted Ubuntu): install, typecheck, lint,
  format:check, unit tests, production build, end-to-end tests. Android runs in its own workflow.

## 13. Commits, branches and PRs

- Conventional Commits with the milestone as scope: `feat(m5): plant and harvest crops`,
  `fix(m1): dismiss the loading screen`, `test(m6): order board end-to-end`, `docs: ...`.
- One branch per slice, named `slice/<name>`, based on the commit the slice was given.
- Each milestone is its own commit or a short series of commits, in milestone order.
- The final pull request is one branch with ordered commits, because every later milestone depends
  on the one before it and nothing is merged without the user's review.

## 14. Changes made while building (2026-12-13)

Each of these broke something in the sections above. All of them were the builder's call,
made without asking, and are listed here so the document and the code agree.

- **A fourth quality tier.** The game adds `mobile` to the engine's tiers (`segScale` 0.46,
  `sdfScale` 0.6, `instScale` 0.5, `bevelSegs` 1, `rockDetail` 2) and uses it by default. It
  replaces the `high` default in section 9; `?quality=high|super|ultra` still selects the
  viewer's own tiers.
- **Cheaper models.** The game merges every static mesh that shares a material before placing
  a model (`src/world/flatten.ts`). A whole farm went from over 3,600 draw calls to 131. The
  price is that leaf clusters no longer sway individually in the game; parts that spin or
  swing, such as a windmill's wheel, still move.
- **Crops:** corn is a level-1 crop and pea unlocks at level 3 (section 8 said the opposite),
  because the tour feeds the coop with corn.
- **The coop** arrives with its first batch already laid when it is placed during the tour.
- **Orders:** the three opening orders never repeat a template.
- **Contracts added:** the `item.grant` action and the `producer.placed` event; on the UI, the
  tour card (`guide`), the feedback slot (`mountFeedback`), `isBusy` and `setPlacing`; on the
  world, `screenCenterOf`; on the test hook, `stats` and `screenCenterOf`.
- **Feature folders:** there is no `storage` folder (storage is the HUD chips plus the
  simulation's capacity rules) and no `decorations` folder (they live in `shop`).
- **`?lite=1`** builds the farm without scenery, for automated tests on machines without a GPU.
- **End-to-end runs start three servers:** the game, the landing page, and a waitlist service
  with a throwaway database. The demo's API base is `/api` in test builds, so tests can
  intercept it.
- **The waitlist service is plain JavaScript with JSDoc types,** and TypeScript reads those
  types (`allowJs`), so its tests are checked like everything else.
- **The Android entry page.** The app opens `index.html`, which on the web is the viewer. An
  app build (`VITE_ANDROID=1`) replaces it with a jump to the game.
