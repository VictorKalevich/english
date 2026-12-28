import type { EventsResponse } from '../../shared/api.ts';
import type { AnswerEvent } from '../../shared/events.ts';
import { api, ApiError } from '../api/client.ts';
import { mergeServer } from '../store/data.ts';
import { nextBatch, pendingEvents, removeEvents, sendFailed } from './outbox.ts';

/** Пауза перед повтором неудачной отправки: ответы должны дойти в течение минуты после возврата сети (SC-004). */
const RETRY_MS = 5_000;
/** Дольше отправка не ждёт: при обрыве связи запрос может зависнуть без ошибки. */
const TIMEOUT_MS = 20_000;

let flushing: Promise<void> | null = null;
let inFlight: AbortController | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

/** Отправляет очередь ответов пачками по 50; при обрыве связи повторяет сама (FR-037). */
export function flush(): Promise<void> {
  flushing ??= run().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Сеть вернулась: зависший запрос прерывается и отправка начинается заново. Повтор безопасен — сервер узнаёт ответы по id. */
export async function restartFlush(): Promise<void> {
  inFlight?.abort();
  await flushing;
  await flush();
}

async function send(events: AnswerEvent[]): Promise<EventsResponse | null> {
  const controller = new AbortController();
  inFlight = controller;
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await api<EventsResponse | null>('/events', { body: { events }, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
    inFlight = null;
  }
}

function retryLater(): void {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => void flush(), RETRY_MS);
}

async function run(): Promise<void> {
  clearTimeout(retryTimer);
  for (;;) {
    const batch = await nextBatch();
    if (batch.length === 0) return;
    let response: EventsResponse | null;
    try {
      response = await send(batch);
    } catch (error) {
      sendFailed.value = true;
      if (error instanceof ApiError && error.status === 400) {
        console.error('Сервер отклонил пачку ответов', error);
      }
      if (error instanceof ApiError && error.status === 0) retryLater();
      return;
    }
    // Связь оборвалась посреди ответа сервера
    if (!response) {
      sendFailed.value = true;
      return retryLater();
    }
    sendFailed.value = false;
    if (response.rejected.length) console.warn('Отклонённые ответы', response.rejected);
    await removeEvents([...response.accepted, ...response.duplicates, ...response.rejected.map((r) => r.id)]);
    await mergeServer(response, await pendingEvents());
  }
}
