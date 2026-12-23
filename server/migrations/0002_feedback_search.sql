CREATE VIRTUAL TABLE IF NOT EXISTS feedback_search USING fts5(
  title,
  description,
  project,
  kind,
  category,
  status,
  close_reason,
  content = '',
  contentless_delete = 1
);
