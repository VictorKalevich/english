import type { StudyDay } from '../api.ts';
import { addDays, daysBetween } from './day.ts';
import { PORTION_SECONDS, TASK_SECONDS } from './queue.ts';

export const CALIBRATION_DAYS = 14;
/** Минимальный день — около 10 минут, то есть две порции (FR-025). */
export const MIN_PORTIONS = 2;
export const MAX_PORTIONS = 12;
export const DEFAULT_NEW_PER_DAY = 8;
export const MAX_NEW_PER_DAY = 20;
export const MIN_DAY_REVIEWS = Math.floor((MIN_PORTIONS * PORTION_SECONDS) / TASK_SECONDS.review);
/** Если повторов меньше чем на 10 минут, минимальный день добирается новыми до этого времени (FR-025). */
export const MIN_DAY_FILL_SECONDS = 10 * 60;
export const REVIEWS_PER_PORTION = Math.floor(PORTION_SECONDS / TASK_SECONDS.review);

export interface Volume {
  calibrating: boolean;
  /** День калибровки 1–14; `null` после неё. */
  calibrationDay: number | null;
  /** Рекомендация в порциях; `null` в калибровке (FR-024). */
  recommended: number | null;
  minimum: number;
  newPerDay: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/**
 * Объём на день по последним 14 дням (research.md R9): в калибровке рекомендации нет; затем начальная рекомендация —
 * медиана порций в учебные дни, дальше ±1 порция по доле дней, когда рекомендация выполнялась (≥ 70% / < 50%).
 */
export function recommendVolume(today: string, firstDay: string | null, days: StudyDay[]): Volume {
  const age = firstDay ? daysBetween(firstDay, today) : 0;
  if (!firstDay || age < CALIBRATION_DAYS) {
    return { calibrating: true, calibrationDay: age + 1, recommended: null, minimum: MIN_PORTIONS, newPerDay: DEFAULT_NEW_PER_DAY };
  }
  const from = addDays(today, -CALIBRATION_DAYS);
  const window = days.filter((d) => d.dayKey >= from && d.dayKey < today);
  const studied = window.filter((d) => d.portions > 0);
  const withRecommendation = window.filter((d) => d.recommendedPortions !== null).sort((a, b) => a.dayKey.localeCompare(b.dayKey));

  let recommended: number;
  if (withRecommendation.length === 0) {
    recommended = studied.length ? median(studied.map((d) => d.portions)) : MIN_PORTIONS;
  } else {
    const previous = withRecommendation.at(-1)!.recommendedPortions!;
    const judged = withRecommendation.filter((d) => d.portions > 0 || d.minimal);
    const met = judged.filter((d) => d.portions >= d.recommendedPortions!).length;
    const share = judged.length ? met / judged.length : 0;
    recommended = share >= 0.7 ? previous + 1 : share < 0.5 ? previous - 1 : previous;
  }
  recommended = clamp(recommended, MIN_PORTIONS, MAX_PORTIONS);
  return {
    calibrating: false,
    calibrationDay: null,
    recommended,
    minimum: MIN_PORTIONS,
    newPerDay: clamp(Math.round((DEFAULT_NEW_PER_DAY * recommended) / 4), 0, MAX_NEW_PER_DAY),
  };
}

export interface DayLimits {
  maxReviews: number;
  newAllowance: number;
}

/**
 * Пределы дня (FR-022, FR-026): повторов — не больше дневной ёмкости (долг уходит на следующие дни); новые ждут,
 * пока долг больше дневного объёма, и уменьшаются, если повторов на неделю вперёд больше ёмкости.
 */
export function dayLimits(volume: Volume, dueToday: number, weekAverage: number, newDoneToday: number): DayLimits {
  const capacity = (volume.recommended ?? 4) * REVIEWS_PER_PORTION;
  const maxReviews = capacity;
  if (dueToday > capacity) return { maxReviews, newAllowance: 0 };
  const scale = weekAverage > capacity ? capacity / weekAverage : 1;
  return { maxReviews, newAllowance: Math.max(0, Math.floor(volume.newPerDay * scale) - newDoneToday) };
}
