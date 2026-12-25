import { compareEvents } from '../events.ts';
import { applyEvent, type MemoryEvent, type MemoryState } from './apply-event.ts';
import type { RetentionClass, Schedulers } from './scheduler.ts';

/** Пересобирает состояние предмета из всех его событий (research.md R6). */
export function replay(events: MemoryEvent[], retention: RetentionClass | null, schedulers: Schedulers): MemoryState | null {
  return [...events].sort(compareEvents).reduce<MemoryState | null>((state, event) => applyEvent(state, event, retention, schedulers), null);
}
