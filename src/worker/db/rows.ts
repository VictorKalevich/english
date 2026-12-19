import type { AnswerEvent } from '../../shared/events.ts';
import type { MemoryState } from '../../shared/srs/apply-event.ts';
import type { Rung } from '../../shared/srs/rungs.ts';

export interface MemoryStateRow {
  subject_id: string;
  mode: MemoryState['mode'];
  rung: number;
  due: string;
  card: string | null;
  scheduled_days: number;
  reps: number;
  lapses: number;
  last_review: string | null;
  last_answered_at: string;
  variant_cursor: number;
}

export function stateFromRow(row: MemoryStateRow): MemoryState {
  return {
    subjectId: row.subject_id,
    mode: row.mode,
    rung: row.rung as Rung,
    due: row.due,
    card: row.card ? JSON.parse(row.card) : null,
    scheduledDays: row.scheduled_days,
    reps: row.reps,
    lapses: row.lapses,
    lastReview: row.last_review,
    lastAnsweredAt: row.last_answered_at,
    variantCursor: row.variant_cursor,
  };
}

export interface EventRow {
  id: string;
  subject_id: string;
  kind: AnswerEvent['kind'];
  rating: AnswerEvent['rating'];
  answered_at: string;
}

export interface Learner {
  firstDay: string | null;
  currentStage: 1 | 2;
  voiceUri: string | null;
  autoplay: boolean;
}

export interface LearnerRow {
  first_day: string | null;
  current_stage: number;
  voice_uri: string | null;
  autoplay: number;
}

export function learnerFromRow(row: LearnerRow | null): Learner {
  return {
    firstDay: row?.first_day ?? null,
    currentStage: (row?.current_stage === 2 ? 2 : 1) as 1 | 2,
    voiceUri: row?.voice_uri ?? null,
    autoplay: row ? row.autoplay === 1 : true,
  };
}

export interface StudyDay {
  dayKey: string;
  portions: number;
  activeSeconds: number;
  reviews: number;
  news: number;
  speaking: number;
  recommendedPortions: number | null;
  minimal: boolean;
}

export interface StudyDayRow {
  day_key: string;
  portions: number;
  active_seconds: number;
  reviews: number;
  news: number;
  speaking: number;
  recommended_portions: number | null;
  minimal: number;
}

export function dayFromRow(row: StudyDayRow): StudyDay {
  return {
    dayKey: row.day_key,
    portions: row.portions,
    activeSeconds: row.active_seconds,
    reviews: row.reviews,
    news: row.news,
    speaking: row.speaking,
    recommendedPortions: row.recommended_portions,
    minimal: row.minimal === 1,
  };
}
