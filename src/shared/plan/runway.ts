import type { StudyDay } from '../api.ts';
import { addDays, daysBetween } from './day.ts';

export const RUNWAY_WARNING_DAYS = 14;
const WINDOW = 14;

/** Средний темп новых выражений в день за последние 14 дней (или с первого дня, если он ближе). */
export function newPerDayPace(today: string, firstDay: string | null, days: StudyDay[]): number {
  if (!firstDay) return 0;
  const span = Math.min(WINDOW, Math.max(1, daysBetween(firstDay, today)));
  const from = addDays(today, -span);
  const total = days.filter((d) => d.dayKey >= from && d.dayKey < today).reduce((sum, d) => sum + d.news, 0);
  return total / span;
}

/** На сколько дней хватит невведённых выражений при текущем темпе; `null` — темпа ещё нет (FR-043). */
export function runwayDays(remaining: number, pace: number): number | null {
  if (pace <= 0) return null;
  return Math.floor(remaining / pace);
}

export function runwayWarning(days: number | null, remaining: number): boolean {
  return remaining === 0 || (days !== null && days < RUNWAY_WARNING_DAYS);
}
