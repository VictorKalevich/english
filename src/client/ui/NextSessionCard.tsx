import type { ComponentChildren } from 'preact';
import { nextSession } from '../../shared/plan/home.ts';
import { tzOffset } from '../device.ts';
import { learner, manifest, memory, schedulersSync } from '../store/data.ts';
import { todayLimits, todayVolume } from '../store/volume.ts';
import { dayLabel, plural } from './labels.ts';

const LIST = new Intl.ListFormat('ru');

/** «Следующее занятие»: всегда отвечает, когда прийти снова (FR-028, SC-005); `children` — кнопки начала на главном. */
export function NextSessionCard({ children }: { children?: ComponentChildren }) {
  const m = manifest.value;
  const schedulers = schedulersSync();
  if (!m || !schedulers) return null;
  const limits = todayLimits(schedulers);
  const next = nextSession({
    now: new Date(),
    tzOffset: tzOffset(),
    manifest: m,
    states: memory.value,
    schedulers,
    currentStage: learner.value?.currentStage ?? 1,
    maxReviews: limits.maxReviews,
    newLeftToday: limits.newAllowance,
    newPerDay: todayVolume().newPerDay,
  });
  const when = next.when === 'today' ? 'Сегодня' : next.when === 'tomorrow' ? 'Завтра' : dayLabel(next.dayKey);
  const parts = [
    next.reviews > 0 && `≈ ${next.reviews} ${plural(next.reviews, 'повтор', 'повтора', 'повторов')}`,
    next.news > 0 && `${next.news} ${plural(next.news, 'новое', 'новых', 'новых')}`,
  ].filter((part) => part !== false);
  if (parts.length && next.speaking) parts.push('говорение');
  return (
    <div class="ds-card ds-card--accent ds-next">
      <span class="ds-eyebrow">Следующее занятие</span>
      <span class="ds-next__when">{when}</span>
      <span class="ds-text-sm">
        {parts.length ? `${LIST.format(parts)} · около ${next.minutes} мин` : 'Новых выражений пока нет — ждём следующую партию'}
      </span>
      {children && <div class="ds-next__actions">{children}</div>}
    </div>
  );
}
