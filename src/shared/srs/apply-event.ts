import type { AnswerEvent, Rating } from '../events.ts';
import { nextRung, rungFromInterval, type Rung } from './rungs.ts';
import { reviveCard, storeCard, type FsrsCard, type RetentionClass, type Schedulers, type StoredCard } from './scheduler.ts';

export type MemoryMode = 'learning' | 'review' | 'known_pending' | 'suspended';

export interface MemoryState {
  subjectId: string;
  mode: MemoryMode;
  rung: Rung;
  due: string;
  card: StoredCard | null;
  scheduledDays: number;
  reps: number;
  /** Провалы с последнего «выучить заново». */
  lapses: number;
  lastReview: string | null;
  lastAnsweredAt: string;
  variantCursor: number;
}

export const KNOWN_INTERVAL_DAYS = 28;
export const POSTPONE_DAYS = 30;
const DAY_MS = 86_400_000;

/** Событие, которое применяется к памяти: всё, кроме служебных полей журнала. */
export type MemoryEvent = Pick<AnswerEvent, 'id' | 'subjectId' | 'kind' | 'rating' | 'answeredAt'>;

function plusDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * DAY_MS).toISOString();
}

function modeOf(card: FsrsCard): MemoryMode {
  return card.state === 2 ? 'review' : 'learning';
}

function withCard(base: MemoryState, card: FsrsCard, rung: Rung, at: string): MemoryState {
  const stored = storeCard(card);
  return {
    ...base,
    mode: modeOf(card),
    rung,
    due: stored.dueAt,
    card: stored,
    scheduledDays: card.scheduledDays,
    reps: base.reps + 1,
    lapses: card.lapses,
    lastReview: at,
    lastAnsweredAt: at,
    variantCursor: base.variantCursor + 1,
  };
}

function fresh(subjectId: string, at: string): MemoryState {
  return {
    subjectId,
    mode: 'learning',
    rung: 1,
    due: at,
    card: null,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
    lastAnsweredAt: at,
    variantCursor: 0,
  };
}

/**
 * Применяет одно событие журнала к состоянию памяти предмета (data-model.md, переходы memory_state.mode).
 * Чистая функция: одинаковый результат на устройстве и на сервере.
 * `retention = null` — предмет не планируется (группа recognition): состояние не создаётся.
 */
export function applyEvent(
  state: MemoryState | null,
  event: MemoryEvent,
  retention: RetentionClass | null,
  schedulers: Schedulers,
): MemoryState | null {
  if (retention === null) return state;
  const at = new Date(event.answeredAt).toISOString();
  const scheduler = schedulers[retention];
  const base = state ?? fresh(event.subjectId, at);
  const later = (next: MemoryState): MemoryState =>
    Date.parse(next.lastAnsweredAt) < Date.parse(base.lastAnsweredAt) ? { ...next, lastAnsweredAt: base.lastAnsweredAt } : next;

  switch (event.kind) {
    case 'review':
    case 'speaking': {
      const rating = event.rating as Rating;
      const current = base.card ? reviveCard(base.card) : scheduler.newCard({ cardId: event.subjectId, now: new Date(at) });
      const { card } = scheduler.review({ card: current, grade: rating, now: new Date(at) });
      return later(withCard(base, card, nextRung(base.rung, rating, card.scheduledDays), at));
    }
    case 'known_check': {
      const passed = (event.rating ?? 1) >= 3;
      const empty = scheduler.newCard({ cardId: event.subjectId, now: new Date(at) });
      const { card } = scheduler.review({ card: empty, grade: passed ? 4 : (event.rating as Rating), now: new Date(at) });
      const rung: Rung = passed ? (Math.max(2, rungFromInterval(card.scheduledDays)) as Rung) : 1;
      return later(withCard(base, card, rung, at));
    }
    case 'known':
    case 'topic_known':
      return later({
        ...base,
        mode: 'known_pending',
        card: null,
        due: plusDays(at, KNOWN_INTERVAL_DAYS),
        scheduledDays: KNOWN_INTERVAL_DAYS,
        lastAnsweredAt: at,
      });
    case 'relearn':
      return later({
        ...base,
        mode: 'learning',
        rung: 1,
        card: null,
        due: at,
        scheduledDays: 0,
        lapses: 0,
        lastAnsweredAt: at,
        variantCursor: base.variantCursor + 1,
      });
    case 'postpone':
      return later({ ...base, mode: 'suspended', due: plusDays(at, POSTPONE_DAYS), lastAnsweredAt: at });
    case 'entry_check':
    case 'other_error':
    case 'stage_control':
    case 'day_minimal':
      return state;
  }
}

/** Держится ли выражение в памяти для доли ядра этапа (FR-029, FR-034). */
export function isHeld(state: MemoryState | null | undefined): boolean {
  if (!state) return false;
  if (state.mode === 'known_pending') return true;
  return state.mode === 'review' && state.scheduledDays >= 21;
}

/** Режим, в котором предмет участвует в очереди сейчас: отложенный после срока возвращается в прежний. */
export function effectiveMode(state: MemoryState, now: Date): MemoryMode {
  if (state.mode !== 'suspended' || Date.parse(state.due) > now.getTime()) return state.mode;
  return state.card && state.card.state === 2 ? 'review' : 'learning';
}
