import { signal } from '@preact/signals';
import { chooseExercise, type ExerciseView } from '../../shared/content/exercise.ts';
import { isPersonalId, PERSONAL_TOPIC, personalView } from '../../shared/personal.ts';
import type { Item, SpeakingTask } from '../../shared/content/types.ts';
import type { AnswerEvent, Rating } from '../../shared/events.ts';
import { dayKey } from '../../shared/plan/day.ts';
import { planDay } from '../../shared/plan/queue.ts';
import type { ErrorKind } from '../../shared/content/types.ts';
import { entryOutcome } from '../../shared/plan/entry-check.ts';
import { pickMistakeItem } from '../../shared/plan/other-error.ts';
import {
  activeTime,
  answer,
  createSession,
  currentTask,
  finishedEntryCheck,
  insertTask,
  isFinished,
  nextPortion,
  portionFinished,
  removePending,
  type Session,
  type SessionTask,
} from '../../shared/plan/session.ts';
import type { MemoryState } from '../../shared/srs/apply-event.ts';
import { getSchedulers } from '../../shared/srs/scheduler.ts';
import { loadItems, loadSpeaking } from '../content/loader.ts';
import { deviceKind, tzOffset } from '../device.ts';
import { enqueue } from '../offline/outbox.ts';
import { flush, flushSoon } from '../offline/sync.ts';
import { speak, stopSpeaking } from '../speech/speak.ts';
import { showToast } from '../ui/Toast.tsx';
import { applyLocal, cards, ensureData, learner, manifest, memory, settleRefresh } from '../store/data.ts';
import { todayLimits } from '../store/volume.ts';
import { DAY_SUBJECT } from '../../shared/events.ts';
import { MIN_DAY_FILL_SECONDS, MIN_DAY_REVIEWS } from '../../shared/plan/volume.ts';
import { dropSavedSession, readSavedSession, saveSession } from './saved.ts';

/** Дольше занятие не ждёт свежий прогресс с сервера и собирается по копии с устройства. */
const FRESH_WAIT_MS = 2_000;

export type Phase = 'idle' | 'loading' | 'task' | 'portion-end' | 'finished' | 'empty' | 'error';

export interface CurrentTask {
  task: SessionTask;
  /** Выражение и упражнение; у личной карточки — только упражнение, у говорения — `speaking` и формы опорных выражений. */
  item?: Item;
  view?: ExerciseView;
  speaking?: SpeakingTask;
  phrases?: string[];
  revealed: boolean;
  shownAt: number;
}

export const phase = signal<Phase>('idle');
export const session = signal<Session | null>(null);
export const current = signal<CurrentTask | null>(null);
/** Выражение, которое 6 раз не вспомнилось: предложить «выучить заново» или «отложить» (FR-021). */
export const leech = signal<string | null>(null);
/** Провалов подряд, после которых выражение считается трудным. */
export const LEECH_LAPSES = 6;

let items = new Map<string, Item>();
let speakingTasks = new Map<string, SpeakingTask>();

function today(): string {
  return dayKey(new Date(), tzOffset());
}

/** Задания на говорение всех открытых этапов. */
export async function loadSpeakingTasks(): Promise<Map<string, SpeakingTask>> {
  const m = manifest.value!;
  const stage = learner.value?.currentStage ?? 1;
  const lists = await Promise.all(m.stages.filter((st) => st.id <= stage).map((st) => loadSpeaking(m, st.id)));
  return new Map(lists.flat().map((task) => [task.id, task]));
}

async function persist(): Promise<void> {
  if (session.value) await saveSession(session.value);
}

/** Полные тексты по списку тем; у личных карточек их нет — фразы пришли вместе с прогрессом. */
function loadTexts(topicIds: string[]): Promise<Map<string, Item>> {
  return loadItems(manifest.value!, topicIds.filter((id) => id !== PERSONAL_TOPIC));
}

function personalCard(subjectId: string) {
  return cards.value.find((card) => card.id === subjectId);
}

function show(): void {
  const s = session.value!;
  const task = currentTask(s);
  if (!task) {
    phase.value = 'finished';
    current.value = null;
    void dropSavedSession();
    return;
  }
  if (task.kind === 'speaking') {
    const speaking = speakingTasks.get(task.subjectId)!;
    const phrases = speaking.keyPhrases.map((id) => items.get(id)?.form).filter((form): form is string => Boolean(form));
    current.value = { task, speaking, phrases, revealed: true, shownAt: Date.now() };
  } else if (isPersonalId(task.subjectId)) {
    const card = personalCard(task.subjectId);
    if (!card) {
      session.value = removePending(s, (t) => t.subjectId === task.subjectId);
      return show();
    }
    current.value = { task, view: personalView(card, task.kind), revealed: false, shownAt: Date.now() };
  } else {
    const item = items.get(task.subjectId)!;
    current.value = { task, item, view: chooseExercise(item, memory.value.get(task.subjectId) ?? null, task.kind), revealed: false, shownAt: Date.now() };
  }
  phase.value = 'task';
}

