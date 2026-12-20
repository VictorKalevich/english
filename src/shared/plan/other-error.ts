import type { ErrorKind, ItemIndexEntry } from '../content/types.ts';
import type { MemoryState } from '../srs/apply-event.ts';

/**
 * Упражнение на вид ошибки после «Другая ошибка» (research.md R8): сначала невведённое выражение `kind = mistake`
 * с этим видом, иначе — то, что повторялось давнее всего. Для `other` упражнения нет.
 */
export function pickMistakeItem(
  items: ItemIndexEntry[],
  states: ReadonlyMap<string, MemoryState>,
  errorKind: ErrorKind,
  exclude: ReadonlySet<string> = new Set(),
): ItemIndexEntry | null {
  if (errorKind === 'other') return null;
  const candidates = items.filter((item) => item.kind === 'mistake' && item.errorKind === errorKind && !exclude.has(item.id));
  const fresh = candidates.find((item) => !states.has(item.id));
  if (fresh) return fresh;
  const seen = candidates
    .map((item) => ({ item, at: Date.parse(states.get(item.id)?.lastAnsweredAt ?? '') || 0 }))
    .sort((a, b) => a.at - b.at);
  return seen[0]?.item ?? null;
}
