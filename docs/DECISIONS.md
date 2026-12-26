# Little Acre: decisions

Every decision that was made without asking the user, with the alternatives that were rejected.
Anything listed under "Open" still needs the user's answer.

## Settled before the build

**Engine: TypeScript, three.js and Capacitor.** Two independent evaluations reached the same
recommendation. The 84 existing models are three.js code and run unchanged, the stack is the best
fit for building with AI agents (text files, command-line builds and tests, no editor), the first
deliverable is a browser link, and it is free. Rejected: Godot 4.8 (runner-up; the switch target if
the farm cannot hold 30 frames per second on a real mid-range phone after baking and dropping to the
lower quality tier), Unity 6, Unreal.

**Goal order: earn a name first, money later.** Reputation and an audience come before revenue.
The hook is the 3D look.

**Online in stages:** visits and helping, then trading, then co-ops, then competition.

## Decided during the build (2026-12-13)

**Repository.** Public, named `little-acre`, under the user's own GitHub account, with no licence
file. Public was the user's choice. The working title "Little Acre" comes from the design plan and
can change. No licence was added because that is the user's decision; a public repository without a
licence is still all rights reserved.

**One initial commit on `main`.** The repository had to start somewhere, and pull requests need a
base. That one commit contains the existing files exactly as they were, nothing else. All new work
is on a branch for review.

**One pull request with ordered commits, not one per milestone.** Every later milestone depends on
the one before it, and nothing is merged without review, so separate branches would have stacked
on top of each other. The commits are ordered by milestone so each one can be reviewed on its own.

**Builds run on the laptop and on GitHub's runners; the Amazon server was not used.** The server
has no Android SDK, 6 GB of free disk, and cannot run an Android emulator. The laptop already has
the SDK and 59 GB free, and public repositories get GitHub Actions for free.

**The vendored three.js stays at r0.180.0.** Upgrading it is a separate change with its own
regression risk. The model library keeps using the same global object it was written against.

**The model library is pinned, and the one promised exception is on record.** The original sixteen
files (the vendored three.js, the engine, fourteen model scripts) move into `public/` byte for byte.
The month-two expansion then adds seventeen more model scripts and deliberately patches four
originals: triangle winding in `trees.js` and `veggies.js` (faces rendered inside-out), a `NaN`
guard in `animals_helpers.js`, and material groups, bounding volumes and mirror/vertex-AO hardening
in `highpoly_engine.js` that the new multi-material models need. Every file's SHA-256 is pinned in
`tests/unit/model-library.test.ts`; changing a pin goes together with a decision recorded here.
Rejected: regenerating the four models to keep the originals untouched (the engine fixes are
rendering bugs that the new content exposed, not content edits), and leaving the bugs in (visible
artefacts on common models).

**UI: Preact with signals, plain CSS.** Small, well known to coding agents, and no build plugin.

**Simulation: pure TypeScript with time passed in explicitly.** Every function takes the current
time, state is plain JSON and is never mutated, and randomness is seeded from the state. This is
what lets timers continue while the game is closed and lets tests fast-forward.

**Waitlist backend: a small Node service with the built-in SQLite.** It runs with one command and
is tested like the rest. Rejected: Firebase or Supabase (they need an account the user has not
created), storing signups in GitHub Issues (not reachable from a browser without exposing a token).

**The game gives the engine a lighter detail tier and merges meshes.** At the viewer's
`high` tier a full farm cost over 3,600 draw calls a frame, far past what a phone can
afford. The game adds a `mobile` tier (section 3 of the contracts says `high`; the game
overrules it) and merges every static mesh that shares a material, which brings the farm
to 131 draw calls. The price is that leaf clusters no longer sway one by one in the game.
Rejected: leaving the library as it is on every phone (too heavy), and editing the library
to make lighter models (the library stays pinned; see the model-library decision above).

**Emoji stand in for icons inside the game.** Buttons, goods and buildings use emoji so
there are no icon files to draw yet. The landing page does not: it uses drawn icons. Real
icons for the game are a follow-up.

**The landing page shows the real game and says only what is true today.** Its pictures
are captured from the running game by a script, never mocked up, and it carries a section
called "What it isn't yet". Rejected: invented numbers and placeholder art.

**Browser tests run without scenery unless the scenery is what is tested.** Without a GPU
a frame takes seconds, and a full farm made each test take minutes. Tests that exercise
rules load an empty field; one test loads the full scene.

**Android is verified in GitHub Actions only.** The laptop has too little memory to run Gradle or
an emulator while other agents are building, and no phone was connected.

**Public copy does not mention AI tools.** The landing page says "a solo developer building in
public". Whether to say that AI agents are used is the user's decision and was not answered.

**Android application id is a placeholder:** `app.littleacre.game`.

## What only the user can check

- Installing the Android build on their own phone, and the 30 frames per second target (from M3
  and M4 on).
- The three people who have never seen the game reaching level 2 unaided (M10).
- The day-30 gate numbers: waitlist members opening the demo and sending feedback (M11).
- Publishing the golden-hour clip (M14).

## Open

- **Hosting and domain for the landing page and the demo.** Both work locally and in CI. A public
  link needs a host, a domain and TLS, because the browser blocks a secure page that calls an
  insecure address. Options: a managed database plus static hosting, or the Amazon server with a
  domain.
- **The user's phone model**, which sets the frame-rate reference.
- **Whether to say publicly that the game is built with AI tools.**
- **The final game name**, and reserving the store listings, domain and handles.
- **A licence for the repository.**
- **An Apple developer account and an iPhone for testing** (needed from M27).
