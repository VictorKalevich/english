import type { NewPersonalCard, PersonalCard } from '../../shared/personal.ts';

export interface CardRow {
  id: string;
  wrong: string;
  better: string;
  created_at: string;
}

export function cardFromRow(row: CardRow): PersonalCard {
  return { id: row.id, wrong: row.wrong, better: row.better, createdAt: row.created_at };
}

export function selectCards(db: D1Database, userId: string): D1PreparedStatement {
  return db.prepare('SELECT id, wrong, better, created_at FROM personal_card WHERE user_id = ? ORDER BY created_at, rowid').bind(userId);
}

export function insertCards(db: D1Database, userId: string, cards: NewPersonalCard[], createdAt: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT OR IGNORE INTO personal_card (id, user_id, wrong, better, created_at)
       SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.wrong'), json_extract(value, '$.better'), ?3 FROM json_each(?2)`,
    )
    .bind(userId, JSON.stringify(cards), createdAt);
}
