import type { MemoryState } from '../../shared/srs/apply-event.ts';
import { learnerFromRow, type Learner, type LearnerRow } from './rows.ts';

const STATE_COLUMNS = 'subject_id, mode, rung, due, card, scheduled_days, reps, lapses, last_review, last_answered_at, variant_cursor';

export function selectLearner(db: D1Database, userId: string): D1PreparedStatement {
  return db.prepare('SELECT first_day, current_stage, voice_uri, autoplay FROM learner WHERE user_id = ?').bind(userId);
}

export async function getLearner(db: D1Database, userId: string): Promise<Learner> {
  return learnerFromRow(await selectLearner(db, userId).first<LearnerRow>());
}

export function selectAllStates(db: D1Database, userId: string): D1PreparedStatement {
  return db.prepare(`SELECT ${STATE_COLUMNS} FROM memory_state WHERE user_id = ?`).bind(userId);
}

/** Состояния по списку предметов одним запросом: список передаётся JSON-массивом (лимит 100 параметров D1). */
export function selectStates(db: D1Database, userId: string, subjectIds: string[]): D1PreparedStatement {
  return db
    .prepare(`SELECT ${STATE_COLUMNS} FROM memory_state WHERE user_id = ?1 AND subject_id IN (SELECT value FROM json_each(?2))`)
    .bind(userId, JSON.stringify(subjectIds));
}

/** Последние учебные дни, от старых к новым. */
export function selectRecentDays(db: D1Database, userId: string, limit = 28): D1PreparedStatement {
  return db
    .prepare(
      `SELECT * FROM (
         SELECT day_key, portions, active_seconds, reviews, news, speaking, recommended_portions, minimal FROM study_day
         WHERE user_id = ? ORDER BY day_key DESC LIMIT ?)
       ORDER BY day_key`,
    )
    .bind(userId, limit);
}

export function selectDays(db: D1Database, userId: string, dayKeys: string[]): D1PreparedStatement {
  return db
    .prepare(
      'SELECT day_key, portions, active_seconds, reviews, news, speaking, recommended_portions, minimal FROM study_day WHERE user_id = ?1 AND day_key IN (SELECT value FROM json_each(?2)) ORDER BY day_key',
    )
    .bind(userId, JSON.stringify(dayKeys));
}

export function upsertStates(db: D1Database, userId: string, states: MemoryState[]): D1PreparedStatement {
  const rows = states.map((s) => ({ ...s, card: s.card ? JSON.stringify(s.card) : null }));
  return db
    .prepare(
      `INSERT INTO memory_state (user_id, ${STATE_COLUMNS})
       SELECT ?1, json_extract(value, '$.subjectId'), json_extract(value, '$.mode'), json_extract(value, '$.rung'),
              json_extract(value, '$.due'), json_extract(value, '$.card'), json_extract(value, '$.scheduledDays'),
              json_extract(value, '$.reps'), json_extract(value, '$.lapses'), json_extract(value, '$.lastReview'),
              json_extract(value, '$.lastAnsweredAt'), json_extract(value, '$.variantCursor')
       FROM json_each(?2) WHERE true
       ON CONFLICT (user_id, subject_id) DO UPDATE SET
         mode = excluded.mode, rung = excluded.rung, due = excluded.due, card = excluded.card,
         scheduled_days = excluded.scheduled_days, reps = excluded.reps, lapses = excluded.lapses,
         last_review = excluded.last_review, last_answered_at = excluded.last_answered_at,
         variant_cursor = excluded.variant_cursor`,
    )
    .bind(userId, JSON.stringify(rows));
}
