import type { Rating } from '../events.ts';
import type { MemoryState } from '../srs/apply-event.ts';
import { PORTION_SECONDS, TASK_SECONDS, type DayPlan, type PlannedTask } from './queue.ts';

/** Через сколько заданий вернуть выражение после «Не вспомнил» и после шага обучения (FR-016). */
export const AGAIN_GAP = 3;
export const LEARNING_GAP = 6;
/** Шаг обучения, который ещё укладывается в занятие. */
export const LEARNING_WINDOW_MS = 20 * 60_000;
export const MAX_ATTEMPTS = 4;
/** Пауза дольше 2 минут не считается активным временем (FR-027). */
export const MAX_PAUSE_MS = 120_000;

export interface SessionTask extends PlannedTask {
  attempt: number;
}

export interface AnsweredTask {
  subjectId: string;
  topicId: string;
  kind: PlannedTask['kind'];
  rating: Rating | null;
  portionNo: number;
}

export interface Session {
  id: string;
  dayKey: string;
  queue: SessionTask[];
  index: number;
  portionNo: number;
  portionSeconds: number;
  answered: AnsweredTask[];
}

export function createSession(id: string, dayKey: string, plan: DayPlan): Session {
  return { id, dayKey, queue: plan.tasks.map((task) => ({ ...task, attempt: 0 })), index: 0, portionNo: 1, portionSeconds: 0, answered: [] };
}

export function currentTask(session: Session): SessionTask | null {
  return session.queue[session.index] ?? null;
}

export function isFinished(session: Session): boolean {
  return session.index >= session.queue.length;
}

/** Порция закончилась: набрано ~6 минут или задания кончились (FR-023). */
export function portionFinished(session: Session): boolean {
  return isFinished(session) || session.portionSeconds >= PORTION_SECONDS;
}

export function nextPortion(session: Session): Session {
  return { ...session, portionNo: session.portionNo + 1, portionSeconds: 0 };
}

/**
 * Ответ на текущее задание. `rating = null` — разминка без оценки.
 * «Не вспомнил» возвращает выражение через AGAIN_GAP заданий; шаг обучения, который наступает в пределах занятия,
 * — через LEARNING_GAP. Возврат идёт как повтор, чтобы упражнение выбиралось по новой ступени.
 */
export function answer(session: Session, rating: Rating | null, state: MemoryState | null, now: Date): Session {
  const task = currentTask(session);
  if (!task) return session;
  const queue = [...session.queue];
  const repeat = (gap: number) => {
    if (task.attempt + 1 >= MAX_ATTEMPTS) return;
    const at = Math.min(queue.length, session.index + 1 + gap);
    queue.splice(at, 0, { subjectId: task.subjectId, topicId: task.topicId, kind: 'review', attempt: task.attempt + 1 });
  };
  // Проверка темы и говорение не повторяются внутри занятия: у них свои правила.
  if (task.kind !== 'entry_check' && task.kind !== 'speaking') {
    if (rating === 1) repeat(AGAIN_GAP);
    else if (rating !== null && state && state.mode === 'learning' && Date.parse(state.due) - now.getTime() <= LEARNING_WINDOW_MS) repeat(LEARNING_GAP);
  }

  return {
    ...session,
    queue,
    index: session.index + 1,
    portionSeconds: session.portionSeconds + TASK_SECONDS[task.kind],
    answered: [...session.answered, { subjectId: task.subjectId, topicId: task.topicId, kind: task.kind, rating, portionNo: session.portionNo }],
  };
}

/** Активное время задания (FR-027). `timers` — круги говорения в секундах: пока идёт таймер, это не пауза. */
export function activeTime(elapsedMs: number, timers: number[] = []): number {
  const limit = MAX_PAUSE_MS + timers.reduce((sum, seconds) => sum + seconds * 1000, 0);
  return Math.min(limit, Math.max(0, elapsedMs));
}

/** Выражения, которые в этом занятии давались трудно: хотя бы одна оценка 1 или 2. */
export function hardItems(session: Session): string[] {
  return [...new Set(session.answered.filter((a) => a.rating !== null && a.rating <= 2).map((a) => a.subjectId))];
}

/** Убирает из оставшейся очереди задания, подходящие под условие: тема засчитана, «Я это знаю», «Отложить». */
export function removePending(session: Session, predicate: (task: SessionTask) => boolean): Session {
  const done = session.queue.slice(0, session.index);
  const rest = session.queue.slice(session.index).filter((task) => !predicate(task));
  return { ...session, queue: [...done, ...rest] };
}

/** Ставит задание в очередь через `gap` заданий от текущего (упражнение на «Другую ошибку»). */
export function insertTask(session: Session, task: PlannedTask, gap = 2): Session {
  const queue = [...session.queue];
  queue.splice(Math.min(queue.length, session.index + gap), 0, { ...task, attempt: 0 });
  return { ...session, queue };
}

/** Который по счёту вопрос проверки темы на экране и сколько их всего. */
export function checkPosition(session: Session): { number: number; total: number } | null {
  const task = currentTask(session);
  if (task?.kind !== 'entry_check') return null;
  const ofTopic = (list: SessionTask[]) => list.filter((t) => t.kind === 'entry_check' && t.topicId === task.topicId).length;
  return { number: ofTopic(session.queue.slice(0, session.index + 1)), total: ofTopic(session.queue) };
}

/** Ответы проверки темы, если проверка этой темы закончилась на текущем задании. */
export function finishedEntryCheck(session: Session, topicId: string): Array<{ subjectId: string; rating: Rating | null }> | null {
  const pending = session.queue.slice(session.index).some((task) => task.kind === 'entry_check' && task.topicId === topicId);
  if (pending) return null;
  return session.answered.filter((a) => a.kind === 'entry_check' && a.topicId === topicId).map(({ subjectId, rating }) => ({ subjectId, rating }));
}
