import type { Manifest } from '../content/types.ts';
import { isHeld, type MemoryState } from '../srs/apply-event.ts';
import { addDays, dayKey, dayStart } from './day.ts';
import { planDay, plannedSeconds, type PlanInput } from './queue.ts';

export interface NextSession {
  /** `today` — есть работа сегодня; иначе день следующего занятия. */
  when: 'today' | 'tomorrow' | 'later';
  dayKey: string;
  reviews: number;
  news: number;
  speaking: boolean;
  /** Всё занятие целиком: с разминкой, проверкой темы и говорением. */
  minutes: number;
}

export interface NextSessionInput extends Omit<PlanInput, 'newAllowance' | 'fillSeconds' | 'speaking'> {
  /** Сколько новых ещё можно ввести сегодня. */
  newLeftToday: number;
  /** Новых в день по умолчанию — для оценки следующего дня. */
  newPerDay: number;
}

/** Ключ дня, к концу которого предмет надо повторить. */
function dueDay(state: MemoryState, tzOffset: number): string {
  return dayKey(new Date(state.due), tzOffset);
}

/**
 * Когда следующее занятие и сколько в нём работы (FR-028, SC-005): ответ есть в любом состоянии. Считает тот же
 * планировщик, что собирает занятие, поэтому числа совпадают.
 */
export function nextSession(input: NextSessionInput): NextSession {
  const { tzOffset } = input;
  const today = dayKey(input.now, tzOffset);
  const estimate = (when: NextSession['when'], day: string, now: Date, newAllowance: number): NextSession => {
    const plan = planDay({ ...input, now, newAllowance, speaking: true });
    const speaking = plan.tasks.some((task) => task.kind === 'speaking');
    return { when, dayKey: day, reviews: plan.dueCount, news: plan.newCount, speaking, minutes: Math.max(1, Math.round(plannedSeconds(plan.tasks) / 60)) };
  };
  const hasWork = (next: NextSession) => next.reviews > 0 || next.news > 0;
  const endOf = (day: string) => new Date(dayStart(addDays(day, 1), tzOffset).getTime() - 1);

  const current = estimate('today', today, input.now, input.newLeftToday);
  if (hasWork(current)) return current;
  const tomorrow = addDays(today, 1);
  const next = estimate('tomorrow', tomorrow, endOf(tomorrow), input.newPerDay);
  if (hasWork(next)) return next;
  const items = new Set(input.manifest.items.map((item) => item.id));
  const later = [...input.states.values()]
    .filter((state) => items.has(state.subjectId))
    .map((state) => dueDay(state, tzOffset))
    .filter((day) => day > tomorrow)
    .sort()[0];
  return later ? estimate('later', later, endOf(later), input.newPerDay) : next;
}

export interface WeekDay {
  dayKey: string;
  reviews: number;
}

/** Повторы по дням на 7 дней вперёд; просроченное — на сегодня (FR-029). */
export function weekLoad(now: Date, tzOffset: number, manifest: Pick<Manifest, 'items'>, states: ReadonlyMap<string, MemoryState>): WeekDay[] {
  const today = dayKey(now, tzOffset);
  const keys = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const counts = new Map(keys.map((key) => [key, 0]));
  const items = new Set(manifest.items.map((item) => item.id));
  for (const state of states.values()) {
    if (!items.has(state.subjectId)) continue;
    const day = dueDay(state, tzOffset);
    const key = day < today ? today : day;
    if (counts.has(key)) counts.set(key, counts.get(key)! + 1);
  }
  return keys.map((key) => ({ dayKey: key, reviews: counts.get(key)! }));
}

export interface StageProgress {
  stage: number;
  core: number;
  held: number;
  share: number;
  /** Сколько выражений ядра осталось до порога этапа. */
  toGate: number;
}

/** Доля ядра этапа, которая держится в памяти: интервал ≥ 21 дня или «Я это знаю» (FR-029, FR-034). */
export function stageProgress(
  manifest: Pick<Manifest, 'items'>,
  states: ReadonlyMap<string, MemoryState>,
  stage: number,
  gateShare = 0.8,
): StageProgress {
  const core = manifest.items.filter((item) => item.stage === stage && item.group === 'core');
  const held = core.filter((item) => isHeld(states.get(item.id))).length;
  const share = core.length ? held / core.length : 0;
  return { stage, core: core.length, held, share, toGate: Math.max(0, Math.ceil(core.length * gateShare) - held) };
}

/** Контрольное задание этапа доступно, когда держится в памяти не меньше доли ядра из порога (FR-032). */
export function controlAvailable(progress: StageProgress, gateShare: number): boolean {
  return progress.core > 0 && progress.share >= gateShare;
}
