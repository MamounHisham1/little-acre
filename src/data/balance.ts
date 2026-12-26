/**
 * Tunable numbers. The end-to-end builds set VITE_TEST_BALANCE=1, which makes every
 * timer sixty times shorter so tests do not have to wait (CONTRACTS.md section 8).
 */
// Outside the browser build (the simulation's own unit tests) there is no build-time
// environment, and the timers simply keep their real lengths.
const TEST_BALANCE = import.meta.env?.VITE_TEST_BALANCE === '1';
const TIME_SCALE = TEST_BALANCE ? 1 / 60 : 1;

export const seconds = (s: number): number => Math.max(50, Math.round(s * 1000 * TIME_SCALE));
export const minutes = (m: number): number => seconds(m * 60);

export const ORDER_COUNT = 3;
export const ORDER_STALE_MS = minutes(30);
export const STARTING_COINS = 60;
export const STARTING_SILO = 50;
export const STARTING_BARN = 50;
export const STORAGE_STEP = 50;
/** During onboarding, the very first harvest fills the starter order on its own. */
export const ONBOARDING_FIRST_HARVEST = 12;
export const XP_PER_HARVEST = 1;
export const XP_PER_COLLECT = 3;
export const STARTING_ROADSIDE_CRATES = 4;
export const MAX_ROADSIDE_CRATES = 10;
export const ROADSIDE_MIN_BUY_MS = seconds(15);
export const ROADSIDE_MAX_BUY_MS = seconds(90);
