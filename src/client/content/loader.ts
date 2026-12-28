import { createStore, get, set } from 'idb-keyval';
import type { Item, Manifest, SpeakingTask, Topic } from '../../shared/content/types.ts';

export const contentStore = createStore('english-coach-content', 'files');
const memory = new Map<string, unknown>();

/** Файлы контента с хешем в имени неизменяемы: кешируем в памяти и в IndexedDB (research.md R7). */
async function loadFile<T>(path: string): Promise<T> {
  if (memory.has(path)) return memory.get(path) as T;
  const cached = await get<T>(path, contentStore).catch(() => undefined);
  if (cached !== undefined) {
    memory.set(path, cached);
    return cached;
  }
  const response = await fetch(`/content/${path}`);
  if (!response.ok) throw new Error(`Не удалось загрузить ${path}`);
  const data = (await response.json()) as T;
  memory.set(path, data);
  await set(path, data, contentStore).catch(() => undefined);
  return data;
}

export function loadManifest(version: string): Promise<Manifest> {
  return loadFile<Manifest>(`manifest.${version}.json`);
}

export function loadTopic(manifest: Manifest, topicId: string): Promise<Topic> {
  const entry = manifest.topics.find((topic) => topic.id === topicId);
  if (!entry) throw new Error(`Темы ${topicId} нет в контенте`);
  return loadFile<Topic>(entry.file);
}

/** Полные тексты выражений: загружает нужные темы заранее, чтобы порция работала без сети. */
export async function loadItems(manifest: Manifest, topicIds: Iterable<string>): Promise<Map<string, Item>> {
  const topics = await Promise.all([...new Set(topicIds)].map((id) => loadTopic(manifest, id)));
  return new Map(topics.flatMap((topic) => topic.items.map((item) => [item.id, item] as const)));
}

export async function loadSpeaking(manifest: Manifest, stage: number): Promise<SpeakingTask[]> {
  const file = manifest.speakingFiles[String(stage)];
  if (!file) return [];
  return (await loadFile<{ tasks: SpeakingTask[] }>(file)).tasks;
}
