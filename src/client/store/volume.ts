import { dayKey } from '../../shared/plan/day.ts';
import { weekLoad } from '../../shared/plan/home.ts';
import { dueToday } from '../../shared/plan/queue.ts';
import { dayLimits, recommendVolume, type DayLimits, type Volume } from '../../shared/plan/volume.ts';
import type { Schedulers } from '../../shared/srs/scheduler.ts';
import { tzOffset } from '../device.ts';
import { days, learner, manifest, memory, unsentNews } from './data.ts';

export function todayKey(): string {
  return dayKey(new Date(), tzOffset());
}

/** Объём на сегодня по истории ученика (FR-024). */
export function todayVolume(): Volume {
  return recommendVolume(todayKey(), learner.value?.firstDay ?? null, days.value);
}

export function todayDone() {
  return days.value.find((d) => d.dayKey === todayKey());
}

/** Пределы сегодняшнего дня: повторы и новые (FR-022, FR-026). */
export function todayLimits(schedulers: Schedulers): DayLimits {
  const m = manifest.value!;
  const now = new Date();
  const due = dueToday({ now, tzOffset: tzOffset(), manifest: m, states: memory.value, schedulers }).length;
  const week = weekLoad(now, tzOffset(), m, memory.value);
  const average = week.reduce((sum, d) => sum + d.reviews, 0) / week.length;
  return dayLimits(todayVolume(), due, average, (todayDone()?.news ?? 0) + unsentNews((at) => dayKey(at, tzOffset()) === todayKey()));
}
