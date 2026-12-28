import { signal } from '@preact/signals';
import type { EventsResponse, Learner, StateResponse, StudyDay } from '../../shared/api.ts';
import type { Manifest } from '../../shared/content/types.ts';
import type { AnswerEvent } from '../../shared/events.ts';
import { withPersonal, type PersonalCard } from '../../shared/personal.ts';
import { applyEvent, type MemoryState } from '../../shared/srs/apply-event.ts';
import { getSchedulers, retentionFor, type RetentionClass, type Schedulers } from '../../shared/srs/scheduler.ts';
import { api, ApiError } from '../api/client.ts';
import { cleanOldFiles } from '../content/cleanup.ts';
import { loadManifest } from '../content/loader.ts';
import { pendingEvents } from '../offline/outbox.ts';
import { setPreferredVoice } from '../speech/speak.ts';
import { me } from './session.ts';
import { claimDevice, clearDevice, dropSnapshot, readSnapshot, saveSnapshot, type Snapshot } from './snapshot.ts';

export const learner = signal<Learner | null>(null);
export const memory = signal<ReadonlyMap<string, MemoryState>>(new Map());
export const days = signal<StudyDay[]>([]);
/** Указатель контента вместе с личными карточками. */
export const manifest = signal<Manifest | null>(null);
/** Свои фразы из разбора с Claude (specs/014-claude-review). */
export const cards = signal<PersonalCard[]>([]);
/** Сервер не ответил: на экране копия прогресса с этого устройства. */
export const stale = signal(false);

/** Дольше ответа не ждём: при обрыве связи запрос может зависнуть без ошибки и задержать следующие. */
const TIMEOUT_MS = 20_000;

/** Последнее подтверждённое сервером состояние — то, что лежит в копии на устройстве. */
let confirmed: Snapshot | null = null;
let opening: Promise<void> | null = null;
let refreshing: Promise<void> | null = null;
/** Растёт при выходе: ответ, запрошенный до него, применять нельзя. */
let epoch = 0;
/** Растёт с каждой принятой пачкой: прогресс, запрошенный до неё, уже устарел. */
let accepted = 0;
let loadedSchedulers: Schedulers | null = null;

/** Планировщики после загрузки данных — для синхронных расчётов на экранах. */
export function schedulersSync(): Schedulers | null {
  return loadedSchedulers;
}

/**
 * Данные для занятия и главного экрана. Первый вызов отдаёт копию с устройства сразу, а сервер догоняет в фоне;
 * `reload` — дождаться сервера.
 */
export function ensureData(reload = false): Promise<void> {
  if (reload) return refresh();
  opening ??= open().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

/** Ждёт обновления, которое уже идёт, но не дольше `ms`: занятие лучше собирать по свежим данным. */
export async function settleRefresh(ms: number): Promise<void> {
  if (!refreshing) return;
  await Promise.race([refreshing.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, ms))]);
}

async function open(): Promise<void> {
  const fromServer = refresh();
  fromServer.catch(() => undefined);
  if (!(await openSnapshot())) await fromServer;
}

async function openSnapshot(): Promise<boolean> {
  const startedAt = epoch;
  const snapshot = await readSnapshot();
  if (!snapshot) return false;
  try {
    const view = await prepare(snapshot);
    // Пока копия читалась, сервер мог ответить первым или сообщить, что сессии больше нет
    if (epoch === startedAt && !confirmed) show(snapshot, view);
    return confirmed !== null;
  } catch {
    return false;
  }
}