/**
 * Начать или продолжить сегодняшнее занятие (FR-018, FR-023). Минимальный день — около 10 минут: повторы самого
 * важного, а если их мало — новые выражения (FR-025).
 */
export async function start(options: { minimal?: boolean } = {}): Promise<void> {
  phase.value = 'loading';
  try {
    await prepare(options);
  } catch (error) {
    console.error(error);
    phase.value = 'error';
  }
}

async function prepare(options: { minimal?: boolean }): Promise<void> {
  await ensureData();
  await settleRefresh(FRESH_WAIT_MS);
  const m = manifest.value!;
  const saved = options.minimal ? undefined : await readSavedSession();
  let s: Session;
  let created = false;
  if (saved && saved.dayKey === today() && !isFinished(saved)) {
    s = saved;
  } else {
    const schedulers = await getSchedulers();
    const limits = todayLimits(schedulers);
    const plan = planDay({
      now: new Date(),
      tzOffset: tzOffset(),
      manifest: m,
      states: memory.value,
      schedulers,
      currentStage: learner.value?.currentStage ?? 1,
      newAllowance: limits.newAllowance,
      maxReviews: options.minimal ? MIN_DAY_REVIEWS : limits.maxReviews,
      fillSeconds: options.minimal ? MIN_DAY_FILL_SECONDS : undefined,
      warmupSize: options.minimal ? 0 : undefined,
      speaking: !options.minimal,
    });
    if (plan.tasks.length === 0) {
      phase.value = 'empty';
      return;
    }
    s = createSession(crypto.randomUUID(), today(), plan);
    created = true;
  }
  speakingTasks = await loadSpeakingTasks();
  const topicIds = s.queue.flatMap((task) =>
    task.kind === 'speaking' ? (speakingTasks.get(task.subjectId)?.keyPhrases ?? []).map((id) => id.split('.')[0]!) : [task.topicId],
  );
  items = await loadTexts(topicIds);
  if (created && options.minimal) await record(event(DAY_SUBJECT, s, { kind: 'day_minimal' }));
  session.value = s;
  await persist();
  void flush();
  show();
}

export function reveal(): void {
  const c = current.value;
  if (!c || c.revealed) return;
  current.value = { ...c, revealed: true };
  if (learner.value?.autoplay !== false && c.view) void speak(c.view.answer);
}

async function advance(next: Session): Promise<void> {
  stopSpeaking();
  session.value = next;
  await persist();
  if (portionFinished(next)) {
    void flush();
    phase.value = isFinished(next) ? 'finished' : 'portion-end';
    current.value = null;
    if (isFinished(next)) await dropSavedSession();
    return;
  }
  show();
}

function event(subjectId: string, s: Pick<Session, 'id' | 'dayKey' | 'portionNo'>, fields: Pick<AnswerEvent, 'kind'> & Partial<AnswerEvent>): AnswerEvent {
  return {
    id: crypto.randomUUID(),
    subjectId,
    exercise: null,
    rating: null,
    errorKind: null,
    answeredAt: new Date().toISOString(),
    dayKey: s.dayKey,
    activeMs: 0,
    sessionId: s.id,
    portionNo: s.portionNo,
    device: deviceKind(),
    ...fields,
  };
}

async function record(e: AnswerEvent): Promise<MemoryState | null> {
  try {
    await enqueue(e);
  } catch (error) {
    // Память устройства заполнена: ответ всё равно применяем, но сохранить его в очередь не вышло.
    console.error(error);
    showToast('Не хватает памяти устройства: ответ не сохранён. Освободи место и обнови страницу.');
  }
  const state = await applyLocal(e);
  flushSoon();
  return state;
}

/** Итог проверки темы: всё «Легко» — тема засчитана, иначе засчитываются отдельные выражения (FR-019). */
async function applyEntryCheck(s: Session, topicId: string): Promise<Session> {
  const answers = finishedEntryCheck(s, topicId);
  if (!answers) return s;
  const outcome = entryOutcome(answers);
  const m = manifest.value!;
  const groups = new Map(m.items.map((item) => [item.id, item.group]));
  const topic = m.topics.find((t) => t.id === topicId);
  const ids = outcome.topicKnown
    ? (topic?.items ?? []).filter((id) => !memory.value.has(id) && groups.get(id) !== 'recognition')
    : outcome.known.filter((id) => !memory.value.has(id));
  for (const id of ids) await record(event(id, s, { kind: outcome.topicKnown ? 'topic_known' : 'known' }));
  if (outcome.topicKnown) showToast('Тема засчитана: её выражения вернутся для проверки через 4 недели');
  else if (ids.length) showToast(`Засчитано без изучения: ${ids.length}`);
  const known = new Set(ids);
  return removePending(s, (task) => task.kind === 'new' && known.has(task.subjectId));
}

