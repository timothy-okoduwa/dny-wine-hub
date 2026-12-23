/**
 * Integer kobo money helpers.
 * All money values in Firestore and application logic are stored as integer kobo
 * (100 kobo = ₦1). Never use floats for stored prices, totals, or sums.
 */

export const KOBO_PER_NAIRA = 100;

/** Branded-intent alias for clarity: always an integer count of kobo. */
export type Kobo = number;

export function assertIntegerKobo(value: number, label = "amount"): Kobo {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`Expected integer kobo for ${label}, received: ${value}`);
  }
  return value;
}

/**
 * Converts a Naira value (number or string like "12500", "12,500.50", "₦12500")
 * into exact integer kobo without binary floating-point drift.
 */
export function nairaToKobo(input: number | string): Kobo {
  const cleaned = String(input)
    .replace(/[₦,\s]/g, "")
    .trim();

  if (!cleaned) {
    throw new Error("Empty Naira amount");
  }

  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid Naira amount: "${input}"`);
  }

  const [, sign, wholePart = "0", fracPart = ""] = match;
  const koboAbs = Number(wholePart) * KOBO_PER_NAIRA + Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(koboAbs)) {
    throw new Error(`Naira amount too large: "${input}"`);
  }

  return sign === "-" ? -koboAbs : koboAbs;
}

/**
 * Converts integer kobo to a numeric Naira value (for display or CSV export).
 */
export function koboToNaira(kobo: Kobo): number {
  assertIntegerKobo(kobo, "koboToNaira");
  return kobo / KOBO_PER_NAIRA;
}

/**
 * Formats integer kobo as Naira, e.g. 1250000 -> "₦12,500".
 * Shows decimals only when kobo % 100 !== 0 (or when `alwaysShowKobo` is true).
 */
export function formatNaira(
  kobo: Kobo,
  options: { alwaysShowKobo?: boolean } = {}
): string {
  assertIntegerKobo(kobo, "formatNaira");
  const negative = kobo < 0;
  const abs = Math.abs(kobo);
  const naira = Math.floor(abs / KOBO_PER_NAIRA);
  const remainder = abs % KOBO_PER_NAIRA;
  const formattedWhole = naira.toLocaleString("en-NG");
  const showDecimals = options.alwaysShowKobo === true || remainder !== 0;
  const body = showDecimals
    ? `${formattedWhole}.${String(remainder).padStart(2, "0")}`
    : formattedWhole;
  return `${negative ? "-" : ""}₦${body}`;
}

/**
 * Safely sums an iterable of integer kobo values.
 */
export function sumKobo(values: Iterable<Kobo>): Kobo {
  let total = 0;
  for (const v of values) {
    assertIntegerKobo(v, "sumKobo item");
    total += v;
  }
  return total;
}

/**
 * Multiplies unit price (kobo) by integer quantity.
 */
export function multiplyKobo(unitPriceKobo: Kobo, quantity: number): Kobo {
  assertIntegerKobo(unitPriceKobo, "unitPriceKobo");
  if (!Number.isInteger(quantity)) {
    throw new Error(`Expected integer quantity, received: ${quantity}`);
  }
  return unitPriceKobo * quantity;
}

/**
 * Quick cash tender presets in kobo common in Nigeria.
 */
export const QUICK_CASH_AMOUNTS_KOBO: readonly Kobo[] = [
  100000, // ₦1,000
  200000, // ₦2,000
  500000, // ₦5,000
  1000000, // ₦10,000
  2000000, // ₦20,000
  5000000, // ₦50,000
];
