-- Личные карточки из разбора с Claude: specs/014-claude-review/plan.md.

CREATE TABLE personal_card (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  wrong TEXT NOT NULL CHECK (length(wrong) BETWEEN 1 AND 200),
  better TEXT NOT NULL CHECK (length(better) BETWEEN 1 AND 200),
  created_at TEXT NOT NULL
);

CREATE INDEX personal_card_user_idx ON personal_card (user_id, created_at);
