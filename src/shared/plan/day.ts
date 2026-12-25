/** Учебный день начинается в 04:00 по времени устройства (research.md R9). */
export const DAY_START_HOUR = 4;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/**
 * Ключ учебного дня `YYYY-MM-DD`.
 * `tzOffsetMinutes` — как у `Date#getTimezoneOffset()`: UTC минус местное время, в минутах.
 */
export function dayKey(at: Date, tzOffsetMinutes: number): string {
  return new Date(at.getTime() - tzOffsetMinutes * MINUTE - DAY_START_HOUR * HOUR).toISOString().slice(0, 10);
}

/** Момент начала учебного дня (04:00 местного времени) в UTC. */
export function dayStart(key: string, tzOffsetMinutes: number): Date {
  return new Date(Date.parse(`${key}T00:00:00Z`) + tzOffsetMinutes * MINUTE + DAY_START_HOUR * HOUR);
}

export function addDays(key: string, days: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}
