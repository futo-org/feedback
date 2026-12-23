CREATE TABLE IF NOT EXISTS feedback (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  project TEXT NOT NULL,
  kind TEXT,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  app_version TEXT,
  platform TEXT,
  contact_email TEXT,
  trace_id TEXT,
  status TEXT NOT NULL,
  close_reason TEXT,
  closed_at TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  update_seq INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS feedback_update_seq_idx ON feedback (update_seq);
CREATE INDEX IF NOT EXISTS feedback_project_update_seq_idx ON feedback (project, update_seq) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS feedback_kind_update_seq_idx ON feedback (kind, update_seq) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS feedback_category_update_seq_idx ON feedback (category, update_seq) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS feedback_status_update_seq_idx ON feedback (status, update_seq) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS feedback_close_reason_update_seq_idx ON feedback (close_reason, update_seq) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS feedback_deleted_at_idx ON feedback (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS feedback_open_project_idx ON feedback (project) WHERE deleted_at IS NULL AND status = 'open';
