import type { Rating } from '../events.ts';

/** Оценка говорения по чек-листу: выполнено всё — 4, каждый пропущенный пункт — на ступень ниже, ни одного — 1 (FR-031). */
export function checklistRating(checked: number, total: number): Rating {
  if (checked <= 0) return 1;
  return Math.max(1, 4 - (total - checked)) as Rating;
}
