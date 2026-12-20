import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import type { SpeakingTask } from '../../shared/content/types.ts';
import { controlAvailable, stageProgress } from '../../shared/plan/home.ts';
import { loadSpeakingTasks, recordControl } from '../session/engine.ts';
import { ensureData, learner, manifest, memory } from '../store/data.ts';
import { plural } from '../ui/labels.ts';
import { SpeakingCard } from '../ui/Speaking.tsx';
import { showToast } from '../ui/Toast.tsx';

/** Этап: доля ядра в памяти, порог и контрольное задание (история 6, FR-032). */
export function StageScreen() {
  const { route } = useLocation();
  const [control, setControl] = useState<SpeakingTask | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    void ensureData().then(async () => {
      const stage = manifest.value?.stages.find((s) => s.id === (learner.value?.currentStage ?? 1));
      if (!stage) return;
      setControl((await loadSpeakingTasks()).get(stage.gate.controlTaskId) ?? null);
    });
  }, []);

  const m = manifest.value;
  if (!m) return null;
  const stageId = learner.value?.currentStage ?? 1;
  const stage = m.stages.find((s) => s.id === stageId)!;
  const hasNext = m.stages.some((s) => s.id === stageId + 1);
  const progress = stageProgress(m, memory.value, stageId, stage.gate.coreShare);
  const available = controlAvailable(progress, stage.gate.coreShare) && hasNext;
  const percent = Math.round(progress.share * 100);

  const onResult = async (passed: boolean) => {
    await recordControl(control!.id, passed);
    await ensureData(true);
    setRunning(false);
    showToast(passed ? `Этап ${stageId + 1} открыт!` : 'Ничего страшного — попробуйте через несколько дней');
    if (passed) route('/');
  };

  if (running && control) {
    return (
      <main class="ds-page ds-stack">
        <SpeakingCard task={control} phrases={[]} onResult={(passed) => void onResult(passed)} />
        <button class="ds-link-btn" type="button" onClick={() => setRunning(false)}>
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
          <span class="ds-text-strong">Ядро держится в памяти: {percent}%</span>
          <span class="ds-text-sm ds-text-muted">
            {progress.held} из {progress.core}
          </span>
        </div>
        <div class="ds-progress">
          <div class="ds-progress__fill" style={{ '--ds-progress': `${percent}%` }} />
        </div>
        <p class="ds-text-sm ds-text-muted">
          Выражение держится в памяти, когда интервал его повтора — 3 недели и больше или когда вы отметили «Я это знаю».
          Порог этапа — {Math.round(stage.gate.coreShare * 100)}% ядра.
        </p>
      </div>
      {!hasNext ? (
        <div class="ds-card ds-empty">
          <p class="ds-empty__title">Это последний этап в текущей партии контента</p>
          <p class="ds-text-sm">Следующий этап появится с новой партией.</p>
        </div>
      ) : available ? (
        <div class="ds-card ds-card--accent ds-stack">
          <span class="ds-eyebrow">Контрольное задание</span>
          <p>{control ? control.prompt.ru : 'Загружаем задание…'}</p>
          <button class="ds-btn ds-btn--block" type="button" disabled={!control} onClick={() => setRunning(true)}>
            Пройти контрольное задание
          </button>
        </div>
      ) : (
        <div class="ds-card ds-stack">
          <span class="ds-eyebrow">До контрольного задания</span>
          <p>
            Ещё {progress.toGate} {plural(progress.toGate, 'выражение', 'выражения', 'выражений')} ядра должны закрепиться. Контрольное
            задание откроется, когда порог будет достигнут.
          </p>
        </div>
      )}
      <button class="ds-link-btn" type="button" onClick={() => route('/')}>
        На главный
      </button>
    </main>
  );
}
