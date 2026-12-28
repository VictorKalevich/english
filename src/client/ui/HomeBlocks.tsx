import { dayKey } from '../../shared/plan/day.ts';
import { stageProgress, weekLoad } from '../../shared/plan/home.ts';
import { tzOffset } from '../device.ts';
import { days, learner, manifest, memory } from '../store/data.ts';
import { todayVolume } from '../store/volume.ts';
import { PORTION_SECONDS } from '../../shared/plan/queue.ts';
import { useLocation } from 'preact-iso';
import { plural } from './labels.ts';

const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

/** Сегодня сделано: порции, минуты, повторы и новые (FR-029). */
export function TodayCard() {
  const key = dayKey(new Date(), tzOffset());
  const today = days.value.find((d) => d.dayKey === key);
  const minutes = Math.round((today?.activeSeconds ?? 0) / 60);
  const answers = (today?.reviews ?? 0) + (today?.news ?? 0);
  return (
    <div class="ds-card ds-stack">
      <span class="ds-eyebrow">Сегодня</span>
      <div class="ds-stats">
        <div class="ds-stat">
          <span class="ds-stat__value">{today?.portions ?? 0}</span>
          <span class="ds-stat__label">{plural(today?.portions ?? 0, 'порция', 'порции', 'порций')}</span>
        </div>
        <div class="ds-stat">
          <span class="ds-stat__value">{minutes}</span>
          <span class="ds-stat__label">мин активно</span>
        </div>
        <div class="ds-stat">
          <span class="ds-stat__value">{answers}</span>
          <span class="ds-stat__label">{plural(answers, 'ответ', 'ответа', 'ответов')}</span>
        </div>
      </div>
      <VolumeLine done={today?.portions ?? 0} />
    </div>
  );
}

/** Рекомендация на день или калибровка (FR-024, FR-025). */
export function VolumeLine({ done }: { done: number }) {
  const volume = todayVolume();
  const portionMinutes = Math.round(PORTION_SECONDS / 60);
  if (volume.calibrating) {
    return (
      <p class="ds-text-sm ds-text-muted">
        Калибровка: день {volume.calibrationDay} из 14. Занимайтесь порциями по {portionMinutes} минут, сколько получится, — так
        программа узнает ваш реальный темп. Минимум — около 10 минут.
      </p>
    );
  }
  const recommended = volume.recommended!;
  return (
    <p class="ds-text-sm ds-text-muted">
      Рекомендация на сегодня: {recommended} {plural(recommended, 'порция', 'порции', 'порций')} (≈ {recommended * portionMinutes} мин),
      минимум — {volume.minimum} (≈ 10 мин).{done >= recommended ? ' Рекомендация выполнена!' : ''}
    </p>
  );
}

/** Повторы на 7 дней вперёд. */
export function WeekCard() {
  const m = manifest.value;
  if (!m) return null;
  const week = weekLoad(new Date(), tzOffset(), m, memory.value);
  const max = Math.max(1, ...week.map((d) => d.reviews));
  return (
    <div class="ds-card ds-stack">
      <span class="ds-eyebrow">Повторы на неделю</span>
      <div class="ds-week">
        {week.map((d, i) => (
          <div class={`ds-week__day${i === 0 ? ' ds-week__day--today' : ''}`}>
            <span class="ds-week__count">{d.reviews}</span>
            <div class="ds-week__bar">
              <div class="ds-week__fill" style={{ '--ds-week': `${Math.round((d.reviews / max) * 100)}%` }} />
            </div>
            <span>{i === 0 ? 'сег' : WEEKDAYS[new Date(`${d.dayKey}T12:00:00Z`).getUTCDay()]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Текущий этап и доля его ядра, которая держится в памяти. */
export function StageCard() {
  const { route } = useLocation();
  const m = manifest.value;
  if (!m) return null;
  const stageId = learner.value?.currentStage ?? 1;
  const stage = m.stages.find((s) => s.id === stageId);
  const progress = stageProgress(m, memory.value, stageId, stage?.gate.coreShare ?? 0.8);
  const percent = Math.round(progress.share * 100);
  return (
    <div class="ds-card ds-stack">
      <span class="ds-eyebrow">
        Этап {stageId}
        {stage ? ` · ${stage.title.ru}` : ''}
      </span>
      <div class="ds-row ds-row--between">
        <span class="ds-text-strong">Ядро держится в памяти: {percent}%</span>
        <span class="ds-text-sm ds-text-muted">
          {progress.held} из {progress.core}
        </span>
      </div>
      <div class="ds-progress">
        <div class="ds-progress__fill" style={{ '--ds-progress': `${percent}%` }} />
      </div>
      <span class="ds-text-sm ds-text-muted">
        {progress.toGate > 0
          ? `До контрольного задания: ещё ${progress.toGate} ${plural(progress.toGate, 'выражение', 'выражения', 'выражений')} ядра с интервалом от 3 недель`
          : 'Порог этапа достигнут — можно пройти контрольное задание'}
      </span>
      <div>
        <button class="ds-link-btn" type="button" onClick={() => route('/stage')}>
          Подробнее об этапе
        </button>
      </div>
    </div>
  );
}
