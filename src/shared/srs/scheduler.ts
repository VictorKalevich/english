import { DefaultScheduler } from 'ts-fsrs';

/** Класс удержания: группа выражения или задание на говорение (research.md R3). */
export type RetentionClass = 'core' | 'active' | 'familiar' | 'speaking';

export const DESIRED_RETENTION: Record<RetentionClass, number> = {
  core: 0.93,
  active: 0.9,
  familiar: 0.85,
  speaking: 0.9,
};

function createScheduler(desiredRetention: number) {
  return DefaultScheduler({ version: 'FSRS-7', desiredRetention, enableFuzz: true });
}

export type Scheduler = Awaited<ReturnType<typeof createScheduler>>;
export type FsrsCard = ReturnType<Scheduler['newCard']>;
export type Schedulers = Record<RetentionClass, Scheduler>;

/** Карточка в JSON: даты — строки ISO. */
export type StoredCard = Omit<FsrsCard, 'dueAt' | 'lastReviewAt'> & { dueAt: string; lastReviewAt: string | null };

let schedulers: Promise<Schedulers> | null = null;

/** Планировщики создаются один раз на модуль: DefaultScheduler асинхронный. */
export function getSchedulers(): Promise<Schedulers> {
  schedulers ??= (async () => {
    const entries = await Promise.all(
      (Object.keys(DESIRED_RETENTION) as RetentionClass[]).map(
        async (cls) => [cls, await createScheduler(DESIRED_RETENTION[cls])] as const,
      ),
    );
    return Object.fromEntries(entries) as Schedulers;
  })();
  return schedulers;
}

export function storeCard(card: FsrsCard): StoredCard {
  return JSON.parse(JSON.stringify(card)) as StoredCard;
}

export function reviveCard(card: StoredCard): FsrsCard {
  return { ...card, dueAt: new Date(card.dueAt), lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt) : null } as FsrsCard;
}

/** Вероятность вспомнить сейчас; у карточки без ответов — 0. */
export function retrievability(scheduler: Scheduler, card: StoredCard, now: Date): number {
  if (!card.lastReviewAt) return 0;
  const revived = reviveCard(card);
  const elapsed = Math.max(0, scheduler.chrono.difference(revived.lastReviewAt!, now));
  return scheduler.model.forgettingCurve(revived, elapsed);
}

/** Класс удержания по группе предмета; `recognition` вслух не тренируется (FR-013). */
export function retentionFor(group: 'core' | 'active' | 'familiar' | 'recognition' | 'speaking'): RetentionClass | null {
  return group === 'recognition' ? null : group;
}