/** Оценка ответа: событие в журнал, память — сразу на устройстве, отправка — в фоне. */
export async function rate(rating: Rating): Promise<void> {
  const c = current.value;
  const s = session.value;
  if (!c || !s || !c.revealed) return;
  const now = new Date();
  const kind = c.task.kind === 'known_check' || c.task.kind === 'entry_check' || c.task.kind === 'speaking' ? c.task.kind : 'review';
  const exercise = c.view?.exercise ?? c.speaking!.format;
  const state = await record(event(c.task.subjectId, s, { kind, exercise, rating, answeredAt: now.toISOString(), activeMs: activeTime(now.getTime() - c.shownAt, c.speaking?.seconds) }));
  let next = answer(s, rating, state, now);
  if (c.task.kind === 'entry_check') next = await applyEntryCheck(next, c.task.topicId);
  if (rating === 1 && c.task.kind !== 'entry_check' && state && state.lapses >= LEECH_LAPSES) leech.value = c.task.subjectId;
  await advance(next);
}

/** «Я это знаю»: выражение уходит на 4 недели с одной контрольной проверкой (FR-020). */
export async function markKnown(): Promise<void> {
  const c = current.value;
  const s = session.value;
  if (!c || !s) return;
  await record(event(c.task.subjectId, s, { kind: 'known' }));
  showToast('Выражение вернётся для проверки через 4 недели');
  await advance(removePending(answer(s, null, null, new Date()), (task) => task.subjectId === c.task.subjectId));
}

/** «Другая ошибка»: текущее выражение не трогаем, на вид ошибки — отдельное упражнение (FR-011). */
export async function reportOtherError(errorKind: ErrorKind): Promise<void> {
  const c = current.value;
  const s = session.value;
  if (!c || !s) return;
  await record(event(c.task.subjectId, s, { kind: 'other_error', errorKind, exercise: c.view?.exercise ?? null }));
  const m = manifest.value!;
  const queued = new Set(s.queue.slice(s.index).map((task) => task.subjectId));
  const pick = pickMistakeItem(m.items, memory.value, errorKind, queued);
  if (!pick) {
    showToast('Ошибка отмечена');
    return;
  }
  for (const [id, item] of await loadItems(m, [pick.topic])) items.set(id, item);
  session.value = insertTask(s, { subjectId: pick.id, topicId: pick.topic, kind: memory.value.has(pick.id) ? 'review' : 'new' });
  await persist();
  showToast('Добавлено упражнение на эту ошибку');
}

/** Трудное выражение: выучить заново с другим примером или отложить на 30 дней (FR-021). */
export async function resolveLeech(choice: 'relearn' | 'postpone' | 'keep'): Promise<void> {
  const subjectId = leech.value;
  const s = session.value;
  leech.value = null;
  if (!subjectId || !s || choice === 'keep') return;
  await record(event(subjectId, s, { kind: choice }));
  const next = removePending(s, (task) => task.subjectId === subjectId);
  if (choice === 'relearn') {
    const topicId = s.queue.find((task) => task.subjectId === subjectId)?.topicId ?? '';
    session.value = insertTask(next, { subjectId, topicId, kind: 'new' }, 1);
  } else session.value = next;
  await persist();
  showToast(choice === 'relearn' ? 'Начнём заново, с другим примером' : 'Выражение отложено на 30 дней');
}

/** Разминка без оценки: повторил за диктором — дальше. */
export async function skip(): Promise<void> {
  const s = session.value;
  if (!s) return;
  await advance(answer(s, null, null, new Date()));
}

export function continuePortion(): void {
  const s = session.value;
  if (!s) return;
  session.value = nextPortion(s);
  void persist();
  show();
}

export async function finish(): Promise<void> {
  stopSpeaking();
  phase.value = 'finished';
  current.value = null;
  await dropSavedSession();
  void flush();
}

export function itemTitle(subjectId: string): string {
  return items.get(subjectId)?.form ?? personalCard(subjectId)?.better ?? speakingTasks.get(subjectId)?.topic.en ?? subjectId;
}

/** Контрольное задание этапа вне занятия: пройдено — 3, не пройдено — 1 (FR-032). */
export async function recordControl(task: SpeakingTask, passed: boolean, startedAt: number): Promise<void> {
  const s = { id: `control-${crypto.randomUUID()}`, dayKey: today(), portionNo: 0 };
  const activeMs = activeTime(Date.now() - startedAt, task.seconds);
  await record(event(task.id, s, { kind: 'stage_control', exercise: 'stage_control', rating: passed ? 3 : 1, activeMs }));
  await flush();
}
