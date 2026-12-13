# Little Acre: milestones

A cozy 3D farming game for phones and browsers. You inherit a small farm, plant it, feed the
animals, fill orders, level up and decorate it. This document lists every milestone from an empty
project to the stores, what you can see when each one is done, how it is checked, and where each
one stands today.

- Build contracts (for the code): [CONTRACTS.md](CONTRACTS.md)
- Decisions made along the way: [DECISIONS.md](DECISIONS.md)

## How to read the progress

| Status                 | Meaning                                                         |
| ---------------------- | --------------------------------------------------------------- |
| Not started            | Nothing built yet.                                              |
| Partly built           | Some of its checks pass; something is missing.                  |
| Built, machine-checked | Implemented; its automated checks and browser tests pass.       |
| Needs your check       | Built and machine-checked; some acceptance steps need a person. |
| Accepted               | You ran the "you can" steps yourself and they passed.           |

"Machine-checked" means a test did it, on a machine with no graphics card. It says the rule
works. It never says how the game feels, looks on a phone, or holds up at 30 frames per second:
those are yours.

## What "done" means for every milestone

A milestone is done only when all six hold:

1. Every pass/fail check passes.
2. You have followed the "you can" steps yourself, without reading code.
3. The automated checks pass.
4. No errors appear during your test steps.
5. From milestone 4 on, the frame-rate target holds on your phone: a steady 30 frames per second in
   the normal farm view over five minutes of play. The reference phone is assumed to be a mid-range
   Android from about 2021 until you name yours.
6. The known-issues list (GitHub issues labelled `known-issue`) is empty, or you have accepted every
   open item.

## Progress at a glance (13 December 2026)

| #   | Milestone                           | Phase | Status                 |
| --- | ----------------------------------- | ----- | ---------------------- |
| M0  | Project setup                       | 1     | Built, machine-checked |
| M1  | Fix the broken viewer               | 1     | Built, machine-checked |
| M2  | Landing page and waitlist           | 1     | Needs your check       |
| M3  | Engine locked, Android build, phone | 2     | Needs your check       |
| M4  | Farm scene                          | 2     | Needs your check       |
| M5  | Plots and planting                  | 2     | Built, machine-checked |
| M6  | Order board                         | 2     | Built, machine-checked |
| M7  | Chicken coop                        | 2     | Built, machine-checked |
| M8  | Coin shop and inventory             | 2     | Built, machine-checked |
| M9  | Levels 1 to 8                       | 2     | Built, machine-checked |
| M10 | First five minutes                  | 2     | Needs your check       |
| M11 | Demo link and the day-30 gate       | 2     | Needs your check       |
| M12 | Cow, pasture, storage               | 3     | Built, machine-checked |
| M13 | First decorations                   | 3     | Needs your check       |
| M14 | Day/night and postcards             | 3     | Needs your check       |
| M15 | Accounts and neighbors              | 4     | Not started            |
| M16 | Visits and helping                  | 4     | Not started            |
| M17 | Charm drop                          | 4     | Not started            |
| M18 | Return tracking and the day-90 gate | 4     | Not started            |
| M19 | Trading stands                      | 5     | Not started            |
| M20 | Trade safety                        | 5     | Not started            |
| M21 | Co-ops                              | 5     | Not started            |
| M22 | Club chat                           | 5     | Not started            |
| M23 | Breeding and rare variants          | 5     | Not started            |
| M24 | Judged leagues                      | 6     | Not started            |
| M25 | Store readiness                     | 7     | Not started            |
| M26 | Android release                     | 7     | Not started            |
| M27 | iOS release                         | 7     | Not started            |

Milestones 0 to 18 are the 90-day plan. One warning on timing: the estimates add up to about 18.5
weeks to reach milestone 18, which is longer than 13 weeks. At these estimates the day-90 gate lands
around day 130 unless milestones overlap or things go faster. The first fifteen were built in one
night, which says something about the estimates, and nothing yet about whether they hold up.

## The check that every milestone shares

The command `pnpm run check` runs types, lint, formatting, the unit tests and a production build;
`pnpm run test:e2e` plays the game, the viewer and the landing page in a browser without a graphics
card. Both run on GitHub on every push. The tests named below are in `tests/unit` and `tests/e2e`.

## Phase 1: foundations

