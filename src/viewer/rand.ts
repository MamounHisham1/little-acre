// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (deterministic PRNG).
// The shared `rand` stream is deliberately module-level: the ground grass and the
// apple tree consume it in the same order as the original page, so the generated
// scene is identical.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rand = mulberry32(20261212);
export const randRange = (lo, hi) => lo + (hi - lo) * rand();
