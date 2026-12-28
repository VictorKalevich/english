import { useState } from 'preact/hooks';
import type { ErrorKind } from '../../shared/content/types.ts';
import { isPersonalId } from '../../shared/personal.ts';
import { current, itemTitle, leech, markKnown, reportOtherError, resolveLeech } from '../session/engine.ts';
import { sendReport, type ReportKind } from '../offline/reports.ts';
import { showToast } from './Toast.tsx';
import { manifest } from '../store/data.ts';
import { RuToggle } from './Exercise.tsx';
import { Sheet } from './Sheet.tsx';

const ERROR_KINDS: Array<{ kind: ErrorKind; label: string; hint: string }> = [
  { kind: 'article', label: 'Артикль', hint: 'a / an / the' },
  { kind: 'preposition', label: 'Предлог', hint: 'in, on, at, to…' },
  { kind: 'tense', label: 'Время глагола', hint: 'went / have gone…' },
  { kind: 'word_order', label: 'Порядок слов', hint: 'в вопросах и не только' },
  { kind: 'pronunciation', label: 'Произношение', hint: 'звук или ударение' },
  { kind: 'other', label: 'Другое', hint: 'просто отметить' },
];

const REPORT_KINDS: Array<{ kind: ReportKind; label: string }> = [
  { kind: 'unnatural', label: 'Неестественный английский' },
  { kind: 'translation', label: 'Ошибка в переводе' },
  { kind: 'unclear', label: 'Непонятное задание' },
  { kind: 'audio', label: 'Ошибка озвучки' },
  { kind: 'other', label: 'Другое' },
];

/** «Сообщить о проблеме» в задании (FR-012): вид проблемы и необязательный комментарий. */
export function ReportProblem({ subjectId }: { subjectId: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ReportKind>('unnatural');
  const [comment, setComment] = useState('');
  const submit = async () => {
    setOpen(false);
    await sendReport({ id: crypto.randomUUID(), subjectId, kind, comment: comment.trim() || undefined });
    setComment('');
    showToast('Спасибо! Сообщение сохранено');
  };
  return (
    <>
      <button class="ds-link-btn" type="button" onClick={() => setOpen(true)}>
        Сообщить о проблеме
      </button>
      {open && (
        <Sheet title="Что не так с заданием?" onClose={() => setOpen(false)}>
          <div class="ds-row ds-row--wrap">
            {REPORT_KINDS.map((option) => (
              <button class="ds-toggle" type="button" aria-pressed={kind === option.kind} onClick={() => setKind(option.kind)}>
                {option.label}
              </button>
            ))}
          </div>
          <label class="ds-field">
            <span class="ds-field__label">Комментарий (необязательно)</span>
            <textarea class="ds-textarea" maxLength={500} value={comment} onInput={(e) => setComment((e.target as HTMLTextAreaElement).value)} />
          </label>
          <button class="ds-btn ds-btn--block" type="button" onClick={() => void submit()}>
            Отправить
          </button>
        </Sheet>
      )}
    </>
  );
}

/** Кнопки под оценкой: «Другая ошибка» и «Я это знаю» (FR-011, FR-020). */
export function AnswerExtras() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button class="ds-link-btn" type="button" onClick={() => setOpen(true)}>
        Другая ошибка
      </button>
      <button class="ds-link-btn" type="button" onClick={() => void markKnown()}>
        Я это знаю
      </button>
      {current.value && !isPersonalId(current.value.task.subjectId) && <ReportProblem subjectId={current.value.task.subjectId} />}
      {open && (
        <Sheet title="Где была ошибка?" onClose={() => setOpen(false)}>
          <p class="ds-text-sm ds-text-muted">Текущее выражение это не затронет — на ошибку придёт отдельное упражнение.</p>
          <ul class="ds-card ds-card--flush ds-list">
            {ERROR_KINDS.map(({ kind, label, hint }) => (
              <li class="ds-list__item">
                <button
                  class="ds-link-btn ds-grow"
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    void reportOtherError(kind);
                  }}
                >
                  {label}
                </button>
                <span class="ds-list__meta">{hint}</span>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}

/** Шесть раз «Не вспомнил»: выучить заново или отложить (FR-021). */
export function LeechSheet() {
  const id = leech.value;
  if (!id) return null;
  return (
    <Sheet title="Это выражение не даётся" onClose={() => void resolveLeech('keep')}>
      <p class="ds-text-muted">
        «<span lang="en">{itemTitle(id)}</span>» уже шесть раз не вспомнилось. Можно начать заново с другим примером или отложить
        на месяц.
      </p>
      <button class="ds-btn ds-btn--block" type="button" onClick={() => void resolveLeech('relearn')}>
        Выучить заново
      </button>
      <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => void resolveLeech('postpone')}>
        Отложить на 30 дней
      </button>
      <button class="ds-btn ds-btn--ghost ds-btn--block" type="button" onClick={() => void resolveLeech('keep')}>
        Продолжить как есть
      </button>
    </Sheet>
  );
}

/** Тема проверки и новых выражений; `open` — сразу показать, что ученик сможет сказать после неё (FR-019, принцип II). */
export function TopicLine({ topicId, open: opened = false }: { topicId: string; open?: boolean }) {
  const [open, setOpen] = useState(opened);
  const topic = manifest.value?.topics.find((t) => t.id === topicId);
  if (!topic) return null;
  return (
    <div class="ds-topic">
      <div class="ds-topic__head">
        <span class="ds-eyebrow">Тема</span>
        <p class="ds-text-strong ds-grow" lang="en">
          {topic.title.en}
        </p>
        <button class="ds-link-btn" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Свернуть' : 'О теме'}
        </button>
      </div>
      {open && (
        <>
          <p class="ds-text-sm" lang="en">
            {topic.benefit.en}
          </p>
          <RuToggle id={`topic-${topic.id}`} text={`${topic.title.ru}. ${topic.benefit.ru}`} />
        </>
      )}
    </div>
  );
}
