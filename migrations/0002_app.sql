-- Таблицы приложения: specs/001-daily-speaking-mvp/data-model.md, раздел «Данные учеников».
-- Источник истины — answer_event; memory_state, study_day и learner.current_stage пересобираются из него.

CREATE TABLE app_setting (
  key TEXT NOT NULL PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO app_setting (key, value) VALUES ('registration_open', '1');

CREATE TABLE learner (
  user_id TEXT NOT NULL PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  first_day TEXT,
  current_stage INTEGER NOT NULL DEFAULT 1 CHECK (current_stage IN (1, 2)),
  voice_uri TEXT,
  autoplay INTEGER NOT NULL DEFAULT 1 CHECK (autoplay IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE answer_event (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  subject_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN (
    'review', 'entry_check', 'topic_known', 'known', 'known_check', 'other_error',
    'relearn', 'postpone', 'speaking', 'stage_control', 'day_minimal'
  )),
  exercise TEXT CHECK (exercise IS NULL OR exercise IN (
    'shadow', 'cue', 'cloze', 'situation', 'transform', 'own', 'fix',
    'monologue_321', 'timed_question', 'stage_control'
  )),
  rating INTEGER CHECK (rating IS NULL OR rating BETWEEN 1 AND 4),
  error_kind TEXT CHECK (error_kind IS NULL OR error_kind IN (
    'article', 'preposition', 'tense', 'word_order', 'pronunciation', 'other'
  )),
  answered_at TEXT NOT NULL,
  day_key TEXT NOT NULL,
  active_ms INTEGER NOT NULL DEFAULT 0 CHECK (active_ms >= 0),
  session_id TEXT NOT NULL,
  portion_no INTEGER NOT NULL DEFAULT 0,
  device TEXT NOT NULL CHECK (device IN ('ios', 'android', 'windows', 'other')),
  received_at TEXT NOT NULL
);

CREATE INDEX answer_event_subject_idx ON answer_event (user_id, subject_id, answered_at);
CREATE INDEX answer_event_day_idx ON answer_event (user_id, day_key);

CREATE TABLE memory_state (
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  subject_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('learning', 'review', 'known_pending', 'suspended')),
  rung INTEGER NOT NULL CHECK (rung BETWEEN 1 AND 4),
  due TEXT NOT NULL,
  card TEXT,
  scheduled_days REAL NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  last_review TEXT,
  last_answered_at TEXT NOT NULL,
  variant_cursor INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, subject_id)
);

CREATE INDEX memory_state_due_idx ON memory_state (user_id, due);

CREATE TABLE study_day (
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  day_key TEXT NOT NULL,
  portions INTEGER NOT NULL DEFAULT 0,
  active_seconds INTEGER NOT NULL DEFAULT 0,
  reviews INTEGER NOT NULL DEFAULT 0,
  news INTEGER NOT NULL DEFAULT 0,
  speaking INTEGER NOT NULL DEFAULT 0,
  recommended_portions INTEGER,
  minimal INTEGER NOT NULL DEFAULT 0 CHECK (minimal IN (0, 1)),
  PRIMARY KEY (user_id, day_key)
);

CREATE TABLE problem_report (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  subject_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('unnatural', 'translation', 'unclear', 'audio', 'other')),
  comment TEXT CHECK (comment IS NULL OR length(comment) <= 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_at TEXT NOT NULL
);

CREATE INDEX problem_report_status_idx ON problem_report (status, created_at);
