import { useEffect, useRef, useState } from 'preact/hooks';
import type { SpeakingTask } from '../../shared/content/types.ts';
import type { Rating } from '../../shared/events.ts';
import { checklistRating } from '../../shared/plan/speaking.ts';
import { AudioButton, RuToggle } from './Exercise.tsx';
import { EXERCISE_LABEL } from './labels.ts';
import { bringIntoView } from './scroll.ts';

const format = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

/** Темы контрольного задания: часть подсказки после двоеточия, через «;». */
export function controlTopics(task: SpeakingTask): string[] {
  const list = task.prompt.en.split(':').slice(1).join(':');
  const topics = list
    .split(';')
    .map((t) => t.trim().replace(/\.$/, ''))
    .filter(Boolean);
  return topics.length === task.seconds.length ? topics : [];
}

function Timer({ seconds, label, onDone }: { seconds: number; label: string; onDone: () => void }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      const remaining = seconds - Math.floor((Date.now() - started) / 1000);
      setLeft(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        onDone();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [seconds]);
  const share = Math.min(100, Math.round(((seconds - left) / seconds) * 100));
  return (
    <div class={`ds-card ds-timer${left <= 10 ? ' ds-timer--warning' : ''}`} role="timer" aria-live="off">
      <span class="ds-text-sm ds-text-muted">{label}</span>
      <span class="ds-timer__value">{format(left)}</span>
      <div class="ds-progress">
        <div class="ds-progress__fill" style={{ '--ds-progress': `${share}%` }} />
      </div>
    </div>
  );
}

function Checklist({ items, checked, onToggle }: { items: SpeakingTask['checklist']; checked: boolean[]; onToggle: (index: number) => void }) {
  if (!items.length) return null;
  return (
    <ul class="ds-checklist">
      {items.map((item, i) => (
        <li>
          <button
            class="ds-checklist__item"
            type="button"
            role="checkbox"
            aria-checked={checked[i]}
            onClick={() => onToggle(i)}
          >
            <span class="ds-checklist__mark" />
            <span>
              <span lang="en">{item.en}</span> <span class="ds-text-muted">— {item.ru}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export interface SpeakingCardProps {
  task: SpeakingTask;
  /** Формы опорных выражений. */
  phrases: string[];
  onRate?: (rating: Rating) => void;
  /** Контрольное задание этапа: вместо оценки по чек-листу — «пройдено / не пройдено». */
  onResult?: (passed: boolean) => void;
}

type Step = { kind: 'intro' } | { kind: 'round'; index: number } | { kind: 'between'; next: number } | { kind: 'review' };

/** Говорение: монолог 3/2/1, вопрос с таймером или контрольное задание, затем чек-лист и образец; оценка считается по отмеченным пунктам (FR-031). */
export function SpeakingCard({ task, phrases, onRate, onResult }: SpeakingCardProps) {
  const [step, setStep] = useState<Step>({ kind: 'intro' });
  const [checked, setChecked] = useState<boolean[]>(() => task.checklist.map(() => false));
  const review = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step.kind === 'review') bringIntoView(review.current, 'start');
  }, [step.kind]);
  const rounds = task.seconds;
  const topics = task.format === 'stage_control' ? controlTopics(task) : [];
  const finishRound = (index: number) => setStep(index + 1 < rounds.length ? { kind: 'between', next: index + 1 } : { kind: 'review' });
  const roundLabel = (index: number) =>
    task.format === 'monologue_321'
      ? `Круг ${index + 1} из ${rounds.length}${index ? ' — то же самое, быстрее' : ''}`
      : task.format === 'stage_control'
        ? `Тема ${index + 1} из ${rounds.length}${topics[index] ? `: ${topics[index]}` : ''}`
        : 'Ответ';

  return (
    <article class="ds-card ds-exercise">
      <div class="ds-exercise__meta">
        <span class="ds-eyebrow">{EXERCISE_LABEL[task.format]}</span>
      </div>
      <p class="ds-exercise__prompt" lang="en">
        {task.topic.en}
      </p>
      <p lang="en">{task.prompt.en}</p>
      <RuToggle id={`speaking-${task.id}`} text={`${task.topic.ru}. ${task.prompt.ru}`} />
      {phrases.length > 0 && step.kind !== 'review' && (
        <p class="ds-text-sm ds-text-muted">
          Опорные выражения: <span lang="en">{phrases.join(' · ')}</span>
        </p>
      )}

      {step.kind === 'intro' && (
        <button class="ds-btn ds-btn--block" type="button" onClick={() => setStep({ kind: 'round', index: 0 })}>
          Начать · {format(rounds[0]!)}
        </button>
      )}
      {step.kind === 'round' && (
        <div class="ds-stack">
          <Timer key={step.index} seconds={rounds[step.index]!} label={roundLabel(step.index)} onDone={() => finishRound(step.index)} />
          <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => finishRound(step.index)}>
            Закончить раньше
          </button>
        </div>
      )}
      {step.kind === 'between' && (
        <button class="ds-btn ds-btn--block" type="button" onClick={() => setStep({ kind: 'round', index: step.next })}>
          {roundLabel(step.next)} · {format(rounds[step.next]!)}
        </button>
      )}
      {step.kind === 'review' && (
        <div class="ds-stack" ref={review}>
          {!onResult && (
            <p class="ds-text-sm ds-text-muted">Отметь, что получилось. Чем меньше отметок, тем раньше задание вернётся.</p>
          )}
          <Checklist items={task.checklist} checked={checked} onToggle={(i) => setChecked(checked.map((v, j) => (j === i ? !v : v)))} />
          <div class="ds-exercise__answer">
            <div class="ds-row ds-row--between">
              <p class="ds-exercise__note">Образец ответа</p>
              <AudioButton text={task.model} />
            </div>
            <p lang="en">{task.model}</p>
            {phrases.length > 0 && (
              <p class="ds-exercise__note">
                Опорные выражения: <span lang="en">{phrases.join(' · ')}</span>
              </p>
            )}
          </div>
          {onResult ? (
            <div class="ds-stack">
              <button class="ds-btn ds-btn--block" type="button" onClick={() => onResult(true)}>
                Пройдено
              </button>
              <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => onResult(false)}>
                Пока не получилось
              </button>
            </div>
          ) : (
            <button class="ds-btn ds-btn--block" type="button" onClick={() => onRate?.(checklistRating(checked.filter(Boolean).length, checked.length))}>
              Далее
            </button>
          )}
        </div>
      )}
    </article>
  );
}
