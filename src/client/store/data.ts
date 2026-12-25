import { signal } from '@preact/signals';
import type { EventsResponse, Learner, StateResponse, StudyDay } from '../../shared/api.ts';
import type { Manifest } from '../../shared/content/types.ts';
import type { AnswerEvent } from '../../shared/events.ts';
import { applyEvent, type MemoryState } from '../../shared/srs/apply-event.ts';
import { getSchedulers, retentionFor, type RetentionClass, type Schedulers } from '../../shared/srs/scheduler.ts';
import { api } from '../api/client.ts';
import { loadManifest } from '../content/loader.ts';
import { pendingEvents } from '../offline/outbox.ts';
import { setPreferredVoice } from '../speech/speak.ts';

export const learner = signal<Learner | null>(null);
export const memory = signal<ReadonlyMap<string, MemoryState>>(new Map());
export const days = signal<StudyDay[]>([]);
export const manifest = signal<Manifest | null>(null);

let loading: Promise<void> | null = null;
let loadedSchedulers: Schedulers | null = null;

/** Планировщики после загрузки данных — для синхронных расчётов на экранах. */
export function schedulersSync(): Schedulers | null {
  return loadedSchedulers;
}

/** Данные для занятия и главного экрана; загружаются один раз, `reload` — принудительно. */
export function ensureData(reload = false): Promise<void> {
  if (reload || !loading) loading = loadData().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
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

async function loadData(): Promise<void> {
  const state = await api<StateResponse>('/state');
  loadedSchedulers = await getSchedulers();
  const m = await loadManifest(state.contentVersion);
  const map = new Map(state.states.map((s) => [s.subjectId, s]));
  await replayPending(map, await pendingEvents(), m);
  manifest.value = m;
  learner.value = state.learner;
  days.value = state.days;
  memory.value = map;
  setPreferredVoice(state.learner.voiceUri);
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
  const m = manifest.value;
  const map = new Map(memory.value);
  for (const state of response.states) map.set(state.subjectId, state);
  if (m) await replayPending(map, stillPending, m, new Set(response.states.map((s) => s.subjectId)));
  memory.value = map;
  learner.value = response.learner;
  const byDay = new Map(days.value.map((d) => [d.dayKey, d]));
  for (const day of response.days) byDay.set(day.dayKey, day);
  days.value = [...byDay.values()].sort((a, b) => a.dayKey.localeCompare(b.dayKey));
}
