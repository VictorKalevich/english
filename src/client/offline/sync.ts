import { OWNER_HEADER, type EventsResponse } from '../../shared/api.ts';
import type { AnswerEvent } from '../../shared/events.ts';
import { retryDelay } from '../../shared/retry.ts';
import { api, ApiError } from '../api/client.ts';
import { ensureData, mergeServer, stale } from '../store/data.ts';
import { me } from '../store/session.ts';
import { nextBatch, pendingCount, pendingEvents, queuedNow, removeEvents, sendFailed } from './outbox.ts';

/** Столько ответов уходит сразу; меньше — ждут таймера, конца порции или скрытия экрана (specs/016-cloudflare-load, FR-121). */
const BATCH_SIZE = 5;
const BATCH_WAIT_MS = 20_000;
/** Дольше отправка не ждёт: при обрыве связи запрос может зависнуть без ошибки. */
const TIMEOUT_MS = 20_000;

let flushing: Promise<void> | null = null;
let inFlight: AbortController | null = null;
let batchTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
/** Ошибки сервера подряд. */
let failures = 0;

/** Отправляет всю очередь ответов пачками до 50; неудачную отправку повторяет сама (FR-037). */
export function flush(): Promise<void> {
  flushing ??= run().finally(() => {
    flushing = null;
    if (pendingCount.value > 0 && !sendFailed.value) flushSoon();
  });
  return flushing;
}

/** Новый ответ в очереди: отправить вместе со следующими. Без связи — сразу, чтобы метка появилась без задержки (FR-122). */
export function flushSoon(): void {
  if (retryTimer !== undefined) return;
  if (pendingCount.value >= BATCH_SIZE || !navigator.onLine || stale.value) void flush();
  else batchTimer ??= setTimeout(() => void flush(), BATCH_WAIT_MS);
}

/** Отправляет очередь и ждёт, но не дольше `ms`: выход и выгрузка не должны зависеть от связи (FR-123). */
export async function flushWithin(ms = 3_000): Promise<void> {
  await Promise.race([flush().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, ms))]);
}

/** Сеть вернулась: зависший запрос прерывается и отправка начинается заново. Повтор безопасен — сервер узнаёт ответы по id. */
export async function restartFlush(): Promise<void> {
  inFlight?.abort();
  await flushing;
  await flush();
}

async function send(events: AnswerEvent[], owner: string, keepalive: boolean): Promise<EventsResponse | null> {
  const controller = new AbortController();
  inFlight = controller;
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await api<EventsResponse | null>('/events', { body: { events }, headers: { [OWNER_HEADER]: owner }, signal: controller.signal, keepalive });
  } finally {
    clearTimeout(timeout);
    inFlight = null;
  }
}

function fail(status: number): void {
  sendFailed.value = true;
  failures = status === 0 ? 0 : failures + 1;
  const delay = retryDelay(status, failures);
  if (delay !== null) retryTimer = setTimeout(() => void flush(), delay);
}

/** На этом устройстве уже вошёл другой: загрузка его данных удаляет чужие ответы, а новая страница — занятие из памяти. */
async function switchUser(): Promise<void> {
  await ensureData(true).catch(() => undefined);
  location.assign('/');
}

async function run(): Promise<void> {
  clearTimeout(batchTimer);
  clearTimeout(retryTimer);
  batchTimer = retryTimer = undefined;
  for (;;) {
    // Вход закончился: ответы ждут на устройстве своего ученика
    const owner = me.value?.user.id;
    if (!owner) return;
    // Вкладка закрывается: прочитать очередь с диска уже не успеть, поэтому до запроса здесь нет ни одного ожидания
    const hidden = document.visibilityState === 'hidden';
    const batch = hidden ? queuedNow() : await nextBatch();
    if (batch.length === 0) return;
    let response: EventsResponse | null;
    try {
      response = await send(batch, owner, hidden);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 400) console.error('Сервер отклонил пачку ответов', error);
      if (status === 409) return switchUser();
      return fail(status);
    }
    // Связь оборвалась посреди ответа сервера
    if (!response) return fail(0);
    failures = 0;
    sendFailed.value = false;
    if (response.rejected.length) console.warn('Отклонённые ответы', response.rejected);
    await removeEvents([...response.accepted, ...response.duplicates, ...response.rejected.map((r) => r.id)]);
    await mergeServer(response, await pendingEvents());
  }
}
