/**
 * Date & day-boundary helpers anchored to Africa/Lagos (WAT, UTC+1, no DST).
 */

export const SHOP_TIMEZONE = "Africa/Lagos";
export const LAGOS_UTC_OFFSET_MS = 60 * 60 * 1000; // UTC+1, no daylight saving time

const lagosDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: SHOP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const lagosReceiptFormatter = new Intl.DateTimeFormat("en-NG", {
  timeZone: SHOP_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const lagosTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  timeZone: SHOP_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/**
 * Returns the `yyyy-mm-dd` day key in Africa/Lagos timezone.
 */
export function getLagosDateKey(date: Date = new Date()): string {
  const parts = lagosDateKeyFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Returns UTC start/end Date bounds for a `yyyy-mm-dd` day key in Africa/Lagos.
 * Africa/Lagos is fixed at UTC+1 year-round (no DST).
 */
export function getLagosDayBounds(dayKey: string): { start: Date; end: Date } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) {
    throw new Error(`Invalid dayKey "${dayKey}". Expected yyyy-mm-dd.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const startUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - LAGOS_UTC_OFFSET_MS;
  const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000 - 1;
  return {
    start: new Date(startUtcMs),
    end: new Date(endUtcMs),
  };
}

/**
 * Lists inclusive `yyyy-mm-dd` keys from `startDayKey` to `endDayKey`.
 */
export function listDayKeysInRange(startDayKey: string, endDayKey: string): string[] {
  const { start } = getLagosDayBounds(startDayKey);
  const { start: endStart } = getLagosDayBounds(endDayKey);
  if (start.getTime() > endStart.getTime()) {
    throw new Error(`startDayKey (${startDayKey}) cannot be after endDayKey (${endDayKey})`);
  }

  const keys: string[] = [];
  let cursorMs = start.getTime();
  while (cursorMs <= endStart.getTime()) {
    keys.push(getLagosDateKey(new Date(cursorMs)));
    cursorMs += 24 * 60 * 60 * 1000;
  }
  return keys;
}

export function formatReceiptDateTime(date: Date): string {
  return lagosReceiptFormatter.format(date);
}

export function formatLagosTime(date: Date): string {
  return lagosTimeFormatter.format(date);
}
