CREATE TABLE IF NOT EXISTS attachment (
  feedback_id TEXT NOT NULL REFERENCES feedback (id),
  id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (feedback_id, id)
) WITHOUT ROWID;
