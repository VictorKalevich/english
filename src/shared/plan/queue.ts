import type { ExerciseView, TaskKind } from '../content/exercise.ts';
import type { ItemIndexEntry, Manifest, StageId } from '../content/types.ts';
import { effectiveMode, type MemoryState } from '../srs/apply-event.ts';
import { retrievability, retentionFor, type Schedulers } from '../srs/scheduler.ts';
import { addDays, dayKey, dayStart } from './day.ts';
import { entryCheckItems } from './entry-check.ts';

export interface PlannedTask {
  subjectId: string;
  topicId: string;
  kind: TaskKind;
}

export interface PlanInput {
  now: Date;
  tzOffset: number;
  manifest: Pick<Manifest, 'items' | 'topics'>;
  states: ReadonlyMap<string, MemoryState>;
  schedulers: Schedulers;
  currentStage: StageId;
  /** Сколько новых выражений можно ввести сегодня (с учётом уже введённых). */
  newAllowance: number;
  /** Предел повторов на сегодня; без предела — все, что пора повторить. */
  maxReviews?: number;
  warmupSize?: number;
}

export interface DayPlan {
  tasks: PlannedTask[];
  dueCount: number;
  newCount: number;
}

/** Секунды на задание для нарезки порций (research.md R9), пока нет своей статистики ученика. */
export const TASK_SECONDS: Record<TaskKind, number> = { warmup: 15, review: 25, known_check: 25, entry_check: 20, new: 90 };
export const PORTION_SECONDS = 6 * 60;

export function endOfToday(now: Date, tzOffset: number): Date {
  return dayStart(addDays(dayKey(now, tzOffset), 1), tzOffset);
}

/** Предметы, которые пора повторить к концу учебного дня, в порядке очереди (FR-018, FR-026). */
export function dueToday(input: Pick<PlanInput, 'now' | 'tzOffset' | 'manifest' | 'states' | 'schedulers'>): PlannedTask[] {
  const { now, tzOffset, states, schedulers } = input;
  const limit = endOfToday(now, tzOffset).getTime();
  const index = new Map(input.manifest.items.map((item) => [item.id, item]));
  const due: Array<{ task: PlannedTask; overdueCore: boolean; recall: number; dueAt: number }> = [];
  for (const state of states.values()) {
    const item = index.get(state.subjectId);
    if (!item) continue;
    const mode = effectiveMode(state, now);
    const dueAt = Date.parse(state.due);
    if (mode === 'suspended' || dueAt > limit) continue;
    const retention = retentionFor(item.group);
    if (!retention) continue;
    const recall = state.card ? retrievability(schedulers[retention], state.card, now) : 0.5;
    due.push({
      task: { subjectId: item.id, topicId: item.topic, kind: mode === 'known_pending' ? 'known_check' : 'review' },
      overdueCore: item.group === 'core' && dueAt <= now.getTime(),
      recall,
      dueAt,
    });
  }
  due.sort((a, b) => Number(b.overdueCore) - Number(a.overdueCore) || (a.overdueCore ? a.recall - b.recall : a.dueAt - b.dueAt));
  return due.map((entry) => entry.task);
}

/** Невведённые выражения по порядку тем; `recognition` вслух не тренируется. */
export function unintroduced(manifest: Pick<Manifest, 'items' | 'topics'>, states: ReadonlyMap<string, MemoryState>, maxStage: StageId): ItemIndexEntry[] {
  const index = new Map(manifest.items.map((item) => [item.id, item]));
  const topics = [...manifest.topics].filter((t) => t.stage <= maxStage).sort((a, b) => a.stage - b.stage || a.order - b.order);
  return topics.flatMap((topic) =>
    topic.items.map((id) => index.get(id)!).filter((item) => item && item.group !== 'recognition' && !states.has(item.id)),
  );
}

/** План дня: разминка → повторы → новые выражения по темам (FR-018, FR-022). */
export function planDay(input: PlanInput): DayPlan {
  const reviews = dueToday(input).slice(0, input.maxReviews ?? Number.POSITIVE_INFINITY);
  const dueIds = new Set(reviews.map((task) => task.subjectId));
  const index = new Map(input.manifest.items.map((item) => [item.id, item]));

  const warmup = [...input.states.values()]
    .filter((state) => state.mode === 'review' && state.rung >= 2 && !dueIds.has(state.subjectId) && index.has(state.subjectId))
    .sort((a, b) => b.scheduledDays - a.scheduledDays || a.subjectId.localeCompare(b.subjectId))
    .slice(0, input.warmupSize ?? 4)
    .map((state): PlannedTask => ({ subjectId: state.subjectId, topicId: index.get(state.subjectId)!.topic, kind: 'warmup' }));

  const news = unintroduced(input.manifest, input.states, input.currentStage)
    .slice(0, Math.max(0, input.newAllowance))
    .map((item): PlannedTask => ({ subjectId: item.id, topicId: item.topic, kind: 'new' }));

  // Перед первой новой порцией ещё не начатой темы — проверка из 5 заданий (FR-019).
  const withChecks: PlannedTask[] = [];
  const checked = new Set<string>();
  for (const task of news) {
    if (!checked.has(task.topicId)) {
      checked.add(task.topicId);
      const topic = input.manifest.topics.find((t) => t.id === task.topicId);
      const ids = topic ? entryCheckItems(topic, index, input.states) : null;
      for (const id of ids ?? []) withChecks.push({ subjectId: id, topicId: task.topicId, kind: 'entry_check' });
    }
    withChecks.push(task);
  }

  return { tasks: [...(warmup.length >= 3 ? warmup : []), ...reviews, ...withChecks], dueCount: reviews.length, newCount: news.length };
}

/** Индекс в очереди, куда вернуть выражение после «Не вспомнил» или шага обучения (FR-016). */
export function reinsertAt(queueLength: number, position: number, gap = 4): number {
  return Math.min(queueLength, position + gap);
}

export type { ExerciseView };
