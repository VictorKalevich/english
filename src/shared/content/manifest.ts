import type { ItemIndexEntry, Manifest, Topic, TopicIndexEntry } from './types.ts';

export function sortTopics<T extends { stage: number; order: number }>(topics: T[]): T[] {
  return [...topics].sort((a, b) => a.stage - b.stage || a.order - b.order);
}

export function indexItems(topics: Topic[]): ItemIndexEntry[] {
  return sortTopics(topics).flatMap((topic) =>
    topic.items.map((item) => ({
      id: item.id,
      topic: topic.id,
      stage: topic.stage,
      group: item.group,
      why: item.why,
      kind: item.kind,
      ...(item.errorKind ? { errorKind: item.errorKind } : {}),
    })),
  );
}

/** Все файлы контента этой версии — пути внутри `/content/`. */
export function contentFiles(manifest: Pick<Manifest, 'version' | 'topics' | 'speakingFiles'>): string[] {
  return [`manifest.${manifest.version}.json`, ...manifest.topics.map((topic) => topic.file), ...Object.values(manifest.speakingFiles)];
}

export function topicEntry(topic: Topic, file: string): TopicIndexEntry {
  return {
    id: topic.id,
    stage: topic.stage,
    order: topic.order,
    title: topic.title,
    benefit: topic.benefit,
    items: topic.items.map((item) => item.id),
    file,
  };
}
