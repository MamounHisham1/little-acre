/**
 * Hay Day-style roadside shop pricing constants and helpers.
 * A crate of `quantity` units has a default price `D * quantity` and can be
 * listed between `MIN_CRATE_PRICE` and `floor(D * quantity * MAX_PRICE_MULTIPLIER)`.
 */
export const MIN_CRATE_PRICE = 1;
export const MAX_PRICE_MULTIPLIER = 3.6;
export const MAX_CRATE_QUANTITY = 10;

export function defaultPriceFor(defaultUnitPrice: number, quantity: number): number {
  return Math.max(MIN_CRATE_PRICE, Math.round(defaultUnitPrice * quantity));
}

export function maxPriceFor(defaultUnitPrice: number, quantity: number): number {
  return Math.max(MIN_CRATE_PRICE, Math.floor(defaultUnitPrice * quantity * MAX_PRICE_MULTIPLIER));
}

export function clampCratePrice(price: number, defaultUnitPrice: number, quantity: number): number {
  const max = maxPriceFor(defaultUnitPrice, quantity);
  return Math.min(max, Math.max(MIN_CRATE_PRICE, Math.round(price)));
}

export function buyerDelayMs(
  price: number,
  defaultUnitPrice: number,
  quantity: number,
  minMs: number,
  maxMs: number,
): number {
  const def = defaultPriceFor(defaultUnitPrice, quantity);
  const max = maxPriceFor(defaultUnitPrice, quantity);
  if (price <= def || max <= def) return Math.round(minMs);
  if (price >= max) return Math.round(maxMs);
  const ratio = (price - def) / (max - def);
  return Math.round(minMs + ratio * (maxMs - minMs));
}
