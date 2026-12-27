import { unintroduced } from '../../shared/plan/queue.ts';
import { newPerDayPace, runwayDays, runwayWarning } from '../../shared/plan/runway.ts';
import { days, learner, manifest, memory } from '../store/data.ts';
import { todayKey } from '../store/volume.ts';

/** Предупреждение, когда новых выражений меньше чем на две недели (FR-043). */
export function RunwayCard() {
  const m = manifest.value;
  if (!m) return null;
  const stage = learner.value?.currentStage ?? 1;
  const remaining = unintroduced(m, memory.value, Math.min(2, stage + 1) as 1 | 2).length;
  const pace = newPerDayPace(todayKey(), learner.value?.firstDay ?? null, days.value);
  const left = runwayDays(remaining, pace);
  if (!runwayWarning(left, remaining)) return null;
  return (
    <div class="ds-card ds-card--accent ds-columns__wide" role="status">
      {remaining === 0
        ? 'Новые выражения закончились — ждём следующую партию. Повторения продолжаются как обычно.'
        : `Новых выражений осталось примерно на ${left} дн. Скоро появится следующая партия.`}
    </div>
  );
}
