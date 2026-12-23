/**
 * SQLite writes `datetime('now')` as "2026-01-31 23:05:00", in UTC and without
 * saying so. JavaScript reads that text as local time, which shifts the hour, and
 * the day around midnight.
 */
export function parseDbDate(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(" ", "T")}Z` : value);
}

/** The day on the user's calendar, as "2026-01-31". */
export function localDay(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
