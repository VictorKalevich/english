import type { ItemIndexEntry, TopicIndexEntry } from '../content/types.ts';
import type { Rating } from '../events.ts';
import type { MemoryState } from '../srs/apply-event.ts';

export const ENTRY_CHECK_SIZE = 5;

/**
 * Выражения для проверки перед новой темой (FR-019): только если тема ещё не начата; сначала ядро, в порядке темы.
 * `null` — проверка не нужна.
 */
export function entryCheckItems(
  topic: TopicIndexEntry,
  index: ReadonlyMap<string, ItemIndexEntry>,
  states: ReadonlyMap<string, MemoryState>,
): string[] | null {
  if (topic.items.some((id) => states.has(id))) return null;
  const eligible = topic.items.map((id) => index.get(id)).filter((item): item is ItemIndexEntry => Boolean(item) && item!.group !== 'recognition');
  if (eligible.length < ENTRY_CHECK_SIZE) return null;
  const core = eligible.filter((item) => item.group === 'core');
  const rest = eligible.filter((item) => item.group !== 'core');
  return [...core, ...rest].slice(0, ENTRY_CHECK_SIZE).map((item) => item.id);
}

export interface EntryOutcome {
  /** Все задания на «Легко»: тема засчитана, её выражения — как после «Я это знаю». */
  topicKnown: boolean;
  /** Выражения, оценённые «Легко»: известны, даже если тема изучается дальше. */
  known: string[];
}

export function entryOutcome(answers: Array<{ subjectId: string; rating: Rating | null }>): EntryOutcome {
  const rated = answers.filter((a) => a.rating !== null);
  const known = rated.filter((a) => a.rating === 4).map((a) => a.subjectId);
  return { topicKnown: rated.length >= ENTRY_CHECK_SIZE && known.length === rated.length, known };
}
