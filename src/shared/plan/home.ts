import type { Manifest } from '../content/types.ts';
import { isHeld, type MemoryState } from '../srs/apply-event.ts';
import { addDays, dayKey, daysBetween } from './day.ts';
import { TASK_SECONDS } from './queue.ts';

export interface NextSession {
  /** `today` — есть работа сегодня; иначе день следующего занятия. */
  when: 'today' | 'tomorrow' | 'later';
  dayKey: string;
  reviews: number;
  news: number;
  minutes: number;
}

export interface NextSessionInput {
  now: Date;
  tzOffset: number;
  manifest: Pick<Manifest, 'items'>;
  states: ReadonlyMap<string, MemoryState>;
  /** Сколько новых ещё можно ввести сегодня и есть ли что вводить. */
  newLeftToday: number;
  /** Новых в день по умолчанию — для оценки следующего дня. */
  newPerDay: number;
  hasUnintroduced: boolean;
}

/** Ключ дня, к концу которого предмет надо повторить. */
function dueDay(state: MemoryState, tzOffset: number): string {
  return dayKey(new Date(state.due), tzOffset);
}

/** Когда следующее занятие и сколько в нём работы (FR-028, SC-005): ответ есть в любом состоянии. */
export function nextSession(input: NextSessionInput): NextSession {
  const today = dayKey(input.now, input.tzOffset);
  const items = new Set(input.manifest.items.map((item) => item.id));
  const perDay = new Map<string, number>();
  for (const state of input.states.values()) {
    if (!items.has(state.subjectId)) continue;
    const day = dueDay(state, input.tzOffset);
    const key = day < today ? today : day;
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }
  const minutes = (reviews: number, news: number) => Math.max(1, Math.round((reviews * TASK_SECONDS.review + news * TASK_SECONDS.new) / 60));

  const todayReviews = perDay.get(today) ?? 0;
  const todayNews = input.hasUnintroduced ? Math.max(0, input.newLeftToday) : 0;
  if (todayReviews > 0 || todayNews > 0) {
    return { when: 'today', dayKey: today, reviews: todayReviews, news: todayNews, minutes: minutes(todayReviews, todayNews) };
  }

  const futureDays = [...perDay.keys()].filter((day) => day > today).sort();
  const tomorrow = addDays(today, 1);
  const day = input.hasUnintroduced ? tomorrow : (futureDays[0] ?? tomorrow);
  const reviews = [...perDay.entries()].filter(([key]) => key > today && key <= day).reduce((sum, [, n]) => sum + n, 0);
  const news = input.hasUnintroduced ? input.newPerDay : 0;
  return { when: daysBetween(today, day) === 1 ? 'tomorrow' : 'later', dayKey: day, reviews, news, minutes: minutes(reviews, news) };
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
