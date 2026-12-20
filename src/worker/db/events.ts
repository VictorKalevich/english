import type { AnswerEvent } from '../../shared/events.ts';
import type { EventRow } from './rows.ts';

export function selectExistingIds(db: D1Database, ids: string[]): D1PreparedStatement {
  return db.prepare('SELECT id FROM answer_event WHERE id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(ids));
}

export function selectSubjectEvents(db: D1Database, userId: string, subjectIds: string[]): D1PreparedStatement {
  return db
    .prepare(
      'SELECT id, subject_id, kind, rating, answered_at FROM answer_event WHERE user_id = ?1 AND subject_id IN (SELECT value FROM json_each(?2)) ORDER BY answered_at, id',
    )
    .bind(userId, JSON.stringify(subjectIds));
}

export function insertEvents(db: D1Database, userId: string, events: AnswerEvent[], receivedAt: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT OR IGNORE INTO answer_event
         (id, user_id, subject_id, kind, exercise, rating, error_kind, answered_at, day_key, active_ms, session_id, portion_no, device, received_at)
       SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.subjectId'), json_extract(value, '$.kind'),
              json_extract(value, '$.exercise'), json_extract(value, '$.rating'), json_extract(value, '$.errorKind'),
              json_extract(value, '$.answeredAt'), json_extract(value, '$.dayKey'), json_extract(value, '$.activeMs'),
              json_extract(value, '$.sessionId'), json_extract(value, '$.portionNo'), json_extract(value, '$.device'), ?3
       FROM json_each(?2)`,
    )
    .bind(userId, JSON.stringify(events), receivedAt);
}

export interface DayDelta {
  dayKey: string;
  /** Рекомендация, действующая в этот день; пишется только при создании строки дня (FR-024). */
  recommendedPortions: number | null;
  activeSeconds: number;
  reviews: number;
  news: number;
  speaking: number;
  minimal: boolean;
}

/** Добавляет к итогам дней приращения от новых событий и пересчитывает число порций по журналу. */
export function upsertDays(db: D1Database, userId: string, deltas: DayDelta[]): D1PreparedStatement[] {
  if (deltas.length === 0) return [];
  const payload = JSON.stringify(deltas);
  return [
    db
      .prepare(
        `INSERT INTO study_day (user_id, day_key, active_seconds, reviews, news, speaking, minimal, recommended_portions)
         SELECT ?1, json_extract(value, '$.dayKey'), json_extract(value, '$.activeSeconds'), json_extract(value, '$.reviews'),
                json_extract(value, '$.news'), json_extract(value, '$.speaking'), json_extract(value, '$.minimal'),
                json_extract(value, '$.recommendedPortions')
         FROM json_each(?2) WHERE true
         ON CONFLICT (user_id, day_key) DO UPDATE SET
           active_seconds = active_seconds + excluded.active_seconds,
           reviews = reviews + excluded.reviews,
           news = news + excluded.news,
           speaking = speaking + excluded.speaking,
           minimal = max(minimal, excluded.minimal)`,
      )
      .bind(userId, payload),
    db
      .prepare(
        `UPDATE study_day SET portions = (
           SELECT COUNT(DISTINCT e.session_id || ':' || e.portion_no) FROM answer_event e
           WHERE e.user_id = study_day.user_id AND e.day_key = study_day.day_key AND e.kind <> 'day_minimal')
         WHERE user_id = ?1 AND day_key IN (SELECT json_extract(value, '$.dayKey') FROM json_each(?2))`,
      )
      .bind(userId, payload),
  ];
}

export function updateLearnerProgress(db: D1Database, userId: string, firstDay: string | null, minStage: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE learner SET
         first_day = CASE WHEN first_day IS NULL OR (?2 IS NOT NULL AND ?2 < first_day) THEN coalesce(?2, first_day) ELSE first_day END,
         current_stage = max(current_stage, ?3),
         updated_at = ?4
       WHERE user_id = ?1`,
    )
    .bind(userId, firstDay, minStage, new Date().toISOString());
}

export type { EventRow };
