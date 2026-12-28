import { useEffect, useRef, useState } from 'preact/hooks';
import type { ExerciseView } from '../../shared/content/exercise.ts';
import type { Item } from '../../shared/content/types.ts';
import type { Rating } from '../../shared/events.ts';
import { speak, speakingText, speechStatus } from '../speech/speak.ts';
import { Highlight } from './Highlight.tsx';
import { EXERCISE_LABEL, FIXED_INSTRUCTION, RATINGS, SHADOW_HINTS, WHY_LABEL } from './labels.ts';
import { bringIntoView } from './scroll.ts';

export function AudioButton({ text, label = 'Послушать' }: { text: string; label?: string }) {
  const playing = speakingText.value === text;
  return (
    <button class={`ds-audio-btn${playing ? ' ds-audio-btn--playing' : ''}`} type="button" onClick={() => void speak(text)}>
      <svg class="ds-audio-btn__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 5v14l11-7z" fill="currentColor" />
      </svg>
      {label}
    </button>
  );
}

/** Кнопка «По-русски»; `before` — что поставить перед ней в той же строке. */
export function RuToggle({ id, text, before }: { id: string; text: string; before?: preact.ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div class="ds-exercise__tools">
        {before}
        <button class="ds-toggle" type="button" aria-pressed={open} aria-controls={id} onClick={() => setOpen(!open)}>
          По-русски
        </button>
      </div>
      <p class="ds-exercise__translation" id={id} hidden={!open}>
        {text}
      </p>
    </>
  );
}

export interface ExerciseCardProps {
  /** Выражение; у личной карточки его нет. */
  item?: Item;
  view: ExerciseView;
  revealed: boolean;
  warmup?: boolean;
  /** Подпись вместо названия упражнения, например для проверки темы. */
  label?: string;
  /** Пояснение, зачем это задание; до показа ответа. */
  intro?: string;
  onReveal: () => void;
  onRate: (rating: Rating) => void;
  onSkip?: () => void;
  extra?: preact.ComponentChildren;
}

/** Карточка упражнения по витрине дизайн-системы: подсказка → «Показать ответ» → эталон и оценка. */
export function ExerciseCard({ item, view, revealed, warmup, label, intro, onReveal, onRate, onSkip, extra }: ExerciseCardProps) {
  const why = item ? WHY_LABEL[item.why] : { text: 'твоя фраза', className: 'ds-tag' };
  const isShadow = view.exercise === 'shadow';
  const isOwn = view.exercise === 'own';
  const answer = useRef<HTMLDivElement>(null);
  const noVoice = speechStatus.value === 'no-voice';
  // Строка про голос появляется позже ответа и сдвигает оценки вниз
  useEffect(() => {
    if (revealed) bringIntoView(answer.current, 'nearest');
  }, [revealed, noVoice]);
  return (
    <article class="ds-card ds-exercise">
      <div class="ds-exercise__meta">
        <span class="ds-eyebrow">{label ?? (warmup ? 'Разминка' : EXERCISE_LABEL[view.exercise])}</span>
        <span class={why.className}>{why.text}</span>
        {item && <span class="ds-level">{item.cefr}</span>}
      </div>
      {intro && !revealed && <p class="ds-text-sm ds-text-muted">{intro}</p>}
      <p class={FIXED_INSTRUCTION.has(view.exercise) ? 'ds-eyebrow' : 'ds-exercise__prompt'} lang="en">
        {view.prompt.en}
      </p>
      {isOwn && <p class="ds-text-sm ds-text-muted">Скажи с этим выражением:</p>}
      {view.source && (
        <p class="ds-exercise__answer-text" lang="en">
          {view.exercise === 'fix' ? <s>{view.source}</s> : isShadow || isOwn ? <Highlight text={view.source} forms={view.forms} /> : view.source}
        </p>
      )}
      <RuToggle id={`ru-${view.subjectId}-${view.exercise}`} text={view.prompt.ru} before={isShadow && <AudioButton text={view.answer} />} />
      {isShadow && view.rule && (
        <div class="ds-rule">
          <p lang="en">
            {view.rule.en}
          </p>
          <RuToggle id={`rule-${view.subjectId}`} text={view.rule.ru} />
        </div>
      )}
      {warmup ? (
        <button class="ds-btn ds-btn--block" type="button" onClick={onSkip}>
          Дальше
        </button>
      ) : !revealed ? (
        <button class="ds-btn ds-btn--block" type="button" onClick={onReveal}>
          {isShadow ? 'Повторил вслух' : 'Показать ответ'}
        </button>
      ) : (
        <>
          <div class="ds-stack" ref={answer}>
            <div class="ds-exercise__answer">
              {!isShadow && (
                <p class="ds-exercise__answer-text" lang="en">
                  <Highlight text={view.answer} forms={view.forms} />
                </p>
              )}
              {view.note && <p class="ds-exercise__note">{view.note}</p>}
              {view.mistake && (
                <p class="ds-exercise__note" lang="en">
                  {view.mistake.note.en}
                </p>
              )}
              {!isShadow && (
                <div>
                  <AudioButton text={view.answer} />
                </div>
              )}
              {noVoice && (
                <p class="ds-exercise__note">
                  В браузере нет американского голоса, поэтому ответ виден только текстом. Как это исправить — в «Настройках».
                </p>
              )}
            </div>
            {isShadow && (
              <p class="ds-text-sm">
                Оценивай не повтор, а само выражение <strong lang="en">{item?.form}</strong> — насколько оно тебе знакомо. Незнакомое
                вернётся уже в этом занятии, привычное — через несколько недель.
              </p>
            )}
            <div class="ds-rating" role="group" aria-label={isShadow ? 'Насколько знакомо выражение' : 'Оценка ответа'}>
              {RATINGS.map(({ rating, label, hint, modifier }) => (
                <button class={`ds-rating__btn ds-rating__btn--${modifier}`} type="button" aria-pressed="false" onClick={() => onRate(rating)}>
                  {label}
                  <span class="ds-rating__hint">{isShadow ? SHADOW_HINTS[rating] : hint}</span>
                  <span class="ds-rating__key ds-kbd">{rating}</span>
                </button>
              ))}
            </div>
          </div>
          {extra && <div class="ds-exercise__extra">{extra}</div>}
        </>
      )}
    </article>
  );
}