function refresh(): Promise<void> {
  refreshing ??= load().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function retentionOf(m: Manifest, subjectId: string): RetentionClass | null {
  const item = m.items.find((i) => i.id === subjectId);
  if (item) return retentionFor(item.group);
  return m.speaking.some((task) => task.id === subjectId) ? 'speaking' : null;
}

async function replayPending(map: Map<string, MemoryState>, events: AnswerEvent[], m: Manifest, subjects?: Set<string>): Promise<void> {
  const schedulers = await getSchedulers();
  for (const event of events) {
    if (subjects && !subjects.has(event.subjectId)) continue;
    const next = applyEvent(map.get(event.subjectId) ?? null, event, retentionOf(m, event.subjectId), schedulers);
    if (next) map.set(event.subjectId, next);
  }
}

interface View {
  manifest: Manifest;
  memory: Map<string, MemoryState>;
}

/** Состояние сервера и поверх него — ещё не отправленные ответы. */
async function prepare(snapshot: Snapshot): Promise<View> {
  loadedSchedulers = await getSchedulers();
  const m = withPersonal(await loadManifest(snapshot.contentVersion), snapshot.cards ?? []);
  const map = new Map(snapshot.states.map((s) => [s.subjectId, s]));
  await replayPending(map, await pendingEvents(), m);
  return { manifest: m, memory: map };
}

function show(snapshot: Snapshot, view: View): void {
  const { isAdmin, ...user } = snapshot.user;
  confirmed = snapshot;
  manifest.value = view.manifest;
  learner.value = snapshot.learner;
  days.value = snapshot.days;
  cards.value = snapshot.cards ?? [];
  memory.value = view.memory;
  me.value = { user, isAdmin };
  setPreferredVoice(snapshot.learner.voiceUri);
}

async function load(): Promise<void> {
  const startedAt = epoch;
  for (;;) {
    const before = accepted;
    let state: StateResponse;
    try {
      state = await api<StateResponse>('/state', { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      if (epoch !== startedAt) return;
      if (error instanceof ApiError && error.status === 401) {
        reset();
        await dropSnapshot();
        me.value = null;
      } else stale.value = true;
      throw error;
    }
    if (epoch !== startedAt) return;
    await claimDevice(state.user.id);
    const { user, learner, states, days, contentVersion, cards } = state;
    const snapshot: Snapshot = { user, learner, states, days, contentVersion, cards };
    const view = await prepare(snapshot);
    if (epoch !== startedAt) return;
    if (accepted !== before) continue;
    show(snapshot, view);
    stale.value = false;
    await saveSnapshot(snapshot);
    void cleanOldFiles(view.manifest).catch((error) => console.warn('Старые файлы не удалены', error));
    return;
  }
}

/** Настройки сохранены на сервере. */
export function applyLearner(next: Learner): void {
  learner.value = next;
  if (!confirmed) return;
  confirmed = { ...confirmed, learner: next };
  void saveSnapshot(confirmed);
}

/** Список своих фраз изменился на сервере. */
export async function applyCards(next: PersonalCard[]): Promise<void> {
  if (!confirmed) return;
  const startedAt = epoch;
  // Прогресс, запрошенный до изменения, пришёл бы со старым списком
  accepted += 1;
  confirmed = { ...confirmed, cards: next };
  void saveSnapshot(confirmed);
  const m = withPersonal(await loadManifest(confirmed.contentVersion), next);
  if (epoch !== startedAt) return;
  manifest.value = m;
  cards.value = next;
}

/** Выход или удаление аккаунта: личные данные не остаются ни в памяти, ни на устройстве. */
export async function forgetAccount(): Promise<void> {
  reset();
  await clearDevice();
  me.value = null;
}

function reset(): void {
  epoch += 1;
  confirmed = null;
  opening = null;
  learner.value = null;
  memory.value = new Map();
  days.value = [];
  cards.value = [];
  manifest.value = null;
  stale.value = false;
}

/** Новые выражения, которые начаты сегодня, но сервером ещё не засчитаны: дневная норма должна их учитывать. */
export function unsentNews(isToday: (at: Date) => boolean): number {
  const known = new Set(confirmed?.states.map((s) => s.subjectId));
  const unsent = [...memory.value.values()].filter((s) => !known.has(s.subjectId) && s.reps > 0 && isToday(new Date(s.lastAnsweredAt)));
  return unsent.filter((s) => manifest.value?.items.some((item) => item.id === s.subjectId)).length;
}

/** Применяет ответ на устройстве сразу, не дожидаясь сервера (порция без сети, research.md R6). */
export async function applyLocal(event: AnswerEvent): Promise<MemoryState | null> {
  const m = manifest.value;
  if (!m) return null;
  const map = new Map(memory.value);
  await replayPending(map, [event], m);
  memory.value = map;
  return map.get(event.subjectId) ?? null;
}

/** Ответ сервера главнее; поверх него — ещё не отправленные ответы по тем же предметам. */
export async function mergeServer(response: EventsResponse, stillPending: AnswerEvent[]): Promise<void> {
  if (!confirmed) return;
  const startedAt = epoch;
  accepted += 1;
  const states = new Map(confirmed.states.map((s) => [s.subjectId, s]));
  for (const state of response.states) states.set(state.subjectId, state);
  const merged = mergeDays(confirmed.days, response.days);
  confirmed = { ...confirmed, states: [...states.values()], learner: response.learner, days: merged };
  void saveSnapshot(confirmed);

  const m = manifest.value;
  const map = new Map(memory.value);
  for (const state of response.states) map.set(state.subjectId, state);
  if (m) await replayPending(map, stillPending, m, new Set(response.states.map((s) => s.subjectId)));
  if (epoch !== startedAt) return;
  memory.value = map;
  learner.value = response.learner;
  days.value = merged;
}

function mergeDays(before: StudyDay[], changed: StudyDay[]): StudyDay[] {
  const byDay = new Map(before.map((d) => [d.dayKey, d]));
  for (const day of changed) byDay.set(day.dayKey, day);
  return [...byDay.values()].sort((a, b) => a.dayKey.localeCompare(b.dayKey));
}