| #   | Milestone                 | When done, you can                                                                                                             | Passes when                                                                                                             | Where it stands                                                                                                                                                                                 |
| --- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0  | Project setup             | See the project on GitHub; say "run the game" and the viewer opens from one command; see checks pass or fail after each change | Repo has a README you understand; one-command run works from a clean folder; checks are green; known-issues list exists | Built. The checks run on every push and are green; the label `known-issue` exists and no issue carries it yet. **Yours:** read the README and tell me where it loses you.                       |
| M1  | Fix the broken viewer     | Watch the loading screen clear and browse all 84 models                                                                        | Loading clears within 30 seconds every time; all 84 load; only the two broken lines changed                             | Built and checked by `viewer.spec.ts`: the screen clears and all 84 models load one by one without an error.                                                                                    |
| M2  | Landing page and waitlist | Sign up on a public page; see a private stats page with signups by source                                                      | Your signup is counted; your own is told apart from strangers'; page loads in under 3 s on your phone                   | Built and checked by `site-waitlist.spec.ts` and `waitlist.test.ts`. **Yours:** the page has no public address yet (it needs a host), so nobody can sign up; load it on your phone once it has. |

## Phase 2: first playable

| #   | Milestone                           | When done, you can                                                          | Passes when                                                                                                      | Where it stands                                                                                                                                                                                                                  |
| --- | ----------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M3  | Engine locked, Android build, phone | Install a build on your phone that opens a test scene                       | One command produces the build; it installs and runs on your phone; emulator sanity run passes                   | Partly. The engine is TypeScript, three.js and Capacitor. Every push builds a debug APK and opens it on an emulator on GitHub (`android.yml`). **Yours:** download the APK and install it on your phone.                         |
| M4  | Farm scene                          | Orbit, zoom and tap plots, with a highlight                                 | Ten plots respond; 30 fps for 5 minutes of camera movement                                                       | Built and checked by `game-shell.spec.ts`: each of the ten plots answers a tap. The whole scene draws in 131 calls. **Yours:** whether it holds 30 frames per second on your phone.                                              |
| M5  | Plots and planting                  | Plant wheat, watch the timer, harvest into an inventory                     | Wheat, tomato, carrot and corn all grow and harvest; planting survives closing and reopening                     | Built and checked by `planting.spec.ts`, including a crop that keeps growing across a reload and a full silo that keeps the crop waiting.                                                                                        |
| M6  | Order board                         | Fill a request for 12 wheat and see coins and experience rise               | Three simultaneous orders pay correctly; declined orders refresh                                                 | Built and checked by `orders-shop-levels.spec.ts`.                                                                                                                                                                               |
| M7  | Chicken coop                        | Place a coop with two chickens, feed corn, collect eggs, ship them          | The corn-to-egg-to-order chain completes twice; chickens animate                                                 | Built and checked by `coop-pasture-storage.spec.ts`: feed, wait, collect, twice.                                                                                                                                                 |
| M8  | Coin shop and inventory             | Buy seeds and one decoration; coins go down and the item appears            | Every item works after purchase; coins never go negative                                                         | Built and checked by `orders-shop-levels.spec.ts`.                                                                                                                                                                               |
| M9  | Levels 1 to 8                       | See your level rise, a level-up screen, and the cow as a locked silhouette  | The unlock table for levels 1 to 8 behaves as designed                                                           | Built and checked by `orders-shop-levels.spec.ts` and by the unit tests of the simulation.                                                                                                                                       |
| M10 | First five minutes                  | Play the scripted opening on a fresh install                                | Three people who have never seen it reach level 2 unaided; no step takes over 90 seconds                         | Built and checked by `onboarding.spec.ts`, which walks the whole tour from planting to level 2. **Yours:** the three people.                                                                                                     |
| M11 | Demo link and the day-30 gate       | Email the waitlist a link that opens the demo with a "fun or boring" button | At least 40% of those emailed open it; at least 25 feedback answers; a written continue, adjust or stop decision | Partly. The demo mode, the feedback button and the counting are built and checked by `demo-feedback.spec.ts`, and the numbers show on the stats page. **Yours:** a public link, and the gate's numbers once people have used it. |

## Phase 3: month 2

| #   | Milestone               | When done, you can                                           | Passes when                                                                                        | Where it stands                                                                                                                                            |
| --- | ----------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M12 | Cow, pasture, storage   | Buy a cow, feed it, collect milk; see barn and silo capacity | Milk chain completes; a full barn shows "storage full"                                             | Built and checked by `coop-pasture-storage.spec.ts`: wheat to milk, a full barn that keeps the batch and says so, and the barn chip turning red.           |
| M13 | First decorations       | Buy, place, move and remove a gazebo and a fountain          | All of it works and survives reopening; 30 fps with 20 decorations placed                          | Built and checked by `decorations.spec.ts`. **Yours:** whether it holds 30 frames per second with twenty decorations on your phone.                        |
| M14 | Day/night and postcards | See the light cycle; save a framed postcard image            | Postcard exports and opens; a full day passes in under 10 minutes; a golden-hour clip is published | Built and checked by `daynight-postcard.spec.ts`; the farm was also compared by eye in the morning, the evening and at night. **Yours:** publish the clip. |

## Phase 4: month 3, going online

