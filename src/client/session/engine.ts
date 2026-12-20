import { signal } from '@preact/signals';
import { createStore, del, get, set } from 'idb-keyval';
import { chooseExercise, type ExerciseView } from '../../shared/content/exercise.ts';
import type { Item } from '../../shared/content/types.ts';
import type { AnswerEvent, Rating } from '../../shared/events.ts';
import { dayKey } from '../../shared/plan/day.ts';
import { planDay } from '../../shared/plan/queue.ts';
import { answer, createSession, currentTask, isFinished, nextPortion, portionFinished, type Session, type SessionTask } from '../../shared/plan/session.ts';
import { getSchedulers } from '../../shared/srs/scheduler.ts';
import { loadItems } from '../content/loader.ts';
import { deviceKind, tzOffset } from '../device.ts';
import { enqueue } from '../offline/outbox.ts';
import { flush } from '../offline/sync.ts';
import { speak, stopSpeaking } from '../speech/speak.ts';
import { applyLocal, days, ensureData, learner, manifest, memory } from '../store/data.ts';

/** Новых выражений в день, пока идёт калибровка (research.md R9). */
export const NEW_PER_DAY = 8;
/** Пауза дольше 2 минут не считается активным временем (FR-027). */
const MAX_ACTIVE_MS = 120_000;

export type Phase = 'idle' | 'loading' | 'task' | 'portion-end' | 'finished' | 'empty';

export interface CurrentTask {
  task: SessionTask;
  item: Item;
  view: ExerciseView;
  revealed: boolean;
  shownAt: number;
}

export const phase = signal<Phase>('idle');
export const session = signal<Session | null>(null);
export const current = signal<CurrentTask | null>(null);

const store = createStore('english-coach-session', 'session');
const KEY = 'current';
let items = new Map<string, Item>();

function today(): string {
  return dayKey(new Date(), tzOffset());
}

export function newLeftToday(): number {
  const done = days.value.find((d) => d.dayKey === today())?.news ?? 0;
  return Math.max(0, NEW_PER_DAY - done);
}

async function persist(): Promise<void> {
  if (session.value) await set(KEY, session.value, store).catch(() => undefined);
}

function show(): void {
  const s = session.value!;
  const task = currentTask(s);
  if (!task) {
    phase.value = 'finished';
    current.value = null;
    void del(KEY, store).catch(() => undefined);
    return;
  }
  const item = items.get(task.subjectId)!;
  current.value = { task, item, view: chooseExercise(item, memory.value.get(task.subjectId) ?? null, task.kind), revealed: false, shownAt: Date.now() };
  phase.value = 'task';
}

/** Начать или продолжить сегодняшнее занятие (FR-018, FR-023). */
export async function start(): Promise<void> {
  phase.value = 'loading';
  await ensureData();
  const m = manifest.value!;
  const saved = await get<Session>(KEY, store).catch(() => undefined);
  let s: Session;
  if (saved && saved.dayKey === today() && !isFinished(saved)) {
    s = saved;
  } else {
    const plan = planDay({
      now: new Date(),
      tzOffset: tzOffset(),
      manifest: m,
      states: memory.value,
      schedulers: await getSchedulers(),
      currentStage: learner.value?.currentStage ?? 1,
      newAllowance: newLeftToday(),
    });
    if (plan.tasks.length === 0) {
      phase.value = 'empty';
      return;
    }
    s = createSession(crypto.randomUUID(), today(), plan);
  }
  items = await loadItems(m, s.queue.map((task) => task.topicId));
  session.value = s;
  await persist();
  void flush();
  show();
}

export function reveal(): void {
  const c = current.value;
  if (!c || c.revealed) return;
  current.value = { ...c, revealed: true };
  if (learner.value?.autoplay !== false) void speak(c.view.answer);
}

async function advance(next: Session): Promise<void> {
  stopSpeaking();
  session.value = next;
  await persist();
  if (portionFinished(next)) {
    phase.value = isFinished(next) ? 'finished' : 'portion-end';
    current.value = null;
    if (isFinished(next)) await del(KEY, store).catch(() => undefined);
    return;
  }
  show();
}

/** Оценка ответа: событие в журнал, память — сразу на устройстве, отправка — в фоне. */
export async function rate(rating: Rating): Promise<void> {
  const c = current.value;
  const s = session.value;
  if (!c || !s || !c.revealed) return;
  const now = new Date();
  const event: AnswerEvent = {
    id: crypto.randomUUID(),
    subjectId: c.task.subjectId,
    kind: c.task.kind === 'known_check' ? 'known_check' : 'review',
    exercise: c.view.exercise,
    rating,
    errorKind: null,
    answeredAt: now.toISOString(),
    dayKey: s.dayKey,
    activeMs: Math.min(MAX_ACTIVE_MS, Date.now() - c.shownAt),
    sessionId: s.id,
    portionNo: s.portionNo,
    device: deviceKind(),
  };
  await enqueue(event);
  const state = await applyLocal(event);
  void flush();
  await advance(answer(s, rating, state, now));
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
  await del(KEY, store).catch(() => undefined);
  void flush();
}

export function itemTitle(subjectId: string): string {
  return items.get(subjectId)?.form ?? subjectId;
}
