import { useEffect } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { PORTION_SECONDS } from '../../shared/plan/queue.ts';
import { continuePortion, current, finish, leech, phase, rate, reveal, session, skip, start } from '../session/engine.ts';
import { useSessionKeys } from '../session/keyboard.ts';
import { isPersonalId } from '../../shared/personal.ts';
import { checkPosition } from '../../shared/plan/session.ts';
import { ExerciseCard } from '../ui/Exercise.tsx';
import { SpeakingCard } from '../ui/Speaking.tsx';
import { SyncBadge } from '../ui/SyncBadge.tsx';
import { AnswerExtras, LeechSheet, ReportProblem, TopicLine } from '../ui/SessionExtras.tsx';
import { VolumeLine } from '../ui/HomeBlocks.tsx';
import { NextSessionCard } from '../ui/NextSessionCard.tsx';
import { todayDone } from '../store/volume.ts';
import { Summary } from './Summary.tsx';

function PortionHeader() {
  const s = session.value;
  if (!s) return null;
  const share = Math.min(100, Math.round((s.portionSeconds / PORTION_SECONDS) * 100));
  return (
    <div class="ds-portion">
      <div class="ds-portions" aria-label={`Порция ${s.portionNo}`}>
        {Array.from({ length: s.portionNo }, (_, i) => (
          <span class={`ds-portions__dot${i + 1 < s.portionNo ? ' ds-portions__dot--done' : ' ds-portions__dot--current'}`} />
        ))}
      </div>
      <span class="ds-portion__label ds-row">
        <SyncBadge />
        <span class="ds-text-sm ds-text-muted">Порция {s.portionNo}</span>
      </span>
      <div class="ds-progress">
        <div class="ds-progress__fill" style={{ '--ds-progress': `${share}%` }} />
      </div>
    </div>
  );
}

export function SessionScreen() {
  const { route, query } = useLocation();
  useEffect(() => {
    if (query.minimal === '1') void start({ minimal: true });
    else if (phase.value === 'idle' || phase.value === 'finished' || phase.value === 'empty' || phase.value === 'error') void start();
  }, []);

  const c = current.value;
  // Новое задание, конец порции и итог открываются с начала, а не там, где остановилась прокрутка
  useEffect(() => window.scrollTo(0, 0), [phase.value, c?.shownAt]);
  useSessionKeys({
    onRate: c?.revealed && c.task.kind !== 'warmup' && c.task.kind !== 'speaking' && !leech.value ? (r) => void rate(r) : undefined,
    onReveal: c && !c.revealed ? (c.task.kind === 'warmup' ? () => void skip() : reveal) : undefined,
  });

  if (phase.value === 'loading' || phase.value === 'idle') {
    return (
      <main class="ds-page ds-stack" aria-busy="true">
        <div class="ds-skeleton" />
        <div class="ds-skeleton" />
      </main>
    );
  }

  if (phase.value === 'error') {
    return (
      <main class="ds-page ds-stack">
        <div class="ds-card ds-empty" role="alert">
          <p class="ds-empty__title">Не получилось собрать занятие</p>
          <p class="ds-text-sm">Тексты этих заданий ещё не загружены на устройство — нужна сеть.</p>
        </div>
        <button class="ds-btn ds-btn--block" type="button" onClick={() => void start({ minimal: query.minimal === '1' })}>
          Попробовать ещё раз
        </button>
        <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => route('/')}>
          На главный
        </button>
      </main>
    );
  }

  if (phase.value === 'empty' && query.minimal === '1') {
    const startFull = () => {
      route('/session', true);
      void start();
    };
    return (
      <main class="ds-page ds-stack">
        <div class="ds-card ds-empty">
          <p class="ds-empty__title">Повторов и новых на сегодня нет</p>
          <p class="ds-text-sm">
            Выученное пока держится в памяти, а новые выражения на сегодня закончились. Говорение — в обычном занятии.
          </p>
        </div>
        <NextSessionCard />
        <button class="ds-btn ds-btn--block" type="button" onClick={startFull}>
          Начать обычное занятие
        </button>
        <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => route('/')}>
          На главный
        </button>
      </main>
    );
  }

  if (phase.value === 'empty') {
    return (
      <main class="ds-page ds-stack">
        <div class="ds-card ds-empty">
          <p class="ds-empty__title">На сегодня всё</p>
          <p class="ds-text-sm">Повторять пока нечего, новые выражения на сегодня закончились.</p>
        </div>
        <button class="ds-btn ds-btn--block" type="button" onClick={() => route('/')}>
          На главный
        </button>
      </main>
    );
  }

  if (phase.value === 'finished') return <Summary />;

  if (phase.value === 'portion-end') {
    return (
      <main class="ds-page ds-stack ds-stack--lg">
        <PortionHeader />
        <div class="ds-card ds-stack">
          <h1 class="ds-title">Порция готова</h1>
          <p class="ds-text-muted">Все ответы сохранены. Ещё порцию? Это 5–7 минут — а можно остановиться.</p>
          <VolumeLine done={(todayDone()?.portions ?? 0)} />
        </div>
        <button class="ds-btn ds-btn--block" type="button" onClick={continuePortion}>
          Ещё порцию
        </button>
        <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => void finish()}>
          Закончить
        </button>
      </main>
    );
  }

  if (!c) return null;
  const check = checkPosition(session.value!);
  const own = isPersonalId(c.task.subjectId);
  const withTopic = !own && (check !== null || c.task.kind === 'new');
  return (
    <>
      <main class="ds-page ds-page--wide ds-stack">
        <div class={`ds-session-head${withTopic ? ' ds-session-head--topic' : ''}`}>
          <PortionHeader />
          {withTopic && <TopicLine key={`${c.task.topicId}-${check?.number === 1}`} topicId={c.task.topicId} open={check?.number === 1} />}
        </div>
        {c.speaking ? (
          <SpeakingCard key={c.shownAt} task={c.speaking} phrases={c.phrases ?? []} onRate={(r) => void rate(r)} />
        ) : (
          <ExerciseCard
            key={`${c.task.subjectId}-${c.shownAt}`}
            item={c.item}
            view={c.view!}
            revealed={c.revealed}
            warmup={c.task.kind === 'warmup'}
            label={check ? `Проверка темы · ${check.number} из ${check.total}` : undefined}
            intro={
              check?.number === 1
                ? 'Знаешь всё на «Легко» — тему пропустим. Не знаешь — жми «Не вспомнил», это нормально.'
                : own && c.task.kind === 'new'
                  ? 'Эту фразу поправил Claude в твоём рассказе. Скажи её правильно.'
                  : undefined
            }
            onReveal={reveal}
            onRate={(r) => void rate(r)}
            onSkip={() => void skip()}
            extra={check ? <ReportProblem subjectId={c.task.subjectId} /> : <AnswerExtras />}
          />
        )}
        <LeechSheet />
      </main>
      <div class="ds-dock">
        <button class="ds-link-btn" type="button" onClick={() => void finish()}>
          Закончить на сегодня
        </button>
      </div>
    </>
  );
}