| #   | Milestone                           | When done, you can                                                           | Passes when                                                                                                       | Est.    |
| --- | ----------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------- |
| M15 | Accounts and neighbors              | Create an account or play as a guest; add a neighbor by invite code          | Two real devices add each other                                                                                   | 1.5 wks |
| M16 | Visits and helping                  | Open a neighbor's farm and tap to water or feed; both sides see it           | Full visit-help-reward loop between two real devices; daily help cap holds; the visitor's name shows to the owner | 1.5 wks |
| M17 | Charm drop                          | See a dog and cat wander; play a weekend harvest festival                    | Event starts and ends on schedule; reward granted exactly once                                                    | 1 wk    |
| M18 | Return tracking and the day-90 gate | See per-player return visits; open a private beta to the top of the waitlist | Waitlist of 500 or more; at least 20% of demo players return in week two; a written go, adjust or stop decision   | 0.5 wk  |

## Phase 5: trading, then co-ops (months 4 to 6)

| #   | Milestone                  | When done, you can                                                        | Passes when                                                                              | Est.    |
| --- | -------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------- |
| M19 | Trading stands             | List goods at a price; see them in a shared newspaper; a neighbor buys    | Full list-sell-earn loop between two devices; price floor and listing cap enforced       | 2 wks   |
| M20 | Trade safety               | Report a listing; see reports in a private inbox                          | A reported listing hides pending review; abusers can be blocked from listing             | 1 wk    |
| M21 | Co-ops                     | Create or join a club; see a weekly group goal with a shared progress bar | A full week runs: goal, contributions, rewards granted once                              | 2 wks   |
| M22 | Club chat                  | Chat with canned phrases and text; block and report                       | Messages arrive in order; a reported message hides at once; blocked senders are silenced | 1.5 wks |
| M23 | Breeding and rare variants | Pair two animals; see the offspring, sometimes a rare variant             | Offspring inherit species correctly; rare odds match the design; a reveal moment plays   | 1.5 wks |

## Phase 6: competition

| #   | Milestone      | When done, you can                                             | Passes when                                                                                     | Est.  |
| --- | -------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----- |
| M24 | Judged leagues | Enter a weekly themed showcase, vote, see a season leaderboard | A full week runs between real clubs; one vote per member per theme; season rewards granted once | 2 wks |

## Phase 7: store release

| #   | Milestone          | When done, you can                                                                             | Passes when                                                                                                               | Est.  |
| --- | ------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----- |
| M25 | Store readiness    | Review the store listing draft: name, icon, screenshots, description, rating and privacy forms | Every asset exists and you approve each; privacy answers match what the game collects                                     | 1 wk  |
| M26 | Android release    | See the store page live; install from the store and play                                       | Staged rollout reaches real installers; crash-free sessions at 99% or better in week one; day-1 and day-7 returns visible | 1 wk  |
| M27 | iOS release, later | TestFlight testers play; then the App Store page goes live                                     | An iOS build passes the same checks on an iPhone                                                                          | 3 wks |

## Decisions you make along the way

| Before | Decision                                                    |
| ------ | ----------------------------------------------------------- |
| M0     | Where Android builds run; whether the repository is private |
| M2     | A working title, which can be provisional                   |
| M3     | Confirm the engine; your phone model; the 30 fps target     |
| M15    | Where player accounts live                                  |
| M19    | Price floor and cap; no direct item swapping                |
| M21    | Club size cap                                               |
| M25    | Final name; the store developer account                     |
| M27    | An Apple developer account and an iPhone for testing        |

## What the browser tests caught

The browser tests were written after the features and run three times over. Each run
found faults that playing the game by hand had not. All of these are fixed:

1. Crossing several levels with one action showed the level-up screen of whichever level
   finished drawing last, so a jump to level 8 could show level 6. It now shows the top
   level reached.
2. The level-up screen waited for its silhouette to be drawn before it appeared. It now
   appears at once.
3. The demo's feedback went out without the phone's id, so votes could not be counted per
   phone.
4. A freshly placed decoration did nothing when tapped, until something else on the farm
   changed. Its tap target had waited for that change.
5. A press held for more than 600 ms was thrown away as not a tap.
6. The ring under a tapped plot vanished whenever anything else on the farm changed, such
   as a crop ripening.
7. The tap that put a decoration down also opened that decoration's panel.
8. When the waitlist could not be reached, the landing page said "follow along on GitHub"
   without a link.
9. Signing up twice with the same address got a server error instead of "already on the
   list", and one of the stats queries did not run.

The tests had faults of their own, mostly tests that reloaded the page with "fresh start"
still in the address, which wiped the very save they were checking.

## A habit that runs alongside the list

From milestone 2 on, publish a short clip whenever a milestone produces something worth seeing. The
clips are the demand track, and the waitlist numbers are what the two gates judge.
