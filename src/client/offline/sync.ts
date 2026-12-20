import type { EventsResponse } from '../../shared/api.ts';
import { api, ApiError } from '../api/client.ts';
import { mergeServer } from '../store/data.ts';
import { nextBatch, pendingEvents, removeEvents } from './outbox.ts';

let flushing: Promise<void> | null = null;

/** Отправляет очередь ответов пачками по 50; без сети тихо ждёт следующего раза (FR-037). */
export function flush(): Promise<void> {
  flushing ??= run().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function run(): Promise<void> {
  for (;;) {
    const batch = await nextBatch();
    if (batch.length === 0) return;
    let response: EventsResponse;
    try {
      response = await api<EventsResponse>('/events', { body: { events: batch } });
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        console.error('Сервер отклонил пачку ответов', error);
      }
      return;
    }
    if (response.rejected.length) console.warn('Отклонённые ответы', response.rejected);
    await removeEvents([...response.accepted, ...response.duplicates, ...response.rejected.map((r) => r.id)]);
    await mergeServer(response, await pendingEvents());
  }
}
