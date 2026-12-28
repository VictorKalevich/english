import { signal } from '@preact/signals';
import { clear, createStore, del, delMany, entries, set } from 'idb-keyval';
import { compareEvents, MAX_BATCH, type AnswerEvent } from '../../shared/events.ts';

const store = createStore('english-coach-outbox', 'events');

/** Число неотправленных ответов — для метки на экране (FR-037). */
export const pendingCount = signal(0);
/** Последняя отправка не удалась. Обычная отправка в фоне длится доли секунды, и метки о ней нет. */
export const sendFailed = signal(false);

/** Копия очереди в памяти: когда вкладка закрывается, читать IndexedDB уже поздно. */
let queued: AnswerEvent[] = [];

async function refreshQueue(): Promise<void> {
  queued = await pendingEvents();
  pendingCount.value = queued.length;
}

export function queuedNow(): AnswerEvent[] {
  return queued.slice(0, MAX_BATCH);
}

export async function enqueue(event: AnswerEvent): Promise<void> {
  queued = [...queued, event];
  await set(event.id, event, store);
  await refreshQueue();
}

export async function pendingEvents(): Promise<AnswerEvent[]> {
  const all = (await entries<string, AnswerEvent>(store).catch(() => [])).map(([, event]) => event);
  return all.sort(compareEvents);
}

export async function nextBatch(): Promise<AnswerEvent[]> {
  return (await pendingEvents()).slice(0, MAX_BATCH);
}

export async function removeEvents(ids: string[]): Promise<void> {
  if (ids.length === 1) await del(ids[0]!, store);
  else if (ids.length > 1) await delMany(ids, store);
  await refreshQueue();
}

export async function clearOutbox(): Promise<void> {
  await clear(store).catch(() => undefined);
  await refreshQueue();
}

void refreshQueue();
