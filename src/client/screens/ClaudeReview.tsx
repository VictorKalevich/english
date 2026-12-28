import { useEffect, useMemo, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import type { CardsResponse } from '../../shared/api.ts';
import { claudePrompt, pairKey, parseReview, phrasesOfDay, speakingOfDay } from '../../shared/claude.ts';
import { pickSpeaking } from '../../shared/plan/queue.ts';
import type { PersonalCard } from '../../shared/personal.ts';
import { api, ApiError } from '../api/client.ts';
import { loadItems } from '../content/loader.ts';
import { tzOffset } from '../device.ts';
import { flushWithin } from '../offline/sync.ts';
import { loadSpeakingTasks } from '../session/engine.ts';
import { applyCards, cards, ensureData, learner, manifest, memory } from '../store/data.ts';
import { todayKey } from '../store/volume.ts';
import { plural } from '../ui/labels.ts';
import { showToast } from '../ui/Toast.tsx';

interface Task {
  topic: string;
  prompt: string;
}

/** Тема последнего говорения и выражения дня собираются заранее: Safari пускает в буфер обмена только сразу по нажатию. */
async function buildTask(): Promise<Task> {
  await ensureData();
  const m = manifest.value!;
  const states = memory.value;
  const stage = learner.value?.currentStage ?? 1;
  const tz = tzOffset();
  const tasks = await loadSpeakingTasks();
  const chosen =
    speakingOfDay(m.speaking, states, todayKey(), tz) ??
    pickSpeaking({ now: new Date(), tzOffset: tz, states, currentStage: stage, manifest: m })?.subjectId ??
    m.speaking[0]!.id;
  const speaking = tasks.get(chosen)!;
  const ids = phrasesOfDay(m, states, tz);
  const topicOf = new Map(m.items.map((item) => [item.id, item.topic]));
  const texts = await loadItems(m, ids.map((id) => topicOf.get(id)!));
  const phrases = ids.map((id) => texts.get(id)?.form).filter((form): form is string => Boolean(form));
  return { topic: speaking.topic.en, prompt: claudePrompt({ stage, topic: speaking.topic.en, question: speaking.prompt.en, phrases }) };
}

function CopyTask() {
  const [task, setTask] = useState<Task | null>(null);
  const [error, setError] = useState(false);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    buildTask().then(setTask, () => setError(true));
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(task!.prompt);
      showToast('Скопировано. Вставь это в Claude и отвечай голосом');
    } catch {
      setManual(true);
    }
  };
  return (
    <section class="ds-card ds-stack">
      <span class="ds-eyebrow">1. Расскажи</span>
      <p>Скопируй задание, вставь его в свой Claude и отвечай голосом. В конце разговора придёт список исправленных фраз.</p>
      {task && (
        <p class="ds-text-sm ds-text-muted">
          Тема: <span lang="en">{task.topic}</span>
        </p>
      )}
      {error && (
        <p class="ds-text-sm" role="alert">
          Не получилось собрать задание. Проверь связь и открой экран ещё раз.
        </p>
      )}
      <button class="ds-btn ds-btn--block" type="button" disabled={!task} onClick={() => void copy()}>
        Скопировать для Claude
      </button>
      {manual && (
        <label class="ds-field">
          <span class="ds-field__label">Браузер не дал скопировать. Выдели текст и скопируй сам</span>
          <textarea class="ds-textarea" readOnly value={task!.prompt} onFocus={(e) => (e.target as HTMLTextAreaElement).select()} />
        </label>
      )}
    </section>
  );
}

function PasteReview() {
  const [text, setText] = useState('');
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const known = new Set(cards.value.map(pairKey));
  const found = useMemo(() => parseReview(text), [text]);
  const fresh = found.filter((pair) => !known.has(pairKey(pair)));
  const chosen = fresh.filter((pair) => !skipped.has(pairKey(pair)));

  const toggle = (key: string) => {
    const next = new Set(skipped);
    if (!next.delete(key)) next.add(key);
    setSkipped(next);
  };
  const save = async () => {
    setBusy(true);
    try {
      const body = { cards: chosen.map(({ wrong, better }) => ({ id: `my.${crypto.randomUUID()}`, wrong, better })) };
      await applyCards((await api<CardsResponse>('/cards', { body })).cards);
      setText('');
      setSkipped(new Set());
      showToast(`Добавлено: ${chosen.length}. Фразы придут в занятии`);
    } catch (error) {
      showToast(error instanceof ApiError && error.status === 409 ? error.message : 'Не получилось добавить — проверь связь. Текст остался в поле');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="ds-card ds-stack">
      <span class="ds-eyebrow">2. Вставь разбор</span>
      <label class="ds-field">
        <span class="ds-field__label">Ответ Claude целиком или только список</span>
        <textarea
          class="ds-textarea"
          value={text}
          placeholder="I have 5 years experience = I have five years of experience"
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        />
      </label>
      {text.trim() !== '' && fresh.length === 0 && (
        <p class="ds-text-sm" role="status">
          {found.length > 0 ? 'Все эти фразы уже добавлены.' : 'Фраз не нашлось. Нужны строки вида «моя фраза = фраза лучше», каждая с новой строки.'}
        </p>
      )}
      {fresh.length > 0 && (
        <>
          <p class="ds-text-sm ds-text-muted">Сними отметку с лишних. Имён, компаний и проектов во фразах быть не должно.</p>
          <ul class="ds-checklist">
            {fresh.map((pair) => {
              const key = pairKey(pair);
              return (
                <li key={key}>
                  <button class="ds-checklist__item" type="button" role="checkbox" aria-checked={!skipped.has(key)} onClick={() => toggle(key)}>
                    <span class="ds-checklist__mark" />
                    <span lang="en">
                      <s>{pair.wrong}</s> <strong>{pair.better}</strong>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button class="ds-btn ds-btn--block" type="button" disabled={busy || chosen.length === 0} onClick={() => void save()}>
            Добавить {chosen.length} {plural(chosen.length, 'фразу', 'фразы', 'фраз')} в повторения
          </button>
        </>
      )}
    </section>
  );
}

function OwnPhrases() {
  const [busy, setBusy] = useState(false);
  const remove = async (card: PersonalCard) => {
    setBusy(true);
    try {
      await flushWithin();
      await applyCards((await api<CardsResponse>(`/cards/${card.id}`, { method: 'DELETE' })).cards);
      showToast('Фраза удалена');
    } catch {
      showToast('Не получилось удалить — проверь связь');
    } finally {
      setBusy(false);
    }
  };
  if (cards.value.length === 0) return null;
  return (
    <section class="ds-stack">
      <h2 class="ds-subtitle">Мои фразы · {cards.value.length}</h2>
      <ul class="ds-card ds-card--flush ds-list">
        {[...cards.value].reverse().map((card) => (
          <li class="ds-list__item" key={card.id}>
            <span class="ds-grow" lang="en">
              {card.better}
            </span>
            <button class="ds-link-btn" type="button" disabled={busy} aria-label={`Удалить: ${card.better}`} onClick={() => void remove(card)}>
              Удалить
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Разбор речи со своим Claude: текст в обе стороны переносит ученик, сайт к AI не обращается (specs/014-claude-review). */
export function ClaudeReview() {
  const { route } = useLocation();
  return (
    <main class="ds-page ds-stack ds-stack--lg">
      <h1 class="ds-title">Разбор с Claude</h1>
      <CopyTask />
      <PasteReview />
      <OwnPhrases />
      <button class="ds-link-btn" type="button" onClick={() => route('/')}>
        На главный
      </button>
    </main>
  );
}
