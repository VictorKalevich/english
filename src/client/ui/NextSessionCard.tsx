import { nextSession } from '../../shared/plan/home.ts';
import { unintroduced } from '../../shared/plan/queue.ts';
import { tzOffset } from '../device.ts';
import { learner, manifest, memory, schedulersSync } from '../store/data.ts';
import { todayLimits, todayVolume } from '../store/volume.ts';
import { dayLabel, plural } from './labels.ts';

/** «Следующее занятие»: всегда отвечает, когда прийти снова (FR-028, SC-005). */
export function NextSessionCard() {
  const m = manifest.value;
  const schedulers = schedulersSync();
  if (!m || !schedulers) return null;
  const hasUnintroduced = unintroduced(m, memory.value, learner.value?.currentStage ?? 1).length > 0;
  const next = nextSession({
    now: new Date(),
    tzOffset: tzOffset(),
    manifest: m,
    states: memory.value,
    newLeftToday: todayLimits(schedulers).newAllowance,
    newPerDay: todayVolume().newPerDay,
    hasUnintroduced,
  });
  const when = next.when === 'today' ? 'Сегодня' : next.when === 'tomorrow' ? 'Завтра' : dayLabel(next.dayKey);
  const parts = [
    next.reviews > 0 ? `≈ ${next.reviews} ${plural(next.reviews, 'повтор', 'повтора', 'повторов')}` : null,
    next.news > 0 ? `${next.news} ${plural(next.news, 'новое', 'новых', 'новых')}` : null,
  ].filter(Boolean);
  return (
    <div class="ds-card ds-card--accent ds-next">
      <span class="ds-eyebrow">Следующее занятие</span>
      <span class="ds-next__when">{when}</span>
      <span class="ds-text-sm">
        {parts.length ? `${parts.join(' и ')} · около ${next.minutes} мин` : 'Новых выражений пока нет — ждём следующую партию'}
      </span>
    </div>
  );
}
