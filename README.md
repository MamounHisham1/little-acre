> [!WARNING]
> **DEPRECATED (2026-12-26):** This repository is an experimental **Little Acre** TypeScript/three.js + Capacitor prototype, **not the Falah Farm game**. The GitHub Actions `little-acre-debug-apk` is a separate debug test app and should not be used as the Falah Farm APK. Falah Farm continues in the private `falah-farm` repository and is distributed separately. This repo is kept for reference only.

# Little Acre

A cozy 3D farm for your phone, built in public.

[![Checks](https://github.com/MamounHisham1/little-acre/actions/workflows/ci.yml/badge.svg)](https://github.com/MamounHisham1/little-acre/actions/workflows/ci.yml)
[![Android](https://github.com/MamounHisham1/little-acre/actions/workflows/android.yml/badge.svg)](https://github.com/MamounHisham1/little-acre/actions/workflows/android.yml)

![The farm in Little Acre: ten tilled plots in two rows on a green meadow, with a farmhouse, a well, fruit trees and a wheat field around them.](site/public/img/hero.png)

You inherit a small farm. You walk the meadow with your farmer, plant crops, feed the
animals, deliver orders for Emma, level up and decorate it, in five-minute visits.
Everything you see is generated in code: 358 procedural farm models (including 10
characters, 30 animals, crops, buildings and decorations), with no model files and,
apart from one tree, no image files either. The mobile app locks to horizontal
landscape (16:9).

The project is one developer working in the open, one milestone at a time. Every
milestone says what you should be able to see and do when it is done, and how it is
checked.

## Play it

**In a browser.** It needs Node 26 and pnpm.

```sh
pnpm install
pnpm dev
```

Then open the address Vite prints and go to `play.html`. Useful addresses:

| Address                  | What it gives you                                                        |
| ------------------------ | ------------------------------------------------------------------------ |
| `play.html`              | The game, starting with a short tour                                     |
| `play.html?debug=1`      | The game with frame rate, draw calls and triangles on screen             |
| `play.html?demo=1`       | The demo: its own save, a "fun or boring" widget, no effect on your farm |
| `play.html?quality=high` | A more detailed farm (the game's own `mobile` tier is the default)       |
| `.` (the root page)      | The model viewer: browse species across 7 categories, one at a time      |

**On an Android phone.** Every push builds a debug APK: open
[Actions, Android](https://github.com/MamounHisham1/little-acre/actions/workflows/android.yml),
pick the latest run, and download `little-acre-debug-apk` at the bottom of the page.
It is not on any store yet.

## What you can do today

- **Walk your farm.** Steer your farmer across the meadow with the bottom-left virtual
  joystick (or WASD / arrow keys) and tap the hand button to interact with whatever you
  are standing next to.
- **Grow crops.** Tap a plot, choose wheat, tomato, carrot, corn or radish, and watch it
  grow from a sprout. Crops keep growing while the game is closed, and never wither.
- **Keep animals.** A chicken coop and, later, a pasture and a windmill: feed them,
  wait, collect eggs, milk and flour.
- **Fill orders.** Three at a time, each paying coins and experience.
- **Level up.** Eight levels of unlocks so far, each level-up showing a silhouette of
  what comes next.
- **Shop.** Seeds by the unit, animals, garden decorations and bigger storage.
- **Decorate.** Buy a gazebo or a fountain, drag it where you want it, turn it, move it,
  put it away.
- **Watch the day pass.** A full day takes ten minutes; a button jumps two hours ahead.
- **Send a postcard.** A framed picture of your farm, saved as a PNG.

Visiting friends, trading, co-ops and competitions are designed and not built yet.

![Crops on the plots: wheat, tomatoes, carrots, corn and radishes](site/public/img/gallery-crops.png)

![A stone fountain from the shop in the evening light, with a gazebo and a rose arch](site/public/img/gallery-garden.png)

## How far it has got

| Phase                    | Status                       |
| ------------------------ | ---------------------------- |
| 1. Foundations           | Built and checked; in review |
| 2. A first playable farm | Built and checked; in review |
| 3. Month two             | Built and checked; in review |
| 4. Going online          | Next                         |
| 5. Trading and co-ops    | Planned                      |
| 6. Leagues               | Planned                      |
| 7. Store release         | Planned                      |

"Built and checked" means its automated tests pass. Three things need a person and are
still open: playing it on a real phone, putting the landing page and demo on a public
address, and the checks that involve other people. The full list, with what you can see
at each step, is in [docs/MILESTONES.md](docs/MILESTONES.md).

## How it is made

Plain web technology: TypeScript, three.js, Vite and Preact, with Capacitor to package
it for Android. No game engine, no framework beyond Preact for the interface.

```
index.html, play.html      the viewer and the game
public/                    the model library, used exactly as it was written
src/viewer/                the viewer core: renderer, camera, sky, lights, species
src/game/, src/data/       the simulation: pure TypeScript, no rendering
src/world/                 the farm scene: plots, scenery, taps, day and night
src/features/              one folder per feature: planting, orders, shop, levels…
src/ui/, src/styles/       panels, buttons, toasts, labels, and their looks
site/                      the landing page and the private stats page
services/waitlist/         the waitlist, feedback and events API
android/                   the Android app project
tests/unit/, tests/e2e/    unit tests and browser tests
docs/                      milestones, build contracts, decisions
```

Three ideas hold it together:

- **The simulation never looks at the screen.** Every function takes the current time,
  the state is plain JSON and is never changed in place, and all randomness is seeded
  from the state. That is why timers keep running while the game is closed, and why
  tests can simply say "it is now two minutes later".
- **Features talk through the state.** Each feature reads the state, sends actions and
  listens for events. None imports another, so each can be built and tested alone.
- **The model library is used as it is.** It was written to show one model at a time on
  a desktop; a whole farm cost over 3,600 draw calls a frame. The game brings that way
  down by merging every static mesh that shares a material and by adding a lighter
  `mobile` detail tier. The 33 library files themselves are untouched, and a test fails
  if anyone edits one.

## Checks

```sh
pnpm run check        # types, lint, formatting, unit tests, production build
pnpm run test:e2e     # browser tests of the viewer, the game and the landing page
```

The browser tests render without a graphics card, so they are slow: about half an hour,
plus several minutes for the viewer to show its species. They start the game, the
landing page and a throwaway waitlist service on their own.

To see how heavy the scene is: `pnpm run build && pnpm run preview`, then in another
terminal `node scripts/measure-scene.mjs`.

## The rest of the project

- [The landing page](site/index.html) and its [pictures](site/public/img), captured
  from the real game with `scripts/capture-images.mjs`.
- [The waitlist service](services/waitlist/server.js): sign-ups, demo feedback and the
  numbers behind the gates, with no dependencies.
- [Build contracts](docs/CONTRACTS.md): what each part may touch, the simulation's
  rules, the content numbers.
- [Decisions](docs/DECISIONS.md): every call made without asking, and what is still
  open.
