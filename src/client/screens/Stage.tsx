import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import type { SpeakingTask } from '../../shared/content/types.ts';
import { controlAvailable, stageProgress } from '../../shared/plan/home.ts';
import { interviewStep } from '../../shared/plan/queue.ts';
import { loadSpeakingTasks, recordControl } from '../session/engine.ts';
import { ensureData, learner, manifest, memory } from '../store/data.ts';
import { plural } from '../ui/labels.ts';
import { SpeakingCard } from '../ui/Speaking.tsx';
import { showToast } from '../ui/Toast.tsx';

/** Этап: доля ядра в памяти, порог и контрольное задание (история 6, FR-032). */
export function StageScreen() {
  const { route } = useLocation();
  const [control, setControl] = useState<SpeakingTask | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  useEffect(() => {
    ensureData()
      .then(async () => {
        const stage = manifest.value?.stages.find((s) => s.id === (learner.value?.currentStage ?? 1));
        if (!stage) return;
        setControl((await loadSpeakingTasks()).get(stage.gate.controlTaskId) ?? null);
      })
      .catch((error) => console.warn('Контрольное задание не загружено', error));
  }, []);

  const m = manifest.value;
  if (!m) return null;
  const stageId = learner.value?.currentStage ?? 1;
  const stage = m.stages.find((s) => s.id === stageId)!;
  const hasNext = m.stages.some((s) => s.id === stageId + 1);
  const progress = stageProgress(m, memory.value, stageId, stage.gate.coreShare);
  const available = controlAvailable(progress, stage.gate.coreShare);
  const percent = Math.round(progress.share * 100);
  const track = m.interview ?? [];
  const step = interviewStep(m, memory.value);
  const trackTopic = m.topics.find((topic) => topic.id === track[step]?.topic);

  const onResult = async (passed: boolean) => {
    await recordControl(control!, passed, startedAt!);
    await ensureData(true);
    setStartedAt(null);
    if (!passed) showToast('Ничего страшного — попробуй через несколько дней');
    else showToast(hasNext ? `Этап ${stageId + 1} открыт!` : `Этап ${stageId} пройден!`);
    if (passed) route('/');
  };

  if (startedAt !== null && control) {
    return (
      <main class="ds-page ds-stack">
        <SpeakingCard task={control} phrases={[]} onResult={(passed) => void onResult(passed)} />
        <button class="ds-link-btn" type="button" onClick={() => setStartedAt(null)}>
          Отменить
        </button>
      </main>
    );
  }

  return (
    <main class="ds-page ds-stack ds-stack--lg">
      <div class="ds-stack">
        <p class="ds-eyebrow">Этап {stageId}</p>
        <h1 class="ds-title">{stage.title.ru}</h1>
        <p class="ds-text-muted">{stage.summary.ru}</p>
      </div>
      <div class="ds-card ds-stack">
        <div class="ds-row ds-row--between">
          <span class="ds-text-strong">Главные выражения выучены: {percent}%</span>
          <span class="ds-text-sm ds-text-muted">
            {progress.held} из {progress.core}
          </span>
        </div>
        <div class="ds-progress">
          <div class="ds-progress__fill" style={{ '--ds-progress': `${percent}%` }} />
        </div>
        <p class="ds-text-sm ds-text-muted">
          Выражение выучено, когда его пора повторять не чаще раза в 3 недели или когда у него отмечено «Я это знаю».
          Контрольное задание открывается с {Math.round(stage.gate.coreShare * 100)}%.
        </p>
      </div>
      {available ? (
        <div class="ds-card ds-card--accent ds-stack">
          <span class="ds-eyebrow">Контрольное задание</span>
          <p>{control ? control.prompt.ru : 'Загружаем задание…'}</p>
          <button class="ds-btn ds-btn--block" type="button" disabled={!control} onClick={() => setStartedAt(Date.now())}>
            Пройти контрольное задание
          </button>
        </div>
      ) : (
        <div class="ds-card ds-stack">
          <span class="ds-eyebrow">До контрольного задания</span>
          <p>
            Осталось выучить {progress.toGate} {plural(progress.toGate, 'главное выражение', 'главных выражения', 'главных выражений')}. Потом
            контрольное задание откроется само.
          </p>
        </div>
      )}
      {track.length > 0 && (
        <div class="ds-card ds-stack">
          <span class="ds-eyebrow">Дорожка собеседований</span>
          {trackTopic ? (
            <div class="ds-row ds-row--between">
              <span class="ds-text-strong">Сейчас: {trackTopic.title.ru}</span>
              <span class="ds-text-sm ds-text-muted">
                тема {step + 1} из {track.length}
              </span>
            </div>
          ) : (
            <span class="ds-text-strong">Все темы пройдены</span>
          )}
          <p class="ds-text-sm ds-text-muted">
            {trackTopic
              ? 'Рассказ о себе, ответы на частые вопросы и рабочие истории. Это четверть новых выражений, и следующего этапа они не ждут.'
              : 'Выражения дорожки остаются в повторениях, а новые теперь берутся только из этапов.'}
          </p>
        </div>
      )}
      {!hasNext && (
        <p class="ds-text-sm ds-text-muted">Это последний этап в текущей партии контента. Следующий появится с новой партией.</p>
      )}
      <button class="ds-link-btn" type="button" onClick={() => route('/')}>
        На главный
      </button>
    </main>
  );
}
