CREATE TABLE IF NOT EXISTS quiz_attempts (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL,
  question_ids TEXT[] NOT NULL,
  score INTEGER,
  correct_count INTEGER,
  total_questions INTEGER NOT NULL,
  elapsed_ms INTEGER,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS quiz_attempts_finished_score_idx
  ON quiz_attempts(finished_at, score DESC, elapsed_ms);
