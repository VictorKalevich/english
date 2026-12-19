import type { Rating } from '../events.ts';
import type { MemoryState } from '../srs/apply-event.ts';
import { PORTION_SECONDS, TASK_SECONDS, type DayPlan, type PlannedTask } from './queue.ts';

/** Через сколько заданий вернуть выражение после «Не вспомнил» и после шага обучения (FR-016). */
export const AGAIN_GAP = 3;
export const LEARNING_GAP = 6;
/** Шаг обучения, который ещё укладывается в занятие. */
export const LEARNING_WINDOW_MS = 20 * 60_000;
export const MAX_ATTEMPTS = 4;

export interface SessionTask extends PlannedTask {
  attempt: number;
}

export interface AnsweredTask {
  subjectId: string;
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
  if (rating === 1) repeat(AGAIN_GAP);
  else if (rating !== null && state && state.mode === 'learning' && Date.parse(state.due) - now.getTime() <= LEARNING_WINDOW_MS) repeat(LEARNING_GAP);

  return {
    ...session,
    queue,
    index: session.index + 1,
    portionSeconds: session.portionSeconds + TASK_SECONDS[task.kind],
    answered: [...session.answered, { subjectId: task.subjectId, kind: task.kind, rating, portionNo: session.portionNo }],
  };
}

/** Выражения, которые в этом занятии давались трудно: хотя бы одна оценка 1 или 2. */
export function hardItems(session: Session): string[] {
  return [...new Set(session.answered.filter((a) => a.rating !== null && a.rating <= 2).map((a) => a.subjectId))];
}
