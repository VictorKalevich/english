import type { Manifest } from '../content/types.ts';
import type { MemoryState } from '../srs/apply-event.ts';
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
