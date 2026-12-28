import type { ExerciseView, TaskKind } from '../content/exercise.ts';
import type { ItemIndexEntry, Manifest, StageId } from '../content/types.ts';
import { PERSONAL_TOPIC } from '../personal.ts';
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
  manifest: Pick<Manifest, 'items' | 'topics'> & Partial<Pick<Manifest, 'speaking'>>;
  states: ReadonlyMap<string, MemoryState>;
  schedulers: Schedulers;
  /** Добавить говорение в конец занятия (не в минимальный день). */
  speaking?: boolean;
  currentStage: StageId;
  /** Сколько новых выражений можно ввести сегодня (с учётом уже введённых). */
  newAllowance: number;
  /** Предел повторов на сегодня; без предела — все, что пора повторить. */
  maxReviews?: number;
  /** Вводить новые, только пока всё занятие укладывается в это время (минимальный день, FR-025). */
  fillSeconds?: number;
  warmupSize?: number;
}

export interface DayPlan {
  tasks: PlannedTask[];
  dueCount: number;
  newCount: number;
}

/** Секунды на задание для нарезки порций (research.md R9), пока нет своей статистики ученика. */
export const TASK_SECONDS: Record<TaskKind, number> = { warmup: 15, review: 25, known_check: 25, entry_check: 20, new: 90, speaking: 300 };
/** Доля новых выражений из следующего этапа (принцип III, FR-033). */
export const NEXT_STAGE_SHARE = 0.2;
/** Новые личные карточки занимают не больше половины нормы новых (specs/014-claude-review, FR-107). */
export const PERSONAL_SHARE = 0.5;
export const PORTION_SECONDS = 6 * 60;

export function plannedSeconds(tasks: PlannedTask[]): number {
  return tasks.reduce((sum, task) => sum + TASK_SECONDS[task.kind], 0);
}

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

/**
 * Новые выражения дня: около 80% — текущий этап (недоученное из прошлых — после него), около 20% — следующий, если
 * он есть в контенте (FR-033). Не хватает одного — добираем из другого.
 */
export function pickNew(manifest: Pick<Manifest, 'items' | 'topics'>, states: ReadonlyMap<string, MemoryState>, currentStage: StageId, count: number): ItemIndexEntry[] {
  if (count <= 0) return [];
  const all = unintroduced(manifest, states, 2);
  const current = [...all.filter((item) => item.stage === currentStage), ...all.filter((item) => item.stage < currentStage)];
  const next = all.filter((item) => item.stage === currentStage + 1);
  const nextCount = Math.min(next.length, Math.round(count * NEXT_STAGE_SHARE));
  const fromCurrent = current.slice(0, count - nextCount);
  const fromNext = next.slice(0, count - fromCurrent.length);
  return [...fromCurrent, ...fromNext];
}

/** Говорение в конце занятия: сначала то, что пора повторить, иначе новое задание текущего этапа (FR-031). */
export function pickSpeaking(input: Pick<PlanInput, 'now' | 'tzOffset' | 'states' | 'currentStage'> & { speaking: Manifest['speaking'] }): PlannedTask | null {
  const limit = endOfToday(input.now, input.tzOffset).getTime();
  const tasks = input.speaking.filter((task) => task.format !== 'stage_control' && task.stage <= input.currentStage);
  const due = tasks
    .map((task) => ({ task, state: input.states.get(task.id) }))
    .filter(({ state }) => state && effectiveMode(state, input.now) !== 'suspended' && Date.parse(state.due) <= limit)
    .sort((a, b) => Date.parse(a.state!.due) - Date.parse(b.state!.due));
  const chosen = due[0]?.task ?? tasks.find((task) => !input.states.has(task.id));
  return chosen ? { subjectId: chosen.id, topicId: 'speaking', kind: 'speaking' } : null;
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

  const personal = input.manifest.items.filter((item) => item.topic === PERSONAL_TOPIC && !input.states.has(item.id));
  // Перед первой новой порцией ещё не начатой темы — проверка из 5 заданий (FR-019).
  const introduce = (count: number): PlannedTask[] => {
    const fromTopics = pickNew(input.manifest, input.states, input.currentStage, count - Math.min(personal.length, Math.ceil(count * PERSONAL_SHARE)));
    const tasks = personal.slice(0, Math.max(0, count - fromTopics.length)).map((item): PlannedTask => ({ subjectId: item.id, topicId: item.topic, kind: 'new' }));
    const checked = new Set<string>();
    for (const item of fromTopics) {
      if (!checked.has(item.topic)) {
        checked.add(item.topic);
        const topic = input.manifest.topics.find((t) => t.id === item.topic);
        const ids = topic ? entryCheckItems(topic, index, input.states) : null;
        for (const id of ids ?? []) tasks.push({ subjectId: id, topicId: item.topic, kind: 'entry_check' });
      }
      tasks.push({ subjectId: item.id, topicId: item.topic, kind: 'new' });
    }
    return tasks;
  };
  let news = introduce(input.newAllowance);
  if (input.fillSeconds !== undefined) {
    const left = input.fillSeconds - plannedSeconds(reviews);
    // Состав тем зависит от числа новых (смесь 80/20), поэтому после уменьшения план собирается заново.
    for (let count = input.newAllowance - 1; news.length > 0 && plannedSeconds(news) > left; count--) news = introduce(count);
  }

  const speaking = input.speaking && input.manifest.speaking ? pickSpeaking({ ...input, speaking: input.manifest.speaking }) : null;

  return {
    tasks: [...(warmup.length >= 3 ? warmup : []), ...reviews, ...news, ...(speaking ? [speaking] : [])],
    dueCount: reviews.length,
    newCount: news.filter((task) => task.kind === 'new').length,
  };
}

/** Индекс в очереди, куда вернуть выражение после «Не вспомнил» или шага обучения (FR-016). */
export function reinsertAt(queueLength: number, position: number, gap = 4): number {
  return Math.min(queueLength, position + gap);
}

export type { ExerciseView };
