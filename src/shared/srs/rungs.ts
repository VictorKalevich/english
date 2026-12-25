/** Ступени упражнений: 1 знакомство, 2 закрепление, 3 перенос, 4 свободное использование. */
export type Rung = 1 | 2 | 3 | 4;

export const HELD_INTERVAL_DAYS = 21;

export function rungFromInterval(days: number): Rung {
  if (days >= HELD_INTERVAL_DAYS) return 4;
  if (days >= 7) return 3;
  return 2;
}

/** Ступень после ответа (data-model.md, memory_state.rung). */
export function nextRung(rung: Rung, rating: number, intervalDays: number): Rung {
  if (rating === 1) return Math.max(1, rung - 1) as Rung;
  return Math.max(rung, Math.min(rungFromInterval(intervalDays), rung + 1)) as Rung;
}
