import { clear, createStore, del, get, set } from 'idb-keyval';
import type { StateResponse } from '../../shared/api.ts';
import { clearOutbox } from '../offline/outbox.ts';
import { clearReports } from '../offline/reports.ts';
import { dropSavedSession } from '../session/saved.ts';

/** Прогресс, подтверждённый сервером. Неотправленные ответы сюда не входят: они лежат в очереди и накладываются сверху. */
export type Snapshot = Pick<StateResponse, 'user' | 'learner' | 'states' | 'days' | 'contentVersion'> & Partial<Pick<StateResponse, 'cards'>>;

const store = createStore('english-coach-state', 'state');
/** Версия — часть ключа: при смене формата старая копия просто не найдётся. */
const KEY = 'snapshot.v1';
const OWNER = 'owner';

export function readSnapshot(): Promise<Snapshot | undefined> {
  return get<Snapshot>(KEY, store).catch(() => undefined);
}

export async function saveSnapshot(snapshot: Snapshot): Promise<void> {
  await set(KEY, snapshot, store).catch(() => undefined);
}

/** Сессия закончилась: копию показывать нельзя, но неотправленные ответы ждут нового входа. */
export async function dropSnapshot(): Promise<void> {
  await del(KEY, store).catch(() => undefined);
}

/** Удаляет с устройства всё личное: прогресс, занятие, неотправленные ответы и сообщения. Тексты заданий остаются. */
export async function clearDevice(): Promise<void> {
  await Promise.all([clear(store).catch(() => undefined), clearOutbox(), clearReports(), dropSavedSession()]);
}

/** Вошёл другой человек: ответы прежнего не должны уйти в его аккаунт. */
export async function claimDevice(userId: string): Promise<void> {
  const owner = await get<string>(OWNER, store).catch(() => undefined);
  if (owner === userId) return;
  if (owner !== undefined) await clearDevice();
  await set(OWNER, userId, store).catch(() => undefined);
}
