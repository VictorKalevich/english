import { createStore, del, get, set } from 'idb-keyval';
import type { Session } from '../../shared/plan/session.ts';

/** Начатое занятие на устройстве: его можно продолжить после перезагрузки (FR-023). */
const store = createStore('english-coach-session', 'session');
const KEY = 'current';

export function readSavedSession(): Promise<Session | undefined> {
  return get<Session>(KEY, store).catch(() => undefined);
}

export async function saveSession(session: Session): Promise<void> {
  await set(KEY, session, store).catch(() => undefined);
}

export async function dropSavedSession(): Promise<void> {
  await del(KEY, store).catch(() => undefined);
}
