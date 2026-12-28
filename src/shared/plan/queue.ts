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

type PlanManifest = Pick<Manifest, 'items' | 'topics' | 'interview'> & Partial<Pick<Manifest, 'speaking'>>;

export interface PlanInput {
  now: Date;
  tzOffset: number;
  manifest: PlanManifest;
  states: ReadonlyMap<string, MemoryState>;
  schedulers: Schedulers;
  /** Добавить говорение (не в минимальный день). */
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
/** Доля новых выражений из дорожки собеседований (принцип III, specs/015-interview-track, FR-112). */
export const INTERVIEW_SHARE = 0.25;
/** Доля следующего этапа в остальных новых (принцип III, FR-033). */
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
 * Новые выражения дня: около 25% — дорожка собеседований по её порядку; в остальных около 80% — текущий этап
 * (недоученное из прошлых — после него), около 20% — следующий, если он есть в контенте (FR-033, FR-112). Не хватает
 * одного — добираем из другого. Дорожка первой: занятие часто заканчивают раньше, а завтра план собирается заново.
 */
export function pickNew(manifest: Pick<Manifest, 'items' | 'topics' | 'interview'>, states: ReadonlyMap<string, MemoryState>, currentStage: StageId, count: number): ItemIndexEntry[] {
  if (count <= 0) return [];
  const all = unintroduced(manifest, states, 2);
  const trackTopics = (manifest.interview ?? []).map((step) => step.topic);
  const track = trackTopics.flatMap((topic) => all.filter((item) => item.topic === topic));
  const rest = all.filter((item) => !trackTopics.includes(item.topic));
  const current = [...rest.filter((item) => item.stage === currentStage), ...rest.filter((item) => item.stage < currentStage)];
  const next = rest.filter((item) => item.stage === currentStage + 1);

  const restCount = count - Math.min(track.length, Math.round(count * INTERVIEW_SHARE));
  const nextCount = Math.min(next.length, Math.round(restCount * NEXT_STAGE_SHARE));
  const fromCurrent = current.slice(0, restCount - nextCount);
  const fromNext = next.slice(0, restCount - fromCurrent.length);
  const fromTrack = track.slice(0, count - fromCurrent.length - fromNext.length);
  return [...fromTrack, ...fromCurrent, ...fromNext];
}

/** Номер шага дорожки, до которого дошла очередь: первый, где ещё есть невведённые выражения; все пройдены — длина дорожки. */
export function interviewStep(manifest: Pick<Manifest, 'items' | 'topics' | 'interview'>, states: ReadonlyMap<string, MemoryState>): number {
  const steps = manifest.interview ?? [];
  const left = new Set(unintroduced(manifest, states, 2).map((item) => item.topic));
  const step = steps.findIndex(({ topic }) => left.has(topic));
  return step === -1 ? steps.length : step;
}

/**
 * Говорение: новое задание и то, что пора повторить, чередуются, иначе повторы вытесняют новые вопросы. Новые идут по
 * очереди из дорожки собеседований и из этапа (FR-031, FR-113); вопросы дорожки приходят вместе со словами для них,
 * поэтому открыты шаги до текущего включительно.
 */
export function pickSpeaking(input: Pick<PlanInput, 'now' | 'tzOffset' | 'states' | 'currentStage' | 'manifest'>): PlannedTask | null {
  const { manifest, states } = input;
  const limit = endOfToday(input.now, input.tzOffset).getTime();
  const tasks = (manifest.speaking ?? []).filter((task) => task.format !== 'stage_control');
  const due = tasks
    .map((task) => ({ task, state: states.get(task.id) }))
    .filter(({ state }) => state && effectiveMode(state, input.now) !== 'suspended' && Date.parse(state.due) <= limit)
    .sort((a, b) => Date.parse(a.state!.due) - Date.parse(b.state!.due));

  const steps = manifest.interview ?? [];
  const track = new Set(steps.flatMap((step) => step.speaking));
  const open = steps.slice(0, interviewStep(manifest, states) + 1).flatMap((step) => step.speaking);
  const fromTrack = open.find((id) => !states.has(id));
  const fromStage = tasks.find((task) => task.stage <= input.currentStage && !track.has(task.id) && !states.has(task.id))?.id;
  const done = tasks.filter((task) => states.has(task.id));
  const trackDone = done.filter((task) => track.has(task.id)).length;
  const fresh = trackDone <= done.length - trackDone ? (fromTrack ?? fromStage) : (fromStage ?? fromTrack);

  const last = done.map((task) => states.get(task.id)!).sort((a, b) => b.lastAnsweredAt.localeCompare(a.lastAnsweredAt))[0];
  const repeat = due[0]?.task.id;
  const chosen = last && last.reps <= 1 ? (repeat ?? fresh) : (fresh ?? repeat);
  return chosen ? { subjectId: chosen, topicId: 'speaking', kind: 'speaking' } : null;
}

/** Место говорения: после первой порции, но не внутри проверки темы и не между ней и первым новым (FR-114). */
function speakingIndex(tasks: PlannedTask[]): number {
  let seconds = 0;
  let at = 0;
  while (at < tasks.length && (seconds < PORTION_SECONDS || tasks[at - 1]?.kind === 'entry_check')) seconds += TASK_SECONDS[tasks[at++]!.kind];
  return at;
}

/** План дня: разминка → повторы → новые выражения по темам, говорение — после первой порции (FR-018, FR-022). */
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
    // Состав тем зависит от числа новых (доли дорожки и этапов), поэтому после уменьшения план собирается заново.
    for (let count = input.newAllowance - 1; news.length > 0 && plannedSeconds(news) > left; count--) news = introduce(count);
  }

  const tasks = [...(warmup.length >= 3 ? warmup : []), ...reviews, ...news];
  const speaking = input.speaking ? pickSpeaking(input) : null;
  if (speaking) tasks.splice(speakingIndex(tasks), 0, speaking);

  return {
    tasks,
    dueCount: reviews.length,
    newCount: news.filter((task) => task.kind === 'new').length,
  };
}

/** Индекс в очереди, куда вернуть выражение после «Не вспомнил» или шага обучения (FR-016). */
export function reinsertAt(queueLength: number, position: number, gap = 4): number {
  return Math.min(queueLength, position + gap);
}

export type { ExerciseView };
